import type { ReactNode } from "react";

export function Pagina({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-5 md:px-8 md:py-8 lg:px-10">{children}</div>;
}

/** Aviso de sección en construcción: indica en qué fase llega y qué mostrará. */
export function EnConstruccion({ queMostrara, fase }: { queMostrara: string; fase: string }) {
  return (
    <section className="rise rounded-card border border-dashed border-border bg-card p-6">
      <p className="m-0 text-base text-soft">{queMostrara}</p>
      <p className="m-0 mt-2 text-sm text-muted">Se construye en la {fase}.</p>
    </section>
  );
}
