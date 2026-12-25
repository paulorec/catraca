#!/bin/sh
# Sem argumentos: typecheck + todos os testes.
# Com argumentos: só o Vitest, repassando-os (ex.: test/seed.test.ts -t "idempotente").
# Sai com o código dos gates e sempre remove o banco de teste.

cleanup() {
  docker compose --profile gates rm -fsv db-test >/dev/null 2>&1
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ "$#" -gt 0 ]; then
  docker compose --profile gates run --rm --build gates npx vitest run "$@"
else
  docker compose --profile gates run --rm --build gates
fi
