import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createEvent,
  type EventInput,
  findOwnedEvent,
  listOwnedEvents,
  publishEvent,
  updateEvent,
} from '../src/events/events.js';
import { createTestPool, createUser } from './support.js';

const pool = createTestPool();
afterAll(() => pool.end());

let owner: string;
let other: string;
beforeAll(async () => {
  owner = (await createUser(pool, 'organizer')).id;
  other = (await createUser(pool, 'organizer')).id;
});

const input: EventInput = {
  name: 'Jazz',
  startsAt: new Date(Math.floor(Date.now() / 1000) * 1000 + 30 * 864e5),
  venue: 'Bar',
  capacity: 5,
  priceCents: 5000,
};
const changed: EventInput = {
  name: 'Blues',
  startsAt: new Date(input.startsAt.getTime() + 864e5),
  venue: 'Teatro',
  capacity: 3,
  priceCents: 9900,
};

const occupy = (id: string, seats: number) =>
  pool.query('UPDATE events SET occupied_seats = $2 WHERE id = $1', [id, seats]);
const cancel = (id: string) =>
  pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);

describe('restrições da tabela events', () => {
  it.each([
    ['capacity = 0', 'events_capacity_check'],
    ['capacity = 1000001', 'events_capacity_check'],
    ['price_cents = 0', 'events_price_cents_check'],
    ['price_cents = 100000001', 'events_price_cents_check'],
    [`status = 'outro'`, 'events_status_check'],
    ['occupied_seats = 6', 'events_seats_within_capacity'],
    ['occupied_seats = -1', 'events_seats_within_capacity'],
  ])('recusa %s', async (assignment, constraint) => {
    const { id } = await createEvent(pool, owner, input);
    await expect(
      pool.query(`UPDATE events SET ${assignment} WHERE id = $1`, [id]),
    ).rejects.toMatchObject({ constraint });
  });
});

describe('createEvent, findOwnedEvent e listOwnedEvents', () => {
  it('cria rascunho sem vagas ocupadas, visível só para o dono', async () => {
    const event = await createEvent(pool, owner, input);
    expect(event).toEqual({
      ...input,
      id: expect.stringMatching(/^evt_[a-z0-9]{16}$/),
      organizerId: owner,
      status: 'draft',
      occupiedSeats: 0,
    });
    expect(await findOwnedEvent(pool, owner, event.id)).toEqual(event);
    expect(await findOwnedEvent(pool, other, event.id)).toBeNull();
    expect(await listOwnedEvents(pool, owner)).toContainEqual(event);
    expect(await listOwnedEvents(pool, other)).toEqual([]);
  });
});

describe('updateEvent', () => {
  it('grava os cinco campos, com lotação igual ou maior que as vagas ocupadas', async () => {
    const event = await createEvent(pool, owner, input);
    await occupy(event.id, 3);
    for (const capacity of [3, 8]) {
      const expected = { ...event, ...changed, capacity, occupiedSeats: 3 };
      expect(await updateEvent(pool, owner, event.id, { ...changed, capacity })).toEqual({
        ok: true,
        event: expected,
      });
      expect(await findOwnedEvent(pool, owner, event.id)).toEqual(expected);
    }
  });

  it('com lotação menor que as vagas ocupadas, não altera nenhum campo', async () => {
    const event = await createEvent(pool, owner, input);
    await occupy(event.id, 4);
    expect(await updateEvent(pool, owner, event.id, changed)).toEqual({
      ok: false,
      reason: 'capacity_below_occupied',
    });
    expect(await findOwnedEvent(pool, owner, event.id)).toEqual({ ...event, occupiedSeats: 4 });
  });

  it('recusa evento cancelado, alheio e inexistente, sem alterar nada', async () => {
    const event = await createEvent(pool, owner, input);
    const notFound = { ok: false, reason: 'not_found' };
    expect(await updateEvent(pool, other, event.id, changed)).toEqual(notFound);
    expect(await updateEvent(pool, owner, 'evt_inexistente', changed)).toEqual(notFound);
    await cancel(event.id);
    expect(await updateEvent(pool, owner, event.id, changed)).toEqual({
      ok: false,
      reason: 'event_cancelled',
    });
    expect(await findOwnedEvent(pool, owner, event.id)).toEqual({ ...event, status: 'cancelled' });
  });

  it('espera a ocupação de vaga em andamento e usa o valor final dela', async () => {
    const event = await createEvent(pool, owner, input);
    const buyer = await pool.connect();
    try {
      await buyer.query('BEGIN');
      await buyer.query('UPDATE events SET occupied_seats = 4 WHERE id = $1', [event.id]);
      const update = updateEvent(pool, owner, event.id, changed);
      // Só confirma a compra depois que o UPDATE da edição já está esperando por ela.
      await expect
        .poll(async () => {
          const { rows } = await pool.query<{ waiting: boolean }>(
            `SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                             WHERE wait_event_type = 'Lock' AND query LIKE 'UPDATE events%') AS waiting`,
          );
          return rows[0]?.waiting;
        })
        .toBe(true);
      await buyer.query('COMMIT');
      expect(await update).toEqual({ ok: false, reason: 'capacity_below_occupied' });
    } finally {
      buyer.release();
    }
  });
});

describe('publishEvent', () => {
  it('publica uma vez só', async () => {
    const { id } = await createEvent(pool, owner, input);
    expect(await publishEvent(pool, owner, id)).toEqual({ ok: true });
    expect(await publishEvent(pool, owner, id)).toEqual({ ok: false, reason: 'not_draft' });
    expect((await findOwnedEvent(pool, owner, id))?.status).toBe('published');
  });

  it('recusa evento cancelado, alheio e inexistente', async () => {
    const { id } = await createEvent(pool, owner, input);
    const notFound = { ok: false, reason: 'not_found' };
    expect(await publishEvent(pool, other, id)).toEqual(notFound);
    expect(await publishEvent(pool, owner, 'evt_inexistente')).toEqual(notFound);
    expect((await findOwnedEvent(pool, owner, id))?.status).toBe('draft');
    await cancel(id);
    expect(await publishEvent(pool, owner, id)).toEqual({ ok: false, reason: 'not_draft' });
    expect((await findOwnedEvent(pool, owner, id))?.status).toBe('cancelled');
  });
});
