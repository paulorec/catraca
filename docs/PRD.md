# PRD: Catraca

> Fonte de verdade: [brief.md](brief.md). Este PRD divide o brief em features e fixa como elas se conectam. Se os dois divergirem, vale o brief. O que o brief deixa aberto está em [Decisões de produto](#9-decisões-de-produto), com IDs `D01` em diante.

## 1. Visão

A Catraca vende ingressos para eventos pequenos: shows em bar, workshops, meetups. O organizador cria e opera os próprios eventos; o público compra na vitrine ou por um parceiro, via API; na porta, o organizador confere os códigos.

A primeira tentativa falhou na junção das partes: evento cancelado deixava gente entrar, o painel somava estorno como receita e um show de 100 lugares vendeu 112 ingressos. Por isso, o sucesso deste MVP é medido pelos critérios que **atravessam** features (seção 6), não só pelos de cada uma.

### Personas

| Persona | Acesso | O que faz |
|---|---|---|
| Visitante | Sem login | Vê a vitrine |
| Participante | Cria a própria conta (nome, e-mail, senha) | Entra, sai, compra e vê os próprios ingressos |
| Organizador | Conta vem da seed; não se cadastra | Cria e opera só os próprios eventos |
| Parceiro | Sistema externo com chave (`X-Api-Key`) | Lista eventos à venda, compra e consulta ingressos pela API |

## 2. Glossário

### Status do ingresso

| Rótulo na interface | Valor na API | Quando se aplica |
|---|---|---|
| pendente | `pending` | Compra criada, aguardando o gateway |
| confirmado | `confirmed` | O gateway aprovou |
| recusado | `declined` | O gateway recusou |
| cancelado | `cancelled` | Estava pendente quando o evento foi cancelado |
| estornado | `refunded` | Estava confirmado quando o evento foi cancelado |

Transições possíveis: `pending` → `confirmed`, `declined` ou `cancelled`; `confirmed` → `refunded`. Os demais são finais.
**Check-in não é status**: é uma informação à parte (`checkedIn` na API).

### Outros termos

| Termo | Definição |
|---|---|
| Status do evento | rascunho (`draft`), publicado (`published`) ou cancelado (`cancelled`) |
| À venda | Evento publicado e não cancelado (R02) |
| Vagas ocupadas | Ingressos pendentes + confirmados (R05) |
| Vagas disponíveis | Lotação − vagas ocupadas; zero em evento cancelado (R05) |
| Preço pago | Preço do evento no momento da compra, gravado no ingresso |
| Página de gestão | Página do evento na área de organizador, com URL própria (R04) |

## 3. Visão geral das features

| ID | Feature | Wave | Depende de |
|---|---|---|---|
| F01 | Contas e acesso | W1 | nenhuma (só o harness) |
| F02 | Eventos do organizador | W2 | F01 |
| F03 | Vitrine, compra e gateway | W3 | F01, F02 |
| F04 | API de parceiros | W4 | F03 |
| F05 | Check-in | W4 | F02, F03 |
| F06 | Painel | W4 | F02, F03 |
| F07 | Cancelamento | W5 | F02, F03, F04, F05, F06 |

O **harness** (subir, derrubar, gates, seed, config) já existe, é pré-requisito de todas e não é uma feature. Os critérios dele são estes, verificados no ensaio final a partir de um clone limpo:

| ID | Critério |
|---|---|
| H-CA01 | Em um clone limpo, `npm run up` deixa o produto em `http://localhost:3000`, com a seed carregada, sem outro passo |
| H-CA02 | Depois de `npm run down`, nenhuma porta aberta pelo `up` responde e `docker ps` não mostra container do projeto |
| H-CA03 | `npm run gates` roda typecheck e testes automatizados e sai com código 0; com uma falha, sai com código diferente de 0 |
| H-CA04 | `down` seguido de `up` funciona sem erro, e a seed repetida não falha nem duplica contas |
| H-CA05 | Sem nenhuma chave de pagamento configurada, o produto sobe e vende com o gateway simulado |

## 4. Features

Na coluna **Regras**, `R01` a `R13` são as regras do brief. Onde nenhuma delas se aplica, a coluna cita a seção do brief que origina o critério.

### F01: Contas e acesso

Cadastro de participante, login, logout, papéis e a guarda da área de organizador.

**Provê**

- Tabela de sessões; tabela `users` (do harness) com o papel `organizer` ou `participant`.
- Sessão disponível em toda requisição: usuário atual ou visitante.
- Guardas reutilizáveis: "exige organizador" e "exige participante".
- Páginas `/cadastro` e `/entrar`, ação `POST /sair`, e a navegação do layout conforme o papel.
- A área `/organizador`, protegida e ainda vazia.

**Consome**

- Harness: servidor, layout, migrations, hash de senha e contas da seed.

| ID | Critério | Regras |
|---|---|---|
| F01-CA01 | Cadastro com nome, e-mail e senha válidos cria uma conta de participante, já deixa a pessoa logada e grava a senha só como hash | Quem usa |
| F01-CA02 | Cadastro com nome vazio, e-mail mal formado ou senha fora do tamanho aceito (D05) é rejeitado com mensagem, sem criar conta | Quem usa |
| F01-CA03 | Cadastro com e-mail já existente, mesmo com outra caixa de letras, é rejeitado com `E-mail já cadastrado` | Quem usa |
| F01-CA04 | Organizador A, organizador B e participante entram com as credenciais da seed, inclusive depois de `down` e `up` | Quem usa |
| F01-CA05 | Login com e-mail inexistente e login com senha errada exibem a mesma mensagem, `E-mail ou senha inválidos`, e não criam sessão | Quem usa |
| F01-CA06 | Sair encerra a sessão no servidor: reutilizar o cookie antigo equivale a ser visitante | Quem usa |
| F01-CA07 | Visitante que abre `/organizador` ou qualquer endereço abaixo dela é levado a `/entrar`, sem ver conteúdo da área | R13 |
| F01-CA08 | Participante logado que abre `/organizador` ou qualquer endereço abaixo dela recebe 403, sem ver conteúdo da área | R13 |
| F01-CA09 | O cadastro nunca cria organizador, mesmo que a requisição envie um campo de papel | R13 |
| F01-CA10 | Organizador logado acessa `/organizador` | R13 |

### F02: Eventos do organizador

Criar, editar e publicar eventos, com página de gestão própria e isolamento entre organizadores.

**Provê**

- Tabela `events`: dono, nome, início, local, lotação, preço em centavos, status (`draft`, `published`, `cancelled`) e o contador `occupied_seats`, que nasce em 0. O banco garante `0 ≤ occupied_seats ≤ lotação` (D13).
- Carregador de "evento do organizador logado", que responde 404 para evento inexistente ou alheio. Toda rota da gestão, de qualquer feature, passa por ele.
- Páginas `/organizador` (lista), `/organizador/eventos/novo` e `/organizador/eventos/{id}` (gestão).
- Ponto de extensão da página de gestão: cada feature acrescenta uma seção em módulo próprio.
- Formatação de preço (R$) e de data e hora.

**Consome**

- F01: sessão, guarda de organizador e área `/organizador`.

| ID | Critério | Regras |
|---|---|---|
| F02-CA01 | Criar evento com nome, início futuro, local, lotação e preço válidos o deixa como rascunho e o mostra na lista do organizador | R01, R02 |
| F02-CA02 | Nome ou local vazio, lotação 0, negativa ou não inteira, e preço 0, negativo ou com mais de 2 casas são rejeitados com mensagem, ao criar e ao editar, sem gravar nada | R01 |
| F02-CA03 | Criar evento com a data de ontem é rejeitado, e nenhum evento é criado | R01 |
| F02-CA04 | Editar um evento para data passada é rejeitado, e o evento continua como estava | R01 |
| F02-CA05 | Publicar um rascunho muda o status para publicado; não existe ação que o devolva a rascunho | R02 |
| F02-CA06 | Cada evento tem uma URL de gestão própria e estável, em que o dono vê os dados e pode editar e publicar | R04 |
| F02-CA07 | Editar a lotação para menos que as vagas ocupadas é rejeitado e não altera nenhum campo; igual ou maior é aceito | R03, R05 |
| F02-CA08 | Editar o preço de evento publicado é aceito, e a página de gestão passa a mostrar o novo preço | R03 |
| F02-CA09 | A lista de `/organizador` mostra só os eventos do organizador logado | R13 |
| F02-CA10 | Organizador que abre a URL de gestão de evento alheio recebe 404, com a mesma página de um evento inexistente e nenhum dado do evento | R13 |
| F02-CA11 | Enviar direto a edição ou a publicação de evento alheio responde 404 e não altera o evento | R13 |
| F02-CA12 | Evento com status cancelado recusa edição e publicação, inclusive em envio direto | R11 |

### F03: Vitrine, compra e gateway

O núcleo da venda: vitrine, compra sem ultrapassar a lotação, gateway simulado assíncrono e "Meus ingressos".

**Provê**

- Tabela `tickets`: evento, participante (nulo na venda por parceiro), e-mail do comprador, código, status, preço pago e o momento do check-in (`checked_in_at`, que nasce nulo).
- Serviço de compra, igual para qualquer canal: recebe evento, comprador e cartão; devolve o ingresso pendente ou o motivo da recusa (`invalid_request`, `event_not_available` ou `sold_out`).
- Consultas: eventos à venda com vagas disponíveis, ingresso por ID e ingresso por código. Cálculo único de vagas disponíveis (R05).
- Processamento da resposta do gateway, que só altera ingresso ainda pendente.
- Páginas `/` (vitrine), `/eventos/{id}` (evento e compra) e `/meus-ingressos`. Rótulos de status.

**Consome**

- F01: sessão e guarda de participante.
- F02: tabela `events` (status, lotação, preço, `occupied_seats`) e formatação de preço e data.

| ID | Critério | Regras |
|---|---|---|
| F03-CA01 | Sem login, a vitrine lista os eventos à venda com nome, data, local, preço e vagas disponíveis | R02, R05 |
| F03-CA02 | Rascunho e evento cancelado não aparecem na vitrine, e a página pública deles responde 404 | R02, R11 |
| F03-CA03 | A compra do participante cria exatamente um ingresso, pendente, e responde em menos de 1 s, sem esperar o gateway | R06 |
| F03-CA04 | Cartão que não tenha exatamente 16 dígitos é rejeitado com mensagem, sem criar ingresso nem ocupar vaga | R06 |
| F03-CA05 | Com `GATEWAY_DELAY_SCALE=1`, contado da compra: final 0001 confirma e 0002 recusa em 2 a 5 s; 0003 confirma e 0004 recusa em 30 a 40 s; outro final recusa em 2 a 5 s | R08 |
| F03-CA06 | O ingresso pendente ocupa vaga; a aprovação a mantém ocupada; a recusa a libera, e ela pode ser vendida de novo | R05, R06, R08 |
| F03-CA07 | Sem vaga, a página do evento exibe `Ingressos esgotados` no lugar da compra, e uma tentativa enviada assim mesmo recebe a mesma mensagem e não cria ingresso | R07 |
| F03-CA08 | 30 compras simultâneas em um evento novo com lotação 5 resultam em exatamente 5 aceitas e 25 recusadas por falta de vaga, em 10 rodadas seguidas | R07 |
| F03-CA09 | Sob compras, aprovações e recusas simultâneas, as vagas ocupadas nunca passam da lotação e, ao final, são iguais a pendentes + confirmados | R05, R07 |
| F03-CA10 | "Meus ingressos" mostra evento, status (com o rótulo do glossário) e código de cada ingresso do participante logado, e nenhum de outra pessoa | R09 |
| F03-CA11 | Todo ingresso tem um código único no sistema inteiro, no formato de D02 | R09 |
| F03-CA12 | O ingresso grava o preço vigente no momento da compra, que não muda depois | R03, R12 |
| F03-CA13 | Só participante compra pela vitrine: visitante é levado a `/entrar`, e organizador recebe 403; nenhum ingresso é criado | R06 |
| F03-CA14 | Ingresso pendente quando o app reinicia ainda recebe a resposta do gateway depois que ele volta | R08 |
| F03-CA15 | Resposta do gateway repetida, ou para ingresso que já não está pendente, não muda o status nem libera vaga de novo | R08, R11 |
| F03-CA16 | O serviço de compra recusa evento inexistente, em rascunho ou cancelado com `event_not_available` | R02, R11 |

### F04: API de parceiros

O contrato fixo do brief, inteiro, sobre o serviço de F03.

**Provê**

- `GET /api/partner/events`, `POST /api/partner/events/{eventId}/purchases` e `GET /api/partner/tickets/{ticketId}`.
- Autenticação por `X-Api-Key` nas três rotas.

**Consome**

- F03: serviço de compra, consulta de eventos à venda, vagas disponíveis e ingresso por ID.
- Harness: `PARTNER_API_KEY`.

| ID | Critério | Regras |
|---|---|---|
| F04-CA01 | A listagem responde 200 com um array de eventos à venda, cada um com exatamente `id` (string), `name`, `startsAt` (ISO 8601 com fuso), `priceCents` (inteiro) e `availableSeats` (inteiro, conforme R05) | R02, R05 |
| F04-CA02 | Rascunho e evento cancelado não aparecem na listagem | R02, R11 |
| F04-CA03 | A compra válida responde 202 com exatamente `ticketId`, `code` e `status: "pending"`, em menos de 1 s | R06 |
| F04-CA04 | Nas três rotas, sem o cabeçalho ou com chave errada, a resposta é 401 `{"error":"unauthorized"}`, mesmo com corpo inválido ou ID inexistente | API de parceiros |
| F04-CA05 | Campo faltando ou de tipo errado, e-mail mal formado, cartão sem 16 dígitos, JSON quebrado ou corpo ausente respondem 422 `{"error":"invalid_request"}`, sem criar ingresso | R06 |
| F04-CA06 | Compra em evento inexistente, em rascunho ou cancelado responde 404 `{"error":"event_not_available"}` | R02, R11 |
| F04-CA07 | Compra sem vaga disponível responde 409 `{"error":"sold_out"}` | R07 |
| F04-CA08 | A ordem dos erros é 401, 422, 404, 409: corpo inválido em evento inexistente dá 422; evento cancelado que estava lotado dá 404 | R02, R07 |
| F04-CA09 | A consulta de ingresso responde 200 com exatamente `ticketId`, `code`, `eventId`, `status` (valor da API) e `checkedIn` (booleano) | R08, R09 |
| F04-CA10 | Consulta de ingresso inexistente responde 404 `{"error":"ticket_not_found"}` | API de parceiros |
| F04-CA11 | A rajada do passo 15 (30 compras HTTP simultâneas, lotação 5) dá exatamente 5 respostas 202 e 25 respostas 409, em pelo menos duas rodadas, cada uma em um evento novo | R07 |
| F04-CA12 | Compra pela API com o e-mail de um participante cadastrado não aparece em "Meus ingressos" dele | R09 |

### F05: Check-in

Conferência do código na página de gestão.

**Provê**

- Seção de check-in na página de gestão e a ação `POST /organizador/eventos/{id}/check-in`.
- Gravação de `checked_in_at` no ingresso.

**Consome**

- F02: página de gestão (ponto de extensão), carregador de evento do dono e status do evento.
- F03: ingresso por código, status e `checked_in_at`.

| ID | Critério | Regras |
|---|---|---|
| F05-CA01 | Código inexistente, vazio ou de outro evento exibe `Ingresso inválido para este evento` | R10 |
| F05-CA02 | Em evento cancelado, código do próprio evento exibe `Evento cancelado` | R10 |
| F05-CA03 | Ingresso pendente ou recusado exibe `Ingresso não confirmado` | R10 |
| F05-CA04 | Ingresso confirmado que já passou pelo check-in exibe `Ingresso já utilizado` | R10 |
| F05-CA05 | Ingresso confirmado ainda não usado exibe `Entrada liberada` e fica registrado como utilizado, sem mudar de status | R10 |
| F05-CA06 | Vale a primeira situação da lista: código de outro evento em evento cancelado dá `Ingresso inválido para este evento`; ingresso já utilizado em evento cancelado dá `Evento cancelado` | R10 |
| F05-CA07 | Dois check-ins simultâneos do mesmo código resultam em um `Entrada liberada` e um `Ingresso já utilizado` | R10 |
| F05-CA08 | O check-in é feito na página de gestão do evento, e só `Entrada liberada` altera dados | R04, R10 |

### F06: Painel

Os números do evento na página de gestão.

**Provê**

- Seção do painel na página de gestão, com os seis números, calculados a cada carregamento.

**Consome**

- F02: página de gestão (ponto de extensão), carregador de evento do dono, lotação, status e formatação de preço.
- F03: ingressos (status, preço pago, `checked_in_at`) e o cálculo de vagas disponíveis.

| ID | Critério | Regras |
|---|---|---|
| F06-CA01 | A página de gestão mostra `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita` e `Estornados` | R04, R12 |
| F06-CA02 | Com lotação 10 e ingressos confirmados de R$ 100,00, R$ 100,00 e R$ 150,00 (um deles com check-in), 2 pendentes e 1 recusado, mostra Confirmados 3, Pendentes 2, Check-ins 1, Vagas disponíveis 5, Receita R$ 350,00 e Estornados 0 | R05, R12 |
| F06-CA03 | A Receita soma o preço pago de cada ingresso confirmado, não o preço atual do evento; pendente, recusado, cancelado e estornado não entram | R03, R12 |
| F06-CA04 | Ingresso estornado conta só em Estornados, mesmo que tenha passado pelo check-in | R12 |
| F06-CA05 | Em evento cancelado, Vagas disponíveis é 0 | R05, R12 |
| F06-CA06 | Evento sem vendas mostra zeros, Receita `R$ 0,00` e Vagas disponíveis igual à lotação | R05, R12 |
| F06-CA07 | O painel conta só os ingressos do próprio evento | R12, R13 |

### F07: Cancelamento

Cancelamento irreversível do evento, com efeito em todas as outras features.

**Provê**

- Ação de cancelar na página de gestão, `POST /organizador/eventos/{id}/cancelar`.
- Transição do evento para `cancelled` e dos ingressos para `refunded` ou `cancelled`.
- Página de gestão de evento cancelado, sem edição.

**Consome**

- F02: página de gestão, carregador de evento do dono, status do evento e o bloqueio de edição e publicação.
- F03: ingressos, contador de vagas e a regra de que o gateway só altera ingresso pendente.
- F04: listagem, compra e consulta, que precisam refletir o cancelamento.
- F05: check-in, que precisa responder `Evento cancelado`.
- F06: painel, que precisa mostrar os estornos e zerar a receita.

| ID | Critério | Regras |
|---|---|---|
| F07-CA01 | O dono cancela um evento publicado pela página de gestão, que passa a mostrá-lo como cancelado | R04, R11 |
| F07-CA02 | Em até 10 s, os confirmados (com ou sem check-in) ficam estornados e os pendentes ficam cancelados; os recusados continuam recusados | R11 |
| F07-CA03 | A resposta do gateway que chega depois do cancelamento, aprovando (0003) ou recusando (0004), não muda o status de nenhum ingresso | R11 |
| F07-CA04 | O cancelamento é irreversível: depois dele, editar, publicar e cancelar de novo são recusados, inclusive em envio direto, e a página de gestão não oferece essas ações | R11 |
| F07-CA05 | Rascunho não pode ser cancelado: a página não oferece a ação, e o envio direto é recusado | R11 |
| F07-CA06 | Compras e respostas do gateway simultâneas ao cancelamento não deixam nenhum ingresso pendente ou confirmado no evento cancelado | R05, R11 |
| F07-CA07 | O cancelamento funciona a partir de uma página de gestão aberta antes das últimas vendas, e atinge também esses ingressos | R11 |
| F07-CA08 | Depois de reiniciar o app, evento e ingressos continuam como o cancelamento os deixou | R11 |

## 5. Dependências e waves

Uma aresta `A → B` significa que B consome diretamente algo que A provê. Dependências transitivas não são desenhadas: F05, por exemplo, usa a sessão de F01 por meio do carregador de F02.

```mermaid
graph LR
  F01[F01 Contas e acesso]
  F02[F02 Eventos do organizador]
  F03[F03 Vitrine, compra e gateway]
  subgraph W4[W4 em paralelo]
    F04[F04 API de parceiros]
    F05[F05 Check-in]
    F06[F06 Painel]
  end
  F07[F07 Cancelamento]

  F01 --> F02
  F01 --> F03
  F02 --> F03
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F02 --> F07
  F03 --> F07
  F04 --> F07
  F05 --> F07
  F06 --> F07
```

| Wave | Features | Execução | Começa quando |
|---|---|---|---|
| W1 | F01 | Sozinha | O harness está na main |
| W2 | F02 | Sozinha | F01 está concluída |
| W3 | F03 | Sozinha | F02 está concluída |
| W4 | F04, F05, F06 | Em paralelo: uma branch, uma worktree e um PR por feature | F03 está concluída |
| W5 | F07 | Sozinha | F04, F05 e F06 estão integradas à main e concluídas |

### Por que F04, F05 e F06 não dependem entre si

As três só leem ou escrevem o que F02 e F03 já entregam:

- **O check-in é compartilhado pelo dado, não pelo código.** F04 devolve `checkedIn` e F06 conta check-ins, mas ambas leem `tickets.checked_in_at`, criado por F03. F05 é a única que grava o campo. Sem F05, as outras duas são testáveis com o campo preenchido direto no banco.
- **O canal de venda é indiferente.** F05 e F06 tratam qualquer linha de `tickets`; não precisam de F04 para ter ingressos.
- **O evento cancelado já existe no modelo.** O status `cancelled` vem de F02 e os status `refunded` e `cancelled`, de F03. Cada feature trata esses casos desde a W4, com dados de teste; F07 só passa a produzi-los.
- **Poucos arquivos em comum.** F04 tem rotas próprias; F05 e F06 acrescentam seções independentes na página de gestão. Nenhuma das três precisa de migration. O conflito esperado se limita às linhas de registro dos módulos.

O que só se prova com as três juntas está nos critérios `X-W4`. Por isso os `X-W4` ficam só no contrato de F06: **F04 e F05 se concluem com a avaliação na própria branch, e a avaliação que conclui F06 é feita na main, depois do merge dos três PRs**.

### Por que F07 fica por último

F07 depende em código de F02 e F03. De F04, F05 e F06, ela depende para provar o comportamento: foi exatamente aí que a primeira tentativa quebrou. Cancelar só está pronto quando API, check-in e painel reagem ao cancelamento real.

## 6. Critérios cross-feature

O ID diz a aresta: `X-<provê>-<consome>-NN`. Cada critério entra no contrato da feature da coluna **Contrato** (a que consome), e é verificado pelas interfaces reais, sem dados inseridos direto no banco.

| ID | Critério | Regras | Contrato |
|---|---|---|---|
| X-F01-F02-01 | O evento criado na sessão do organizador A pertence a A: aparece na lista de A e não na de B | R13 | F02 |
| X-F01-F02-02 | A URL de gestão de um evento real de A, aberta pelo participante da seed (403) e deslogado (vai a `/entrar`), não exibe nenhum dado do evento | R13 | F02 |
| X-F01-F03-01 | Um participante recém-cadastrado pela interface compra na vitrine e vê o ingresso em "Meus ingressos"; outro participante não o vê | R06, R09 | F03 |
| X-F01-F03-02 | O visitante que tenta comprar passa por `/entrar`, volta à página do evento e consegue comprar | R06 | F03 |
| X-F02-F03-01 | O evento criado na área de organizador só aparece na vitrine depois de publicado, com o nome, a data, o local e o preço cadastrados | R02 | F03 |
| X-F02-F03-02 | Depois que o organizador muda o preço de R$ 100,00 para R$ 150,00, a compra anterior mantém preço pago de R$ 100,00 e a seguinte grava R$ 150,00 | R03 | F03 |
| X-F02-F03-03 | Com 2 vagas ocupadas por compras reais (pendentes ou confirmadas), reduzir a lotação para 1 é rejeitado; aumentar para 3 é aceito e abre exatamente 1 vaga | R03, R05 | F03 |
| X-F02-F03-04 | Reduzir a lotação ao mesmo tempo que chegam compras nunca deixa mais vagas ocupadas que a lotação | R03, R07 | F03 |
| X-F03-F04-01 | Vitrine e API vendem as mesmas vagas: a compra em um canal reduz as disponíveis nos dois, e quando a API vende a última, a vitrine exibe `Ingressos esgotados` e a API responde 409 | R05, R07 | F04 |
| X-F03-F04-02 | O ingresso comprado na vitrine é consultável pela API, com o mesmo código de "Meus ingressos" e o status equivalente | R09 | F04 |
| X-F03-F04-03 | A compra pela API com final 0004 ocupa a vaga enquanto pendente; em até 45 s fica `declined` e `availableSeats` volta a subir. Com final 0001, fica `confirmed` em até 5 s | R05, R08 | F04 |
| X-F03-F04-04 | O evento criado pelo organizador fica fora da listagem da API enquanto rascunho e, depois de publicado, aparece com `availableSeats` e `priceCents` iguais aos cadastrados | R02, R05 | F04 |
| X-F03-F04-05 | 30 compras simultâneas divididas entre vitrine e API, em evento com lotação 5, resultam em exatamente 5 ingressos | R07 | F04 |
| X-F02-F05-01 | O dono faz o check-in na página de gestão do evento; organizador B, participante e visitante não veem o campo, e o envio direto deles não revela nem altera o ingresso | R04, R13 | F05 |
| X-F03-F05-01 | O código de uma compra real dá `Ingresso não confirmado` enquanto pendente, `Entrada liberada` depois de confirmado e `Ingresso já utilizado` na segunda vez | R08, R10 | F05 |
| X-F03-F05-02 | O código de uma compra recusada pelo gateway dá `Ingresso não confirmado` | R08, R10 | F05 |
| X-F03-F05-03 | O código de um ingresso confirmado do evento E2, de B, usado no check-in de E1, de A, dá `Ingresso inválido para este evento` e não consome o ingresso | R10, R13 | F05 |
| X-F02-F06-01 | O dono vê o painel na página de gestão; organizador B, participante e visitante, na mesma URL, não veem nenhum número | R04, R12, R13 | F06 |
| X-F02-F06-02 | Depois que o organizador aumenta a lotação, Vagas disponíveis do painel sobe na mesma quantidade | R03, R12 | F06 |
| X-F03-F06-01 | O painel acompanha uma compra real: Pendentes sobe na compra; na aprovação, passa a Confirmados e soma na Receita; na recusa, sai de Pendentes e a vaga volta | R05, R08, R12 | F06 |
| X-F03-F06-02 | Duas compras a R$ 100,00 e uma feita depois da mudança para R$ 150,00, todas confirmadas, dão Receita `R$ 350,00` | R03, R12 | F06 |
| X-F02-F07-01 | Depois de cancelado pela página de gestão, o evento não mostra formulário de edição, e o envio direto de edição ou publicação é recusado sem alterar nada | R04, R11 | F07 |
| X-F02-F07-02 | O organizador B não consegue cancelar um evento de A: o envio direto responde 404 e o evento continua à venda | R11, R13 | F07 |
| X-F03-F07-01 | Com um ingresso confirmado e um pendente (final 0003), cancelar mostra `estornado` e `cancelado` em "Meus ingressos" em até 10 s, e continua assim 45 s depois da compra pendente | R09, R11 | F07 |
| X-F03-F07-02 | O evento cancelado sai da vitrine, e a compra enviada de uma página aberta antes é recusada sem criar ingresso | R02, R11 | F07 |
| X-F04-F07-01 | O evento cancelado sai da listagem da API, e a compra dele responde 404 `event_not_available` | R02, R11 | F07 |
| X-F04-F07-02 | Pela consulta da API, em até 10 s o ingresso confirmado fica `refunded` e o pendente fica `cancelled`, e continua assim depois da resposta tardia do gateway | R11 | F07 |
| X-F05-F07-01 | No evento cancelado, o código de um ingresso que estava confirmado dá `Evento cancelado`, com ou sem check-in anterior: ninguém entra | R10, R11 | F07 |
| X-F06-F07-01 | Cancelado um evento com um confirmado e um pendente, o painel mostra Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita `R$ 0,00` e Estornados 1 | R05, R11, R12 | F07 |
| X-F06-F07-02 | Se o confirmado já tinha passado pelo check-in antes do cancelamento, o painel também mostra Check-ins 0 e Receita `R$ 0,00` | R11, R12 | F07 |

### Integração da wave paralela

Não correspondem a arestas: provam que F04, F05 e F06, feitas sem depender uma da outra, funcionam juntas. Ficam no contrato de F06 e são verificados na main, depois do merge dos três PRs.

| ID | Critério | Regras | Contrato |
|---|---|---|---|
| X-W4-01 | O código recebido em uma compra pela API passa no check-in como o da vitrine: `Entrada liberada` e depois `Ingresso já utilizado` | R10 | F06 |
| X-W4-02 | As compras pela API contam no painel (Pendentes, Confirmados, Vagas disponíveis e Receita) exatamente como as da vitrine | R05, R12 | F06 |
| X-W4-03 | Depois do check-in na página de gestão, a consulta pela API devolve `checkedIn: true` e `status: "confirmed"` | R10 | F06 |
| X-W4-04 | Depois de um check-in liberado, o painel sobe Check-ins em 1 e mantém Confirmados e Receita; tentativas recusadas não mudam nada | R10, R12 | F06 |

## 7. Rastreabilidade

### Regras do brief

| Regra | Tema | Critérios da feature | Critérios cross-feature |
|---|---|---|---|
| R01 | Dados do evento e data futura | F02-CA01, F02-CA02, F02-CA03, F02-CA04 | nenhum: a regra vive só em F02 |
| R02 | Rascunho, publicação e o que está à venda | F02-CA01, F02-CA05, F03-CA01, F03-CA02, F03-CA16, F04-CA01, F04-CA02, F04-CA06, F04-CA08 | X-F02-F03-01, X-F03-F04-04, X-F03-F07-02, X-F04-F07-01 |
| R03 | Lotação mínima e mudança de preço | F02-CA07, F02-CA08, F03-CA12, F06-CA03 | X-F02-F03-02, X-F02-F03-03, X-F02-F03-04, X-F02-F06-02, X-F03-F06-02 |
| R04 | Página de gestão com URL própria | F02-CA06, F05-CA08, F06-CA01, F07-CA01 | X-F02-F05-01, X-F02-F06-01, X-F02-F07-01 |
| R05 | Vagas ocupadas e disponíveis | F02-CA07, F03-CA01, F03-CA06, F03-CA09, F04-CA01, F06-CA02, F06-CA05, F06-CA06, F07-CA06 | X-F02-F03-03, X-F03-F04-01, X-F03-F04-03, X-F03-F04-04, X-F03-F06-01, X-F06-F07-01, X-W4-02 |
| R06 | Compra pendente, sem esperar o gateway | F03-CA03, F03-CA04, F03-CA06, F03-CA13, F04-CA03, F04-CA05 | X-F01-F03-01, X-F01-F03-02 |
| R07 | Lotação nunca ultrapassada | F03-CA07, F03-CA08, F03-CA09, F04-CA07, F04-CA08, F04-CA11 | X-F02-F03-04, X-F03-F04-01, X-F03-F04-05 |
| R08 | Resposta do gateway | F03-CA05, F03-CA06, F03-CA14, F03-CA15, F04-CA09 | X-F03-F04-03, X-F03-F05-01, X-F03-F05-02, X-F03-F06-01 |
| R09 | Código único e "Meus ingressos" | F03-CA10, F03-CA11, F04-CA09, F04-CA12 | X-F01-F03-01, X-F03-F04-02, X-F03-F07-01 |
| R10 | Check-in | F05-CA01, F05-CA02, F05-CA03, F05-CA04, F05-CA05, F05-CA06, F05-CA07, F05-CA08 | X-F03-F05-01, X-F03-F05-02, X-F03-F05-03, X-F05-F07-01, X-W4-01, X-W4-03, X-W4-04 |
| R11 | Cancelamento | F02-CA12, F03-CA02, F03-CA15, F03-CA16, F04-CA02, F04-CA06, F07-CA01, F07-CA02, F07-CA03, F07-CA04, F07-CA05, F07-CA06, F07-CA07, F07-CA08 | X-F02-F07-01, X-F02-F07-02, X-F03-F07-01, X-F03-F07-02, X-F04-F07-01, X-F04-F07-02, X-F05-F07-01, X-F06-F07-01, X-F06-F07-02 |
| R12 | Painel | F03-CA12, F06-CA01, F06-CA02, F06-CA03, F06-CA04, F06-CA05, F06-CA06, F06-CA07 | X-F02-F06-01, X-F02-F06-02, X-F03-F06-01, X-F03-F06-02, X-F06-F07-01, X-F06-F07-02, X-W4-02, X-W4-04 |
| R13 | Acesso e isolamento | F01-CA07, F01-CA08, F01-CA09, F01-CA10, F02-CA09, F02-CA10, F02-CA11, F06-CA07 | X-F01-F02-01, X-F01-F02-02, X-F02-F05-01, X-F03-F05-03, X-F02-F06-01, X-F02-F07-02 |

### Fluxo do avaliador

| Passo | O que verifica | Critérios |
|---|---|---|
| 1 | Subida em clone limpo com a seed | H-CA01, H-CA05, F01-CA04 |
| 2 | E1 como rascunho, fora da vitrine e da API | F02-CA01, F03-CA02, F04-CA02, X-F02-F03-01, X-F03-F04-04 |
| 3 | Data de ontem rejeitada | F02-CA03 |
| 4 | Publicação; E1 na vitrine e na API com 2 vagas e 10000 centavos | F02-CA05, F03-CA01, F04-CA01, X-F02-F03-01, X-F03-F04-04 |
| 5 | Conta nova, compra na vitrine, pendente e depois confirmado | F01-CA01, F03-CA03, F03-CA05, F03-CA10, F03-CA11, X-F01-F03-01 |
| 6 | Compra pela API com final 0004; vagas em 0 | F04-CA03, X-F03-F04-01, X-F03-F04-03 |
| 7 | 409 `sold_out` na API e `Ingressos esgotados` na vitrine | F03-CA07, F04-CA07, X-F03-F04-01 |
| 8 | Recusa libera a vaga; T3 confirmado | F03-CA05, F03-CA06, F04-CA09, X-F03-F04-03 |
| 9 | Lotação, preço novo e painel com R$ 350,00 | F02-CA07, F02-CA08, F06-CA01, X-F02-F03-02, X-F02-F03-03, X-F02-F06-02, X-F03-F06-02, X-W4-02 |
| 10 | Mensagens de check-in; Check-ins 1 | F05-CA01, F05-CA03, F05-CA04, F05-CA05, X-F03-F05-01, X-F03-F05-02, X-W4-04 |
| 11 | Isolamento de B, participante e visitante; C3 inválido em E1 | F01-CA07, F01-CA08, F02-CA09, F02-CA10, X-F01-F02-01, X-F01-F02-02, X-F02-F06-01, X-F03-F05-03 |
| 12 | Cancelamento de E3 com T5 pendente e T6 confirmado, com a página já aberta | F07-CA01, F07-CA07 |
| 13 | E3 fora da vitrine e da API; 404; estorno e cancelamento em até 10 s; sem edição | F03-CA02, F04-CA02, F04-CA06, F07-CA02, F07-CA04, X-F02-F07-01, X-F03-F07-02, X-F04-F07-01, X-F04-F07-02 |
| 14 | Resposta tardia sem efeito; `Evento cancelado`; painel zerado com 1 estorno | F05-CA02, F07-CA03, X-F04-F07-02, X-F05-F07-01, X-F06-F07-01 |
| 15 | 30 compras simultâneas, duas rodadas; painel com 5 confirmados | F03-CA08, F04-CA11, X-W4-02 |
| 16 | 401 nas três rotas, 422 e 404 de ingresso | F04-CA04, F04-CA05, F04-CA10 |
| 17 | Gates, derrubar e subir de novo, credenciais funcionando | H-CA02, H-CA03, H-CA04, F01-CA04 |

O passo 18 confere os artefatos do repositório, não o produto; é coberto pelas regras de processo do [AGENTS.md](../AGENTS.md).

## 8. Fora de escopo

Do brief:

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real: recarregar a página basta.
- Fuso horário: o fluxo só usa datas com pelo menos um dia de folga.

Deste PRD:

- Recuperação e troca de senha, edição de perfil e exclusão de conta.
- Despublicar, excluir ou duplicar evento, e desfazer check-in.
- Busca, filtros e paginação na vitrine e na lista do organizador.
- Lista de compradores ou de ingressos na página de gestão.
- Gestão de chaves de parceiro (existe uma só, por configuração) e limite de requisições na API.
- Idempotência de compra na API: cada POST aceito é uma compra nova.

## 9. Decisões de produto

O brief deixa estes pontos abertos. São decisões do projeto; mudá-las exige atualizar este PRD.

| ID | Tema | Decisão |
|---|---|---|
| D01 | IDs | Strings opacas e aleatórias com prefixo: `usr_`, `evt_`, `tkt_` |
| D02 | Código do ingresso | 8 caracteres, letras maiúsculas e dígitos, sem `0`, `O`, `1`, `I`, `L` (ambíguos) nem `Z`. Sem o `Z`, o código `ZZZZZZZZ` do passo 10 nunca existe. O check-in ignora espaços nas pontas e diferença entre maiúsculas e minúsculas |
| D03 | Endereços | `/`, `/eventos/{id}`, `/cadastro`, `/entrar`, `/sair`, `/meus-ingressos`, `/organizador`, `/organizador/eventos/novo` e `/organizador/eventos/{id}` |
| D04 | Acesso negado | Evento alheio na gestão: 404, `Evento não encontrado`, idêntico ao de evento inexistente. Participante na área de organizador: 403, `Acesso restrito a organizadores`. Visitante: redirecionado a `/entrar` e, depois do login, de volta à página pedida, se for do próprio site |
| D05 | Conta | Senha de 8 caracteres a 72 bytes (limite do bcrypt). E-mail sem distinção de maiúsculas. O cadastro já inicia a sessão |
| D06 | Sessão | Guardada no banco e identificada por cookie `HttpOnly` e `SameSite=Lax`; sobrevive a `down` e `up` |
| D07 | Mensagens além das fixadas | `E-mail já cadastrado`; `E-mail ou senha inválidos`; `A data de início precisa estar no futuro`; `A lotação não pode ser menor que as vagas ocupadas`; `O cartão precisa ter 16 dígitos`; `Evento não disponível`; `Evento cancelado não pode ser alterado`. O formulário rejeitado volta com o que foi digitado, exceto senha e cartão |
| D08 | Quem compra na vitrine | Só participante. Visitante vê a vitrine e um link para entrar; organizador vê, mas não compra |
| D09 | Evento esgotado | Continua na vitrine e na listagem da API (com `availableSeats` 0), pois continua publicado |
| D10 | Evento com data passada | A data não tira o evento da vitrine nem impede compra, publicação ou check-in: R01 só a exige futura ao criar e ao editar |
| D11 | Rascunho | Não pode ser cancelado (R11 fala de evento publicado); fica como rascunho |
| D12 | Evento cancelado na gestão | Continua na lista do dono, marcado como cancelado. O campo de check-in continua disponível e segue a lista de R10. O cancelamento é um botão com aviso de que é irreversível, sem diálogo de JavaScript |
| D13 | Garantia da lotação | Contador `occupied_seats` no evento, alterado por UPDATE condicional atômico (só ocupa se o evento está à venda e há vaga), com uma restrição no banco como segunda barreira. Como o contador nasce em F02, ela valida R03 sem depender de F03 |
| D14 | Gateway assíncrono | O resultado e o horário previsto da resposta são gravados com a compra, então reiniciar o app não perde respostas. O atraso é sorteado com folga para que a mudança de status caia dentro da faixa do brief. `GATEWAY_DELAY_SCALE` só é diferente de 1 em testes |
| D15 | Cancelamento | Evento e ingressos mudam juntos, na mesma transação: o prazo de 10 s é teto, não previsão |
| D16 | Check-in depois do cancelamento | O registro do check-in é mantido no ingresso estornado: `checkedIn` continua `true` na API, mas não conta no painel |
| D17 | Dados do cartão | Só os 4 últimos dígitos podem ser gravados. O cartão é aceito só com 16 dígitos seguidos, sem espaços, nos dois canais |
| D18 | Valores | Preço digitado em reais, com vírgula ou ponto decimal; guardado em centavos; exibido como `R$ 1.234,56`, com espaço comum. Limites: lotação até 1.000.000 e preço até R$ 1.000.000,00 |
| D19 | Datas | Interpretadas e exibidas no horário de Brasília; na API, com o deslocamento `-03:00` |
| D20 | API de parceiros | JSON quebrado, corpo ausente ou `Content-Type` diferente de JSON contam como corpo inválido (422). Campos extras são ignorados. `cardNumber` precisa ser string |
