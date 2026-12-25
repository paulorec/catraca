import { expect, it } from 'vitest';
import { html } from '../src/web/html.js';

it('escapa interpolações e preserva trechos criados pela tag', () => {
  const items = ['<b>', '"a" & \'b\''].map((text) => html`<li>${text}</li>`);
  expect(html`<ul>${items}</ul>${null}${0}`.toString()).toBe(
    '<ul><li>&lt;b&gt;</li><li>&quot;a&quot; &amp; &#39;b&#39;</li></ul>0',
  );
});
