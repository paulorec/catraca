import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance } from 'fastify';
import { sessionHook } from './auth/hook.js';
import type { Config } from './config.js';
import type { Pool } from './db/pool.js';
import { partnerApi } from './partner/routes.js';
import { authRoutes } from './web/auth-routes.js';
import { eventPageRoutes } from './web/event-page.js';
import { homeRoutes } from './web/home.js';
import { myTicketsRoutes } from './web/my-tickets.js';
import { organizerArea } from './web/organizer/area.js';

export interface AppDeps {
  config: Config;
  pool: Pool;
  logger?: boolean;
}

/** Monta o servidor sem abrir porta, para os testes usarem app.inject(). */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { pool, logger = false } = deps;
  const app = Fastify({ logger });

  // O await garante que os cookies já estejam lidos quando o hook de sessão roda.
  await app.register(cookie);
  await app.register(formbody);
  sessionHook(app, pool);

  // logLevel: o healthcheck do compose chama esta rota a cada segundo.
  app.get('/health', { logLevel: 'warn' }, async (request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok' };
    } catch (error) {
      request.log.error(error, 'Banco indisponível');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  homeRoutes(app, deps);
  eventPageRoutes(app, deps);
  myTicketsRoutes(app, deps);
  authRoutes(app, deps);
  await app.register((area) => organizerArea(area, deps), { prefix: '/organizador' });
  await app.register((scope) => partnerApi(scope, deps), { prefix: '/api/partner' });

  return app;
}
