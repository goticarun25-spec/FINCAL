#!/usr/bin/env bash
# Prueba de punta a punta del cifrado de las copias con una llave de prueba (en CI).
set -euo pipefail
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/datos" && echo "insert into prueba values ('ñandú', 1500.00);" > "$T/datos/data.sql"
tar -czf "$T/copia.tar.gz" -C "$T/datos" .
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -aes-256-cbc -pass pass:prueba -out "$T/privada.pem" 2>/dev/null
openssl pkey -in "$T/privada.pem" -passin pass:prueba -pubout -out "$T/publica.pem"
GITHUB_ACTIONS= bash scripts/copia-cifrar.sh "$T/copia.tar.gz" "$T/publica.pem" "$T/salida" >/dev/null
openssl pkey -in "$T/privada.pem" -passin pass:prueba -out "$T/privada-sin-clave.pem"
bash scripts/abrir-copia.sh "$T/salida" "$T/privada-sin-clave.pem" >/dev/null
cmp "$T/datos/data.sql" "$T/salida/abierta/data.sql" && echo "✓ la copia cifrada se abre igual al original"
grep -q "ñandú" "$T/salida/copia.enc" && { echo "✗ el cifrado dejó texto legible"; exit 1; } || echo "✓ el archivo cifrado no deja ver el contenido"
printf 'x' >> "$T/salida/copia.enc"
if bash scripts/abrir-copia.sh "$T/salida" "$T/privada-sin-clave.pem" >/dev/null 2>&1; then echo "✗ abrió una copia alterada"; exit 1; else echo "✓ una copia alterada no se abre"; fi
