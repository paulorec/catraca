# F02: Eventos do organizador · Contrato de avaliação

Executado por um avaliador independente, sem ler o código. Cada item recebe **aprovado** ou **reprovado**, com evidência, em um relatório novo em [relatorios/](relatorios/). A feature só é aprovada se todos os itens forem aprovados.

**Avaliar em:** main, depois da integração de F02.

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
INICIO=$(node -p 'new Date(Date.now()+30*864e5).toISOString().slice(0,16)')   # daqui a 30 dias
ONTEM=$(node -p 'new Date(Date.now()-864e5).toISOString().slice(0,16)')
# formulario SESSAO CAMINHO NOME INICIO LOCAL LOTACAO PRECO
formulario() { enviar "$1" "$2" --data-urlencode "name=$3" --data-urlencode "startsAt=$4" --data-urlencode "venue=$5" --data-urlencode "capacity=$6" --data-urlencode "price=$7"; }
# criar SESSAO NOME LOTACAO PRECO: cria rascunho e imprime o id
criar() { formulario "$1" /organizador/eventos "$2" "$INICIO" "Bar do Teste" "$3" "$4" | sed 's#.*/##'; }
# editar SESSAO ID NOME LOTACAO PRECO
editar() { formulario "$1" "/organizador/eventos/$2" "$3" "$INICIO" "Bar do Teste" "$4" "$5"; }
publicar() { enviar "$1" "/organizador/eventos/$2/publicar"; }
# novo SESSAO NOME LOTACAO PRECO: cria, publica e imprime o id
novo() { novo_id=$(criar "$1" "$2" "$3" "$4"); publicar "$1" "$novo_id" >/dev/null; echo "$novo_id"; }
```

**2. Suba o produto** (a seed roda sozinha; `npm run seed` a repete sem erro):

```sh
npm run up
curl -s "$WEB/health"     # {"status":"ok"}
```

**3. Abra as sessões.** Ficam salvas em arquivos; `A`, `B` e `P` são os nomes usados nos itens, e `V` é o visitante, sem sessão.

```sh
entrar A organizador.a@catraca.local organizador-a-123
entrar B organizador.b@catraca.local organizador-b-123
entrar P participante@catraca.local participante-123
```

Todas respondem `303`.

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

### F02-K01: Criar evento gera rascunho

**Cobre:** F02-CA01

**Na interface:** `/organizador/eventos/novo`, com nome, início no mês seguinte, local, lotação 2 e preço 100,00.

**Passos:**

```sh
N="Jazz $(date +%s)"
abrir A /organizador/eventos/novo
E=$(criar A "$N" 2 100,00); echo "$E"
abrir A "/organizador/eventos/$E"
abrir A /organizador | grep -o "$N"
```

**Esperado:** o formulário tem os campos nome, início, local, lotação e preço. O id começa com `evt_`. A gestão responde `200` com o nome, `Status: rascunho`, `Preço: R$ 100,00` e `Lotação: 2`. O nome aparece na lista de A.

**Evidência:** saída completa dos comandos

### F02-K02: Campos inválidos são rejeitados ao criar e ao editar

**Cobre:** F02-CA02

**Passos:**

```sh
N="Inválidos $(date +%s)"; E=$(criar A "$N" 5 50,00)
TOTAL=$(sql "SELECT count(*) FROM events")
for ALVO in /organizador/eventos "/organizador/eventos/$E"; do
  formulario A "$ALVO" "" "$INICIO" Bar 5 50; resposta A | grep -o 'Informe o nome'
  formulario A "$ALVO" X "$INICIO" "" 5 50; resposta A | grep -o 'Informe o local'
  for LOT in 0 -1 2.5 abc; do formulario A "$ALVO" X "$INICIO" Bar "$LOT" 50; resposta A | grep -o 'A lotação precisa ser um número inteiro de 1 a 1.000.000'; done
  for PRECO in 0 -10 10,555 abc; do formulario A "$ALVO" X "$INICIO" Bar 5 "$PRECO"; resposta A | grep -o 'O preço precisa ser maior que zero e ter até 2 casas decimais'; done
done
echo "antes=$TOTAL depois=$(sql "SELECT count(*) FROM events")"
abrir A "/organizador/eventos/$E"
```

**Esperado:** 20 respostas `422` (10 na criação e 10 na edição), cada uma seguida da sua mensagem. O total de eventos não muda, e o evento continua com o nome original, `Preço: R$ 50,00` e `Lotação: 5`.

**Evidência:** saída completa dos comandos

### F02-K03: Data de ontem é rejeitada ao criar

**Cobre:** F02-CA03

**Na interface:** `/organizador/eventos/novo`, com início ontem.

**Passos:**

```sh
N="Passado $(date +%s)"
formulario A /organizador/eventos "$N" "$ONTEM" Bar 5 50; resposta A | grep -o 'A data de início precisa estar no futuro'
abrir A /organizador | grep -c "$N"
```

**Esperado:** `422` com `A data de início precisa estar no futuro`. A contagem final é `0`.

**Evidência:** saída completa dos comandos

### F02-K04: Data passada é rejeitada ao editar

**Cobre:** F02-CA04

**Passos:**

```sh
N="Futuro $(date +%s)"; E=$(criar A "$N" 5 50)
sql "SELECT starts_at, name FROM events WHERE id = '$E'"
formulario A "/organizador/eventos/$E" "Outro nome" "$ONTEM" Bar 9 60; resposta A | grep -o 'A data de início precisa estar no futuro'
sql "SELECT starts_at, name, capacity, price_cents FROM events WHERE id = '$E'"
```

**Esperado:** `422` com a mensagem. Data e nome iguais nas duas consultas, com lotação `5` e preço `5000`.

**Evidência:** saída completa dos comandos

### F02-K05: Publicar é definitivo

**Cobre:** F02-CA05

**Na interface:** botão `Publicar` na página de gestão.

**Passos:**

```sh
E=$(criar A "Publicável $(date +%s)" 5 50)
publicar A "$E"; abrir A "/organizador/eventos/$E" | grep -o 'Status: [a-z]*'
publicar A "$E"; resposta A | grep -o 'Só rascunho pode ser publicado'
abrir A "/organizador/eventos/$E"
```

**Esperado:** a primeira publicação dá `303` e `Status: publicado`. A segunda dá `409` com a mensagem. A página continua `Status: publicado`, sem o botão `Publicar` e sem ação de voltar a rascunho.

**Evidência:** saída completa dos comandos

### F02-K06: Cada evento tem a própria página de gestão

**Cobre:** F02-CA06

**Passos:**

```sh
E=$(criar A "Um $(date +%s)" 5 50); F=$(criar A "Dois $(date +%s)" 6 60)
echo "$WEB/organizador/eventos/$E"; echo "$WEB/organizador/eventos/$F"
abrir A "/organizador/eventos/$E"; editar A "$E" "Um editado" 7 70,50; abrir A "/organizador/eventos/$E"
abrir A "/organizador/eventos/$F"
```

**Esperado:** URLs diferentes, cada uma com os dados do seu evento, o formulário de edição e o botão `Publicar`. A edição dá `303` para a mesma URL, que passa a mostrar `Um editado`, `Lotação: 7` e `Preço: R$ 70,50`. O outro evento não muda.

**Evidência:** saída completa dos comandos

### F02-K07: Lotação não fica abaixo das vagas ocupadas

**Cobre:** F02-CA07

**Passos:**

```sh
E=$(novo A "Ocupado" 5 50)
sql "UPDATE events SET occupied_seats = 3 WHERE id = '$E'"      # a venda só existe a partir de F03
editar A "$E" "Nome novo" 2 99; resposta A | grep -o 'A lotação não pode ser menor que as vagas ocupadas'
sql "SELECT name, capacity, price_cents FROM events WHERE id = '$E'"
editar A "$E" "Ocupado" 3 50; editar A "$E" "Ocupado" 8 50
sql "SELECT name, capacity, price_cents FROM events WHERE id = '$E'"
sql "UPDATE events SET occupied_seats = 0 WHERE id = '$E'"
```

**Esperado:** `409` com a mensagem, e o banco ainda mostra `Ocupado|5|5000`. As duas edições seguintes dão `303`, e o banco mostra `Ocupado|8|5000`.

**Evidência:** saída completa dos comandos

### F02-K08: Preço de evento publicado pode mudar

**Cobre:** F02-CA08

**Passos:**

```sh
E=$(novo A "Preço" 5 100,00)
editar A "$E" "Preço" 5 150,00
abrir A "/organizador/eventos/$E" | grep -oE 'Status: [a-z]+|Preço: R\$ [0-9.,]+'
```

**Esperado:** `303`; depois, `Status: publicado` e `Preço: R$ 150,00`.

**Evidência:** saída completa dos comandos

### F02-K09: A lista mostra só os próprios eventos

**Cobre:** F02-CA09

**Passos:**

```sh
NA="Só de A $(date +%s)"; NB="Só de B $(date +%s)"
criar A "$NA" 5 50; criar B "$NB" 5 50
abrir A /organizador > "$J/lista-a"; abrir B /organizador > "$J/lista-b"
grep -c "$NA" "$J/lista-a"; grep -c "$NB" "$J/lista-a"; grep -c "$NA" "$J/lista-b"; grep -c "$NB" "$J/lista-b"
```

**Esperado:** os dois ids e, depois, `1`, `0`, `0`, `1`.

**Evidência:** saída completa dos comandos

### F02-K10: Gestão de evento alheio é igual à de inexistente

**Cobre:** F02-CA10

**Passos:**

```sh
N="Segredo $(date +%s)"; E=$(novo A "$N" 7 123,45)
abrir B "/organizador/eventos/$E"; cp "$J/B.html" "$J/alheio.html"
abrir B /organizador/eventos/evt_naoexiste00000000
diff "$J/alheio.html" "$J/B.html" && echo identicas
grep -cE "$N|123,45|Bar do Teste" "$J/alheio.html"
```

**Esperado:** duas respostas `404` com `Evento não encontrado`, depois `identicas` e `0`.

**Evidência:** saída completa dos comandos

### F02-K11: Ações em evento alheio são recusadas

**Cobre:** F02-CA11

**Passos:**

```sh
E=$(criar A "Intocado" 5 50)
editar B "$E" "Invadido" 9 1; publicar B "$E"
sql "SELECT name, capacity, price_cents, status FROM events WHERE id = '$E'"
```

**Esperado:** duas respostas `404`; o banco mostra `Intocado|5|5000|draft`.

**Evidência:** saída completa dos comandos

### F02-K12: Evento cancelado não é editado nem publicado

**Cobre:** F02-CA12

**Passos:**

```sh
E=$(novo A "Cancelado" 5 50)
sql "UPDATE events SET status = 'cancelled' WHERE id = '$E'"      # o cancelamento só existe a partir de F07
abrir A "/organizador/eventos/$E"; grep -c 'name="capacity"' "$J/A.html"
editar A "$E" "Ressuscitado" 9 1; resposta A | grep -o 'Evento cancelado não pode ser alterado'
publicar A "$E"
sql "SELECT name, capacity, price_cents, status FROM events WHERE id = '$E'"
```

**Esperado:** a página mostra `Status: cancelado` e nenhum formulário de edição (`0`). Edição e publicação dão `409`, a primeira com a mensagem. O banco mostra `Cancelado|5|5000|cancelled`.

**Evidência:** saída completa dos comandos

### F02-K13: Cross: o evento pertence a quem está logado

**Cobre:** X-F01-F02-01

**Na interface:** entrar como A e criar o evento; sair, entrar como B e abrir `/organizador`.

**Passos:**

```sh
N="Dono A $(date +%s)"
enviar A /sair; entrar A organizador.a@catraca.local organizador-a-123
E=$(criar A "$N" 2 100)
abrir A /organizador | grep -c "$N"
entrar B organizador.b@catraca.local organizador-b-123
abrir B /organizador | grep -c "$N"
abrir B "/organizador/eventos/$E"
```

**Esperado:** `1` na lista de A, `0` na de B, e B recebe `404` na URL de gestão.

**Evidência:** saída completa dos comandos

### F02-K14: Cross: participante e visitante não veem dados na URL de gestão

**Cobre:** X-F01-F02-02

**Na interface:** abrir a URL de gestão copiada de A como participante e, depois, deslogado.

**Passos:**

```sh
N="Reservado $(date +%s)"; E=$(novo A "$N" 7 123,45)
abrir P "/organizador/eventos/$E"; grep -cE "$N|123,45|Bar do Teste" "$J/P.html"
abrir V "/organizador/eventos/$E"; grep -cE "$N|123,45|Bar do Teste" "$J/V.html"
```

**Esperado:** participante: `403` e `0`. Visitante: `303` para `/entrar` e `0`.

**Evidência:** saída completa dos comandos

### F02-K15: Gates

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
| F02-CA01 | F02-K01 |
| F02-CA02 | F02-K02 |
| F02-CA03 | F02-K03 |
| F02-CA04 | F02-K04 |
| F02-CA05 | F02-K05 |
| F02-CA06 | F02-K06 |
| F02-CA07 | F02-K07 |
| F02-CA08 | F02-K08 |
| F02-CA09 | F02-K09 |
| F02-CA10 | F02-K10 |
| F02-CA11 | F02-K11 |
| F02-CA12 | F02-K12 |

### Critérios cross-feature

| Critério do PRD | Itens |
|---|---|
| X-F01-F02-01 | F02-K13 |
| X-F01-F02-02 | F02-K14 |
