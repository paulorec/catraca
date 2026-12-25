# F05: Check-in · Plano

Segue a [spec](spec.md). O [contrato](contrato.md) é o que será avaliado.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/check-in/check-in.ts` | criar |
| `src/web/organizer/check-in-section.ts, src/web/organizer/check-in-routes.ts` | criar |
| `src/web/organizer/sections.ts` | alterar: uma linha |
| `src/web/organizer/area.ts` | alterar: uma linha, registrando a rota |
| `test/check-in.test.ts` | criar |

## Etapas

Cada etapa termina com `npm run gates` passando.

### 1. Serviço

`checkIn` e `CHECK_IN_MESSAGES`.

**Testar:** as cinco situações; a precedência (outro evento + cancelado; cancelado + já utilizado; pendente em evento cancelado); caixa e espaços; o status não muda.

### 2. Concorrência

Dois `checkIn` simultâneos do mesmo código, em 10 repetições.

**Testar:** sempre um `granted` e um `already_used`.

### 3. Seção e rota

Campo na página de gestão e `POST …/check-in`.

**Testar:** cada mensagem em `#check-in-result`; código malicioso aparece escapado ou não aparece; outro organizador, participante e visitante não alteram o ingresso.

### 4. Fechamento

Rodar `npm run gates` e `npm run up`; percorrer o contrato inteiro uma vez, como ensaio. Atualizar a entrada de F05 em `docs/estado.json` para `em_avaliacao`. O ensaio não substitui a avaliação, que é feita por outro agente.

**Testar:** Todos os itens do contrato.

## Cuidados

- Trabalhar só com F01 a F03. Evento cancelado se prepara com UPDATE no banco de teste.
- Não tocar em `src/panel/` nem em `src/partner/`.
