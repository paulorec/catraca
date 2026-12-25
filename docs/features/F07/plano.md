# F07: Cancelamento · Plano

Segue a [spec](spec.md). O [contrato](contrato.md) é o que será avaliado.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/events/cancel.ts` | criar |
| `src/web/organizer/cancel-section.ts, src/web/organizer/cancel-routes.ts` | criar |
| `src/web/organizer/sections.ts, src/web/organizer/area.ts` | alterar: uma linha em cada |
| `test/cancel.test.ts, test/cancel-integration.test.ts` | criar |

## Etapas

Cada etapa termina com `npm run gates` passando.

### 1. Serviço

`cancelEvent`, em uma transação.

**Testar:** confirmado (com e sem check-in), pendente e recusado; rascunho, já cancelado e dono errado; `occupied_seats` em 0; erro no meio desfaz tudo.

### 2. Concorrência

Cancelar durante compras e durante respostas do gateway, em 10 repetições.

**Testar:** nenhum ingresso `pending` ou `confirmed` no fim; sem deadlock; vagas nunca negativas; `settleTicket` depois do cancelamento devolve `false`.

### 3. Seção e rota

Botão na página de gestão e `POST …/cancelar`.

**Testar:** seção só em publicado; 303, 404 e 409; edição e publicação recusadas depois.

### 4. Integração

`test/cancel-integration.test.ts`: cancelar e consultar todas as superfícies.

**Testar:** vitrine, listagem e compra da API, consulta do ingresso, `Meus ingressos`, check-in e painel.

### 5. Fechamento

Rodar `npm run gates` e `npm run up`; percorrer o contrato inteiro uma vez, como ensaio. Atualizar a entrada de F07 em `docs/estado.json` para `em_avaliacao`. O ensaio não substitui a avaliação, que é feita por outro agente.

**Testar:** Todos os itens do contrato.

## Cuidados

- Se API, check-in ou painel reagirem mal ao cancelamento, corrigir na origem, com teste, e registrar na spec da feature.
