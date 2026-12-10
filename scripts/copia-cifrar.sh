#!/usr/bin/env bash
# Cifra una copia de la base con la llave pública de Carlos (E38, E39). Solo usa OpenSSL, que ya
# viene en las máquinas de GitHub y en macOS, para poder abrirla sin instalar nada.
#
#   copia-cifrar.sh <archivo> <llave-publica.pem> <carpeta-salida>
#
# (OpenSSL 3 en Linux y LibreSSL en macOS: solo opciones que ambos entienden.)
# Resultado en la carpeta: copia.enc (AES-256-CBC), copia.mac (HMAC-SHA256 del cifrado) y
# clave.bin (las llaves de esta copia, cifradas con RSA-OAEP para la llave pública). Las llaves de
# cada copia son nuevas y al azar, y solo existen en memoria durante el proceso.
set -euo pipefail
ENTRADA="$1"; PUBLICA="$2"; SALIDA="$3"
mkdir -p "$SALIDA"
KEY=$(openssl rand -hex 32); MACKEY=$(openssl rand -hex 32); IV=$(openssl rand -hex 16)
[ -n "${GITHUB_ACTIONS:-}" ] && { echo "::add-mask::$KEY"; echo "::add-mask::$MACKEY"; echo "::add-mask::$IV"; }
openssl enc -aes-256-cbc -K "$KEY" -iv "$IV" -in "$ENTRADA" -out "$SALIDA/copia.enc"
openssl dgst -sha256 -hmac "$MACKEY" -r "$SALIDA/copia.enc" | cut -d' ' -f1 > "$SALIDA/copia.mac"
printf '%s\n%s\n%s\n' "$KEY" "$MACKEY" "$IV" | openssl pkeyutl -encrypt -pubin -inkey "$PUBLICA" -pkeyopt rsa_padding_mode:oaep -out "$SALIDA/clave.bin"
echo "Copia cifrada: $(wc -c < "$SALIDA/copia.enc") bytes."
