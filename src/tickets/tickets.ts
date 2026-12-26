import type { Queryable } from '../db/pool.js';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export interface Ticket {
  id: string;
  eventId: string;
  /** `null` na venda por parceiro. */
  participantId: string | null;
  buyerEmail: string;
  code: string;
  status: TicketStatus;
  priceCents: number;
  checkedInAt: Date | null;
  createdAt: Date;
}

/** Linha da tabela `tickets`, sem os campos do gateway. */
export interface TicketRow {
  id: string;
  event_id: string;
  participant_id: string | null;
  buyer_email: string;
  code: string;
  status: TicketStatus;
  price_cents: number;
  checked_in_at: Date | null;
  created_at: Date;
}

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export function toTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    eventId: row.event_id,
    participantId: row.participant_id,
    buyerEmail: row.buyer_email,
    code: row.code,
    status: row.status,
    priceCents: row.price_cents,
    checkedInAt: row.checked_in_at,
    createdAt: row.created_at,
  };
}

export async function findTicketById(db: Queryable, ticketId: string): Promise<Ticket | null> {
  const { rows } = await db.query<TicketRow>('SELECT * FROM tickets WHERE id = $1', [ticketId]);
  return rows[0] ? toTicket(rows[0]) : null;
}

/** Busca em todos os eventos: conferir se o ingresso é do evento certo cabe a quem chama. */
export async function findTicketByCode(db: Queryable, code: string): Promise<Ticket | null> {
  const { rows } = await db.query<TicketRow>('SELECT * FROM tickets WHERE code = $1', [
    code.trim().toUpperCase(),
  ]);
  return rows[0] ? toTicket(rows[0]) : null;
}

/** Os mais recentes primeiro. */
export async function listParticipantTickets(
  db: Queryable,
  participantId: string,
): Promise<Array<Ticket & { eventName: string; startsAt: Date }>> {
  const { rows } = await db.query<TicketRow & { event_name: string; starts_at: Date }>(
    `SELECT t.*, e.name AS event_name, e.starts_at
       FROM tickets t
       JOIN events e ON e.id = t.event_id
      WHERE t.participant_id = $1
      ORDER BY t.created_at DESC, t.id`,
    [participantId],
  );
  return rows.map((row) => ({
    ...toTicket(row),
    eventName: row.event_name,
    startsAt: row.starts_at,
  }));
}
