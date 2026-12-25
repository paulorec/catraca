import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import type { Pool } from './db/pool.js';
import { homeRoutes } from './web/home.js';

export interface AppDeps {
  config: Config;
  pool: Pool;
  logger?: boolean;
}

/** Monta o servidor sem abrir porta, para os testes usarem app.inject(). */
export function buildApp({ pool, logger = false }: AppDeps): FastifyInstance {
  const app = Fastify({ logger });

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

  homeRoutes(app);

  return app;
}
