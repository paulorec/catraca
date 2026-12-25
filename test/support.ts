import { randomUUID } from 'node:crypto';
import { createPool, type Pool } from '../src/db/pool.js';

/** Exige TEST_DATABASE_URL, sem fallback, para os testes nunca tocarem o banco do produto. */
export function createTestPool(): Pool {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL ausente: rode os testes com `npm run gates`');
  return createPool(url);
}

/** E-mail que nenhum outro teste usa: todos compartilham o mesmo banco. */
export function uniqueEmail(): string {
  return `teste-${randomUUID()}@example.com`;
}
