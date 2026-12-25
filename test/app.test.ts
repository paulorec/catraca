import { afterAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { createTestApp, createTestPool } from './support.js';

const pool = createTestPool();
const app = await createTestApp(pool);
afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('servidor', () => {
  it('GET /health responde 200 com o banco no ar', async () => {
    const response = await app.inject('/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('GET /health responde 503 sem banco', async () => {
    const deadPool = createPool('postgres://x:x@127.0.0.1:1/x');
    const deadApp = await createTestApp(deadPool);
    const response = await deadApp.inject('/health');
    expect(response.statusCode).toBe(503);
    await deadApp.close();
    await deadPool.end();
  });

  it('GET / devolve a página inicial em HTML', async () => {
    const response = await app.inject('/');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('<h1>Catraca</h1>');
  });
});
