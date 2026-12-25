# F07: Cancelamento · Spec

Critérios: [PRD, F07](../../PRD.md#f07-cancelamento). Fonte de verdade: [brief, R11](../../brief.md#regras).

## Objetivo

Permitir que o organizador cancele um evento publicado, de forma irreversível, com efeito imediato e coerente em venda, API, check-in e painel.

## Regras cobertas

- **R11**, por inteiro. **R04** (parte): cancela na página de gestão. **R05** (parte): vagas disponíveis zero. **R13** (parte): só o dono cancela.

## Provê

### Módulos

`src/events/cancel.ts`

```ts
cancelEvent(pool: Pool, organizerId: string, eventId: string): Promise<{ ok: true } | { ok: false; reason: 'not_found' | 'not_published' | 'already_cancelled' }>
```

`src/web/organizer/cancel-section.ts` exporta a `ManagementSection` de id `cancel`; `src/web/organizer/cancel-routes.ts`, a rota. Não há migration.

### Rota e seção

| Rota | Campos | Resultado |
|---|---|---|
| `POST /organizador/eventos/{id}/cancelar` | nenhum | 303 para a página de gestão. Rascunho ou já cancelado: 409. Evento alheio ou inexistente: 404 |

A seção só aparece em evento publicado: o texto `O cancelamento é irreversível` e o botão `Cancelar evento`. Depois do cancelamento, a página mostra `Status: cancelado`, sem formulário de edição, sem `Publicar` e sem `Cancelar evento`. Painel e check-in continuam.

### Mensagens

`O cancelamento é irreversível` · `Só evento publicado pode ser cancelado` (rascunho) · `Evento cancelado não pode ser alterado` (já cancelado)

## Consome

**De F02** (assinaturas copiadas da spec de F02):

```ts
interface EventRecord { id: string; organizerId: string; name: string; startsAt: Date; venue: string; capacity: number; priceCents: number; status: 'draft' | 'published' | 'cancelled'; occupiedSeats: number }  // src/events/events.ts: evento e status
loadOwnedEvent(request: FastifyRequest, reply: FastifyReply, pool: Pool): Promise<EventRecord | null>  // src/web/organizer/load-event.ts: 404 para evento alheio ou inexistente; o `organizerId` do evento carregado vai para `cancelEvent`
interface ManagementSection { id: 'panel' | 'check-in' | 'cancel'; render(ctx: { event: EventRecord; pool: Pool; notice?: string }): Promise<Html | null> }  // src/web/organizer/sections.ts: contrato da seção
managementSections: readonly ManagementSection[]  // src/web/organizer/sections.ts: registro da seção
sendManagementPage(reply: FastifyReply, pool: Pool, event: EventRecord, options?: { statusCode?: number; error?: string; form?: EventFormState; notices?: Partial<Record<ManagementSection['id'], string>> }): Promise<FastifyReply>  // src/web/organizer/management-page.ts: resposta 409 com `error`
updateEvent(db: Queryable, organizerId: string, eventId: string, input: EventInput): Promise<{ ok: true; event: EventRecord } | { ok: false; reason: 'not_found' | 'event_cancelled' | 'capacity_below_occupied' }>  // src/events/events.ts: já recusa evento cancelado
publishEvent(db: Queryable, organizerId: string, eventId: string): Promise<{ ok: true } | { ok: false; reason: 'not_found' | 'not_draft' }>  // src/events/events.ts: já recusa evento que não é rascunho
```

**De F03** (assinaturas copiadas da spec de F03):

```ts
lockEvent(client: pg.PoolClient, eventId: string): Promise<EventRecord | null>  // src/events/lock.ts: bloqueio do evento antes dos ingressos
withTransaction<T>(pool: Pool, fn: (client: pg.PoolClient) => Promise<T>): Promise<T>  // src/db/transaction.ts: transação do cancelamento
settleTicket(pool: Pool, ticketId: string): Promise<boolean>  // src/tickets/settle.ts: só altera ingresso pendente, o que neutraliza a resposta tardia
availableSeats(event: Pick<EventRecord, 'status' | 'capacity' | 'occupiedSeats'>): number  // src/events/catalog.ts: zero em evento cancelado
```

- Tabela `tickets` de F03: altera `status`. Tabela `events` de F02: altera `status` e `occupied_seats`.
- **De F04, F05 e F06**, F07 consome comportamento, não código: a listagem e a compra filtram por `published`, o check-in responde `Evento cancelado` e o painel conta por status. Nenhuma delas deve precisar de mudança; se precisar, é defeito da feature correspondente.

## Decisões técnicas

- **Uma transação** (D15):
  1. `lockEvent`; confere dono e status `published`.
  2. `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
  3. `UPDATE events SET status = 'cancelled', occupied_seats = 0`.
- **Contra compra simultânea**: as duas disputam a linha do evento. Se a compra vence, o cancelamento espera e alcança o ingresso novo; se o cancelamento vence, a compra reavalia `status = 'published'` e é recusada.
- **Contra resposta do gateway**: `settleTicket` também bloqueia o evento primeiro. Se vence, o ingresso já está em estado final e é estornado; se perde, o `WHERE status = 'pending'` não casa e nenhuma vaga é liberada de novo.
- **Prazo**: a mudança é imediata; os 10 s de R11 são só o teto.
- `checked_in_at` é preservado (D16).
- Sem controle de versão da página: cancelar a partir de uma página aberta antes das últimas vendas funciona.

## Interpretações do brief

- **Interpretação:** só evento publicado pode ser cancelado; rascunho continua rascunho (D11).
- **Interpretação:** cancelar de novo é recusado, não tratado como sucesso.
- **Interpretação:** ingressos recusados continuam recusados, porque R11 só fala de confirmados e pendentes.
