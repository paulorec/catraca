import type pg from 'pg';
import { type EventRecord, type EventRow, toEventRecord } from './events.js';

/**
 * Bloqueia o evento até o fim da transação do chamador. Toda transação que altera um ingresso
 * existente chama isto primeiro, e só depois lê e altera o ingresso: a ordem única evita deadlock.
 */
export async function lockEvent(
  client: pg.PoolClient,
  eventId: string,
): Promise<EventRecord | null> {
  const { rows } = await client.query<EventRow>('SELECT * FROM events WHERE id = $1 FOR UPDATE', [
    eventId,
  ]);
  return rows[0] ? toEventRecord(rows[0]) : null;
}
