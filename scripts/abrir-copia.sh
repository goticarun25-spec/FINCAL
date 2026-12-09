#!/usr/bin/env bash
# Abre una copia de FINCAL en tu Mac (paso 10.1). Usa solo OpenSSL, que ya viene en macOS.
#
#   bash abrir-copia.sh <carpeta-de-la-copia> <tu-llave-privada.pem>
#
# Te pide la contraseña de tu llave privada. Comprueba que la copia no fue alterada antes de
# abrirla y deja la copia abierta en <carpeta>/abierta/.
set -euo pipefail
CARPETA="$1"; PRIVADA="$2"
LLAVES=$(openssl pkeyutl -decrypt -inkey "$PRIVADA" -pkeyopt rsa_padding_mode:oaep -in "$CARPETA/clave.bin")
KEY=$(echo "$LLAVES" | sed -n 1p); MACKEY=$(echo "$LLAVES" | sed -n 2p); IV=$(echo "$LLAVES" | sed -n 3p)
MAC=$(openssl dgst -sha256 -mac HMAC -macopt "hexkey:$MACKEY" -r "$CARPETA/copia.enc" | cut -d' ' -f1)
if [ "$MAC" != "$(cat "$CARPETA/copia.mac")" ]; then echo "La copia fue alterada o está incompleta: no se abre."; exit 1; fi
mkdir -p "$CARPETA/abierta"
openssl enc -d -aes-256-cbc -K "$KEY" -iv "$IV" -in "$CARPETA/copia.enc" | tar -xz -C "$CARPETA/abierta"
echo "Listo: la copia está en $CARPETA/abierta/"
