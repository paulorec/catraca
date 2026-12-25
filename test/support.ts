import { createPool, type Pool } from '../src/db/pool.js';

/** Exige TEST_DATABASE_URL, sem fallback, para os testes nunca tocarem o banco do produto. */
export function createTestPool(): Pool {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL ausente: rode os testes com `npm run gates`');
  return createPool(url);
}
