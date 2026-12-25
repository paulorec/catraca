# F03: Vitrine, compra e gateway · Plano

Segue a [spec](spec.md). O [contrato](contrato.md) é o que será avaliado.

## Arquivos

| Arquivo | Ação |
|---|---|
| `migrations/004_tickets.sql` | criar |
| `src/db/transaction.ts, src/events/lock.ts, src/events/catalog.ts` | criar |
| `src/tickets/tickets.ts, purchase.ts, settle.ts, code.ts` | criar |
| `src/gateway/simulated.ts, src/gateway/worker.ts` | criar |
| `src/web/home.ts` | alterar: a página inicial vira a vitrine |
| `src/web/event-page.ts, src/web/my-tickets.ts` | criar |
| `src/web/layout.ts` | alterar: link `Meus ingressos` |
| `src/app.ts, src/main.ts` | alterar: rotas; iniciar e parar o worker |
| `test/app.test.ts` | alterar: página inicial |
| `test/gateway.test.ts, test/purchase.test.ts, test/concurrency.test.ts, test/settle.test.ts, test/storefront.test.ts` | criar |

## Etapas

Cada etapa termina com `npm run gates` passando.

### 1. Migration e consultas

`004_tickets.sql`, `withTransaction`, `lockEvent`, `catalog.ts` e `tickets.ts`.

**Testar:** rollback em erro; `availableSeats` nos três status; só publicados na listagem; código encontrado em minúsculas e com espaços.

### 2. Gateway simulado

`simulateGateway`, pura, com o sorteio injetável.

**Testar:** os cinco finais, com sorteio 0 e quase 1: atrasos dentro das faixas da spec.

### 3. Compra

`purchaseTicket`, com o UPDATE condicional.

**Testar:** cada motivo e a ordem entre eles; preço gravado antes e depois de mudar o preço; cartão com 15, 17 dígitos, espaço e letra; `occupied_seats` sobe 1; formato do código.

### 4. Concorrência

`test/concurrency.test.ts`, com conexões reais.

**Testar:** 30 compras simultâneas com lotação 5, em 10 rodadas: 5 aceitas e 25 `sold_out` em cada; edição de lotação simultânea; ao final, `occupied_seats` = pendentes + confirmados.

### 5. Resposta do gateway

`settleTicket`, `settleDueTickets` e `startGatewayWorker`; ligar em `main.ts`.

**Testar:** aprovação mantém a vaga; recusa libera uma só vez, mesmo chamada em paralelo; ingresso `cancelled` ou `refunded` não muda; nada acontece antes do prazo; pendente criado antes de "reiniciar" é resolvido; `stop()` espera o ciclo atual.

### 6. Páginas

Vitrine, página do evento, compra e `Meus ingressos`.

**Testar:** as quatro situações da área de compra; 303, 404, 409 e 422; ingressos de outra pessoa ausentes; os cinco rótulos.

### 7. Fechamento

Rodar `npm run gates` e `npm run up`; percorrer o contrato inteiro uma vez, como ensaio. Atualizar a entrada de F03 em `docs/estado.json` para `em_avaliacao`. O ensaio não substitui a avaliação, que é feita por outro agente.

**Testar:** Todos os itens do contrato.

## Cuidados

- Nos testes, encurtar o tempo com `gatewayDelayScale` ou alterando `gateway_due_at`; nunca com esperas longas.
- Respeitar a regra de bloqueio da spec: evento primeiro, ingresso depois.
- As interfaces de "Provê" são consumidas por três features em paralelo. Mudá-las exige atualizar as specs de F04 a F07 antes.
