import type { Pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { lockEvent } from '../events/lock.js';
import { findTicketByCode } from '../tickets/tickets.js';

export type CheckInResult =
  | 'invalid_ticket'
  | 'event_cancelled'
  | 'not_confirmed'
  | 'already_used'
  | 'granted';

/** Textos fixados por R10. */
export const CHECK_IN_MESSAGES: Record<CheckInResult, string> = {
  invalid_ticket: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
  granted: 'Entrada liberada',
};

/**
 * Confere o código na entrada do evento. Vale a primeira situação verdadeira, na ordem de R10;
 * só `granted` grava algo. Conferir se o evento é do organizador logado cabe a quem chama.
 */
export async function checkIn(pool: Pool, eventId: string, code: string): Promise<CheckInResult> {
  return withTransaction(pool, async (client) => {
    // O bloqueio vem antes da leitura do ingresso: check-ins simultâneos, a resposta do gateway e
    // o cancelamento esperam a vez, e a decisão usa sempre o estado final de quem veio antes.
    const event = await lockEvent(client, eventId);
    const ticket = await findTicketByCode(client, code);
    if (!event || !ticket || ticket.eventId !== event.id) return 'invalid_ticket';
    if (event.status === 'cancelled') return 'event_cancelled';
    if (ticket.status !== 'confirmed') return 'not_confirmed';
    if (ticket.checkedInAt) return 'already_used';

    // Segunda barreira: mesmo sem o bloqueio, o mesmo ingresso não entraria duas vezes.
    const { rowCount } = await client.query(
      `UPDATE tickets SET checked_in_at = now()
        WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`,
      [ticket.id],
    );
    return rowCount ? 'granted' : 'already_used';
  });
}
