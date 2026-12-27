import type { Pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { lockEvent } from './lock.js';

export type CancelEventResult =
  | { ok: true }
  | { ok: false; reason: 'not_found' | 'not_published' | 'already_cancelled' };

/**
 * Cancela o evento e os ingressos dele na mesma transação (R11, D15). Com o evento bloqueado
 * primeiro, compra, check-in e resposta do gateway simultâneos ou terminam antes, e o ingresso
 * é alcançado aqui, ou esperam e já encontram o evento cancelado.
 */
export async function cancelEvent(
  pool: Pool,
  organizerId: string,
  eventId: string,
): Promise<CancelEventResult> {
  return withTransaction(pool, async (client): Promise<CancelEventResult> => {
    const event = await lockEvent(client, eventId);
    if (!event || event.organizerId !== organizerId) return { ok: false, reason: 'not_found' };
    if (event.status === 'cancelled') return { ok: false, reason: 'already_cancelled' };
    if (event.status !== 'published') return { ok: false, reason: 'not_published' };

    // `checked_in_at` fica como está: o registro da entrada é mantido no ingresso estornado (D16).
    await client.query(
      `UPDATE tickets
          SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
        WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [eventId],
    );
    await client.query(
      `UPDATE events SET status = 'cancelled', occupied_seats = 0 WHERE id = $1`,
      [eventId],
    );
    return { ok: true };
  });
}
