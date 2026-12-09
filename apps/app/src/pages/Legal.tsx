import { useEffect } from "react";
import { Link } from "react-router";
import { Aviso } from "../components/Formulario.tsx";
import { FECHA_LEGAL, PRIVACIDAD, RESPONSABLE, TERMINOS, VERSION_LEGAL } from "../lib/legal.ts";

/**
 * Fase 10.5 · Política de privacidad y términos de uso: páginas públicas (sin iniciar sesión),
 * que piden Google Play y la App Store.
 */
export function Legal({ tipo }: { tipo: "terminos" | "privacidad" }) {
  const privacidad = tipo === "privacidad";
  const titulo = privacidad ? "Política de privacidad" : "Términos de uso";
  const secciones = privacidad ? PRIVACIDAD : TERMINOS;
  useEffect(() => {
    document.title = `${titulo} · FINCAL`;
    return () => { document.title = "FINCAL"; };
  }, [titulo]);
  return (
    <div className="min-h-dvh bg-bg text-text">
      <div className="mx-auto flex max-w-[720px] flex-col gap-5 px-5 pt-5 pb-12">
        <header className="flex items-center gap-2.5">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-[10px] bg-primary font-semibold text-on-primary">F</span>
          <span className="flex-1 text-[17px] font-semibold">FINCAL</span>
          <Link to="/" className="flex min-h-11 items-center text-sm text-info">Abrir la app</Link>
        </header>
        <main className="flex flex-col gap-5">
          <div>
            <h1 className="m-0 text-[28px] font-semibold">{titulo}</h1>
            <p className="m-0 mt-1 text-sm text-muted">Versión {VERSION_LEGAL} · actualizada el {FECHA_LEGAL}</p>
          </div>
          <Aviso tipo="info">Borrador pendiente de revisión legal (Ley N.º 29733 y su reglamento). Responsable: {RESPONSABLE}.</Aviso>
          <nav aria-label="Contenido" className="rounded-card border border-border bg-card px-4 py-2">
            <ol className="m-0 list-none p-0 text-sm">
              {secciones.map((s, i) => (
                <li key={s.id}><a href={`#${s.id}`} className="flex min-h-11 items-center text-info">{i + 1}. {s.titulo}</a></li>
              ))}
            </ol>
          </nav>
          {secciones.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`t-${s.id}`} className="flex scroll-mt-4 flex-col gap-2">
              <h2 id={`t-${s.id}`} className="m-0 text-lg font-semibold">{i + 1}. {s.titulo}</h2>
              {s.parrafos.map((p) => <p key={p} className="m-0 text-[15px] leading-relaxed text-soft">{p}</p>)}
            </section>
          ))}
          <p className="m-0 border-t border-border pt-4 text-sm">
            {privacidad
              ? <Link to="/terminos" className="text-info underline underline-offset-2">Ver los términos de uso</Link>
              : <Link to="/privacidad" className="text-info underline underline-offset-2">Ver la política de privacidad</Link>}
          </p>
        </main>
      </div>
    </div>
  );
}
