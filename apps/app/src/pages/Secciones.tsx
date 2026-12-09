import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useNuevoMovimiento } from "../lib/formulario.tsx";
import { Cabecera } from "../components/Cabecera.tsx";
import { EnConstruccion, Pagina } from "../components/Pagina.tsx";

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
export function NoEncontrada() {
  return (
    <Pagina>
      <Cabecera titulo="Página no encontrada" />
      <EnConstruccion fase="—" queMostrara="Esta dirección no existe. Usa el menú para volver a una sección." />
    </Pagina>
  );
}
