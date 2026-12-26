# Catraca

Venda de ingressos para eventos pequenos. README provisório: por enquanto o repositório tem o harness, contas e acesso, eventos do organizador e a venda pela vitrine.

## Como rodar

Pré-requisitos: Docker (com Compose v2), Git e Node.js LTS. Não é preciso rodar `npm install`.

```sh
npm run up      # sobe tudo, com migrations e seed
npm run gates   # typecheck e testes automatizados, em container
npm run down    # derruba tudo que o up iniciou
```

A porta 3000 precisa estar livre. Para usar outra: `APP_PORT=3100 npm run up`.

## Endereços

- Produto (`$WEB`): <http://localhost:3000>
- API de parceiros (`$API`): <http://localhost:3000> (rotas em `/api/partner`, ainda não implementadas)

## Credenciais

Contas de desenvolvimento criadas pela seed:

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `organizador.a@catraca.local` | `organizador-a-123` |
| Organizador B | `organizador.b@catraca.local` | `organizador-b-123` |
| Participante | `participante@catraca.local` | `participante-123` |

Chave de parceiro (cabeçalho `X-Api-Key`): `dev-partner-key`
