import { html } from '../html.js';
import type { ManagementSection } from './sections.js';

/** Aparece em qualquer status do evento, inclusive cancelado (D12). */
export const checkInSection: ManagementSection = {
  id: 'check-in',
  // Sem `required`: o código vazio também recebe a resposta de R10.
  render: async ({ event, notice }) => html`<h2>Check-in</h2>
    <form method="post" action="/organizador/eventos/${event.id}/check-in">
      <p><label>Código do ingresso <input name="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false"></label></p>
      <button>Validar</button>
    </form>
    ${notice !== undefined && html`<p id="check-in-result" role="status">${notice}</p>`}`,
};
