import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../app.js';
import { requireOrganizer } from '../../auth/guards.js';
import { html } from '../html.js';
import { sendPage } from '../page.js';

/**
 * Escopo `/organizador`. Toda rota da área é registrada aqui dentro, para herdar a guarda.
 * O notFoundHandler próprio faz a guarda valer também para endereços inexistentes.
 */
export async function organizerArea(area: FastifyInstance, _deps: AppDeps): Promise<void> {
  area.addHook('onRequest', requireOrganizer);
  area.setNotFoundHandler((_request, reply) =>
    sendPage(reply, 'Página não encontrada', html`<h1>Página não encontrada</h1>`, 404),
  );

  area.get('/', async (_request, reply) =>
    sendPage(reply, 'Área do organizador', html`<h1>Área do organizador</h1>`),
  );
}
