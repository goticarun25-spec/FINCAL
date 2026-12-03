# FINCAL

Calendario financiero inteligente para web, Android e iOS. Responde tres preguntas: cuánto dinero tienes realmente, cuánto está comprometido y cuánto puedes gastar hoy sin poner en riesgo tus próximos pagos.

## Estado

**Fase 2: motor financiero, completa.** Todavía no hay interfaz. La especificación aprobada es la versión 2.5 (Fase 1).

| Regla | Qué calcula | Estado |
| --- | --- | --- |
| Convenciones y R15 | Dinero en unidades menores, redondeo bancario, fechas civiles, zona horaria del perfil, conversión de monedas | Hecho |
| R1 | Saldo real de cada cuenta y saldo utilizable | Hecho |
| R17 | Conciliación de cuentas | Hecho |
| R13 | Fechas de las recurrencias | Hecho |
| R2 y R3 | Fechas efectivas, atrasos y saldo proyectado confirmado | Hecho |
| R4 | Reserva fija o por porcentaje (sin gratificación ni CTS) | Hecho |
| R5 y R6 | Horizonte hasta el próximo sueldo, comprometido, disponible y faltante (A1, B1, B3) | Hecho |
| R7 a R10 | Tarjetas: deuda, saldo a favor, crédito disponible, vencimientos, cuotas, pagos previstos y sin doble conteo | Hecho |
| R16 | Préstamos: capital, cuotas con y sin desglose, conciliación | Hecho |
| R14 | Ingresos y gastos, diferencias de conciliación (B2), % comprometido (L1), ahorro estimado, barras por mes y alcance de Análisis | Hecho |
| R11 | Días críticos y de advertencia, faltante, sueldo no recibido, atrasos, acumulación, tarjetas, préstamos y conciliación | Hecho |
| R12 | Simulador de compras y "¿cuándo podría?" | Hecho |
| Coherencia (I11) | `computeSnapshot`: una sola llamada para Inicio, Calendario y Análisis | Hecho |

## Estructura

```
packages/engine/   Motor financiero: funciones puras, sin dependencias
  src/             Código fuente
  test/            Pruebas (node:test) e invariantes con datos aleatorios
```

## Pruebas

Requiere Node.js 22.18 o superior, que ejecuta TypeScript directamente.

```
npm test            # todas las pruebas
npm run typecheck   # revisión de tipos (requiere npm install)
npm run coverage    # cobertura; falla si las líneas cubiertas bajan de 95 %
npm run acceptance  # evidencia de la auditoría de aceptación (escenario, esperado, obtenido)
```

## Reglas del código

- Los importes son `bigint` en unidades menores (céntimos). Nunca se usa `number` para dinero.
- Las fechas son fechas civiles `AAAA-MM-DD`, sin hora. "Hoy" se calcula con la zona horaria del perfil.
- El motor no depende de React, de la red ni de la base de datos.
- Cada regla se programa después de sus pruebas, que siguen los casos T1–T40 de la especificación.
