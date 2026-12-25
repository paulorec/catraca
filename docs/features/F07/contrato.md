# F07: Cancelamento · Contrato de avaliação

Executado por um avaliador independente, sem ler o código. Cada item recebe **aprovado** ou **reprovado**, com evidência, em um relatório novo em [relatorios/](relatorios/). A feature só é aprovada se todos os itens forem aprovados.

**Avaliar em:** main, depois da integração de F07 (com F01 a F06 já concluídas).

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
# api CAMINHO: GET na API de parceiros; imprime corpo e status
api() { curl -s -w ' %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner$1"; }
# postar_api EVENTO CORPO / comprar_api EVENTO CARTAO [EMAIL]
postar_api() { curl -s -w ' %{http_code}\n' -X POST -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "$2" "$API/api/partner/events/$1/purchases"; }
comprar_api() { postar_api "$1" "{\"buyerEmail\":\"${3:-t@example.com}\",\"cardNumber\":\"$2\"}"; }
# campo NOME: lê um campo do JSON impresso por api ou comprar_api
campo() { node -e 'const s=require("fs").readFileSync(0,"utf8").replace(/ \d{3}\s*$/,"");console.log(JSON.parse(s)[process.argv[1]])' "$1"; }
# na_api EVENTO: o evento como aparece na listagem, ou "ausente"
na_api() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events" | node -e 'const e=JSON.parse(require("fs").readFileSync(0,"utf8")).find(x=>x.id===process.argv[1]);console.log(e?JSON.stringify(e):"ausente")' "$1"; }
# checkin SESSAO EVENTO CODIGO: imprime o status HTTP e a mensagem exibida
checkin() { enviar "$1" "/organizador/eventos/$2/check-in" --data-urlencode "code=$3"; echo "$(sed -n 's/.*id="check-in-result"[^>]*>\([^<]*\)<.*/\1/p' "$J/$1.html")"; }
# painel SESSAO EVENTO: os números do painel, em uma linha
painel() { curl -s -b "$J/$1" "$WEB/organizador/eventos/$2" | node -e 'const m=/<section[^>]*id="panel"[\s\S]*?<\/section>/.exec(require("fs").readFileSync(0,"utf8"));console.log(m?m[0].replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim():"sem painel")'; }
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

### F07-K01: Cancelar pela página de gestão

**Cobre:** F07-CA01

**Na interface:** botão `Cancelar evento`, na página de gestão.

**Passos:**

```sh
E=$(novo A "Cancelável" 5 100)
abrir A "/organizador/eventos/$E" | grep -oE 'O cancelamento é irreversível|Cancelar evento'
enviar A "/organizador/eventos/$E/cancelar"; abrir A "/organizador/eventos/$E"; abrir A /organizador | grep -oE 'Cancelável.{0,60}' | head -1
```

**Esperado:** a página mostra o aviso e o botão. O envio dá `303` para a página de gestão, que passa a mostrar `Status: cancelado`. A lista do organizador mantém o evento, como cancelado.

**Evidência:** saída completa dos comandos

### F07-K02: Efeito nos ingressos em até 10 segundos

**Cobre:** F07-CA02

**Passos:**

```sh
E=$(novo A "Efeito" 10 100)
T1=$(comprar P "$E" 4000000000000001); T2=$(comprar P "$E" 4000000000000001); T3=$(comprar P "$E" 4000000000000002); sleep 6
checkin A "$E" "$(codigo P "$T1")"; T4=$(comprar P "$E" 4000000000000003)
enviar A "/organizador/eventos/$E/cancelar"; sleep 10
for T in "$T1" "$T2" "$T3" "$T4"; do situacao P "$T"; done
```

**Esperado:** `Entrada liberada`; após o cancelamento: `estornado` (com check-in), `estornado`, `recusado` e `cancelado`.

**Evidência:** saída completa dos comandos

### F07-K03: Resposta tardia do gateway não muda nada

**Cobre:** F07-CA03

**Passos:**

```sh
E=$(novo A "Tardia" 10 100)
T1=$(comprar P "$E" 4000000000000003); T2=$(comprar P "$E" 4000000000000004); enviar A "/organizador/eventos/$E/cancelar"
situacao P "$T1"; situacao P "$T2"; sleep 45; situacao P "$T1"; situacao P "$T2"; contador "$E"
```

**Esperado:** `cancelado` nos dois, antes e depois dos 45 s. Contador `10|0|0`.

**Evidência:** saída completa dos comandos

### F07-K04: Irreversível

**Cobre:** F07-CA04

**Passos:**

```sh
E=$(novo A "Definitivo" 5 100); enviar A "/organizador/eventos/$E/cancelar"
abrir A "/organizador/eventos/$E"; grep -cE 'name="capacity"|/publicar|/cancelar' "$J/A.html"
editar A "$E" "Voltei" 9 1; resposta A | grep -o 'Evento cancelado não pode ser alterado'
publicar A "$E"; enviar A "/organizador/eventos/$E/cancelar"; resposta A | grep -o 'Evento cancelado não pode ser alterado'
sql "SELECT name, capacity, price_cents, status FROM events WHERE id = '$E'"
```

**Esperado:** a página não oferece edição, publicação nem cancelamento (`0`). Os três envios diretos dão `409`. O banco mostra `Definitivo|5|10000|cancelled`.

**Evidência:** saída completa dos comandos

### F07-K05: Rascunho não pode ser cancelado

**Cobre:** F07-CA05

**Passos:**

```sh
E=$(criar A "Rascunho" 5 100); abrir A "/organizador/eventos/$E" >/dev/null; grep -c '/cancelar' "$J/A.html"
enviar A "/organizador/eventos/$E/cancelar"; resposta A | grep -o 'Só evento publicado pode ser cancelado'; abrir A "/organizador/eventos/$E" | grep -o 'Status: [a-z]*'
```

**Esperado:** `0`; `409` com a mensagem; `Status: rascunho`.

**Evidência:** saída completa dos comandos

### F07-K06: Cancelar no meio de compras e respostas do gateway

**Cobre:** F07-CA06

**Passos:**

```sh
for RODADA in 1 2 3; do
  E=$(novo A "Tumulto $RODADA" 300 10)
  seq 20 | xargs -P 20 -I{} curl -s -o /dev/null -b "$J/P" -H "X-Compra: {}" -d cardNumber=4000000000000001 "$WEB/eventos/$E"; sleep 3
  (seq 200 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"c{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c) &
  sleep 0.2; enviar A "/organizador/eventos/$E/cancelar"; wait
  sleep 10; sql "SELECT status, count(*) FROM tickets WHERE event_id = '$E' GROUP BY status ORDER BY status"; contador "$E"
done
```

**Esperado:** as compras respondem só `202` ou `404`, e o cancelamento, `303`. Em cada rodada só existem ingressos `cancelled` e `refunded`, nenhum `pending` nem `confirmed`, e o contador é `300|0|0`. Se em nenhuma rodada houver as duas respostas, `202` e `404`, mude o `sleep 0.2` e repita: o cancelamento precisa cair no meio da rajada.

**Evidência:** a saída das 3 rodadas

### F07-K07: Cancelar a partir de página aberta antes das vendas

**Cobre:** F07-CA07

**Na interface:** deixar a página de gestão aberta, comprar pela API e só então usar `Cancelar evento`, sem recarregar.

**Passos:**

```sh
E=$(novo A "Página antiga" 5 50)
curl -s -b "$J/A" "$WEB/organizador/eventos/$E" > "$J/antiga.html"
T5=$(comprar_api "$E" 4000000000000003 | campo ticketId); T6=$(comprar_api "$E" 4000000000000001 | campo ticketId); sleep 6
ACAO=$(grep -oE 'action="[^"]*/cancelar"' "$J/antiga.html" | cut -d'"' -f2); echo "$ACAO"
CAMPOS=$(grep -oE '<input[^>]*type="hidden"[^>]*>' "$J/antiga.html"); echo "ocultos: $CAMPOS"
enviar A "$ACAO"; api "/tickets/$T5"; api "/tickets/$T6"
```

**Esperado:** o formulário da página antiga funciona: `303`, T5 `cancelled` e T6 `refunded`. Se houver campos ocultos na seção de cancelamento, envie-os também.

**Evidência:** saída completa dos comandos

### F07-K08: O cancelamento sobrevive ao reinício

**Cobre:** F07-CA08

**Passos:**

```sh
E=$(novo A "Persistente" 5 100); T1=$(comprar P "$E" 4000000000000001); sleep 6; T2=$(comprar P "$E" 4000000000000003); enviar A "/organizador/eventos/$E/cancelar"
npm run down && npm run up; sleep 40
situacao P "$T1"; situacao P "$T2"; abrir A "/organizador/eventos/$E" | grep -o 'Status: [a-z]*'; contador "$E"
```

**Esperado:** `estornado`, `cancelado`, `Status: cancelado` e `5|0|0`.

**Evidência:** saída completa dos comandos

### F07-K09: Cross: gestão de evento cancelado

**Cobre:** X-F02-F07-01

**Na interface:** página de gestão depois de `Cancelar evento`.

**Passos:**

```sh
E=$(novo A "Sem edição" 5 100); enviar A "/organizador/eventos/$E/cancelar"
abrir A "/organizador/eventos/$E"; grep -c 'name="price"' "$J/A.html"
editar A "$E" "Editado" 6 1; publicar A "$E"; abrir A "/organizador/eventos/$E" | grep -oE 'Sem edição|Status: [a-z]+' | sort -u
```

**Esperado:** nenhum campo de edição (`0`); `409` nos dois envios; a página continua com o nome original e `Status: cancelado`.

**Evidência:** saída completa dos comandos

### F07-K10: Cross: B não cancela evento de A

**Cobre:** X-F02-F07-02

**Na interface:** abrir a URL de gestão como B: não há página, nem botão.

**Passos:**

```sh
E=$(novo A "Protegido" 5 100)
for S in B P V; do enviar "$S" "/organizador/eventos/$E/cancelar"; done
abrir A "/organizador/eventos/$E" | grep -o 'Status: [a-z]*'; na_api "$E"
```

**Esperado:** `404` para B, `403` para o participante e `303` para `/entrar` para o visitante. O evento continua `Status: publicado` e na listagem.

**Evidência:** saída completa dos comandos

### F07-K11: Cross: Meus ingressos depois do cancelamento

**Cobre:** X-F03-F07-01

**Na interface:** `/meus-ingressos`, recarregando.

**Passos:**

```sh
E=$(novo A "Na conta" 5 100); T1=$(comprar P "$E" 4000000000000001); sleep 6; T2=$(comprar P "$E" 4000000000000003); enviar A "/organizador/eventos/$E/cancelar"
sleep 10; ingressos P | grep -E "^($T1|$T2) "; sleep 35; ingressos P | grep -E "^($T1|$T2) "
```

**Esperado:** nas duas leituras, a segunda 45 s depois da compra pendente: T1 `estornado` e T2 `cancelado`.

**Evidência:** saída completa dos comandos

### F07-K12: Cross: vitrine depois do cancelamento

**Cobre:** X-F03-F07-02

**Na interface:** abrir o evento como participante, cancelar em outra janela e só então `Comprar`.

**Passos:**

```sh
N="Sumiu $(date +%s)"; E=$(novo A "$N" 5 100); abrir P "/eventos/$E" >/dev/null; enviar A "/organizador/eventos/$E/cancelar"
abrir V / | grep -c "$N"; abrir V "/eventos/$E"
enviar P "/eventos/$E" -d cardNumber=4000000000000001; resposta P | grep -o 'Evento não disponível'; sql "SELECT count(*) FROM tickets WHERE event_id = '$E'"
```

**Esperado:** `0` na vitrine; a página do evento e a compra enviada da página antiga dão `404` com `Evento não disponível`; `0` ingressos.

**Evidência:** saída completa dos comandos

### F07-K13: Cross: listagem e compra pela API

**Cobre:** X-F04-F07-01

**Na interface:** `Cancelar evento`, entre as consultas à API.

**Passos:**

```sh
E=$(novo A "Fora da API" 5 100); na_api "$E"; enviar A "/organizador/eventos/$E/cancelar"; na_api "$E"; comprar_api "$E" 4000000000000001
```

**Esperado:** o evento aparece; depois do cancelamento, `ausente` e `{"error":"event_not_available"} 404`.

**Evidência:** saída completa dos comandos

### F07-K14: Cross: consulta de ingressos pela API

**Cobre:** X-F04-F07-02

**Na interface:** `Cancelar evento`, entre as consultas à API.

**Passos:**

```sh
E=$(novo A "E3" 5 50)
T5=$(comprar_api "$E" 4000000000000003 | campo ticketId); T6=$(comprar_api "$E" 4000000000000001 | campo ticketId); sleep 6; api "/tickets/$T6"; enviar A "/organizador/eventos/$E/cancelar"
sleep 10; api "/tickets/$T5"; api "/tickets/$T6"; sleep 30; api "/tickets/$T5"; api "/tickets/$T6"
```

**Esperado:** T6 `confirmed` antes; em até 10 s, T5 `cancelled` e T6 `refunded`; mais de 45 s depois da compra de T5, os mesmos status.

**Evidência:** saída completa dos comandos

### F07-K15: Cross: ninguém entra em evento cancelado

**Cobre:** X-F05-F07-01

**Na interface:** seção `Check-in` do evento cancelado.

**Passos:**

```sh
E=$(novo A "Portas fechadas" 5 100); O=$(novo A "Vizinho" 5 100)
C1=$(comprar_api "$E" 4000000000000001 | campo code); C2=$(comprar_api "$E" 4000000000000001 | campo code); C3=$(comprar_api "$O" 4000000000000001 | campo code); sleep 6
checkin A "$E" "$C1"; enviar A "/organizador/eventos/$E/cancelar"
checkin A "$E" "$C1"; checkin A "$E" "$C2"; checkin A "$E" "$C3"; checkin A "$O" "$C3"
```

**Esperado:** `Entrada liberada` antes; depois do cancelamento, `Evento cancelado` para os dois ingressos do evento e `Ingresso inválido para este evento` para o do vizinho, que no próprio evento dá `Entrada liberada`.

**Evidência:** saída completa dos comandos

### F07-K16: Cross: painel depois do cancelamento

**Cobre:** X-F06-F07-01

**Na interface:** seção `Painel` antes e depois de `Cancelar evento`.

**Passos:**

```sh
E=$(novo A "E3 painel" 5 50); comprar_api "$E" 4000000000000003; comprar_api "$E" 4000000000000001; sleep 6; painel A "$E"; enviar A "/organizador/eventos/$E/cancelar"
painel A "$E"; sleep 40; painel A "$E"
```

**Esperado:** antes: Confirmados 1, Pendentes 1, Vagas disponíveis 3 e Receita R$ 50,00. Depois, nas duas leituras: `Painel Confirmados 0 Pendentes 0 Check-ins 0 Vagas disponíveis 0 Receita R$ 0,00 Estornados 1`.

**Evidência:** saída completa dos comandos

### F07-K17: Cross: painel com check-in anterior ao cancelamento

**Cobre:** X-F06-F07-02

**Na interface:** seção `Painel` antes e depois de `Cancelar evento`.

**Passos:**

```sh
E=$(novo A "Já entrou" 5 50); C=$(comprar_api "$E" 4000000000000001 | campo code); sleep 6; checkin A "$E" "$C"; painel A "$E"; enviar A "/organizador/eventos/$E/cancelar"; painel A "$E"
```

**Esperado:** antes, Check-ins 1 e Receita R$ 50,00. Depois, Confirmados 0, Check-ins 0, Receita R$ 0,00 e Estornados 1.

**Evidência:** saída completa dos comandos

### F07-K18: Gates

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
| F07-CA01 | F07-K01 |
| F07-CA02 | F07-K02 |
| F07-CA03 | F07-K03 |
| F07-CA04 | F07-K04 |
| F07-CA05 | F07-K05 |
| F07-CA06 | F07-K06 |
| F07-CA07 | F07-K07 |
| F07-CA08 | F07-K08 |

### Critérios cross-feature

| Critério do PRD | Itens |
|---|---|
| X-F02-F07-01 | F07-K09 |
| X-F02-F07-02 | F07-K10 |
| X-F03-F07-01 | F07-K11 |
| X-F03-F07-02 | F07-K12 |
| X-F04-F07-01 | F07-K13 |
| X-F04-F07-02 | F07-K14 |
| X-F05-F07-01 | F07-K15 |
| X-F06-F07-01 | F07-K16 |
| X-F06-F07-02 | F07-K17 |
