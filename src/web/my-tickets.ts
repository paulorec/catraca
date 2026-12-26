import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.js';
import { requireParticipant } from '../auth/guards.js';
import { formatDateTime } from '../format.js';
import { listParticipantTickets, TICKET_STATUS_LABELS } from '../tickets/tickets.js';
import { html } from './html.js';
import { sendPage } from './page.js';

export function myTicketsRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  app.get('/meus-ingressos', { onRequest: requireParticipant }, async (request, reply) => {
    const { user } = request;
    if (!user) throw new Error('Meus ingressos sem usuário: a guarda não rodou');
    const tickets = await listParticipantTickets(pool, user.id);
    const table = html`<table>
      <thead><tr><th>Evento</th><th>Data</th><th>Código</th><th>Status</th></tr></thead>
      <tbody>
        ${tickets.map(
          (ticket) => html`<tr id="${ticket.id}"><td>${ticket.eventName}</td> <td>${formatDateTime(ticket.startsAt)}</td> <td>${ticket.code}</td> <td>${TICKET_STATUS_LABELS[ticket.status]}</td></tr>
        `,
        )}
      </tbody>
    </table>`;
    return sendPage(
      reply,
      'Meus ingressos',
      html`<h1>Meus ingressos</h1>
    ${tickets.length > 0 ? table : html`<p>Você ainda não tem ingressos</p>`}`,
    );
  });
}
