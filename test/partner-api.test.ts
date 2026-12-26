import { afterAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { createEvent } from '../src/events/events.js';
import { findTicketById, listParticipantTickets } from '../src/tickets/tickets.js';
import {
  buyTicket,
  CARDS,
  createPublishedEvent,
  createTestApp,
  createTestPool,
  loginAs,
  seatCount,
  submitForm,
} from './support.js';

const pool = createTestPool();
const app = await createTestApp(pool);
afterAll(async () => {
  await app.close();
  await pool.end();
});

const KEY = { 'x-api-key': 'dev-partner-key' };
const JSON_TYPE = { 'content-type': 'application/json' };
const VALID_BODY = JSON.stringify({ buyerEmail: 'ana@example.com', cardNumber: CARDS.approved });

const get = (path: string, headers: Record<string, string> = KEY) =>
  app.inject({ url: `/api/partner${path}`, headers });
const post = (
  eventId: string,
  payload: string | undefined = VALID_BODY,
  headers: Record<string, string> = { ...KEY, ...JSON_TYPE },
) =>
  app.inject({
    method: 'POST',
    url: `/api/partner/events/${eventId}/purchases`,
    headers,
    payload,
  });
const cancel = (eventId: string) =>
  pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);

describe('chave de parceiro', () => {
  it.each([
    ['ausente', {}],
    ['errada', { 'x-api-key': 'errada' }],
    ['vazia', { 'x-api-key': '' }],
  ])('%s: 401 em toda rota, antes de olhar corpo ou id', async (_name, headers) => {
    const event = await createPublishedEvent(pool);
    for (const response of [
      await get('/events', headers),
      await get('/tickets/tkt_inexistente', headers),
      await get('/rota-desconhecida', headers),
      await post(event.id, VALID_BODY, { ...headers, ...JSON_TYPE }),
      await post('evt_inexistente', '{quebrado', { ...headers, ...JSON_TYPE }),
      await post(event.id, 'a=b', { ...headers, 'content-type': 'text/plain' }),
    ]) {
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'unauthorized' });
    }
    expect((await seatCount(pool, event.id)).tickets).toBe(0);
  });

  it('válida em rota desconhecida: 404 em JSON', async () => {
    const response = await get('/rota-desconhecida');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('falha inesperada: 500 sem detalhes', async () => {
    const deadPool = createPool('postgres://x:x@127.0.0.1:1/x');
    const deadApp = await createTestApp(deadPool);
    const response = await deadApp.inject({ url: '/api/partner/events', headers: KEY });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal_error' });
    await deadApp.close();
    await deadPool.end();
  });
});

describe('GET /events', () => {
  it('lista os publicados, só com os campos do contrato, inclusive esgotado com 0 vagas', async () => {
    const event = await createPublishedEvent(pool, {
      name: 'Jazz no Porão',
      startsAt: new Date('2099-01-16T00:00:00Z'),
      capacity: 2,
      priceCents: 10_000,
    });
    const soldOut = await createPublishedEvent(pool, { capacity: 1 });
    await buyTicket(pool, soldOut.id);
    const cancelled = await createPublishedEvent(pool);
    await cancel(cancelled.id);
    const draft = await createEvent(pool, event.organizerId, event);

    const response = await get('/events');
    expect(response.statusCode).toBe(200);
    const events: Array<{ id: string; availableSeats: number }> = response.json();
    expect(events.find(({ id }) => id === event.id)).toEqual({
      id: event.id,
      name: 'Jazz no Porão',
      startsAt: '2099-01-15T21:00:00-03:00',
      priceCents: 10_000,
      availableSeats: 2,
    });
    expect(events.find(({ id }) => id === soldOut.id)?.availableSeats).toBe(0);
    const ids = events.map(({ id }) => id);
    expect(ids).not.toContain(cancelled.id);
    expect(ids).not.toContain(draft.id);
  });
});

describe('POST /events/{eventId}/purchases', () => {
  it('responde 202 pendente, só com os campos do contrato, e ignora campos extras', async () => {
    const event = await createPublishedEvent(pool);
    const response = await post(
      event.id,
      JSON.stringify({ ...JSON.parse(VALID_BODY), participantId: 'usr_x', status: 'confirmed' }),
      { ...KEY, 'content-type': 'application/json; charset=utf-8' },
    );
    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      ticketId: expect.stringMatching(/^tkt_/),
      code: expect.stringMatching(/^[2-9A-HJKMNP-Y]{8}$/),
      status: 'pending',
    });
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 1, tickets: 1 });
  });

  it('não vincula a compra à conta com o mesmo e-mail, nem à sessão do cookie', async () => {
    const event = await createPublishedEvent(pool);
    const { user, cookie } = await loginAs(app, pool, 'participant');
    const response = await post(
      event.id,
      JSON.stringify({ buyerEmail: user.email, cardNumber: CARDS.approved }),
      { ...KEY, ...JSON_TYPE, cookie },
    );
    expect(response.statusCode).toBe(202);
    const ticket = await findTicketById(pool, response.json().ticketId);
    expect(ticket).toMatchObject({ participantId: null, buyerEmail: user.email });
    expect(await listParticipantTickets(pool, user.id)).toEqual([]);
  });

  it.each([
    ['objeto vazio', '{}'],
    ['sem cartão', '{"buyerEmail":"a@example.com"}'],
    ['sem e-mail', '{"cardNumber":"4000000000000001"}'],
    ['e-mail mal formado', '{"buyerEmail":"sem-arroba","cardNumber":"4000000000000001"}'],
    ['cartão curto', '{"buyerEmail":"a@example.com","cardNumber":"123"}'],
    ['cartão numérico', '{"buyerEmail":"a@example.com","cardNumber":4000000000000001}'],
    ['e-mail em lista', '{"buyerEmail":["a@example.com"],"cardNumber":"4000000000000001"}'],
    ['null', 'null'],
    ['lista', '[]'],
    ['texto', '"a"'],
    ['JSON quebrado', '{quebrado'],
    ['vazio', ''],
  ])('corpo inválido (%s): 422 sem criar ingresso', async (_name, payload) => {
    const event = await createPublishedEvent(pool);
    const response = await post(event.id, payload);
    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({ error: 'invalid_request' });
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 0, tickets: 0 });
  });

  it('corpo ausente ou que não é JSON: 422', async () => {
    const event = await createPublishedEvent(pool);
    const url = `/api/partner/events/${event.id}/purchases`;
    const form = `buyerEmail=a%40example.com&cardNumber=${CARDS.approved}`;
    for (const response of [
      await app.inject({ method: 'POST', url, headers: KEY }),
      await post(event.id, form, { ...KEY, 'content-type': 'application/x-www-form-urlencoded' }),
      await post(event.id, VALID_BODY, { ...KEY, 'content-type': 'text/plain' }),
      await post(event.id, VALID_BODY, KEY),
    ]) {
      expect(response.statusCode).toBe(422);
      expect(response.json()).toEqual({ error: 'invalid_request' });
    }
    expect((await seatCount(pool, event.id)).tickets).toBe(0);
  });

  it('verifica corpo, evento e vaga, nesta ordem', async () => {
    const soldOut = await createPublishedEvent(pool, { capacity: 1 });
    await buyTicket(pool, soldOut.id);
    const cancelled = await createPublishedEvent(pool, { capacity: 1 });
    await buyTicket(pool, cancelled.id);
    await cancel(cancelled.id);
    const draft = await createEvent(pool, soldOut.organizerId, soldOut);

    const invalid = '{"buyerEmail":"a@example.com","cardNumber":"123"}';
    for (const id of ['evt_inexistente', soldOut.id, cancelled.id, draft.id]) {
      expect((await post(id, invalid)).statusCode).toBe(422);
    }
    for (const id of ['evt_inexistente', '%00', cancelled.id, draft.id]) {
      const response = await post(id);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: 'event_not_available' });
    }
    const response = await post(soldOut.id);
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'sold_out' });
  });

  it.each([1, 2, 3])(
    'rodada %i: 30 requisições simultâneas em 5 vagas dão 5 vendas e 25 sold_out',
    async () => {
      const event = await createPublishedEvent(pool, { capacity: 5 });
      const responses = await Promise.all(Array.from({ length: 30 }, () => post(event.id)));
      const count = (status: number) => responses.filter((r) => r.statusCode === status).length;
      expect([count(202), count(409)]).toEqual([5, 25]);
      expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 5, tickets: 5 });
    },
  );
});

describe('GET /tickets/{ticketId}', () => {
  it('devolve o ingresso dos dois canais, só com os campos do contrato', async () => {
    const event = await createPublishedEvent(pool);
    const { user, cookie } = await loginAs(app, pool, 'participant');
    await submitForm(app, `/eventos/${event.id}`, { cardNumber: CARDS.approved }, cookie);
    const [fromStorefront] = await listParticipantTickets(pool, user.id);
    const fromApi = (await post(event.id)).json();
    for (const [ticketId, code] of [
      [fromStorefront?.id, fromStorefront?.code],
      [fromApi.ticketId, fromApi.code],
    ]) {
      const response = await get(`/tickets/${ticketId}`);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        ticketId,
        code,
        eventId: event.id,
        status: 'pending',
        checkedIn: false,
      });
    }
  });

  it.each(['pending', 'confirmed', 'declined', 'cancelled', 'refunded'])(
    'status %s sai sem tradução',
    async (status) => {
      const { id } = await buyTicket(pool, (await createPublishedEvent(pool)).id);
      await pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [id, status]);
      expect((await get(`/tickets/${id}`)).json()).toMatchObject({ status, checkedIn: false });
    },
  );

  it('checkedIn acompanha checked_in_at, sem mudar o status', async () => {
    const { id } = await buyTicket(pool, (await createPublishedEvent(pool)).id);
    await pool.query(
      `UPDATE tickets SET status = 'confirmed', checked_in_at = now() WHERE id = $1`,
      [id],
    );
    expect((await get(`/tickets/${id}`)).json()).toMatchObject({
      status: 'confirmed',
      checkedIn: true,
    });
  });

  it.each(['tkt_inexistente', '%00'])('%s: 404 ticket_not_found', async (id) => {
    const response = await get(`/tickets/${id}`);
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'ticket_not_found' });
  });
});
