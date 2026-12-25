# F03: Vitrine, compra e gateway · Contrato de avaliação

Executado por um avaliador independente, sem ler o código. Cada item recebe **aprovado** ou **reprovado**, com evidência, em um relatório novo em [relatorios/](relatorios/). A feature só é aprovada se todos os itens forem aprovados.

**Avaliar em:** main, depois da integração de F03.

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

### F03-K01: Vitrine sem login

**Cobre:** F03-CA01

**Na interface:** `/`, deslogado.

**Passos:**

```sh
N="Vitrine $(date +%s)"; E=$(novo A "$N" 2 100,00)
abrir V / | grep -oE "$N.{0,140}"; abrir V "/eventos/$E"
```

**Esperado:** a vitrine mostra o evento com data, `Bar do Teste`, `R$ 100,00` e `Vagas disponíveis: 2`. A página do evento responde `200` com os mesmos dados e o link `Entrar para comprar`.

**Evidência:** saída completa dos comandos

### F03-K02: Rascunho e cancelado ficam fora da vitrine

**Cobre:** F03-CA02

**Passos:**

```sh
T=$(date +%s); R=$(criar A "Rascunho $T" 2 100); C=$(novo A "Cancelado $T" 2 100)
sql "UPDATE events SET status = 'cancelled' WHERE id = '$C'"      # o cancelamento só existe a partir de F07
abrir V / | grep -cE "(Rascunho|Cancelado) $T"
abrir V "/eventos/$R"; abrir V "/eventos/$C"
```

**Esperado:** `0`; depois, duas respostas `404` com `Evento não disponível`.

**Evidência:** saída completa dos comandos

### F03-K03: A compra nasce pendente e não espera o gateway

**Cobre:** F03-CA03

**Passos:**

```sh
E=$(novo A "Rápido" 5 100)
curl -s -o /dev/null -w '%{http_code} %{time_total}s %{redirect_url}\n' -b "$J/P" -d cardNumber=4000000000000001 "$WEB/eventos/$E"
sql "SELECT count(*) FROM tickets WHERE event_id = '$E'"
ingressos P | head -1
```

**Esperado:** `303` em menos de 1 s, para `/meus-ingressos#tkt_…`. Existe `1` ingresso, com status `pendente`.

**Evidência:** saída completa dos comandos

### F03-K04: Cartão sem 16 dígitos é rejeitado

**Cobre:** F03-CA04

**Passos:**

```sh
E=$(novo A "Cartões" 5 100)
for CARTAO in 123 400000000000001 40000000000000001 400000000000000a "4000 0000 0000 0001" ""; do
  enviar P "/eventos/$E" --data-urlencode "cardNumber=$CARTAO"; resposta P | grep -o 'O cartão precisa ter 16 dígitos'
done
contador "$E"
```

**Esperado:** seis respostas `422`, cada uma com `O cartão precisa ter 16 dígitos`. O contador mostra `5|0|0`.

**Evidência:** saída completa dos comandos

### F03-K05: Tabela do gateway, com os tempos reais

**Cobre:** F03-CA05

**Passos:**

```sh
E=$(novo A "Gateway" 10 100)
medir() { T0=$(node -p 'Date.now()'); TK=$(comprar P "$E" "$1"); S=pendente; K=0
  while [ "$S" = pendente ] && [ $K -lt 300 ]; do sleep 0.2; S=$(situacao P "$TK"); K=$((K+1)); done
  echo "$1 $S $(( ($(node -p 'Date.now()') - T0) / 100 )) décimos de segundo"; }
for CARTAO in 4000000000000001 4000000000000002 4000000000000003 4000000000000004 4000000000009999; do medir "$CARTAO" & sleep 0.3; done; wait
```

**Esperado:** 0001 `confirmado` e 0002 `recusado`, entre 20 e 50 décimos; 0003 `confirmado` e 0004 `recusado`, entre 300 e 400 décimos; 9999 `recusado`, entre 20 e 50 décimos. Se uma medição rápida passar de 50 por lentidão da máquina, repita o item e registre as duas.

**Evidência:** as cinco linhas, com status e tempo

### F03-K06: Pendente ocupa, recusa libera, aprovação mantém

**Cobre:** F03-CA06

**Passos:**

```sh
E=$(novo A "Uma vaga" 1 100)
T=$(comprar P "$E" 4000000000000004); vagas "$E"
sleep 45; situacao P "$T"; vagas "$E"
T=$(comprar P "$E" 4000000000000001); vagas "$E"; sleep 6; situacao P "$T"; vagas "$E"; contador "$E"
```

**Esperado:** `Ingressos esgotados`; após 45 s, `recusado` e `Vagas disponíveis: 1`; na nova compra, `Ingressos esgotados`; após 6 s, `confirmado` e ainda `Ingressos esgotados`. Contador `1|1|1`.

**Evidência:** saída completa dos comandos

### F03-K07: Sem vaga: Ingressos esgotados

**Cobre:** F03-CA07

**Passos:**

```sh
E=$(novo A "Lotado" 1 100); comprar Q "$E" 4000000000000003
abrir P "/eventos/$E"; grep -c 'name="cardNumber"' "$J/P.html"
enviar P "/eventos/$E" -d cardNumber=4000000000000001; resposta P | grep -o 'Ingressos esgotados'
contador "$E"
```

**Esperado:** a página mostra `Ingressos esgotados` e nenhum campo de cartão (`0`). O envio direto dá `409` com `Ingressos esgotados`. Contador `1|1|1`.

**Evidência:** saída completa dos comandos

### F03-K08: Rajada concorrente: a lotação nunca é ultrapassada

**Cobre:** F03-CA08

**Passos:**

```sh
for RODADA in 1 2 3 4 5 6 7 8 9 10; do
  E=$(novo A "Rajada $RODADA" 5 10); echo "rodada $RODADA $E"
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -b "$J/P" -H "X-Compra: {}" -d cardNumber=4000000000000001 "$WEB/eventos/$E" | sort | uniq -c
  contador "$E"
done
```

**Esperado:** em **cada uma** das 10 rodadas, cada uma em um evento novo: exatamente 5 respostas `303` e 25 `409`, e contador `5|5|5`. Uma única rodada diferente reprova o item.

**Evidência:** a saída das 10 rodadas

### F03-K09: Contagem de vagas sob carga mista

**Cobre:** F03-CA09

**Passos:**

```sh
for RODADA in 1 2 3; do
  E=$(novo A "Mista $RODADA" 5 10)
  for ONDA in 1 2 3; do
    seq 30 | xargs -P 30 -I{} sh -c 'curl -s -o /dev/null -b "$J/P" -d "cardNumber=400000000000000$(( $2 % 2 + 1 ))" "$WEB/eventos/$1"' _ "$E" {}
    contador "$E"; sleep 3; contador "$E"
  done
  sleep 6; contador "$E"
done
```

**Esperado:** em toda linha, o segundo número (ocupadas) não passa de 5 e é igual ao terceiro (pendentes + confirmados).

**Evidência:** saída completa dos comandos

### F03-K10: Meus ingressos mostra evento, status e código, só do próprio

**Cobre:** F03-CA10

**Na interface:** `/meus-ingressos`.

**Passos:**

```sh
N="Rótulos $(date +%s)"; E=$(novo A "$N" 10 100)
T1=$(comprar P "$E" 4000000000000001); T2=$(comprar P "$E" 4000000000000002); T3=$(comprar P "$E" 4000000000000001); T4=$(comprar P "$E" 4000000000000001); sleep 6
T5=$(comprar P "$E" 4000000000000003)
sql "UPDATE tickets SET status = 'refunded' WHERE id = '$T3'"; sql "UPDATE tickets SET status = 'cancelled' WHERE id = '$T4'"      # só F07 produz estes dois
ingressos P | grep "$N"
ingressos Q | grep -c "$N"
```

**Esperado:** cinco linhas, da mais recente para a mais antiga, com nome do evento, data, código e status: `pendente`, `cancelado`, `estornado`, `recusado`, `confirmado`. Para Q, `0`.

**Evidência:** saída completa dos comandos

### F03-K11: Códigos únicos e no formato

**Cobre:** F03-CA11

**Passos:**

```sh
sql "SELECT count(*), count(DISTINCT code), count(*) FILTER (WHERE NOT code ~ '^[2-9A-HJKMNP-Y]{8}$') FROM tickets"
ingressos P | awk '{print $(NF-1)}' | head -5
```

**Esperado:** depois da rajada de F03-K08, os dois primeiros números são iguais (pelo menos 50) e o terceiro é `0`. Os códigos exibidos têm 8 caracteres.

**Evidência:** saída completa dos comandos

### F03-K12: O ingresso guarda o preço pago

**Cobre:** F03-CA12

**Passos:**

```sh
E=$(novo A "Preço pago" 5 80,00); T=$(comprar P "$E" 4000000000000001)
sql "SELECT price_cents FROM tickets WHERE id = '$T'"
editar A "$E" "Preço pago" 5 95,00; sleep 6
sql "SELECT status, price_cents FROM tickets WHERE id = '$T'"
```

**Esperado:** `8000`; a edição dá `303`; depois, `confirmed|8000`.

**Evidência:** saída completa dos comandos

### F03-K13: Só participante compra na vitrine

**Cobre:** F03-CA13

**Passos:**

```sh
E=$(novo A "Restrito" 5 100)
enviar V "/eventos/$E" -d cardNumber=4000000000000001
enviar A "/eventos/$E" -d cardNumber=4000000000000001; resposta A
abrir A "/eventos/$E" | grep -o 'Só participantes compram ingressos'
contador "$E"
```

**Esperado:** visitante: `303` para `/entrar?next=…`. Organizador: `403` e, na página do evento, `Só participantes compram ingressos`. Contador `5|0|0`.

**Evidência:** saída completa dos comandos

### F03-K14: Reiniciar o app não perde respostas do gateway

**Cobre:** F03-CA14

**Passos:**

```sh
E=$(novo A "Reinício" 5 100)
T1=$(comprar P "$E" 4000000000000001); T2=$(comprar P "$E" 4000000000000003)
docker compose stop app; sleep 10; docker compose start app
until curl -sf "$WEB/health" >/dev/null; do sleep 0.5; done
sleep 3; situacao P "$T1"; sleep 32; situacao P "$T2"
```

**Esperado:** `confirmado` nos dois.

**Evidência:** saída completa dos comandos

### F03-K15: Resposta tardia não muda nada

**Cobre:** F03-CA15

**Passos:**

```sh
E=$(novo A "Tardia" 5 100)
T1=$(comprar P "$E" 4000000000000003); T2=$(comprar P "$E" 4000000000000004); contador "$E"
# simula o cancelamento de F07 enquanto o gateway não respondeu
sql "UPDATE tickets SET status = 'cancelled' WHERE event_id = '$E'"; sql "UPDATE events SET occupied_seats = 0 WHERE id = '$E'"
sleep 45
situacao P "$T1"; situacao P "$T2"; contador "$E"
npm run test:one -- test/settle.test.ts; echo "exit=$?"
```

**Esperado:** contador inicial `5|2|2`. Após 45 s, `cancelado` nos dois e contador `5|0|0` (nunca negativo). O teste automatizado, que cobre a resposta repetida, termina com `exit=0`.

**Evidência:** saída completa dos comandos

### F03-K16: Compra em evento fora de venda

**Cobre:** F03-CA16

**Passos:**

```sh
R=$(criar A "Rascunho" 5 100); C=$(novo A "Cancelado" 5 100)
sql "UPDATE events SET status = 'cancelled' WHERE id = '$C'"
for E in evt_naoexiste00000000 "$R" "$C"; do enviar P "/eventos/$E" -d cardNumber=4000000000000001; resposta P | grep -o 'Evento não disponível'; done
contador "$R"; contador "$C"
```

**Esperado:** três respostas `404` com `Evento não disponível`; contadores `5|0|0`.

**Evidência:** saída completa dos comandos

### F03-K17: Cross: conta recém-criada compra e só ela vê o ingresso

**Cobre:** X-F01-F03-01

**Na interface:** `/cadastro`; depois `/`, abrir o evento, cartão e `Comprar`; por fim `/meus-ingressos`, recarregando.

**Passos:**

```sh
cadastrar R "Recém Chegada" "recem-$(date +%s)@example.com"
E=$(novo A "Primeira compra" 2 100); T=$(comprar R "$E" 4000000000000001)
ingressos R; sleep 5; ingressos R
ingressos P | grep -c "$T"
```

**Esperado:** `pendente` e, em até 5 s, `confirmado`, com o mesmo código. Para outro participante, `0`.

**Evidência:** saída completa dos comandos

### F03-K18: Cross: visitante entra e volta para comprar

**Cobre:** X-F01-F03-02

**Na interface:** deslogado, abrir o evento, `Entrar para comprar`, entrar e comprar.

**Passos:**

```sh
E=$(novo A "Volta" 2 100)
curl -s "$WEB/eventos/$E" | grep -oE '/entrar\?next=[^"]*'
curl -s "$WEB/entrar?next=%2Feventos%2F$E" | grep -oE '<input[^>]*name="next"[^>]*>'
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -c "$J/W" -d email=participante@catraca.local -d password=participante-123 --data-urlencode "next=/eventos/$E" "$WEB/entrar"
comprar W "$E" 4000000000000001
```

**Esperado:** o link leva a `/entrar?next=%2Feventos%2F{id}`; o formulário carrega esse destino; o login dá `303` de volta para a página do evento; a compra devolve um id `tkt_…`.

**Evidência:** saída completa dos comandos

### F03-K19: Cross: o evento aparece na vitrine só depois de publicado

**Cobre:** X-F02-F03-01

**Na interface:** criar em `/organizador/eventos/novo`; ver `/` deslogado; `Publicar`; ver `/` de novo.

**Passos:**

```sh
N="Estreia $(date +%s)"; E=$(criar A "$N" 2 100,00)
abrir V / | grep -c "$N"
publicar A "$E"
abrir V / | grep -oE "$N.{0,140}"; echo "início cadastrado: $INICIO"
```

**Esperado:** `0`; depois de publicado, o evento aparece com a data cadastrada, `Bar do Teste`, `R$ 100,00` e `Vagas disponíveis: 2`.

**Evidência:** saída completa dos comandos

### F03-K20: Cross: preço novo só nas compras seguintes

**Cobre:** X-F02-F03-02

**Na interface:** mudar o preço na página de gestão entre duas compras.

**Passos:**

```sh
E=$(novo A "Reajuste" 5 100,00); T1=$(comprar P "$E" 4000000000000001)
editar A "$E" "Reajuste" 5 150,00; abrir V "/eventos/$E" | grep -o 'R\$ [0-9,.]*'
T2=$(comprar P "$E" 4000000000000001)
sql "SELECT price_cents FROM tickets WHERE id = '$T1'"; sql "SELECT price_cents FROM tickets WHERE id = '$T2'"
```

**Esperado:** a página pública passa a `R$ 150,00`; os preços pagos são `10000` e `15000`.

**Evidência:** saída completa dos comandos

### F03-K21: Cross: lotação contra vendas reais

**Cobre:** X-F02-F03-03

**Na interface:** campo lotação, na página de gestão.

**Passos:**

```sh
E=$(novo A "Ajuste" 2 100)
comprar P "$E" 4000000000000003; comprar Q "$E" 4000000000000001; sleep 6
editar A "$E" "Ajuste" 1 100; resposta A | grep -o 'A lotação não pode ser menor que as vagas ocupadas'
vagas "$E"; editar A "$E" "Ajuste" 3 100; vagas "$E"
```

**Esperado:** com um pendente e um confirmado, reduzir para 1 dá `409` com a mensagem, e a página pública mostra `Ingressos esgotados`. Aumentar para 3 dá `303`, com `Vagas disponíveis: 1`.

**Evidência:** saída completa dos comandos

### F03-K22: Cross: reduzir a lotação durante uma rajada

**Cobre:** X-F02-F03-04

**Passos:**

```sh
for RODADA in 1 2 3; do
  E=$(novo A "Corrida $RODADA" 20 10)
  (seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -b "$J/P" -H "X-Compra: {}" -d cardNumber=4000000000000001 "$WEB/eventos/$E" | sort | uniq -c) &
  for LOT in 15 10 8 5; do editar A "$E" "Corrida $RODADA" "$LOT" 10; done
  wait; contador "$E"
done
```

**Esperado:** cada edição dá `303` ou `409`. Em toda rodada, no contador, as ocupadas não passam da lotação e são iguais ao terceiro número, que é também a quantidade de respostas `303` das compras.

**Evidência:** saída completa dos comandos

### F03-K23: Gates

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
| F03-CA01 | F03-K01 |
| F03-CA02 | F03-K02 |
| F03-CA03 | F03-K03 |
| F03-CA04 | F03-K04 |
| F03-CA05 | F03-K05 |
| F03-CA06 | F03-K06 |
| F03-CA07 | F03-K07 |
| F03-CA08 | F03-K08 |
| F03-CA09 | F03-K09 |
| F03-CA10 | F03-K10 |
| F03-CA11 | F03-K11 |
| F03-CA12 | F03-K12 |
| F03-CA13 | F03-K13 |
| F03-CA14 | F03-K14 |
| F03-CA15 | F03-K15 |
| F03-CA16 | F03-K16 |

### Critérios cross-feature

| Critério do PRD | Itens |
|---|---|
| X-F01-F03-01 | F03-K17 |
| X-F01-F03-02 | F03-K18 |
| X-F02-F03-01 | F03-K19 |
| X-F02-F03-02 | F03-K20 |
| X-F02-F03-03 | F03-K21 |
| X-F02-F03-04 | F03-K22 |
