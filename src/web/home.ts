import type { FastifyInstance } from 'fastify';
import { html } from './html.js';
import { layout } from './layout.js';

export function homeRoutes(app: FastifyInstance): void {
  app.get('/', async (_request, reply) =>
    reply
      .type('text/html; charset=utf-8')
      .send(layout('Início', html`<h1>Catraca</h1><p>Em construção.</p>`)),
  );
}
