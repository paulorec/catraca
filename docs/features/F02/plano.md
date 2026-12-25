# F02: Eventos do organizador · Plano

Segue a [spec](spec.md). O [contrato](contrato.md) é o que será avaliado.

## Arquivos

| Arquivo | Ação |
|---|---|
| `migrations/003_events.sql` | criar |
| `src/format.ts` | criar |
| `src/events/events.ts, src/events/form.ts` | criar: serviço e validação do formulário |
| `src/web/organizer/load-event.ts, sections.ts, management-page.ts, event-form.ts, event-routes.ts` | criar |
| `src/web/organizer/area.ts` | alterar: registrar as rotas e listar eventos |
| `test/format.test.ts, test/events.test.ts, test/organizer-pages.test.ts` | criar |

## Etapas

Cada etapa termina com `npm run gates` passando.

### 1. Migration

Criar `003_events.sql` com as restrições da spec.

**Testar:** o banco recusa lotação 0, preço 0, status desconhecido e `occupied_seats` maior que `capacity`.

### 2. Formatação e validação

`src/format.ts` e `src/events/form.ts`.

**Testar:** preço com vírgula, ponto, 3 casas, milhar e texto; data passada, inexistente e vazia; lotação decimal e negativa; espaço comum em `R$ 1.234,56`.

### 3. Serviço

Funções de `src/events/events.ts`, com a edição em um só UPDATE.

**Testar:** `updateEvent` com `occupied_seats` igual, menor e maior que a nova lotação; evento cancelado; dono errado; `publishEvent` duas vezes.

### 4. Lista e criação

`GET /organizador`, `GET /organizador/eventos/novo` e `POST /organizador/eventos`.

**Testar:** rascunho criado e listado só para o dono; formulário inválido volta preenchido, com 422, e nada é gravado.

### 5. Página de gestão

`loadOwnedEvent`, `sendManagementPage`, `managementSections` vazia, edição e publicação.

**Testar:** 404 de evento alheio igual ao de inexistente, em GET e em cada POST; botão `Publicar` só em rascunho; sem formulário em evento cancelado; uma seção de teste recebe `event` e `notice`.

### 6. Fechamento

Rodar `npm run gates` e `npm run up`; percorrer o contrato inteiro uma vez, como ensaio. Atualizar a entrada de F02 em `docs/estado.json` para `em_avaliacao`. O ensaio não substitui a avaliação, que é feita por outro agente.

**Testar:** Todos os itens do contrato.

## Cuidados

- Deixar em `sections.ts` uma linha por seção, com a ordem comentada (`panel`, `check-in`, `cancel`): F05 e F06 vão alterá-la em paralelo.
- Escapar tudo pela tag `html`: nome e local são texto livre.
