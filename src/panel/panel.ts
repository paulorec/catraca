import type { Queryable } from '../db/pool.js';
import { availableSeats } from '../events/catalog.js';
import type { EventRow } from '../events/events.js';

export interface PanelTotals {
  confirmed: number;
  pending: number;
  checkIns: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

type PanelRow = Pick<EventRow, 'status' | 'capacity' | 'occupied_seats'> & {
  confirmed: number;
  pending: number;
  check_ins: number;
  /** `sum` de inteiros é bigint, que o driver devolve como texto. */
  revenue_cents: string;
  refunded: number;
};

/** Os números do painel (R12), em uma só consulta para serem todos do mesmo instante. */
export async function loadPanel(db: Queryable, eventId: string): Promise<PanelTotals> {
  const { rows } = await db.query<PanelRow>(
    `SELECT e.status, e.capacity, e.occupied_seats,
            count(*) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
            count(*) FILTER (WHERE t.status = 'pending')::int AS pending,
            count(*) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL)::int
              AS check_ins,
            coalesce(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0) AS revenue_cents,
            count(*) FILTER (WHERE t.status = 'refunded')::int AS refunded
       FROM events e
       LEFT JOIN tickets t ON t.event_id = e.id
      WHERE e.id = $1
      GROUP BY e.id`,
    [eventId],
  );
  const row = rows[0];
  if (!row) throw new Error(`Painel de evento inexistente: ${eventId}`);
  return {
    confirmed: row.confirmed,
    pending: row.pending,
    checkIns: row.check_ins,
    availableSeats: availableSeats({
      status: row.status,
      capacity: row.capacity,
      occupiedSeats: row.occupied_seats,
    }),
    revenueCents: Number(row.revenue_cents),
    refunded: row.refunded,
  };
}
