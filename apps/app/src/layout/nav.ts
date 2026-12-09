import type { NombreIcono } from "../components/Icon.tsx";

export interface Seccion {
  ruta: string;
  nombre: string;
  icono: NombreIcono;
}

/** Las cinco secciones principales: barra lateral en computadora, barra inferior en celular. */
export const PRINCIPALES: Seccion[] = [
  { ruta: "/", nombre: "Inicio", icono: "inicio" },
  { ruta: "/calendario", nombre: "Calendario", icono: "calendario" },
  { ruta: "/movimientos", nombre: "Movimientos", icono: "movimientos" },
  { ruta: "/recurrentes", nombre: "Recurrentes", icono: "recurrentes" },
  { ruta: "/analisis", nombre: "Análisis", icono: "analisis" },
];

/** Herramientas: en la barra lateral debajo de las principales; en celular, desde Inicio. */
export const HERRAMIENTAS: Seccion[] = [
  { ruta: "/alertas", nombre: "Alertas", icono: "campana" },
  { ruta: "/simulador", nombre: "Simulador", icono: "simular" },
];

/** Secciones secundarias: en la barra lateral debajo de un separador; en celular, desde el avatar. */
export const SECUNDARIAS: Seccion[] = [
  { ruta: "/cuentas", nombre: "Cuentas", icono: "cuentas" },
  { ruta: "/tarjetas", nombre: "Tarjetas", icono: "tarjetas" },
  { ruta: "/prestamos", nombre: "Préstamos", icono: "billetera" },
];
