#!/usr/bin/env bash
# Dos conexiones a la vez: un dispositivo envía cambios en una transacción lenta mientras otro
# descarga. La descarga debe esperar y traer el cambio; nunca saltarse una revisión sin confirmar.
# Se ejecuta después de run.sh, sobre la misma base.
set -euo pipefail
DB=${FINCAL_TEST_DB:-fincal_test}
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "$DB")
USER_ID=cccccccc-1111-4000-8000-000000000001
"${PSQL[@]}" -c "insert into auth.users (id, email) values ('$USER_ID', 'c@prueba.pe') on conflict do nothing"
ACT="select tests.act_as('$USER_ID');"
ACCOUNT="{\"name\":\"Cuenta\",\"currency\":\"PEN\",\"opening_date\":\"2026-12-01\"}"
BASE=$("${PSQL[@]}" -At -c "$ACT select (public.sync_pull(0, 1000) ->> 'next_rev')" | tail -1)

# Dispositivo 1: envía una cuenta y tarda 2 segundos en confirmar.
( "${PSQL[@]}" -c "begin; $ACT select public.sync_push(jsonb_build_array(jsonb_build_object('op_id', gen_random_uuid(), 'table', 'accounts', 'row_id', 'c1111111-0000-4000-8000-000000000001', 'kind', 'upsert', 'hlc', '001764770400000:00000:lento', 'fields', '$ACCOUNT'::jsonb))); select pg_sleep(2); commit;" >/dev/null ) &
# Espera a que el envío tenga tomado el candado del usuario (no un tiempo fijo:
# en máquinas lentas la conexión tarda en abrirse y la prueba daba falsos fallos).
for _ in $(seq 1 100); do
  HELD=$("${PSQL[@]}" -At -c "select count(*) from pg_locks where locktype = 'advisory' and granted" | tail -1)
  [ "$HELD" -ge 1 ] && break
  sleep 0.05
done

# Dispositivo 2: descarga mientras el primero sigue en curso.
START=$(date +%s%3N)
PULLED=$("${PSQL[@]}" -At -c "$ACT select count(*) from jsonb_array_elements(public.sync_pull($BASE, 1000) -> 'rows') e where e -> 'row' ->> 'id' = 'c1111111-0000-4000-8000-000000000001'" | tail -1)
ELAPSED=$(( $(date +%s%3N) - START ))
wait

# Dispositivo 2 envía otra cuenta mientras el 1 envía la suya: las revisiones salen en orden de confirmación.
( "${PSQL[@]}" -c "begin; $ACT select public.sync_push(jsonb_build_array(jsonb_build_object('op_id', gen_random_uuid(), 'table', 'accounts', 'row_id', 'c1111111-0000-4000-8000-000000000002', 'kind', 'upsert', 'hlc', '001764770400001:00000:lento', 'fields', '$ACCOUNT'::jsonb))); select pg_sleep(1); commit;" >/dev/null ) &
for _ in $(seq 1 100); do
  HELD=$("${PSQL[@]}" -At -c "select count(*) from pg_locks where locktype = 'advisory' and granted" | tail -1)
  [ "$HELD" -ge 1 ] && break
  sleep 0.05
done
"${PSQL[@]}" -c "$ACT select public.sync_push(jsonb_build_array(jsonb_build_object('op_id', gen_random_uuid(), 'table', 'accounts', 'row_id', 'c1111111-0000-4000-8000-000000000003', 'kind', 'upsert', 'hlc', '001764770400002:00000:rapido', 'fields', '$ACCOUNT'::jsonb)))" >/dev/null
wait
ORDERED=$("${PSQL[@]}" -At -c "select (select rev from accounts where id = 'c1111111-0000-4000-8000-000000000002') < (select rev from accounts where id = 'c1111111-0000-4000-8000-000000000003')")

ok=0
if [ "$PULLED" = "1" ] && [ "$ELAPSED" -gt 500 ]; then
  echo "  ok | La descarga esperó a la escritura en curso (${ELAPSED} ms) y trajo la fila"
else
  echo "  FALLA | La descarga no esperó o no trajo la fila (filas: $PULLED, ${ELAPSED} ms)"; ok=1
fi
if [ "$ORDERED" = "t" ]; then
  echo "  ok | Dos envíos simultáneos del mismo usuario reciben revisiones en orden de confirmación"
else
  echo "  FALLA | Las revisiones de dos envíos simultáneos no siguen el orden de confirmación"; ok=1
fi
exit $ok
