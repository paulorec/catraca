import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Pool } from './pool.js';

const DEFAULT_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));
const FILE_NAME = /^\d{3}_[a-z0-9_]+\.sql$/;
/** Chave arbitrária do advisory lock que impede duas instâncias de migrar ao mesmo tempo. */
const LOCK_KEY = 727001;

/**
 * Aplica, em ordem de nome, as migrations ainda não registradas em schema_migrations.
 * Tudo roda em uma transação: se uma falhar, nenhuma da rodada é aplicada.
 * Devolve os nomes das que foram aplicadas agora.
 */
export async function migrate(pool: Pool, dir: string = DEFAULT_DIR): Promise<string[]> {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort();
  const invalid = files.find((name) => !FILE_NAME.test(name));
  if (invalid) throw new Error(`Nome de migration inválido: ${invalid} (use NNN_descricao.sql)`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));

    const applied: string[] = [];
    for (const name of files) {
      if (done.has(name)) continue;
      try {
        await client.query(await readFile(`${dir}/${name}`, 'utf8'));
      } catch (error) {
        throw new Error(`Falha na migration ${name}`, { cause: error });
      }
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      applied.push(name);
    }
    await client.query('COMMIT');
    return applied;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
