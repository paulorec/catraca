import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../src/auth/users.js';
import { type EventRecord, updateEvent } from '../src/events/events.js';
import { loadPanel } from '../src/panel/panel.js';
import { settleTicket } from '../src/tickets/settle.js';
import type { Ticket } from '../src/tickets/tickets.js';
import {
  buyTicket,
  CARDS,
  createPublishedEvent,
  createTestApp,
  createTestPool,
  loginAs,
} from './support.js';

const pool = createTestPool();
const app = await createTestApp(pool);
afterAll(async () => {
  await app.close();
  await pool.end();
});

/** Compra e já aplica a resposta do gateway. */
async function settled(event: EventRecord, card: string = CARDS.approved): Promise<Ticket> {
  const ticket = await buyTicket(pool, event.id, card);
  await settleTicket(pool, ticket.id);
  return ticket;
}

async function setPrice(event: EventRecord, priceCents: number): Promise<void> {
  const { name, startsAt, venue, capacity } = event;
  const input = { name, startsAt, venue, capacity, priceCents };
  expect((await updateEvent(pool, event.organizerId, event.id, input)).ok).toBe(true);
}

const checkIn = (ticket: Ticket) =>
  pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [ticket.id]);

/** O efeito do cancelamento no banco, que só ganha interface em F07. */
async function cancelEvent(event: EventRecord): Promise<void> {
  await pool.query(
    `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
      WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [event.id],
  );
  await pool.query(`UPDATE events SET status = 'cancelled', occupied_seats = 0 WHERE id = $1`, [
    event.id,
  ]);
}

/** Lotação 10; confirmados de 100, 100 e 150, um com check-in; 2 pendentes e 1 recusado. */
async function fullScenario(organizerId?: string): Promise<EventRecord> {
  const event = await createPublishedEvent(pool, {
    capacity: 10,
    priceCents: 10_000,
    ...(organizerId !== undefined && { organizerId }),
  });
  await checkIn(await settled(event));
  await settled(event);
  await settled(event, CARDS.declined);
  await setPrice(event, 15_000);
  await settled(event);
  await buyTicket(pool, event.id, CARDS.slowApproved);
  await buyTicket(pool, event.id, CARDS.slowDeclined);
  return event;
}

const EMPTY = {
  confirmed: 0,
  pending: 0,
  checkIns: 0,
  availableSeats: 5,
  revenueCents: 0,
  refunded: 0,
};

describe('loadPanel', () => {
  it('conta cada status e soma o preço pago, não o preço atual', async () => {
    const event = await fullScenario();
    const expected = {
      confirmed: 3,
      pending: 2,
      checkIns: 1,
      availableSeats: 5,
      revenueCents: 35_000,
      refunded: 0,
    };
    expect(await loadPanel(pool, event.id)).toEqual(expected);
    await setPrice(event, 99_900);
    expect(await loadPanel(pool, event.id)).toEqual(expected);
  });

  it('evento sem vendas mostra zeros e a lotação inteira', async () => {
    const event = await createPublishedEvent(pool);
    expect(await loadPanel(pool, event.id)).toEqual(EMPTY);
  });

  it('estornado com check-in conta só em estornados', async () => {
    const event = await createPublishedEvent(pool);
    const ticket = await settled(event);
    await checkIn(ticket);
    await pool.query(`UPDATE tickets SET status = 'refunded' WHERE id = $1`, [ticket.id]);
    await pool.query('UPDATE events SET occupied_seats = 0 WHERE id = $1', [event.id]);
    expect(await loadPanel(pool, event.id)).toEqual({ ...EMPTY, refunded: 1 });
  });

  it('evento cancelado não tem vagas nem receita; o pendente cancelado não é contado', async () => {
    const event = await createPublishedEvent(pool);
    await settled(event);
    await buyTicket(pool, event.id, CARDS.slowApproved);
    await cancelEvent(event);
    expect(await loadPanel(pool, event.id)).toEqual({ ...EMPTY, availableSeats: 0, refunded: 1 });
  });

  it('ignora os ingressos de outro evento do mesmo organizador', async () => {
    const event = await createPublishedEvent(pool);
    const other = await createPublishedEvent(pool, { organizerId: event.organizerId });
    await settled(other);
    await buyTicket(pool, other.id);
    expect(await loadPanel(pool, event.id)).toEqual(EMPTY);
  });

  it('soma receita acima do limite de integer', async () => {
    const event = await createPublishedEvent(pool, { capacity: 30, priceCents: 100_000_000 });
    for (let i = 0; i < 22; i++) await settled(event);
    expect((await loadPanel(pool, event.id)).revenueCents).toBe(2_200_000_000);
  });

  it('falha para evento inexistente', async () => {
    await expect(loadPanel(pool, 'evt_inexistente')).rejects.toThrow('evt_inexistente');
  });
});

describe('seção Painel', () => {
  let owner: { user: User; cookie: string };
  beforeAll(async () => {
    owner = await loginAs(app, pool, 'organizer');
  });

  const open = (event: EventRecord, cookie = '') =>
    app.inject({ url: `/organizador/eventos/${event.id}`, headers: { cookie } });

  /** Pares rótulo e valor da seção, na ordem da página. */
  async function shown(event: EventRecord): Promise<string[][]> {
    const { statusCode, body } = await open(event, owner.cookie);
    expect(statusCode).toBe(200);
    const section = /<section id="panel">[\s\S]*?<\/section>/.exec(body)?.[0] ?? '';
    expect(section).toContain('<h2>Painel</h2>');
    return [...section.matchAll(/<dt>(.*?)<\/dt>\s*<dd>(.*?)<\/dd>/g)].map((m) => m.slice(1));
  }

  it('mostra os seis rótulos, na ordem, com os valores', async () => {
    expect(await shown(await fullScenario(owner.user.id))).toEqual([
      ['Confirmados', '3'],
      ['Pendentes', '2'],
      ['Check-ins', '1'],
      ['Vagas disponíveis', '5'],
      ['Receita', 'R$ 350,00'],
      ['Estornados', '0'],
    ]);
  });

  it('mostra zeros sem vendas e a receita com ponto de milhar', async () => {
    const organizerId = owner.user.id;
    const event = await createPublishedEvent(pool, { organizerId, priceCents: 123_456 });
    expect(await shown(event)).toEqual([
      ['Confirmados', '0'],
      ['Pendentes', '0'],
      ['Check-ins', '0'],
      ['Vagas disponíveis', '5'],
      ['Receita', 'R$ 0,00'],
      ['Estornados', '0'],
    ]);
    await settled(event);
    expect(await shown(event)).toContainEqual(['Receita', 'R$ 1.234,56']);
  });

  it('outro organizador, participante e visitante não veem nenhum número', async () => {
    const event = await fullScenario(owner.user.id);
    const other = await loginAs(app, pool, 'organizer');
    const participant = await loginAs(app, pool, 'participant');
    const responses = [
      await open(event, other.cookie),
      await open(event, participant.cookie),
      await open(event),
    ];
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([404, 403, 303]);
    for (const { body } of responses) {
      expect(body).not.toMatch(/id="panel"|Confirmados|Receita|350,00/);
    }
  });
});
