import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { computeSnapshot, todayInTimeZone, type CurrencySnapshot, type Snapshot } from "@fincal/engine";
import { engineInput, MemoryStore, Repository, type EngineInput } from "@fincal/data";
import { useDatos } from "./datos.tsx";
import { useSesion } from "./auth.tsx";
import { DEMO_USER, cargarDemo } from "./demo.ts";

export interface Calculo {
  input: EngineInput;
  snapshot: Snapshot;
  hoy: string;
  base: CurrencySnapshot | undefined;
  /** Nombre visible de cada regla recurrente y movimiento, para las listas. */
  nombres: Map<string, string>;
}

let demoRepo: Repository | null = null;
function repoDemo(): Repository {
  if (!demoRepo) {
    demoRepo = new Repository(new MemoryStore(DEMO_USER, "demo"));
    cargarDemo(demoRepo);
  }
  return demoRepo;
}

/** De dónde salen los datos: la base local del usuario o la demostración en memoria. */
export function useFuente(): { fuente: Repository | null; userId: string | undefined; version: number; demo: boolean } {
  const { repo, version, demo } = useDatos();
  const { session } = useSesion();
  return { fuente: demo ? repoDemo() : repo, userId: demo ? DEMO_USER : session?.user.id, version, demo };
}

/** «Hoy» del usuario: la demostración siempre está en el 3 de diciembre de 2026. */
export function hoyDe(input: EngineInput, demo: boolean): string {
  return demo ? "2026-12-03" : todayInTimeZone(input.timeZone, new Date());
}

const CalculoContexto = createContext<Calculo | null>(null);

/**
 * El cálculo central (I11) se hace una sola vez por cambio de datos y lo comparten todas las
 * pantallas (antes cada componente que lo usaba lo repetía).
 */
export function CalculoProvider({ children }: { children: ReactNode }) {
  return createElement(CalculoContexto.Provider, { value: useCalculoPropio() }, children);
}

/** El cálculo central (I11): Inicio, Calendario, Tarjetas, Préstamos y Análisis leen de aquí. */
export function useCalculo(): Calculo | null {
  return useContext(CalculoContexto);
}

function useCalculoPropio(): Calculo | null {
  const { fuente, userId, version, demo } = useFuente();
  return useMemo(() => {
    if (!fuente || !userId) return null;
    const input = engineInput(fuente, userId);
    const hoy = hoyDe(input, demo);
    const snapshot = computeSnapshot(input.data, hoy, { ...input.options, computedAt: new Date().toISOString() });
    const nombres = new Map<string, string>();
    for (const r of fuente.list("recurring_rules")) nombres.set(r.id, String(r.name ?? ""));
    for (const m of fuente.list("movements")) nombres.set(m.id, String(m.description ?? ""));
    for (const a of fuente.list("accounts")) nombres.set(a.id, String(a.name ?? ""));
    // Pagos previstos de tarjeta (id «tarjeta:fecha») y transferencias de tarjetas y préstamos.
    const tarjetas = new Map(fuente.list("credit_cards").map((c) => [c.id, String(c.name ?? "")]));
    const prestamos = new Map(fuente.list("liabilities").map((l) => [l.id, String(l.name ?? "")]));
    for (const [id, n] of tarjetas) nombres.set(id, `Pago de ${n}`);
    for (const t of fuente.list("transfers")) {
      if (t.kind === "card_payment") nombres.set(t.id, `Pago de ${tarjetas.get(String(t.to_card_id)) ?? "tarjeta"}`);
      else if (t.kind === "loan_principal") nombres.set(t.id, `Cuota ${prestamos.get(String(t.to_liability_id)) ?? "préstamo"} (capital)`);
    }
    return { input, snapshot, hoy, base: snapshot.byCurrency[input.options.baseCurrency], nombres };
  }, [fuente, userId, version, demo]);
}
