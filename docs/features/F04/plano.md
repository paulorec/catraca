# F04: API de parceiros · Plano

Segue a [spec](spec.md). O [contrato](contrato.md) é o que será avaliado.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/partner/routes.ts` | criar |
| `src/app.ts` | alterar: uma linha, registrando o escopo `/api/partner` |
| `test/partner-api.test.ts` | criar |

## Etapas

Cada etapa termina com `npm run gates` passando.

### 1. Escopo, chave e erros

Hook `onRequest` da chave, `setNotFoundHandler`, `setErrorHandler` e leitor só de JSON.

**Testar:** 401 nas três rotas, sem chave e com chave errada, inclusive com corpo quebrado e em rota desconhecida.

### 2. Listagem

`GET /events`.

**Testar:** conjunto exato de campos; `startsAt` com `-03:00`; rascunho e cancelado ausentes; esgotado com 0.

### 3. Compra

`POST /events/{eventId}/purchases`.

**Testar:** cada corpo inválido dá 422, inclusive formulário e JSON `null`; ordem 401, 422, 404, 409; ingresso sem participante; 30 requisições simultâneas.

### 4. Consulta

`GET /tickets/{ticketId}`.

**Testar:** ingresso dos dois canais; os cinco status; `checkedIn` falso e, com `checked_in_at` preenchido no banco, verdadeiro; 404.

### 5. Fechamento

Rodar `npm run gates` e `npm run up`; percorrer o contrato inteiro uma vez, como ensaio. Atualizar a entrada de F04 em `docs/estado.json` para `em_avaliacao`. O ensaio não substitui a avaliação, que é feita por outro agente.

**Testar:** Todos os itens do contrato.

## Cuidados

- Trabalhar só com F01 a F03. Não usar nem esperar F05 e F06.
- Não duplicar regra de venda: se faltar algo em `purchaseTicket`, corrigir a spec de F03 antes.
