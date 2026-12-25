# F03: Vitrine, compra e gateway · Spec

Critérios: [PRD, F03](../../PRD.md#f03-vitrine-compra-e-gateway). Fonte de verdade: [brief](../../brief.md).

## Objetivo

Vender ingressos sem nunca passar da lotação, com resposta imediata e confirmação assíncrona, por um serviço que todos os canais usam.

## Regras cobertas

- **R02**: só evento publicado e não cancelado é listado e vendido.
- **R03** (parte): o preço novo vale só para as compras seguintes.
- **R05**, **R06**, **R07**, **R08**, **R09**: por inteiro, para a vitrine; F04 as estende à API.
- **R11** (parte): resposta tardia do gateway não altera ingresso que já não está pendente.

## Provê

### Banco: `migrations/004_tickets.sql`

| Tabela `tickets` | Tipo | Observação |
|---|---|---|
| `id` | `text` PK | `tkt_…` |
| `event_id` | `text NOT NULL` | FK para `events(id)` |
| `participant_id` | `text` | FK para `users(id)`; nulo na venda por parceiro |
| `buyer_email` | `text NOT NULL` | Em minúsculas |
| `code` | `text NOT NULL UNIQUE` | `CHECK (code ~ '^[2-9A-HJKMNP-Y]{8}$')` (D02) |
| `status` | `text NOT NULL DEFAULT 'pending'` | `CHECK`: `pending`, `confirmed`, `declined`, `cancelled` ou `refunded` |
| `price_cents` | `integer NOT NULL` | Preço pago |
| `card_last4` | `text NOT NULL` | Só os 4 últimos dígitos (D17) |
| `gateway_outcome` | `text NOT NULL` | `CHECK`: `approved` ou `declined`; resultado já sorteado |
| `gateway_due_at` | `timestamptz NOT NULL` | Quando a resposta "chega" |
| `checked_in_at` | `timestamptz` | Nasce nulo; **só F05 grava**. `CHECK (checked_in_at IS NULL OR status IN ('confirmed', 'refunded'))` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

Índices: `(event_id, status)`, `(participant_id)` e, parcial, `(gateway_due_at) WHERE status = 'pending'`.

### Módulos

`src/tickets/tickets.ts`

```ts
type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded'
interface Ticket { id: string; eventId: string; participantId: string | null; buyerEmail: string; code: string; status: TicketStatus; priceCents: number; checkedInAt: Date | null; createdAt: Date }
findTicketById(db: Queryable, ticketId: string): Promise<Ticket | null>
findTicketByCode(db: Queryable, code: string): Promise<Ticket | null>
listParticipantTickets(db: Queryable, participantId: string): Promise<Array<Ticket & { eventName: string; startsAt: Date }>>
TICKET_STATUS_LABELS: Record<TicketStatus, string>
```

`src/tickets/purchase.ts`

```ts
purchaseTicket(deps: { pool: Pool; gatewayDelayScale: number }, request: { eventId: string; buyerEmail: string; cardNumber: string; participantId: string | null }): Promise<{ ok: true; ticket: Ticket } | { ok: false; reason: 'invalid_request' | 'event_not_available' | 'sold_out' }>
```

`src/events/catalog.ts`

```ts
availableSeats(event: Pick<EventRecord, 'status' | 'capacity' | 'occupiedSeats'>): number
listEventsOnSale(db: Queryable): Promise<Array<EventRecord & { availableSeats: number }>>
findEventOnSale(db: Queryable, eventId: string): Promise<(EventRecord & { availableSeats: number }) | null>
toOffsetIso(date: Date): string
```

`src/db/transaction.ts`

```ts
withTransaction<T>(pool: Pool, fn: (client: pg.PoolClient) => Promise<T>): Promise<T>
```

`src/events/lock.ts`

```ts
lockEvent(client: pg.PoolClient, eventId: string): Promise<EventRecord | null>
```

`src/gateway/simulated.ts`

```ts
simulateGateway(cardNumber: string, random?: () => number): { outcome: 'approved' | 'declined'; delayMs: number }
```

`src/tickets/settle.ts`

```ts
settleTicket(pool: Pool, ticketId: string): Promise<boolean>
settleDueTickets(pool: Pool): Promise<number>
```

`src/gateway/worker.ts`

```ts
startGatewayWorker(deps: { pool: Pool; log: FastifyBaseLogger; intervalMs?: number }): { stop(): Promise<void> }
```

- `purchaseTicket` valida o e-mail e o cartão, normaliza o e-mail e devolve os motivos nesta ordem: `invalid_request`, `event_not_available`, `sold_out`. É a **única** forma de criar ingresso.
- `availableSeats` é o **único** cálculo de vagas disponíveis: 0 em evento cancelado; nos demais, `capacity - occupiedSeats`.
- `listEventsOnSale` e `findEventOnSale` só devolvem evento com status `published`, inclusive os esgotados; a lista vem por data de início e, em empate, por id.
- `toOffsetIso` devolve a data no formato da API, como `2027-01-15T21:00:00-03:00` (D19).
- `findTicketByCode` ignora espaços nas pontas e diferença de caixa, e busca em todos os eventos: conferir o evento é de quem chama.
- `listParticipantTickets` devolve os mais recentes primeiro.
- `TICKET_STATUS_LABELS`: `pendente`, `confirmado`, `recusado`, `cancelado` e `estornado`, na ordem de `TicketStatus`.
- `lockEvent` faz `SELECT … FOR UPDATE` do evento, dentro da transação do chamador.
- `withTransaction` abre a transação, confirma no sucesso e desfaz no erro.

### Regra de bloqueio (vale para F03, F05 e F07)

Toda transação que altera um ingresso existente bloqueia **primeiro o evento** (`lockEvent`) e **só depois** lê e altera o ingresso. A compra segue a mesma ordem, porque o UPDATE do contador já bloqueia a linha do evento. Isso serializa compra, resposta do gateway, check-in e cancelamento de um mesmo evento, e evita deadlock.

### Rotas e páginas

| Rota | Campos | Resultado |
|---|---|---|
| `GET /` | nenhum | Vitrine: cada evento à venda com link para `/eventos/{id}`, nome, data, local, preço e `Vagas disponíveis: N`, ou `Ingressos esgotados` se N for 0 |
| `GET /eventos/{id}` | nenhum | Página do evento: nome, data, local, `Preço: R$ 100,00`, `Vagas disponíveis: N` (se N > 0) e a área de compra. Fora de venda: 404 |
| `POST /eventos/{id}` | `cardNumber` | 303 para `/meus-ingressos#{ticketId}`. Cartão inválido: 422. Sem vaga: 409. Fora de venda: 404 |
| `GET /meus-ingressos` | nenhum | Tabela de ingressos do participante |

A área de compra em `/eventos/{id}` depende de quem vê e das vagas, nesta ordem:

1. Sem vaga: `Ingressos esgotados`, sem formulário, para qualquer pessoa.
2. Visitante: link `Entrar para comprar`, para `/entrar?next=/eventos/{id}` (codificado).
3. Organizador: `Só participantes compram ingressos`, sem formulário.
4. Participante: formulário com o campo `Número do cartão` e o botão `Comprar`.

`/meus-ingressos` usa uma tabela com uma linha `<tr id="{ticketId}">` por ingresso, nas colunas, nesta ordem: `Evento`, `Data`, `Código`, `Status`. O link `Meus ingressos` entra na navegação do participante. `POST /eventos/{id}` e `GET /meus-ingressos` usam `requireParticipant`.

### Mensagens

`Ingressos esgotados` · `O cartão precisa ter 16 dígitos` · `Evento não disponível` · `Só participantes compram ingressos` · `Você ainda não tem ingressos`

## Consome

**De F01** (assinaturas copiadas da spec de F01):

```ts
interface User { id: string; name: string; email: string; role: 'organizer' | 'participant' }  // src/auth/users.ts: id e e-mail do comprador
type Queryable = Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>  // src/db/pool.ts: tipo de conexão
request.user: User | null  // src/auth/hook.ts: quem está vendo ou comprando
requireParticipant(request: FastifyRequest, reply: FastifyReply): Promise<void>  // src/auth/guards.ts: guarda da compra e de Meus ingressos
sendPage(reply: FastifyReply, title: string, content: Html, statusCode?: number): FastifyReply  // src/web/page.ts: envio das páginas
normalizeEmail(value: string): string  // src/auth/email.ts: e-mail do comprador
isValidEmail(value: string): boolean  // src/auth/email.ts: validação do e-mail do comprador
newId(prefix: 'usr' | 'evt' | 'tkt'): string  // src/ids.ts: id `tkt_…`
```

**De F02** (assinaturas copiadas da spec de F02):

```ts
interface EventRecord { id: string; organizerId: string; name: string; startsAt: Date; venue: string; capacity: number; priceCents: number; status: 'draft' | 'published' | 'cancelled'; occupiedSeats: number }  // src/events/events.ts: evento
toEventRecord(row: EventRow): EventRecord  // src/events/events.ts: conversão das linhas de `events`
formatBRL(cents: number): string  // src/format.ts: preço
formatDateTime(date: Date): string  // src/format.ts: data
```

Tabela `events` de F02: lê `status`, `capacity`, `price_cents` e `occupied_seats`; altera só `occupied_seats`.
Do harness: `Config.gatewayDelayScale`.

## Decisões técnicas

### Vagas sob concorrência (R07, D13)

A compra roda em uma transação curta:

```sql
UPDATE events SET occupied_seats = occupied_seats + 1
 WHERE id = $1 AND status = 'published' AND occupied_seats < capacity
RETURNING price_cents;
```

- Compras simultâneas do mesmo evento esperam na linha. Ao obter o bloqueio, o PostgreSQL (`READ COMMITTED`) **reavalia o `WHERE` com o valor já atualizado**, então a sexta compra de um evento de 5 vagas não casa com nenhuma linha.
- Uma linha: insere o ingresso `pending` com o `price_cents` devolvido, que é o preço vigente naquele instante (R03).
- Nenhuma linha: lê o status do evento para decidir entre `event_not_available` e `sold_out`.
- Segunda barreira: a restrição `events_seats_within_capacity`.
- Invariante: `occupied_seats` é igual ao total de ingressos `pending` + `confirmed` do evento.
- O código é inserido com `ON CONFLICT (code) DO NOTHING`; em colisão, gera outro, até 5 tentativas.

### Gateway assíncrono (R06, R08, D14)

- Na compra, `simulateGateway` decide resultado e atraso pelo final do cartão, e os dois são gravados: `gateway_outcome` e `gateway_due_at = clock_timestamp() + atraso × gatewayDelayScale`. A resposta HTTP não espera nada além dessa transação.

| Final | Resultado | Atraso sorteado | Faixa do brief |
|---|---|---|---|
| 0001 | aprovado | 2,0 a 4,4 s | 2 a 5 s |
| 0002 | recusado | 2,0 a 4,4 s | 2 a 5 s |
| 0003 | aprovado | 30 a 39 s | 30 a 40 s |
| 0004 | recusado | 30 a 39 s | 30 a 40 s |
| outro | recusado | 2,0 a 4,4 s | 2 a 5 s |

- A folga no teto cobre o intervalo do worker (250 ms) e o tempo da transação.
- `startGatewayWorker` roda no processo do app, iniciado em `main.ts` depois do `listen` e parado antes de fechar o pool. A cada ciclo chama `settleDueTickets`, que busca pendentes com `gateway_due_at` vencido e chama `settleTicket` para cada um. Ciclos não se sobrepõem, e um erro em um ingresso é registrado sem parar os demais.
- Como o estado está todo no banco, reiniciar o app não perde respostas: as vencidas são aplicadas no primeiro ciclo.

`settleTicket`, em uma transação:

1. `lockEvent` do evento do ingresso.
2. `UPDATE tickets SET status = $novo WHERE id = $1 AND status = 'pending'`.
3. Só se uma linha mudou **e** o resultado foi recusa: `occupied_seats = occupied_seats - 1`.

Devolve `true` se mudou algo. Resposta tardia ou repetida não casa com `status = 'pending'`: não muda o status nem libera vaga de novo (R11).

### Outras

- Cartão: aceito só se casar com `^[0-9]{16}$`. O número completo nunca é gravado nem registrado em log.
- `buildApp` não inicia o worker: nos testes, chama-se `settleDueTickets` ou se inicia o worker explicitamente.

## Interpretações do brief

- **Interpretação:** a faixa de atraso vale da compra até a mudança de status, não só até a resposta do gateway.
- **Interpretação:** evento esgotado continua na vitrine, com `Ingressos esgotados`, pois R02 só exclui rascunho e cancelado (D09).
- **Interpretação:** "o participante vê o código de cada ingresso" vale em qualquer status, inclusive pendente.
- **Interpretação:** nada impede o mesmo participante de comprar mais de um ingresso do evento, uma compra por vez.
