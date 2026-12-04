import { expect, test } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/**
 * Cuentas (R10, R17) con la demostración: Cuenta sueldo S/ 4,250, puedes gastar S/ 850.
 * Crear una cuenta de ahorro, pasarle S/ 500 (el disponible baja a S/ 350) y conciliar.
 */
async function abrirCuentas(page: import("@playwright/test").Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
    await page.getByRole("link", { name: "Cuentas", exact: true }).filter({ visible: true }).first().click();
  } else {
    await irA(page, "Cuentas");
  }
  await expect(page.getByRole("heading", { level: 1, name: "Cuentas" })).toBeVisible();
}

test("crear ahorro, transferir S/ 500 y ver el disponible bajar", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirCuentas(page, isMobile);
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("S/ 4,250.00"));

  await page.getByRole("button", { name: "+ Nueva" }).click();
  const nueva = page.getByRole("dialog", { name: "Nueva cuenta" });
  await nueva.getByLabel("Nombre").fill("Ahorro");
  await nueva.getByRole("button", { name: "Ahorro", exact: true }).click();
  await nueva.getByLabel("Saldo inicial").fill("3000");
  await expect(nueva.getByRole("switch", { name: /Cuenta para gastar/ })).toHaveAttribute("aria-checked", "false");
  await nueva.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("Ahorro aparteS/ 3,000"));

  await page.getByRole("button", { name: /Transferir/ }).first().click();
  const t = page.getByRole("dialog", { name: "Transferir" });
  await t.getByLabel("Importe").fill("500");
  await expect(t).toContainText(patron("pasa de S/ 850 a S/ 350"));
  await t.getByRole("button", { name: /Transferir S\/\s*500/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Transferencia guardada" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("S/ 3,750.00"));

  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 350.00", "^", "$")).first()).toBeVisible();
  await irA(page, "Movimientos");
  await page.getByRole("radio", { name: "Historial" }).click();
  await expect(page.getByRole("button", { name: /Cuenta sueldo → Ahorro/ })).toBeVisible();
});

test("conciliar con el saldo del banco y deshacer", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirCuentas(page, isMobile);
  await page.getByRole("button", { name: /Conciliar/ }).click();
  const c = page.getByRole("dialog", { name: "Conciliar Cuenta sueldo" });
  await c.getByLabel("Saldo en tu banco").fill("4232.50");
  await expect(c).toContainText(patron("Diferencia−S/ 17.50"));
  await c.getByRole("button", { name: /Guardar ajuste de −S\/\s*17\.50/ }).click();
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("S/ 4,232.50"));
  await expect(page.getByText(/Conciliada el/)).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("S/ 4,250.00"));
});
