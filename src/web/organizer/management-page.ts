import type { FastifyReply } from 'fastify';
import type { Pool } from '../../db/pool.js';
import { type EventRecord, findOwnedEvent } from '../../events/events.js';
import { type EventFormState, toFormValues } from '../../events/form.js';
import { formatBRL, formatDateTime } from '../../format.js';
import { html } from '../html.js';
import { sendPage } from '../page.js';
import { eventForm } from './event-form.js';
import { EVENT_STATUS_LABELS } from './event-status.js';
import { sendEventNotFound } from './load-event.js';
import { type ManagementSection, managementSections } from './sections.js';

export interface ManagementPageOptions {
  statusCode?: number;
  /** Mensagem geral, no topo da página. */
  error?: string;
  /** Formulário de edição rejeitado; sem ele, o formulário mostra os dados gravados. */
  form?: EventFormState;
  /** Mensagem para uma seção, pelo id dela. */
  notices?: Partial<Record<ManagementSection['id'], string>>;
}

/** Relê o evento antes de renderizar, para mostrar o efeito da ação que acabou de rodar. */
export async function sendManagementPage(
  reply: FastifyReply,
  pool: Pool,
  event: EventRecord,
  options: ManagementPageOptions = {},
): Promise<FastifyReply> {
  const current = await findOwnedEvent(pool, event.organizerId, event.id);
  if (!current) return sendEventNotFound(reply);

  const { statusCode = 200, error, notices = {} } = options;
  const form = options.form ?? { values: toFormValues(current), errors: {} };
  const url = `/organizador/eventos/${current.id}`;
  const sections = await Promise.all(
    managementSections.map(({ id, render }) => {
      const notice = notices[id];
      return render({ event: current, pool, ...(notice !== undefined && { notice }) });
    }),
  );

  return sendPage(
    reply,
    current.name,
    html`<h1>${current.name}</h1>
    ${error && html`<p role="alert">${error}</p>`}
    <ul>
      <li>Status: ${EVENT_STATUS_LABELS[current.status]}</li>
      <li>Início: ${formatDateTime(current.startsAt)}</li>
      <li>Local: ${current.venue}</li>
      <li>Preço: ${formatBRL(current.priceCents)}</li>
      <li>Lotação: ${current.capacity}</li>
    </ul>
    ${current.status === 'draft' && html`<form method="post" action="${url}/publicar"><button>Publicar</button></form>`}
    ${sections}
    ${current.status !== 'cancelled' && html`<h2>Editar evento</h2>
    ${eventForm(url, 'Salvar alterações', form)}`}
    <p><a href="/organizador">Voltar aos eventos</a></p>`,
    statusCode,
  );
}
