import { Cabecera } from "../components/Cabecera.tsx";
import { EnConstruccion, Pagina } from "../components/Pagina.tsx";

export function Calendario() {
  return (
    <Pagina>
      <Cabecera titulo="Calendario" />
      <EnConstruccion fase="fase 4 (paso 4.5)" queMostrara="Tu saldo proyectado día a día, con las vistas Mes, Semana, Día y Agenda, y el detalle de cada día." />
    </Pagina>
  );
}
export function Movimientos() {
  return (
    <Pagina>
      <Cabecera titulo="Movimientos" />
      <EnConstruccion fase="fase 5" queMostrara="La lista de tus ingresos, gastos y transferencias, con filtros." />
    </Pagina>
  );
}
export function NuevoMovimiento() {
  return (
    <Pagina>
      <Cabecera titulo="Nuevo movimiento" />
      <EnConstruccion fase="fase 5" queMostrara="El formulario para registrar un gasto en tres toques después de escribir el importe." />
    </Pagina>
  );
}
export function Recurrentes() {
  return (
    <Pagina>
      <Cabecera titulo="Recurrentes" />
      <EnConstruccion fase="fase 5" queMostrara="Tus ingresos y gastos que se repiten: sueldo, alquiler, servicios y cuotas." />
    </Pagina>
  );
}
export function Analisis() {
  return (
    <Pagina>
      <Cabecera titulo="Análisis" />
      <EnConstruccion fase="fase 8" queMostrara="Ingresos contra gastos por mes, gastos por categoría y tu ahorro del periodo." />
    </Pagina>
  );
}
export function Cuentas() {
  return (
    <Pagina>
      <Cabecera titulo="Cuentas" />
      <EnConstruccion fase="fase 4 (paso 4.4) y la fase 5" queMostrara="Tus cuentas con su saldo real y la conciliación con tu banco." />
    </Pagina>
  );
}
export function Tarjetas() {
  return (
    <Pagina>
      <Cabecera titulo="Tarjetas de crédito" />
      <EnConstruccion fase="fase 6" queMostrara="Deuda, próximos pagos y crédito disponible de tus tarjetas. FINCAL nunca te pedirá el número de tu tarjeta." />
    </Pagina>
  );
}
export function NoEncontrada() {
  return (
    <Pagina>
      <Cabecera titulo="Página no encontrada" />
      <EnConstruccion fase="—" queMostrara="Esta dirección no existe. Usa el menú para volver a una sección." />
    </Pagina>
  );
}
