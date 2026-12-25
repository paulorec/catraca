# F04: API de parceiros · Spec

Critérios: [PRD, F04](../../PRD.md#f04-api-de-parceiros). Fonte de verdade: [brief, API de parceiros](../../brief.md#api-de-parceiros-contrato-fixo).

## Objetivo

Expor a venda a sistemas externos exatamente no contrato fixo do brief, sem regra de venda própria: toda decisão vem do serviço de F03.

## Regras cobertas

- **R02**, **R05**, **R06**, **R07**, no canal da API.
- **R08**, **R09** (parte): consulta de status e código por `ticketId`.
- **R11** (parte): evento cancelado fora da listagem e da venda.

## Provê

### Módulo

`src/partner/routes.ts`

```ts
partnerApi(scope: FastifyInstance, deps: AppDeps): Promise<void>
```

`partnerApi` é registrada em `src/app.ts` com o prefixo `/api/partner`. Não há migration.

### Rotas

| Rota | Sucesso | Erros, nesta ordem |
|---|---|---|
| `GET /api/partner/events` | 200, array de `{ id, name, startsAt, priceCents, availableSeats }` | 401 |
| `POST /api/partner/events/{eventId}/purchases` | 202, `{ ticketId, code, status }` | 401, 422, 404, 409 |
| `GET /api/partner/tickets/{ticketId}` | 200, `{ ticketId, code, eventId, status, checkedIn }` | 401, 404 |

| HTTP | Corpo | Quando |
|---|---|---|
| 401 | `{"error":"unauthorized"}` | `X-Api-Key` ausente ou errada |
| 422 | `{"error":"invalid_request"}` | Corpo inválido (motivo `invalid_request` ou falha de leitura) |
| 404 | `{"error":"event_not_available"}` | Motivo `event_not_available` |
| 409 | `{"error":"sold_out"}` | Motivo `sold_out` |
| 404 | `{"error":"ticket_not_found"}` | Consulta de ingresso inexistente |

Rota desconhecida sob o prefixo, com chave válida: 404 `{"error":"not_found"}`. Falha inesperada: 500 `{"error":"internal_error"}`, sem detalhes.

## Consome

**De F03** (assinaturas copiadas da spec de F03):

```ts
purchaseTicket(deps: { pool: Pool; gatewayDelayScale: number }, request: { eventId: string; buyerEmail: string; cardNumber: string; participantId: string | null }): Promise<{ ok: true; ticket: Ticket } | { ok: false; reason: 'invalid_request' | 'event_not_available' | 'sold_out' }>  // src/tickets/purchase.ts: compra, com `participantId: null`
listEventsOnSale(db: Queryable): Promise<Array<EventRecord & { availableSeats: number }>>  // src/events/catalog.ts: listagem
findTicketById(db: Queryable, ticketId: string): Promise<Ticket | null>  // src/tickets/tickets.ts: consulta
interface Ticket { id: string; eventId: string; participantId: string | null; buyerEmail: string; code: string; status: TicketStatus; priceCents: number; checkedInAt: Date | null; createdAt: Date }  // src/tickets/tickets.ts: resposta da compra e da consulta
toOffsetIso(date: Date): string  // src/events/catalog.ts: campo `startsAt`
```

- `checkedIn` é `ticket.checkedInAt !== null`. F04 lê o campo que F03 criou e não depende de F05.
- `status` é o próprio `TicketStatus`, sem tradução.
- Do harness: `Config.partnerApiKey` e `Config.gatewayDelayScale`.

## Decisões técnicas

- **Chave antes de tudo**: verificada em um hook `onRequest` do escopo, antes da leitura do corpo; por isso 401 vence 422. O escopo tem o próprio `setNotFoundHandler`, para a chave valer também em rota desconhecida.
- **Comparação da chave** com `timingSafeEqual` sobre o SHA-256 dos dois valores.
- **Só JSON**: o escopo remove os leitores de corpo herdados (o app aceita formulários por causa de F01) e registra só `application/json`. O `setErrorHandler` do escopo converte JSON quebrado, corpo vazio e `Content-Type` ausente ou diferente em 422 (D20).
- **Forma do corpo**: precisa ser um objeto em que `buyerEmail` e `cardNumber` são strings; o conteúdo é validado por `purchaseTicket`. Campos extras são ignorados.
- **Campos exatos**: cada resposta é montada campo a campo, sem repassar o objeto interno.
- A sessão por cookie é ignorada nestas rotas.

## Interpretações do brief

- **Interpretação:** "corpo inválido" inclui JSON quebrado, corpo ausente, `Content-Type` errado e campo de tipo errado (`cardNumber` numérico).
- **Interpretação:** evento esgotado continua na listagem, com `availableSeats` 0, como mostra o passo 6 do fluxo.
- **Interpretação:** cada POST aceito é uma compra nova; não há idempotência.
