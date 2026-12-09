import { useState } from "react";
import { Cabecera } from "../components/Cabecera.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { Icon } from "../components/Icon.tsx";
import { TarjetaAlerta } from "./Inicio.tsx";
import { useAlertas } from "../lib/useAlertas.ts";

/** Centro de alertas (R11, paso 7.5): los riesgos de los próximos 92 días, por gravedad. */
export function Alertas() {
  const { visibles, ocultas, ocultar, mostrar, listo } = useAlertas();
  const [verOcultas, setVerOcultas] = useState(false);
  if (!listo) return <div role="status" className="p-8 text-sm text-muted">Calculando…</div>;
  const grupos = [
    { titulo: "Requieren atención", lista: visibles.filter((a) => a.gravedad !== "info") },
    { titulo: "Avisos", lista: visibles.filter((a) => a.gravedad === "info") },
  ].filter((g) => g.lista.length > 0);
  const entendido = (clave: string) => (
    <button type="button" onClick={() => ocultar(clave)} className="press min-h-11 cursor-pointer rounded-control border-0 bg-transparent px-3 text-[13px] text-muted hover:text-text">Entendido</button>
  );
  return (
    <Pagina>
      <Cabecera titulo="Alertas" subtitulo="Los próximos 92 días, con lo que ya registraste." />
      {grupos.length === 0 && (
        <div className="rise flex items-center gap-3 rounded-card border border-border bg-card p-5 text-sm">
          <Icon name="check" size={18} strokeWidth={2.4} className="text-income" />No hay alertas en los próximos 92 días.
        </div>
      )}
      {grupos.map((g) => (
        <section key={g.titulo} aria-label={g.titulo} className="rise flex flex-col gap-2">
          <h2 className="m-0 text-xs font-medium tracking-wide text-muted">{g.titulo.toUpperCase()} · {g.lista.length}</h2>
          <div className="grid gap-2 lg:grid-cols-2">
            {g.lista.map((a) => <TarjetaAlerta key={a.clave} a={a}>{a.ocultable && entendido(a.clave)}</TarjetaAlerta>)}
          </div>
        </section>
      ))}
      {ocultas.length > 0 && (
        <section aria-label="Ocultas" className="flex flex-col gap-2">
          <button type="button" aria-expanded={verOcultas} onClick={() => setVerOcultas(!verOcultas)} className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-info">
            {verOcultas ? "Esconder las ocultas" : `Ver ocultas (${ocultas.length})`}
          </button>
          {verOcultas && (
            <div className="grid gap-2 opacity-80 lg:grid-cols-2">
              {ocultas.map((a) => (
                <TarjetaAlerta key={a.clave} a={a}>
                  <button type="button" onClick={() => mostrar(a.clave)} className="press min-h-11 cursor-pointer rounded-control border-0 bg-transparent px-3 text-[13px] text-muted hover:text-text">Volver a mostrar</button>
                </TarjetaAlerta>
              ))}
            </div>
          )}
        </section>
      )}
      <p className="m-0 text-xs text-muted">«Entendido» oculta un aviso en este dispositivo hasta que cambie su importe o su fecha. Lo urgente no se oculta.</p>
    </Pagina>
  );
}
