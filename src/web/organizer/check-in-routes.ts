import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../../app.js';
import { CHECK_IN_MESSAGES, checkIn } from '../../check-in/check-in.js';
import { field } from '../forms.js';
import { loadOwnedEvent } from './load-event.js';
import { sendManagementPage } from './management-page.js';

/** Rota do check-in; precisa ser chamada dentro de `organizerArea`, que tem a guarda. */
export function checkInRoutes(area: FastifyInstance, { pool }: AppDeps): void {
  area.post('/eventos/:id/check-in', async (request, reply) => {
    const event = await loadOwnedEvent(request, reply, pool);
    if (!event) return reply;
    const result = await checkIn(pool, event.id, field(request.body, 'code'));
    // Resposta direta, sem redirecionar, para o código não ir parar na URL.
    return sendManagementPage(reply, pool, event, {
      notices: { 'check-in': CHECK_IN_MESSAGES[result] },
    });
  });
}
