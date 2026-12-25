# F01: Contas e acesso · Contrato de avaliação

Executado por um avaliador independente, sem ler o código. Cada item recebe **aprovado** ou **reprovado**, com evidência, em um relatório novo em [relatorios/](relatorios/). A feature só é aprovada se todos os itens forem aprovados.

**Avaliar em:** main, depois da integração de F01.

## Pré-requisitos de ambiente

- Docker, Git e Node.js no host, sem `npm install`. Comandos em bash ou zsh, a partir da raiz do repositório.
- O produto roda no modo padrão, com os **tempos reais** do gateway. Não altere nenhuma variável do gateway.

**1. Prepare o ambiente.** Salve o bloco em `/tmp/catraca.sh` e, em todo terminal ou comando novo, carregue-o antes: `. /tmp/catraca.sh`

```sh
cd "$(git rev-parse --show-toplevel)"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-catraca}" APP_PORT="${APP_PORT:-3000}"
export WEB="http://localhost:$APP_PORT" API="http://localhost:$APP_PORT" KEY=dev-partner-key
export J="/tmp/$COMPOSE_PROJECT_NAME-contrato"; mkdir -p "$J"; touch "$J/V"
if [ -n "$ZSH_VERSION" ]; then setopt interactivecomments; fi

# Texto da página, sem tags
texto() { node -e 'const s=require("fs").readFileSync(0,"utf8");console.log(s.replace(/<head[\s\S]*?<\/head>/i,"").replace(/<[^>]*>/g," ").replace(/&#39;/g,"\x27").replace(/&quot;/g,"\x22").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&").replace(/\s+/g," ").trim())'; }
# abrir SESSAO CAMINHO: GET; imprime o status, o redirecionamento e o texto da página
abrir() { curl -s -o "$J/$1.html" -w '%{http_code} %{redirect_url}\n' -b "$J/$1" "$WEB$2"; texto < "$J/$1.html"; }
# enviar SESSAO CAMINHO [dados]: POST; imprime o status e o redirecionamento; a página fica em $J/SESSAO.html
enviar() { quem=$1; onde=$2; shift 2; curl -s -o "$J/$quem.html" -w '%{http_code} %{redirect_url}\n' -b "$J/$quem" -X POST "$@" "$WEB$onde"; }
# resposta SESSAO: texto da última página recebida
resposta() { texto < "$J/$1.html"; }
# entrar SESSAO EMAIL SENHA / cadastrar SESSAO NOME EMAIL (senha: senha-teste-123)
entrar() { rm -f "$J/$1"; curl -s -o "$J/$1.html" -w '%{http_code} %{redirect_url}\n' -c "$J/$1" --data-urlencode "email=$2" --data-urlencode "password=$3" "$WEB/entrar"; }
cadastrar() { rm -f "$J/$1"; curl -s -o "$J/$1.html" -w '%{http_code} %{redirect_url}\n' -c "$J/$1" --data-urlencode "name=$2" --data-urlencode "email=$3" -d password=senha-teste-123 "$WEB/cadastro"; }
# sql CONSULTA: roda no banco do produto
sql() { docker compose exec -T db psql -U catraca -d catraca -Atc "$1" </dev/null; }
```

**2. Suba o produto** (a seed roda sozinha; `npm run seed` a repete sem erro):

```sh
npm run up
curl -s "$WEB/health"     # {"status":"ok"}
```

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.local` | `organizador-a-123` |
| Organizador B | `organizador.b@catraca.local` | `organizador-b-123` |
| Participante | `participante@catraca.local` | `participante-123` |

Chave de parceiro: `dev-partner-key`

## Como executar os itens

- Rode cada bloco inteiro em um só shell: as variáveis valem dentro do item. Cada item cria os próprios dados e pode ser repetido.
- Os comandos reproduzem o que os formulários enviam. Quando houver **Na interface**, o mesmo pode ser feito no navegador, com os campos indicados.
- `sql` só aparece para preparar uma situação que ainda não tem interface nesta feature ou para conferir um dado que a interface não mostra.
- `4000000000000001` aprova e `…0002` recusa, em 2 a 5 s; `…0003` aprova e `…0004` recusa, em 30 a 40 s.

## Itens

### F01-K01: Cadastro cria participante, já logado

**Cobre:** F01-CA01

**Na interface:** `/cadastro`, campos nome, e-mail e senha.

**Passos:**

```sh
abrir V /cadastro
EMAIL="Nova-$(date +%s)@Example.com"
cadastrar N "Nova Pessoa" "$EMAIL"
abrir N /
sql "SELECT role, left(password_hash, 4), password_hash LIKE '%senha-teste-123%' FROM users WHERE email = lower('$EMAIL')"
```

**Esperado:** a página de cadastro responde `200` com os campos de nome, e-mail e senha. O envio dá `303` para `$WEB/`. A página seguinte mostra `Nova Pessoa` e `Sair` na navegação. O banco mostra `participant|$2b$|f`.

**Evidência:** saída completa dos comandos

### F01-K02: Cadastro inválido é rejeitado

**Cobre:** F01-CA02

**Passos:**

```sh
ANTES=$(sql "SELECT count(*) FROM users")
enviar V /cadastro -d name= -d email=x1@example.com -d password=senha-teste-123; resposta V
enviar V /cadastro -d name=Ana -d email=sem-arroba -d password=senha-teste-123; resposta V
enviar V /cadastro -d name=Ana -d email=x2@example.com -d password=1234567; resposta V
enviar V /cadastro -d name=Ana -d email=x3@example.com -d "password=$(printf 'a%.0s' $(seq 73))"; resposta V
echo "antes=$ANTES depois=$(sql "SELECT count(*) FROM users")"
```

**Esperado:** quatro respostas `422`, com, nesta ordem: `Informe o nome`, `E-mail inválido`, `A senha precisa ter pelo menos 8 caracteres` e `A senha é longa demais`. A contagem de usuários não muda.

**Evidência:** saída completa dos comandos

### F01-K03: E-mail já cadastrado

**Cobre:** F01-CA03

**Passos:**

```sh
cadastrar N "Outra Pessoa" "PARTICIPANTE@catraca.local"; resposta N
sql "SELECT count(*) FROM users WHERE email = 'participante@catraca.local'"
```

**Esperado:** `409`, com a mensagem `E-mail já cadastrado`. O banco mostra `1`.

**Evidência:** saída completa dos comandos

### F01-K04: Contas da seed entram, inclusive depois de derrubar e subir

**Cobre:** F01-CA04

**Na interface:** `/entrar`, campos e-mail e senha.

**Passos:**

```sh
entrar A organizador.a@catraca.local organizador-a-123
entrar B organizador.b@catraca.local organizador-b-123
entrar P participante@catraca.local participante-123
npm run down && npm run up
entrar A organizador.a@catraca.local organizador-a-123
entrar B organizador.b@catraca.local organizador-b-123
entrar P participante@catraca.local participante-123
```

**Esperado:** nas duas vezes, `303` para `$WEB/organizador` (A e B) e para `$WEB/` (P).

**Evidência:** saída completa dos comandos

### F01-K05: Login inválido não revela se a conta existe

**Cobre:** F01-CA05

**Passos:**

```sh
entrar N naoexiste@example.com senha-teste-123; resposta N | grep -o 'E-mail ou senha inválidos'
entrar N participante@catraca.local senha-errada; resposta N | grep -o 'E-mail ou senha inválidos'
abrir N /
```

**Esperado:** duas respostas `401` com a mensagem `E-mail ou senha inválidos`. A última página mostra `Entrar`, e não `Sair`.

**Evidência:** saída completa dos comandos

### F01-K06: Sair encerra a sessão no servidor

**Cobre:** F01-CA06

**Passos:**

```sh
entrar A organizador.a@catraca.local organizador-a-123
abrir A /organizador
enviar A /sair
abrir A /organizador
```

**Esperado:** antes, `200` com `Área do organizador`. Sair dá `303` para `$WEB/`. Depois, com o **mesmo cookie antigo** (o arquivo não foi alterado), `303` para `/entrar`.

**Evidência:** saída completa dos comandos

### F01-K07: Visitante não acessa a área de organizador

**Cobre:** F01-CA07

**Passos:**

```sh
abrir V /organizador
abrir V /organizador/eventos/novo
abrir V /organizador/qualquer/coisa
abrir V /%6Frganizador
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -d email=organizador.a@catraca.local -d password=organizador-a-123 --data-urlencode 'next=/organizador?x=1' "$WEB/entrar"
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -d email=organizador.a@catraca.local -d password=organizador-a-123 --data-urlencode 'next=//example.com' "$WEB/entrar"
```

**Esperado:** os quatro acessos dão `303` para `$WEB/entrar?next=…`, sem `Área do organizador` no corpo. O login com `next` interno volta para `$WEB/organizador?x=1`; com `next` externo, vai para `$WEB/organizador`.

**Evidência:** saída completa dos comandos

### F01-K08: Participante não acessa a área de organizador

**Cobre:** F01-CA08

**Passos:**

```sh
entrar P participante@catraca.local participante-123
abrir P /organizador
abrir P /organizador/eventos/novo
abrir P /organizador/qualquer/coisa
```

**Esperado:** três respostas `403` com `Acesso restrito a organizadores`, sem conteúdo da área.

**Evidência:** saída completa dos comandos

### F01-K09: Cadastro não cria organizador

**Cobre:** F01-CA09

**Passos:**

```sh
EMAIL="esperto-$(date +%s)@example.com"
curl -s -o /dev/null -w '%{http_code}\n' -c "$J/E" -d name=Esperto -d "email=$EMAIL" -d password=senha-teste-123 -d role=organizer "$WEB/cadastro"
sql "SELECT role FROM users WHERE email = '$EMAIL'"
abrir E /organizador
```

**Esperado:** cadastro `303`; o banco mostra `participant`; a área responde `403`.

**Evidência:** saída completa dos comandos

### F01-K10: Organizador acessa a área

**Cobre:** F01-CA10

**Passos:**

```sh
entrar A organizador.a@catraca.local organizador-a-123
abrir A /organizador
entrar B organizador.b@catraca.local organizador-b-123
abrir B /organizador
```

**Esperado:** os dois recebem `200` com `Área do organizador`.

**Evidência:** saída completa dos comandos

### F01-K11: Gates

**Cobre:** gates (AGENTS.md)

**Passos:**

```sh
npm run gates; echo "exit=$?"
```

**Esperado:** typecheck sem erros, todos os testes passando e `exit=0`.

**Evidência:** resumo do Vitest (arquivos e testes) e o código de saída

## Mapeamento

### Critérios da feature

| Critério do PRD | Itens |
|---|---|
| F01-CA01 | F01-K01 |
| F01-CA02 | F01-K02 |
| F01-CA03 | F01-K03 |
| F01-CA04 | F01-K04 |
| F01-CA05 | F01-K05 |
| F01-CA06 | F01-K06 |
| F01-CA07 | F01-K07 |
| F01-CA08 | F01-K08 |
| F01-CA09 | F01-K09 |
| F01-CA10 | F01-K10 |

### Critérios cross-feature

| Critério do PRD | Itens |
|---|---|
| nenhum: F01 não consome outra feature | — |
