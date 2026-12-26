import {
  formatDateTimeLocal,
  formatPriceInput,
  parseDateTimeLocal,
  parsePriceToCents,
} from '../format.js';
import type { EventInput, EventRecord } from './events.js';

const MAX_CAPACITY = 1_000_000;
const MAX_PRICE_CENTS = 100_000_000;

/** Campos do formulário como texto, do jeito que foram digitados. */
export interface EventFormValues {
  name: string;
  startsAt: string;
  venue: string;
  capacity: string;
  price: string;
}

export type EventFormErrors = Partial<Record<keyof EventFormValues, string>>;

export interface EventFormState {
  values: EventFormValues;
  errors: EventFormErrors;
}

export type EventFormResult = { ok: true; input: EventInput } | { ok: false; errors: EventFormErrors };

export function toFormValues(event: EventRecord): EventFormValues {
  return {
    name: event.name,
    startsAt: formatDateTimeLocal(event.startsAt),
    venue: event.venue,
    capacity: String(event.capacity),
    price: formatPriceInput(event.priceCents),
  };
}

export function parseEventForm(values: EventFormValues, now: Date = new Date()): EventFormResult {
  const errors: EventFormErrors = {};

  const name = values.name.trim();
  if (!name) errors.name = 'Informe o nome';

  const startsAt = parseDateTimeLocal(values.startsAt.trim());
  if (!startsAt) errors.startsAt = 'Informe uma data válida';
  else if (startsAt <= now) errors.startsAt = 'A data de início precisa estar no futuro';

  const venue = values.venue.trim();
  if (!venue) errors.venue = 'Informe o local';

  const capacity = /^\d+$/.test(values.capacity.trim()) ? Number(values.capacity) : 0;
  if (capacity < 1 || capacity > MAX_CAPACITY) {
    errors.capacity = 'A lotação precisa ser um número inteiro de 1 a 1.000.000';
  }

  const priceCents = parsePriceToCents(values.price);
  if (!priceCents) {
    errors.price = 'O preço precisa ser maior que zero e ter até 2 casas decimais';
  } else if (priceCents > MAX_PRICE_CENTS) {
    errors.price = 'O preço máximo é R$ 1.000.000,00';
  }

  if (!startsAt || !priceCents || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { name, startsAt, venue, capacity, priceCents } };
}
