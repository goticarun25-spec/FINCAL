#!/usr/bin/env bash
# Paso 10.3 (E42): busca en el repositorio llaves o contraseñas que nunca deben estar en el código.
# Solo patrones con forma de secreto real (no la palabra «service_role» en comentarios).
set -euo pipefail
PATRONES=(
  'sbp_[0-9a-f]{30,}'                                   # llave de acceso de Supabase
  'sb_secret_[A-Za-z0-9_-]{20,}'                        # llave secreta de Supabase
  'eyJhbGciOiJIUzI1NiIs[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*cm9sZSI6InNlcnZpY2Vfcm9sZ' # JWT con role service_role
  'GOCSPX-[A-Za-z0-9_-]{20,}'                           # secreto de cliente de Google
  '-----BEGIN (RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----'
  '0x4AAAAAAA[A-Za-z0-9_-]{20,}'                        # secreto de Turnstile (la llave del sitio es más corta)
)
encontrados=0
for p in "${PATRONES[@]}"; do
  if git grep -nE -e "$p" -- ':!scripts/buscar-secretos.sh' ':!scripts/probar-copias.sh' >/dev/null; then
    echo "✗ Posible secreto (patrón: $p):"; git grep -nE -e "$p" -- ':!scripts/buscar-secretos.sh' ':!scripts/probar-copias.sh' | cut -c1-120
    encontrados=1
  fi
done
[ "$encontrados" -eq 0 ] && echo "✓ Sin secretos en el repositorio"
exit "$encontrados"
