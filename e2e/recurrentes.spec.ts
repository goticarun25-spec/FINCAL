import { expect, test } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/**
 * Recurrentes con la demostración: ingresos fijos S/ 5,200, gastos fijos S/ 2,400.
 * Criterio de la fase: cambiar «este y los siguientes» no duplica pagos.
 */
test("total mensual y lista de fijos", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Recurrentes");
  const total = page.getByRole("region", { name: "Total mensual" });
  await expect(total).toContainText(patron("+S/ 5,200"));
  await expect(total).toContainText(patron("−S/ 2,400"));
  await expect(total).toContainText(patron("S/ 2,800"));
  await expect(page.getByRole("heading", { name: "Activas · 5" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Alquiler.*cada mes el día 5/ })).toBeVisible();
});

test("cambiar el alquiler desde este pago, sin duplicados, y deshacer", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Recurrentes");
  await page.getByRole("button", { name: /Alquiler/ }).click();
  await page.getByRole("dialog", { name: "Alquiler" }).getByRole("button", { name: "Editar" }).click();
  const editor = page.getByRole("dialog", { name: "Editar Alquiler" });
  await editor.getByLabel("Importe").fill("1600");
  await editor.getByRole("button", { name: "Guardar cambios" }).click();
  const pregunta = page.getByRole("dialog", { name: "¿Qué pagos cambian?" });
  await pregunta.getByRole("radio", { name: /Este y todos los siguientes/ }).click();
  await pregunta.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("region", { name: "Total mensual" })).toContainText(patron("−S/ 2,500"));
  await expect(page.getByRole("button", { name: /Alquiler/ })).toHaveCount(1);

  await irA(page, "Movimientos");
  await expect(page.getByRole("button", { name: /Alquiler/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Alquiler/ })).toContainText(patron("−S/ 1,600"));
  await page.getByRole("button", { name: "Mes siguiente" }).click();
  await expect(page.getByRole("button", { name: /Alquiler/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Alquiler/ })).toContainText(patron("−S/ 1,600"));

  await page.getByRole("button", { name: "Deshacer" }).click();
  await irA(page, "Recurrentes");
  await expect(page.getByRole("region", { name: "Total mensual" })).toContainText(patron("−S/ 2,400"));
});

test("cambiar solo el próximo pago deja los demás meses igual", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Recurrentes");
  await page.getByRole("button", { name: /Seguro/ }).click();
  await page.getByRole("dialog", { name: "Seguro" }).getByRole("button", { name: "Editar" }).click();
  const editor = page.getByRole("dialog", { name: "Editar Seguro" });
  await editor.getByLabel("Importe").fill("500");
  await editor.getByRole("button", { name: "Guardar cambios" }).click();
  await page.getByRole("dialog", { name: "¿Qué pagos cambian?" }).getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("region", { name: "Total mensual" })).toContainText(patron("−S/ 2,400"));
  await irA(page, "Movimientos");
  await expect(page.getByRole("button", { name: /Seguro/ })).toContainText(patron("−S/ 500"));
  await page.getByRole("button", { name: "Mes siguiente" }).click();
  await expect(page.getByRole("button", { name: /Seguro/ })).toContainText(patron("−S/ 450"));
});

test("pausar y reactivar un fijo", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Recurrentes");
  await page.getByRole("button", { name: /Luz y agua/ }).click();
  await page.getByRole("dialog", { name: "Luz y agua" }).getByRole("button", { name: "Pausar" }).click();
  await expect(page.getByRole("heading", { name: "Pausadas · 1" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Total mensual" })).toContainText(patron("−S/ 2,220"));
  await page.getByRole("button", { name: /Luz y agua/ }).click();
  await page.getByRole("dialog", { name: "Luz y agua" }).getByRole("button", { name: "Reactivar" }).click();
  await expect(page.getByRole("heading", { name: "Activas · 5" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Total mensual" })).toContainText(patron("−S/ 2,400"));
});
