import { randomUUID } from 'node:crypto';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import type { User } from '../src/auth/users.js';
import { loadConfig } from '../src/config.js';
import { createPool, type Pool } from '../src/db/pool.js';
import { newId } from '../src/ids.js';

export const TEST_PASSWORD = 'senha-teste-123';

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

export function createTestApp(pool: Pool): Promise<FastifyInstance> {
  return buildApp({ config: loadConfig({}), pool });
}

/** Conta com e-mail único e senha TEST_PASSWORD. */
export async function createUser(pool: Pool, role: User['role'], name = 'Ana'): Promise<User> {
  const user: User = { id: newId('usr'), name, email: uniqueEmail(), role };
  await pool.query(
    'INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)',
    [user.id, user.name, user.email, await hashPassword(TEST_PASSWORD), user.role],
  );
  return user;
}

/** Envia um formulário como o navegador, com o cookie de sessão, se houver. */
export function submitForm(
  app: FastifyInstance,
  url: string,
  fields: Record<string, string> = {},
  cookie = '',
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
    payload: new URLSearchParams(fields).toString(),
  });
}

/** Cabeçalho Cookie com a sessão criada por uma resposta. */
export function sessionCookie(response: LightMyRequestResponse): string {
  const cookie = response.cookies.find(({ name }) => name === 'catraca_session');
  if (!cookie?.value) throw new Error(`Resposta ${response.statusCode} sem cookie de sessão`);
  return `${cookie.name}=${cookie.value}`;
}

/** Cria uma conta com o papel pedido, entra por /entrar e devolve o cabeçalho Cookie. */
export async function loginAs(
  app: FastifyInstance,
  pool: Pool,
  role: User['role'],
): Promise<{ user: User; cookie: string }> {
  const user = await createUser(pool, role);
  const response = await submitForm(app, '/entrar', { email: user.email, password: TEST_PASSWORD });
  return { user, cookie: sessionCookie(response) };
}
