import pg from 'pg';

export type Pool = pg.Pool;
/** O pool ou uma conexão dele, para a mesma função servir dentro e fora de transação. */
export type Queryable = Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>;

export function createPool(databaseUrl: string): Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  // Sem este handler, a queda de uma conexão ociosa derrubaria o processo.
  pool.on('error', (error) => console.error('Conexão ociosa com o banco caiu:', error.message));
  return pool;
}
