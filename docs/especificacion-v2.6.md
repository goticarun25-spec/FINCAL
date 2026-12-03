# FINCAL — Especificación de la Fase 1 · versión 2.6

Dec 3, 2026 · @carlos

Esta es la versión 2.6 de la especificación de FINCAL, la que cierra la Fase 1. Parte de la versión 2.3, aprobada formalmente el 3 de diciembre de 2026, e incorpora las decisiones A1–A5, B1–B3 y E1–E3 y las correcciones de dos auditorías, con reglas, fórmulas, ejemplos y pruebas. Todavía no se ha escrito código.

FINCAL es **una sola app React + TypeScript** que funciona en navegador (PWA), Android e iOS gracias a Capacitor. **Supabase** es la nube compartida por todos los usuarios, y cada usuario solo puede ver su propia información (protegida por RLS). Cada dispositivo guarda una **base local** y trabaja primero con ella. El **motor financiero** es un paquete puro que calcula todo en unidades monetarias menores.

## Las seis preguntas que FINCAL debe responder

El calendario es el centro de la app. Cada pregunta tiene una pantalla y una regla del motor que la responde.

| Pregunta del usuario | Dónde se ve | Regla |
| --- | --- | --- |
| ¿Cuánto dinero tengo realmente? | Inicio: saldo real y deuda de tarjetas, por separado | R1, R7 |
| ¿Cuánto tengo comprometido? | Barra del disponible en Inicio | R5 |
| ¿Cuánto puedo gastar hoy? | Tarjeta "Puedes gastar hoy" | R6 |
| ¿Qué pagos se acercan? | Calendario y "Próximos pagos" | R2, R8 |
| ¿Cómo evolucionará mi saldo? | Saldo diario en el calendario y gráfico de Inicio | R3 |
| ¿Conviene gastar ahora o esperar? | Simulador: "¿cuándo podría?" | R12 |

## Registro de decisiones aprobadas

| # | Decisión | Qué quedó definido |
| --- | --- | --- |
| D1 | Tipo y estado separados | Tipo: ingreso o gasto. Estado: previsto, pendiente, realizado o cancelado. "Pagado" y "Cobrado" son solo etiquetas de *realizado*. |
| D2 | Disponible para gastar | Solo cuenta dinero realmente recibido. Se descuentan los compromisos próximos (incluidas las tarjetas) y la reserva, y se avisa de los déficits futuros. |
| D3 | Importes | Enteros en unidades menores, siempre con su moneda; la escala decimal sale de la tabla `currencies`. |
| D4 | Sincronización propia | Registro local, cola persistente, sincronización automática, ids únicos, sin duplicados, control de conflictos, reintentos. Nada se pierde si se cierra la app o se reinicia el dispositivo (sección 7). |
| D5 | Ingresos atrasados | Salen de la proyección y generan una alerta con tres acciones: reprogramar, cancelar o confirmar que se recibió. |
| D6 | Orden de fases | Motor financiero y backend antes que las pantallas (sección 8). |
| D7 | Reserva de seguridad | Dos modalidades: monto fijo (la predeterminada) o porcentaje de los ingresos confirmados. El usuario la cambia cuando quiera y nunca se mezcla con el disponible (R4). |
| D8 | Tarjetas de crédito | Módulo opcional en la v1, desactivado por defecto. FINCAL funciona completo sin registrar ninguna tarjeta. Al desactivarlo no se borra nada y las deudas pendientes siguen en las proyecciones (R7–R9). |
| D9 | Aplicación pública multiusuario | Registro abierto, datos aislados por usuario, recuperación de cuenta, exportación y eliminación de datos, lista para crecer (sección 1). Decisión definitiva. |
| D10 | Registro mínimo de tarjetas | Solo nombre personalizado, deuda actual (puede ser 0) y moneda. Límite, día de cierre y día de pago son opcionales. Nunca se piden número, CVV, credenciales bancarias, fotografías ni datos sensibles del titular. **Condición:** el filtro de 12 o más dígitos es solo preventivo; nombres, saldos, deudas y movimientos se protegen como datos financieros personales (sección 1, "Protección de los datos financieros"). |
| P1 | Base del porcentaje de reserva | Ingresos realizados del **mes anterior completo**. Sin un mes completo, la reserva se marca "provisional" y usa solo los ingresos realmente recibidos en el mes en curso. Nunca se inventan ni se estiman ingresos (R4). |
| P5 | Intereses y comisiones | FINCAL no los calcula ni los estima. Se registran como gastos reales en la categoría "Intereses y comisiones" o se incluyen al actualizar la deuda. |
| P6 | Una moneda por tarjeta | Una tarjeta bimoneda se registra como dos tarjetas. Nunca se suman deudas ni límites de monedas distintas sin conversión explícita (R7, R15). |
| P7 | Inicio de sesión | Correo y contraseña con verificación de correo, Google y Apple. Doble factor opcional. |
| P8 | Tarjeta sin día de pago | Se reserva la deuda completa, mostrada como "deuda sin fecha de vencimiento conocida", nunca como un pago en una fecha inventada. Al registrar la fecha, las proyecciones se recalculan sin duplicar la reserva (R5, R8). |
| P9 | Ajuste manual de deuda | Ajuste independiente con historial: fecha, deuda anterior, deuda nueva, diferencia y motivo opcional. No es gasto ni ingreso, no altera Análisis y se consulta en el apartado "Ajustes de tarjetas" (R7). |
| Q1 | Modelo de negocio | Gratuita, sin publicidad y sin plan de pago. Solo se evaluará un plan de pago en el futuro si muchas personas la usan. |
| Q2 | Responsable | Persona natural, con DNI (y RUC 10 si algún trámite lo pide). Las cuentas de desarrollador de Google y Apple, individuales, se abren solo al publicar en tiendas (sección 8, etapas C y D). |
| Q3 | Servidores y costo | Etapa gratuita con Supabase Free y Cloudflare Pages Free (costo US$ 0). Región de Supabase más cercana a Perú, con revisión legal antes del lanzamiento público. Solo se pasa a un plan de pago cuando el uso lo exija. |
| Q4 | Idioma | Solo español (Perú), con los textos preparados para traducirse más adelante. |
| P2 | Compra con tarjeta | El gasto se registra en la fecha de compra. El dinero sale de la cuenta solo al pagar la tarjeta, y ese pago es una transferencia, no un gasto (R9). |
| P3 | Compras en cuotas | En Análisis, la compra aparece completa en su fecha. El calendario y el disponible usan la fecha de cada cuota (R8). Requiere que la tarjeta tenga al menos el día de pago. |
| P4 | Cuánto reservar por tarjeta | Por defecto, el pago total de lo que vence. Por tarjeta se puede elegir un monto fijo o el mínimo anotado, con aviso de posibles intereses (R9). |
| A1 | Disponible hasta el próximo sueldo | El horizonte del disponible termina antes del próximo ingreso principal, sin sumarlo al dinero real. Si el sueldo no llega, alerta, recálculo y lista de pagos sin cubrir. Se sigue proyectando todo (R5, R6). |
| A2 | Conciliación de cuentas | Diferencias como ajustes independientes con historial (saldo anterior, conciliado, diferencia, fecha, motivo). No son ingresos ni gastos y nunca modifican movimientos en silencio (R17). |
| A3 | Reserva sin gratificación ni CTS | Base: ingresos ordinarios recibidos del mes anterior completo. Gratificación, CTS, bonos y utilidades se excluyen por su categoría (R4). |
| A4 | Saldo proyectado único | Saldo proyectado confirmado = saldo real + ingresos futuros confirmados − obligaciones previstas hasta la fecha. Una sola fórmula en toda la app (R3). |
| A5 | Préstamos y disposiciones | El capital recibido nunca es ingreso. La devolución de capital no es gasto; intereses y comisiones sí. Capital, intereses y comisiones se ven por separado (R7, R16). |
| B1 | Límite de los 92 días | El disponible es el menor entre la cifra de A1 y el margen del saldo proyectado confirmado en los próximos 92 días. Los ingresos confirmados solo pueden bajarlo (R6). |
| B2 | Diferencias de conciliación visibles | Análisis las muestra junto a los gastos, sin sumarlas (R14). |
| B3 | Día de pago | Hasta confirmar que llegó el sueldo, el horizonte no avanza al siguiente sueldo (R5). |

## Estado de la Fase 1

Al 3 de diciembre de 2026 no queda ninguna decisión pendiente: D1–D10, P1–P9 y Q1–Q4 están aprobadas. La especificación queda cerrada como versión 2.3, tras una revisión de coherencia que encontró y corrigió nueve puntos.

| Entregable de la Fase 1 | Estado | Dónde |
| --- | --- | --- |
| Especificación funcional, reglas financieras y arquitectura | Aprobada | Secciones 1 a 9 |
| Revisión de coherencia de las reglas de tarjetas | Hecha: 9 correcciones | "Revisión de coherencia", abajo |
| Tokens de diseño | Listos | Sección 4 |
| Requisitos legales por etapa | Listos | Sección 1 |
| Casos de prueba del motor y del backend | Listos | Sección 8 |
| Maquetas de Inicio, Calendario, formulario y Tarjetas | Propuesta: hacerlas al inicio de la fase 4 | Sección 8 |

**Fase 1 aprobada formalmente el 3 de diciembre de 2026:**

1. La especificación en su versión 2.3.
2. Las correcciones de coherencia C1–C9.
3. Hacer las maquetas al inicio de la fase 4. Las fases 2 y 3 (motor y backend) no tienen pantallas, así que las maquetas no las afectan, y se aprueban antes de programar cualquier pantalla, como pide D6.

Dos auditorías dieron lugar a las versiones 2.4 (A1–A5) y 2.5 (B1–B3), aprobadas el 3 de diciembre de 2026. Una tercera auditoría de la versión 2.5 no encontró hallazgos altos ni medios (ver el documento de auditoría). La especificación está lista para la fase 2, que empieza con tu confirmación.

## Revisión de coherencia (P2–P4, D10, P8, P9, R8 y R9)

Se revisaron las reglas de tarjetas contra todas las decisiones aprobadas. P2 y D10 no presentaban contradicciones. Estos nueve puntos se corrigieron en el texto:

| # | Entre | Problema encontrado | Corrección aplicada |
| --- | --- | --- | --- |
| C1 | P8 y R7 | R7 decía que solo los pagos previstos reducen el disponible, pero P8 también reserva la deuda sin fecha. | R7 nombra ambos y aclara que cada importe se descuenta una sola vez. |
| C2 | P8 y R8 | La fila "solo nombre y deuda" hablaba de "un único pago", lo que sugiere un pago programado. | Ahora dice "sin fecha asignada". |
| C3 | P8 y R5 | El horizonte usaba el "ciclo abierto", que no existe en tarjetas sin día de cierre. | Usa el próximo vencimiento de cada tarjeta con día de pago. |
| C4 | P9 y R8 | Había dos formas de corregir la deuda (el ajuste y la "cifra del banco"), y la misma diferencia podía aplicarse dos veces. Tampoco se definía a qué vencimiento iba un ajuste. | Toda corrección es un ajuste. Se elimina `bank_total_minor` y se añade `statement_id` al ajuste. Un ajuste va al estado cerrado pendiente más antiguo o, si no hay ninguno, al ciclo abierto. |
| C5 | P3 y R14 | R14 y la fase 8 ofrecían una vista "por fecha de pago", que era justamente la alternativa que P3 descartó. | Se elimina. |
| C6 | P5 y R9 | No estaba definido dónde se cuenta el interés de una compra en cuotas con intereses. | La diferencia T − P, anotada por el usuario, es un gasto de "Intereses y comisiones" en la fecha de compra. FINCAL no la calcula. |
| C7 | P4 y R9 | Con la política "mínimo" y sin mínimo anotado, no había regla. | Se reserva el total. |
| C8 | P6 y R9 | Una tarjeta en USD sin cuentas en USD habría obligado a convertir sin tasa. | Faltante en USD, sin conversión automática. |
| C9 | D10 y R12 | El simulador exigía crédito disponible también a tarjetas sin límite. | Solo se exige si hay límite. Sin día de pago, la compra simulada se suma a la deuda sin fecha. |

Se añadieron pruebas para C4, C6, C8 y P8 en la sección 8.

Cambios frente a la v1: se actualizan todas las secciones; aparecen las reglas R4 (reserva), R7–R9 (tarjetas), R12 ("¿cuándo podría?") y R15 (monedas), y una fase nueva dedicada a tarjetas. Revisión 2.1: tarjetas con registro mínimo y sin datos sensibles. Revisión 2.2: aprobadas D10, P1 y P5–P9 con sus condiciones, y protección de los datos financieros. Revisión 2.3: aprobadas P2–P4 y Q1–Q4, etapas de lanzamiento gratuitas, revisión de coherencia C1–C9, tokens de diseño y lista de requisitos legales; especificación cerrada. Versión 2.4: decisiones A1–A5, motor reescrito (R1–R17), invariantes contables, préstamos, conciliación de cuentas y pruebas T1–T31. Versión 2.5: B1 (límite de 92 días del disponible), B2 (diferencias de conciliación visibles), B3 (día de pago), N3, N5, N6 y pruebas T32–T40. Revisión 2.6 (auditoría de aceptación de la fase 2, 3 dic 2026): E1, aviso anticipado del ingreso principal; E2, "¿cuándo podría?" con deuda sin fecha; E3, el módulo de tarjetas nunca archiva tarjetas.

## 1. Arquitectura técnica

Un único código web se empaqueta para tres destinos. La interfaz nunca habla directo con Supabase: lee y escribe en la base local, y un servicio de sincronización mueve los cambios a la nube.

### Capas

1. **Interfaz** (React): pantallas y componentes. Solo muestra datos y dispara acciones.
2. **Casos de uso** (hooks y servicios): "registrar gasto", "pausar recurrencia", "simular compra". Validan con esquemas y llaman al repositorio.
3. **Motor financiero** (`packages/engine`): funciones puras. Recibe cuentas, movimientos, reglas y configuración; devuelve saldos, proyecciones y alertas. Sin React, sin red, sin base de datos.
4. **Repositorio local**: base en el dispositivo (IndexedDB en web; SQLite cifrado en Android/iOS). Es la fuente de verdad inmediata.
5. **Sincronización**: cola de cambios pendientes, envío a Supabase, descarga de cambios de otros dispositivos.
6. **Nube** (Supabase): PostgreSQL con RLS, Auth, Edge Functions (generación de recurrencias cuando el usuario sincroniza, notificaciones push, exportación y borrado de cuenta).

### Organización del repositorio

Monorepo con pnpm workspaces:

```
fincal/
  apps/app/            React + Vite; se compila a PWA y la usa Capacitor
    android/ ios/      proyectos nativos generados por Capacitor
  packages/engine/     motor financiero puro + pruebas
  packages/domain/     tipos, enums, esquemas de validación, Money
  packages/data/       repositorio local, cola de sincronización, cliente Supabase
  packages/ui/         sistema de diseño: tokens, componentes base
  supabase/            migraciones SQL, políticas RLS, Edge Functions, seeds de demo
```

### Stack y versiones (revisado el 3 de diciembre de 2026)

| Pieza | Versión propuesta | Nota |
| --- | --- | --- |
| React + TypeScript | React 19, TS 5.x | Confirmar versiones exactas al crear el proyecto. |
| Vite | Última estable | Bundler para web y para Capacitor. |
| Tailwind CSS | 4.x (actual 4.3) | Configuración en CSS con `@theme`; ahí van los tokens de color de FINCAL. |
| FullCalendar | 7.x (actual 7.1.3) | La v7 trae React nativo, temas y compatibilidad con Tailwind. Las vistas mes/semana/día/agenda son gratuitas. |
| Recharts | Última estable | Gráficos de saldo y análisis. |
| Capacitor | 8.x (actual 8.5) | Usar Swift Package Manager en iOS: CocoaPods trunk quedó en solo lectura el 2 dic 2026. |
| Supabase | supabase-js 2.x, Postgres 15+ | Auth, RLS, Edge Functions, cron. |
| Pruebas | Vitest + Playwright | Unitarias del motor; extremo a extremo de flujos. |

Fuentes: [Capacitor 8.5](https://ionic.io/blog/capacitor-8-5-released), [CocoaPods solo lectura](https://ionic.io/blog/?p=6904), [FullCalendar v7](https://fullcalendar.io/docs/upgrading-from-v6), [FullCalendar 7.1.3](https://fullcalendar.io/docs/third-party), [Tailwind v4.3](https://tailwindcss.com/blog/tailwindcss-v4-3).

&#91;embedded content: arquitectura de FINCAL · 3 destinos, 6 capas\]

Las acciones bajan de la interfaz al repositorio local; el motor solo recibe datos y devuelve cifras; la sincronización es la única pieza que habla con Supabase.

### Arquitectura multiusuario (D9)

Todos los usuarios comparten una sola base de datos, pero cada fila lleva el `user_id` de su dueño y PostgreSQL bloquea el acceso a filas ajenas mediante RLS. No hay una base por usuario: es más barato, se actualiza una sola vez y escala a miles de usuarios con índices adecuados.

**Identidad y acceso**

- Registro con correo y contraseña (verificación de correo obligatoria, contraseña de 10 caracteres como mínimo y comprobación contra contraseñas filtradas), además de Google y Apple (P7).
- Doble factor opcional con app autenticadora (TOTP).
- Recuperación de cuenta mediante un enlace de un solo uso enviado al correo. Cambio de correo con confirmación en ambas direcciones.
- Sesiones con token de acceso de corta duración y token de renovación rotativo. En móvil, los tokens se guardan en Keychain o Keystore, nunca en texto plano.
- CAPTCHA en el registro y límites de intentos para frenar registros automatizados y ataques de fuerza bruta.

**Aislamiento de datos**

- La app solo usa la llave pública (`anon`) y el token del usuario. La llave de servicio vive únicamente en Edge Functions de mantenimiento (borrado de cuentas, avisos programados), y cada uso queda registrado.
- Las políticas RLS usan `(select auth.uid())`, la forma que Supabase recomienda para que la regla se evalúe una sola vez por consulta y no fila por fila.
- Triggers verifican que las referencias entre tablas (cuenta, tarjeta, categoría) pertenezcan al mismo usuario.
- El acceso administrativo a la base se limita al mantenimiento, con doble factor y registro de cada acceso. Es un compromiso operativo, no una imposibilidad técnica, y así se dirá en la política de privacidad (M7). El soporte trabaja con datos de diagnóstico, sin cifras. FINCAL no pide ni guarda datos de tarjetas (número, CVV, banco, titular), credenciales bancarias ni fotografías (D10).
- El diagnóstico de errores (por ejemplo, Sentry) se configura para eliminar importes, descripciones y correos antes de enviar cualquier reporte.

**Ciclo de vida del usuario**

1. Al registrarse, un trigger crea su perfil y su configuración con valores por defecto: PEN, `America/Lima`, reserva fija de S/ 0 y tarjetas desactivadas.
2. **Exportación**: desde Ajustes, una Edge Function genera un archivo ZIP con JSON y CSV de todas sus tablas. El enlace de descarga caduca en 24 horas.
3. **Eliminación de la cuenta** desde la propia app, como exige Apple para aplicaciones con registro: la cuenta queda bloqueada en el acto, los datos se borran en cascada y las copias de seguridad los descartan al vencer su plazo de retención.

**Escalabilidad y costo**

- Índices compuestos que empiezan por `user_id` en todas las tablas grandes.
- La sincronización solo transmite cambios (deltas), no tablas completas.
- Las recurrencias se generan cuando el usuario abre la app o sincroniza, no con un proceso diario que recorra a todos los usuarios. El único proceso programado (avisos push) trabaja por lotes.
- Límites por usuario (por ejemplo, 50 cuentas y 20 tarjetas) para evitar abusos.
- Etapa gratuita: desarrollo en local con Supabase CLI y un solo proyecto en la nube (el plan gratuito permite 2 proyectos activos). Con un plan de pago: tres proyectos separados (desarrollo, pruebas y producción). Siempre con migraciones SQL versionadas y aplicadas por CI.

**Cumplimiento legal en Perú**

Al ser pública, FINCAL trata datos personales de terceros y le aplica la Ley N.º 29733. Su nuevo reglamento (D.S. 016-2024-JUS) [entró en vigor a fines de marzo de 2025](https://www.cuatrecasas.com/es/latam/propiedad-intelectual/art/nuevo-reglamento-ley-de-proteccion-datos-personales) e incluye [nuevas obligaciones ante incidentes de seguridad](https://www.garrigues.com/es_ES/noticia/peru-publica-nuevo-reglamento-ley-proteccion-datos-personales). Antes de publicar se necesitan: política de privacidad, términos de uso, consentimiento explícito en el registro, un procedimiento para incidentes y la revisión de un abogado sobre la inscripción del banco de datos y el uso de servidores fuera del Perú.

### Protección de los datos financieros (condición de D10)

No pedir datos de tarjetas reduce el riesgo, pero no lo elimina. Los nombres de cuentas y tarjetas, los saldos, las deudas, los movimientos, las categorías y las notas son **datos personales de carácter financiero** y se protegen como tales. El rechazo de secuencias de 12 o más dígitos es solo una medida preventiva, no una garantía de seguridad.

| Ámbito | Medidas |
| --- | --- |
| Minimización | Solo se piden los datos que el motor necesita. Nombres y notas son libres pero limitados de longitud, y la app recuerda no escribir datos bancarios. |
| Cifrado | HTTPS (TLS 1.2 o superior) en toda comunicación. Cifrado en reposo del proveedor en la base y en las copias de seguridad, verificado con su documentación de seguridad antes de lanzar. En móvil, SQLite cifrado con llave en Keychain o Keystore. |
| Acceso restringido | Cada usuario solo accede a sus filas (RLS). El equipo de FINCAL solo accede a datos financieros para mantenimiento autorizado, y cada acceso queda registrado (M7). La llave de servicio se limita a funciones de mantenimiento auditadas. Las cuentas administrativas del equipo usan doble factor obligatorio y mínimo privilegio. |
| Registros y diagnóstico | Los logs y reportes de errores no contienen importes, nombres, notas ni correos. Los accesos administrativos quedan registrados. |
| Dispositivo | Bloqueo opcional con PIN o biometría; la sesión se cierra por inactividad si el usuario lo configura; la base local se borra al cerrar sesión; las notificaciones pueden ocultar importes. En la web se advierte que el navegador no cifra los datos locales. |
| Derechos del titular | Acceso y portabilidad (exportación), rectificación (edición), cancelación (eliminación de cuenta) y oposición, con un canal de contacto en la política de privacidad. |
| Retención | Los datos se conservan mientras la cuenta esté activa. Tras su eliminación, se purgan de la base de inmediato y de las copias al vencer su plazo, que se indicará en la política de privacidad. |
| Incidentes | Un procedimiento escrito para detectar, contener, notificar (a la autoridad y a los afectados, en los plazos que fije la normativa) y documentar cualquier incidente. |
| Terceros | Solo los proveedores necesarios para operar (base de datos, correo, notificaciones, errores), listados en la política de privacidad. Ningún dato financiero se comparte con fines comerciales. |
| Verificación | Pruebas automáticas de RLS en cada cambio, revisión de seguridad y prueba de intrusión antes del lanzamiento, y revisión legal del cumplimiento de la Ley 29733 y su reglamento. |

Se evaluó cifrar campo por campo los nombres y las notas dentro de la base. No se propone para la v1, porque impide buscar y filtrar en el servidor, y RLS junto con el cifrado en reposo cubren el riesgo principal. Se volverá a evaluar en la revisión de seguridad previa al lanzamiento.

### Requisitos legales por etapa

La prueba familiar ya maneja datos reales de otras personas, así que tiene requisitos propios. Son más simples que los del lanzamiento público, pero no inexistentes.

| Requisito | Etapa B: familia | Lanzamiento público |
| --- | --- | --- |
| Política de privacidad | Versión breve en español: qué datos se guardan, para qué, dónde y cómo borrarlos | Versión completa revisada por un abogado, publicada en una URL pública (las tiendas la exigen) |
| Términos de uso | "Términos de prueba": app en desarrollo, sin garantía, no es asesoría financiera | Términos completos revisados por un abogado |
| Consentimiento | Casilla explícita en el registro, con fecha y versión guardadas | Igual, y se vuelve a pedir cuando cambie la política |
| Edad mínima | 18 años | 18 años |
| Derechos del titular | Exportar y eliminar desde Ajustes; también por solicitud directa | Exportar y eliminar desde la app, y un canal de contacto en la política |
| Proveedores | Lista en la política: Supabase, Cloudflare, Google y Apple (inicio de sesión) | Lista actualizada, con los países donde se guardan los datos |
| Incidentes de seguridad | Procedimiento básico escrito: detectar, contener y avisar a los afectados | Procedimiento completo, con las notificaciones que exige el reglamento de la Ley 29733 |
| Banco de datos y transferencia internacional | No aplica todavía; anotar dónde se alojan los datos | Revisión de un abogado sobre la inscripción del banco de datos y el uso de servidores fuera del Perú |
| Oficial de datos personales | No aplica | Que un abogado evalúe si es obligatorio en tu caso |
| Aviso en la app | "FINCAL no es asesoría financiera" en el primer uso y en el simulador | Igual |

## 2. Mapa de módulos

Son 16 módulos. Los cinco primeros son las secciones visibles; Tarjetas solo aparece si el usuario lo activa; el resto son servicios que alimentan a los demás. Ningún módulo de interfaz calcula saldos: todos le piden el resultado al motor.

| Módulo | Qué hace | Depende de |
| --- | --- | --- |
| **Inicio** | Saldo real, deudas de tarjetas y préstamos (si existen), disponible para gastar, comprometido, reserva, ingresos y gastos del mes, saldo proyectado a fin de mes, próximos pagos y cobros, alertas, gráfico de evolución (de una semana a un año). | Motor, Cuentas, Tarjetas |
| **Calendario** | Centro de la app. Vistas mes, semana, día y agenda; indicadores y saldo proyectado de cada día; panel del día; crear, editar y arrastrar para reprogramar. Incluye cierres y vencimientos de tarjetas. | Motor, Movimientos, Recurrencias, Tarjetas |
| **Movimientos** | Lista filtrable; alta, edición, duplicado, cancelación; marcar como pagado o cobrado con su fecha real. Se puede elegir el medio de pago: cuenta o tarjeta. | Cuentas, Categorías, Tarjetas |
| **Recurrentes** | Reglas periódicas, cobradas a una cuenta o a una tarjeta: crear, pausar, reactivar, cancelar, cambiar importe, editar una ocurrencia o todas las siguientes. | Movimientos, Recordatorios |
| **Análisis** | Ingresos y gastos por mes, gastos por categoría (compras con tarjeta incluidas una sola vez), evolución, comparación de periodos, % de ingresos comprometido, ahorro estimado, gastos extraordinarios. | Motor, Movimientos |
| **Tarjetas de crédito** (opcional) | Varias tarjetas registradas solo con nombre, deuda y moneda. Deuda individual y consolidada, compras, pagos, actualización manual de la deuda. Si se configuran: crédito disponible, fechas de cierre y de pago, cuotas y estados de cuenta. | Motor, Cuentas, Monedas |
| Cuentas | Cuentas con moneda, saldo inicial fechado, si cuentan para el disponible; transferencias entre ellas; conciliación con el banco o el efectivo contado (A2); préstamos y su capital pendiente (A5). | Monedas |
| Categorías | Categorías del sistema y personales, con icono y color. Incluye "Intereses y comisiones". | — |
| Simulador | Compra hipotética: antes y después, y desde qué fecha podrías hacerla sin bajar de la reserva. No guarda nada. | Motor |
| Alertas | Días críticos, saldo bajo la reserva, saldo negativo, vencimientos acumulados, atrasos, tarjeta por vencer o cerca de su límite. | Motor |
| Recordatorios y notificaciones | Avisos locales (funcionan sin conexión) y push (desde el servidor). | Recurrencias, Alertas, Tarjetas |
| Monedas | Tabla de monedas con su escala (PEN y USD con 2 decimales); tipos de cambio con fecha y fuente. | — |
| Configuración | Perfil, moneda base, zona horaria, reserva (fija o porcentaje), horizonte, activar o desactivar tarjetas, notificaciones, bloqueo con PIN o biometría, modo demo. | Auth |
| Cuenta y privacidad | Registro, verificación, inicio de sesión, doble factor, recuperación, exportar datos, eliminar la cuenta, aceptar términos. | Supabase Auth |
| Sincronización | Base local, cola persistente, envío y descarga, conflictos, reintentos. | Repositorio, Supabase |
| Administración interna | Métricas agregadas y anónimas (usuarios activos, errores), sin acceso a datos financieros. | — |

## 3. Estructura de navegación

Las mismas cinco secciones en todos los dispositivos. Solo cambia dónde se ubican: barra lateral en computadora, barra inferior en celular.

### Rutas

```
/                      Inicio
/calendario            Calendario (?vista=mes|semana|dia|agenda&fecha=2026-12-03)
/calendario/:fecha     Panel del día (en celular abre como hoja inferior)
/movimientos           Lista de movimientos (filtros en la URL)
/movimientos/nuevo     Formulario (hoja inferior en celular, modal en computadora)
/movimientos/:id
/recurrentes
/recurrentes/:id
/analisis
/cuentas               (desde Configuración y desde las tarjetas de saldo)
/cuentas/:id
/simulador             (acceso desde Inicio y desde el panel del día)
/alertas
/ajustes               Perfil, reserva, horizonte, seguridad, datos, demo
/login  /registro  /recuperar
```

### Computadora (≥ 1024 px)

- **Barra lateral izquierda** (240 px, contraíble a 72 px): logo, las cinco secciones, Cuentas, y abajo Ajustes y perfil.
- **Zona central**: contenido de la sección.
- **Panel derecho** (360 px) en Calendario: detalle del día seleccionado. Se cierra con Esc.
- Botón **"+ Movimiento"** fijo en la barra superior. Atajo de teclado `N`.

### Celular (< 768 px)

- **Barra inferior** con cinco pestañas: Inicio, Calendario, Movimientos, Recurrentes, Análisis.
- **Botón flotante "+"** sobre la barra, a la derecha. Abre un menú rápido: Gasto, Ingreso, Transferencia.
- Detalles y formularios se abren como **hojas inferiores** que se cierran deslizando hacia abajo.
- Ajustes y Cuentas desde el avatar en la cabecera de Inicio.

### Tableta (768–1023 px)

Barra lateral contraída (solo iconos) y el panel del día como hoja superpuesta.

### Con el módulo de tarjetas activado

```
/tarjetas                       Resumen: deuda total, crédito disponible, próximos pagos
/tarjetas/:id                   Detalle de una tarjeta y sus cargos
/tarjetas/:id/estado/:cierre    Estado de cuenta (solo si la tarjeta tiene día de cierre)
/tarjetas/:id/pagar             Registrar un pago (transferencia desde una cuenta)
```

- **Computadora**: "Tarjetas" aparece en la barra lateral, debajo de Cuentas.
- **Celular**: la barra inferior no cambia (sigue con cinco pestañas). Se entra desde la tarjeta "Deuda de tarjetas" en Inicio y desde la lista de Cuentas.
- **Formulario de gasto**: aparece el selector "Pagar con: Cuenta · Tarjeta".
- **Menú del botón +**: se añade "Pago de tarjeta".

**Con el módulo desactivado** no aparece nada de lo anterior. Si queda deuda o un pago pendiente, Inicio muestra un solo aviso discreto ("Tienes S/ 450 por pagar en tarjetas") que abre una vista para registrar el pago. El aviso desaparece cuando ya no hay nada pendiente.

### Cuenta y privacidad

```
/registro  /verificar  /login  /recuperar  /mfa
/ajustes/cuenta       correo, contraseña, doble factor, sesiones abiertas
/ajustes/privacidad   exportar datos, eliminar cuenta, términos y política
```

## 4. Pantallas principales y sistema visual

Cada pantalla responde primero a una sola pregunta y la contesta con una cifra grande. Todo lo demás queda en segundo plano.

### Reglas del sistema visual

- **Tokens**: la paleta del documento se define una vez en `@theme` de Tailwind (`--color-bg`, `--color-surface`, `--color-card`, `--color-border`, `--color-income`, `--color-expense`, `--color-warning`, `--color-info`, `--color-text`, `--color-muted`). Ningún componente usa colores hexadecimales sueltos.
- **Tipografía**: Inter (o similar) con **cifras tabulares** (`font-variant-numeric: tabular-nums`) para que los importes se alineen. Importe protagonista: 40 px en computadora, 32 px en celular, peso 600.
- **Formato monetario**: `S/ 1,250.00` y `US$ 320.00`, con `Intl.NumberFormat('es-PE')`. Gastos con signo menos y rojo solo en el número, no en toda la fila.
- **Real, previsto y estimado se distinguen sin depender del color**: realizado = texto sólido; pendiente = icono de reloj; previsto = texto en cursiva con borde punteado. Así funciona también para personas con daltonismo.
- **Forma**: radio 12 px en tarjetas y 8 px en controles; borde de 1 px `#26332D`; sombra apenas visible. Espaciado en múltiplos de 4.
- **Movimiento**: transiciones de 150–200 ms; se respeta `prefers-reduced-motion`.
- **Contraste**: mínimo AA (4.5:1) para texto. Verificado: todos los colores de texto de la paleta superan 4.5:1 sobre los tres fondos. El más bajo es el rojo #E05B64 sobre las tarjetas #18211D (4.59:1); el gris secundario da 5.3:1. El texto blanco sobre el verde #16A36A solo llega a 3.24:1, así que los botones verdes usan texto oscuro #0B0F0E (5.95:1).

### Tokens de diseño

Se definen una sola vez en `@theme` de Tailwind. Ningún componente usa valores sueltos.

| Token | Valor | Uso |
| --- | --- | --- |
| `--color-bg` | #0B0F0E | Fondo principal |
| `--color-surface` | #121816 | Barras de navegación, paneles laterales, hojas |
| `--color-card` | #18211D | Tarjetas y campos de formulario |
| `--color-border` | #26332D | Bordes y divisores (1 px) |
| `--color-primary` | #16A36A | Botones principales (con texto #0B0F0E), puntos de ingreso en el calendario |
| `--color-income` | #36D996 | Cifras de ingresos y saldos positivos |
| `--color-expense` | #E05B64 | Cifras de gastos, saldo negativo, borde de días negativos |
| `--color-warning` | #E8B44C | Pagos pendientes, días bajo la reserva, tramo comprometido |
| `--color-info` | #579BE8 | Cobros pendientes, enlaces, información |
| `--color-text` | #F1F5F2 | Texto principal |
| `--color-muted` | #89958E | Texto secundario, etiquetas, tramo de la reserva |
| Tipografía | Inter (licencia libre), con cifras tabulares | Toda la app |
| Escala de texto | 12 · 14 · 16 · 20 · 24 · 32 · 40 px | Auxiliar · secundario · cuerpo · título de tarjeta · título de sección · cifra principal en celular · cifra principal en computadora |
| Pesos | 400 · 500 · 600 | Cuerpo · etiquetas · títulos y cifras |
| Interlineado | 1.5 en texto, 1.2 en cifras |  |
| Espaciado | 4 · 8 · 12 · 16 · 24 · 32 · 48 px | Márgenes y separaciones |
| Radios | 8 px controles · 12 px tarjetas · total en chips |  |
| Sombras | Tarjetas: 0 1px 2px rgba(0,0,0,.4). Hojas y modales: 0 8px 24px rgba(0,0,0,.35) | Profundidad discreta |
| Movimiento | 150 ms al pasar el cursor; 200 ms en hojas y paneles; curva cubic-bezier(0.2, 0, 0, 1) | Se desactiva con `prefers-reduced-motion` |
| Puntos de quiebre | Celular < 768 px · tableta 768–1023 px · computadora ≥ 1024 px | Navegación inferior o lateral |
| Zona táctil mínima | 44 × 44 px | Botones, chips y días del calendario en celular |

### Inicio

- **Tarjeta principal "Puedes gastar hoy"**: la cifra del disponible, y debajo una barra horizontal dividida en tres tramos: disponible (verde), comprometido (amarillo), reserva (gris). Debajo: "Próximo día de riesgo: 15 dic · faltan S/ 320" o "Sin riesgos en los próximos 30 días". Botón "Simular una compra".
- **Fila de cuatro tarjetas**: Saldo real, Ingresos del mes, Gastos del mes, Proyectado a fin de mes. En celular, carrusel horizontal de dos en dos.
- **Gráfico de saldo**: línea sólida para el pasado (real) y punteada para el futuro (proyectado), con la reserva como franja horizontal. Selector: Semana · Mes · 3M · 6M · 1A.
- **Dos listas cortas**: Próximos pagos y Próximos ingresos (5 de cada uno, con "Ver todos").
- **Alertas**: solo si existen; máximo 3 visibles.

### Calendario

- **Vista mes**: en cada día, hasta cuatro puntos de color (verde ingreso, rojo gasto, azul cobro pendiente, amarillo pago pendiente) y el saldo proyectado del día en texto pequeño. Los días bajo la reserva llevan un fondo ámbar tenue; los días en negativo, un borde rojo.
- **Panel del día**: fecha, saldo inicial → ingresos → gastos → saldo final, y la lista agrupada en Realizados, Pendientes y Previstos, cada fila con su cuenta. Acciones por fila: marcar pagado o cobrado, editar, reprogramar, eliminar.
- **Arrastrar y soltar** un movimiento a otro día lo reprograma; si es recurrente pregunta "¿solo esta o todas las siguientes?".
- Cabecera: ‹ Mes ›, botón **Hoy**, selector de vista. En celular, la vista mes muestra solo puntos; tocar un día abre la hoja del día.

### Formulario de movimiento

- Primer campo: **importe**, con teclado numérico. Después: Gasto / Ingreso (segmento), descripción con autocompletado, fecha (hoy por defecto), categoría (chips de las más usadas), cuenta (la última usada).
- **Estado** con valor por defecto inteligente: fecha de hoy o pasada → Realizado; fecha futura → Pendiente. "Es una estimación" lo cambia a Previsto.
- "Más opciones" despliega notas y "Repetir" (crea una regla recurrente).
- Objetivo: registrar un gasto típico en **tres toques** después de escribir el importe.

### Recurrentes

Lista agrupada por Activas, Pausadas y Finalizadas. Cada tarjeta: nombre, importe, frecuencia en lenguaje natural ("cada mes el día 5"), próxima fecha y cuenta. Arriba, total mensual equivalente de ingresos y de gastos fijos.

### Análisis

Filtros fijos arriba (periodo, cuentas, categorías). Barras de ingresos contra gastos por mes, dona de gastos por categoría, línea de saldo, y tres indicadores: % de ingresos comprometido en gastos fijos, ahorro del periodo, gastos extraordinarios (no recurrentes y por encima del percentil 90 de su categoría).

### Simulador

Importe, fecha (hoy por defecto) y cuenta. Resultado en dos columnas, **Ahora** y **Con la compra**: disponible, saldo mínimo proyectado y su fecha, saldo a fin de mes, días bajo la reserva. Debajo, el gráfico de saldo con ambas líneas superpuestas. Mensaje neutral, sin recomendación: "Con esta compra, tu saldo baja de la reserva el 15 dic".

### Estados vacíos

Cada sección tiene un mensaje y una acción: "Aún no registras movimientos este mes · Agregar el primero". En el primer uso, un asistente de tres pasos: crear la primera cuenta con su saldo, agregar ingresos fijos, agregar gastos fijos.

### Cambios en Inicio y Calendario por las tarjetas

- **Inicio** separa dos cifras que nunca se suman ni se restan entre sí: "Saldo real" (lo que tienes en tus cuentas) y "Deuda de tarjetas" (lo que debes). Debajo, en texto pequeño: "Saldo neto: S/ 5,650". La parte comprometida de la barra del disponible distingue con un tono los pagos de tarjeta.
- **Calendario**: una compra con tarjeta aparece en su fecha con icono de tarjeta, pero **no cambia el saldo de ese día**, porque el dinero todavía no sale de tu cuenta. El pago de la tarjeta aparece en su fecha de vencimiento como pago pendiente (amarillo) y ese día sí baja el saldo. El cierre de ciclo aparece como una marca discreta.

### Tarjetas de crédito (solo si el módulo está activo)

- **Agregar tarjeta**: un formulario corto con nombre, deuda actual y moneda. Debajo, "Más datos (opcional)" despliega límite de crédito, día de cierre, día de pago y cuenta de pago habitual. Un texto fijo aclara: "FINCAL nunca te pedirá el número de tu tarjeta, el código de seguridad ni tus claves bancarias". No hay cámara ni carga de fotos.
- **Resumen**: deuda consolidada (por moneda), próximo pago (fecha e importe) y crédito disponible total de las tarjetas que tengan límite.
- **Cada tarjeta**: nombre, deuda, y solo si se configuraron: barra de uso del límite, "Paga S/ 450 hasta el 5 dic" y días hasta el cierre. Si faltan fechas, una línea discreta sugiere completarlas, sin obligar.
- **Acciones**: Registrar compra · Registrar pago · **Actualizar deuda** ("¿Cuánto debes hoy?": muestra la diferencia antes de guardar el ajuste) · Editar · Archivar.
- **Detalle**: compras y pagos de la tarjeta, y un apartado separado "Ajustes" con el historial de actualizaciones manuales (fecha, deuda anterior, deuda nueva, diferencia y motivo). Desde Tarjetas también se accede a "Ajustes de tarjetas", con los ajustes de todas las tarjetas. Si tiene día de cierre, también Estados de cuenta, con la opción "Corregir con la cifra del banco", que guarda la diferencia como un ajuste (P9). Si tiene cuotas, la pestaña Cuotas.
- **Compra en cuotas** (solo si la tarjeta tiene día de pago): número de cuotas y, si hay intereses, el total final. Vista previa: "3 cuotas de S/ 300 · la primera vence el 5 ene".
- **Pago**: importe sugerido según la política, cuenta de origen (obligatoria) y fecha. Si se paga menos de lo que vence: "Quedan S/ 150 pendientes; el banco podría cobrar intereses".

### Primer uso (usuario nuevo)

1. Registro y verificación del correo, con aceptación explícita de términos y política de privacidad.
2. Moneda principal y zona horaria (se detectan y se confirman).
3. Primera cuenta y su saldo de hoy.
4. "¿Usas tarjetas de crédito?" Sí activa el módulo y permite agregar la primera; No lo deja apagado (se puede cambiar en Ajustes).
5. Ingresos y gastos fijos (sueldo, alquiler, servicios) como recurrentes.
6. Reserva de seguridad: monto fijo sugerido o porcentaje.

Cada paso se puede saltar, y existe la opción "Explorar con datos de demostración", que se identifican con una franja visible y se borran con un toque.

### Simulador: "¿cuándo podría?"

Además de la comparación antes y después, el simulador responde a la sexta pregunta en dos líneas que nunca se confunden:

- "Con el dinero que ya tienes: **puedes hacerlo hoy**" o "**no te alcanza** sin bajar de la reserva".
- "Si recibes tus ingresos confirmados: **desde el 15 dic**" (o "no en los próximos 90 días").

Es información, no una recomendación. Si se elige pagar con tarjeta, el simulador muestra el efecto en la fecha de pago de esa tarjeta.

Las maquetas de estas pantallas se diseñan al inicio de la fase 4, antes de programar cualquier pantalla (ver "Estado de la Fase 1").

## 5. Modelo de datos

Son 20 tablas (v2.4) en PostgreSQL. Todas las que guardan datos de un usuario llevan `user_id`, referencian a `auth.users` con borrado en cascada y tienen RLS activado. Los importes son enteros en unidades menores (`*_minor bigint`), siempre positivos, y cada uno va acompañado de su moneda. La dirección o el tipo de la fila indica si el importe suma o resta.

### Columnas comunes en las tablas sincronizables

`id uuid` (generado en el dispositivo, UUIDv7) · `user_id uuid` · `created_at` · `updated_at` (lo fija el servidor) · `deleted_at` (borrado lógico, para que los otros dispositivos se enteren) · `rev bigint` (revisión asignada por el servidor) · `field_clock jsonb` (fecha de última modificación de cada campo, para resolver conflictos).

### Usuario y configuración

| Tabla | Columnas principales | Restricciones |
| --- | --- | --- |
| `currencies` | `code` (PEN, USD), nombre, símbolo, `minor_unit` (2 en ambas) | Global, de solo lectura. Todas las columnas `currency` la referencian. |
| `profiles` | `id` = `auth.users.id`, nombre visible, moneda base, zona horaria, idioma, aceptación de términos (versión y fecha), `onboarding_done`, `deletion_requested_at` | Se crea por trigger al registrarse. |
| `settings` | `reserve_mode` (`fixed`/`percent`), `reserve_fixed_minor`, `reserve_percent_bp` (puntos básicos: 1000 = 10 %), `reserve_floor_minor`, `available_horizon`, `available_mode`, `cards_enabled` (falso por defecto), preferencias de avisos, `discreet_notifications`, bloqueo de app | Una fila por usuario; `reserve_percent_bp` entre 0 y 10000. |

### Dinero y movimientos

| Tabla | Columnas principales | Restricciones e índices |
| --- | --- | --- |
| `accounts` | nombre, tipo (`efectivo`, `banco`, `ahorro`, `billetera`, `otra`), `currency`, `opening_balance_minor`, `opening_date`, `include_in_available`, `status`, color, orden | El saldo actual no se guarda: lo calcula el motor. Índice (`user_id`, `status`). |
| `categories` | nombre, dirección, icono, color, `parent_id`, `is_system` | Las de sistema tienen `user_id` nulo y son de solo lectura. |
| `movements` | `direction` (`income`/`expense`), `status` (`planned`/`pending`/`done`/`cancelled`), descripción, `amount_minor`, `currency`, `source` (`account`/`card`), `account_id`, `card_id`, `category_id`, `due_date`, `done_date`, `done_at`, notas, `recurring_rule_id`, `occurrence_date`, `is_exception`, `installment_plan_id`, `installment_no`, `is_demo` | `amount_minor > 0`; exactamente uno de `account_id` o `card_id` según `source`; `currency` igual a la de su cuenta (o la de la tarjeta); `done` exige `done_date`; **único (`recurring_rule_id`, `occurrence_date`)**; índices (`user_id`, `due_date`), (`user_id`, `done_date`), (`card_id`, `done_date`). |
| `transfers` | `kind` (`internal`/`card_payment`), `from_account_id`, `to_account_id` o `to_card_id`, `amount_from_minor`, `amount_to_minor`, `currency_from`, `currency_to`, `fx_rate_id`, `due_date`, `done_date`, `status`, `card_statement_id` | Origen distinto del destino; un destino según `kind`; si las monedas son distintas, exige tipo de cambio. |
| `recurring_rules` | nombre, dirección, importe, moneda, `source`, `account_id` o `card_id`, categoría, frecuencia, intervalo, día, política de fin de semana, inicio, fin, estado, estado inicial de las ocurrencias, `generated_until`, `previous_rule_id` | `end_date ≥ start_date`; `interval ≥ 1`. |

### Tarjetas de crédito

| Tabla | Columnas principales | Restricciones |
| --- | --- | --- |
| `credit_cards` | `name` (obligatorio), `currency` (obligatoria), `opening_debt_minor` (obligatoria, ≥ 0), `opening_debt_date`, `credit_limit_minor` (opcional, en la moneda de la tarjeta), `closing_day` (opcional), `due_day` (opcional), `first_installment_offset` (0 por defecto), `payment_policy` (`total` por defecto), `payment_fixed_minor`, `default_payment_account_id` (opcional), `status` | `name` de 1 a 40 caracteres y sin 12 o más dígitos seguidos; `closing_day` y `due_day` entre 1 y 31 o nulos. **No existen columnas** para número, CVV, banco, titular, vencimiento del plástico ni imágenes. |
| `balance_adjustments` | `card_id`, `date`, `previous_debt_minor`, `new_debt_minor`, `delta_minor` (con signo: nueva − anterior), `reason` (opcional, hasta 200 caracteres), `statement_id` (opcional: estado de cuenta que corrige) | `delta_minor = new_debt_minor − previous_debt_minor`; `new_debt_minor ≥ 0`; misma moneda que la tarjeta. Es el historial de actualizaciones manuales (P9). |
| `card_installment_plans` | `card_id`, `purchase_movement_id`, `n_installments`, `principal_minor`, `total_minor` (con intereses, si los hay) | `n_installments` entre 2 y 60; `total_minor ≥ principal_minor`; exige que la tarjeta tenga `due_day`. Las cuotas son movimientos con `installment_no`. |
| `card_statements` | `card_id`, `cycle_close`, `due_date`, `bank_minimum_minor` (opcional) | Único (`card_id`, `cycle_close`). Solo existe si la tarjeta tiene día de cierre y el usuario anota el mínimo o una fecha de pago distinta de la calculada. Las correcciones del total **no** se guardan aquí: son ajustes en `balance_adjustments` (P9). |

Como FINCAL no guarda ningún dato de pago, no maneja información de tarjetas en el sentido de la norma PCI DSS, y una filtración no expondría medios de pago. Las notas y descripciones también rechazan secuencias de 12 o más dígitos, por si alguien intenta escribir el número ahí.

### Avisos, monedas y sistema

| Tabla | Columnas principales | Restricciones |
| --- | --- | --- |
| `reminders` | `movement_id`, `recurring_rule_id` o `card_id`, `offset_days`, hora, canal, `last_fired_at` | Exactamente un objetivo. |
| `exchange_rates` | fecha, `base`, `quote`, `rate_e8 bigint` (tasa × 100,000,000), `source`, `user_id` nulo si es global | Único (fecha, base, quote, fuente, usuario). |
| `reserves` | nombre, objetivo, moneda | Reservada para metas de ahorro después del MVP. La reserva de seguridad está en `settings`. |
| `devices` | plataforma, token push, última sincronización | Solo para avisos y diagnóstico. |
| `sync_ops` | `op_id`, `user_id`, `applied_at`, resultado | Registro de operaciones ya aplicadas: si una llega dos veces, se responde igual sin aplicarla de nuevo. Se purga a los 30 días. |
| `data_requests` | tipo (`export`/`delete`), estado, fechas, archivo | Exportaciones y eliminaciones solicitadas. |
| `audit_log` | tabla, fila, acción, antes/después, origen | Solo se puede insertar; guarda versiones descartadas en conflictos. |

### Decisiones de modelado

- **Ocurrencias recurrentes**: cada ocurrencia es un movimiento con `recurring_rule_id` y `occurrence_date`. La restricción única impide duplicados, y una ocurrencia omitida queda como movimiento cancelado para que no se vuelva a generar.
- **Compra con tarjeta**: es un movimiento de gasto con `source = 'card'`. No toca ninguna cuenta.
- **Cuotas**: la compra original se guarda como gasto para Análisis, y cada cuota como movimiento hijo que solo sirve para saber en qué estado de cuenta se cobra. El motor nunca suma la compra y sus cuotas como gastos (R8).
- **Pago de tarjeta**: es una transferencia `card_payment` de una cuenta hacia la tarjeta. Baja el saldo de la cuenta y la deuda de la tarjeta, y no es un gasto (R9).
- **Desactivar tarjetas** solo cambia `settings.cards_enabled`. No se borra ni se archiva ninguna fila.

### Seguridad en la base

- RLS activado en todas las tablas con datos de usuario, con políticas separadas de `select`, `insert`, `update` y `delete` y la condición `user_id = (select auth.uid())`.
- `currencies`, las categorías de sistema y los tipos de cambio globales solo se pueden leer.
- Triggers comprueban que cuenta, tarjeta, categoría, regla y plan de cuotas pertenezcan al mismo usuario que la fila que los referencia.
- Las escrituras del dispositivo pasan por las funciones `sync_push` y `sync_pull`, que se ejecutan con los permisos del usuario (`security invoker`), así que RLS se aplica también ahí.

### Cambios de la versión 2.4 en el modelo de datos

| Tabla | Cambio | Motivo |
| --- | --- | --- |
| `movements` | Nuevas columnas `affects_balance` (verdadero por defecto), `included_in` (`opening`, `adjustment`, `reconciliation`), `income_class` (`ordinary`, `extraordinary`), `liability_id` y `group_id`, que une el capital, el interés y la comisión de una misma cuota. | H3, A2, A3, A5 |
| `categories` | Nueva columna `income_class`. Categorías de sistema ordinarias (Sueldo, Honorarios, Alquiler cobrado, Otros ingresos) y extraordinarias (Gratificación, CTS, Bono, Utilidades). | A3 |
| `recurring_rules` | Nuevas columnas `is_primary_income`, `income_class` y el desglose de cuota de préstamo: `principal_minor`, `interest_minor`, `fee_minor`. | A1, A3, A5 |
| `transfers` | `kind` admite también `card_cash_advance` (desde `from_card_id`), `loan_disbursement` (desde `from_liability_id`) y `loan_principal` (hacia `to_liability_id`). | A5 |
| `liabilities` (nueva) | `name`, `currency`, `principal_minor`, `received_date`, `account_id`, `status`. Sin número de crédito ni datos de la entidad. | A5 |
| `balance_adjustments` (reemplaza a `card_adjustments`) | Una sola tabla para ajustes y conciliaciones: `target_kind` (`account`, `card`, `liability`), id del destino, `date`, `previous_minor`, `new_minor`, `delta_minor`, `reason`, `statement_id`, `reclassified_interest_minor`, `compensates_movement_id`. | P9, A2, A5, C4 |
| Columnas comunes | `field_clock` pasa a ser `field_hlc`: un reloj lógico híbrido por campo. | M3 |

**Restricciones nuevas:** `affects_balance = false` exige `included_in`; `delta_minor = new_minor − previous_minor`; las filas de `balance_adjustments` solo se insertan (revertir es insertar otra fila con el signo contrario); en cada grupo de cuota, capital + interés + comisión = total de la cuota.

## 6. Reglas matemáticas del motor financiero (v2.4)

El motor produce cinco cifras que nunca se mezclan: **saldo real** (dinero en cuentas), **deudas** (tarjetas y préstamos), **saldo proyectado confirmado** (una sola curva, A4), **comprometido** y **disponible para gastar** (A1). Todas salen de una función, `computeSnapshot(datos, hoy, opciones)`. Inicio, Calendario, Análisis y el simulador leen el mismo resultado, y ninguna pantalla repite una fórmula.

### Convenciones

- **Importes**: enteros en unidades menores de su moneda (escala en `currencies.minor_unit`). Solo se redondea al convertir monedas, al aplicar el porcentaje de la reserva y al repartir cuotas, siempre con redondeo bancario y aritmética entera `BigInt`.
- **Fechas**: fechas de calendario sin hora. "Hoy" (t) se calcula con la zona horaria **del perfil**, no la del dispositivo; si no coinciden, la app lo avisa (L2).
- **Monedas**: cada cifra se calcula por moneda. Soles y dólares nunca se suman sin un tipo de cambio con fecha y fuente (R15).
- **Signo**: s(m) = +1 para un ingreso y −1 para un gasto. Los importes guardados son siempre positivos.
- **Activos y deudas**: las cuentas son activos; las tarjetas y los préstamos son deudas. Ninguna fórmula de saldo mezcla las dos.

### Estados y vocabulario (D1, L3)

| Estado | Ingreso | Gasto u obligación | Saldo real | Saldo proyectado confirmado | Disponible |
| --- | --- | --- | --- | --- | --- |
| Realizado | **Recibido**: el dinero ya entró | **Pagado** | Sí | Sí (ya forma parte del saldo real) | Sí |
| Pendiente | **Confirmado por cobrar**: acordado o exigible (sueldo con contrato, factura emitida) | Obligación con fecha | No | Sí | Ingreso: **no**. Obligación: sí, si vence dentro del horizonte |
| Previsto | **Estimado**: incierto | Gasto estimado | No | Ingreso: **no** (A4). Gasto: sí | Ingreso: no. Gasto: sí, si vence dentro del horizonte |
| Cancelado | — | — | No | No | No |

En la interfaz, un ingreso pendiente se rotula "Confirmado" y uno realizado, "Recibido". Un sueldo recurrente se crea como confirmado por defecto. Los gastos previstos sí se reservan, porque subestimar una obligación es más peligroso que sobrestimarla.

### R1 · Saldo real

```latex
R_a(d) = S_a + \sum_{\substack{m \in \text{realizados}_a \\ f_a \le \text{done}(m) \le d \\ \text{afecta}(m)}} s(m)\, x_m \;+\; \text{Entradas}_a(d) - \text{Salidas}_a(d) \;+\; \sum_{\substack{k \in \text{conciliaciones}_a \\ \text{fecha}(k) \le d}} \delta_k
```

- **Entradas y salidas** son todas las transferencias realizadas: internas, pagos de tarjeta y pagos de capital de préstamos (salen), y disposiciones de efectivo y préstamos recibidos (entran).
- **afecta(m)** es falso solo para un movimiento que el usuario confirmó como "ya incluido" en el saldo inicial o en una conciliación (R17). Ese movimiento cuenta en Análisis, pero no vuelve a mover el saldo. Quién lo marcó y cuándo queda en audit\_log, y el historial de conciliaciones muestra cuántos movimientos se marcaron así (N5).
- **δ\_k** es la diferencia registrada en cada conciliación (A2, R17).
- El **saldo utilizable** U es la suma de R\_a(t) de las cuentas marcadas "cuenta para el disponible".

### R2 · Fecha efectiva y atrasos

- Con fecha de hoy o futura: se usa su fecha.
- **Gasto atrasado** (M1): sigue contando como si venciera hoy, y genera la alerta "¿Ya lo pagaste?" con tres acciones: marcar como pagado (pide la fecha real), reprogramar o cancelar.
- **Estado de tarjeta o cuota de préstamo vencido e impago**: vence hoy.
- **Ingreso atrasado** (D5): sale de la proyección y genera la alerta "Cobro atrasado", con tres acciones: reprogramar, cancelar o confirmar que se recibió (con la fecha real). Si es un ingreso principal, se aplica además R6.3.
- Cancelados: nunca cuentan.

### R3 · Saldo proyectado confirmado (A4)

Es la única definición de saldo proyectado de toda la aplicación:

```latex
SP(d) = U \;+\; \sum_{\substack{\text{ingresos confirmados} \\ t \le e(m) \le d}} x_m \;-\; \sum_{\substack{\text{obligaciones no realizadas} \\ t \le e(o) \le d}} x_o
```

- **Incluye**: ingresos confirmados por cobrar; gastos pendientes y previstos de cuenta; pagos previstos de tarjeta (R9) y cuotas de préstamos (R16). Todo dentro de la **ventana proyectada completa** (hasta 12 meses), no solo dentro del horizonte (H5).
- **No incluye**: ingresos previstos (estimados), compras con tarjeta (su efecto llega con el pago) ni deuda sin fecha (P8: se reserva en el disponible, pero no tiene un día).
- Para d < t se muestra el saldo real R(d).
- **Alcance**: por moneda y, por defecto, sobre las cuentas utilizables, igual que el disponible. Análisis puede elegir otras cuentas, pero usa la misma función.
- Las curvas P, P\_E y P\_I de versiones anteriores desaparecen. No hay ninguna línea de "estimaciones".

### R4 · Reserva de seguridad (D7, P1, A3)

- **Monto fijo** (predeterminado): Q = monto configurado. La reserva solo existe en la moneda principal; en las demás monedas, Q = 0 en la versión 1.
- **Porcentaje**:

```latex
Q = \max\Big(Q_{\min},\; \operatorname{redondeo}\big(I_{\text{ord}} \cdot p_{bp} / 10\,000\big)\Big)
```

- **I\_ord**: ingresos **recibidos** del mes calendario anterior completo, de clase **ordinaria**, en cuentas utilizables y en la moneda principal.
- **Se excluyen siempre**: gratificación, CTS, bonos, utilidades y todo ingreso de clase extraordinaria; préstamos recibidos y disposiciones de efectivo (no son ingresos, R16); transferencias; devoluciones; ajustes y conciliaciones; ingresos en otra moneda sin tipo de cambio.
- **Mes de referencia**: un ingreso recurrente se asigna al mes de su fecha programada, no al de su fecha real. Así, un sueldo del día 30 que se adelanta al 28 sigue contando en su mes.
- **Mes completo** y **reserva provisional** (P1): sin un mes completo de uso, Q se calcula con los ingresos ordinarios ya recibidos en el mes en curso, o vale Q\_min si aún no hay ninguno. Nunca se estiman ingresos.

**Cómo se clasifican los ingresos (A3):**

| Mecanismo | Regla |
| --- | --- |
| Por categoría | Cada categoría de ingreso del sistema tiene una clase fija. Ordinarias: Sueldo, Honorarios, Alquiler cobrado, Otros ingresos. Extraordinarias: Gratificación, CTS, Bono, Utilidades. Una categoría personal pide su clase al crearse. |
| Por movimiento | El usuario puede cambiar la clase de un ingreso concreto. El cambio queda en el historial. |
| Sugerencia | En julio y diciembre, si llega un ingreso del mismo origen y monto parecido al sueldo, FINCAL pregunta "¿Es tu gratificación?". En mayo y noviembre hace la misma pregunta por la CTS. Nunca reclasifica sin confirmación. |

### R5 · Horizonte y dinero comprometido (A1)

**Ingreso principal**: una o varias reglas recurrentes de ingreso que el usuario marca como tales, por moneda. Por ejemplo, el adelanto de quincena y el sueldo de fin de mes. Sus ocurrencias son ingresos confirmados. Su cuenta de destino debe ser utilizable; si no lo es, la app lo advierte, porque ese ingreso no cubriría las obligaciones de las cuentas utilizables.

t\_S es la fecha de la próxima ocurrencia no recibida de cualquier ingreso principal.

| Situación | Fin del horizonte t\_H |
| --- | --- |
| t\_S es posterior a hoy | t\_S − 1 |
| t\_S es hoy y aún no se recibe | Se mantiene el horizonte del día anterior (B3): solo se reservan las obligaciones de hoy y las atrasadas, y el horizonte no avanza al siguiente sueldo hasta que se confirme la recepción. Aviso "Sueldo esperado hoy" |
| t\_S ya pasó y no se recibió | Día anterior a la ocurrencia siguiente (R6.3) |
| No hay ingreso principal en esa moneda | La fecha más lejana entre fin de mes, t + 30 y el próximo vencimiento de cada tarjeta con día de pago |
| En todos los casos | Como máximo, t + 92 días |

```latex
C = \sum_{\substack{\text{obligaciones no realizadas desde cuentas utilizables} \\ e(o) \le t_H}} x_o \;+\; \text{deuda sin fecha (P8)}
```

Incluye las obligaciones atrasadas (vencen hoy por R2): gastos pendientes y previstos, pagos previstos de tarjeta y cuotas de préstamos. Las que vencen después de t\_H **no** se reservan hoy, porque se espera cubrirlas con el ingreso principal (A1), pero siguen en SP.

### R6 · Disponible para gastar (D2, A1)

```latex
D = \max\Big(0,\; \min\big(U - C - Q,\;\; \min_{t \le d \le t+92} SP(d) - Q\big)\Big) \qquad F = \max\Big(0,\; \max\big(C + Q - U,\;\; Q - \min_{t \le d \le t+92} SP(d)\big)\Big)
```

- **R6.1**: ningún ingreso futuro suma a D, ni siquiera el sueldo. El ingreso principal solo fija dónde termina el horizonte.
- **R6.2**: límite de los 92 días (B1). D tampoco puede superar el margen que deja el saldo proyectado confirmado en los próximos 92 días, aunque en medio haya sueldos. Los ingresos confirmados solo pueden bajar D, nunca subirlo, así que se respeta D2. Esto protege los pagos grandes que vencen justo después del sueldo: con saldo 2,000, pagos antes del sueldo 650, reserva 500, sueldo 3,000 el día 30 y una matrícula de 3,800 el día 1, el primer límite da 850 y el segundo 550 − 500 = 50, así que **D = S/ 50**. F indica qué límite falla y en qué fecha.
- **R6.3 · Si el ingreso principal no llega**: al día siguiente de su fecha sin recibirse, FINCAL (a) lo saca de la proyección y muestra "Tu sueldo del 15 dic no ha llegado"; (b) extiende el horizonte hasta la ocurrencia siguiente y recalcula C, D y F; (c) recorre en orden de fecha las obligaciones de ese nuevo horizonte con SP y las clasifica: **sin cubrir** si SP(d) < 0 (con el monto que falta, min(x\_o, −SP(d))), o **cubierta usando la reserva** si 0 ≤ SP(d) < Q. R6.4: si U incluye dinero de un préstamo o de una disposición recibidos en los últimos 30 días, Inicio indica qué parte del disponible es dinero prestado; D no cambia.
- **Ejemplo de A1**: saldo actual S/ 2,000; pagos antes del próximo sueldo S/ 650; reserva S/ 500. D = 2,000 − 650 − 500 = **S/ 850**.

### R7 · Tarjetas: datos, deuda y crédito disponible

Una tarjeta se registra solo con nombre, deuda actual y moneda (D10). Límite, día de cierre, día de pago, cuenta de pago habitual y política de pago son opcionales. Si el nombre contiene 12 o más dígitos seguidos, la app lo rechaza.

```latex
B = \text{deuda inicial} + \sum_{\text{afecta}} \text{compras} + \sum \text{intereses y comisiones} + \sum \text{disposiciones} - \sum \text{devoluciones} - \sum \text{pagos} \pm \sum \text{ajustes}
```

```latex
\text{Deuda} = \max(0, B) \qquad \text{Saldo a favor} = \max(0, -B) \qquad \text{Crédito disponible} = L - B
```

- **Compras ya incluidas (H3)**: si una compra tiene fecha igual o anterior a la deuda inicial o al último ajuste de esa tarjeta, la app pregunta "¿Esta compra ya estaba incluida en la deuda que registraste?". No hay respuesta por defecto: el usuario debe elegir. Si responde que sí, afecta = falso y la compra cuenta como gasto en Análisis, pero no aumenta B.
- **Saldo a favor (M5)**: aparece si se paga de más o hay una devolución mayor que la deuda. Lo consumen las compras siguientes y no suma al saldo real, porque no es dinero en una cuenta.
- **Disposición de efectivo (A5)**: es una transferencia de la tarjeta a una cuenta. B sube x y la cuenta sube x; no es ingreso. Su comisión e intereses, cuando el usuario los registra, son gastos de "Intereses y comisiones" vinculados a la tarjeta.
- **Ajuste manual (P9)**: guarda la fecha, la deuda anterior, la deuda nueva, la diferencia y un motivo opcional. Cambia B, pero no es gasto, ingreso ni pago, y se consulta en "Ajustes de tarjetas". Corregir un estado de cuenta con la cifra del banco también es un ajuste.
- **Cuotas con intereses**: la compra suma a B su total final T, que anota el usuario. La diferencia T − P es gasto de "Intereses y comisiones" en la fecha de compra; FINCAL no la calcula (P5).
- **Crédito disponible**: solo existe si hay límite L. Supera L cuando hay saldo a favor.
- **Deuda consolidada**: por moneda (P6). Entre monedas, solo con tipo de cambio explícito.
- **Archivar (M6)**: una tarjeta solo se puede archivar con deuda y saldo a favor en cero. Su historia sigue en Análisis.
- La deuda nunca se resta del saldo real. Al disponible solo lo reducen los pagos previstos (R9) y, en tarjetas sin día de pago, la deuda sin fecha (P8). Cada importe se descuenta una sola vez.

### R8 · Tarjetas: cuándo hay que pagar

| Datos configurados | Qué se reserva | En qué fecha |
| --- | --- | --- |
| Solo nombre y deuda | La deuda completa, sin fecha asignada | Ninguna. Se muestra como "deuda sin fecha de vencimiento conocida", se reserva completa en el disponible (P8) y no aparece en ningún día del calendario ni de SP. |
| Día de pago, sin día de cierre | Toda la deuda a la fecha, salvo las cuotas asignadas a pagos posteriores | El próximo día de pago (estimación conservadora) |
| Día de cierre y día de pago | Lo que corresponde a cada estado de cuenta | La fecha de pago de cada estado |

- **Cierre**: el día configurado, o el último día del mes si el mes es más corto. El ciclo j va del día siguiente al cierre anterior hasta el cierre j, ambos incluidos.
- **Pago del ciclo j**: la primera fecha posterior al cierre cuyo día coincide con el día de pago.
- **Estado de cuenta**: E\_j = arrastre del estado anterior + compras de un pago del ciclo + cuotas asignadas al ciclo + intereses y comisiones + disposiciones − devoluciones ± ajustes asignados.
- Los pagos se aplican primero al estado más antiguo. La deuda inicial se trata como un estado ya cerrado que vence en el próximo día de pago. Un ajuste hecho desde "Actualizar deuda" va al estado cerrado pendiente más antiguo o, si no hay, al ciclo abierto.
- **Cuotas** (P3): T se reparte en n cuotas de ⌊T/n⌋ unidades menores, y las r = T − n·⌊T/n⌋ unidades que sobran van, de una en una, a las primeras r cuotas. Con día de cierre, la cuota k se cobra en el ciclo j₀ + offset + (k − 1). Solo con día de pago, vence en el k-ésimo día de pago posterior a la compra. Sin día de pago no se ofrecen cuotas.
- **Ventana completa (H5)**: los pagos previstos se generan para toda la ventana proyectada (hasta 12 meses), no solo dentro del horizonte. El horizonte solo decide qué entra en C.
- Las reservas nunca se guardan en la base: se recalculan desde los datos actuales. Por eso, al agregar el día de pago a una tarjeta sin fecha, su deuda pasa a un pago fechado sin quedar reservada dos veces.

### R9 · Cada hecho económico se registra una sola vez

| Hecho | Gasto en Análisis | Ingreso en Análisis | Saldo de cuenta | Deuda |
| --- | --- | --- | --- | --- |
| Compra con tarjeta (1 pago o en cuotas) | Sí, por su capital, en la fecha de compra | No | No cambia | Sube |
| Compra ya incluida en la deuda inicial o en un ajuste (H3) | Sí | No | No cambia | No cambia |
| Cuota cobrada en un estado | No (ya se contó la compra) | No | No cambia | No cambia |
| Intereses y comisiones de tarjeta | Sí | No | No cambia | Sube |
| Intereses y comisiones de préstamo | Sí | No | Baja (se pagan con la cuota) | No cambia |
| Devolución del comercio | Resta del gasto de su categoría | No | No cambia | Baja |
| Pago de la tarjeta | No: es transferencia | No | Baja | Baja |
| Disposición de efectivo (A5) | No | No | Sube | Sube |
| Préstamo recibido (A5) | No | No | Sube | Sube (capital) |
| Pago de capital de un préstamo (A5) | No | No | Baja | Baja |
| Ajuste de deuda (P9) | No | No | No cambia | Sube o baja |
| Conciliación de cuenta (A2) | No | No | Sube o baja | No cambia |
| Transferencia interna | No | No | Sale de una cuenta y entra en otra | No cambia |

- **Pagos previstos de tarjeta**: por cada vencimiento (R8), el motor prevé una salida desde la cuenta de pago habitual o, si no hay, desde las cuentas utilizables en la moneda de la tarjeta. El importe depende de la política (P4): total pendiente (predeterminado), un monto fijo, o el mínimo si se anotó para ese vencimiento (si no, el total). Si el usuario no tiene ninguna cuenta en esa moneda, el pago se reserva contra el disponible de esa moneda y aparece como faltante en ella, sin conversión automática (P6, R15).
- Si el usuario ya programó un pago para ese vencimiento, se usa ese pago y no el previsto.
- **Sin doble resta en el disponible**: D solo descuenta el pago previsto. Al realizarse, el pago baja U y deja de estar previsto (baja C) en el mismo importe, así que D no cambia. Con la deuda sin fecha ocurre lo mismo.
- Con política de mínimo o monto fijo, lo que queda sin pagar pasa al siguiente vencimiento, con el aviso "podría generar intereses".
- **Módulo de tarjetas desactivado** (D8): las fórmulas no cambian. Solo se oculta la interfaz, y nada se borra. Apagar el módulo guarda solo una preferencia de interfaz: nunca archiva tarjetas, y sus deudas siguen reservadas en el disponible. La base de datos rechaza archivar una tarjeta con deuda o con saldo a favor (E3).

### R10 · Transferencias

Hay cinco tipos: interna (cuenta a cuenta), pago de tarjeta (cuenta a tarjeta), disposición de efectivo (tarjeta a cuenta), préstamo recibido (préstamo a cuenta) y pago de capital (cuenta a préstamo). Ninguno cuenta como ingreso ni como gasto. Cambian el disponible solo cuando el dinero entra o sale de las cuentas utilizables: pasar S/ 500 al ahorro baja el disponible en S/ 500, y un préstamo recibido en una cuenta utilizable lo sube.

### R11 · Días críticos y alertas

Se revisan los próximos 92 días con SP(d), la misma curva que ven Calendario e Inicio.

| Alerta | Condición | Importe que se muestra |
| --- | --- | --- |
| Crítico | SP(d) < 0 | −SP(d) |
| Advertencia | SP(d) < Q | Q − SP(d) |
| Faltante hoy | F > 0 | F |
| Sueldo no recibido | R6.3 | Lista de pagos sin cubrir y cubiertos con la reserva |
| Gasto atrasado | R2 (M1) | Importe del gasto |
| Cobro atrasado | R2 (D5) | Importe del ingreso |
| Acumulación | 3 o más pagos en 3 días seguidos, o un pago mayor al 30 % de U | — |
| Tarjeta | Pago en 3 días o menos con saldo pendiente; uso del límite de 80 % o más | Saldo del estado |
| Préstamo | Cuota en 3 días o menos | Importe de la cuota |
| Conciliación | Más de 30 días sin conciliar una cuenta con movimientos | — (aviso informativo) |

El **próximo día de riesgo** es el primer día en nivel crítico o de advertencia. Cada alerta guarda la fecha, el importe, SP(d), el motivo y los movimientos que la causan.

**Aviso anticipado del ingreso principal (E1).** Si la próxima ocurrencia del ingreso principal no llegara, FINCAL busca el primer día de la ventana en que SP(d) menos ese ingreso queda por debajo de 0, y avisa: "Si el sueldo del 30 ene no llega, faltarán S/ 800 el 5 feb". Es informativo: no cambia D ni F, y no aparece si el saldo alcanza sin ese ingreso.

### R12 · Simulador y "¿cuándo podría?"

- El simulador agrega en memoria una compra ficticia (importe X, fecha s, cuenta o tarjeta) y ejecuta de nuevo el motor completo. Compara D, F, el mínimo de SP y su fecha, el saldo a fin de mes y los días bajo la reserva. No guarda nada.
- **Con dinero real**: se puede hoy si X ≤ D. Con tarjeta, además, X no puede superar el crédito disponible si la tarjeta tiene límite. En una tarjeta sin día de pago, la compra simulada se suma a la deuda sin fecha.
- **"¿Cuándo podría?"**: la primera fecha s, dentro de 92 días, en la que, simulando la compra en s, SP(d) ≥ Q durante los 92 días que empiezan en s (el mismo criterio que B1). Si hay deuda de tarjetas sin día de pago, se exige además SP(d) − deuda sin fecha ≥ Q, porque esa deuda no tiene día y no aparece en SP (E2). Se muestra siempre como condicional: "si recibes tus ingresos confirmados".

### R13 · Recurrencias

- Las fechas salen de una función determinista `occurrences(regla, desde, hasta)`. El día 31 en un mes corto pasa al último día del mes; los fines de semana siguen la política de la regla.
- Se guardan como movimientos los próximos 12 meses; más allá, el motor las calcula en memoria con la misma función.
- **Sin duplicados**: el id de cada ocurrencia es un UUIDv5 de `rule_id` + `occurrence_date`, igual en el dispositivo y en el servidor.
- **Ingreso principal** (A1): una regla de ingreso puede marcarse como principal. Sus ocurrencias nacen confirmadas.
- **Cuotas de préstamo**: una regla de pago de préstamo genera cada mes un grupo con capital, interés y comisión (R16).
- **Editar solo esta**: queda como excepción y no se regenera. **Editar esta y las siguientes desde f**: la regla vieja termina en f − 1 y una regla nueva, enlazada, reemplaza las ocurrencias futuras no realizadas que no fueron editadas.
- **Pausar** elimina las ocurrencias futuras no realizadas; **reactivar** las genera desde hoy.
- Una recurrencia cobrada a una tarjeta genera compras con tarjeta (R8, R9). Las ocurrencias realizadas nunca se modifican.

### R14 · Totales del mes y análisis

- **Ingresos del mes**: recibidos en cuentas, con fecha real en el mes. Se muestran separados en ordinarios y extraordinarios. Nunca incluyen préstamos, disposiciones de efectivo, transferencias, ajustes ni conciliaciones.
- **Gastos del mes**: gastos pagados de cuenta, más compras con tarjeta por su capital (también las marcadas como ya incluidas), más intereses y comisiones de tarjetas y préstamos, menos devoluciones. Nunca incluyen cuotas de compras, pagos de tarjeta, capital de préstamos, transferencias, ajustes ni conciliaciones. Al lado, sin sumarse, se muestra "Diferencias de conciliación del periodo": la suma de las conciliaciones de cuenta, para que el usuario sepa si hay gasto sin registrar (B2).
- **% de ingresos comprometido** = gastos recurrentes del mes ÷ ingresos recurrentes del mes. Sin ingresos recurrentes, se muestra "sin ingresos recurrentes registrados" (L1).
- **Ahorro estimado** = ingresos del mes − gastos del mes (recibidos o pagados, más confirmados y pendientes hasta fin de mes).
- Una compra en cuotas aparece completa en su fecha (P3). No hay vista por cuotas.

### R15 · Monedas y conversión

```latex
x_{\text{destino}} = \operatorname{redondeo}\!\left(\frac{x_{\text{origen}} \cdot \text{rate}_{e8} \cdot 10^{\,u_{\text{destino}}}}{10^{8} \cdot 10^{\,u_{\text{origen}}}}\right)
```

- u es la escala de cada moneda y rate\_e8 la tasa multiplicada por 100,000,000. Se convierte una vez, sobre el total, y toda cifra convertida muestra la fecha y la fuente de la tasa. Sin tasa no hay consolidado.
- **Dato informativo (M8)**: si hay un faltante en una moneda y dinero utilizable en otra, Inicio lo indica ("Tienes US$ 400 en cuentas utilizables, unos S/ 1,500 al tipo de cambio que registraste"). No cambia D ni F.

### R16 · Préstamos (A5)

Un préstamo se registra con un nombre personalizado, su moneda, el capital recibido K₀, la fecha y la cuenta donde entró. El cronograma de cuotas es opcional. No se piden números de crédito ni datos de la entidad.

```latex
K(d) = K_0 - \sum_{\text{pagos de capital} \le d} k_j \pm \sum \text{ajustes de capital}
```

- **Cuota** = capital k + interés i + comisión o seguro c. El capital es una transferencia de la cuenta al préstamo; el interés y la comisión son gastos de "Intereses y comisiones". FINCAL no calcula intereses: el desglose se copia del cronograma del banco (P5).
- **Cuota sin desglose**: si el usuario solo conoce el total, la cuota cuenta completa en C y en SP, y se trata provisionalmente como capital: baja la cuenta y baja K en el mismo importe.
- **Conciliación del préstamo**: el usuario anota el capital pendiente que indica el banco, K\_banco. Sea P\_sd lo pagado en cuotas sin desglose desde la conciliación anterior. La parte i = min(max(0, K\_banco − K\_calculado), P\_sd) eran intereses y comisiones: se registra como gasto de "Intereses y comisiones" en la fecha de la conciliación y vuelve a sumarse a K (reclasificación). Cualquier otra diferencia es un ajuste de capital, que no es gasto, y se avisa al usuario.
- El sistema muestra por separado el **capital pendiente**, los **intereses pagados**, las **comisiones pagadas** y las **cuotas futuras**.
- Si hay cuotas sin desglose, FINCAL recuerda conciliar el préstamo cada 3 meses y avisa si el capital calculado llega a cero mientras quedan cuotas (N3). Los préstamos aparecen en "Deudas", junto a las tarjetas, solo si existen. No son un módulo aparte.

### R17 · Conciliación de cuentas (A2)

El usuario anota el saldo que indica su banco, o el efectivo contado, S\_b, en una fecha f:

```latex
\delta = S_b - R_a(f)
```

- Se guardan la fecha, el saldo anterior R\_a(f), el saldo conciliado S\_b, la diferencia δ, un motivo opcional y el dispositivo. A partir de f, δ forma parte de R1.
- Una conciliación no es ingreso ni gasto, no altera Análisis y aparece en el historial "Conciliaciones" de la cuenta. Es inmutable: solo se revierte con otra conciliación, que también queda registrada.
- **Nunca modifica movimientos en silencio.** Si después se registra un movimiento con fecha igual o anterior a la última conciliación, la app pregunta "¿Ya estaba reflejado en la conciliación del 31 dic?". Si la respuesta es sí, afecta = falso: cuenta en Análisis, pero no cambia el saldo. Si es no, cambia el saldo y se sugiere conciliar de nuevo.
- Al editar o borrar un movimiento con fecha igual o anterior a la última conciliación, la app ofrece dos opciones explícitas: mantener el saldo conciliado (se registra una conciliación compensatoria con el motivo "Corrección de \<movimiento>") o aceptar que el saldo cambie.
- **Archivar una cuenta (M6)** exige saldo cero, conciliado o transferido.

### Invariantes contables

Son igualdades que el motor debe cumplir **siempre**, con cualquier conjunto de datos. Se comprueban con pruebas automáticas sobre miles de casos generados al azar (sección 8). Si una falla, hay un error de doble conteo o de omisión.

| # | Invariante |
| --- | --- |
| I1 | **Cuenta**: R\_a(t) = saldo inicial + ingresos que afectan − gastos de cuenta que afectan + entradas − salidas + Σ conciliaciones. |
| I2 | **Tarjeta**: deuda − saldo a favor = B (R7), y nunca son ambos mayores que cero. |
| I3 | **Préstamo**: K = K₀ − capital pagado + intereses reclasificados ± ajustes de capital. |
| I4 | **Conservación del patrimonio líquido**, la prueba central contra el doble conteo. Sea N = cuentas + saldos a favor − deudas de tarjetas − capital de préstamos, por moneda. En cualquier periodo: ΔN = ingresos de Análisis − gastos de Análisis + Σ conciliaciones − Σ ajustes de deuda y de capital, sin contar los movimientos marcados como ya incluidos. Transferencias, pagos de tarjeta, disposiciones, préstamos y pagos de capital no cambian N. |
| I5 | **Análisis**: nunca suma pagos de tarjeta, cuotas de compras, capital de préstamos, préstamos recibidos, disposiciones, transferencias, ajustes ni conciliaciones. |
| I6 | **Cuotas**: la suma de las n cuotas es exactamente T, y ninguna difiere de otra en más de una unidad menor. |
| I7 | **Disponible**: D − F = min(U − C − Q, mín SP(d) − Q) en los próximos 92 días; D y F nunca son ambos mayores que cero. |
| I8 | **Ingresos futuros**: D nunca supera U − C − Q, que no depende del importe de ningún ingreso futuro. Tras B1, un ingreso confirmado puede mover D entre 0 y ese valor (por ejemplo, un sueldo mayor que sí cubre la matrícula), pero reducir un ingreso confirmado nunca sube D. Corregido en la fase 2: la redacción anterior ("nunca cambia D") dejó de ser cierta con B1. |
| I9 | **Reserva**: cambiar el importe de un ingreso extraordinario, un préstamo o una disposición nunca cambia Q. |
| I10 | **Idempotencia**: generar las recurrencias o aplicar la misma operación de sincronización dos veces produce lo mismo que hacerlo una vez. |
| I11 | **Una sola curva**: para cualquier fecha d, la cifra de Inicio, el valor del calendario y el punto del gráfico de Análisis son el mismo SP(d). |

### Ejemplo de comprobación (v2.4)

Hoy es 3 dic. Cuenta corriente con S/ 2,000 (utilizable) y ahorros con S/ 5,000 (no utilizable). Reserva por porcentaje: 10 % de los ingresos ordinarios de noviembre (S/ 3,500), es decir, **Q = S/ 350**. Obligaciones: alquiler S/ 1,200 el 5 dic e internet S/ 120 el 10 dic. Ingreso principal: sueldo de S/ 3,500 el día 15 de cada mes, confirmado. Tarjeta "Visa" con todos los datos opcionales (límite S/ 5,000, cierre el 20, pago el 5) y un estado de S/ 450 que vence el 5 dic. Hoy compras S/ 900 en 3 cuotas sin intereses, que vencen el 5 ene, 5 feb y 5 mar. Para poder comprobarlo a mano, no hay otros movimientos.

| Cálculo | Resultado |
| --- | --- |
| Horizonte (R5) | t\_S = 15 dic, así que llega hasta el 14 dic |
| Saldo real · deudas | S/ 7,000 · Visa S/ 1,350 |
| Crédito disponible | 5,000 − 1,350 = S/ 3,650 |
| Comprometido | 1,200 + 450 + 120 = S/ 1,770. La cuota del 5 ene ya no se reserva hoy: la cubre el sueldo del 15 dic. |
| Disponible | 2,000 − 1,770 − 350 = −120, así que **D = S/ 0 y F = S/ 120** |
| Saldo proyectado confirmado | 2,000 hasta el 4 dic · 350 el 5 dic · 230 el 10 dic · 3,730 el 15 dic · 3,430 el 5 ene · 6,930 el 15 ene · 6,630 el 5 feb · 10,130 el 15 feb · 9,830 el 5 mar |
| Comprobación I7 | El mínimo de SP en el horizonte es 230; 230 − 350 = −120, que coincide con F |
| Próximo día de riesgo | 10 dic: faltan S/ 120 |
| Gastos de diciembre en Análisis | Compra 900 + alquiler 1,200 + internet 120 = S/ 2,220. El pago de S/ 450 a la Visa no es gasto. |
| "¿Cuándo podría gastar S/ 600?" | Hoy no. Desde el 15 dic, si recibes el sueldo: simulando la compra ese día, el SP más bajo después sería 2,830 (el 5 ene), por encima de la reserva. |

**Si el sueldo no llega (R6.3).** El 16 dic, con el alquiler, la Visa y el internet ya pagados, U = S/ 230 y el sueldo del 15 dic sigue sin llegar.

| Cálculo | Resultado |
| --- | --- |
| Horizonte | Se extiende hasta el 14 ene (siguiente ocurrencia: 15 ene) |
| Comprometido | Cuota de la Visa del 5 ene: S/ 300 |
| Disponible | D = 0 y F = 300 + 350 − 230 = S/ 420 |
| Pagos sin cubrir | Visa del 5 ene: SP(5 ene) = 230 − 300 = −70, así que faltan **S/ 70** |
| Bajo la reserva | Desde el 16 dic (230 < 350) |
| Si el sueldo llega el 18 dic | U = 3,730; horizonte hasta el 14 ene; C = 300; D = 3,730 − 300 − 350 = **S/ 3,080** |

### Antes y después de las correcciones

| Hallazgo | Escenario | v2.3 | v2.4 |
| --- | --- | --- | --- |
| H1 · Horizonte | Día 2; U = 2,300; Q = 350; tarjeta 800 (día 5), servicios 300 (día 10), sueldo 3,500 (día 30, principal), alquiler 1,200 (día 1 del mes siguiente), tarjeta 800 (día 5 del mes siguiente) | C = 3,100; D = 0; F = 1,150 | Horizonte hasta el día 29; C = 1,100; **D = 850** |
| H1 · Ejemplo de la especificación | El de arriba | F = 420 | F = 120, igual al riesgo real del 10 dic |
| H2 · Conciliación | Al 31 dic, FINCAL dice 1,480.00 y el banco 1,452.30 | No hay forma de corregirlo sin inventar un gasto o tocar el saldo inicial | δ = −27.70; saldo real 1,452.30; gastos de diciembre sin cambio. Si luego se registra una comisión de 27.70 del 20 dic como "ya reflejada", los gastos suben 27.70 y el saldo sigue en 1,452.30 |
| H3 · Compra ya incluida | Deuda inicial 1,350 registrada el 3 dic, que ya incluía una compra de 900 del 2 dic registrada después | Deuda 2,250; crédito 2,750 | Deuda 1,350; crédito 3,650; la compra cuenta una vez en Análisis |
| H4 · Préstamo | Préstamo de 5,000 el 3 dic; cuota de 470 = 420 de capital + 45 de interés + 5 de comisión, el 3 ene | Ingresos de diciembre +5,000; reserva de enero +500 | Ingresos y reserva sin cambio; capital 5,000 que baja a 4,580 el 3 ene; gastos de enero +50 |
| H4 · Disposición de efectivo | 1,000 de la Visa a la cuenta, con comisión de 30 | Ingreso de 1,000 | Cuenta +1,000; deuda de la Visa +1,030; gasto de 30; ingresos sin cambio |
| H5 · Cuotas en meses siguientes | Las cuotas 2 y 3 del ejemplo | SP el 5 feb = 6,930 y el 5 mar = 10,130 (faltan las cuotas) | SP el 5 feb = 6,630 y el 5 mar = 9,830 |
| H6 · Una sola curva | Se añade una venta estimada (prevista) de 500 el 20 dic | Tres curvas: P la incluía; P\_E y P\_I no | Una sola curva SP: la venta no aparece hasta confirmarse |
| M2 · Gratificación | Julio: sueldo 3,500 + gratificación 3,815; reserva del 10 % | Reserva de agosto S/ 731.50 | Reserva de agosto S/ 350 |

### Coherencia entre Inicio, Calendario y Análisis

Cada cifra que aparece en más de una pantalla sale de la misma regla y del mismo `snapshot`. Los componentes reciben valores ya calculados y tienen prohibido recalcularlos.

| Cifra | Inicio | Calendario | Análisis | Regla |
| --- | --- | --- | --- | --- |
| Saldo real | Tarjeta "Saldo real" | Saldo inicial de hoy en el panel del día | Tramo pasado de "Evolución del saldo" | R1 |
| Saldo proyectado confirmado | "Proyectado a fin de mes" = SP(fin de mes) | Saldo de cada día = SP(d) | Tramo futuro de "Evolución del saldo" = SP(d) | R3 |
| Disponible, comprometido, reserva, faltante | Tarjeta "Puedes gastar hoy" y su barra | — | — | R4–R6 |
| Días de riesgo | Alertas y "próximo día de riesgo" | Fondo ámbar (SP < Q) y borde rojo (SP < 0) | — | R11 |
| Ingresos y gastos | Tarjetas "Ingresos del mes" y "Gastos del mes" | Totales del panel del día | Barras por mes y por categoría | R14 |
| Deudas | "Deudas" (tarjetas y préstamos) | Pagos y cuotas en su fecha | Intereses y comisiones como gasto | R7, R16 |

**Reglas de coherencia:**

1. Inicio, Calendario y Análisis usan el mismo alcance por defecto: cuentas utilizables, por moneda. Si el usuario cambia las cuentas en Análisis, la cifra lleva la etiqueta del alcance elegido ("Todas las cuentas").
2. El día de un calendario es la suma de los totales de su panel: saldo inicial + ingresos − gastos = saldo final = SP(d).
3. La suma de los gastos de los días de un mes en el calendario es igual a "Gastos del mes" en Inicio y a la barra del mes en Análisis.
4. Toda pantalla muestra la hora del cálculo. Si llega una sincronización, todas se recalculan con el mismo snapshot nuevo.

## 7. Sincronización y funcionamiento sin conexión

La app siempre lee y escribe primero en la base del dispositivo. Cada cambio se guarda junto con una operación en una cola persistente, en la misma transacción. Por eso, un cambio guardado sobrevive al cierre de la app, a un reinicio o a quedarse sin batería, y se envía a Supabase en cuanto hay red.

### Cómo se cumplen las condiciones de D4

| Condición | Mecanismo |
| --- | --- |
| Registro local | IndexedDB en web; SQLite cifrado (SQLCipher) en Android e iOS. Un único repositorio con la misma interfaz para ambos. |
| Cola de operaciones pendientes | Tabla local `outbox`: id de operación, tabla, id de fila, campos cambiados, revisión base, intentos, último error. Se escribe en la misma transacción que el dato. |
| Sincronización automática | Se dispara al guardar, al abrir la app, al recuperar la red, al volver a primer plano, cada 5 minutos con la app abierta y cuando Realtime avisa de un cambio en otro dispositivo. |
| Identificadores únicos | UUIDv7 generados en el dispositivo; UUIDv5 deterministas para las ocurrencias recurrentes y las cuotas. |
| Prevención de duplicados | Cada operación lleva un `op_id`. El servidor registra en `sync_ops` las operaciones ya aplicadas y, si una llega dos veces, devuelve el mismo resultado sin aplicarla otra vez. Las restricciones únicas de la base son la segunda barrera. |
| Control de conflictos | Fusión campo por campo: si dos dispositivos cambian campos distintos de la misma fila, se conservan ambos cambios. Si cambian el mismo campo, gana el más reciente según un reloj lógico híbrido (HLC), que combina la hora del dispositivo con un contador y se corrige con la hora del servidor: un teléfono con la hora mal configurada no decide (M3). El valor descartado se guarda en `audit_log`. Hay reglas que tienen prioridad (ver abajo). |
| Recuperación ante errores | Reintentos con espera creciente (2 s, 4 s, 8 s… hasta 5 min). Los lotes son pequeños y cada operación se confirma por separado. Una operación que el servidor rechaza por validación se aparta y se muestra al usuario para que la corrija; no bloquea al resto. |
| Nada se pierde al cerrar o reiniciar | La cola está en almacenamiento persistente. En la web se pide `navigator.storage.persist()` y se avisa si el navegador no lo concede. |

### Flujo de una sincronización

1. **Enviar**: la cola se envía en lotes de hasta 100 operaciones a `sync_push`. El servidor valida, aplica con RLS, asigna un `rev` a cada fila y responde operación por operación.
2. **Confirmar**: el dispositivo borra de la cola solo las operaciones confirmadas.
3. **Recibir**: `sync_pull(ultimo_rev)` devuelve todas las filas del usuario con un `rev` mayor, incluidas las borradas, de forma paginada.
4. **Aplicar**: las filas recibidas se fusionan en la base local; si una fila tiene un cambio local todavía en la cola, gana la regla de conflictos.
5. **Recalcular**: el motor vuelve a calcular y se reprograman los recordatorios locales.

### Reglas de conflicto con prioridad

Se aplican en este orden, y la primera que corresponde decide (M4):

1. **Borrado explícito**: si un dispositivo borra una fila, el borrado gana. Si la fila estaba realizada en otro dispositivo, esa versión queda en `audit_log` y se avisa al usuario con la opción de restaurarla. Nada se pierde sin aviso.
2. **Lo realizado gana a cualquier edición**: si un dispositivo marcó un movimiento o un pago como realizado y otro lo editó o reprogramó, se conserva "realizado" con su fecha real.
3. **Conciliaciones y ajustes** no entran en conflicto: solo se insertan, nunca se editan.
4. **Resto de campos**: fusión campo por campo con HLC.
5. **Ocurrencias recurrentes**: el id determinista hace que dos dispositivos generen la misma fila, no dos.
6. **Configuración** (reserva, ingreso principal, módulo de tarjetas): gana el último cambio por HLC.

### Multiusuario en el dispositivo

- La base local se crea **por usuario** (nombre con el `user_id`). Si alguien cierra sesión y entra otra persona en el mismo equipo, nunca verá los datos de la anterior.
- Al cerrar sesión con operaciones pendientes, la app avisa ("Hay 3 cambios sin sincronizar") y deja elegir entre sincronizar primero o descartarlos. Luego borra la base local y las llaves.
- Al eliminar la cuenta, el servidor invalida las sesiones y cada dispositivo borra su base al detectarlo.

### Notificaciones

- **Locales** (Capacitor Local Notifications): recordatorios de vencimientos y pagos de tarjeta programados en el propio teléfono. Funcionan sin conexión y se reprograman tras cada sincronización.
- **Push** (FCM en Android, APNs en iOS, Web Push en la PWA instalada): un proceso por lotes calcula en el servidor las alertas de saldo insuficiente y atrasos.
- Con "notificaciones discretas" activado, los avisos no muestran importes.

### Alternativa descartada: PowerSync

PowerSync resolvería la cola y la descarga, pero su SDK para Capacitor figura como alfa en su [documentación](https://docs.powersync.com/intro/examples) y agregaría un servicio externo con costo. Como el modelo de datos no depende del motor de sincronización, podría adoptarse más adelante si la solución propia se queda corta.

## 8. Plan de desarrollo por fases

Ahora son diez fases: las tarjetas tienen la suya, después de cuentas y movimientos y antes de Inicio. El motor (fase 2) y el backend multiusuario (fase 3) van antes que cualquier pantalla (D6). Ninguna fase empieza sin que hayas aprobado la anterior.

| Fase | Entrega | Criterio para aprobarla |
| --- | --- | --- |
| 1. Especificación y diseño | Esta especificación aprobada, con tokens de diseño, casos de prueba y requisitos legales. | Apruebas formalmente la v2.3, las correcciones C1–C9 y el traslado de las maquetas a la fase 4. |
| 2. Motor financiero | `packages/engine`: R1–R15, incluidas tarjetas, reserva, recurrencias, simulador y alertas. Sin interfaz. | Todas las pruebas pasan, incluido el ejemplo de la sección 6; cobertura de 95 % o más. |
| 3. Backend multiusuario y sincronización | Migraciones de las 19 tablas, RLS, triggers, Auth (correo, Google, Apple, doble factor), base local por usuario, `outbox`, `sync_push` y `sync_pull`, exportación y eliminación de cuenta. | Pruebas de aislamiento entre usuarios superadas; pruebas de cierre forzado, reinicio y envío duplicado sin pérdidas ni duplicados. |
| 4. Estructura y calendario | Primero, maquetas de Inicio, Calendario, formulario y Tarjetas, que apruebas antes de programar. Después, esqueleto de la app, registro y primer uso, navegación en computadora y celular, sistema de diseño, Calendario con sus cuatro vistas y el panel del día. | El calendario muestra saldos del motor con datos reales, en pantallas de 375 px y de 1440 px. |
| 5. Movimientos, cuentas y recurrencias | Formularios, lista, transferencias, reglas recurrentes con todas sus ediciones. | Un gasto se registra en 3 toques o menos; editar "esta" y "las siguientes" no genera duplicados. |
| 6. Tarjetas de crédito | Activar y desactivar; alta con nombre, deuda y moneda; datos opcionales; compras, cuotas, pagos, actualización manual de la deuda, estados de cuenta y recordatorios. | Los totales coinciden con R7–R9; al desactivar el módulo no se pierden datos y las deudas siguen proyectadas. |
| 7. Inicio, simulador y alertas | Dashboard completo, barra del disponible, simulador con "¿cuándo podría?", centro de alertas. | Las cifras de Inicio coinciden con las del motor en todos los casos de prueba. |
| 8. Análisis y exportación | Gráficos, filtros, comparación de periodos, exportación CSV. | Los totales de Análisis cuadran con Movimientos para cualquier filtro. |
| 9. Móvil y PWA | PWA instalable, proyectos Android e iOS, notificaciones locales y push, SQLite cifrado, biometría. | La app instalada funciona sin red y sincroniza al reconectar en los tres destinos. |
| 10. Pruebas integrales y lanzamiento | Pruebas extremo a extremo, auditoría de seguridad, pruebas de carga, revisión legal, beta cerrada, fichas de tienda, APK firmado, envío a App Store. | Lista de verificación de lanzamiento completa y beta sin errores graves. |

### Etapas de lanzamiento y costos

FINCAL se puede probar contigo y con tu familia sin gastar nada y sin aprobación de Google ni de Apple, porque la versión web (PWA) no pasa por ninguna tienda. Las tiendas llegan después, cuando la app esté validada.

| Etapa | Quién la usa | Cómo se instala | Costo | Qué hace falta |
| --- | --- | --- | --- | --- |
| A. Prueba personal | Tú | Navegador, en local y en la nube | US$ 0 | Cuentas gratuitas de Supabase y de Cloudflare. |
| B. Familia | Tú y tus hermanos | PWA instalable desde el navegador en Android, iPhone y computadora, en un subdominio gratuito (`fincal.pages.dev` o similar) | US$ 0 | Solo un enlace. Sin tiendas ni aprobaciones. Cada persona crea su cuenta y acepta los términos de prueba. |
| C. Android en Google Play | Prueba cerrada y después público | Google Play | US$ 25, un solo pago | Cuenta personal con DNI (unos 3 días hábiles de verificación). Prueba cerrada con al menos 12 personas durante 14 días seguidos antes de publicar. |
| D. iPhone en App Store | Público | App Store | US$ 99 al año | Membresía individual de Apple y una Mac con Xcode para compilar. |
| E. Crecimiento | Muchos usuarios | Todas | Supabase Pro, desde US$ 25 al mes | Solo cuando se acerquen los límites gratuitos o se necesiten copias automáticas y un servicio sin pausas. |

**Límites del plan gratuito que afectan al diseño:**

- Base de datos de 500 MB y 50,000 usuarios activos al mes. Para la familia y los primeros usuarios sobra.
- Un proyecto gratuito se pausa tras una semana sin actividad. Con uso diario no pasa, pero si ocurre, los datos no se pierden: el proyecto se reactiva desde el panel.
- Solo 2 proyectos activos: desarrollo en local y un proyecto en la nube (sección 1).
- Copias de seguridad: en la etapa gratuita se programa una exportación semanal propia de la base, cifrada antes de salir del servidor, guardada en un almacenamiento privado al que solo accede el responsable y borrada a los 30 días (L5).
- Una regla adicional: aunque sea una prueba familiar, los datos son reales y personales. Se aplican las mismas medidas de seguridad de la sección 1, y los datos de demostración siguen claramente marcados.

**Sobre Android fuera de Google Play:** Google empezará a exigir en 2027, en todo el mundo, que toda app instalada en un teléfono Android certificado provenga de un desarrollador verificado, incluso si no se descarga de Play. Por eso no se propone repartir archivos APK sueltos: la familia usa la PWA, y la app nativa de Android llega por Google Play en la etapa C.

Fuentes: [planes de Supabase](https://supabase.com/pricing), [prueba cerrada de Google Play](https://support.google.com/googleplay/android-developer/answer/14151465), [verificación de identidad en Play](https://support.google.com/googleplay/android-developer/answer/9198012), [membresía de Apple](https://developer.apple.com/help/account/membership/program-enrollment/), [verificación de desarrolladores Android](https://developer.android.com/developer-verification/guides).

### Pruebas que se escriben antes de programar cada parte

**Motor (fase 2)**

- Saldo real con saldo inicial fechado y movimientos anteriores a esa fecha (deben ignorarse).
- Un ingreso previsto o pendiente no aumenta el disponible hasta confirmarse; un ingreso atrasado sale de la proyección.
- Reserva fija y por porcentaje: mes anterior sin ingresos, con piso, usuario nuevo (provisional), ingresos en USD sin tipo de cambio.
- Transferencia entre cuentas utilizables (el disponible no cambia) y hacia el ahorro (el disponible baja).
- Recurrencia mensual el día 31 en febrero, bisiesto y no bisiesto; quincenal; cada 10 días; generar dos veces sin duplicar.
- Editar "esta y las siguientes" cuando hay ocurrencias ya pagadas antes de la fecha de corte.
- Tarjeta: compra el mismo día del cierre; cierre el 31 en un mes de 30 días; cuotas con offset 0 y 1; S/ 100.00 en 3 cuotas (33.34 + 33.33 + 33.33).
- Tarjeta: el pago no es gasto y la compra se cuenta una sola vez en Análisis; pago parcial con arrastre; devolución; estado corregido con la cifra del banco (un solo ajuste, sin doble corrección); ajuste manual de la deuda que no aparece como gasto; tarjeta solo con nombre y deuda (se reserva completa), solo con día de pago, y con cierre y pago; cuotas con intereses (la diferencia T − P cuenta una sola vez como interés); tarjeta en USD sin cuentas en USD (faltante en USD, sin conversión); agregar el día de pago a una tarjeta sin fecha (la reserva no se duplica).
- Módulo de tarjetas desactivado con deuda pendiente: la deuda sigue en el comprometido y en las alertas.
- Importes que fallarían con punto flotante, como 0.10 + 0.20 sumados mil veces.
- Cambio de día a medianoche en Lima frente a UTC.

**Backend y sincronización (fase 3)**

- El usuario A no puede leer, crear, modificar ni referenciar filas del usuario B, ni directamente ni a través de llaves foráneas o RPC.
- La misma operación enviada dos veces se aplica una sola vez.
- Cerrar la app a mitad de una sincronización y reiniciar el dispositivo: no se pierde nada.
- Dos dispositivos editan sin conexión la misma fila, campos distintos y el mismo campo; un pago marcado como realizado nunca se pierde.
- Cerrar sesión y entrar con otro usuario en el mismo equipo no deja ver datos del anterior.
- Eliminar la cuenta borra todas sus filas en todas las tablas.

### Pruebas de la versión 2.4

Cada prueba tiene un resultado exacto. Se escriben en la fase 2, antes de programar la regla correspondiente.

| # | Grupo | Caso | Resultado esperado |
| --- | --- | --- | --- |
| T1 | Doble conteo | Compra con tarjeta de 900 y pago de 900 desde la cuenta | Gastos +900 una sola vez; cuenta −900; deuda 0; I4 se cumple |
| T2 | Doble conteo | Compra de 900 anterior a la deuda inicial, marcada como ya incluida | Deuda y crédito disponible sin cambio; gastos +900 |
| T3 | Doble conteo | La misma compra, marcada como no incluida | Deuda +900 |
| T4 | Doble conteo | Compra de 1,000 en 3 cuotas | Cuotas de 333.34, 333.33 y 333.33; gasto de 1,000 una sola vez, en la fecha de compra |
| T5 | Doble conteo | Cuotas con intereses: precio 1,000, total 1,090 | Deuda +1,090; gasto de 1,000 en su categoría y 90 en "Intereses y comisiones", ambos en la fecha de compra |
| T6 | Doble conteo | 10,000 conjuntos de datos generados al azar | I1 a I6 se cumplen en todos |
| T7 | Conciliación | FINCAL 1,480.00; banco 1,452.30 | δ = −27.70; saldo 1,452.30; gastos sin cambio |
| T8 | Conciliación | Comisión de 27.70 registrada después como "ya reflejada" | Gastos +27.70; saldo sigue en 1,452.30 |
| T9 | Conciliación | Editar un movimiento anterior y elegir "mantener el saldo conciliado" | Se registra una conciliación compensatoria; el saldo conciliado no cambia |
| T10 | Conciliación | Revertir una conciliación | Nueva fila con el signo contrario; el historial conserva ambas |
| T11 | Conciliación | Tarjeta: actualizar la deuda de 1,350 a 1,400 | Ajuste de +50; deuda 1,400; gastos sin cambio |
| T12 | Conciliación | Corregir un estado con la cifra del banco y después "Actualizar deuda" con la misma cifra | Solo el primero cambia la deuda; el segundo registra diferencia 0 |
| T13 | Préstamos | Préstamo de 5,000 | Cuenta +5,000; deuda 5,000; ingresos y reserva sin cambio (I9) |
| T14 | Préstamos | Cuota de 470 = 420 + 45 + 5 | Cuenta −470; capital 4,580; gastos +50 |
| T15 | Préstamos | Dos cuotas de 470 sin desglose; el banco indica un capital de 4,170 | Capital provisional 5,000 − 940 = 4,060; i = min(max(0, 4,170 − 4,060), 940) = 110, registrado como gasto; capital final 4,170 |
| T16 | Préstamos | Disposición de 1,000 con comisión de 30 | Cuenta +1,000; deuda +1,030; gasto 30; ingresos sin cambio |
| T17 | Préstamos | Préstamo recibido en una cuenta utilizable, sin cuotas dentro del horizonte | D sube en el capital recibido, y Inicio indica que esa parte es dinero prestado |
| T18 | Cuotas en varios meses | Compra de 900 en 3 cuotas, cierre el 20, pago el 5 | Pagos previstos de 300 el 5 ene, 5 feb y 5 mar en SP |
| T19 | Cuotas en varios meses | Compra en 12 cuotas | Los 12 pagos aparecen en SP; en C solo los que vencen dentro del horizonte |
| T20 | Cuotas en varios meses | Tarjeta solo con día de pago, compra en cuotas | La cuota k vence en el k-ésimo día de pago posterior a la compra |
| T21 | Sueldo y obligaciones | Ejemplo de A1: saldo 2,000, pagos antes del sueldo 650, reserva 500 | D = 850 |
| T22 | Sueldo y obligaciones | Ejemplo de la sección 6 | D = 0, F = 120; próximo riesgo el 10 dic |
| T23 | Sueldo y obligaciones | El sueldo del 15 dic no llega (16 dic) | F = 420; Visa del 5 ene sin cubrir por 70 |
| T24 | Sueldo y obligaciones | Sueldo esperado hoy y aún no recibido | Horizonte = hoy; aviso "Sueldo esperado hoy" |
| T25 | Sueldo y obligaciones | El sueldo llega el 18 dic | D = 3,080 |
| T26 | Sueldo y obligaciones | Quincena y fin de mes marcados como principales | El horizonte termina antes de la ocurrencia más cercana de cualquiera de los dos |
| T27 | Sueldo y obligaciones | Sueldo del 30 que se adelanta al 28 | Para la reserva cuenta en su mes programado |
| T28 | Sueldo y obligaciones | Julio con gratificación | Reserva de agosto 350, no 731.50 |
| T29 | Coherencia | Mismo snapshot | "Proyectado a fin de mes" en Inicio = valor del último día en el calendario = punto del gráfico en Análisis |
| T30 | Coherencia | Un mes con 40 movimientos | Suma de gastos de los días del calendario = "Gastos del mes" en Inicio = barra del mes en Análisis |
| T31 | Coherencia | Cambiar las cuentas en Análisis | Inicio y Calendario no cambian; Análisis rotula el alcance elegido |
| T32 | Atrasos | Gasto atrasado marcado como pagado con su fecha real (M1) | Sale de C; el saldo se mueve en la fecha real |
| T33 | Doble conteo | Pago de 500 a una tarjeta con deuda de 300 y después una compra de 150 (M5) | Deuda 0 y saldo a favor 200; tras la compra, saldo a favor 50; I2 se cumple |
| T34 | Conciliación | Archivar una cuenta con saldo o una tarjeta con deuda (M6) | Se impide hasta dejarlos en cero |
| T35 | Monedas | Faltante en soles con dinero utilizable en dólares (M8) | Aparece el dato informativo; D y F no cambian |
| T36 | Análisis | Mes sin ingresos recurrentes (L1) | "Sin ingresos recurrentes registrados", sin división entre cero |
| T37 | Fechas | Dispositivo en otra zona horaria (L2) | "Hoy" sigue la zona del perfil y aparece el aviso |
| T38 | Sueldo y obligaciones | Saldo 2,000; pagos antes del sueldo 650; reserva 500; sueldo 3,000 el día 30; matrícula 3,800 el día 1 (B1) | D = 50; F = 0 hoy; la matrícula queda protegida |
| T39 | Sueldo y obligaciones | Día de pago antes de confirmar la recepción (B3) | El horizonte no avanza al siguiente sueldo; D se calcula igual que el día anterior; aviso "Sueldo esperado hoy" |
| T40 | Análisis | Mes con conciliaciones de −40 y −15 en la cuenta de efectivo (B2) | Gastos sin cambio; línea "Diferencias de conciliación del periodo: −S/ 55" |

## 9. Riesgos técnicos y mejoras

Hay tres riesgos principales. El primero es la sincronización sin conexión, porque es lo más complejo y lo que más puede afectar la confianza en las cifras. El segundo, que las reglas de las tarjetas cambian de un banco a otro. El tercero, las obligaciones de seguridad y legales de una app pública. Los tres se prueban o se revisan antes de construir pantallas encima.

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Conflictos o duplicados al sincronizar | Saldos incorrectos | `op_id` con registro en el servidor, ids deterministas, restricciones únicas, fusión campo por campo, `audit_log`, pruebas con dos dispositivos simulados. |
| Fuga de datos entre usuarios | Grave: confianza y sanciones legales | RLS en todas las tablas, triggers de pertenencia, pruebas automáticas de aislamiento en cada cambio, llave de servicio fuera de la app, auditoría antes del lanzamiento. |
| Cada banco aplica reglas distintas (cierre en día hábil, primera cuota, redondeo, intereses) | Estados de cuenta que no coinciden con el del banco | Offset de cuotas por tarjeta, "corregir con la cifra del banco" (registrado como ajuste) y no calcular intereses (P5). FINCAL organiza tus pagos; no reemplaza el estado de cuenta oficial. |
| Tarjetas registradas sin fechas ni límite | Proyección de pagos menos precisa | Sin día de pago, la deuda se reserva completa (P8), lo que es conservador pero nunca optimista. La app sugiere completar los datos, sin exigirlo. |
| Reserva por porcentaje inestable si los ingresos varían mucho | El disponible cambia bruscamente de un mes a otro | Usar el mes anterior completo (P1) y permitir un piso mínimo. |
| Errores de fechas por zona horaria | Un gasto aparece en otro día | Fechas de calendario sin hora, "hoy" en la zona del usuario, pruebas alrededor de medianoche. |
| PWA en iOS: el sistema puede borrar los datos locales y el push solo funciona con la PWA instalada | Pérdida de cambios no sincronizados; avisos que no llegan | Almacenamiento persistente, sincronización inmediata, app nativa como vía principal en iPhone. |
| Cambios en las reglas de Apple (escenas obligatorias desde iOS 27, fin de CocoaPods) | Bloqueo al publicar | Capacitor 8.5 o superior con Swift Package Manager desde el inicio. |
| Registros falsos, abuso y costos que crecen con los usuarios | Gasto en infraestructura | CAPTCHA, límites por usuario, sincronización por deltas, generación de recurrencias bajo demanda, alertas de costo en Supabase. |
| Cumplimiento de la Ley 29733 y su reglamento | Sanciones; rechazo en las tiendas | Política de privacidad, consentimiento, eliminación de cuenta desde la app, procedimiento ante incidentes y revisión por un abogado en la fase 1. |
| FullCalendar v7 es una versión reciente | Fallos en temas o en modo oscuro | Versión exacta fijada y envuelta en un componente propio. |
| Rendimiento con años de datos | Lentitud en teléfonos modestos | Saldos por mes en caché, motor en un Web Worker, meta de menos de 50 ms para 10,000 movimientos. La caché se invalida desde el mes de cualquier movimiento editado (L4). |
| Crecimiento del alcance | Retrasos | El MVP termina en la fase 8. Todo lo que no esté en esta especificación se anota para después. |

### Mejoras para después del MVP

- **Tipos de cambio automáticos** desde fuentes oficiales, con saldo consolidado en soles.
- **Importación de estados de cuenta** (bancos y tarjetas) en CSV o Excel, con detección de duplicados.
- **Metas de ahorro** con la tabla `reserves`, descontadas del disponible.
- **Presupuestos por categoría** con aviso cuando te acercas al límite.
- **Registro rápido por texto o voz**: "almuerzo 25 efectivo".
- **Cuentas compartidas** en pareja o familia, con permisos por cuenta.
- **Widget** de "disponible hoy" en la pantalla de inicio del teléfono.
- **Otros idiomas y monedas**: ya está preparado gracias a la tabla `currencies` y a la escala por moneda.

### Preguntas del lanzamiento

Resueltas el 3 dic: gratuita sin plan de pago (Q1), persona natural (Q2), etapa gratuita con Supabase y Cloudflare (Q3) y solo español (Q4). Están en el registro de decisiones y en las etapas de la sección 8.
