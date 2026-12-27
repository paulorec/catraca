import type { Pool } from '../../db/pool.js';
import type { EventRecord } from '../../events/events.js';
import type { Html } from '../html.js';
import { cancelSection } from './cancel-section.js';
import { checkInSection } from './check-in-section.js';
import { panelSection } from './panel-section.js';

/** Seção da página de gestão. Vive em módulo próprio, que não importa `management-page.ts`. */
export interface ManagementSection {
  id: 'panel' | 'check-in' | 'cancel';
  /** `null` omite a seção. `notice` é a mensagem que `sendManagementPage` recebeu para ela. */
  render(ctx: { event: EventRecord; pool: Pool; notice?: string }): Promise<Html | null>;
}

/** Exibidas na ordem da lista. Uma linha por seção, nesta ordem: panel, check-in, cancel. */
export const managementSections: readonly ManagementSection[] = [
  panelSection,
  checkInSection,
  cancelSection,
];
