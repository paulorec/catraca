import type { Pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { lockEvent } from '../events/lock.js';

/**
 * Aplica a resposta do gateway a um ingresso; devolve `true` se mudou algo. Resposta repetida, ou
 * para ingresso que já não está pendente, não muda o status nem libera a vaga de novo (R11).
 */
export async function settleTicket(pool: Pool, ticketId: string): Promise<boolean> {
  return withTransaction(pool, async (client) => {
    // Lidos antes do bloqueio porque nunca mudam; o status só é conferido no UPDATE, já bloqueado.
    const { rows } = await client.query<{
      event_id: string;
      gateway_outcome: 'approved' | 'declined';
    }>('SELECT event_id, gateway_outcome FROM tickets WHERE id = $1', [ticketId]);
    const ticket = rows[0];
    if (!ticket) return false;

    await lockEvent(client, ticket.event_id);
    const approved = ticket.gateway_outcome === 'approved';
    const { rowCount } = await client.query(
      `UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'`,
      [ticketId, approved ? 'confirmed' : 'declined'],
    );
    if (!rowCount) return false;

    if (!approved) {
      await client.query('UPDATE events SET occupied_seats = occupied_seats - 1 WHERE id = $1', [
        ticket.event_id,
      ]);
    }
    return true;
  });
}

/**
 * Aplica as respostas vencidas e devolve quantos ingressos mudaram. A falha em um ingresso não
 * impede os demais: os erros saem juntos, em um AggregateError, depois de tentar todos.
 */
export async function settleDueTickets(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM tickets
      WHERE status = 'pending' AND gateway_due_at <= now()
      ORDER BY gateway_due_at`,
  );
  const errors: unknown[] = [];
  let settled = 0;
  for (const { id } of rows) {
    try {
      if (await settleTicket(pool, id)) settled++;
    } catch (error) {
      errors.push(new Error(`Falha ao aplicar a resposta do gateway a ${id}`, { cause: error }));
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, `${errors.length} resposta(s) do gateway não aplicada(s)`);
  }
  return settled;
}
