import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.js';
import { listEventsOnSale } from '../events/catalog.js';
import { formatBRL, formatDateTime } from '../format.js';
import { html } from './html.js';
import { sendPage } from './page.js';

/** Vitrine. */
export function homeRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  app.get('/', async (_request, reply) => {
    const events = await listEventsOnSale(pool);
    const list = html`<ul>
      ${events.map(
        (event) => html`<li><a href="/eventos/${event.id}">${event.name}</a> · ${formatDateTime(event.startsAt)} · ${event.venue} · ${formatBRL(event.priceCents)} · ${event.availableSeats > 0 ? `Vagas disponíveis: ${event.availableSeats}` : 'Ingressos esgotados'}</li>`,
      )}
    </ul>`;
    return sendPage(
      reply,
      'Eventos',
      html`<h1>Eventos</h1>
    ${events.length > 0 ? list : html`<p>Nenhum evento à venda.</p>`}`,
    );
  });
}
