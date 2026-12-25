# F05: Check-in · Spec

Critérios: [PRD, F05](../../PRD.md#f05-check-in). Fonte de verdade: [brief, R10](../../brief.md#regras).

## Objetivo

Permitir que o organizador confira o código na entrada e receba uma das cinco respostas de R10, sem deixar o mesmo ingresso entrar duas vezes.

## Regras cobertas

- **R10**, por inteiro. **R04** (parte): o check-in fica na página de gestão. **R13** (parte): só o dono faz check-in.

## Provê

### Módulos

`src/check-in/check-in.ts`

```ts
checkIn(pool: Pool, eventId: string, code: string): Promise<'invalid_ticket' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'granted'>
CHECK_IN_MESSAGES: Record<Awaited<ReturnType<typeof checkIn>>, string>
```

`src/web/organizer/check-in-section.ts` exporta a `ManagementSection` de id `check-in`; `src/web/organizer/check-in-routes.ts`, a rota. Não há migration: F05 é a única feature que grava `tickets.checked_in_at`.

### Rota e seção

| Rota | Campos | Resultado |
|---|---|---|
| `POST /organizador/eventos/{id}/check-in` | `code` | 200 com a página de gestão e a mensagem do resultado. Evento alheio ou inexistente: 404 |

A seção tem o título `Check-in`, o campo `Código do ingresso` e o botão `Validar`, e aparece em qualquer status do evento, inclusive cancelado (D12). O resultado aparece em `<p id="check-in-result" role="status">MENSAGEM</p>`, só como resposta a um envio.

### Mensagens

Vale a primeira situação verdadeira, na ordem:

| Ordem | Resultado | Situação | Mensagem |
|---|---|---|---|
| 1 | `invalid_ticket` | Código vazio, inexistente ou de outro evento | `Ingresso inválido para este evento` |
| 2 | `event_cancelled` | Evento cancelado | `Evento cancelado` |
| 3 | `not_confirmed` | Status diferente de `confirmed` | `Ingresso não confirmado` |
| 4 | `already_used` | `checked_in_at` preenchido | `Ingresso já utilizado` |
| 5 | `granted` | Nenhuma das anteriores | `Entrada liberada` |

## Consome

**De F02** (assinaturas copiadas da spec de F02):

```ts
interface EventRecord { id: string; organizerId: string; name: string; startsAt: Date; venue: string; capacity: number; priceCents: number; status: 'draft' | 'published' | 'cancelled'; occupiedSeats: number }  // src/events/events.ts: evento da página, inclusive o status
loadOwnedEvent(request: FastifyRequest, reply: FastifyReply, pool: Pool): Promise<EventRecord | null>  // src/web/organizer/load-event.ts: 404 para evento alheio ou inexistente
interface ManagementSection { id: 'panel' | 'check-in' | 'cancel'; render(ctx: { event: EventRecord; pool: Pool; notice?: string }): Promise<Html | null> }  // src/web/organizer/sections.ts: contrato da seção
managementSections: readonly ManagementSection[]  // src/web/organizer/sections.ts: registro da seção
sendManagementPage(reply: FastifyReply, pool: Pool, event: EventRecord, options?: { statusCode?: number; error?: string; form?: EventFormState; notices?: Partial<Record<ManagementSection['id'], string>> }): Promise<FastifyReply>  // src/web/organizer/management-page.ts: resposta com `notices: { "check-in": mensagem }`
```

**De F03** (assinaturas copiadas da spec de F03):

```ts
interface Ticket { id: string; eventId: string; participantId: string | null; buyerEmail: string; code: string; status: TicketStatus; priceCents: number; checkedInAt: Date | null; createdAt: Date }  // src/tickets/tickets.ts: status, evento e `checkedInAt`
findTicketByCode(db: Queryable, code: string): Promise<Ticket | null>  // src/tickets/tickets.ts: busca do código, já normalizado
lockEvent(client: pg.PoolClient, eventId: string): Promise<EventRecord | null>  // src/events/lock.ts: bloqueio do evento antes de ler o ingresso
withTransaction<T>(pool: Pool, fn: (client: pg.PoolClient) => Promise<T>): Promise<T>  // src/db/transaction.ts: transação do check-in
```

Tabela `tickets` de F03: grava só `checked_in_at`. A guarda de organizador de F01 chega pelo escopo em que F02 registra as rotas.

## Decisões técnicas

- **Uma transação, evento primeiro**: `lockEvent`, depois `findTicketByCode` na mesma conexão, depois a decisão. O bloqueio serializa check-ins simultâneos do mesmo código, a resposta do gateway e o cancelamento.
- **Gravação condicional** como segunda barreira: `UPDATE tickets SET checked_in_at = now() WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`.
- **Resposta direta, sem redirecionamento**, para o código não ir parar na URL. Recarregar reenvia o formulário e mostra `Ingresso já utilizado`, sem efeito colateral.
- F05 já trata evento cancelado, porque o status vem de F02; F07 passa a produzi-lo.

## Interpretações do brief

- **Interpretação:** código vazio conta como código que não existe.
- **Interpretação:** `Ingresso não confirmado` vale para qualquer status diferente de confirmado. Fora de evento cancelado, são pendente e recusado.
- **Interpretação:** o brief permite trocar o campo por `Evento cancelado` em evento cancelado; mantemos o campo, com a lista de R10 valendo.
