import { afterAll, describe, expect, it } from 'vitest';
import { createEvent, type EventRecord, findOwnedEvent } from '../src/events/events.js';
import { formatDateTimeLocal } from '../src/format.js';
import { settleTicket } from '../src/tickets/settle.js';
import type { Ticket } from '../src/tickets/tickets.js';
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
const owner = await loginAs(app, pool, 'organizer');
const participant = await loginAs(app, pool, 'participant');
afterAll(async () => {
  await app.close();
  await pool.end();
});

const KEY = { 'x-api-key': 'dev-partner-key' };
const urlOf = (event: EventRecord) => `/organizador/eventos/${event.id}`;
const get = (url: string, cookie = '') => app.inject({ url, headers: { cookie } });
const api = (path: string) => app.inject({ url: `/api/partner${path}`, headers: KEY });
const cancel = (event: EventRecord, cookie = owner.cookie) =>
  submitForm(app, `${urlOf(event)}/cancelar`, {}, cookie);
const reload = (event: EventRecord) => findOwnedEvent(pool, event.organizerId, event.id);
const newEvent = (name = 'Jazz') =>
  createPublishedEvent(pool, { organizerId: owner.user.id, name });

async function confirmedTicket(
  event: EventRecord,
  participantId: string | null = null,
): Promise<Ticket> {
  const ticket = await buyTicket(pool, event.id, CARDS.approved, participantId);
  await settleTicket(pool, ticket.id);
  return ticket;
}

/** Envia o código e devolve a mensagem exibida. */
async function checkInMessage(event: EventRecord, code: string): Promise<string | undefined> {
  const { body } = await submitForm(app, `${urlOf(event)}/check-in`, { code }, owner.cookie);
  return /id="check-in-result"[^>]*>([^<]*)</.exec(body)?.[1];
}

/** Os números do painel, na ordem em que aparecem. */
async function panelOf(event: EventRecord): Promise<Record<string, string>> {
  const { body } = await get(urlOf(event), owner.cookie);
  const pairs = body.matchAll(/<dt>([^<]*)<\/dt><dd>([^<]*)<\/dd>/g);
  return Object.fromEntries(
    Array.from(pairs, ([, label = '', value = '']) => [label, value.replace(/\s/g, ' ')]),
  );
}

const CANCELLED_PANEL = {
  Confirmados: '0',
  Pendentes: '0',
  'Check-ins': '0',
  'Vagas disponíveis': '0',
  Receita: 'R$ 0,00',
  Estornados: '1',
};

describe('seção e rota do cancelamento', () => {
  it('publicado mostra aviso e botão, depois de painel e check-in; cancelar volta para a gestão', async () => {
    const event = await newEvent();
    const { body } = await get(urlOf(event), owner.cookie);
    expect(body).toContain('O cancelamento é irreversível');
    expect(body).toContain('<button>Cancelar evento</button>');
    const positions = ['<h2>Painel', '<h2>Check-in', '/cancelar"'].map((s) => body.indexOf(s));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((x, y) => x - y));

    const response = await cancel(event);
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe(urlOf(event));
    const page = await get(urlOf(event), owner.cookie);
    expect(page.body).toContain('Status: cancelado');
    expect(page.body).toContain('<h2>Painel</h2>');
    expect(page.body).toContain('<h2>Check-in</h2>');
    for (const absent of ['name="capacity"', '/publicar"', '/cancelar"', 'irreversível']) {
      expect(page.body).not.toContain(absent);
    }
  });

  it('rascunho: sem a seção, e o envio direto dá 409', async () => {
    const draft = await createEvent(pool, owner.user.id, await newEvent('Rascunho'));
    expect((await get(urlOf(draft), owner.cookie)).body).not.toContain('/cancelar"');
    const response = await cancel(draft);
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain('Só evento publicado pode ser cancelado');
    expect(response.body).toContain('Status: rascunho');
    expect(await reload(draft)).toEqual(draft);
  });

  it('é irreversível: editar, publicar e cancelar de novo dão 409 e não mudam nada', async () => {
    const event = await newEvent();
    await cancel(event);
    const fields = {
      name: 'Voltei',
      startsAt: formatDateTimeLocal(event.startsAt),
      venue: 'Outro',
      capacity: '9',
      price: '1',
    };
    const edit = await submitForm(app, urlOf(event), fields, owner.cookie);
    const publish = await submitForm(app, `${urlOf(event)}/publicar`, {}, owner.cookie);
    const again = await cancel(event);
    for (const { statusCode } of [edit, publish, again]) expect(statusCode).toBe(409);
    for (const { body } of [edit, again]) {
      expect(body).toContain('Evento cancelado não pode ser alterado');
    }
    expect(await reload(event)).toEqual({ ...event, status: 'cancelled' });
  });

  it('só o dono cancela: outro organizador 404, participante 403, visitante vai para /entrar', async () => {
    const event = await newEvent('Protegido');
    const other = await loginAs(app, pool, 'organizer');
    const alien = await cancel(event, other.cookie);
    expect(alien.statusCode).toBe(404);
    expect(alien.body).not.toContain('Protegido');
    expect((await cancel(event, participant.cookie)).statusCode).toBe(403);
    const visitor = await cancel(event, '');
    expect(visitor.statusCode).toBe(303);
    expect(visitor.headers.location).toMatch(/^\/entrar/);
    expect(await reload(event)).toEqual(event);
  });

  it('a página aberta antes das vendas cancela também os ingressos vendidos depois', async () => {
    const event = await newEvent();
    const { body } = await get(urlOf(event), owner.cookie);
    const form = /<form[^>]*action="([^"]*\/cancelar)"[\s\S]*?<\/form>/.exec(body);
    expect(form?.[0]).not.toContain('<input');
    const ticket = await confirmedTicket(event);
    const response = await submitForm(app, form?.[1] ?? '', {}, owner.cookie);
    expect(response.statusCode).toBe(303);
    expect((await api(`/tickets/${ticket.id}`)).json()).toMatchObject({ status: 'refunded' });
  });
});

describe('efeito do cancelamento nas outras superfícies', () => {
  it('sai da vitrine e da API, e não vende mais', async () => {
    const event = await newEvent('Some da vitrine');
    const listed = async () =>
      (await api('/events')).json<{ id: string }[]>().some(({ id }) => id === event.id);
    expect((await get('/')).body).toContain(event.id);
    expect(await listed()).toBe(true);

    await cancel(event);

    expect((await get('/')).body).not.toContain(event.id);
    expect(await listed()).toBe(false);
    const buy = { cardNumber: CARDS.approved };
    for (const response of [
      await get(`/eventos/${event.id}`, participant.cookie),
      await submitForm(app, `/eventos/${event.id}`, buy, participant.cookie),
    ]) {
      expect(response.statusCode).toBe(404);
      expect(response.body).toContain('Evento não disponível');
    }
    const partner = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${event.id}/purchases`,
      headers: KEY,
      payload: { ...buy, buyerEmail: 'ana@example.com' },
    });
    expect(partner.statusCode).toBe(404);
    expect(partner.json()).toEqual({ error: 'event_not_available' });
    const { rows } = await pool.query('SELECT 1 FROM tickets WHERE event_id = $1', [event.id]);
    expect(rows).toHaveLength(0);
  });

  it.each([
    ['aprovada', CARDS.slowApproved],
    ['recusada', CARDS.slowDeclined],
  ])('ingressos, check-in e painel, antes e depois de resposta tardia %s', async (_name, card) => {
    const event = await newEvent();
    const neighbour = await newEvent('Vizinho');
    const outside = await confirmedTicket(neighbour);
    const entered = await confirmedTicket(event, participant.user.id);
    const pending = await buyTicket(pool, event.id, card, participant.user.id);
    expect(await checkInMessage(event, entered.code)).toBe('Entrada liberada');
    expect(await panelOf(event)).toEqual({
      Confirmados: '1',
      Pendentes: '1',
      'Check-ins': '1',
      'Vagas disponíveis': '3',
      Receita: 'R$ 50,00',
      Estornados: '0',
    });

    await cancel(event);

    const expectCancelled = async () => {
      expect((await api(`/tickets/${entered.id}`)).json()).toMatchObject({
        status: 'refunded',
        // D16: o registro da entrada continua no ingresso estornado.
        checkedIn: true,
      });
      expect((await api(`/tickets/${pending.id}`)).json()).toMatchObject({
        status: 'cancelled',
        checkedIn: false,
      });
      const { body } = await get('/meus-ingressos', participant.cookie);
      const row = ({ id }: Ticket) => body.split(`<tr id="${id}"`)[1]?.split('</tr>')[0];
      expect(row(entered)).toContain('<td>estornado</td>');
      expect(row(pending)).toContain('<td>cancelado</td>');
      expect(await panelOf(event)).toEqual(CANCELLED_PANEL);
      expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 0, tickets: 0 });
    };
    await expectCancelled();
    expect(await settleTicket(pool, pending.id)).toBe(false);
    await expectCancelled();

    for (const { code } of [entered, pending]) {
      expect(await checkInMessage(event, code)).toBe('Evento cancelado');
    }
    expect(await checkInMessage(event, outside.code)).toBe('Ingresso inválido para este evento');
    expect(await checkInMessage(neighbour, outside.code)).toBe('Entrada liberada');
  });

  it('ingresso confirmado sem check-in também não entra', async () => {
    const event = await newEvent();
    const ticket = await confirmedTicket(event);
    await cancel(event);
    expect(await checkInMessage(event, ticket.code)).toBe('Evento cancelado');
    expect((await api(`/tickets/${ticket.id}`)).json()).toMatchObject({ checkedIn: false });
    expect(await panelOf(event)).toEqual(CANCELLED_PANEL);
  });
});
