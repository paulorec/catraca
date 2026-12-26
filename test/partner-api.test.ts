import { afterAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { createEvent } from '../src/events/events.js';
import {
  buyTicket,
  CARDS,
  createPublishedEvent,
  createTestApp,
  createTestPool,
  seatCount,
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
