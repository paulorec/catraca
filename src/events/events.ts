import type { Queryable } from '../db/pool.js';
import { newId } from '../ids.js';

export interface EventRecord {
  id: string;
  organizerId: string;
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
  status: 'draft' | 'published' | 'cancelled';
  occupiedSeats: number;
}

export interface EventInput {
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
}

/** Linha da tabela `events`. */
export interface EventRow {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  venue: string;
  capacity: number;
  price_cents: number;
  status: EventRecord['status'];
  occupied_seats: number;
}

export type UpdateEventResult =
  | { ok: true; event: EventRecord }
  | { ok: false; reason: 'not_found' | 'event_cancelled' | 'capacity_below_occupied' };

export type PublishEventResult = { ok: true } | { ok: false; reason: 'not_found' | 'not_draft' };

/** Única conversão de linha de `events` para objeto. */
export function toEventRecord(row: EventRow): EventRecord {
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    startsAt: row.starts_at,
    venue: row.venue,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    occupiedSeats: row.occupied_seats,
  };
}

export async function createEvent(
  db: Queryable,
  organizerId: string,
  input: EventInput,
): Promise<EventRecord> {
  const { rows } = await db.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      newId('evt'),
      organizerId,
      input.name,
      input.startsAt,
      input.venue,
      input.capacity,
      input.priceCents,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('INSERT em events não devolveu a linha criada');
  return toEventRecord(row);
}

/** `null` tanto para evento inexistente quanto para evento de outro organizador. */
export async function findOwnedEvent(
  db: Queryable,
  organizerId: string,
  eventId: string,
): Promise<EventRecord | null> {
  const { rows } = await db.query<EventRow>(
    'SELECT * FROM events WHERE id = $1 AND organizer_id = $2',
    [eventId, organizerId],
  );
  return rows[0] ? toEventRecord(rows[0]) : null;
}

export async function listOwnedEvents(db: Queryable, organizerId: string): Promise<EventRecord[]> {
  const { rows } = await db.query<EventRow>(
    'SELECT * FROM events WHERE organizer_id = $1 ORDER BY starts_at, id',
    [organizerId],
  );
  return rows.map(toEventRecord);
}

/**
 * Grava os cinco campos ou nenhum. As condições ficam no próprio UPDATE, para uma compra
 * ou um cancelamento simultâneo não passar entre a verificação e a gravação.
 */
export async function updateEvent(
  db: Queryable,
  organizerId: string,
  eventId: string,
  input: EventInput,
): Promise<UpdateEventResult> {
  const { rows } = await db.query<EventRow>(
    `UPDATE events
        SET name = $3, starts_at = $4, venue = $5, capacity = $6, price_cents = $7
      WHERE id = $1 AND organizer_id = $2 AND status <> 'cancelled' AND occupied_seats <= $6
      RETURNING *`,
    [
      eventId,
      organizerId,
      input.name,
      input.startsAt,
      input.venue,
      input.capacity,
      input.priceCents,
    ],
  );
  if (rows[0]) return { ok: true, event: toEventRecord(rows[0]) };

  const current = await findOwnedEvent(db, organizerId, eventId);
  if (!current) return { ok: false, reason: 'not_found' };
  if (current.status === 'cancelled') return { ok: false, reason: 'event_cancelled' };
  return { ok: false, reason: 'capacity_below_occupied' };
}

export async function publishEvent(
  db: Queryable,
  organizerId: string,
  eventId: string,
): Promise<PublishEventResult> {
  const { rowCount } = await db.query(
    `UPDATE events SET status = 'published'
      WHERE id = $1 AND organizer_id = $2 AND status = 'draft'`,
    [eventId, organizerId],
  );
  if (rowCount) return { ok: true };
  const current = await findOwnedEvent(db, organizerId, eventId);
  return { ok: false, reason: current ? 'not_draft' : 'not_found' };
}
