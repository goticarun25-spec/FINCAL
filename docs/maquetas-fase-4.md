# Maquetas de la fase 4 (aprobadas el 3 de diciembre de 2026)

Lienzo: https://claude.ai/artifact/EdKVB3ZRtZPrPRSmBwLLEX

Contenido: Inicio, Calendario (Mes, Semana, Día y Agenda), panel del día, nuevo gasto (también con el teclado abierto),
Tarjetas, Apariencia, estados (riesgo, primer uso, carga, sincronización), inicio de sesión, registro,
verificación de correo y doble factor; tema oscuro y claro.

## Decisiones aprobadas con las maquetas

- **E7** · Se mantienen npm workspaces y las pruebas nativas de Node; Playwright para las pruebas en navegador.
- **E8** · Color de marca violeta: descartado. El verde sigue como color de la marca.
- **E9** · Tema claro y oscuro: automático por defecto y elección manual en Ajustes › Apariencia. Ajuste de contraste del tema oscuro (texto secundario `#9AA69F`, bordes `#2E3D36`).
- **E10** · Formato de cifras: con céntimos en la cifra principal, su desglose y los formularios; sin «.00» en listas, resúmenes y calendarios.
- **E11** · La primera tarjeta del resumen de Inicio muestra la deuda de tarjetas; el saldo real queda en la tarjeta principal.
- Calendario accesible: triángulo = entra dinero, círculo = sale dinero, contorno punteado = previsto.
- Las metas de ahorro siguen para después de la primera versión.

## Mejoras anotadas para fases siguientes

| Mejora | Fase |
| --- | --- |
| Inicio en celular: «Próximos pagos» antes del gráfico y cifras en cuadrícula de 2×2 | 7 |
| Gráfico con escala y valor de cada día al tocarlo | 7 |
| Confirmación «Gasto guardado · Deshacer» y vibración suave | 5 |
| Calendario en computadora: atenuar el saldo de los días sin cambios | 5 (no se hizo en la 4) |
| Tarjetas en computadora | 6 |
| Botón de Google con su logotipo oficial | 5 (no se hizo en la 4) |
