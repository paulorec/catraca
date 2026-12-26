import type { EventFormState, EventFormValues } from '../../events/form.js';
import { html, type Html } from '../html.js';

const EMPTY: EventFormState = {
  values: { name: '', startsAt: '', venue: '', capacity: '', price: '' },
  errors: {},
};

export function eventForm(action: string, button: string, state: EventFormState = EMPTY): Html {
  const { values, errors } = state;
  const row = (name: keyof EventFormValues, label: string, attributes: Html): Html => {
    const error = errors[name];
    return html`<p>
        <label>${label} <input name="${name}" value="${values[name]}" ${attributes} required${error && html` aria-invalid="true" aria-describedby="erro-${name}"`}></label>
        ${error && html`<strong id="erro-${name}" role="alert">${error}</strong>`}
      </p>`;
  };
  return html`<form method="post" action="${action}">
      ${row('name', 'Nome', html`type="text"`)}
      ${row('startsAt', 'Início (horário de Brasília)', html`type="datetime-local"`)}
      ${row('venue', 'Local', html`type="text"`)}
      ${row('capacity', 'Lotação', html`type="number" min="1" max="1000000" step="1"`)}
      ${row('price', 'Preço em reais', html`type="text" inputmode="decimal" placeholder="100,00"`)}
      <button>${button}</button>
    </form>`;
}
