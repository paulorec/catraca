import type { EventRecord } from '../../events/events.js';

export const EVENT_STATUS_LABELS: Record<EventRecord['status'], string> = {
  draft: 'rascunho',
  published: 'publicado',
  cancelled: 'cancelado',
};
