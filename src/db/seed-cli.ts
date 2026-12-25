import { loadConfig } from '../config.js';
import { createPool } from './pool.js';
import { seed, SEED_USERS } from './seed.js';

const pool = createPool(loadConfig().databaseUrl);
try {
  await seed(pool);
  console.log(`Seed aplicada: ${SEED_USERS.map((user) => user.email).join(', ')}`);
} finally {
  await pool.end();
}
