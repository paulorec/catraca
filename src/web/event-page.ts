import type { FastifyInstance, FastifyReply } from 'fastify';
import type { AppDeps } from '../app.js';
import { requireParticipant } from '../auth/guards.js';
import type { User } from '../auth/users.js';
import { type EventOnSale, findEventOnSale } from '../events/catalog.js';
import { formatBRL, formatDateTime } from '../format.js';
import { purchaseTicket } from '../tickets/purchase.js';
import { field } from './forms.js';
import { html, type Html } from './html.js';
import { sendPage } from './page.js';

function purchaseArea(event: EventOnSale, user: User | null): Html {
  const url = `/eventos/${event.id}`;
  if (event.availableSeats <= 0) return html`<p>Ingressos esgotados</p>`;
  if (!user) {
    return html`<p><a href="/entrar?next=${encodeURIComponent(url)}">Entrar para comprar</a></p>`;
  }
  if (user.role !== 'participant') return html`<p>Só participantes compram ingressos</p>`;
  return html`<form method="post" action="${url}">
      <p><label>Número do cartão <input name="cardNumber" inputmode="numeric" pattern="[0-9]{16}" maxlength="16" title="16 dígitos, sem espaços" autocomplete="off" required></label></p>
      <button>Comprar</button>
    </form>`;
}

function sendEventPage(
  reply: FastifyReply,
  event: EventOnSale,
  { statusCode = 200, error }: { statusCode?: number; error?: string } = {},
): FastifyReply {
  return sendPage(
    reply,
    event.name,
    html`<h1>${event.name}</h1>
    ${error && html`<p role="alert">${error}</p>`}
    <ul>
      <li>Início: ${formatDateTime(event.startsAt)}</li>
      <li>Local: ${event.venue}</li>
      <li>Preço: ${formatBRL(event.priceCents)}</li>
      ${event.availableSeats > 0 && html`<li>Vagas disponíveis: ${event.availableSeats}</li>`}
    </ul>
    ${purchaseArea(event, reply.request.user)}
    <p><a href="/">Voltar aos eventos</a></p>`,
    statusCode,
  );
}

function sendNotOnSale(reply: FastifyReply): FastifyReply {
  return sendPage(reply, 'Evento não disponível', html`<h1>Evento não disponível</h1>`, 404);
}

/** Página pública do evento e a compra pela vitrine. */
export function eventPageRoutes(app: FastifyInstance, { config, pool }: AppDeps): void {
  app.get('/eventos/:id', async (request, reply) => {
    const event = await findEventOnSale(pool, field(request.params, 'id'));
    return event ? sendEventPage(reply, event) : sendNotOnSale(reply);
  });

  app.post('/eventos/:id', { onRequest: requireParticipant }, async (request, reply) => {
    const { user } = request;
    if (!user) throw new Error('Compra sem usuário: a guarda não rodou');
    const eventId = field(request.params, 'id');
    const result = await purchaseTicket(
      { pool, gatewayDelayScale: config.gatewayDelayScale },
      {
        eventId,
        buyerEmail: user.email,
        cardNumber: field(request.body, 'cardNumber'),
        participantId: user.id,
      },
    );
    if (result.ok) return reply.redirect(`/meus-ingressos#${result.ticket.id}`, 303);

    const event = await findEventOnSale(pool, eventId);
    if (!event || result.reason === 'event_not_available') return sendNotOnSale(reply);
    if (result.reason === 'sold_out') {
      // Uma vaga pode ter sido liberada depois da recusa; a página mostra o que valeu na tentativa.
      return sendEventPage(reply, { ...event, availableSeats: 0 }, { statusCode: 409 });
    }
    return sendEventPage(reply, event, {
      statusCode: 422,
      error: 'O cartão precisa ter 16 dígitos',
    });
  });
}
