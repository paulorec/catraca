import type { FastifyInstance } from 'fastify';
import type { Pool } from '../db/pool.js';
import { findSessionUser } from './sessions.js';
import type { User } from './users.js';

export const SESSION_COOKIE = 'catraca_session';

declare module 'fastify' {
  interface FastifyRequest {
    /** Usuário da sessão atual, ou `null` para visitante. */
    user: User | null;
  }
}

/** Preenche `request.user` em toda requisição. Exige o @fastify/cookie já registrado. */
export function sessionHook(app: FastifyInstance, pool: Pool): void {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) request.user = await findSessionUser(pool, token);
  });
}
