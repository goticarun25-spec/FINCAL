# Copias de seguridad de FINCAL (paso 10.1, E38 y E39)

Cada domingo a las 3 a. m. (hora de Lima) GitHub exporta la base de Supabase, comprueba que la
copia se puede restaurar (la carga en un Supabase vacío y compara las filas de cada tabla), la
cifra con **tu llave pública** y la guarda como archivo privado del repositorio. GitHub la borra
a los 30 días. Nadie puede abrir una copia sin **tu llave privada**: ni GitHub ni Claude.

## Crear tu llave (una sola vez, en tu Mac)

1. Abre **Terminal** (Aplicaciones → Utilidades → Terminal).
2. Copia y pega estas líneas, una por una, y presiona Enter después de cada una:

   ```
   cd ~/Documents
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -aes-256-cbc -out fincal-copias-privada.pem
   ```

   Te pedirá una **contraseña** dos veces (no se ve mientras escribes). Elige una larga y guárdala
   en tu gestor de contraseñas. Sin ella, la llave privada no sirve.

3. Crea la llave pública y cópiala:

   ```
   openssl pkey -in fincal-copias-privada.pem -pubout -out fincal-copias-publica.pem
   openssl pkey -pubin -in fincal-copias-publica.pem -outform DER | base64 | tr -d "\n" | pbcopy
   ```

   (Te vuelve a pedir la contraseña.) La llave pública ya quedó copiada: no es secreta.

4. En GitHub: tu repositorio **FINCAL** → **Settings** → **Secrets and variables** → **Actions** →
   pestaña **Variables** → **New repository variable**:
   - **Name:** `COPIAS_LLAVE_PUBLICA`
   - **Value:** pega (Cmd + V). Es una sola línea larga de letras y números (empieza con `MIIC`).
   - **Add variable**.

5. **Guarda bien `fincal-copias-privada.pem`** (está en tu carpeta Documentos): una copia en tu
   gestor de contraseñas o en una memoria USB guardada en casa. Si la pierdes, las copias ya
   hechas no se pueden abrir (las siguientes sí, con una llave nueva). Nunca la subas a GitHub ni
   la pegues en el chat.

## Abrir una copia

1. GitHub → **Actions** → **Copia semanal de la base** → la ejecución que quieras → abajo, en
   **Artifacts**, descarga `fincal-copia-AAAA-MM-DD` y descomprímelo (doble clic).
2. En Terminal:

   ```
   bash ~/Downloads/fincal-copia-AAAA-MM-DD/abrir-copia.sh ~/Downloads/fincal-copia-AAAA-MM-DD ~/Documents/fincal-copias-privada.pem
   ```

   Pide la contraseña de tu llave, comprueba que la copia no fue alterada y deja los archivos en
   la carpeta `abierta`: `roles.sql`, `schema.sql`, `data.sql` y `filas.txt` (cuántas filas tenía
   cada tabla).

## Si algún día hay que restaurar

Avísale a Claude: se restaura en un proyecto de Supabase nuevo con las migraciones del repositorio
y después `data.sql`, y se comprueba con `filas.txt`. No restaures encima del proyecto en uso.
