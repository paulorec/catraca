import { html, type Html } from './html.js';

export function layout(title: string, content: Html): string {
  return html`<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} · Catraca</title>
  </head>
  <body>
    <main>${content}</main>
  </body>
</html>
`.toString();
}
