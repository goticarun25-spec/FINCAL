# FINCAL — Auditoría de aceptación de la Fase 2

2026-12-03 · @carlos

## Dictamen

**Resultado: aceptada con condiciones.** Las 31 comprobaciones de aceptación pasan, igual que las 134 pruebas del motor. No quedan hallazgos críticos ni altos. Corregí 3 desviaciones de reglas aprobadas durante la revisión, y quedan 3 hallazgos medios con solución propuesta.

**Qué significa hoy "Puedes gastar S/ 850".** En 2,000 casos al azar (A1-10), gastar exactamente D nunca dejó el saldo proyectado bajo la reserva en los 92 días siguientes. Gastar D + S/ 0.01 siempre produjo un faltante. La cifra:

- no suma ningún ingreso futuro, ni siquiera el sueldo (A1-05);
- reserva todo lo que vence antes del próximo sueldo, más la reserva (A1-02, A1-04);
- no reserva hoy lo que vence después del sueldo, salvo que el saldo de los 92 días no alcance (A1-03, A1-09);
- nunca cuenta dos veces una deuda de tarjeta o una cuota de préstamo (TJ-04, TJ-07, PR-02).

**Lo que S/ 850 no promete.** Los pagos posteriores al sueldo se cubren con ese sueldo. Si no llega, FINCAL avisa al día siguiente y recalcula (A1-06). Además, desde M1 avisa antes: «Si el sueldo del 30 ene no llega, faltarán S/ 800 el 5 feb» (A1-11).

**Para autorizar la fase 3:** M1, M3 y B2 quedaron aprobados el 3 dic 2026 e incorporados a la especificación 2.6 como E1, E3 y E2. Ya no queda ningún pendiente que impida empezar la fase 3. M2 se resuelve dentro de la fase 3, porque necesita la tabla de reglas recurrentes.

## Cómo se verificó

Cada resultado esperado se calculó a mano con las reglas de la especificación v2.5, sin copiar lo que devuelve el motor. Después se comparó con lo que el motor calcula. Las cifras de las tablas son la salida real del motor en la rama `fase-2-motor`.

| Tipo | Qué cubre | Resultado |
| --- | --- | --- |
| Automatizada: 30 escenarios de aceptación | Secciones 1 a 5 de este informe | 30 de 30 aprobados |
| Automatizada: pruebas con datos al azar | Saldo real contra un libro mayor independiente (10,000 casos); sin doble conteo y conservación del patrimonio (10,000); operaciones que no son ingreso ni gasto (500 × 4); cuadre diario del calendario (300); reserva (2,000) | Sin fallos |
| Automatizada: pruebas T1–T40 de la especificación | Motor completo | 133 pruebas aprobadas; cobertura de líneas 98.8 % |
| Manual: revisión de código | Ingresos previstos fuera de SP y de D; cobros atrasados fuera de la proyección; compras con tarjeta sin efecto en SP hasta el pago | Aprobado |
| Manual: pantallas | Que Inicio, Calendario y Análisis usen la función central; el módulo de tarjetas apagado | Pendiente: todavía no hay interfaz (fases 4 a 8) |

Para volver a generar toda la evidencia: `npm run acceptance` en el repositorio.

## 1. A1: disponible hasta el próximo sueldo

Los 10 escenarios pasan. Con la regla anterior, el caso que originó el hallazgo alto (A1-01) da S/ 0 y un faltante de S/ 1,150; con A1 da S/ 850. Gastando esos S/ 850, el 10 ene quedan exactamente los S/ 350 de la reserva.

**A1-01 · Hallazgo H1: la regla anterior mostraba S/ 0 y faltante S/ 1,150; con A1 son S/ 850.** Estado: **Aprobado** (automatizada).

Datos: hoy 2 ene; saldo S/ 2,300; reserva S/ 350; tarjeta S/ 800 el 5 ene; servicios S/ 300 el 10 ene; sueldo S/ 3,500 el 30 ene (ingreso principal, confirmado); alquiler S/ 1,200 el 1 feb; tarjeta S/ 800 el 5 feb.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Regla anterior (hasta el vencimiento del 5 feb) | C S/ 3,100 · D S/ 0 · F S/ 1,150 | C S/ 3,100 · D S/ 0 · F S/ 1,150 |
| Con A1: horizonte | 2027-01-29 | 2027-01-29 |
| Con A1: C · D · F | S/ 1,100 · S/ 850 · S/ 0 | S/ 1,100 · S/ 850 · S/ 0 |
| Saldo más bajo en 92 días | S/ 1,200 el 2027-01-10 | S/ 1,200 el 2027-01-10 |
| Si gastas S/ 850 hoy, el 10 ene quedan | S/ 350 (la reserva) | S/ 350 (la reserva) |
| Si gastas S/ 850.01 | F S/ 0.01 | F S/ 0.01 |

**A1-02 · Ejemplo de A1: D = 2,000 − 650 − 500 = S/ 850.** Estado: **Aprobado** (automatizada).

Datos: hoy 2 ene; saldo S/ 2,000; reserva S/ 500; luz S/ 400 el 5 ene; teléfono S/ 250 el 20 ene; sueldo S/ 3,000 el 30 ene; colegio S/ 1,000 el 3 feb (después del sueldo).

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Horizonte | 2027-01-29 | 2027-01-29 |
| Comprometido C | S/ 650 | S/ 650 |
| Disponible D | S/ 850 | S/ 850 |
| Faltante F | S/ 0 | S/ 0 |

**A1-03 · Un gasto posterior al sueldo no se reserva con el saldo actual.** Estado: **Aprobado** (automatizada).

Datos: el mismo caso de A1-02, con y sin el colegio de S/ 1,000 del 3 feb.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| C con el colegio | S/ 650 | S/ 650 |
| C sin el colegio | S/ 650 | S/ 650 |
| D con y sin el colegio | S/ 850 y S/ 850 | S/ 850 y S/ 850 |

**A1-04 · Un gasto anterior al sueldo sí se reserva.** Estado: **Aprobado** (automatizada).

Datos: A1-02 más un gasto de S/ 100 el 25 ene.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Comprometido C | S/ 750 | S/ 750 |
| Disponible D | S/ 750 | S/ 750 |

**A1-05 · El sueldo esperado no cuenta como dinero recibido.** Estado: **Aprobado** (automatizada).

Datos: A1-02 con un sueldo de S/ 3,000, de S/ 30,000 y de S/ 500.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Saldo utilizable U (sueldo no recibido) | S/ 2,000 | S/ 2,000 |
| D con sueldo de 3,000 | S/ 850 | S/ 850 |
| D con sueldo de 30,000 (no sube) | S/ 850 | S/ 850 |
| D con sueldo de 500 (baja: protege el colegio del 3 feb) | S/ 350 | S/ 350 |

**A1-06 · Sueldo retrasado: alerta y recálculo de las obligaciones.** Estado: **Aprobado** (automatizada).

Datos: hoy 31 ene; la luz y el teléfono ya se pagaron (saldo S/ 1,350); el sueldo del 30 ene no llegó y el siguiente es el 28 feb; colegio S/ 1,000 el 3 feb; reserva S/ 500.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Motivo | sueldo no recibido (30 ene) | sueldo no recibido (30 ene) |
| Horizonte | 2027-02-27 | 2027-02-27 |
| Comprometido C | S/ 1,000 | S/ 1,000 |
| Disponible D | S/ 0 | S/ 0 |
| Faltante F | S/ 150 | S/ 150 |
| Colegio del 3 feb | cubierto usando la reserva (SP S/ 350) | cubierto usando la reserva (SP S/ 350) |
| Alertas | Cobro atrasado; Faltante S/ 150; Sueldo no recibido | Cobro atrasado; Faltante S/ 150; Sueldo no recibido |

**A1-07 · Sueldo cancelado: el horizonte pasa al siguiente sueldo y se reserva lo que vence antes.** Estado: **Aprobado** (automatizada).

Datos: A1-02 con el sueldo del 30 ene cancelado; queda el del 28 feb.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Horizonte | 2027-02-27 | 2027-02-27 |
| Comprometido C | S/ 1,650 | S/ 1,650 |
| Disponible D | S/ 0 | S/ 0 |
| Faltante F | S/ 150 | S/ 150 |

**A1-08 · Sueldo reprogramado al 15 ene: el horizonte y la proyección se actualizan.** Estado: **Aprobado** (automatizada).

Datos: A1-02 con el sueldo movido del 30 al 15 ene.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Horizonte | 2027-01-14 | 2027-01-14 |
| Comprometido C | S/ 400 | S/ 400 |
| Disponible D | S/ 1,100 | S/ 1,100 |
| Faltante F | S/ 0 | S/ 0 |

**A1-09 · B1 (T38): la matrícula grande después del sueldo queda protegida.** Estado: **Aprobado** (automatizada).

Datos: hoy 2 ene; saldo S/ 2,000; pagos antes del sueldo S/ 650; reserva S/ 500; sueldo S/ 3,000 el 30 ene; matrícula S/ 3,800 el 1 feb.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Disponible D | S/ 50 | S/ 50 |
| Faltante F | S/ 0 | S/ 0 |
| Saldo el 1 feb si gastas D | S/ 500 (la reserva) | S/ 500 (la reserva) |

**A1-10 · La reserva siempre se respeta (2,000 casos al azar).** Estado: **Aprobado** (automatizada).

Datos: saldos, gastos, ingresos, sueldos principales (algunos atrasados) y reservas al azar; se gasta hoy exactamente D, y después D + S/ 0.01.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Casos | 2,000 | 2,000 (1,648 con D > 0; 352 con D = 0) |
| Gastando D: el saldo proyectado nunca baja de la reserva en 92 días | todos | todos |
| Gastando D: no aparece faltante | todos | todos |
| Gastando D + S/ 0.01: aparece faltante | todos | todos |
| D nunca supera U − Q | todos | todos |

## 2. Intereses de préstamos y cuotas sin desglose

FINCAL nunca calcula ni estima intereses. Con desglose del banco, los copia. Sin desglose, no registra ningún interés y marca el capital como estimado hasta conciliar. Al conciliar, la parte de interés sale del capital que informa el banco, con un tope en lo pagado sin desglose. Los 6 escenarios pasan.

**Corrección hecha en esta revisión (hallazgo C-2).** Antes, el resumen mostraba el capital sin advertir que era provisional. Además, sumaba los intereses de la conciliación a "intereses pagados", aunque esa cifra incluye comisiones. Ahora el motor entrega tres datos para la pantalla:

- si el capital es estimado;
- qué cuotas no tienen desglose, para que la app pida el desglose de cada una;
- una línea aparte, "Intereses y comisiones (según conciliación)".

**Por qué la cifra de la conciliación es real y no estimada.** Sale del capital que informa el banco. Nunca supera lo pagado sin desglose, y cualquier otra diferencia se registra como ajuste de capital, que no es gasto. Lo que no puede saber es cuánto fue interés y cuánto comisión; por eso se muestran juntos.

**PR-01 · T13: el préstamo recibido no es ingreso.** Estado: **Aprobado** (automatizada).

Datos: cuenta con S/ 1,000; préstamo de S/ 5,000 recibido el 3 dic.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Saldo de la cuenta | S/ 6,000 | S/ 6,000 |
| Capital pendiente | S/ 5,000 | S/ 5,000 |
| Ingresos de diciembre | S/ 0 | S/ 0 |
| Patrimonio N antes y después | S/ 1,000 y S/ 1,000 | S/ 1,000 y S/ 1,000 |

**PR-02 · T14: cuota con desglose del banco (470 = 420 + 45 + 5); la devolución del capital no es gasto.** Estado: **Aprobado** (automatizada).

Datos: cuota del 3 ene con capital S/ 420, interés S/ 45 y comisión S/ 5.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Saldo de la cuenta | S/ 5,530 | S/ 5,530 |
| Capital pendiente | S/ 4,580 | S/ 4,580 |
| Gastos de enero | S/ 50 | S/ 50 |
| Intereses · comisiones | S/ 45 · S/ 5 | S/ 45 · S/ 5 |
| Patrimonio N | S/ 950 (baja solo los S/ 50 de gasto) | S/ 950 (baja solo los S/ 50 de gasto) |

**PR-03 · Dos cuotas sin desglose: no se inventan intereses y el capital queda marcado como estimado.** Estado: **Aprobado** (automatizada).

Datos: dos cuotas de S/ 470 pagadas el 3 ene y el 3 feb, sin desglose.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Capital pendiente | S/ 4,060 | S/ 4,060 |
| ¿Capital estimado? | sí | sí |
| Cuotas sin desglose (para pedir el desglose) | cuota-ene, cuota-feb | cuota-ene, cuota-feb |
| Intereses registrados | S/ 0 | S/ 0 |
| Gastos de ene–feb | S/ 0 | S/ 0 |

**PR-04 · T15: conciliación con el banco (capital S/ 4,170); los intereses salen de la cifra del banco, no se estiman.** Estado: **Aprobado** (automatizada).

Datos: PR-03 y, el 10 feb, el banco indica un capital de S/ 4,170.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| i = min(max(0, 4,170 − 4,060), 940) | S/ 110 | S/ 110 |
| Se muestra como | Intereses y comisiones (según conciliación): S/ 110 | Intereses y comisiones (según conciliación): S/ 110 |
| Ajuste de capital (no es gasto) | S/ 0 | S/ 0 |
| Capital pendiente | S/ 4,170 | S/ 4,170 |
| ¿Capital estimado? | no | no |
| Gastos de febrero | S/ 110 | S/ 110 |

**PR-05 · Banco con capital menor (S/ 4,000): no hay intereses; la diferencia es un ajuste de capital.** Estado: **Aprobado** (automatizada).

Datos: PR-03 y el banco indica S/ 4,000.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Intereses reclasificados | S/ 0 | S/ 0 |
| Ajuste de capital (no es gasto; se avisa) | −S/ 60 | −S/ 60 |
| Gastos de febrero | S/ 0 | S/ 0 |
| Capital pendiente | S/ 4,000 | S/ 4,000 |

**PR-06 · Banco con capital muy alto (S/ 5,100): los intereses nunca superan lo pagado sin desglose.** Estado: **Aprobado** (automatizada).

Datos: PR-03 y el banco indica S/ 5,100.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Intereses reclasificados (tope: S/ 940 pagados) | S/ 940 | S/ 940 |
| Ajuste de capital (no es gasto) | S/ 100 | S/ 100 |
| Capital pendiente | S/ 5,100 | S/ 5,100 |

## 3. Tarjetas y saldos a favor

Los 8 escenarios pasan. El saldo a favor nunca aparece como ingreso, y el patrimonio solo cambia por las compras netas de devoluciones. Pagar la tarjeta, aunque sea de más, no cambia el patrimonio. El crédito disponible es límite − saldo (R7): con S/ 200 a favor llega a S/ 5,200, por encima del límite, como indica la especificación.

**TJ-01 · Pago superior a la deuda: saldo a favor, sin ingreso y sin cambio de patrimonio.** Estado: **Aprobado** (automatizada).

Datos: cuenta S/ 1,000; Visa con deuda S/ 300 y límite S/ 5,000; pago de S/ 500 el 2 dic.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Deuda | S/ 0 | S/ 0 |
| Saldo a favor | S/ 200 | S/ 200 |
| Crédito disponible | S/ 5,200 | S/ 5,200 |
| Ingresos · gastos del periodo | S/ 0 · S/ 0 | S/ 0 · S/ 0 |
| Patrimonio N | S/ 700 (igual que antes del pago: 1,000 − 300) | S/ 700 (igual que antes del pago: 1,000 − 300) |

**TJ-02 · Compra posterior que usa el saldo a favor (T33).** Estado: **Aprobado** (automatizada).

Datos: TJ-01 y una compra de S/ 150 el 3 dic.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Deuda | S/ 0 | S/ 0 |
| Saldo a favor | S/ 50 | S/ 50 |
| Crédito disponible | S/ 5,050 | S/ 5,050 |
| Ingresos · gastos del periodo | S/ 0 · S/ 150 | S/ 0 · S/ 150 |
| Patrimonio N | S/ 550 | S/ 550 |

**TJ-03 · Devolución: aumenta el saldo a favor y resta del gasto; no es ingreso.** Estado: **Aprobado** (automatizada).

Datos: TJ-02 y una devolución de S/ 100 el 3 dic.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Deuda | S/ 0 | S/ 0 |
| Saldo a favor | S/ 150 | S/ 150 |
| Crédito disponible | S/ 5,150 | S/ 5,150 |
| Ingresos · gastos del periodo | S/ 0 · S/ 50 | S/ 0 · S/ 50 |
| Patrimonio N | S/ 650 | S/ 650 |

**TJ-04 · Pago parcial: solo queda por pagar el resto del estado.** Estado: **Aprobado** (automatizada).

Datos: Visa con un estado de S/ 450 que vence el 5 dic; pago parcial de S/ 200 el 2 dic.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Deuda | S/ 250 | S/ 250 |
| Estado del 5 dic | pagado S/ 200 · pendiente S/ 250 | pagado S/ 200 · pendiente S/ 250 |
| Pago previsto el 5 dic | S/ 250 | S/ 250 |
| Comprometido (sin duplicar) | S/ 250 | S/ 250 |

**TJ-05 · Compra en 3 cuotas con intereses (T5): deuda completa y gasto una sola vez.** Estado: **Aprobado** (automatizada).

Datos: compra de S/ 1,000 el 3 dic en 3 cuotas; total con intereses S/ 1,090; cuenta S/ 1,000.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Deuda | S/ 1,090 | S/ 1,090 |
| Crédito disponible | S/ 3,910 | S/ 3,910 |
| Gasto · de ellos intereses | S/ 1,090 · S/ 90 | S/ 1,090 · S/ 90 |
| Cuotas | 5 ene S/ 363.34 · 5 feb S/ 363.33 · 5 mar S/ 363.33 | 5 ene S/ 363.34 · 5 feb S/ 363.33 · 5 mar S/ 363.33 |
| Patrimonio N | −S/ 90 (1,000 − 1,090) | −S/ 90 (1,000 − 1,090) |

**TJ-06 · Deuda inicial que ya incluye una compra registrada (T2 y T3).** Estado: **Aprobado** (automatizada).

Datos: Visa registrada el 1 dic con deuda S/ 1,350; compra de S/ 900 del 28 nov, marcada como ya incluida o como no incluida.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Deuda (ya incluida) | S/ 1,350 | S/ 1,350 |
| Gasto de noviembre (ya incluida) | S/ 900 | S/ 900 |
| Deuda (no incluida) | S/ 2,250 | S/ 2,250 |
| Crédito disponible (ya incluida) | S/ 3,650 | S/ 3,650 |

**TJ-07 · Un pago programado reemplaza al previsto: la deuda no se reserva dos veces.** Estado: **Aprobado** (automatizada).

Datos: estado de S/ 450 del 5 dic y un pago programado de S/ 450 para el 5 dic.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Pagos previstos por el motor | ninguno | ninguno |
| Comprometido | S/ 450 (no S/ 900) | S/ 450 (no S/ 900) |

**TJ-08 · Conciliación de la tarjeta (T11 y T12): ajuste de deuda sin tocar los gastos.** Estado: **Aprobado** (automatizada).

Datos: deuda calculada S/ 1,350; el banco dice S/ 1,400; después, otra actualización con la misma cifra.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Ajuste | S/ 50 | S/ 50 |
| Deuda | S/ 1,400 | S/ 1,400 |
| Gastos | S/ 0 | S/ 0 |
| Segundo ajuste | S/ 0 | S/ 0 |

## 4. Proyecciones de más de 92 días

Los 92 días son la ventana de las alertas y del límite B1 del disponible, no un tope de la proyección. Los 3 escenarios pasan. Durante esta revisión, la cuota 12 de una compra en 12 cuotas desaparecía: vencía 367 días después y el cálculo de tarjetas se cortaba al año. Lo corregí en la entrega anterior y LP-01 lo comprueba. Queda una limitación: las recurrencias de más de 12 meses (hallazgo M2).

**LP-01 · T19: compra en 12 cuotas; las 12 aparecen, también las posteriores a 92 días.** Estado: **Aprobado** (automatizada).

Datos: hoy 3 dic; cuenta S/ 5,000; compra de S/ 1,200 en 12 cuotas; cierre el 20 y pago el 5; calendario pedido hasta el 31 dic 2027.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Pagos previstos | 12 | 12 |
| Primero · último | 2027-01-05 · 2027-12-05 | 2027-01-05 · 2027-12-05 |
| Día 5 dic 2027 en el calendario | salida S/ 100 | salida S/ 100 |
| Saldo el 31 dic 2027 | S/ 3,800 (5,000 − 1,200) | S/ 3,800 (5,000 − 1,200) |

**LP-02 · Préstamo a 24 meses: todas las cuotas registradas siguen en la proyección.** Estado: **Aprobado** (automatizada).

Datos: cuenta S/ 10,000; 24 cuotas de capital de S/ 200, del 3 ene 2027 al 3 dic 2028.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Cuotas en la proyección | 24 | 24 |
| Saldo proyectado el 31 dic 2028 | S/ 5,200 | S/ 5,200 |

**LP-03 · Los 92 días limitan las alertas, no la proyección.** Estado: **Aprobado** (automatizada).

Datos: hoy 3 dic; cuenta S/ 1,000; un pago de S/ 5,000 el 2 abr 2027 (día 120).

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Alertas críticas (ventana de 92 días) | 0 | 0 |
| Saldo proyectado el 2 abr 2027 | −S/ 4,000 | −S/ 4,000 |
| Disponible hoy | S/ 1,000 | S/ 1,000 |

LP-03 cumple la regla B1 aprobada, pero muestra su límite: hoy la app diría "Puedes gastar S/ 1,000" con un pago de S/ 5,000 a 120 días. La solución está en el hallazgo B1.

## 5. Integración

Todo lo que se puede comprobar sin pantallas está aprobado. Una sola función, `computeSnapshot`, entrega las cifras de Inicio, Calendario y Análisis. Que las tres pantallas la usen, y nada más, solo se podrá verificar cuando existan (fases 4 a 8).

| Comprobación | Tipo | Datos | Esperado | Obtenido | Estado |
| --- | --- | --- | --- | --- | --- |
| Una sola función central | Automatizada (T29) | Ejemplo de la sección 6 | Proyectado a fin de mes = último día del calendario = punto del gráfico | S/ 3,730 en los tres | Aprobado |
| Las pantallas usan esa función | Manual | Interfaz | Ningún componente recalcula cifras | Sin interfaz todavía | Pendiente (fases 4 a 8) |
| Cuadre de cada día | Automatizada (I11) | 300 meses al azar | Saldo inicial + entradas − salidas + conciliaciones = saldo final = SP(d); final de un día = inicial del siguiente | 300 de 300 | Aprobado |
| Gastos por día = Gastos del mes = barra de Análisis | Automatizada (T30) | 50 meses de 40 movimientos | Las tres sumas iguales | 50 de 50 | Aprobado |
| Sin doble conteo en tarjetas y préstamos; conservación del patrimonio | Automatizada (T6, I4) | 10,000 casos al azar | ΔN = ingresos − gastos + conciliaciones − ajustes de deuda | 10,000 de 10,000 | Aprobado |
| Operaciones que no son ingreso ni gasto | Automatizada (I4) | 500 casos × pago de tarjeta, disposición, pago de capital y traspaso | N no cambia | 2,000 de 2,000 | Aprobado |
| Saldo real contra un libro mayor independiente | Automatizada (I1) | 10,000 casos al azar | Mismo saldo en cada cuenta | 10,000 de 10,000 | Aprobado |
| Cambiar las cuentas en Análisis | Automatizada (T31) | Alcance utilizable, todas y una cuenta | Inicio y Calendario idénticos; Análisis rotula el alcance | Idénticos; "utilizables", "todas", "personalizado" | Aprobado |

**IN-01 · Conciliación de cuentas (T7, T8, T9 y T10).** Estado: **Aprobado** (automatizada).

Datos: T7, FINCAL dice S/ 1,480 al 31 dic y el banco S/ 1,452.30; T8, después se registra una comisión de S/ 27.70 del 20 dic "ya reflejada"; T9, otra cuenta con un menú de S/ 20 del 10 dic, conciliada a S/ 1,452.30, cuyo menú se corrige a S/ 25 manteniendo el saldo; T10, se revierte la conciliación de T7.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| T7 · δ y saldo | −S/ 27.70 · S/ 1,452.30 | −S/ 27.70 · S/ 1,452.30 |
| T7 · gastos de diciembre | S/ 0 | S/ 0 |
| T8 · gastos y saldo | S/ 27.70 · S/ 1,452.30 | S/ 27.70 · S/ 1,452.30 |
| T9 · compensación y saldo conciliado | S/ 5 · S/ 1,452.30 | S/ 5 · S/ 1,452.30 |
| T10 · reversión e historial | S/ 27.70 · 2 filas | S/ 27.70 · 2 filas |

La conciliación de tarjetas está en TJ-08.

**IN-02 · El simulador no guarda nada.** Estado: **Aprobado** (automatizada).

Datos: cuenta S/ 1,480 con luz de S/ 120 el 20 dic; se simula una compra de S/ 500 hoy.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Disponible antes · simulado | S/ 1,360 · S/ 860 | S/ 1,360 · S/ 860 |
| Datos modificados | no | no |
| Disponible después de simular | S/ 1,360 | S/ 1,360 |

**IN-03 · Módulo de tarjetas apagado y encendido (D8).** Estado: **Aprobado en el motor; pendiente en pantallas.**

Datos: cuenta S/ 2,000; Visa con un estado de S/ 450 el 5 dic.

| Cifra | Esperado | Obtenido |
| --- | --- | --- |
| Disponible con el módulo encendido · apagado | S/ 1,550 · S/ 1,550 | S/ 1,550 · S/ 1,550 |
| Aviso con el módulo apagado | Tienes S/ 450 por pagar en tarjetas | Tienes S/ 450 por pagar en tarjetas |

Esta prueba solo demuestra que el motor no depende del módulo: según D8, el módulo es una preferencia de interfaz y no tiene interruptor en el motor. Que apagarlo no borre datos ni archive tarjetas se comprobará en las fases 3 y 6 (hallazgo M3).

## Hallazgos y soluciones

No hay hallazgos críticos ni altos pendientes. Tres desviaciones de reglas aprobadas ya están corregidas y subidas a `fase-2-motor`. Quedan tres medios y cuatro bajos, cada uno con su solución.

### Corregidos durante esta revisión

| # | Severidad | Hallazgo | Corrección aplicada | Evidencia |
| --- | --- | --- | --- | --- |
| C-1 | Media | R6.4: la parte del disponible que es "dinero prestado" usaba el capital pendiente de cualquier préstamo. No aplicaba la ventana de 30 días ni incluía las disposiciones de efectivo. | Ahora cuenta los préstamos y las disposiciones recibidos en los últimos 30 días en cuentas utilizables. D no cambia. | Prueba T17 |
| C-2 | Alta | R16: el capital de un préstamo con cuotas sin desglose no se marcaba como estimado, y los intereses de la conciliación (que incluyen comisiones) se sumaban a "intereses pagados". | El resumen indica si el capital es estimado, lista las cuotas sin desglose y separa "Intereses y comisiones (según conciliación)". | PR-03, PR-04 |
| C-3 | Baja | R14: el ahorro estimado restaba también los gastos previstos (estimados). | Solo cuenta lo confirmado y pendiente, como dice la regla. | Prueba nueva de R14 |

### Pendientes

| # | Severidad | Hallazgo | Solución propuesta | Cuándo |
| --- | --- | --- | --- | --- |
| M1 | Media | La recomendación que originó A1 incluía un aviso anticipado: "Si el sueldo del 30 no llega, faltarán S/ X el día Y". Hoy solo se avisa después de la fecha (R6.3). En el caso H1, el aviso diría "faltarán S/ 800 el 5 feb". | Calcular SP sin la próxima ocurrencia del ingreso principal y avisar el primer día en que queda negativo. Es una alerta informativa de R11 y no cambia D. Requiere tu aprobación porque la tabla de R11 no la incluye. | Aprobado e implementado el 3 dic 2026 (escenario A1-11: «faltarán S/ 800 el 5 feb»; D no cambia) |
| M2 | Media | R13 dice que el motor calcula en memoria las ocurrencias posteriores a los 12 meses guardados. Hoy la proyección solo usa las guardadas: un préstamo a 36 meses mostraría 12 cuotas en el gráfico de largo plazo. No afecta a D ni a las alertas, que miran 92 días. | Cuando exista la tabla de reglas recurrentes, generar en memoria las ocurrencias faltantes con el mismo id determinista y pasarlas a la proyección. Prueba de aceptación: un préstamo a 36 cuotas aparece completo. | Fase 3 |
| M3 | Media | El motor ignora las tarjetas archivadas. Si en la fase 6 se apagara el módulo archivando tarjetas, sus deudas desaparecerían del disponible. | Regla para las fases 3 y 6: apagar el módulo solo guarda una preferencia de interfaz. Además, la base de datos rechazará archivar una tarjeta con saldo, con la misma regla que ya tiene el motor (M6). | Aprobado el 3 dic 2026 (E3); se programa en la fase 3, con su prueba |
| B1 | Baja | El disponible solo protege 92 días (decisión B1). En LP-03, la app dice "Puedes gastar S/ 1,000" con un pago de S/ 5,000 a 120 días. | Aviso informativo cuando un pago fuera de la ventana deja el saldo proyectado negativo: "Pago grande el 2 abr: S/ 5,000". No cambia D. | Con M1, si lo apruebas |
| B2 | Baja | En una tarjeta sin día de pago, "¿cuándo podría?" también exige que la deuda sin fecha quepa. La regla escrita solo mira SP, y con ella la respuesta saldría siempre "hoy". | Aprobar esta variante e incorporarla al texto de R12, o volver a la regla literal. | Aprobada la variante el 3 dic 2026 (E2); ya estaba programada |
| B3 | Baja | R17 guarda el dispositivo que hizo cada conciliación. Es un dato de la base, no del motor. | Columna en la tabla de ajustes. | Fase 3 |
| B4 | Baja | Las verificaciones de pantallas (que usen solo la función central y el módulo apagado) no se pueden hacer todavía. | Repetir estos escenarios como pruebas de extremo a extremo con las pantallas reales. | Fases 4 a 8 |

## Reglas aprobadas: estado de implementación

Las 17 reglas del motor están implementadas. Cuatro tienen limitaciones, y todas aparecen como hallazgos en la sección anterior.

| Regla | Estado | Evidencia | Limitación |
| --- | --- | --- | --- |
| R1 Saldo real · R17 Conciliación de cuentas | Implementada | I1 (10,000 casos), IN-01 | Falta guardar el dispositivo (B3, fase 3) |
| R2 Atrasos · R3 Saldo proyectado | Implementada | T22, T32, I11 | — |
| R4 Reserva | Implementada | T27, T28, A1-10 | — |
| R5 y R6 Horizonte, disponible y faltante (A1, B1, B3) | Implementada | A1-01 a A1-10, T38, T39 | Solo protege 92 días (B1) |
| R6.4 Dinero prestado | Corregida en esta revisión | T17 | — |
| R7 a R9 Tarjetas | Implementada | TJ-01 a TJ-08, LP-01 | Archivar o apagar el módulo debe proteger las deudas (M3) |
| R10 Transferencias | Implementada | I4 (500 × 4 operaciones) | — |
| R11 Alertas | Implementada | T22, pruebas de R11 | Ver M1 y B1 |
| R12 Simulador y "¿cuándo podría?" | Implementada | IN-02, pruebas de R12 | Variante en tarjetas sin día de pago (B2) |
| R13 Recurrencias | Implementada en las fechas | I10 | Más allá de 12 meses no se generan en memoria (M2) |
| R14 Totales y análisis | Implementada; ahorro estimado corregido | T30, T31, T36, T40 | — |
| R15 Monedas | Implementada | T35 | — |
| R16 Préstamos | Implementada; presentación corregida | PR-01 a PR-06, I3 | — |
| Invariantes I1 a I11 | Comprobadas | T6 y pruebas al azar | — |
| Coherencia entre pantallas | Implementada en el motor | T29, T30, T31, I11 | Las pantallas se verificarán en las fases 4 a 8 (B4) |
