import { afterAll, describe, expect, it, vi } from 'vitest';
import { checkIn } from '../src/check-in/check-in.js';
import { withTransaction } from '../src/db/transaction.js';
import { cancelEvent } from '../src/events/cancel.js';
import { createEvent, type EventRecord, findOwnedEvent } from '../src/events/events.js';
import { lockEvent } from '../src/events/lock.js';
import { purchaseTicket } from '../src/tickets/purchase.js';
import { settleTicket } from '../src/tickets/settle.js';
import { findTicketById, type Ticket } from '../src/tickets/tickets.js';
import {
  buyTicket,
  CARDS,
  createPublishedEvent,
  createTestPool,
  createUser,
  seatCount,
} from './support.js';

const pool = createTestPool();
afterAll(() => pool.end());

const cancel = (event: EventRecord) => cancelEvent(pool, event.organizerId, event.id);
const reload = (event: EventRecord) => findOwnedEvent(pool, event.organizerId, event.id);
const statusOf = async ({ id }: Ticket) => (await findTicketById(pool, id))?.status;

/** Ingresso com a resposta do gateway já aplicada. */
async function settled(event: EventRecord, card: string = CARDS.approved): Promise<Ticket> {
  const ticket = await buyTicket(pool, event.id, card);
  await settleTicket(pool, ticket.id);
  return ticket;
}

async function countByStatus(event: EventRecord): Promise<Record<string, number>> {
  const { rows } = await pool.query<{ status: string; n: number }>(
    'SELECT status, count(*)::int AS n FROM tickets WHERE event_id = $1 GROUP BY status',
    [event.id],
  );
  return Object.fromEntries(rows.map(({ status, n }) => [status, n]));
}

describe('cancelEvent (R11)', () => {
  it('estorna confirmados, cancela pendentes, mantém recusados e zera as vagas ocupadas', async () => {
    const event = await createPublishedEvent(pool);
    const entered = await settled(event);
    expect(await checkIn(pool, event.id, entered.code)).toBe('granted');
    const checkedInAt = (await findTicketById(pool, entered.id))?.checkedInAt;
    const confirmed = await settled(event);
    const declined = await settled(event, CARDS.declined);
    const pending = await buyTicket(pool, event.id, CARDS.slowApproved);

    expect(await cancel(event)).toEqual({ ok: true });

    expect(await statusOf(entered)).toBe('refunded');
    expect(await statusOf(confirmed)).toBe('refunded');
    expect(await statusOf(declined)).toBe('declined');
    expect(await statusOf(pending)).toBe('cancelled');
    expect(checkedInAt).toBeInstanceOf(Date);
    expect((await findTicketById(pool, entered.id))?.checkedInAt).toEqual(checkedInAt);
    expect(await reload(event)).toEqual({ ...event, status: 'cancelled', occupiedSeats: 0 });
  });

  it('não toca os ingressos de outro evento', async () => {
    const organizerId = (await createUser(pool, 'organizer')).id;
    const event = await createPublishedEvent(pool, { organizerId });
    const other = await createPublishedEvent(pool, { organizerId });
    const confirmed = await settled(other);
    const pending = await buyTicket(pool, other.id);
    expect(await cancel(event)).toEqual({ ok: true });
    expect(await statusOf(confirmed)).toBe('confirmed');
    expect(await statusOf(pending)).toBe('pending');
    expect(await reload(other)).toEqual({ ...other, occupiedSeats: 2 });
  });

  it('recusa rascunho, evento já cancelado, inexistente e de outro organizador', async () => {
    const event = await createPublishedEvent(pool);
    const ticket = await settled(event);
    const intruder = (await createUser(pool, 'organizer')).id;
    const notFound = { ok: false, reason: 'not_found' };
    expect(await cancelEvent(pool, intruder, event.id)).toEqual(notFound);
    expect(await cancelEvent(pool, intruder, 'evt_inexistente')).toEqual(notFound);
    expect(await reload(event)).toEqual({ ...event, occupiedSeats: 1 });
    expect(await statusOf(ticket)).toBe('confirmed');

    const draft = await createEvent(pool, event.organizerId, event);
    expect(await cancel(draft)).toEqual({ ok: false, reason: 'not_published' });
    expect(await reload(draft)).toEqual(draft);

    expect(await cancel(event)).toEqual({ ok: true });
    expect(await cancel(event)).toEqual({ ok: false, reason: 'already_cancelled' });
  });

  it('erro no meio desfaz tudo: nem evento nem ingressos mudam', async () => {
    const event = await createPublishedEvent(pool);
    const confirmed = await settled(event);
    const pending = await buyTicket(pool, event.id);
    // Faz falhar só o último UPDATE, depois de os ingressos já terem mudado.
    await pool.query(
      `ALTER TABLE events ADD CONSTRAINT teste_falha
         CHECK (id <> '${event.id}' OR status <> 'cancelled')`,
    );
    try {
      await expect(cancel(event)).rejects.toThrow('teste_falha');
    } finally {
      await pool.query('ALTER TABLE events DROP CONSTRAINT teste_falha');
    }
    expect(await statusOf(confirmed)).toBe('confirmed');
    expect(await statusOf(pending)).toBe('pending');
    expect(await reload(event)).toEqual({ ...event, occupiedSeats: 2 });
  });
});

describe('corridas com o cancelamento', () => {
  it('resposta tardia do gateway não muda o ingresso nem as vagas', async () => {
    const event = await createPublishedEvent(pool);
    const late = [
      await buyTicket(pool, event.id, CARDS.slowApproved),
      await buyTicket(pool, event.id, CARDS.slowDeclined),
    ];
    const refunded = await settled(event);
    await cancel(event);
    for (const ticket of [...late, refunded]) {
      expect(await settleTicket(pool, ticket.id)).toBe(false);
    }
    expect(await countByStatus(event)).toEqual({ cancelled: 2, refunded: 1 });
    expect(await seatCount(pool, event.id)).toEqual({ capacity: 5, occupied: 0, tickets: 0 });
  });

  it('espera quem bloqueou o evento e alcança o ingresso confirmado lá', async () => {
    const event = await createPublishedEvent(pool);
    const ticket = await buyTicket(pool, event.id);
    let result: ReturnType<typeof cancel> | undefined;
    await withTransaction(pool, async (client) => {
      await lockEvent(client, event.id);
      result = cancel(event);
      await vi.waitFor(async () => {
        const { rowCount } = await pool.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(rowCount).toBe(1);
      });
      // O cancelamento está parado no evento: ainda não tocou o ingresso.
      expect(await statusOf(ticket)).toBe('pending');
      await client.query(`UPDATE tickets SET status = 'confirmed' WHERE id = $1`, [ticket.id]);
    });
    expect(await result).toEqual({ ok: true });
    expect(await statusOf(ticket)).toBe('refunded');
  });

  it.each(Array.from({ length: 10 }, (_, i) => i + 1))(
    'rodada %i: compras, respostas e check-ins simultâneos não deixam ingresso ativo',
    async (round) => {
      const event = await createPublishedEvent(pool, { capacity: 100 });
      const entering = [await settled(event), await settled(event)];
      const pending: Ticket[] = [];
      for (let i = 0; i < 8; i++) {
        pending.push(await buyTicket(pool, event.id, i % 2 ? CARDS.approved : CARDS.declined));
      }
      const buy = (i: number) =>
        purchaseTicket(
          { pool, gatewayDelayScale: 1 },
          {
            eventId: event.id,
            buyerEmail: `corrida${i}@example.com`,
            cardNumber: CARDS.approved,
            participantId: null,
          },
        );

      // A posição do cancelamento na fila muda a cada rodada.
      const purchases: ReturnType<typeof buy>[] = [];
      const others: Promise<unknown>[] = [];
      let cancelled: ReturnType<typeof cancel> | undefined;
      for (let i = 0; i < 20; i++) {
        if (i === round) cancelled = cancel(event);
        purchases.push(buy(i));
        const ticket = pending[i];
        if (ticket) others.push(settleTicket(pool, ticket.id));
        const entrant = entering[i];
        if (entrant) others.push(checkIn(pool, event.id, entrant.code));
      }

      expect(await cancelled).toEqual({ ok: true });
      await Promise.all(others);
      const results = await Promise.all(purchases);
      for (const result of results) {
        if (!result.ok) expect(result.reason).toBe('event_not_available');
      }

      const { pending: p, confirmed, declined = 0, refunded = 0, cancelled: c = 0 } =
        await countByStatus(event);
      expect([p, confirmed]).toEqual([undefined, undefined]);
      expect(declined + refunded + c).toBe(10 + results.filter(({ ok }) => ok).length);
      expect(await seatCount(pool, event.id)).toEqual({ capacity: 100, occupied: 0, tickets: 0 });
    },
  );
});
