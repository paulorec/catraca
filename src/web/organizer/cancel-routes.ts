import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../app.js';
import { cancelEvent } from '../../events/cancel.js';
import { loadOwnedEvent, sendEventNotFound } from './load-event.js';
import { sendManagementPage } from './management-page.js';

const REFUSAL_MESSAGES = {
  not_published: 'Só evento publicado pode ser cancelado',
  already_cancelled: 'Evento cancelado não pode ser alterado',
} as const;

/** Rota do cancelamento; precisa ser chamada dentro de `organizerArea`, que tem a guarda. */
export function cancelRoutes(area: FastifyInstance, { pool }: AppDeps): void {
  area.post('/eventos/:id/cancelar', async (request, reply) => {
    const event = await loadOwnedEvent(request, reply, pool);
    if (!event) return reply;
    const result = await cancelEvent(pool, event.organizerId, event.id);
    if (result.ok) return reply.redirect(`/organizador/eventos/${event.id}`, 303);
    if (result.reason === 'not_found') return sendEventNotFound(reply);
    return sendManagementPage(reply, pool, event, {
      statusCode: 409,
      error: REFUSAL_MESSAGES[result.reason],
    });
  });
}
