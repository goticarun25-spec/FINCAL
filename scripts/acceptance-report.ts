/**
 * Genera la evidencia de la auditoría de aceptación de la Fase 2:
 * escenario, datos de entrada, resultado esperado, resultado obtenido y estado.
 * Uso: npm run acceptance            (Markdown)
 *      npm run acceptance -- --json  (JSON)
 */
import { propertySuites, scenarios } from "../packages/engine/test/acceptance/scenarios.ts";

const rows = scenarios.map((scenario) => {
  const obtained = scenario.run();
  const passed = Object.entries(scenario.expected).every(([key, value]) => obtained[key] === value);
  return { ...scenario, obtained, status: passed ? "Aprobado" : "Fallido" };
});

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ rows, propertySuites }, null, 2));
} else {
  for (const row of rows) {
    console.log(`\n### ${row.id} · ${row.title} — ${row.status}\n`);
    console.log(`Datos: ${row.inputs.join("; ")}\n`);
    console.log("| Cifra | Esperado | Obtenido |\n| --- | --- | --- |");
    for (const key of new Set([...Object.keys(row.expected), ...Object.keys(row.obtained)])) {
      console.log(`| ${key} | ${row.expected[key] ?? "—"} | ${row.obtained[key] ?? "—"} |`);
    }
  }
  const failed = rows.filter((row) => row.status === "Fallido").length;
  console.log(`\n${rows.length - failed} de ${rows.length} escenarios aprobados.`);
  if (failed > 0) process.exitCode = 1;
}
