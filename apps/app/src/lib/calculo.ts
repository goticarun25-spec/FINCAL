import { useMemo } from "react";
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

/** El cálculo central (I11): Inicio, Calendario y Análisis leen de aquí. */
export function useCalculo(): Calculo | null {
  const { fuente, userId, version, demo } = useFuente();
  return useMemo(() => {
    if (!fuente || !userId) return null;
    const input = engineInput(fuente, userId);
    const hoy = hoyDe(input, demo);
    const snapshot = computeSnapshot(input.data, hoy, { ...input.options, computedAt: new Date().toISOString() });
    const nombres = new Map<string, string>();
    for (const r of fuente.list("recurring_rules")) nombres.set(r.id, String(r.name ?? ""));
    for (const m of fuente.list("movements")) nombres.set(m.id, String(m.description ?? ""));
    return { input, snapshot, hoy, base: snapshot.byCurrency[input.options.baseCurrency], nombres };
  }, [fuente, userId, version, demo]);
}
