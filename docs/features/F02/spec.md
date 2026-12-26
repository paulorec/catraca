# F02: Eventos do organizador · Spec

Critérios: [PRD, F02](../../PRD.md#f02-eventos-do-organizador). Fonte de verdade: [brief](../../brief.md).

## Objetivo

Permitir que o organizador crie, edite e publique os próprios eventos em uma página de gestão com URL própria, que as features seguintes estendem.

## Regras cobertas

- **R01**: campos do evento e data futura, ao criar e ao editar.
- **R02** (parte): nasce como rascunho e pode ser publicado. A vitrine é de F03.
- **R03** (parte): lotação nunca menor que as vagas ocupadas; preço editável. O preço por compra é de F03.
- **R04**: página de gestão com URL própria.
- **R11** (parte): evento com status cancelado não é editado nem publicado. O cancelamento é de F07.
- **R13**: cada organizador só vê e opera os próprios eventos.

## Provê

### Banco: `migrations/003_events.sql`

| Tabela `events` | Tipo | Observação |
|---|---|---|
| `id` | `text` PK | `evt_…` |
| `organizer_id` | `text NOT NULL` | FK para `users(id)`; indexado |
| `name` | `text NOT NULL` | |
| `starts_at` | `timestamptz NOT NULL` | |
| `venue` | `text NOT NULL` | |
| `capacity` | `integer NOT NULL` | `CHECK` de 1 a 1.000.000 |
| `price_cents` | `integer NOT NULL` | `CHECK` de 1 a 100.000.000 |
| `status` | `text NOT NULL DEFAULT 'draft'` | `CHECK`: `draft`, `published` ou `cancelled` |
| `occupied_seats` | `integer NOT NULL DEFAULT 0` | Restrição `events_seats_within_capacity`: `occupied_seats BETWEEN 0 AND capacity` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

F02 cria `occupied_seats` e só o lê. Quem o altera é F03 (compra e recusa) e F07 (cancelamento).

### Módulos

`src/events/events.ts`

```ts
interface EventRecord { id: string; organizerId: string; name: string; startsAt: Date; venue: string; capacity: number; priceCents: number; status: 'draft' | 'published' | 'cancelled'; occupiedSeats: number }
interface EventInput { name: string; startsAt: Date; venue: string; capacity: number; priceCents: number }
createEvent(db: Queryable, organizerId: string, input: EventInput): Promise<EventRecord>
findOwnedEvent(db: Queryable, organizerId: string, eventId: string): Promise<EventRecord | null>
listOwnedEvents(db: Queryable, organizerId: string): Promise<EventRecord[]>
updateEvent(db: Queryable, organizerId: string, eventId: string, input: EventInput): Promise<{ ok: true; event: EventRecord } | { ok: false; reason: 'not_found' | 'event_cancelled' | 'capacity_below_occupied' }>
publishEvent(db: Queryable, organizerId: string, eventId: string): Promise<{ ok: true } | { ok: false; reason: 'not_found' | 'not_draft' }>
toEventRecord(row: EventRow): EventRecord
```

`src/web/organizer/load-event.ts`

```ts
loadOwnedEvent(request: FastifyRequest, reply: FastifyReply, pool: Pool): Promise<EventRecord | null>
```

`src/web/organizer/sections.ts`

```ts
interface ManagementSection { id: 'panel' | 'check-in' | 'cancel'; render(ctx: { event: EventRecord; pool: Pool; notice?: string }): Promise<Html | null> }
managementSections: readonly ManagementSection[]
```

`src/web/organizer/management-page.ts`

```ts
sendManagementPage(reply: FastifyReply, pool: Pool, event: EventRecord, options?: { statusCode?: number; error?: string; form?: EventFormState; notices?: Partial<Record<ManagementSection['id'], string>> }): Promise<FastifyReply>
```

`src/format.ts`

```ts
formatBRL(cents: number): string
formatDateTime(date: Date): string
parseDateTimeLocal(value: string): Date | null
parsePriceToCents(value: string): number | null
```

- `loadOwnedEvent` lê o `:id` da rota e o usuário da sessão. Se o evento não existe ou é de outro organizador, envia o 404 e devolve `null`; o chamador só encerra. **Toda** rota de `/organizador/eventos/{id}` passa por ele.
- `managementSections` nasce vazia. F06, F05 e F07 acrescentam cada uma a própria seção, exibidas na ordem `panel`, `check-in`, `cancel`. Cada seção vive em módulo próprio, que não importa `management-page.ts`.
- `notices` leva uma mensagem à seção indicada; é como F05 exibe o resultado do check-in.
- `sendManagementPage` recarrega o evento do banco antes de renderizar.
- `EventRow` é a linha de `events`; `toEventRecord` é a única conversão de linha para objeto. `EventFormState` guarda os valores digitados e os erros por campo.
- `formatBRL(123456)` devolve `R$ 1.234,56`, com espaço comum. `formatDateTime` devolve `15/01/2027 21:00`.

### Rotas e páginas

Todas dentro de `organizerArea`.

| Rota | Campos | Resultado |
|---|---|---|
| `GET /organizador` | nenhum | Título `Área do organizador`, link `Novo evento` e os eventos do organizador, com nome, data e status |
| `GET /organizador/eventos/novo` | nenhum | Formulário de criação |
| `POST /organizador/eventos` | `name`, `startsAt`, `venue`, `capacity`, `price` | 303 para `/organizador/eventos/{id}`. Inválido: 422 |
| `GET /organizador/eventos/{id}` | nenhum | Página de gestão: 200, ou 404 |
| `POST /organizador/eventos/{id}` | os mesmos da criação | 303 para a própria página. Inválido: 422. Lotação abaixo das ocupadas ou evento cancelado: 409 |
| `POST /organizador/eventos/{id}/publicar` | nenhum | 303 para a página de gestão. Se não for rascunho: 409 |

- `startsAt` usa `<input type="datetime-local">`, no formato `AAAA-MM-DDTHH:MM`. `price` aceita `100`, `100,5`, `100,00` ou `100.00`; sem separador de milhar.
- A página de gestão mostra o nome no título, `Status: rascunho`, `Status: publicado` ou `Status: cancelado`, `Preço: R$ 100,00` e `Lotação: 2`, o formulário de edição preenchido (exceto em evento cancelado), o botão `Publicar` (só em rascunho) e as seções registradas.

### Mensagens

`Informe o nome` · `Informe o local` · `Informe uma data válida` · `A data de início precisa estar no futuro` · `A lotação precisa ser um número inteiro de 1 a 1.000.000` · `O preço precisa ser maior que zero e ter até 2 casas decimais` · `O preço máximo é R$ 1.000.000,00` · `A lotação não pode ser menor que as vagas ocupadas` · `Evento cancelado não pode ser alterado` · `Só rascunho pode ser publicado` · `Evento não encontrado`

## Consome

**De F01** (assinaturas copiadas da spec de F01):

```ts
interface User { id: string; name: string; email: string; role: 'organizer' | 'participant' }  // src/auth/users.ts: dono do evento
type Queryable = Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>  // src/db/pool.ts: tipo de conexão
request.user: User | null  // src/auth/hook.ts: organizador logado
organizerArea(area: FastifyInstance, deps: AppDeps): Promise<void>  // src/web/organizer/area.ts: escopo protegido em que as rotas são registradas
sendPage(reply: FastifyReply, title: string, content: Html, statusCode?: number): FastifyReply  // src/web/page.ts: envio das páginas
newId(prefix: 'usr' | 'evt' | 'tkt'): string  // src/ids.ts: id `evt_…`
```

## Decisões técnicas

- **Edição atômica**: um único `UPDATE events SET … WHERE id = $1 AND organizer_id = $2 AND status <> 'cancelled' AND occupied_seats <= $capacidade RETURNING *`. Se nenhuma linha muda, uma leitura descobre o motivo. Compra simultânea não consegue passar entre a verificação e a gravação (D13).
- **Edição tudo ou nada**: o formulário grava os cinco campos juntos; se um é rejeitado, nenhum muda.
- **Sem controle de versão da página**: editar a partir de uma página aberta antes das últimas vendas funciona, pois as verificações usam o banco.
- **404 idêntico** (D04): evento alheio e inexistente passam pelo mesmo caminho e pela mesma página, sem repetir o ID.
- **Datas**: fixas em `-03:00` (D19), sem depender do fuso do servidor. Data que não existe, como 31/02, é inválida.
- A resposta 422 ou 409 volta com o que foi digitado, exceto em evento cancelado.

## Interpretações do brief

- **Interpretação:** R01 exige data futura "ao editar", então editar qualquer campo de um evento que já começou exige informar nova data futura. Publicar não revalida a data (D10).
- **Interpretação:** "lotação nunca menor que as vagas ocupadas" permite que seja igual.
- **Interpretação:** publicado não volta a rascunho, pois o brief só prevê publicar e cancelar.
- **Interpretação:** editar evento cancelado dá 409 com `Evento cancelado não pode ser alterado`, mesmo que os campos enviados também sejam inválidos. Publicar evento cancelado dá 409 com `Só rascunho pode ser publicado`.
