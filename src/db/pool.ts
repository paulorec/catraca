import pg from 'pg';

export type Pool = pg.Pool;

export function createPool(databaseUrl: string): Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  // Sem este handler, a queda de uma conexão ociosa derrubaria o processo.
  pool.on('error', (error) => console.error('Conexão ociosa com o banco caiu:', error.message));
  return pool;
}
