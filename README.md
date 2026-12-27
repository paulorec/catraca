# Catraca

Venda de ingressos para eventos pequenos: shows em bar, workshops, meetups. O organizador cria e opera os próprios eventos, o público compra na vitrine ou por um parceiro (via API) e, na porta, o organizador confere os códigos.

O MVP descrito em [docs/brief.md](docs/brief.md) está completo: as features F01 a F07 estão implementadas, avaliadas e na `main`.

- [Como rodar](#como-rodar)
- [Endereços](#endereços)
- [Credenciais](#credenciais)
- [Mapa dos artefatos](#mapa-dos-artefatos)
- [Decisões](#decisões)

## Como rodar

Pré-requisitos: **Docker com Compose v2**, **Git** e **Node.js LTS**. Nada mais no host, e **não rode `npm install`**: dependências, build e testes ficam em containers.

```sh
git clone https://github.com/paulorec/catraca.git
cd catraca
npm run up
```

| Comando | O que faz |
|---|---|
| `npm run up` | Constrói a imagem, sobe o app e o PostgreSQL, aplica as migrations, roda a seed e só termina quando o produto está respondendo |
| `npm run gates` | Roda o typecheck e todos os testes em container, com um banco descartável. Não precisa do `up`, não toca nos dados do produto e sai com código diferente de 0 se algo falhar |
| `npm run down` | Remove todos os containers e a rede do projeto. Os dados ficam em um volume e voltam no próximo `up` |

- **Seed:** roda a cada subida e é idempotente. Restaura as contas de [Credenciais](#credenciais) sem duplicar nada e sem mexer nos demais dados.
- **Gateway:** o padrão é o simulado. Nenhuma chave real nem variável de ambiente é necessária.
- **Porta 3000 ocupada:** escolha outra com `APP_PORT=3100 npm run up` e troque `3000` por ela nos endereços abaixo.

Os demais comandos (logs, seed avulsa, um só teste, apagar os dados) estão no [AGENTS.md](AGENTS.md#comandos).

## Endereços

| | Endereço |
|---|---|
| Produto (`$WEB`) | <http://localhost:3000> |
| API de parceiros | <http://localhost:3000/api/partner> |
| Servidor da API (`$API`) | <http://localhost:3000> |

Os comandos do brief já incluem o caminho (`$API/api/partner/events`), então `$API` vai **sem** `/api/partner`:

```sh
WEB=http://localhost:3000
API=http://localhost:3000
KEY=dev-partner-key
curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"
```

### Rotas da API de parceiros

Todas exigem o cabeçalho `X-Api-Key`; sem ele, ou com chave inválida, a resposta é `401 unauthorized`.

| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | `200`: eventos à venda, com `availableSeats` | |
| `POST /api/partner/events/{eventId}/purchases` | `202`: ingresso `pending`, com `ticketId` e `code` | `422 invalid_request`, `404 event_not_available`, `409 sold_out` |
| `GET /api/partner/tickets/{ticketId}` | `200`: `status` e `checkedIn`, de qualquer canal de venda | `404 ticket_not_found` |

A compra recebe `{"buyerEmail": "ana@example.com", "cardNumber": "4000000000000001"}`. O contrato completo está no [brief](docs/brief.md#api-de-parceiros-contrato-fixo).

## Credenciais

Contas de desenvolvimento, criadas pela seed ([src/db/seed.ts](src/db/seed.ts)):

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.local` | `organizador-a-123` |
| Organizador B | `organizador.b@catraca.local` | `organizador-b-123` |
| Participante | `participante@catraca.local` | `participante-123` |

Chave de parceiro (cabeçalho `X-Api-Key`): `dev-partner-key`

### Cartões de teste

O gateway simulado decide pelo final do número, que precisa ter 16 dígitos:

| Final | Exemplo | Resultado | Atraso |
|---|---|---|---|
| `0001` | `4000000000000001` | aprovado | 2 a 5 s |
| `0002` | `4000000000000002` | recusado | 2 a 5 s |
| `0003` | `4000000000000003` | aprovado | 30 a 40 s |
| `0004` | `4000000000000004` | recusado | 30 a 40 s |
| outro | `4000000000009999` | recusado | 2 a 5 s |

Fora dos 16 dígitos, a compra é rejeitada antes de criar o ingresso.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Enunciado, fonte única de verdade | [docs/brief.md](docs/brief.md) |
| PRD: features, dependências, waves, critérios e decisões | [docs/PRD.md](docs/PRD.md) |
| Porta de entrada dos agentes: comandos, convenções e processo | [AGENTS.md](AGENTS.md) ([CLAUDE.md](CLAUDE.md) só aponta para ele) |
| Estado do projeto: status e relatório mais recente por feature | [docs/estado.json](docs/estado.json) |
| Spec, plano, contrato e relatórios de cada feature | `docs/features/<ID>/` |

### Features

| Feature | Wave | Documentos | Relatório mais recente | Status |
|---|---|---|---|---|
| F01 Contas e acesso | W1 | [spec](docs/features/F01/spec.md) · [plano](docs/features/F01/plano.md) · [contrato](docs/features/F01/contrato.md) | [001](docs/features/F01/relatorios/001.md) | concluída |
| F02 Eventos do organizador | W2 | [spec](docs/features/F02/spec.md) · [plano](docs/features/F02/plano.md) · [contrato](docs/features/F02/contrato.md) | [001](docs/features/F02/relatorios/001.md) | concluída |
| F03 Vitrine, compra e gateway | W3 | [spec](docs/features/F03/spec.md) · [plano](docs/features/F03/plano.md) · [contrato](docs/features/F03/contrato.md) | [002](docs/features/F03/relatorios/002.md) | concluída |
| F04 API de parceiros | W4 | [spec](docs/features/F04/spec.md) · [plano](docs/features/F04/plano.md) · [contrato](docs/features/F04/contrato.md) | [001](docs/features/F04/relatorios/001.md) | concluída |
| F05 Check-in | W4 | [spec](docs/features/F05/spec.md) · [plano](docs/features/F05/plano.md) · [contrato](docs/features/F05/contrato.md) | [001](docs/features/F05/relatorios/001.md) | concluída |
| F06 Painel | W4 | [spec](docs/features/F06/spec.md) · [plano](docs/features/F06/plano.md) · [contrato](docs/features/F06/contrato.md) | [002](docs/features/F06/relatorios/002.md) | concluída |
| F07 Cancelamento | W5 | [spec](docs/features/F07/spec.md) · [plano](docs/features/F07/plano.md) · [contrato](docs/features/F07/contrato.md) | [001](docs/features/F07/relatorios/001.md) | concluída |

### Waves e PRs

| Wave | Features | Integração à `main` |
|---|---|---|
| W1 | F01 | Merge local (`a6e3fce`) |
| W2 | F02 | Merge local (`4cadefe`) |
| W3 | F03 | Merge local (`5cce792`) |
| W4, em paralelo | F04 + F05 + F06 | [PR #2](https://github.com/paulorec/catraca/pull/2) (F04), [PR #3](https://github.com/paulorec/catraca/pull/3) (F05) e [PR #1](https://github.com/paulorec/catraca/pull/1) (F06) |
| W5 | F07 | [PR #4](https://github.com/paulorec/catraca/pull/4) |

F01 a F03 são waves sequenciais, de uma feature cada: foram feitas em branch e integradas por merge local com `--no-ff`, sem PR.

Na W4, cada feature teve a própria branch e worktree, e os commits se sobrepõem no tempo: o primeiro de cada PR é anterior ao último dos outros dois. Horários em UTC-3:

| PR | Primeiro commit | Último commit de código | Último commit do PR |
|---|---|---|---|
| #2 (F04) | 26/12/2026 15:15:05 | 26/12/2026 15:17:09 | 27/12/2026 17:14:55 |
| #3 (F05) | 26/12/2026 15:15:00 | 26/12/2026 15:17:29 | 27/12/2026 17:18:31 |
| #1 (F06) | 26/12/2026 15:14:52 | 26/12/2026 15:15:28 | 27/12/2026 17:14:55 |

### Relatórios de avaliação

Cada avaliação gera um arquivo novo, que nunca é editado depois do commit. Para conferir, `git log --oneline -- <relatório>` mostra um único commit.

| Relatório | Avaliado em | Commit avaliado | Resultado |
|---|---|---|---|
| [F01/001](docs/features/F01/relatorios/001.md) | branch, antes do merge | `026aea5` | 11 de 11 |
| [F02/001](docs/features/F02/relatorios/001.md) | `main` | `4cadefe` | 15 de 15 |
| [F03/001](docs/features/F03/relatorios/001.md) | `main` | `5cce792` | 23 de 23, com as justificativas "undefined" |
| [F03/002](docs/features/F03/relatorios/002.md) | `main` | `5cce792` | 23 de 23, corrige a redação do 001 |
| [F04/001](docs/features/F04/relatorios/001.md) | branch, antes do merge | `6db1867` | 18 de 18 |
| [F05/001](docs/features/F05/relatorios/001.md) | branch, antes do merge | `de9f699` | 12 de 12 |
| [F06/001](docs/features/F06/relatorios/001.md) | branch, antes do merge | `3bcb3ca` | Parcial: 12 de 12 avaliados, de um total de 17 |
| [F06/002](docs/features/F06/relatorios/002.md) | `main`, com F04, F05 e F06 | `adcd0bf` | 17 de 17 |
| [F07/001](docs/features/F07/relatorios/001.md) | `main` | `43ee542` | 18 de 18 |

Dois casos pedem explicação:

- **F03:** por erro na geração do arquivo, o 001 saiu com a justificativa de cada item como "undefined". O 002 corrige a redação da **mesma execução**, com os mesmos vereditos, comandos e saídas; o contrato não foi executado de novo.
- **F06:** o 001 é parcial, feito na branch. Os itens K13 a K17 só foram avaliados no 002, que executou o contrato inteiro na `main`, já com as três features da W4 integradas.

## Decisões

### Stack

| Escolha | Por quê |
|---|---|
| Node 22 e TypeScript strict | Uma linguagem só no projeto inteiro, com erros de tipo pegos nos gates |
| Fastify | Serve as páginas e a API no mesmo processo, e os testes chamam as rotas sem abrir porta |
| HTML renderizado no servidor, sem SPA | O brief dispensa tempo real: recarregar a página basta, e não há build de front-end |
| PostgreSQL 16, com SQL direto | Transações e bloqueio de linha sustentam a lotação e o cancelamento |
| Vitest contra um Postgres real | A concorrência só se prova no banco de verdade, sem mock |
| Docker Compose | Um comando sobe tudo, e o host só precisa de Docker, Git e Node |

### Lotação sob compras simultâneas (R07)

Verificar e ocupar a vaga é **um só `UPDATE` condicional** em `events`: soma 1 a `occupied_seats` apenas se o evento está publicado e `occupied_seats < capacity`. Compras simultâneas esperam na linha do evento, e o PostgreSQL reavalia a condição com o contador já atualizado. O ingresso é criado na mesma transação, e uma restrição no banco impede o contador de passar da lotação, como segunda barreira.

A prova está em [test/concurrency.test.ts](test/concurrency.test.ts): 10 rodadas, cada uma em um evento novo, de 30 compras simultâneas para 5 vagas, além de rajadas misturadas com respostas do gateway e redução da lotação.

### Resposta assíncrona do gateway

A compra grava o resultado e o horário previsto da resposta junto com o ingresso pendente e responde na hora. Um worker no próprio app aplica, a cada 250 ms, as respostas vencidas. Como tudo está no banco, reiniciar o app não perde respostas. A resposta só altera ingresso ainda pendente, então a que chega depois do cancelamento não muda nada (R11).

### Principais decisões do PRD

A lista completa, de D01 a D20, está em [Decisões de produto](docs/PRD.md#9-decisões-de-produto).

| ID | Decisão |
|---|---|
| D01 | IDs são strings aleatórias com prefixo: `usr_`, `evt_`, `tkt_` |
| D02 | Código do ingresso com 8 caracteres, sem os ambíguos nem `Z`: `ZZZZZZZZ` nunca existe |
| D04 | Evento de outro organizador responde 404, igual a evento inexistente; participante na área de organizador recebe 403; visitante vai para o login |
| D06 | Sessão guardada no banco, com cookie `HttpOnly`; sobrevive a `down` e `up` |
| D08 | Na vitrine, só participante compra; visitante e organizador apenas veem |
| D09 | Evento esgotado continua na vitrine e na API, com 0 vagas |
| D10 | Data passada não tira o evento da vitrine nem impede compra ou check-in |
| D11 | Rascunho não pode ser cancelado |
| D12 | Evento cancelado continua na lista do dono, e o campo de check-in segue disponível |
| D13 | Lotação garantida por contador com `UPDATE` atômico e restrição no banco |
| D14 | Resultado e horário da resposta do gateway gravados com a compra |
| D15 | Evento e ingressos são cancelados na mesma transação |
| D16 | O check-in fica registrado no ingresso estornado, mas não conta no painel |
| D17 | Do cartão, só os 4 últimos dígitos são gravados |
| D20 | Na API, JSON quebrado ou `Content-Type` diferente de JSON conta como corpo inválido (422) |

### Processo

- **Spec antes do código:** spec, plano e contrato das sete features foram commitados (`df0367b`) antes da primeira linha de F01.
- **Implementador ≠ avaliador:** a avaliação é feita por um agente em outra sessão, que recebe um commit e executa o contrato item a item, sem corrigir código. Os relatórios registram ferramenta, modelo e evidência.
- **Relatórios imutáveis:** erro em relatório se corrige com outro relatório, como em F03.
- **Conclusão:** uma feature só é concluída quando o relatório mais recente aprova todos os itens do contrato.
- **Onde avaliar:** F04 e F05 se concluem na própria branch, como prevê o PRD; o que depende das três features da W4 juntas é avaliado em F06, na `main`. F01 também foi avaliada na branch, embora o contrato indicasse a `main`; o relatório registra o desvio. Como a `main` não tinha avançado, o merge `a6e3fce` tem exatamente a árvore avaliada (`git diff 9edf96e a6e3fce` vazio), e os gates foram rodados de novo na `main`.
