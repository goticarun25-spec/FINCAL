import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { abrirDemo, patron, tema } from "./apoyo.ts";

/**
 * Simulador (R12, paso 7.4) con la demostración y cifras del motor. S/ 1,200 hoy: puedes gastar
 * S/ 850 → S/ 0 (faltan S/ 350); lo más bajo S/ 1,850 → S/ 650 el 14 dic; 0 → 5 días bajo la
 * reserva (del 10 al 14 dic); «¿cuándo podría?»: desde el 15 dic. S/ 600 hoy: se puede, quedan S/ 250.
 */
test("simular S/ 1,200 y S/ 600 hoy desde Inicio", async ({ page }) => {
  await abrirDemo(page);
  await page.getByRole("link", { name: "Simular una compra" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Simular una compra" })).toBeVisible();
  await page.getByLabel("¿Cuánto cuesta?").fill("1200");

  const respuesta = page.getByRole("region", { name: "¿Puedo hacerlo?" });
  await expect(respuesta).toContainText("No te alcanza sin bajar de la reserva");
  await expect(respuesta).toContainText(/Desde el mar, 15 dic/);
  const tabla = page.getByRole("table");
  await expect(tabla.getByRole("row", { name: /Puedes gastar hoy/ })).toContainText(patron("S/ 850S/ 0"));
  await expect(tabla.getByRole("row", { name: /Te faltarían/ })).toContainText(patron("S/ 350"));
  await expect(tabla.getByRole("row", { name: /Saldo más bajo/ })).toContainText(patron("S/ 650 · lun, 14 dic"));
  await expect(tabla.getByRole("row", { name: /Días bajo la reserva/ })).toContainText("05");
  await expect(page.getByText(/tu saldo baja de la reserva el jue, 10 dic/)).toBeVisible();

  await page.getByLabel("¿Cuánto cuesta?").fill("600");
  await expect(respuesta).toContainText("Puedes hacerlo hoy");
  await expect(respuesta).toContainText(patron("Te quedarían S/ 250"));
});

for (const t of ["oscuro", "claro"] as const) {
  test(`simulador sin problemas de accesibilidad (tema ${t})`, async ({ page }) => {
    await tema(page, t);
    await abrirDemo(page);
    await page.getByRole("link", { name: "Simular una compra" }).click();
    await page.getByLabel("¿Cuánto cuesta?").fill("1200");
    await expect(page.getByRole("table")).toBeVisible();
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).exclude('[aria-label="Nuevo movimiento"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}
