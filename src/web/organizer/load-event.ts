import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from '../../db/pool.js';
import { type EventRecord, findOwnedEvent } from '../../events/events.js';
import { field } from '../forms.js';
import { html } from '../html.js';
import { sendPage } from '../page.js';

/** O mesmo 404 para evento inexistente e alheio, sem repetir o id pedido. */
export function sendEventNotFound(reply: FastifyReply): FastifyReply {
  return sendPage(reply, 'Evento não encontrado', html`<h1>Evento não encontrado</h1>`, 404);
}

/**
 * Evento do `:id` da rota, se for do organizador logado. Senão, envia o 404 e devolve `null`:
 * o chamador só encerra. Toda rota de `/organizador/eventos/:id` passa por aqui.
 */
export async function loadOwnedEvent(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
): Promise<EventRecord | null> {
  const id = field(request.params, 'id');
  const event = request.user && (await findOwnedEvent(pool, request.user.id, id));
  if (!event) sendEventNotFound(reply);
  return event;
}
