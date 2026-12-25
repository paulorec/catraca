# F04: API de parceiros · Contrato de avaliação

Executado por um avaliador independente, sem ler o código. Cada item recebe **aprovado** ou **reprovado**, com evidência, em um relatório novo em [relatorios/](relatorios/). A feature só é aprovada se todos os itens forem aprovados.

**Avaliar em:** branch de F04, antes do PR ser integrado. Todos os critérios de F04 se provam na branch, então ela pode ser concluída com essa avaliação.

## Pré-requisitos de ambiente

- Docker, Git e Node.js no host, sem `npm install`. Comandos em bash ou zsh, a partir da raiz do repositório.
- O produto roda no modo padrão, com os **tempos reais** do gateway. Não altere nenhuma variável do gateway.
- Avalie na branch ou worktree de F04. O bloco abaixo já usa projeto compose e porta próprios (`catraca-f04`, 3104), para rodar ao lado das outras worktrees da W4.
- Este contrato não depende de F05 nem de F06: tudo se verifica com F01 a F03 e F04.

**1. Prepare o ambiente.** Salve o bloco em `/tmp/catraca-f04.sh` e, em todo terminal ou comando novo, carregue-o antes: `. /tmp/catraca-f04.sh`

```sh
cd "$(git rev-parse --show-toplevel)"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-catraca-f04}" APP_PORT="${APP_PORT:-3104}"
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
# comprar SESSAO EVENTO CARTAO: compra na vitrine; imprime o id do ingresso ou, na falha, o status HTTP
comprar() { enviar "$1" "/eventos/$2" -d "cardNumber=$3" | sed 's/.*#//'; }
# ingressos SESSAO: uma linha por ingresso de "Meus ingressos": ID EVENTO DATA CODIGO STATUS
ingressos() { curl -s -b "$J/$1" "$WEB/meus-ingressos" | node -e 'for(const r of require("fs").readFileSync(0,"utf8").split("<tr").slice(1)){const id=/^[^>]*id="([^"]+)"/.exec(r);if(id)console.log(id[1]+" "+r.split("</tr>")[0].replace(/^[^>]*>/,"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim())}'; }
situacao() { ingressos "$1" | grep "^$2 " | awk '{print $NF}'; }      # situacao SESSAO INGRESSO
codigo() { ingressos "$1" | grep "^$2 " | awk '{print $(NF-1)}'; }     # codigo SESSAO INGRESSO
# vagas EVENTO: o que a página pública mostra
vagas() { curl -s "$WEB/eventos/$1" | texto | grep -oE 'Vagas disponíveis: [0-9]+|Ingressos esgotados' | head -1; }
# contador EVENTO: lotação | vagas ocupadas | ingressos pendentes + confirmados
contador() { sql "SELECT e.capacity, e.occupied_seats, count(t.id) FILTER (WHERE t.status IN ('pending','confirmed')) FROM events e LEFT JOIN tickets t ON t.event_id = e.id WHERE e.id = '$1' GROUP BY e.id"; }
# api CAMINHO: GET na API de parceiros; imprime corpo e status
api() { curl -s -w ' %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner$1"; }
# postar_api EVENTO CORPO / comprar_api EVENTO CARTAO [EMAIL]
postar_api() { curl -s -w ' %{http_code}\n' -X POST -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "$2" "$API/api/partner/events/$1/purchases"; }
comprar_api() { postar_api "$1" "{\"buyerEmail\":\"${3:-t@example.com}\",\"cardNumber\":\"$2\"}"; }
# campo NOME: lê um campo do JSON impresso por api ou comprar_api
campo() { node -e 'const s=require("fs").readFileSync(0,"utf8").replace(/ \d{3}\s*$/,"");console.log(JSON.parse(s)[process.argv[1]])' "$1"; }
# na_api EVENTO: o evento como aparece na listagem, ou "ausente"
na_api() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events" | node -e 'const e=JSON.parse(require("fs").readFileSync(0,"utf8")).find(x=>x.id===process.argv[1]);console.log(e?JSON.stringify(e):"ausente")' "$1"; }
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
cadastrar Q "Participante Dois" "dois-$(date +%s)@example.com"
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

### F04-K01: Listagem: campos e tipos

**Cobre:** F04-CA01

**Passos:**

```sh
E=$(novo A "Jazz no Porão" 2 100,00)
api /events | tail -c 4; na_api "$E"
comprar_api "$E" 4000000000000003; na_api "$E"
```

**Esperado:** `200`. O evento tem exatamente `id`, `name`, `startsAt`, `priceCents` e `availableSeats`: `startsAt` em ISO 8601 com `-03:00`, `priceCents` igual a `10000` e `availableSeats` igual a `2`, números sem aspas. Depois da compra pendente, `availableSeats` é `1`.

**Evidência:** saída completa dos comandos

### F04-K02: Rascunho e cancelado fora da listagem

**Cobre:** F04-CA02

**Passos:**

```sh
R=$(criar A "Rascunho" 2 100); C=$(novo A "Cancelado" 2 100); na_api "$C"
sql "UPDATE events SET status = 'cancelled' WHERE id = '$C'"      # o cancelamento só existe a partir de F07
na_api "$R"; na_api "$C"
```

**Esperado:** o evento publicado aparece; depois, `ausente` para os dois.

**Evidência:** saída completa dos comandos

### F04-K03: Compra responde 202, pendente, sem esperar o gateway

**Cobre:** F04-CA03

**Passos:**

```sh
E=$(novo A "API" 5 100)
curl -s -w '\n%{http_code} %{time_total}s\n' -X POST "$API/api/partner/events/$E/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'
```

**Esperado:** `202` em menos de 1 s, com exatamente `ticketId`, `code` (8 caracteres) e `status` igual a `"pending"`.

**Evidência:** saída completa dos comandos

### F04-K04: Chave ausente ou errada: 401 antes de tudo

**Cobre:** F04-CA04

**Passos:**

```sh
E=$(novo A "Chave" 5 100)
for CAB in "X-Nada: 1" "X-Api-Key: errada" "X-Api-Key;"; do
  curl -s -w ' %{http_code}\n' -H "$CAB" "$API/api/partner/events"
  curl -s -w ' %{http_code}\n' -H "$CAB" -H "Content-Type: application/json" -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}' "$API/api/partner/events/$E/purchases"
  curl -s -w ' %{http_code}\n' -H "$CAB" -H "Content-Type: application/json" -d '{quebrado' "$API/api/partner/events/evt_naoexiste00000000/purchases"
  curl -s -w ' %{http_code}\n' -H "$CAB" "$API/api/partner/tickets/tkt_naoexiste"
done
contador "$E"
```

**Esperado:** 12 respostas `{"error":"unauthorized"} 401`; contador `5|0|0`.

**Evidência:** saída completa dos comandos

### F04-K05: Corpo inválido: 422

**Cobre:** F04-CA05

**Passos:**

```sh
E=$(novo A "Corpo" 5 100)
for CORPO in '{}' '{"buyerEmail":"a@example.com"}' '{"cardNumber":"4000000000000001"}' '{"buyerEmail":"sem-arroba","cardNumber":"4000000000000001"}' \
  '{"buyerEmail":"a@example.com","cardNumber":"123"}' '{"buyerEmail":"a@example.com","cardNumber":4000000000000001}' 'null' '[]' '{quebrado' ''; do postar_api "$E" "$CORPO"; done
curl -s -w ' %{http_code}\n' -X POST -H "X-Api-Key: $KEY" "$API/api/partner/events/$E/purchases"
curl -s -w ' %{http_code}\n' -H "X-Api-Key: $KEY" -d "buyerEmail=a@example.com&cardNumber=4000000000000001" "$API/api/partner/events/$E/purchases"
contador "$E"
```

**Esperado:** 12 respostas `{"error":"invalid_request"} 422`; contador `5|0|0`.

**Evidência:** saída completa dos comandos

### F04-K06: Evento fora de venda: 404

**Cobre:** F04-CA06

**Passos:**

```sh
R=$(criar A "Rascunho" 5 100); C=$(novo A "Cancelado" 5 100)
sql "UPDATE events SET status = 'cancelled' WHERE id = '$C'"
for E in evt_naoexiste00000000 "$R" "$C"; do comprar_api "$E" 4000000000000001; done
```

**Esperado:** três respostas `{"error":"event_not_available"} 404`.

**Evidência:** saída completa dos comandos

### F04-K07: Sem vaga: 409

**Cobre:** F04-CA07

**Passos:**

```sh
E=$(novo A "Lotado" 1 100); comprar_api "$E" 4000000000000003; comprar_api "$E" 4000000000000001; na_api "$E"
```

**Esperado:** `202`; depois, `{"error":"sold_out"} 409`; na listagem, `availableSeats` é `0`.

**Evidência:** saída completa dos comandos

### F04-K08: Ordem dos erros

**Cobre:** F04-CA08

**Passos:**

```sh
comprar_api evt_naoexiste00000000 123
E=$(novo A "Ordem" 1 100); comprar_api "$E" 4000000000000003; comprar_api "$E" 123
sql "UPDATE events SET status = 'cancelled' WHERE id = '$E'"; comprar_api "$E" 4000000000000001
```

**Esperado:** `422` em evento inexistente; `202`; `422` em evento lotado; `404` com `event_not_available` em evento lotado e cancelado. A precedência do 401 está em F04-K04.

**Evidência:** saída completa dos comandos

### F04-K09: Consulta de ingresso

**Cobre:** F04-CA09

**Passos:**

```sh
E=$(novo A "Consulta" 5 100)
R1=$(comprar_api "$E" 4000000000000001); R2=$(comprar_api "$E" 4000000000000002); echo "$R1"
T1=$(echo "$R1" | campo ticketId); T2=$(echo "$R2" | campo ticketId)
api "/tickets/$T1"; sleep 6; api "/tickets/$T1"; api "/tickets/$T2"
sql "UPDATE tickets SET checked_in_at = now() WHERE id = '$T1'"      # prepara um ingresso já utilizado
api "/tickets/$T1"
```

**Esperado:** respostas `200` com exatamente `ticketId`, `code`, `eventId`, `status` e `checkedIn`; `code` igual ao da compra e `eventId` igual a `$E`. T1 vai de `pending` a `confirmed`, com `checkedIn` `false`; T2 fica `declined`. Com o ingresso marcado como utilizado, `checkedIn` é `true` e o status continua `confirmed`.

**Evidência:** saída completa dos comandos

### F04-K10: Ingresso inexistente: 404

**Cobre:** F04-CA10

**Passos:**

```sh
api /tickets/tkt_naoexiste
```

**Esperado:** `{"error":"ticket_not_found"} 404`.

**Evidência:** saída completa dos comandos

### F04-K11: Rajada concorrente pela API

**Cobre:** F04-CA11

**Passos:**

```sh
for RODADA in 1 2 3; do
  E4=$(novo A "E4 rodada $RODADA" 5 10,00); echo "rodada $RODADA $E4"
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$E4/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
  contador "$E4"
done
```

**Esperado:** em **cada uma** das 3 rodadas, cada uma em um evento novo: exatamente 5 respostas `202` e 25 `409`, e contador `5|5|5`.

**Evidência:** a saída das 3 rodadas

### F04-K12: Compra pela API não se vincula a conta

**Cobre:** F04-CA12

**Passos:**

```sh
E=$(novo A "Sem vínculo" 5 100)
T=$(comprar_api "$E" 4000000000000001 participante@catraca.local | campo ticketId); echo "$T"
ingressos P | grep -c "$T"; sql "SELECT participant_id IS NULL FROM tickets WHERE id = '$T'"
```

**Esperado:** um id `tkt_…`, depois `0` e `t`.

**Evidência:** saída completa dos comandos

### F04-K13: Cross: vitrine e API vendem as mesmas vagas

**Cobre:** X-F03-F04-01

**Na interface:** `/eventos/{id}` como participante, depois da compra pela API.

**Passos:**

```sh
E=$(novo A "Dois canais" 2 100)
comprar P "$E" 4000000000000003; vagas "$E"; na_api "$E"
comprar_api "$E" 4000000000000003; vagas "$E"; na_api "$E"
abrir P "/eventos/$E" | grep -o 'Ingressos esgotados'; comprar P "$E" 4000000000000001; comprar_api "$E" 4000000000000001
```

**Esperado:** após a compra na vitrine, `Vagas disponíveis: 1` e `availableSeats` `1`. Após a da API, `Ingressos esgotados` e `availableSeats` `0`. O participante vê `Ingressos esgotados`; a vitrine responde `409` e a API, `sold_out` com `409`.

**Evidência:** saída completa dos comandos

### F04-K14: Cross: ingresso da vitrine consultado pela API

**Cobre:** X-F03-F04-02

**Na interface:** código e status em `/meus-ingressos`.

**Passos:**

```sh
E=$(novo A "Da vitrine" 5 100); T=$(comprar P "$E" 4000000000000001)
ingressos P | grep "^$T "; api "/tickets/$T"; sleep 6
ingressos P | grep "^$T "; api "/tickets/$T"
```

**Esperado:** o mesmo código nos dois lugares; `pendente` com `pending` e, depois, `confirmado` com `confirmed`.

**Evidência:** saída completa dos comandos

### F04-K15: Cross: ciclo do gateway em compra pela API

**Cobre:** X-F03-F04-03

**Passos:**

```sh
E=$(novo A "Ciclo" 1 100)
T2=$(comprar_api "$E" 4000000000000004 | campo ticketId); na_api "$E"; api "/tickets/$T2"
sleep 25; api "/tickets/$T2"; comprar_api "$E" 4000000000000001
sleep 20; api "/tickets/$T2"; na_api "$E"
T3=$(comprar_api "$E" 4000000000000001 | campo ticketId); sleep 5; api "/tickets/$T3"; na_api "$E"
```

**Esperado:** `availableSeats` `0` e `pending`; aos 25 s, ainda `pending`, e a nova compra dá `409`; aos 45 s, `declined` e `availableSeats` `1`; a compra seguinte fica `confirmed` em até 5 s e `availableSeats` volta a `0`.

**Evidência:** saída completa dos comandos

### F04-K16: Cross: publicação reflete na listagem da API

**Cobre:** X-F03-F04-04

**Na interface:** criar em `/organizador/eventos/novo` e usar `Publicar`; consultar a listagem antes e depois.

**Passos:**

```sh
E=$(criar A "Publicação" 2 100,00); na_api "$E"
publicar A "$E"; na_api "$E"
```

**Esperado:** `ausente`; depois de publicado, `availableSeats` `2` e `priceCents` `10000`.

**Evidência:** saída completa dos comandos

### F04-K17: Cross: rajada dividida entre vitrine e API

**Cobre:** X-F03-F04-05

**Passos:**

```sh
for RODADA in 1 2 3; do
  export EV=$(novo A "Mista $RODADA" 5 10)
  seq 30 | xargs -P 30 -I{} sh -c 'if [ $(( $1 % 2 )) -eq 0 ]; then
    curl -s -o /dev/null -w "vitrine %{http_code}\n" -b "$J/P" -d cardNumber=4000000000000001 "$WEB/eventos/$EV"
  else
    curl -s -o /dev/null -w "api %{http_code}\n" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"c@example.com\",\"cardNumber\":\"4000000000000001\"}" "$API/api/partner/events/$EV/purchases"
  fi' _ {} | sort | uniq -c
  contador "$EV"
done
```

**Esperado:** em cada rodada, `vitrine 303` e `api 202` somam exatamente 5, `vitrine 409` e `api 409` somam 25, e o contador é `5|5|5`.

**Evidência:** a saída das 3 rodadas

### F04-K18: Gates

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
| F04-CA01 | F04-K01 |
| F04-CA02 | F04-K02 |
| F04-CA03 | F04-K03 |
| F04-CA04 | F04-K04 |
| F04-CA05 | F04-K05 |
| F04-CA06 | F04-K06 |
| F04-CA07 | F04-K07 |
| F04-CA08 | F04-K08 |
| F04-CA09 | F04-K09 |
| F04-CA10 | F04-K10 |
| F04-CA11 | F04-K11 |
| F04-CA12 | F04-K12 |

### Critérios cross-feature

| Critério do PRD | Itens |
|---|---|
| X-F03-F04-01 | F04-K13 |
| X-F03-F04-02 | F04-K14 |
| X-F03-F04-03 | F04-K15 |
| X-F03-F04-04 | F04-K16 |
| X-F03-F04-05 | F04-K17 |
