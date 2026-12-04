import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useNuevoMovimiento } from "../lib/formulario.tsx";
import { Cabecera } from "../components/Cabecera.tsx";
import { EnConstruccion, Pagina } from "../components/Pagina.tsx";

export function Movimientos() {
  return (
    <Pagina>
      <Cabecera titulo="Movimientos" />
      <EnConstruccion fase="fase 5" queMostrara="La lista de tus ingresos, gastos y transferencias, con filtros." />
    </Pagina>
  );
}
/** /movimientos/nuevo: abre el formulario encima de Inicio (atajo y enlaces directos). */
export function AbrirNuevoMovimiento() {
  const abrir = useNuevoMovimiento();
  const navegar = useNavigate();
  useEffect(() => {
    abrir();
    navegar("/", { replace: true });
  }, [abrir, navegar]);
  return null;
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
