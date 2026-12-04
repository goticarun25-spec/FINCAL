import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, patron } from "./apoyo.ts";

/**
 * Criterio de la fase 5: un gasto típico se registra en 3 toques después de escribir el importe
 * (abrir, categoría, guardar). Con los datos de la demostración, un gasto de S/ 35 hoy baja
 * «Puedes gastar hoy» de S/ 850.00 a S/ 815.00, y «Deshacer» lo devuelve.
 */
async function abrirFormulario(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: "Nuevo movimiento" }).click();
  else await page.getByRole("button", { name: "+ Movimiento" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Nuevo movimiento" })).toBeVisible();
}

test("un gasto en 3 toques baja «Puedes gastar hoy» y Deshacer lo devuelve", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await expect(page.getByText(patron("S/ 850.00", "^", "$")).first()).toBeVisible();

  await abrirFormulario(page, isMobile);                                   // toque 1
  const form = page.getByRole("dialog", { name: "Nuevo movimiento" });
  await expect(form.getByLabel("Importe")).toBeFocused();
  await page.keyboard.type("35");
  await form.getByRole("button", { name: "Alimentación" }).click();         // toque 2
  await expect(form.getByText(patron("S/ 815.00"))).toBeVisible();          // vista previa del motor
  await form.getByRole("button", { name: "Guardar gasto" }).click();       // toque 3

  await expect(form).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Gasto guardado" })).toBeVisible();
  await expect(page.getByText(patron("S/ 815.00", "^", "$")).first()).toBeVisible();

  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByText(patron("S/ 850.00", "^", "$")).first()).toBeVisible();
});

test("el formulario pide un importe válido y no guarda sin él", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirFormulario(page, isMobile);
  const form = page.getByRole("dialog", { name: "Nuevo movimiento" });
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form.getByText("Escribe un importe mayor que cero")).toBeVisible();
  await expect(form).toBeVisible();
});

test("un pago futuro queda «Por pagar» y la estimación no cambia el disponible", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirFormulario(page, isMobile);
  const form = page.getByRole("dialog", { name: "Nuevo movimiento" });
  await page.keyboard.type("100");
  await form.getByRole("button", { name: "Otra fecha" }).click();
  await form.getByLabel("Otra fecha").fill("2026-12-20");
  await expect(form.getByText("Por pagar")).toBeVisible();
  await form.getByRole("button", { name: "Estimación" }).click();
  await expect(form.getByText("no cambia tu saldo hasta confirmarlo")).toBeVisible();
  await expect(form.getByText(/Podrás gastar hoy\s*sigue en/)).toBeVisible();
});

test("formulario abierto: sin problemas de accesibilidad", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirFormulario(page, isMobile);
  await page.keyboard.type("35");
  const r = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});
