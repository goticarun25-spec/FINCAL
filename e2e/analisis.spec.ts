import { expect, test } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/**
 * Análisis (paso 8.1) con la demostración: en diciembre hay dos gastos realizados, Supermercado
 * S/ 150 (Alimentación) y Almuerzo S/ 80 (Restaurantes); noviembre está vacío. Los totales de
 * Análisis y los de «Ver estos movimientos» salen de la misma función: siempre cuadran.
 */
test("totales de este mes, filtro por categoría y los mismos totales en Movimientos", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Análisis");
  const totales = page.getByRole("region", { name: "Totales del periodo" });
  await expect(page.getByRole("button", { name: "Este mes" })).toHaveAttribute("aria-pressed", "true");
  await expect(totales).toContainText(patron("IngresosS/ 0"));
  await expect(totales).toContainText(patron("GastosS/ 230+S/ 230 frente a noviembre 2026"));
  await expect(totales).toContainText(patron("Ahorro del periodo−S/ 230"));

  await page.getByRole("link", { name: "Ver estos movimientos (2)" }).click();
  const mov = page.getByRole("region", { name: "Totales del filtro" });
  await expect(mov).toContainText(patron("GastosS/ 230"));
  await expect(page.getByRole("region", { name: "Movimientos (2)" }).getByRole("listitem")).toHaveCount(2);

  await page.getByRole("link", { name: "‹ Volver a Análisis" }).click();
  await page.getByRole("button", { name: /Todas las categorías/ }).click();
  await page.getByRole("dialog", { name: "Categorías" }).getByRole("button", { name: "Alimentación" }).click();
  await page.getByRole("dialog", { name: "Categorías" }).getByRole("button", { name: "Ver resultados" }).click();
  await expect(totales).toContainText(patron("GastosS/ 150"));
  await page.getByRole("link", { name: "Ver estos movimientos (1)" }).click();
  await expect(page.getByRole("region", { name: "Totales del filtro" })).toContainText(patron("GastosS/ 150"));
  await expect(page.getByRole("region", { name: "Movimientos (1)" })).toContainText("Supermercado");

  // Mes anterior: noviembre vacío.
  await page.getByRole("link", { name: "‹ Volver a Análisis" }).click();
  await page.getByRole("button", { name: "Mes anterior" }).click();
  await expect(totales).toContainText(patron("GastosS/ 0"));
});
