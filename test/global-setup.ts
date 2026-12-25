import { migrate } from '../src/db/migrate.js';
import { createTestPool } from './support.js';

export default async function setup(): Promise<void> {
  const pool = createTestPool();
  try {
    await migrate(pool);
  } finally {
    await pool.end();
  }
}
