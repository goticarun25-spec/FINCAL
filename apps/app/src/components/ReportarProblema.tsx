import { useState } from "react";
import { Aviso, Boton } from "./Formulario.tsx";
import { Hoja } from "./Hoja.tsx";
import { datosTecnicos, enviarReporte, LUGARES } from "../lib/reporte.ts";

/** Ajustes → Ayuda → «Reportar un problema» (fase 10.6). Lo lee solo el responsable de FINCAL. */
export function ReportarProblema({ onCerrar, onEnviado }: { onCerrar: () => void; onEnviado: (numero: number) => void }) {
  const [texto, setTexto] = useState("");
  const [lugar, setLugar] = useState("");
  const [incluir, setIncluir] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tecnico = datosTecnicos();
  const valido = texto.trim().length >= 5;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valido) return setError("Cuéntanos un poco más (al menos 5 letras).");
    setEnviando(true);
    setError(null);
    try {
      onEnviado(await enviarReporte(texto.trim(), lugar || null, incluir ? tecnico : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo enviar el reporte.");
      setEnviando(false);
    }
  };

  return (
    <Hoja titulo="Reportar un problema" onCerrar={onCerrar}>
      <form onSubmit={(e) => void enviar(e)} className="flex flex-col gap-4">
        <p className="m-0 text-sm text-muted">Cuéntanos qué pasó. Lo lee Carlos y te responde a tu correo si hace falta.</p>
        <label className="flex flex-col gap-1.5 text-sm text-soft">
          ¿Qué pasó?
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} rows={5} required
            placeholder="Por ejemplo: al guardar un gasto con tarjeta, el disponible no cambió."
            className="min-h-[120px] resize-y rounded-[10px] border border-border bg-card px-3.5 py-2.5 text-base text-text outline-none placeholder:text-muted focus:border-income" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-soft">
          ¿Dónde? (opcional)
          <select value={lugar} onChange={(e) => setLugar(e.target.value)}
            className="min-h-12 rounded-[10px] border border-border bg-card px-3 text-base text-text outline-none focus:border-income">
            <option value="">Sin indicar</option>
            {LUGARES.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-card border border-border bg-card p-3 text-sm">
          <input type="checkbox" checked={incluir} onChange={(e) => setIncluir(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
          <span>Incluir datos técnicos
            <span className="block text-xs text-muted">Versión de la app, dispositivo, pantalla y los últimos errores. Nunca montos, nombres ni descripciones.</span>
          </span>
        </label>
        {incluir && (
          <details className="text-xs text-muted">
            <summary className="flex min-h-11 cursor-pointer items-center text-info">Ver exactamente qué se envía</summary>
            <pre className="m-0 overflow-x-auto rounded-[10px] border border-border bg-surface p-3 text-[11px] whitespace-pre-wrap break-all">{JSON.stringify(tecnico, null, 2)}</pre>
          </details>
        )}
        {error && <Aviso>{error}</Aviso>}
        <Boton type="submit" cargando={enviando} disabled={!valido}>Enviar</Boton>
      </form>
    </Hoja>
  );
}
