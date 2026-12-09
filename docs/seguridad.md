# Revisión de seguridad de FINCAL (paso 10.3, E42)

Revisión propia, documentada y con pruebas automáticas que se repiten en cada cambio. No reemplaza
una auditoría externa profesional, que se recomienda antes del lanzamiento público.

## Lo que se comprueba en cada cambio (CI)

| Área | Comprobación | Dónde |
|---|---|---|
| Aislamiento entre personas | Toda tabla de `public` tiene RLS; pruebas de aislamiento tabla por tabla; por la API, otra persona no lee ni cambia cuentas ajenas y sin sesión no se lee nada | `supabase/tests/10_aislamiento.sql`, `60_seguridad.sql`, `e2e-integral` |
| Funciones con privilegios | Toda función SECURITY DEFINER fija su `search_path`; anon no escribe en tablas sin RLS | `60_seguridad.sql` |
| Funciones del servidor | Sin sesión, `delete-account` y `push-test` rechazan; `sesion-nativa` rechaza códigos inválidos; `push-daily` exige su secreto; eliminar la cuenta exige identidad confirmada en 10 minutos | `e2e-integral`, `_shared/*.test.ts` |
| Página web | CSP sin `eval` ni objetos, solo scripts propios y Turnstile; recorrer la app no produce violaciones | `vite.config.ts`, `e2e/seguridad.spec.ts` |
| Encabezados | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; HTTPS obligatorio por el dominio `.dev` | `apps/app/public/_headers` |
| Secretos | Ninguna llave de Supabase, Google, Turnstile ni llave privada en el repositorio | `scripts/buscar-secretos.sh` |
| Dependencias | `npm audit` sin fallas altas ni críticas en lo que llega a la app; Dependabot propone actualizaciones cada semana | CI, `.github/dependabot.yml` |
| Copias | Cifradas con la llave de Carlos, probadas al restaurar, borradas a los 30 días | `copia-semanal.yml` |

## Medidas ya en la app

- Contraseñas de 10 caracteres o más, revisadas contra filtraciones conocidas sin enviarlas (E4);
  verificación de Cloudflare Turnstile en registro y entrada; doble factor opcional.
- App nativa: inicio de sesión en el navegador con PKCE (E37), base SQLite cifrada con la clave en
  el llavero (E34) y desbloqueo con biometría opcional.
- Avisos sin montos; registros del servidor sin nombres, montos ni correos.
- Eliminar la cuenta borra todo en cascada y cierra los otros dispositivos.

## Riesgos conocidos y recomendaciones

| Riesgo | Nivel | Qué hacer |
|---|---|---|
| En la web, la base local (IndexedDB) no está cifrada: quien use el mismo perfil del navegador podría verla | Medio | Cerrar sesión en computadores compartidos (borra la base local); se dice en la política de privacidad |
| `push-test` no tiene límite de intentos (solo envía a los dispositivos de la propia persona) | Bajo | Límite por persona si se abre al público |
| Revisar en el panel de Supabase los límites de intentos de Auth, la duración de las sesiones y los dominios de redirección | Medio | Lista en el paso 10.9 |
| Sin auditoría externa | Medio | Contratar una prueba de intrusión antes del lanzamiento público (etapa C) |
