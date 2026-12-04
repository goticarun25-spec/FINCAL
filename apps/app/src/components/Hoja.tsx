import { Icon } from "./Icon.tsx";

/** Hoja de diálogo: desde abajo en el celular, centrada en la computadora. */
export function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 cursor-default border-0 bg-black/60" />
      <section role="dialog" aria-modal="true" aria-label={titulo}
        className="relative flex max-h-[calc(100dvh-24px)] w-full flex-col gap-4 overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:max-w-md md:rounded-[20px] md:border md:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 text-lg font-semibold">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={14} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}
