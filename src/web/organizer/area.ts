import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../app.js';
import { requireOrganizer } from '../../auth/guards.js';
import { listOwnedEvents } from '../../events/events.js';
import { formatDateTime } from '../../format.js';
import { html } from '../html.js';
import { sendPage } from '../page.js';
import { cancelRoutes } from './cancel-routes.js';
import { checkInRoutes } from './check-in-routes.js';
import { eventRoutes } from './event-routes.js';
import { EVENT_STATUS_LABELS } from './event-status.js';

/**
 * Escopo `/organizador`. Toda rota da área é registrada aqui dentro, para herdar a guarda.
 * O notFoundHandler próprio faz a guarda valer também para endereços inexistentes.
 */
export async function organizerArea(area: FastifyInstance, deps: AppDeps): Promise<void> {
  area.addHook('onRequest', requireOrganizer);
  area.setNotFoundHandler((_request, reply) =>
    sendPage(reply, 'Página não encontrada', html`<h1>Página não encontrada</h1>`, 404),
  );

  area.get('/', async (request, reply) => {
    const events = request.user ? await listOwnedEvents(deps.pool, request.user.id) : [];
    const list = html`<ul>
      ${events.map(
        (event) => html`<li><a href="/organizador/eventos/${event.id}">${event.name}</a> · ${formatDateTime(event.startsAt)} · ${EVENT_STATUS_LABELS[event.status]}</li>`,
      )}
    </ul>`;
    return sendPage(
      reply,
      'Área do organizador',
      html`<h1>Área do organizador</h1>
    <p><a href="/organizador/eventos/novo">Novo evento</a></p>
    ${events.length > 0 ? list : html`<p>Você ainda não tem eventos.</p>`}`,
    );
  });

  eventRoutes(area, deps);
  checkInRoutes(area, deps);
  cancelRoutes(area, deps);
}
