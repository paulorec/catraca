import { formatBRL } from '../../format.js';
import { loadPanel } from '../../panel/panel.js';
import { html } from '../html.js';
import type { ManagementSection } from './sections.js';

export const panelSection: ManagementSection = {
  id: 'panel',
  async render({ event, pool }) {
    const panel = await loadPanel(pool, event.id);
    return html`<section id="panel">
      <h2>Painel</h2>
      <dl>
        <dt>Confirmados</dt><dd>${panel.confirmed}</dd>
        <dt>Pendentes</dt><dd>${panel.pending}</dd>
        <dt>Check-ins</dt><dd>${panel.checkIns}</dd>
        <dt>Vagas disponíveis</dt><dd>${panel.availableSeats}</dd>
        <dt>Receita</dt><dd>${formatBRL(panel.revenueCents)}</dd>
        <dt>Estornados</dt><dd>${panel.refunded}</dd>
      </dl>
    </section>`;
  },
};
