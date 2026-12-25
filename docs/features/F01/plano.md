# F01: Contas e acesso · Plano

Segue a [spec](spec.md). O [contrato](contrato.md) é o que será avaliado.

## Arquivos

| Arquivo | Ação |
|---|---|
| `package.json, package-lock.json` | alterar: `@fastify/cookie` 11.1.6 e `@fastify/formbody` 9.0.2 |
| `migrations/002_sessions.sql` | criar |
| `src/ids.ts` | criar |
| `src/db/pool.ts` | alterar: tipo `Queryable` |
| `src/auth/email.ts, users.ts, sessions.ts, hook.ts, guards.ts` | criar |
| `src/web/page.ts` | criar |
| `src/web/layout.ts` | alterar: navegação por papel |
| `src/web/auth-routes.ts` | criar: `/cadastro`, `/entrar`, `/sair` |
| `src/web/organizer/area.ts` | criar |
| `src/app.ts, src/main.ts` | alterar: `buildApp` assíncrona, plugins, hook e rotas |
| `test/support.ts` | alterar: criar app, entrar como usuário e enviar formulário |
| `test/app.test.ts` | alterar: `await buildApp` |
| `test/auth.test.ts, test/access.test.ts` | criar |

## Etapas

Cada etapa termina com `npm run gates` passando.

### 1. Migration e utilitários

Criar `002_sessions.sql`, `newId`, `normalizeEmail`, `isValidEmail` e `Queryable`.

**Testar:** a migration aplica em banco vazio; e-mails válidos e inválidos; formato do ID.

### 2. Serviços de usuário e sessão

`createParticipant`, `authenticate`, `createSession`, `findSessionUser` e `deleteSession`.

**Testar:** e-mail repetido com outra caixa, inclusive em dois cadastros simultâneos; senha errada; sessão expirada ou apagada devolve `null`; o token puro não está no banco.

### 3. Servidor assíncrono, sessão e páginas

Registrar cookie e formbody, o hook que preenche `request.user`, `sendPage` e a navegação.

**Testar:** cookie válido, inválido e ausente; a página inicial e `/health` continuam funcionando.

### 4. Cadastro, login e saída

Rotas, validações, mensagens e `next` seguro.

**Testar:** cada mensagem da spec; campo `role` ignorado; senha não volta no HTML; `next=//exemplo.com` cai no destino padrão; cookie antigo não vale depois de sair.

### 5. Área de organizador

`organizerArea` com guarda `onRequest` e `setNotFoundHandler` próprios.

**Testar:** visitante, participante e organizador em `/organizador`, em endereço inexistente abaixo dela e em `/%6Frganizador`.

### 6. Fechamento

Rodar `npm run gates` e `npm run up`; percorrer o contrato inteiro uma vez, como ensaio. Atualizar a entrada de F01 em `docs/estado.json` para `em_avaliacao`. O ensaio não substitui a avaliação, que é feita por outro agente.

**Testar:** Todos os itens do contrato.

## Cuidados

- Os testes compartilham um banco: cada um cria os próprios usuários, com e-mail único. Não apagar contas da seed que outro teste use.
