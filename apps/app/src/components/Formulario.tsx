import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export function Campo({ etiqueta, extra, ...input }: { etiqueta: string; extra?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-sm text-soft">
      <span className="flex justify-between">{etiqueta}{extra}</span>
      <input {...input}
        className="min-h-12 rounded-[10px] border border-border bg-card px-3.5 text-base text-text outline-none placeholder:text-muted focus:border-income" />
    </label>
  );
}

export function Boton({ children, cargando, ...rest }: { cargando?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} disabled={rest.disabled || cargando}
      className="press min-h-[52px] cursor-pointer rounded-[10px] bg-primary px-5 text-base font-semibold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
      {cargando ? "Un momento…" : children}
    </button>
  );
}

export function BotonSecundario({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest}
      className="press flex min-h-12 cursor-pointer items-center justify-center gap-2.5 rounded-[10px] border border-border bg-card px-4 text-sm font-medium text-text hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-50">
      {children}
    </button>
  );
}

export function Aviso({ tipo = "error", children }: { tipo?: "error" | "ok" | "info"; children: ReactNode }) {
  const color = tipo === "error" ? "border-expense/40 bg-expense/10" : tipo === "ok" ? "border-income/40 bg-income/10" : "border-info/40 bg-info/10";
  return <p role={tipo === "error" ? "alert" : "status"} className={`m-0 rounded-[10px] border px-3.5 py-3 text-sm ${color}`}>{children}</p>;
}

export function Separador({ texto }: { texto: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-muted">
      <span className="h-px flex-1 bg-border" />{texto}<span className="h-px flex-1 bg-border" />
    </div>
  );
}

/** Pantalla de cuenta: centrada en celular; en computadora, con el panel de la marca a la izquierda. */
export function PantallaCuenta({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <section className="hidden flex-1 flex-col gap-8 border-r border-border bg-surface px-16 py-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-[11px] bg-primary text-xl font-semibold text-on-primary">F</span>
          <span className="text-lg font-semibold tracking-wide">FINCAL</span>
        </div>
        <div className="flex max-w-[520px] flex-1 flex-col justify-center gap-7">
          <h1 className="m-0 text-[40px] font-semibold leading-tight tracking-tight">Cuánto puedes gastar hoy, <span className="text-income">sin adivinar.</span></h1>
          <ul className="m-0 flex list-none flex-col gap-3.5 p-0 text-soft">
            <li>✓ Separa lo que ya está comprometido y tu reserva antes de decirte cuánto puedes gastar.</li>
            <li>✓ Ve tu saldo día a día en un calendario, con pagos e ingresos.</li>
            <li>✓ Funciona sin internet y nunca pide claves bancarias.</li>
          </ul>
        </div>
      </section>
      <main className="flex flex-1 items-start justify-center px-6 py-12 lg:items-center">
        <div className="rise flex w-full max-w-[400px] flex-col gap-5">{children}</div>
      </main>
    </div>
  );
}

export function LogoCuenta() {
  return (
    <span aria-hidden="true" className="flex size-[72px] items-center justify-center self-center rounded-[20px] bg-primary text-[34px] font-semibold text-on-primary shadow-[0_0_24px_-6px_rgba(54,217,150,.4)] lg:hidden">F</span>
  );
}

/** Selector segmentado (reemplaza a los menús desplegables del sistema). */
export function Segmentado<T extends string>({ etiqueta, opciones, valor, onChange, tono }: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T;
  onChange: (v: T) => void;
  tono?: (v: T) => string;
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta}
      className="grid gap-0.5 rounded-[10px] border border-border bg-surface p-[3px]"
      style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}>
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button key={o.valor} type="button" role="radio" aria-checked={activo} onClick={() => onChange(o.valor)}
            className={`press min-h-11 cursor-pointer rounded-control border-0 px-2 text-sm ${activo ? `bg-border font-semibold ${tono?.(o.valor) ?? "text-text"}` : "bg-transparent text-muted hover:text-text"}`}>
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

/** Campo de texto compacto, con el mismo estilo que Campo, para formularios en tarjetas. */
export function Entrada({ etiqueta, ...input }: { etiqueta: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
      {etiqueta}
      <input {...input}
        className={`min-h-11 min-w-0 rounded-[10px] border border-border bg-surface px-3 text-base text-text outline-none placeholder:text-muted/70 focus:border-income ${input.className ?? ""}`} />
    </label>
  );
}
