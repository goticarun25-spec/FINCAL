import { expect, test } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/**
 * Lista de Movimientos con los datos de la demostración (hoy 3 dic): por pagar S/ 2,400 en
 * diciembre, gastado S/ 230. Pagar el Alquiler baja el saldo real pero no «Puedes gastar hoy»
 * (ya estaba apartado), y Deshacer lo devuelve.
 */
test("resumen del mes, pestañas y detalle", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Movimientos");
  const resumen = page.getByRole("region", { name: "Resumen del mes" });
  await expect(resumen).toContainText(patron("Por pagar−S/ 2,400"));
  await expect(resumen).toContainText(patron("Gastado−S/ 230"));
  await expect(page.getByRole("heading", { name: "Esta semana" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Alquiler/ })).toBeVisible();
  await page.getByRole("radio", { name: "Historial" }).click();
  await expect(page.getByRole("heading", { name: /Hoy · jueves 3 de diciembre/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Almuerzo/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Alquiler/ })).toHaveCount(0);
});

test("pagar el alquiler baja el saldo real, no el disponible, y se puede deshacer", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await irA(page, "Movimientos");
  await page.getByRole("button", { name: /Alquiler/ }).click();
  const detalle = isMobile ? page.getByRole("dialog", { name: "Alquiler" }) : page.getByRole("complementary", { name: "Detalle del movimiento" });
  await detalle.getByRole("button", { name: "Pagado hoy" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Pagado el" })).toBeVisible();
  await page.getByRole("radio", { name: "Historial" }).click();
  await expect(page.getByRole("button", { name: /Alquiler/ })).toBeVisible();

  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 850.00", "^", "$")).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumen del mes" })).toContainText(patron("Saldo realS/ 2,750"));
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("region", { name: "Resumen del mes" })).toContainText(patron("Saldo realS/ 4,250"));
});

test("filtros y búsqueda", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await irA(page, "Movimientos");
  await page.getByRole("button", { name: "Ingresos", exact: true }).click();
  await expect(page.getByRole("button", { name: /Sueldo/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Alquiler/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Todos", exact: true }).click();
  if (isMobile) await page.getByRole("button", { name: "Buscar movimientos" }).click();
  await page.getByLabel("Buscar por descripción").fill("luz");
  await expect(page.getByRole("button", { name: /Luz y agua/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Seguro/ })).toHaveCount(0);
});

test("cancelar un pago fijo de este mes y deshacer", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await irA(page, "Movimientos");
  await page.getByRole("button", { name: /Seguro/ }).click();
  const detalle = isMobile ? page.getByRole("dialog", { name: "Seguro" }) : page.getByRole("complementary", { name: "Detalle del movimiento" });
  await detalle.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: /Seguro/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Resumen del mes" })).toContainText(patron("Por pagar−S/ 1,950"));
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: /Seguro/ })).toBeVisible();
});
