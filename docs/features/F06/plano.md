# F06: Painel · Plano

Segue a [spec](spec.md). O [contrato](contrato.md) é o que será avaliado.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/panel/panel.ts` | criar |
| `src/web/organizer/panel-section.ts` | criar |
| `src/web/organizer/sections.ts` | alterar: uma linha |
| `test/panel.test.ts` | criar |

## Etapas

Cada etapa termina com `npm run gates` passando.

### 1. Consulta

`loadPanel`, em uma única consulta.

**Testar:** o cenário de F06-CA02; preço alterado depois da compra; estornado com check-in; evento cancelado; evento sem vendas; ingressos de outro evento ignorados.

### 2. Seção

`panel-section.ts`, registrada antes de `check-in`.

**Testar:** os seis rótulos, na ordem, com os valores; `R$ 0,00` e milhar com ponto; 404 para outro organizador sem nenhum número.

### 3. Fechamento

Rodar `npm run gates` e `npm run up`; percorrer o contrato inteiro uma vez, como ensaio. Atualizar a entrada de F06 em `docs/estado.json` para `em_avaliacao`. O ensaio não substitui a avaliação, que é feita por outro agente.

**Testar:** Todos os itens do contrato.

## Cuidados

- Trabalhar só com F01 a F03. Check-in e cancelamento se preparam com UPDATE no banco de teste.
- Depois dos três merges da W4, o bloco pós-merge do contrato é avaliado na main. Só então F06 pode ser concluída.
