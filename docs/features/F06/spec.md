# F06: Painel · Spec

Critérios: [PRD, F06](../../PRD.md#f06-painel). Fonte de verdade: [brief, R12](../../brief.md#regras).

## Objetivo

Mostrar ao organizador, na página de gestão, seis números que batem com o estado dos ingressos, de qualquer canal de venda.

## Regras cobertas

- **R12**, por inteiro. **R04** (parte): o painel fica na página de gestão. **R05** (parte): vagas disponíveis. **R03** (parte): receita pelo preço pago. **R13** (parte): só o dono vê.

## Provê

### Módulo

`src/panel/panel.ts`

```ts
loadPanel(db: Queryable, eventId: string): Promise<{ confirmed: number; pending: number; checkIns: number; availableSeats: number; revenueCents: number; refunded: number }>
```

`src/web/organizer/panel-section.ts` exporta a `ManagementSection` de id `panel`. Não há rota nova nem migration.

### Seção

`<section id="panel">` com o título `Painel` e uma lista `<dl>`, em que cada `<dt>` é seguido do seu `<dd>`, nesta ordem:

| Rótulo | Definição |
|---|---|
| `Confirmados` | Ingressos `confirmed`, com ou sem check-in |
| `Pendentes` | Ingressos `pending` |
| `Check-ins` | Ingressos `confirmed` com `checked_in_at` preenchido |
| `Vagas disponíveis` | `availableSeats` de F03 |
| `Receita` | Soma de `price_cents` dos ingressos `confirmed`, por `formatBRL` |
| `Estornados` | Ingressos `refunded` |

## Consome

**De F02** (assinaturas copiadas da spec de F02):

```ts
interface EventRecord { id: string; organizerId: string; name: string; startsAt: Date; venue: string; capacity: number; priceCents: number; status: 'draft' | 'published' | 'cancelled'; occupiedSeats: number }  // src/events/events.ts: evento da página
interface ManagementSection { id: 'panel' | 'check-in' | 'cancel'; render(ctx: { event: EventRecord; pool: Pool; notice?: string }): Promise<Html | null> }  // src/web/organizer/sections.ts: contrato da seção
managementSections: readonly ManagementSection[]  // src/web/organizer/sections.ts: registro da seção
formatBRL(cents: number): string  // src/format.ts: Receita
```

**De F03** (assinaturas copiadas da spec de F03):

```ts
availableSeats(event: Pick<EventRecord, 'status' | 'capacity' | 'occupiedSeats'>): number  // src/events/catalog.ts: Vagas disponíveis
type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded'  // src/tickets/tickets.ts: status contados
```

- Tabela `tickets` de F03: lê `event_id`, `status`, `price_cents` e `checked_in_at`. Tabela `events` de F02: lê `status`, `capacity` e `occupied_seats`.
- O carregamento do evento do dono e o 404 dos demais vêm de `sendManagementPage` e `loadOwnedEvent`, de F02: a seção só é renderizada para o dono.
- Não depende de F05: conta check-ins pela coluna criada em F03.

## Decisões técnicas

- **Calculado a cada carregamento**, sem totais guardados. Só as vagas usam um contador, o mesmo que decide a venda.
- **Uma única consulta**: `events LEFT JOIN tickets`, com `count(*) FILTER (WHERE …)` e `sum(price_cents) FILTER (WHERE status = 'confirmed')`. Todos os números são do mesmo instante, e um evento sem vendas ainda devolve uma linha.
- `LEFT JOIN` sem ingresso não pode contar 1: os filtros por status já excluem a linha nula.
- A soma volta do PostgreSQL como `bigint`; o maior valor possível (1.000.000 × R$ 1.000.000,00) cabe com folga em `number`.

## Interpretações do brief

- **Interpretação:** recusados e cancelados não têm número no painel, porque R12 não os lista.
- **Interpretação:** ingresso estornado que passou pelo check-in sai de Check-ins, porque R12 conta só confirmados (D16).
