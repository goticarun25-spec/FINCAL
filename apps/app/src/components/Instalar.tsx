import { useState } from "react";
import { Hoja } from "./Hoja.tsx";
import { Icon } from "./Icon.tsx";
import { useInstalar } from "../lib/instalar.ts";

function Paso({ n, titulo, sub, icono }: { n: number; titulo: string; sub: string; icono: "compartir" | "agregar" | "check" }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-border text-[13px] font-semibold">{n}</span>
      <div className="flex-1">
        <div className="flex items-center gap-2 text-[15px] font-medium">{titulo}<Icon name={icono} size={18} className="text-info" /></div>
        <div className="text-[13px] text-muted">{sub}</div>
      </div>
    </li>
  );
}

/** Guía para iPhone y iPad: Safari no tiene botón de instalar (E30). */
export function GuiaIos({ onCerrar }: { onCerrar: () => void }) {
  return (
    <Hoja titulo="Instalar FINCAL en tu iPhone" onCerrar={onCerrar}>
      <p className="m-0 text-sm text-muted">Safari no tiene un botón de instalar. Son tres toques:</p>
      <ol className="m-0 flex list-none flex-col gap-3.5 p-0">
        <Paso n={1} titulo="Toca Compartir" sub="El cuadrado con una flecha, abajo en Safari (arriba en el iPad)." icono="compartir" />
        <Paso n={2} titulo="Elige «Agregar a inicio»" sub="Si no lo ves, desliza la lista hacia arriba." icono="agregar" />
        <Paso n={3} titulo="Toca «Agregar»" sub="FINCAL aparece en tu pantalla de inicio. Ábrela desde ahí." icono="check" />
      </ol>
      <div className="flex gap-2.5 rounded-card border border-info/30 bg-info/8 px-3.5 py-3 text-[13px]">
        <Icon name="info" size={18} className="shrink-0 text-info" />
        <span>Instalada, FINCAL funciona sin conexión y puede enviarte avisos (iOS 16.4 o más).</span>
      </div>
      <button type="button" onClick={onCerrar} className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary font-semibold text-on-primary hover:bg-primary-hover">Entendido</button>
    </Hoja>
  );
}

/** Tarjeta de Inicio en el celular: aparece si se puede instalar; «Ahora no» la oculta 30 días. */
export function TarjetaInstalar() {
  const { forma, oculta, instalar, ocultar } = useInstalar();
  const [guia, setGuia] = useState(false);
  if (!forma || oculta) return null;
  return (
    <section aria-labelledby="instalar-tit" className="rise flex flex-col gap-2.5 rounded-card border border-border bg-card px-4 py-3.5 md:hidden">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-primary text-xl font-semibold text-on-primary">F</span>
        <div className="flex-1">
          <h2 id="instalar-tit" className="m-0 text-[15px] font-semibold">Instala FINCAL en tu teléfono</h2>
          <p className="m-0 mt-0.5 text-[13px] text-muted">Se abre como una app, desde tu pantalla de inicio, y funciona sin conexión.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={ocultar} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Ahora no</button>
        <button type="button" onClick={() => (forma === "boton" ? void instalar() : setGuia(true))} className="press min-h-11 cursor-pointer rounded-control border-0 bg-primary text-sm font-semibold text-on-primary hover:bg-primary-hover">Instalar</button>
      </div>
      {guia && <GuiaIos onCerrar={() => setGuia(false)} />}
    </section>
  );
}

/** Al final de la barra lateral en computadora (siempre que el navegador lo permita). */
export function InstalarLateral() {
  const { forma, instalar } = useInstalar();
  const [guia, setGuia] = useState(false);
  if (!forma) return null;
  return (
    <div className="mt-2 hidden flex-col gap-2 rounded-[10px] border border-border p-3 text-[13px] lg:flex">
      <span>Instala FINCAL para abrirla como app y sin conexión.</span>
      <button type="button" onClick={() => (forma === "boton" ? void instalar() : setGuia(true))} className="press min-h-11 cursor-pointer rounded-control border border-border bg-transparent text-sm font-medium text-text">Instalar FINCAL</button>
      {guia && <GuiaIos onCerrar={() => setGuia(false)} />}
    </div>
  );
}
