import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppDeps } from '../../app.js';
import { createEvent, publishEvent, updateEvent } from '../../events/events.js';
import { type EventFormState, type EventFormValues, parseEventForm } from '../../events/form.js';
import { field } from '../forms.js';
import { html } from '../html.js';
import { sendPage } from '../page.js';
import { eventForm } from './event-form.js';
import { loadOwnedEvent, sendEventNotFound } from './load-event.js';
import { sendManagementPage } from './management-page.js';

function readForm(body: unknown): EventFormValues {
  return {
    name: field(body, 'name'),
    startsAt: field(body, 'startsAt'),
    venue: field(body, 'venue'),
    capacity: field(body, 'capacity'),
    price: field(body, 'price'),
  };
}

function sendNewEventPage(
  reply: FastifyReply,
  statusCode = 200,
  form?: EventFormState,
): FastifyReply {
  return sendPage(
    reply,
    'Novo evento',
    html`<h1>Novo evento</h1>
    ${eventForm('/organizador/eventos', 'Criar evento', form)}`,
    statusCode,
  );
}

/** Rotas de `/organizador/eventos`; precisa ser chamada dentro de `organizerArea`, que tem a guarda. */
export function eventRoutes(area: FastifyInstance, { pool }: AppDeps): void {
  area.get('/eventos/novo', async (_request, reply) => sendNewEventPage(reply));

  area.post('/eventos', async (request, reply) => {
    const { user } = request;
    if (!user) throw new Error('Rota de organizador sem usuário: a guarda não rodou');
    const values = readForm(request.body);
    const parsed = parseEventForm(values);
    if (!parsed.ok) return sendNewEventPage(reply, 422, { values, errors: parsed.errors });
    const event = await createEvent(pool, user.id, parsed.input);
    return reply.redirect(`/organizador/eventos/${event.id}`, 303);
  });

  area.get('/eventos/:id', async (request, reply) => {
    const event = await loadOwnedEvent(request, reply, pool);
    if (!event) return reply;
    return sendManagementPage(reply, pool, event);
  });

  area.post('/eventos/:id', async (request, reply) => {
    const event = await loadOwnedEvent(request, reply, pool);
    if (!event) return reply;
    const rejectCancelled = (): Promise<FastifyReply> =>
      sendManagementPage(reply, pool, event, {
        statusCode: 409,
        error: 'Evento cancelado não pode ser alterado',
      });
    if (event.status === 'cancelled') return rejectCancelled();

    const values = readForm(request.body);
    const parsed = parseEventForm(values);
    if (!parsed.ok) {
      const form = { values, errors: parsed.errors };
      return sendManagementPage(reply, pool, event, { statusCode: 422, form });
    }

    const result = await updateEvent(pool, event.organizerId, event.id, parsed.input);
    if (result.ok) return reply.redirect(`/organizador/eventos/${event.id}`, 303);
    switch (result.reason) {
      case 'not_found':
        return sendEventNotFound(reply);
      case 'event_cancelled':
        return rejectCancelled();
      case 'capacity_below_occupied': {
        const errors = { capacity: 'A lotação não pode ser menor que as vagas ocupadas' };
        return sendManagementPage(reply, pool, event, { statusCode: 409, form: { values, errors } });
      }
    }
  });

  area.post('/eventos/:id/publicar', async (request, reply) => {
    const event = await loadOwnedEvent(request, reply, pool);
    if (!event) return reply;
    const result = await publishEvent(pool, event.organizerId, event.id);
    if (result.ok) return reply.redirect(`/organizador/eventos/${event.id}`, 303);
    if (result.reason === 'not_found') return sendEventNotFound(reply);
    return sendManagementPage(reply, pool, event, {
      statusCode: 409,
      error: 'Só rascunho pode ser publicado',
    });
  });
}
