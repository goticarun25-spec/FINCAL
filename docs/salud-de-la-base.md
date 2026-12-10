# Salud de la base y lista de lanzamiento familiar (paso 10.9)

FINCAL corre en el plan gratuito de Supabase y de Cloudflare. Esta guía dice qué vigilar para que
siga gratis y funcionando, y qué revisar una vez en los paneles.

## Lo que se revisa solo

El flujo **Salud de la base** (GitHub → Actions) corre cada 2 días:

- **Mantiene activo el proyecto.** El plan gratuito de Supabase pausa los proyectos con poca
  actividad durante una semana. Si igual se pausara, Supabase te avisa por correo una semana antes;
  para reactivarlo: <https://supabase.com/dashboard> → el proyecto → **Resume project**.
- **Tamaño de la base.** El plan gratuito permite 500 MB. Las pruebas de carga midieron unos 62 KB
  por persona, así que la familia usa una fracción mínima. Si pasa de 400 MB, el flujo falla y
  GitHub te manda un correo.
- **Registros de sincronización (`sync_ops`).** Crecen con cada cambio. Con uso familiar no es un
  problema; si algún día la tabla aparece entre las más grandes del resumen, se agrega una limpieza.
- **Reportes nuevos** de «Reportar un problema» (cómo leerlos: `docs/reportes.md`).

El resumen de cada revisión está en **Actions → Salud de la base →** la última ejecución.

## Revisar una vez en Supabase (en inglés)

Entra a <https://supabase.com/dashboard> y abre el proyecto de FINCAL.

1. **Authentication → URL Configuration**
   - **Site URL:** `https://fincal.fincal-appcarunder.workers.dev`
   - **Redirect URLs:** debe estar `https://fincal.fincal-appcarunder.workers.dev/**`. La app
     nativa entra por esa misma página web, así que no necesita otra. Borra las direcciones de
     vista previa o de `localhost` que ya no uses.
2. **Authentication → Rate Limits:** deja los valores por defecto. Protegen contra robots que
   intenten crear cuentas o adivinar contraseñas.
3. **Authentication → Sign In / Providers → Email:** «Confirm email» activado.
4. **Settings → Usage** (o **Organization → Usage**): todo debe estar muy por debajo del límite
   gratuito (base 500 MB, 5 GB de transferencia al mes, 50 000 personas activas al mes).

## Lista de lanzamiento familiar

- [x] Copia semanal cifrada y probada (paso 10.1).
- [x] Pruebas integrales, de seguridad y de carga en cada cambio (pasos 10.2 a 10.4).
- [x] Política de privacidad y términos públicos (paso 10.5).
- [x] «Reportar un problema» y lista de pruebas de la beta (paso 10.6).
- [x] Proyecto activo y tamaño vigilado (este paso).
- [ ] Revisar los paneles de Supabase (sección anterior).
- [ ] Probar la app instalada en Android y en iPhone.
- [ ] Beta familiar de dos semanas y corrección de lo reportado.

## Decisiones para uso familiar

- **Sin tiendas.** No se publica en Google Play (US$25) ni en la App Store (US$99 al año): la app
  web instalada funciona en los dos teléfonos.
- **Sin abogado.** La Ley N.º 29733 no se aplica a bancos de datos de personas naturales para fines
  de su vida privada o familiar.
- **Sin auditoría de seguridad externa.** Las pruebas automáticas de seguridad cubren el uso
  familiar. Se reconsideraría antes de abrir FINCAL al público.
- **«Enviar un aviso de prueba» sin límite de uso:** solo envía avisos a los dispositivos de quien
  lo pide, así que no se puede usar para molestar a otros.
