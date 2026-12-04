import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/**
 * Préstamos (A5, R16) con la demostración: recibir S/ 5,000 en la Cuenta sueldo sube el disponible
 * (no es ingreso) y la primera cuota del 14 (S/ 470 = capital 400 + interés 60 + comisión 10) se
 * aparta: S/ 850 + 5,000 − 470 = S/ 5,380. Pagar la cuota baja el capital a S/ 4,600 y no cambia
 * el disponible; solo el interés y la comisión cuentan como gasto.
 */
async function abrirPrestamos(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
    await page.getByRole("link", { name: "Préstamos", exact: true }).filter({ visible: true }).first().click();
  } else await irA(page, "Préstamos");
  await expect(page.getByRole("heading", { level: 1, name: "Préstamos" })).toBeVisible();
}

test("registrar un préstamo con su cuota, pagarla y conciliar", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirPrestamos(page, isMobile);
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar préstamo" });
  await h.getByLabel("Nombre").fill("Préstamo auto");
  await h.getByLabel("Monto recibido").fill("5000");
  await h.getByLabel("Cuota", { exact: true }).fill("470");
  await h.getByLabel("Día de pago").fill("14");
  await h.getByLabel("Cuotas que faltan").fill("12");
  await h.getByRole("button", { name: /Desglose de la cuota/ }).click();
  await h.getByLabel("Capital", { exact: true }).fill("400");
  await h.getByLabel("Interés", { exact: true }).fill("50");
  await h.getByLabel("Comisión", { exact: true }).fill("10");
  await h.getByRole("button", { name: "Agregar préstamo" }).click();
  await expect(h.getByText("deben sumar la cuota")).toBeVisible();
  await h.getByLabel("Interés", { exact: true }).fill("60");
  await h.getByRole("button", { name: "Agregar préstamo" }).click();
  await expect(h).toBeHidden();

  const tarjeta = page.getByRole("region", { name: "Préstamo auto" });
  await expect(tarjeta).toContainText(patron("Capital pendienteS/ 5,000.00"));
  await expect(tarjeta).toContainText("Faltan 12 cuotas");
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 5,380.00", "^", "$")).first()).toBeVisible();

  await abrirPrestamos(page, isMobile);
  await tarjeta.getByRole("button", { name: /Pagar cuota/ }).click();
  await expect(tarjeta).toContainText(patron("Capital pendienteS/ 4,600.00"));
  await expect(tarjeta).toContainText(patron("Intereses pagadosS/ 60"));
  await expect(tarjeta).toContainText("Faltan 11 cuotas");
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 5,380.00", "^", "$")).first()).toBeVisible();

  // Conciliar: el banco dice S/ 4,550 de capital (sin cuotas sin desglose, es un ajuste de capital).
  await abrirPrestamos(page, isMobile);
  await tarjeta.getByRole("button", { name: "Conciliar con el banco" }).click();
  const c = page.getByRole("dialog", { name: "Conciliar Préstamo auto" });
  await c.getByLabel("Capital según tu banco").fill("4550");
  await c.getByRole("button", { name: "Conciliar" }).click();
  await expect(tarjeta).toContainText(patron("Capital pendienteS/ 4,550.00"));
});

test("la cuota se cambia en Préstamos, no en Recurrentes", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirPrestamos(page, isMobile);
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar préstamo" });
  await h.getByLabel("Nombre").fill("Préstamo auto");
  await h.getByLabel("Monto recibido").fill("5000");
  await h.getByLabel("Cuota", { exact: true }).fill("470");
  await h.getByLabel("Día de pago").fill("14");
  await h.getByLabel("Cuotas que faltan").fill("12");
  await h.getByRole("button", { name: "Agregar préstamo" }).click();
  await expect(h).toBeHidden();

  // En Recurrentes la cuota se marca como préstamo y no se edita ahí (su desglose dejaría de sumar).
  await irA(page, "Recurrentes");
  await page.getByRole("button", { name: /Cuota Préstamo auto/ }).click();
  const d = page.getByRole("dialog", { name: "Cuota Préstamo auto" });
  await expect(d.getByRole("link", { name: "Cambiar en Préstamos" })).toBeVisible();
  await expect(d.getByRole("button", { name: "Editar" })).toHaveCount(0);
  await d.getByRole("link", { name: "Cambiar en Préstamos" }).click();

  // Cambiar a S/ 500 con desglose: la cuota del 14 aparta S/ 500 (850 + 5,000 − 500 = S/ 5,350).
  const tarjeta = page.getByRole("region", { name: "Préstamo auto" });
  await tarjeta.getByRole("button", { name: "Cambiar cuota" }).click();
  const c = page.getByRole("dialog", { name: "Cambiar cuota de Préstamo auto" });
  await c.getByLabel("Cuota", { exact: true }).fill("500");
  await c.getByRole("radio", { name: "Con desglose" }).click();
  await c.getByLabel("Capital", { exact: true }).fill("430");
  await c.getByLabel("Interés", { exact: true }).fill("60");
  await c.getByLabel("Comisión", { exact: true }).fill("10");
  await c.getByRole("button", { name: "Guardar cuota" }).click();
  await expect(c).toBeHidden();
  await expect(tarjeta).toContainText(patron("Próxima cuotaS/ 500"));
  await expect(tarjeta).toContainText("Faltan 12 cuotas");
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 5,350.00", "^", "$")).first()).toBeVisible();

  // Deshacer vuelve a la cuota de S/ 470.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByText(patron("S/ 5,380.00", "^", "$")).first()).toBeVisible();
});
