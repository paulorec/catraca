import { html } from '../html.js';
import type { ManagementSection } from './sections.js';

/** Só em evento publicado: rascunho não se cancela (D11), e o cancelamento não se repete. */
export const cancelSection: ManagementSection = {
  id: 'cancel',
  render: async ({ event }) =>
    event.status === 'published'
      ? html`<h2>Cancelamento</h2>
    <form method="post" action="/organizador/eventos/${event.id}/cancelar">
      <p>O cancelamento é irreversível</p>
      <button>Cancelar evento</button>
    </form>`
      : null,
};
