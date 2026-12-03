# FINCAL — Auditoría técnica y financiera de la Fase 1

2026-12-03 · @carlos

## Veredicto

La base de FINCAL es sólida, pero **no recomiendo empezar la fase 2 sin corregir seis hallazgos de severidad alta**. Todos afectan cifras que el usuario verá a diario. Lo esencial resiste la auditoría: cuentas y tarjetas nunca se mezclan, compra y pago no se cuentan dos veces, los importes son enteros y cada usuario está aislado por RLS.

El problema más grave es de diseño financiero, no de cálculo. Con el horizonte actual, una persona que cobra un sueldo mensual verá "Puedes gastar hoy: S/ 0" y un déficit casi todo el mes, **incluso el día después de cobrar** y aunque no corra ningún riesgo real. Si la cifra central de la app no es creíble, el usuario deja de mirarla.

| Severidad | Hallazgos | Qué significa |
| --- | --- | --- |
| Alta | 6 | Cifras incorrectas o engañosas en situaciones comunes. Hay que corregirlos antes de la fase 2. |
| Media | 8 | Casos reales que la especificación no resuelve. Deben definirse en la v2.4. |
| Baja | 5 | Precisiones que pueden resolverse durante la fase 2. |

Cinco de los hallazgos cambian reglas que ya aprobaste o que dependen de ti. Están al final, como decisiones A1–A5.

## Alcance, método y límites

Se auditó la versión definitiva 2.3 de la especificación, con todas sus decisiones (D1–D10, P1–P9, Q1–Q4) y las correcciones C1–C9. No se auditó código, porque todavía no existe.

| Perspectiva | Qué se comprobó |
| --- | --- |
| Director financiero | Si "disponible", "comprometido" y "reserva" responden bien a la pregunta "¿cuánto puedo gastar?" a lo largo de un mes real. |
| Contador | Que cada hecho económico (compra, pago, ajuste, préstamo, transferencia, devolución) se registre una sola vez y en el lugar correcto, y que los saldos se puedan conciliar con el banco. |
| Analista financiero | Que las fórmulas R1–R15 sean coherentes entre sí, que no haya ambigüedades sobre qué curva se muestra y que el redondeo sea seguro. |
| Especialista Fintech | Que el producto funcione con usuarios reales, en Perú (gratificaciones, CTS, dos monedas) y entre varios dispositivos. |
| Auditor de sistemas | Riesgos de datos incorrectos por sincronización, relojes, conflictos, cachés y afirmaciones de seguridad que no se pueden garantizar. |

**Método.** Se recorrieron las reglas con escenarios numéricos: un mes completo de una persona con sueldo mensual, el ejemplo de la sección 6, una tarjeta registrada con deuda que ya incluía compras, un mes con gratificación y dos dispositivos editando sin conexión.

**Límite de independencia.** Esta auditoría la hace el mismo asistente que redactó la especificación, así que no reemplaza una revisión externa. Antes del lanzamiento público conviene que un contador o analista financiero independiente revise las reglas R1–R15 y el ejemplo de comprobación.

## Hallazgos de severidad alta

### H1 · El disponible estricto queda en cero casi todo el mes (CFO)

R5 define el horizonte como "lo más lejano entre fin de mes, hoy + 30 días y el próximo vencimiento de tarjeta". En modo estricto no cuenta el próximo sueldo, pero sí los gastos del mes siguiente que ese sueldo va a cubrir. El resultado es un faltante permanente.

**Escenario.** Hoy es el día 2. Cobraste el sueldo el día 30 y pagaste el alquiler el 1. En la cuenta quedan S/ 2,300 y la reserva es de S/ 350. Pendientes: tarjeta S/ 800 (día 5), servicios S/ 300 (día 10), sueldo S/ 3,500 (día 30, pendiente), alquiler S/ 1,200 (día 1 del mes siguiente), tarjeta S/ 800 (día 5 del mes siguiente).

| Cálculo | Regla actual (horizonte hasta el día 5 del mes siguiente) | Propuesta (horizonte hasta el próximo ingreso principal, día 30) |
| --- | --- | --- |
| Comprometido | 800 + 300 + 1,200 + 800 = S/ 3,100 | 800 + 300 = S/ 1,100 |
| Disponible | 2,300 − 3,100 − 350 → **S/ 0, faltante S/ 1,150** | 2,300 − 1,100 − 350 = **S/ 850** |
| ¿Hay riesgo real? | No: con el sueldo, el saldo más bajo del mes es S/ 1,200 (día 10) | Gastando los S/ 850, el día 10 quedan justo S/ 350, la reserva |

Con el ejemplo de la propia especificación pasa lo mismo: la regla actual informa un faltante de S/ 420, mientras que la propuesta informa S/ 120, que es exactamente el riesgo real del 10 de diciembre.

**Recomendación (decisión A1).** El usuario marca un ingreso recurrente como **ingreso principal** (normalmente el sueldo). El horizonte del disponible termina el día anterior a su próxima fecha. Eso no suma ningún ingreso futuro al disponible: solo deja de reservar hoy lo que pagará el próximo sueldo, así que respeta D2. Para cubrir el riesgo de que el sueldo no llegue, una alerta condicional avisa: "Si el sueldo del 30 no llega, faltarán S/ 1,200 el día 1". Sin ingreso principal definido, se mantiene la regla actual.

### H2 · Las cuentas no se pueden conciliar con el banco (Contador)

Las tarjetas tienen "Actualizar deuda" (P9), pero las cuentas no tienen nada equivalente. En la práctica, el saldo real se desvía del banco por gastos olvidados, comisiones, intereses o redondeos. Hoy, el único arreglo posible sería inventar un gasto o editar el saldo inicial, lo que deforma el análisis o la historia. Después de unas semanas, el "saldo real" deja de serlo.

**Recomendación (decisión A2).** "Conciliar saldo" en cada cuenta, con el mismo mecanismo que P9: se guarda la fecha, el saldo calculado, el saldo del banco, la diferencia y un motivo. Es un ajuste: no cuenta como ingreso ni como gasto. Inicio muestra cuántos días lleva cada cuenta sin conciliar.

### H3 · La misma compra puede sumarse dos veces a la deuda de la tarjeta (Contador)

D10 pide registrar la deuda actual al crear la tarjeta, y P9 permite actualizarla a mano. Ninguna regla dice qué pasa con una compra fechada **antes** de esos momentos.

**Escenario.** El 3 dic registras la Visa con deuda S/ 1,350, que ya incluye una compra de S/ 900 del 2 dic. Luego registras esa compra para verla en Análisis. Resultado: la deuda sube a S/ 2,250 y el crédito disponible baja a S/ 2,750, cuando debería ser S/ 3,650. El disponible también reserva S/ 900 de más.

**Recomendación.** Aplicar a las tarjetas la misma regla que R1 ya usa en las cuentas. Una compra con fecha igual o anterior a la deuda inicial o al último ajuste se considera incluida en esa deuda: cuenta como gasto en Análisis, pero no la aumenta. Al guardarla, la app pregunta: "¿Esta compra ya estaba incluida en la deuda que registraste?".

### H4 · Disposiciones de efectivo y préstamos se contarían como ingresos (Contador)

No existe ninguna forma de registrar dinero que entra a una cuenta pero es deuda: una disposición de efectivo con la tarjeta, un préstamo personal o un adelanto de sueldo. Si el usuario lo registra como ingreso, infla los ingresos del mes, el ahorro estimado y la reserva por porcentaje (P1). Si no lo registra, el saldo de la cuenta no cuadra con el banco.

**Recomendación.** Agregar dos movimientos:

- **Disposición de efectivo**: una transferencia de la tarjeta a una cuenta. Sube la deuda y sube el saldo, y no es ingreso.
- **Financiamiento recibido**: dinero que entra a una cuenta marcado como deuda, por ejemplo un préstamo. Sube el saldo, pero no cuenta como ingreso en Análisis ni en la reserva. Sus cuotas se registran como pagos recurrentes. Un módulo completo de préstamos puede quedar para después del MVP.

### H5 · Las proyecciones largas no incluyen pagos de tarjeta (Analista)

R9 solo genera pagos de tarjeta previstos "por cada vencimiento dentro del horizonte". Pero el gráfico de Inicio llega a 12 meses y las alertas a 90 días. Fuera del horizonte desaparecen las cuotas futuras, así que esas curvas resultan más optimistas de lo real. Una compra en 12 cuotas solo pesaría en el primer mes de la proyección.

**Recomendación.** El motor genera los pagos previstos de tarjeta en toda la ventana que se proyecta. El horizonte solo limita qué entra en C, no qué entra en la curva.

### H6 · No está definido qué saldo proyectado se muestra (Analista)

R3 define tres curvas: P(d), que incluye ingresos previstos y pendientes; P_E(d), sin ingresos futuros; y P_I(d), solo con pendientes. El calendario dice "saldo proyectado del día", el gráfico "proyectado" y la tarjeta de Inicio "proyectado a fin de mes", pero no se dice cuál. Si cada pantalla usa una distinta, el mismo día mostraría cifras diferentes. Además, P(d) suma ingresos *estimados*, que es justo lo que D2 quiere evitar.

**Recomendación.** Una sola curva pública: **P_I(d)**, en calendario, gráfico, Inicio y alertas. Los ingresos previstos (estimados) solo aparecen como línea punteada opcional, rotulada "si se cumplen las estimaciones". P(d) sale del vocabulario de la app.

## Hallazgos de severidad media

Son casos reales que la especificación no resuelve o resuelve a medias. No rompen las fórmulas principales, pero producirían cifras dudosas o comportamientos indefinidos.

| # | Perspectiva | Hallazgo | Recomendación |
| --- | --- | --- | --- |
| M1 | Contador | Un gasto atrasado se trata "como si venciera hoy" para siempre. Muchos de ellos ya se pagaron y el usuario olvidó marcarlos, así que se acumulan y bajan el disponible sin motivo. | La misma alerta que D5 para los ingresos: "¿Ya lo pagaste?", con las opciones marcar como pagado (con fecha real), reprogramar o cancelar. |
| M2 | CFO (Perú) | Con P1, la reserva por porcentaje se duplica en agosto y enero, porque julio y diciembre traen gratificación. Con un sueldo de S/ 3,500 y una reserva del 10 %, en agosto la reserva pasa de S/ 350 a unos S/ 730 (sueldo más gratificación y su bonificación extraordinaria). La CTS de mayo y noviembre también la inflaría si se registra como ingreso. | Decisión A3: calcular la base con los ingresos **ordinarios** del mes anterior, excluyendo los marcados como "extraordinarios" (gratificación, CTS, bonos) y los que entran en cuentas no utilizables. Alternativa: el promedio de los tres últimos meses completos. |
| M3 | Auditor | La fusión campo por campo decide qué cambio gana usando la hora de cada dispositivo. Si un teléfono tiene la hora mal configurada, sus cambios ganarán o perderán siempre. | Usar relojes lógicos híbridos (HLC), que combinan la hora con un contador y se corrigen con la hora del servidor. |
| M4 | Auditor | Dos reglas de conflicto chocan: "lo realizado gana" y "el borrado gana". Si un dispositivo marca un pago como realizado y otro lo borra, no está definido qué pasa. | Orden explícito: 1) un borrado explícito gana, pero el movimiento realizado queda en `audit_log` y se avisa con la opción de restaurar; 2) lo realizado gana a cualquier edición; 3) el resto, por campo con HLC. |
| M5 | Contador | Si el usuario paga más de lo que debe o recibe una devolución mayor que la deuda, la fórmula de R7 da una deuda negativa y un crédito disponible mayor que el límite. | Definir el **saldo a favor**: deuda mínima 0 y saldo a favor aparte, que se consume con las siguientes compras. No suma al saldo real, porque no es dinero en una cuenta. |
| M6 | Contador | No está definido qué pasa al archivar una cuenta con saldo o una tarjeta con deuda. D8 cubre la desactivación del módulo, pero no el archivo de una tarjeta. | No se puede archivar con saldo o deuda distintos de cero sin antes conciliar o transferir. Lo archivado no aparece en la interfaz, pero su historia sigue en Análisis. |
| M7 | Auditor (seguridad) | La especificación dice que "ninguna persona del equipo de FINCAL puede ver importes". Técnicamente no es cierto: quien administra el proyecto de Supabase puede leer la base. Es una política, no una garantía técnica, y no debería prometerse así en la política de privacidad. | Redactarlo como compromiso verificable: acceso administrativo solo para mantenimiento, con doble factor y registro de cada acceso. Evaluar el cifrado de extremo a extremo después del MVP. |
| M8 | CFO | Quien tiene ahorros en dólares y gastos en soles verá un faltante en soles aunque tenga dinero suficiente en dólares, porque P6 y R15 prohíben convertir automáticamente. | Mantener la regla, pero agregar un dato informativo: "Tienes US$ 400 en cuentas utilizables; al tipo de cambio que registraste equivalen a S/ 1,500". No cambia el disponible. |

## Hallazgos de severidad baja

| # | Perspectiva | Hallazgo | Recomendación |
| --- | --- | --- | --- |
| L1 | Analista | "% de ingresos comprometido" divide por los ingresos recurrentes. Si no hay ninguno, la división es entre cero. | Mostrar "sin ingresos recurrentes registrados" en lugar de una cifra. |
| L2 | Fintech | No está dicho si "hoy" se calcula con la zona horaria del teléfono o con la del perfil. Un usuario de viaje, o con dos dispositivos configurados distinto, vería "hoy" diferente en cada uno. | Usar siempre la zona horaria del perfil, y avisar si el dispositivo está en otra. |
| L3 | Analista | No hay un criterio para elegir entre ingreso "previsto" y "pendiente", y de eso dependen P_I y "¿cuándo podría?". | Pendiente: un ingreso acordado o exigible (sueldo con contrato, factura emitida). Previsto: un ingreso estimado o incierto. Al crear un sueldo recurrente, el estado por defecto es pendiente. |
| L4 | Auditor | La caché de saldos por mes (sec. 9) puede quedar desactualizada si se edita un movimiento antiguo. | Invalidar la caché desde el mes del movimiento editado en adelante. Agregar una prueba que edite un movimiento de hace dos años. |
| L5 | Auditor (seguridad) | La copia semanal propia de la etapa gratuita contiene datos financieros reales de la familia. No se dice dónde se guarda ni quién puede leerla. | Cifrar la copia antes de que salga del servidor, guardarla en un almacenamiento privado con acceso limitado a ti y borrar las de más de 30 días. |

## Lo que resiste la auditoría

Estas partes se probaron con escenarios y no necesitan cambios:

- **Compra y pago de tarjeta sin doble conteo (P2, R9).** En todos los escenarios, cada sol de una compra aparece una vez como gasto (al comprar) y una vez como salida de la cuenta (al pagar), en dominios separados. El total gastado y el total pagado cuadran al cerrar la deuda.
- **Activos y deudas separados.** Ninguna fórmula resta la deuda del saldo real. El disponible solo descuenta pagos previstos y deuda sin fecha, y cada importe una vez (C1).
- **Aritmética entera.** Los repartos de cuotas cuadran al céntimo (S/ 100 en 3 cuotas: 33.34 + 33.33 + 33.33) y el redondeo bancario solo aparece en conversiones, reserva y cuotas.
- **Separación de monedas (P6, R15).** No hay ningún camino que sume soles y dólares sin una tasa explícita.
- **Recurrencias sin duplicados.** Los ids deterministas y la restricción única resisten la generación repetida y desde dos dispositivos.
- **Reservas recalculadas, no guardadas (P8).** Agregar el día de pago a una tarjeta mueve la reserva sin duplicarla.
- **Ajustes fuera de Análisis (P9).** Corregir la deuda no altera ingresos ni gastos.
- **Aislamiento multiusuario.** RLS en todas las tablas, triggers de pertenencia y funciones de sincronización con los permisos del usuario.
- **Registro mínimo de tarjetas (D10).** Sin número, CVV ni banco, una filtración no expondría medios de pago.

## Mejoras recomendadas y decisiones

### Decisiones que necesito antes de la versión 2.4

| # | Decisión | Propuesta | Hallazgo |
| --- | --- | --- | --- |
| A1 | Horizonte del disponible | Termina el día antes del próximo **ingreso principal** (el sueldo que marques). Alerta condicional si ese ingreso no llega. Sin ingreso principal, se mantiene la regla actual. | H1 |
| A2 | Conciliación de cuentas | "Conciliar saldo" en cada cuenta, como ajuste con historial que no es ingreso ni gasto, igual que P9. | H2 |
| A3 | Base de la reserva por porcentaje | Ingresos ordinarios del mes anterior en cuentas utilizables, sin los marcados como extraordinarios (gratificación, CTS, bonos). | M2 |
| A4 | Saldo proyectado que se muestra | Una sola curva, P_I(d), en toda la app. Las estimaciones, solo como línea punteada opcional. | H6 |
| A5 | Dinero prestado | Dos movimientos nuevos: "disposición de efectivo" y "financiamiento recibido", que no cuentan como ingreso. | H4 |

### Correcciones que aplicaré sin cambiar decisiones

H3 (compras incluidas en la deuda inicial o en un ajuste), H5 (pagos de tarjeta en toda la ventana proyectada), M1 y M3–M8, y L1–L5. Ninguna contradice lo aprobado: completan reglas que estaban incompletas.

### Qué mejoraría además, por orden de prioridad

1. **Explicar cada cifra.** Al tocar "Puedes gastar hoy", mostrar el desglose: saldo utilizable, menos cada compromiso con su fecha, menos la reserva. Una cifra financiera que no se puede explicar no genera confianza, y además permite al usuario detectar un error suyo de registro.
2. **Pruebas de invariantes contables en el motor.** Además de los casos de ejemplo, comprobar con miles de datos generados al azar que siempre se cumple, por ejemplo: deuda final = deuda inicial + compras + intereses − devoluciones − pagos ± ajustes; y saldo final de cada cuenta = saldo inicial + ingresos − gastos ± transferencias ± conciliaciones. Es la forma más fiable de evitar errores de doble conteo.
3. **Conciliación guiada una vez al mes.** Un recordatorio que pida comparar cada cuenta y tarjeta con el banco (A2 y P9). Así los saldos no se desvían con el tiempo.
4. **Prueba de estrés del sueldo.** En el simulador, "¿y si el sueldo llega 5 días tarde?". Para quien vive mes a mes es la pregunta más importante y con A1 se calcula directamente.
5. **Calendario de días convenientes.** Para la sexta pregunta ("¿gastar ahora o esperar?"): al simular una compra, colorear en el calendario los días en que cabría sin bajar de la reserva.
6. **Revisión externa antes del lanzamiento público.** Que un contador o analista independiente revise R1–R15 y los invariantes, porque esta auditoría no es independiente del autor.

Cuando respondas A1–A5, preparo la versión 2.4 de la especificación con todas las correcciones. Aún no se escribe código.

## Segunda auditoría: versión 2.4

Los seis hallazgos altos y los medios y bajos de la primera auditoría quedaron resueltos con reglas, fórmulas, ejemplos y pruebas. Volví a recorrer todos los escenarios y agregué otros nuevos. **Encontré un hallazgo alto nuevo, que nace de A1**: el disponible puede poner en riesgo un pago grande que vence justo después del sueldo. También hay tres hallazgos medios y dos bajos, y seis correcciones sin prueba específica.

### Trazabilidad de la primera auditoría

| Hallazgo | Dónde se resolvió | Prueba | Estado |
| --- | --- | --- | --- |
| H1 · Horizonte | R5, R6 | T21–T26 | Resuelto |
| H2 · Conciliación de cuentas | R1, R17, `balance_adjustments` | T7–T10 | Resuelto |
| H3 · Compras ya incluidas | R1, R7 (`afecta`) | T2, T3 | Resuelto |
| H4 · Préstamos y disposiciones | R7, R10, R16 | T13–T17 | Resuelto |
| H5 · Cuotas en meses siguientes | R3, R8 | T18–T20 | Resuelto |
| H6 · Saldo proyectado único | R3, "Coherencia entre pantallas" | T29–T31 | Resuelto |
| M2 · Gratificación y CTS | R4 | T27, T28 | Resuelto |
| M3, M4 · Relojes y conflictos | Sección 7 | Pruebas de dos dispositivos (fase 3) | Resuelto |
| M7 · Acceso del equipo | Sección 1 | No aplica | Resuelto |
| L3, L4, L5 | Estados, sección 9, sección 8 | No aplica | Resuelto |
| M1, M5, M6, M8, L1, L2 | R2, R7, R17, R15, R14, Convenciones | **Sin prueba específica** | Resuelto en la regla; faltan las pruebas T32–T37 |

### Hallazgos nuevos

**N1 · Alta · CFO: el disponible no protege un pago grande que vence justo después del sueldo.**

A1 deja de reservar hoy lo que vence después del próximo sueldo, porque supone que ese sueldo lo cubrirá. Eso falla cuando la obligación posterior es mayor que lo que el sueldo puede cubrir.

| Dato | Valor |
| --- | --- |
| Saldo utilizable hoy | S/ 2,000 |
| Pagos antes del sueldo | S/ 650 |
| Reserva | S/ 500 |
| Sueldo confirmado (día 30) | S/ 3,000 |
| Matrícula escolar (día 1 del mes siguiente) | S/ 3,800 |
| Disponible con A1 | 2,000 − 650 − 500 = **S/ 850** |
| SP si no gastas nada | 1,350 → 4,350 con el sueldo → **550** tras la matrícula |
| SP el día 1 si gastas los S/ 850 | 550 − 850 = **−300**: no podrías pagar la matrícula aunque cobres el sueldo |
| Lo que realmente puedes gastar | 550 − 500 = **S/ 50** |

**Propuesta (decisión B1):** que el disponible sea el menor de dos límites.

```
D = \max\Big(0,\; \min\big(U - C - Q,\;\; \min_{t \le d \le t + 92} SP(d) - Q\big)\Big)
```

El segundo límite usa los ingresos confirmados solo para **bajar** el disponible, nunca para subirlo, así que respeta D2 y A1. Con los demás ejemplos no cambia nada: el ejemplo de A1 sin matrícula sigue en S/ 850, el escenario H1 sigue en S/ 850 y el ejemplo de la sección 6 sigue en S/ 0 con faltante S/ 120.

**N2 · Media · Contador: las diferencias de conciliación no se ven en Análisis.** Quien usa mucho efectivo tendrá conciliaciones negativas cada mes, porque no registra cada gasto pequeño. Como A2 las deja fuera de Análisis, sus gastos aparecerán siempre por debajo de la realidad, sin que lo sepa. **Propuesta (decisión B2):** mostrar en Análisis, junto a los gastos pero sin sumarse a ellos, una línea "Diferencias de conciliación del periodo: −S/ X". Respeta A2 y le avisa al usuario de que su análisis está incompleto.

**N3 · Media · Analista: un préstamo con cuotas sin desglose que nunca se concilia queda mal calculado.** Cada cuota sin desglose se trata como capital, así que el capital pendiente baja más rápido que en la realidad y los intereses nunca aparecen. **Corrección (sin decisión):** recordar la conciliación del préstamo cada 3 meses y avisar si el capital calculado llega a cero mientras quedan cuotas.

**N4 · Media · Fintech: el día de pago, el disponible sube antes de que llegue el dinero.** La regla "sueldo esperado hoy" reduce el horizonte a hoy, así que la mañana del día de pago el disponible solo descuenta las obligaciones de ese día. Si el sueldo se retrasa un día, los pagos de mañana quedan expuestos. Con B1 el riesgo baja, pero no desaparece. **Propuesta (decisión B3):** el día de pago, mientras no se confirme que llegó, se mantiene el horizonte del día anterior, de modo que el disponible no sube hasta que el dinero entra.

**N5 · Baja · Auditor.** Marcar un movimiento como "ya incluido" no deja rastro de quién ni cuándo lo marcó. **Corrección:** guardarlo en `audit_log` y mostrar en el historial de conciliaciones cuántos movimientos se marcaron así.

**N6 · Baja · Analista.** El horizonte máximo es de 92 días, pero las alertas revisan 90. **Corrección:** usar 92 días en todo el motor.

### Pruebas que faltan

| # | Caso | Resultado esperado |
| --- | --- | --- |
| T32 | Gasto atrasado marcado como pagado con fecha real (M1) | Sale de C; el saldo se mueve en la fecha real |
| T33 | Pago de 500 a una tarjeta con deuda de 300 (M5) | Deuda 0; saldo a favor 200; la siguiente compra de 150 deja saldo a favor 50 |
| T34 | Archivar una cuenta con saldo o una tarjeta con deuda (M6) | Se impide hasta dejarlos en cero |
| T35 | Faltante en soles con dinero en dólares (M8) | Aparece el dato informativo y D no cambia |
| T36 | Mes sin ingresos recurrentes (L1) | "Sin ingresos recurrentes registrados", sin división entre cero |
| T37 | Dispositivo en otra zona horaria (L2) | "Hoy" sigue la zona del perfil y aparece el aviso |
| T38 | Escenario N1 (si se aprueba B1) | D = 50 |

### Qué mejoraría, por prioridad

1. **Aprobar B1.** Es la única corrección que cambia una cifra que el usuario usa para decidir.
2. **Agregar las pruebas T32–T38** antes de empezar la fase 2.
3. **Aprobar B3**, para que el disponible nunca suba antes de que llegue el dinero.
4. **Aprobar B2**, para que Análisis no oculte el gasto no registrado.
5. **Corregir N3, N5 y N6**, que no requieren decisión.
6. **Mantener la recomendación de explicar cada cifra** (el desglose de "Puedes gastar hoy"). No requiere reglas nuevas y es la mejor defensa contra errores de registro del propio usuario; corresponde a la fase 7.
7. **Revisión externa** de R1–R17 y de los invariantes por un contador independiente antes del lanzamiento público.

Con B1–B3 resueltas y las correcciones aplicadas, la especificación quedaría lista para la fase 2 como versión 2.5.

## Tercera auditoría: versión 2.5

**Veredicto: no hay hallazgos altos ni medios. La especificación está lista para la fase 2.** B1, B2 y B3 están incorporadas como reglas con fórmula y prueba. Todos los ejemplos anteriores dan el mismo resultado con la fórmula nueva, y ocho escenarios de estrés no encontraron cifras incorrectas. Quedan tres observaciones de severidad baja, que se resuelven durante la construcción sin cambiar ninguna decisión.

### Verificación de B1–B3

| Decisión | Regla | Prueba | Comprobación |
| --- | --- | --- | --- |
| B1 · Límite de 92 días | R6, I7 | T38 | Caso de la matrícula: D = 50. Sin cambios en los demás ejemplos: A1 da 850; el escenario H1, 850; la sección 6, D = 0 y F = 120; sueldo atrasado, F = 420; sueldo recibido el 18 dic, D = 3,080 (el mínimo de SP es 3,430 el 5 ene, y 3,430 − 350 = 3,080, igual que el primer límite). |
| B2 · Diferencias de conciliación | R14 | T40 | Los gastos no cambian; la línea aparte suma −55 en el ejemplo. |
| B3 · Día de pago | R5 | T39 | El horizonte no avanza hasta confirmar la recepción. |

**Una corrección honesta sobre N4.** Al formalizar B3 comprobé que N4 estaba exagerado. Con la regla de la v2.4, el disponible no subía el día de pago, porque el día anterior el horizonte ya terminaba ese mismo día. El riesgo real, que el sueldo se retrase, ya lo cubren R6.3 y B1. B3 se mantiene como garantía explícita: el horizonte no salta al siguiente sueldo antes de que el dinero llegue.

### Escenarios de estrés recorridos

| Escenario | Resultado |
| --- | --- |
| El sueldo llega dos días antes | Se marca como recibido con su fecha real, el horizonte pasa al siguiente sueldo y, para la reserva, cuenta en su mes programado (R4). Correcto. |
| El sueldo llega por un monto menor (3,200 en lugar de 3,500) | Se registra el monto real; SP se recalcula; D no dependía del importe esperado (I8). Correcto. |
| Quincena y fin de mes | El horizonte termina antes del ingreso principal más cercano (T26). Correcto. |
| Tarjeta sin fechas y sueldo como ingreso principal | La deuda sin fecha entra en el primer límite de D, no en SP, así que B1 no la cuenta dos veces. Correcto. |
| Préstamo recibido y gastado | D sube por el préstamo, con la etiqueta de dinero prestado (R6.4). B1 limita D si las cuotas de los próximos 92 días no se pueden cubrir. Correcto, y mejor que en la v2.4. |
| Compra en 12 cuotas | Las 12 cuotas están en SP; B1 baja D si las cuotas futuras comprometen la reserva. Correcto. |
| Efectivo con conciliaciones negativas todos los meses | Análisis lo muestra aparte (B2) y los gastos no se inflan. Correcto. |
| El mismo pago registrado por error en dos dispositivos | Se guardan dos pagos, porque tienen ids distintos y la sincronización no puede saber que son el mismo. La tarjeta queda con saldo a favor y la cuenta con un saldo menor al real. La conciliación lo detecta después, pero no en el momento. Ver O1. |

### Observaciones de severidad baja

- **O1 · Contador**: posibles duplicados creados por el usuario. Si dos movimientos tienen el mismo importe, el mismo destino y la misma fecha, y vienen de dispositivos distintos, mostrar "¿Posible duplicado?" sin bloquear. Se resuelve en la fase 3.
- **O2 · CFO**: la reserva solo existe en la moneda principal. Ya quedó escrito en R4 (Q = 0 en otras monedas en la versión 1).
- **O3 · Fintech**: B1 puede dejar el disponible en 0 por un pago que vence en 80 días y que el usuario piensa cubrir con su ahorro. El cálculo es correcto, pero hay que explicarlo: F ya registra qué límite falla y en qué fecha, y la pantalla debe decir, por ejemplo, "Limitado por: matrícula del 1 mar". Se resuelve en la fase 7.

### Qué mejoraría al empezar la fase 2

1. **Programar primero las pruebas de invariantes (I1–I11)** con datos generados al azar, y después las reglas. Así cualquier error de doble conteo aparece desde el primer día.
2. **Construir el motor en este orden**: fechas y dinero (convenciones y R15), R1, R13, R3, R4–R6, R7–R9, R16–R17, R11, R12 y R14. Cada regla con sus pruebas T antes de pasar a la siguiente.
3. **Que el motor devuelva la explicación de cada cifra** (qué compromisos forman C y qué límite fija D). No es una función nueva: es exponer datos que el cálculo ya tiene, y resuelve O3.
4. **Revisión externa** de R1–R17 por un contador independiente antes del lanzamiento público, porque estas tres auditorías no son independientes del autor.
