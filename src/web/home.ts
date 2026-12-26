import type { FastifyInstance } from 'fastify';
import { html } from './html.js';
import { sendPage } from './page.js';

export function homeRoutes(app: FastifyInstance): void {
  app.get('/', async (_request, reply) =>
    sendPage(reply, 'Início', html`<h1>Catraca</h1><p>Em construção.</p>`),
  );
}
