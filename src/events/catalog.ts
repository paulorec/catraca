import type { Queryable } from '../db/pool.js';
import { OFFSET, OFFSET_MS } from '../format.js';
import { type EventRecord, type EventRow, toEventRecord } from './events.js';

export type EventOnSale = EventRecord & { availableSeats: number };

/** Único cálculo de vagas disponíveis (R05). */
export function availableSeats(
  event: Pick<EventRecord, 'status' | 'capacity' | 'occupiedSeats'>,
): number {
  return event.status === 'cancelled' ? 0 : event.capacity - event.occupiedSeats;
}

function toEventOnSale(row: EventRow): EventOnSale {
  const event = toEventRecord(row);
  return { ...event, availableSeats: availableSeats(event) };
}

/** Só publicados, inclusive os esgotados. */
export async function listEventsOnSale(db: Queryable): Promise<EventOnSale[]> {
  const { rows } = await db.query<EventRow>(
    `SELECT * FROM events WHERE status = 'published' ORDER BY starts_at, id`,
  );
  return rows.map(toEventOnSale);
}

export async function findEventOnSale(db: Queryable, eventId: string): Promise<EventOnSale | null> {
  const { rows } = await db.query<EventRow>(
    `SELECT * FROM events WHERE id = $1 AND status = 'published'`,
    [eventId],
  );
  return rows[0] ? toEventOnSale(rows[0]) : null;
}

/** Data no formato da API: `2027-01-15T21:00:00-03:00`. */
export function toOffsetIso(date: Date): string {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 19) + OFFSET;
}
