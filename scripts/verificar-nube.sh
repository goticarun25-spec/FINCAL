#!/usr/bin/env bash
# Verificación del proyecto de Supabase en la nube, después de desplegar.
# Usa solo la URL y la llave publicable (datos públicos): comprueba lo que vería
# cualquier persona sin sesión. Cada usuario con sesión queda aislado por las mismas
# políticas RLS que ya prueban supabase/tests (2.500 comprobaciones en local).
#
# Uso: SUPABASE_URL=https://xxx.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... scripts/verificar-nube.sh
set -u

URL="${SUPABASE_URL:?falta SUPABASE_URL}"
KEY="${SUPABASE_PUBLISHABLE_KEY:?falta SUPABASE_PUBLISHABLE_KEY}"

ok=0
fallos=0
pasa()  { ok=$((ok + 1));         echo "  ✔ $1"; }
falla() { fallos=$((fallos + 1)); echo "  ✘ $1"; }

# peticion METODO RUTA [CUERPO] → deja el código en $codigo y el cuerpo en $cuerpo
peticion() {
  local salida
  salida=$(curl -sS -m 20 -X "$1" "$URL$2" \
    -H "apikey: $KEY" -H "Content-Type: application/json" \
    ${3:+-d "$3"} -w $'\n%{http_code}')
  codigo="${salida##*$'\n'}"
  cuerpo="${salida%$'\n'*}"
}

echo "1. Catálogo público de monedas"
peticion GET "/rest/v1/currencies?select=code"
if [ "$codigo" = "200" ] && echo "$cuerpo" | grep -q '"PEN"'; then
  pasa "currencies se puede leer sin sesión e incluye PEN"
else
  falla "currencies: esperado 200 con PEN, obtenido $codigo $cuerpo"
fi

echo "2. Sin sesión no se ve ningún dato de usuarios"
for tabla in profiles settings accounts categories credit_cards liabilities exchange_rates \
             recurring_rules movements transfers card_installment_plans card_statements \
             balance_adjustments reminders reserves devices sync_ops data_requests audit_log; do
  peticion GET "/rest/v1/$tabla?select=*&limit=1"
  if [ "$codigo" = "200" ] && [ "$cuerpo" != "[]" ]; then
    falla "$tabla devolvió filas sin sesión: $cuerpo"
  elif [ "$codigo" = "200" ] || [ "$codigo" = "401" ] || [ "$codigo" = "403" ] || [ "$codigo" = "404" ]; then
    pasa "$tabla: sin filas ($codigo)"
  else
    falla "$tabla: respuesta inesperada $codigo $cuerpo"
  fi
done

echo "3. Sin sesión no se puede escribir"
peticion POST "/rest/v1/accounts" '{"name":"intruso"}'
if [ "$codigo" = "401" ] || [ "$codigo" = "403" ] || [ "$codigo" = "404" ]; then
  pasa "insertar en accounts rechazado ($codigo)"
else
  falla "insertar en accounts: esperado rechazo, obtenido $codigo $cuerpo"
fi

echo "4. Sin sesión no se puede sincronizar, exportar ni borrar"
peticion POST "/rest/v1/rpc/sync_pull" '{"since":0,"page_size":10}'
if [ "$codigo" != "200" ]; then pasa "sync_pull rechazado ($codigo)"; else falla "sync_pull respondió 200 sin sesión: $cuerpo"; fi
peticion POST "/rest/v1/rpc/sync_push" '{"ops":[]}'
if [ "$codigo" != "200" ]; then pasa "sync_push rechazado ($codigo)"; else falla "sync_push respondió 200 sin sesión: $cuerpo"; fi
for funcion in export-data delete-account; do
  peticion POST "/functions/v1/$funcion" '{}'
  if [ "$codigo" = "401" ] || [ "$codigo" = "403" ]; then
    pasa "función $funcion exige sesión ($codigo)"
  else
    falla "función $funcion: esperado 401, obtenido $codigo $cuerpo"
  fi
done

echo
echo "Resultado: $ok correctas, $fallos fallidas"
[ "$fallos" -eq 0 ]
