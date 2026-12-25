# F06: Painel · Contrato de avaliação

Executado por um avaliador independente, sem ler o código. Cada item recebe **aprovado** ou **reprovado**, com evidência, em um relatório novo em [relatorios/](relatorios/). A feature só é aprovada se todos os itens forem aprovados.

**Avaliar em dois momentos:** os itens de F06-K01 a F06-K12 na branch de F06, antes do PR ser integrado; o contrato inteiro na main, depois dos três merges da W4.

## Pré-requisitos de ambiente

- Docker, Git e Node.js no host, sem `npm install`. Comandos em bash ou zsh, a partir da raiz do repositório.
- O produto roda no modo padrão, com os **tempos reais** do gateway. Não altere nenhuma variável do gateway.
- Avalie na branch ou worktree de F06. O bloco abaixo já usa projeto compose e porta próprios (`catraca-f06`, 3106), para rodar ao lado das outras worktrees da W4.
- Este contrato não depende de F04 nem de F05: até o bloco pós-merge, tudo se verifica com F01 a F03 e F06.
- Até o bloco pós-merge, as compras são feitas na vitrine.

**1. Prepare o ambiente.** Salve o bloco em `/tmp/catraca-f06.sh` e, em todo terminal ou comando novo, carregue-o antes: `. /tmp/catraca-f06.sh`

```sh
cd "$(git rev-parse --show-toplevel)"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-catraca-f06}" APP_PORT="${APP_PORT:-3106}"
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

### F06-K01: Os seis números na página de gestão

**Cobre:** F06-CA01

**Na interface:** `/organizador/eventos/{id}`, seção `Painel`.

**Passos:**

```sh
E=$(novo A "Painel" 5 100); abrir A "/organizador/eventos/$E" >/dev/null; painel A "$E"
```

**Esperado:** `Painel Confirmados 0 Pendentes 0 Check-ins 0 Vagas disponíveis 5 Receita R$ 0,00 Estornados 0`.

**Evidência:** saída completa dos comandos

### F06-K02: Cenário completo

**Cobre:** F06-CA02

**Passos:**

```sh
E=$(novo A "Cenário" 10 100,00)
T1=$(comprar P "$E" 4000000000000001); comprar P "$E" 4000000000000001; comprar P "$E" 4000000000000002
editar A "$E" "Cenário" 10 150,00; comprar P "$E" 4000000000000001; sleep 6
sql "UPDATE tickets SET checked_in_at = now() WHERE id = '$T1'"      # nesta branch não há tela de check-in
comprar P "$E" 4000000000000003; comprar P "$E" 4000000000000003
painel A "$E"
```

**Esperado:** `Painel Confirmados 3 Pendentes 2 Check-ins 1 Vagas disponíveis 5 Receita R$ 350,00 Estornados 0`. Rode o bloco sem pausas: os dois pendentes são aprovados depois de 30 s.

**Evidência:** saída completa dos comandos

### F06-K03: A receita usa o preço pago dos confirmados

**Cobre:** F06-CA03

**Passos:**

```sh
E=$(novo A "Receita" 10 100,00)
T=$(comprar P "$E" 4000000000000001); comprar P "$E" 4000000000000002; comprar P "$E" 4000000000000001; TR=$(comprar P "$E" 4000000000000001); TC=$(comprar P "$E" 4000000000000003); sleep 6
sql "UPDATE tickets SET status = 'refunded' WHERE id = '$TR'"; sql "UPDATE tickets SET status = 'cancelled' WHERE id = '$TC'"
editar A "$E" "Receita" 10 999,00; comprar P "$E" 4000000000000003
painel A "$E" | grep -o 'Receita R\$ [0-9.,]*'
```

**Esperado:** `Receita R$ 200,00`: só os dois confirmados, a R$ 100,00, sem recusado, estornado, cancelado nem pendente.

**Evidência:** saída completa dos comandos

### F06-K04: Estornado com check-in conta só em Estornados

**Cobre:** F06-CA04

**Passos:**

```sh
E=$(novo A "Estorno" 5 100); T=$(comprar P "$E" 4000000000000001); sleep 6
sql "UPDATE tickets SET checked_in_at = now(), status = 'refunded' WHERE id = '$T'"; sql "UPDATE events SET occupied_seats = 0 WHERE id = '$E'"
painel A "$E"
```

**Esperado:** Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 5, Receita R$ 0,00 e Estornados 1.

**Evidência:** saída completa dos comandos

### F06-K05: Evento cancelado não tem vagas disponíveis

**Cobre:** F06-CA05

**Passos:**

```sh
E=$(novo A "Sem vagas" 5 100)
sql "UPDATE events SET status = 'cancelled' WHERE id = '$E'"; painel A "$E" | grep -o 'Vagas disponíveis [0-9]*'
```

**Esperado:** `Vagas disponíveis 0`.

**Evidência:** saída completa dos comandos

### F06-K06: Evento sem vendas

**Cobre:** F06-CA06

**Passos:**

```sh
E=$(criar A "Vazio" 1000000 100); painel A "$E"
```

**Esperado:** todos os números em 0, com `Receita R$ 0,00` e `Vagas disponíveis 1000000`, também em rascunho.

**Evidência:** saída completa dos comandos

### F06-K07: Só os ingressos do próprio evento

**Cobre:** F06-CA07

**Passos:**

```sh
E=$(novo A "Um" 5 100); F=$(novo A "Dois" 5 30)
comprar P "$E" 4000000000000001; comprar P "$F" 4000000000000001; comprar P "$F" 4000000000000001; sleep 6; painel A "$E"; painel A "$F"
```

**Esperado:** em um, Confirmados 1 e Receita R$ 100,00; no outro, Confirmados 2 e Receita R$ 60,00.

**Evidência:** saída completa dos comandos

### F06-K08: Cross: só o dono vê os números

**Cobre:** X-F02-F06-01

**Na interface:** abrir a URL de gestão de A como B, como participante e deslogado.

**Passos:**

```sh
E=$(novo A "Sigiloso" 7 123,45); comprar P "$E" 4000000000000001; sleep 6; painel A "$E"
for S in B P V; do abrir "$S" "/organizador/eventos/$E"; grep -cE 'id="panel"|123,45|Sigiloso|Confirmados|Receita' "$J/$S.html"; done
```

**Esperado:** A vê o painel com Receita R$ 123,45. B recebe `404`, P recebe `403` e V recebe `303` para `/entrar`, todos com `0`.

**Evidência:** saída completa dos comandos

### F06-K09: Cross: aumentar a lotação aumenta as vagas do painel

**Cobre:** X-F02-F06-02

**Na interface:** mudar a lotação na página de gestão e conferir a seção `Painel`.

**Passos:**

```sh
E=$(novo A "Ampliado" 2 100); comprar P "$E" 4000000000000001; sleep 6; painel A "$E"
editar A "$E" "Ampliado" 5 100; painel A "$E"
```

**Esperado:** Vagas disponíveis passa de 1 para 4; os outros números não mudam.

**Evidência:** saída completa dos comandos

### F06-K10: Cross: o painel acompanha uma compra real

**Cobre:** X-F03-F06-01

**Na interface:** recarregar a página de gestão durante e depois das compras.

**Passos:**

```sh
E=$(novo A "Ao vivo" 3 100); comprar P "$E" 4000000000000003; comprar P "$E" 4000000000000004; painel A "$E"
sleep 45; painel A "$E"
```

**Esperado:** Pendentes 2, Vagas disponíveis 1 e Receita R$ 0,00. Após 45 s: Confirmados 1, Pendentes 0, Vagas disponíveis 2 e Receita R$ 100,00.

**Evidência:** saída completa dos comandos

### F06-K11: Cross: receita com dois preços

**Cobre:** X-F03-F06-02

**Na interface:** mudar preço e lotação na página de gestão entre as compras.

**Passos:**

```sh
E=$(novo A "Dois preços" 2 100,00); comprar P "$E" 4000000000000001; comprar P "$E" 4000000000000001
editar A "$E" "Dois preços" 3 150,00; comprar P "$E" 4000000000000001; sleep 6; painel A "$E"
```

**Esperado:** `Painel Confirmados 3 Pendentes 0 Check-ins 0 Vagas disponíveis 0 Receita R$ 350,00 Estornados 0`.

**Evidência:** saída completa dos comandos

### F06-K12: Gates

**Cobre:** gates (AGENTS.md)

**Passos:**

```sh
npm run gates; echo "exit=$?"
```

**Esperado:** typecheck sem erros, todos os testes passando e `exit=0`.

**Evidência:** resumo do Vitest (arquivos e testes) e o código de saída

## Itens pós-merge da W4

**Avaliar na main, depois dos três merges (F04, F05 e F06).** Provam que as três features, feitas sem depender uma da outra, funcionam juntas. Ficam todos neste contrato, inclusive X-W4-01 e X-W4-03, que a tabela do PRD atribuía a F05 e F04: assim, essas duas se provam inteiras nas próprias branches. Antes dos merges, registre estes itens como **não avaliados**: F06 só é concluída com um relatório, feito na main, que aprove os itens acima **e** estes.

Na main, faça antes `export COMPOSE_PROJECT_NAME=catraca APP_PORT=3000`. Depois refaça os passos 1 a 3 dos pré-requisitos e acrescente ao arquivo carregado:

```sh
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
```

### F06-K13: Compra pela API passa no check-in

**Cobre:** X-W4-01

**Na interface:** validar na página de gestão o `code` recebido pela API.

**Passos:**

```sh
E=$(novo A "Porta" 5 100); R=$(comprar_api "$E" 4000000000000001); C=$(echo "$R" | campo code)
checkin A "$E" "$C"; sleep 6; checkin A "$E" "$C"; checkin A "$E" "$C"
D=$(codigo P "$(comprar P "$E" 4000000000000001)"); sleep 6; checkin A "$E" "$D"; checkin A "$E" "$D"
```

**Esperado:** com o código da API: `Ingresso não confirmado`, `Entrada liberada`, `Ingresso já utilizado`. Com o da vitrine: `Entrada liberada`, `Ingresso já utilizado`.

**Evidência:** saída completa dos comandos

### F06-K14: Compras pela API contam no painel como as da vitrine

**Cobre:** X-W4-02

**Na interface:** seção `Painel` dos dois eventos.

**Passos:**

```sh
V1=$(novo A "Pela vitrine" 5 100); A1=$(novo A "Pela API" 5 100)
for CARTAO in 4000000000000001 4000000000000002 4000000000000003; do comprar P "$V1" $CARTAO; comprar_api "$A1" $CARTAO; done; sleep 6
painel A "$V1"; painel A "$A1"
for RODADA in 1 2 3; do
  E4=$(novo A "E4 rodada $RODADA" 5 10,00)
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$E4/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
  sleep 10; painel A "$E4"
done
```

**Esperado:** as duas primeiras linhas são idênticas: Confirmados 1, Pendentes 1, Vagas disponíveis 3 e Receita R$ 100,00. Em cada rajada, 5 respostas `202` e 25 `409`, e o painel com Confirmados 5, Pendentes 0, Vagas disponíveis 0 e Receita R$ 50,00.

**Evidência:** saída completa dos comandos

### F06-K15: O check-in aparece na consulta da API

**Cobre:** X-W4-03

**Na interface:** check-in na página de gestão, entre as duas consultas.

**Passos:**

```sh
E=$(novo A "Reflexo" 5 100); R=$(comprar_api "$E" 4000000000000001); T=$(echo "$R" | campo ticketId); sleep 6
api "/tickets/$T"; checkin A "$E" "$(echo "$R" | campo code)"; api "/tickets/$T"
```

**Esperado:** antes, `"status":"confirmed"` e `"checkedIn":false`; `Entrada liberada`; depois, `"status":"confirmed"` e `"checkedIn":true`.

**Evidência:** saída completa dos comandos

### F06-K16: O check-in aparece no painel

**Cobre:** X-W4-04

**Na interface:** validar o código e conferir a seção `Painel` na mesma página.

**Passos:**

```sh
E=$(novo A "Contagem" 5 100); R=$(comprar_api "$E" 4000000000000001); C=$(echo "$R" | campo code); comprar_api "$E" 4000000000000002; sleep 6
painel A "$E"; checkin A "$E" "$C"; painel A "$E"
checkin A "$E" "$C"; checkin A "$E" ZZZZZZZZ; painel A "$E"
```

**Esperado:** Check-ins passa de 0 para 1 com `Entrada liberada`, e Confirmados 1 e Receita R$ 100,00 não mudam. `Ingresso já utilizado` e `Ingresso inválido para este evento` não alteram nenhum número.

**Evidência:** saída completa dos comandos

### F06-K17: Gates na main

**Cobre:** gates (AGENTS.md)

**Passos:**

```sh
npm run gates; echo "exit=$?"
```

**Esperado:** todos os testes de F01 a F06 passando e `exit=0`.

**Evidência:** resumo do Vitest e o código de saída

## Mapeamento

### Critérios da feature

| Critério do PRD | Itens |
|---|---|
| F06-CA01 | F06-K01 |
| F06-CA02 | F06-K02 |
| F06-CA03 | F06-K03 |
| F06-CA04 | F06-K04 |
| F06-CA05 | F06-K05 |
| F06-CA06 | F06-K06 |
| F06-CA07 | F06-K07 |

### Critérios cross-feature

| Critério do PRD | Itens |
|---|---|
| X-F02-F06-01 | F06-K08 |
| X-F02-F06-02 | F06-K09 |
| X-F03-F06-01 | F06-K10 |
| X-F03-F06-02 | F06-K11 |
| X-W4-01 | F06-K13 |
| X-W4-02 | F06-K14 |
| X-W4-03 | F06-K15 |
| X-W4-04 | F06-K16 |
