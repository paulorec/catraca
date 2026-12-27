# AGENTS.md: Catraca

Porta de entrada de todo agente que trabalha neste repositório. Leia inteiro antes de agir.
O produto é o MVP de venda de ingressos descrito em [docs/brief.md](docs/brief.md), a fonte única de verdade: **nunca edite o brief**.
Em caso de dúvida, registre a interpretação na spec da feature.

## Comandos

O host só precisa de Docker e Node/npm. **Não rode `npm install` no host**: dependências, build e testes ficam em containers.

| Para | Comando |
|---|---|
| Subir (build, migrations e seed incluídos) | `npm run up` |
| Derrubar containers e rede (os dados ficam no volume) | `npm run down` |
| Gates: typecheck + todos os testes, em banco separado | `npm run gates` |
| Um arquivo de teste | `npm run test:one -- test/db.test.ts` |
| Um teste pelo nome | `npm run test:one -- test/db.test.ts -t "idempotente"` |
| Logs do app | `npm run logs` |
| Logs do banco | `docker compose logs db` |
| Rodar a seed de novo, com o app no ar | `npm run seed` |
| Abrir o banco do produto | `docker compose exec db psql -U catraca` |
| Apagar também os dados (destrutivo) | `docker compose --profile gates down -v` |
| Atualizar o lockfile depois de mudar dependências | `docker run --rm -v "$PWD":/w -w /w node:22.24.0-alpine npm install --package-lock-only` |

- Produto e API: <http://localhost:3000>. Saúde: `GET /health`.
- `npm run gates` sai com código diferente de 0 se algo falhar, não depende do `up` e não toca o banco do produto.
- Os scripts `container:*` do package.json rodam só dentro dos containers.
- O código é copiado para a imagem: depois de alterá-lo, rode `npm run up` de novo.
- Porta 3000 ocupada: `APP_PORT=3100 npm run up`.
- **Worktrees em paralelo:** o projeto compose tem nome fixo (`catraca`), então dê a cada worktree nome e porta próprios, e use o mesmo nome no `down` e nos `gates`:
  `COMPOSE_PROJECT_NAME=catraca-<id> APP_PORT=31NN npm run up`

## Stack

Node 22 LTS, TypeScript, Fastify, HTML renderizado no servidor (sem SPA), PostgreSQL 16, Vitest contra um Postgres real, tudo em docker compose.

| Caminho | Conteúdo |
|---|---|
| `src/main.ts` | Início: migrations, seed e só então a porta |
| `src/app.ts` | `buildApp()`: monta o Fastify e registra as rotas |
| `src/config.ts` | Variáveis de ambiente, defaults e validação |
| `src/db/` | Pool, migrations e seed |
| `src/auth/` | Senha, usuários, sessões e guardas de acesso |
| `src/events/` | Eventos: serviço, validação do formulário, catálogo à venda, bloqueio (`lock.ts`) e cancelamento (`cancel.ts`) |
| `src/tickets/` | Ingressos: compra, consultas e aplicação da resposta do gateway |
| `src/gateway/` | Gateway simulado e o worker que aplica as respostas vencidas |
| `src/partner/` | API de parceiros (`/api/partner`): chave, rotas e erros do contrato fixo |
| `src/check-in/` | Check-in: as cinco respostas de R10 |
| `src/panel/` | Consulta dos números do painel |
| `src/ids.ts` | Geração dos IDs com prefixo |
| `src/format.ts` | Leitura e exibição de preço e data |
| `src/web/` | Páginas, layout e a tag `html` |
| `src/web/organizer/` | Área do organizador e página de gestão; cada feature acrescenta a própria seção em `sections.ts` |
| `migrations/` | SQL versionado |
| `test/` | Testes Vitest |
| `scripts/` | `gates.sh`, usado por `npm run gates` e `npm run test:one` |

### Variáveis de ambiente

Todas têm default de dev; nenhuma é obrigatória e nenhuma chave real é usada.

| Variável | Default | Uso |
|---|---|---|
| `PARTNER_API_KEY` | `dev-partner-key` | Chave da API de parceiros |
| `GATEWAY_MODE` | `simulated` | Único modo suportado |
| `GATEWAY_DELAY_SCALE` | `1` | Multiplica os atrasos do gateway. `1` segue o brief; valores menores, só em testes |
| `APP_PORT` | `3000` | Porta no host (só do compose) |
| `DATABASE_URL`, `HOST`, `PORT` | ver `src/config.ts` | Internas; o compose define `DATABASE_URL` |

## Convenções de código

- TypeScript strict, ESM, imports relativos com extensão `.js`. Sem `any` e sem `@ts-ignore`.
- Identificadores em inglês; textos de interface, mensagens de teste e documentação em português. Mensagens e rótulos fixados pelo brief são copiados literalmente.
- Versões exatas no package.json (sem `^` nem `~`), sempre com o package-lock.json atualizado.
- Variável de ambiente se lê só em `src/config.ts`; o resto do código recebe `Config`.
- SQL direto com `pg`, sempre com parâmetros (`$1`), nunca com interpolação de valores.
- HTML só pela tag `html` de `src/web/html.ts`, que escapa as interpolações.
- Dinheiro em centavos, inteiro. Datas em `timestamptz`. IDs são strings com prefixo (`usr_`, `evt_`, `tkt_`). E-mails gravados em minúsculas.
- Migrations: arquivo novo `NNN_descricao.sql`, sem `BEGIN`/`COMMIT` (o runner já abre a transação). Nunca altere uma migration já integrada à main. Em features paralelas, reserve os números nos planos para não colidirem.
- A seed continua idempotente: rodar N vezes não falha nem duplica.
- Todo comportamento novo tem teste. Testes de rota usam `app.inject()`; testes de banco usam `createTestPool()`, sem mock do Postgres, e preparam os próprios dados.
- Nunca pule, enfraqueça ou apague um teste para os gates passarem.

## Processo

1. **Cada feature tem a própria pasta**, `docs/features/<ID>/`, com o ID do PRD:
   - `spec.md`: comportamento, regras do brief cobertas, o que a feature provê e consome, interpretações;
   - `plano.md`: passos de implementação, arquivos e migrations;
   - `contrato.md`: pré-requisitos de ambiente, itens verificáveis por comando ou efeito observável e o mapeamento de cada critério da feature no PRD para pelo menos um item;
   - `relatorios/`: relatórios de avaliação.
2. **Spec, plano e contrato vêm antes do código.** A implementação segue a ordem das waves do PRD.
3. **Quem implementa NÃO avalia.** O avaliador é um agente de contexto separado (outra sessão ou subagente novo). Ele avalia um commit, item a item do contrato, executando as verificações, e não corrige código.
4. **Todo relatório de avaliação é um arquivo NOVO** em `relatorios/`, numerado em sequência: `001.md`, `002.md`. Ele registra data, commit avaliado, ferramenta e modelo, e o veredito de cada item do contrato com evidência (comando e saída). **Depois de commitado, nunca é editado, renomeado nem apagado**: erro em relatório se corrige com outro relatório.
5. **Item reprovado volta para o implementador**, e a correção passa por uma nova avaliação do contrato inteiro, com novo relatório.
6. **Uma feature só é concluída quando o relatório mais recente aprova todos os itens do contrato.** Gates verdes ou a palavra do implementador não bastam.
7. **Atualize `docs/estado.json` ao fim de cada etapa**, mexendo só na entrada da sua feature. Ele precisa bater com a realidade.
8. **Features em paralelo:** uma branch e uma worktree por feature, integradas à main por PR. Rode `npm run gates` antes de abrir o PR e de novo na main depois do merge.
9. Não faça commit, push nem merge sem que a sua tarefa peça.

### docs/estado.json

`features` tem um objeto por feature do PRD:

```json
{ "id": "F01", "nome": "Nome da feature", "status": "pendente", "relatorio": null }
```

- `status`: `pendente`, `especificada`, `em_implementacao`, `em_avaliacao`, `reprovada` ou `concluida`.
- `relatorio`: caminho, a partir da raiz, do relatório mais recente (ex.: `docs/features/F01/relatorios/002.md`), ou `null` se ainda não houve avaliação.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Enunciado (não editar) | `docs/brief.md` |
| PRD: features, dependências, waves e critérios | `docs/PRD.md` |
| Spec, plano, contrato e relatórios de cada feature | `docs/features/<ID>/` |
| Estado do projeto | `docs/estado.json` |
| Como rodar, para pessoas | `README.md` |

## Credenciais de dev

Criadas ou restauradas pela seed (`src/db/seed.ts`) a cada subida. Se mudarem, atualize também o README.

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.local` | `organizador-a-123` |
| Organizador B | `organizador.b@catraca.local` | `organizador-b-123` |
| Participante | `participante@catraca.local` | `participante-123` |

Chave de parceiro (cabeçalho `X-Api-Key`): `dev-partner-key`
