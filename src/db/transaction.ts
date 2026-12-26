import type pg from 'pg';
import type { Pool } from './pool.js';

/** Roda `fn` em uma transação: confirma no sucesso, desfaz e repassa o erro na falha. */
export async function withTransaction<T>(
  pool: Pool,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch((rollbackError: Error) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    // Conexão que nem o ROLLBACK aceitou é descartada, em vez de voltar ao pool.
    client.release(broken);
  }
}
