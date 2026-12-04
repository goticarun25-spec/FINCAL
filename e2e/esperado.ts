/**
 * Valores que el calendario debe mostrar, calculados directamente con el motor y los datos de la
 * demostración, sin pasar por la interfaz. Uso: node e2e/esperado.ts DESDE HASTA
 * Imprime JSON: { hoy, disponible, dias: { "AAAA-MM-DD": { cierre, texto, riesgo } } }.
 */
import { computeSnapshot } from "@fincal/engine";
import { MemoryStore, Repository, engineInput } from "@fincal/data";
import { DEMO_USER, cargarDemo } from "../apps/app/src/lib/demo.ts";
import { dinero } from "../apps/app/src/lib/formato.ts";

const [desde, hasta] = process.argv.slice(2);
if (!desde || !hasta) throw new Error("Uso: node e2e/esperado.ts DESDE HASTA");

const HOY = "2026-12-03"; // «hoy» fijo de la demostración (apps/app/src/lib/calculo.ts)
const repo = new Repository(new MemoryStore(DEMO_USER, "e2e"));
cargarDemo(repo);
await new Promise((r) => setTimeout(r, 0));

const input = engineInput(repo, DEMO_USER);
const moneda = input.options.baseCurrency;
const snap = computeSnapshot(input.data, HOY, { ...input.options, calendarFrom: desde, calendarTo: hasta });
const base = snap.byCurrency[moneda];
if (!base) throw new Error(`Sin datos en ${moneda}`);

const dias: Record<string, { cierre: string; texto: string; riesgo: string | null }> = {};
for (const d of base.days) dias[d.date] = { cierre: String(d.closing), texto: dinero(d.closing, moneda), riesgo: d.risk ?? null };

process.stdout.write(JSON.stringify({
  hoy: HOY,
  disponible: dinero(base.available.available, moneda, { centimos: true }),
  dias,
}));
