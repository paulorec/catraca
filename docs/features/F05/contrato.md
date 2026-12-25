# F05: Check-in · Contrato de avaliação

Executado por um avaliador independente, sem ler o código. Cada item recebe **aprovado** ou **reprovado**, com evidência, em um relatório novo em [relatorios/](relatorios/). A feature só é aprovada se todos os itens forem aprovados.

**Avaliar em:** branch de F05, antes do PR ser integrado. Todos os critérios de F05 se provam na branch, então ela pode ser concluída com essa avaliação.

## Pré-requisitos de ambiente

- Docker, Git e Node.js no host, sem `npm install`. Comandos em bash ou zsh, a partir da raiz do repositório.
- O produto roda no modo padrão, com os **tempos reais** do gateway. Não altere nenhuma variável do gateway.
- Avalie na branch ou worktree de F05. O bloco abaixo já usa projeto compose e porta próprios (`catraca-f05`, 3105), para rodar ao lado das outras worktrees da W4.
- Este contrato não depende de F04 nem de F06: tudo se verifica com F01 a F03 e F05.
- As compras são feitas na vitrine.

**1. Prepare o ambiente.** Salve o bloco em `/tmp/catraca-f05.sh` e, em todo terminal ou comando novo, carregue-o antes: `. /tmp/catraca-f05.sh`

```sh
cd "$(git rev-parse --show-toplevel)"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-catraca-f05}" APP_PORT="${APP_PORT:-3105}"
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
# checkin SESSAO EVENTO CODIGO: imprime o status HTTP e a mensagem exibida
checkin() { enviar "$1" "/organizador/eventos/$2/check-in" --data-urlencode "code=$3"; echo "$(sed -n 's/.*id="check-in-result"[^>]*>\([^<]*\)<.*/\1/p' "$J/$1.html")"; }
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

### F05-K01: Ingresso inválido para este evento

**Cobre:** F05-CA01

**Passos:**

```sh
E=$(novo A "Portaria" 5 100); O=$(novo A "Outro" 5 100)
T=$(comprar P "$O" 4000000000000001); C=$(codigo P "$T"); sleep 6
checkin A "$E" ZZZZZZZZ; checkin A "$E" ""; checkin A "$E" "$C"
checkin A "$O" "$C"
```

**Esperado:** três respostas `200` com `Ingresso inválido para este evento`. No evento certo, o mesmo código dá `Entrada liberada`: as tentativas anteriores não o consumiram.

**Evidência:** saída completa dos comandos

### F05-K02: Evento cancelado

**Cobre:** F05-CA02

**Passos:**

```sh
E=$(novo A "Cancelado" 5 100); T=$(comprar P "$E" 4000000000000001); C=$(codigo P "$T"); sleep 6
sql "UPDATE tickets SET status = 'refunded' WHERE event_id = '$E'"      # o cancelamento só existe a partir de F07
sql "UPDATE events SET status = 'cancelled', occupied_seats = 0 WHERE id = '$E'"
checkin A "$E" "$C"
```

**Esperado:** `200` com `Evento cancelado`.

**Evidência:** saída completa dos comandos

### F05-K03: Ingresso não confirmado

**Cobre:** F05-CA03

**Passos:**

```sh
E=$(novo A "Não confirmado" 5 100)
T1=$(comprar P "$E" 4000000000000003); T2=$(comprar P "$E" 4000000000000002); C1=$(codigo P "$T1"); C2=$(codigo P "$T2"); sleep 6
situacao P "$T1"; checkin A "$E" "$C1"; situacao P "$T2"; checkin A "$E" "$C2"
```

**Esperado:** `pendente` e `Ingresso não confirmado`; `recusado` e `Ingresso não confirmado`.

**Evidência:** saída completa dos comandos

### F05-K04: Entrada liberada e, depois, já utilizado

**Cobre:** F05-CA04, F05-CA05

**Na interface:** na página de gestão, seção `Check-in`, campo `Código do ingresso` e botão `Validar`.

**Passos:**

```sh
E=$(novo A "Entrada" 5 100); T=$(comprar P "$E" 4000000000000001); C=$(codigo P "$T"); sleep 6
checkin A "$E" "$C"; situacao P "$T"; sql "SELECT status, checked_in_at IS NOT NULL FROM tickets WHERE id = '$T'"
checkin A "$E" "$C"; checkin A "$E" " $(echo "$C" | tr 'A-Z' 'a-z') "
```

**Esperado:** `Entrada liberada`; o status continua `confirmado` e o banco mostra `confirmed|t`. Nas duas tentativas seguintes, inclusive em minúsculas e com espaços, `Ingresso já utilizado`.

**Evidência:** saída completa dos comandos

### F05-K05: Vale a primeira situação da lista

**Cobre:** F05-CA06

**Passos:**

```sh
E=$(novo A "Ordem" 5 100); O=$(novo A "Outro" 5 100)
T1=$(comprar P "$E" 4000000000000001); T2=$(comprar P "$O" 4000000000000001); C1=$(codigo P "$T1"); C2=$(codigo P "$T2"); sleep 6
checkin A "$E" "$C1"
T3=$(comprar P "$E" 4000000000000003); C3=$(codigo P "$T3")
sql "UPDATE events SET status = 'cancelled' WHERE id = '$E'"
checkin A "$E" "$C2"; checkin A "$E" ZZZZZZZZ; checkin A "$E" "$C1"; checkin A "$E" "$C3"
```

**Esperado:** `Entrada liberada`; depois do cancelamento: `Ingresso inválido para este evento` duas vezes (outro evento e inexistente) e `Evento cancelado` duas vezes (já utilizado e pendente).

**Evidência:** saída completa dos comandos

### F05-K06: Dois check-ins simultâneos do mesmo código

**Cobre:** F05-CA07

**Passos:**

```sh
E=$(novo A "Corrida" 5 100)
for RODADA in 1 2 3 4 5; do T=$(comprar P "$E" 4000000000000001); codigo P "$T"; done > "$J/codigos"; sleep 6
while read -r C; do
  for K in 1 2; do curl -s -b "$J/A" -d "code=$C" "$WEB/organizador/eventos/$E/check-in" </dev/null | grep -oE 'Entrada liberada|Ingresso já utilizado' & done; wait; echo --
done < "$J/codigos"
```

**Esperado:** em cada uma das 5 rodadas, exatamente um `Entrada liberada` e um `Ingresso já utilizado`.

**Evidência:** saída completa dos comandos

### F05-K07: O check-in fica na página de gestão, e recusa não altera nada

**Cobre:** F05-CA08

**Passos:**

```sh
E=$(novo A "Gestão" 5 100); abrir A "/organizador/eventos/$E"
grep -oE '<input[^>]*name="code"[^>]*>' "$J/A.html"; grep -c 'id="check-in-result"' "$J/A.html"
T=$(comprar P "$E" 4000000000000003); C=$(codigo P "$T"); checkin A "$E" "$C"
sql "SELECT status, checked_in_at IS NULL FROM tickets WHERE id = '$T'"
sleep 42; checkin A "$E" "$C"
```

**Esperado:** a página de gestão tem a seção `Check-in`, com o campo, e nenhuma mensagem antes do envio (`0`). A tentativa com o ingresso pendente dá `Ingresso não confirmado` e deixa `pending|t`. Confirmado, o mesmo código dá `Entrada liberada`.

**Evidência:** saída completa dos comandos

### F05-K08: Cross: só o dono faz check-in

**Cobre:** X-F02-F05-01

**Na interface:** abrir a URL de gestão de A como B, como participante e deslogado.

**Passos:**

```sh
E=$(novo A "Do A" 5 100); T=$(comprar P "$E" 4000000000000001); C=$(codigo P "$T"); sleep 6
for S in B P V; do abrir "$S" "/organizador/eventos/$E" >/dev/null; grep -c 'name="code"' "$J/$S.html"; checkin "$S" "$E" "$C"; grep -c "$C" "$J/$S.html"; done
sql "SELECT checked_in_at IS NULL FROM tickets WHERE id = '$T'"
checkin A "$E" "$C"
```

**Esperado:** para B, P e V: nenhum campo (`0`); o envio dá `404`, `403` e `303` para `/entrar`, sem mensagem de check-in e sem o código no corpo (`0`). O ingresso segue sem uso (`t`), e A recebe `Entrada liberada`.

**Evidência:** saída completa dos comandos

### F05-K09: Cross: o código acompanha a compra real

**Cobre:** X-F03-F05-01

**Na interface:** copiar o código de `/meus-ingressos` e validar na página de gestão.

**Passos:**

```sh
E=$(novo A "Ciclo" 5 100); T=$(comprar P "$E" 4000000000000003); C=$(codigo P "$T")
situacao P "$T"; checkin A "$E" "$C"
sleep 45; situacao P "$T"; checkin A "$E" "$C"; checkin A "$E" "$C"
```

**Esperado:** `pendente` e `Ingresso não confirmado`; após 45 s, `confirmado`, `Entrada liberada` e `Ingresso já utilizado`.

**Evidência:** saída completa dos comandos

### F05-K10: Cross: compra recusada não entra

**Cobre:** X-F03-F05-02

**Na interface:** como em F05-K09, com o cartão final 0004.

**Passos:**

```sh
E=$(novo A "Recusada" 5 100); T=$(comprar P "$E" 4000000000000004); C=$(codigo P "$T")
sleep 45; situacao P "$T"; checkin A "$E" "$C"
```

**Esperado:** `recusado` e `Ingresso não confirmado`.

**Evidência:** saída completa dos comandos

### F05-K11: Cross: ingresso do evento de B não entra no de A

**Cobre:** X-F03-F05-03

**Na interface:** validar em E1, como A, o código de um ingresso de E2.

**Passos:**

```sh
E1=$(novo A "E1" 2 100); E2=$(novo B "E2" 1 20)
T=$(comprar P "$E2" 4000000000000001); C=$(codigo P "$T"); sleep 6
checkin A "$E1" "$C"; checkin B "$E2" "$C"
```

**Esperado:** em E1, `Ingresso inválido para este evento`; em E2, como B, `Entrada liberada`.

**Evidência:** saída completa dos comandos

### F05-K12: Gates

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
| F05-CA01 | F05-K01 |
| F05-CA02 | F05-K02 |
| F05-CA03 | F05-K03 |
| F05-CA04 | F05-K04 |
| F05-CA05 | F05-K04 |
| F05-CA06 | F05-K05 |
| F05-CA07 | F05-K06 |
| F05-CA08 | F05-K07 |

### Critérios cross-feature

| Critério do PRD | Itens |
|---|---|
| X-F02-F05-01 | F05-K08 |
| X-F03-F05-01 | F05-K09 |
| X-F03-F05-02 | F05-K10 |
| X-F03-F05-03 | F05-K11 |
