/** Auditoría de aceptación de la Fase 2: cada escenario compara lo esperado con lo obtenido. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { scenarios } from "./acceptance/scenarios.ts";

for (const scenario of scenarios) {
  test(`${scenario.id} · ${scenario.title}`, () => {
    const obtained = scenario.run();
    // Solo se comparan las cifras esperadas; las demás son detalle informativo del informe.
    const compared = Object.fromEntries(Object.keys(scenario.expected).map((key) => [key, obtained[key]]));
    assert.deepEqual(compared, scenario.expected);
  });
}
