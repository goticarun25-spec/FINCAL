import { expect, test } from "@playwright/test";
import { abrirDemo, irA } from "./apoyo.ts";

/**
 * Acciones desde el calendario (demostración, hoy 3 dic). Saldos al cierre según el motor:
 * 3 dic S/ 4,250; 5 dic S/ 2,300 (Alquiler 1,500 y Seguro 450).
 */
const cierre = (page: import("@playwright/test").Page, f: string) => page.locator(`[data-fecha="${f}"]`);

test("pagar el alquiler desde el panel del día mueve el saldo al día del pago", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await irA(page, "Calendario");
  await expect(cierre(page, "2026-12-03")).toHaveAttribute("data-cierre", "425000");
  await cierre(page, "2026-12-05").click();
  const panel = isMobile ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Detalle del día" });
  await panel.getByRole("button", { name: /Alquiler/ }).click();
  await panel.getByRole("button", { name: "Pagado hoy" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Pagado el" })).toBeVisible();
  // Pagado hoy: el saldo baja el 3 y el 5 queda igual que antes (ya contaba ese pago).
  await expect(cierre(page, "2026-12-03")).toHaveAttribute("data-cierre", "275000");
  await expect(cierre(page, "2026-12-05")).toHaveAttribute("data-cierre", "230000");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(cierre(page, "2026-12-03")).toHaveAttribute("data-cierre", "425000");
});

test("arrastrar el seguro a otro día lo reprograma", async ({ page, isMobile }) => {
  test.skip(isMobile, "arrastrar es para computadora; en celular se usa «Reprogramar»");
  await abrirDemo(page);
  await irA(page, "Calendario");
  await cierre(page, "2026-12-05").click();
  const panel = page.getByRole("complementary", { name: "Detalle del día" });
  await panel.getByRole("button", { name: /Seguro/ }).dragTo(cierre(page, "2026-12-08"));
  const pregunta = page.getByRole("dialog", { name: "¿Qué pagos se mueven?" });
  await expect(pregunta.getByRole("radio", { name: /Solo este pago/ })).toHaveAttribute("aria-checked", "true");
  await pregunta.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Movido al" })).toBeVisible();
  await expect(cierre(page, "2026-12-05")).toHaveAttribute("data-cierre", "275000");
  await expect(cierre(page, "2026-12-08")).toHaveAttribute("data-cierre", "230000");
});

test("reprogramar desde el detalle en el celular", async ({ page, isMobile }) => {
  test.skip(!isMobile, "en computadora se prueba arrastrando");
  await abrirDemo(page);
  await irA(page, "Calendario");
  await cierre(page, "2026-12-05").click();
  const hoja = page.getByRole("dialog");
  await hoja.getByRole("button", { name: /Seguro/ }).click();
  await hoja.getByRole("button", { name: "Reprogramar" }).click();
  await hoja.getByLabel("Nueva fecha").fill("2026-12-08");
  await hoja.getByRole("button", { name: "Mover" }).click();
  await page.getByRole("dialog", { name: "¿Qué pagos se mueven?" }).getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Movido al" })).toBeVisible();
  await expect(cierre(page, "2026-12-05")).toHaveAttribute("data-cierre", "275000");
});
