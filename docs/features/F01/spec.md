# F01: Contas e acesso · Spec

Critérios: [PRD, F01](../../PRD.md#f01-contas-e-acesso). Fonte de verdade: [brief](../../brief.md).

## Objetivo

Permitir que participantes criem conta, entrem e saiam, e que só organizadores alcancem a área `/organizador`.

## Regras cobertas

- **R13** (parte): participante e visitante não acessam a área de organizador. O isolamento entre organizadores é de F02.
- Seção "Quem usa" do brief: cadastro só de participante; contas de organizador só pela seed.

## Provê

### Banco: `migrations/002_sessions.sql`

| Tabela `sessions` | Tipo | Observação |
|---|---|---|
| `token_hash` | `text` PK | SHA-256 do token, em hexadecimal; o token puro só existe no cookie |
| `user_id` | `text NOT NULL` | FK para `users(id)`, `ON DELETE CASCADE` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |
| `expires_at` | `timestamptz NOT NULL` | 30 dias após a criação |

A tabela `users` já existe (`001_users.sql`).

### Módulos

`src/auth/users.ts`

```ts
interface User { id: string; name: string; email: string; role: 'organizer' | 'participant' }
createParticipant(db: Queryable, input: { name: string; email: string; password: string }): Promise<{ ok: true; user: User } | { ok: false; reason: 'email_taken' }>
authenticate(db: Queryable, email: string, password: string): Promise<User | null>
```

`src/auth/sessions.ts`

```ts
createSession(db: Queryable, userId: string): Promise<string>
findSessionUser(db: Queryable, token: string): Promise<User | null>
deleteSession(db: Queryable, token: string): Promise<void>
```

`src/auth/hook.ts`

```ts
request.user: User | null
```

`src/auth/guards.ts`

```ts
requireOrganizer(request: FastifyRequest, reply: FastifyReply): Promise<void>
requireParticipant(request: FastifyRequest, reply: FastifyReply): Promise<void>
```

`src/web/organizer/area.ts`

```ts
organizerArea(area: FastifyInstance, deps: AppDeps): Promise<void>
```

`src/web/page.ts`

```ts
sendPage(reply: FastifyReply, title: string, content: Html, statusCode?: number): FastifyReply
```

`src/auth/email.ts`

```ts
normalizeEmail(value: string): string
isValidEmail(value: string): boolean
```

`src/ids.ts`

```ts
newId(prefix: 'usr' | 'evt' | 'tkt'): string
```

`src/db/pool.ts`

```ts
type Queryable = Pick<pg.Pool, 'query'> | Pick<pg.PoolClient, 'query'>
```

- `organizerArea` é registrada com o prefixo `/organizador`. **Toda** rota da área, de qualquer feature, é registrada dentro dela.
- `sendPage` aplica o layout com a navegação do usuário atual (`reply.request.user`) e usa status 200 por padrão.
- `newId` gera o prefixo, `_` e 16 caracteres aleatórios de `a-z0-9`, com `node:crypto`.

### Rotas e páginas

| Rota | Campos | Resultado |
|---|---|---|
| `GET /cadastro` | `?next=` opcional | Formulário |
| `POST /cadastro` | `name`, `email`, `password`, `next` | 303 para `next` ou `/`, com sessão. Inválido: 422. E-mail existente: 409 |
| `GET /entrar` | `?next=` opcional | Formulário. Com sessão ativa: 303 para o destino padrão do papel |
| `POST /entrar` | `email`, `password`, `next` | 303 para `next` ou o destino padrão: `/organizador` (organizador) ou `/` (participante). Falha: 401 |
| `POST /sair` | nenhum | 303 para `/`; apaga a sessão e o cookie |
| `GET /organizador` | nenhum | Página com o título `Área do organizador`, ainda vazia |

Guardas:

| Quem | Em `/organizador` e tudo abaixo (`requireOrganizer`) | Em ação de participante (`requireParticipant`) |
|---|---|---|
| Visitante | 303 para `/entrar?next=…` | 303 para `/entrar?next=…` |
| Participante | 403 `Acesso restrito a organizadores` | segue |
| Organizador | segue | 403 `Acesso restrito a participantes` |

`next` leva o endereço pedido, com `encodeURIComponent`. Em `POST` dentro de `/organizador`, leva `/organizador`.

### Mensagens

`Informe o nome` · `E-mail inválido` · `A senha precisa ter pelo menos 8 caracteres` · `A senha é longa demais` · `E-mail já cadastrado` · `E-mail ou senha inválidos` · `Acesso restrito a organizadores` · `Acesso restrito a participantes`

Navegação do layout: visitante vê `Entrar` e `Criar conta`; participante vê o próprio nome e o botão `Sair`; organizador vê também o link `Área do organizador`.

## Consome

Do harness: `buildApp`, `Config`, `html`, `layout`, o runner de migrations, `hashPassword`/`verifyPassword`, a tabela `users` e as contas da seed.

## Decisões técnicas

- **Sessão no banco** (D06), com cookie `catraca_session`: 32 bytes aleatórios em base64url, `HttpOnly`, `SameSite=Lax`, `Path=/`. Sem `Secure`, porque o produto roda em `http://localhost`. `SameSite=Lax` também impede que outro site envie os formulários com a sessão do usuário.
- **`buildApp` passa a ser assíncrona** (`Promise<FastifyInstance>`): `await app.register(cookie)` antes do hook de sessão garante que os cookies já estejam lidos quando ele roda.
- **Guarda por escopo, não por comparação de URL**: `requireOrganizer` é um hook `onRequest` do escopo `/organizador`, que também tem o próprio `setNotFoundHandler`. Assim, endereço inexistente abaixo da área também exige organizador, e variações como `/%6Frganizador` não escapam.
- **Papel fixo no cadastro**: `createParticipant` grava sempre `participant`; campos extras do formulário são ignorados.
- **E-mail duplicado** é detectado pela restrição `users_email_key`, não por consulta prévia, para valer sob cadastros simultâneos.
- **Login**: com e-mail inexistente, compara a senha com um hash fixo, para a resposta não revelar pelo tempo se a conta existe.
- **`next` seguro**: só é aceito se começar com `/` e não com `//` ou `/\`; senão, vale o destino padrão.
- Dependências novas: `@fastify/cookie` 11.1.6 e `@fastify/formbody` 9.0.2.

## Interpretações do brief

- **Interpretação:** "sai" significa encerrar a sessão no servidor, não só apagar o cookie.
- **Interpretação:** o brief não limita nome e senha. Nome tem de 1 a 100 caracteres, sem contar espaços nas pontas; senha, de 8 caracteres a 72 bytes (D05). Nome acima do limite: 422, com `O nome é longo demais`.
