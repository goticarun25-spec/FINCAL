#!/usr/bin/env bash
# Aplica las migraciones en una base nueva y ejecuta las pruebas SQL.
# Uso: supabase/tests/run.sh   (requiere PostgreSQL 15+; variables PGHOST, PGPORT, PGUSER)
set -euo pipefail
TESTS_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$TESTS_DIR/.."
DB=${FINCAL_TEST_DB:-fincal_test}
# Paridad de saldos con el motor: se regenera en cada ejecución (200 mundos al azar).
node tests/generate-parity.ts "${FINCAL_PARITY_WORLDS:-200}" >/dev/null
PSQL=(psql -X -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
"${PSQL[@]}" -d "$DB" -f tests/00_supabase_shim.sql >/dev/null
for f in migrations/*.sql; do "${PSQL[@]}" -d "$DB" -f "$f" >/dev/null; done
"${PSQL[@]}" -d "$DB" -f tests/01_framework.sql >/dev/null
for f in tests/[1-9]*_*.sql; do
  [ "$f" = tests/01_framework.sql ] && continue
  "${PSQL[@]}" -d "$DB" -f "$f" >/dev/null
done
"${PSQL[@]}" -d "$DB" -t -A -F ' | ' -c "select case when ok then 'ok' else 'FALLA' end, n, name, coalesce(detail, '') from tests.results order by n" | sed 's/^/  /'
FAILED=$("${PSQL[@]}" -d "$DB" -t -A -c "select count(*) from tests.results where not ok")
TOTAL=$("${PSQL[@]}" -d "$DB" -t -A -c "select count(*) from tests.results")
echo "SQL: $((TOTAL - FAILED)) de $TOTAL comprobaciones aprobadas"
[ "$FAILED" -eq 0 ]
bash "$TESTS_DIR/concurrencia.sh"
