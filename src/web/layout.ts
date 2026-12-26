import type { User } from '../auth/users.js';
import { html, type Html } from './html.js';

function navigation(user: User | null): Html {
  if (!user) return html`<a href="/entrar">Entrar</a> <a href="/cadastro">Criar conta</a>`;
  return html`${user.role === 'organizer' && html`<a href="/organizador">Área do organizador</a>`}
      ${user.role === 'participant' && html`<a href="/meus-ingressos">Meus ingressos</a>`}
      <span>${user.name}</span>
      <form method="post" action="/sair"><button>Sair</button></form>`;
}

export function layout(title: string, content: Html, user: User | null): string {
  return html`<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} · Catraca</title>
  </head>
  <body>
    <nav>
      <a href="/">Catraca</a>
      ${navigation(user)}
    </nav>
    <main>${content}</main>
  </body>
</html>
`.toString();
}
