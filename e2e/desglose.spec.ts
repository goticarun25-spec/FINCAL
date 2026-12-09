import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/**
 * «¿De dónde sale?» (paso 7.2) con cifras del motor. Demostración: 4,250 − 2,400 − 1,000 = S/ 850.
 * Con una matrícula de S/ 3,000 el 14 ene (B1): alcanzaría para S/ 850, pero el 14 ene el saldo
 * quedaría en S/ 1,650, así que hoy se puede gastar S/ 650.
 */
async function abrirDesglose(page: Page) {
  await page.getByRole("button", { name: "¿De dónde sale?" }).click();
}

test("el desglose explica S/ 850 con las cuentas, los pagos y la reserva", async ({ page }) => {
  await abrirDemo(page);
  await abrirDesglose(page);
  const h = page.getByRole("dialog", { name: /¿De dónde sale S\/\s*850\?/ });
  await expect(h).toContainText(patron("Cuenta sueldoS/ 4,250.00"));
  await expect(h).toContainText(/Pagos hasta tu sueldo del/);
  await expect(h).toContainText(patron("S/ 2,400.00"));
  await expect(h).toContainText(patron("S/ 1,500"));
  await expect(h).toContainText(patron("Reserva de seguridadS/ 1,000.00"));
  await expect(h).toContainText(patron("Puedes gastar hoyS/ 850.00"));
  await expect(h).toContainText(patron("lo más bajo será S/ 1,850"));
  await expect(h.getByText("Limitado por")).toHaveCount(0);
});

test("una matrícula lejana limita lo que puedes gastar hoy (B1)", async ({ page, isMobile }) => {
  await abrirDemo(page);
  if (isMobile) await page.getByRole("button", { name: "Nuevo movimiento" }).click();
  else await page.getByRole("button", { name: "+ Movimiento" }).filter({ visible: true }).first().click();
  const form = page.getByRole("dialog", { name: "Nuevo movimiento" });
  await page.keyboard.type("3000");
  await form.getByLabel(/Descripción/).fill("Matrícula");
  await form.getByRole("button", { name: "Otra fecha" }).click();
  await form.getByLabel("Otra fecha").fill("2027-01-14");
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();

  await irA(page, "Inicio");
  await abrirDesglose(page);
  const h = page.getByRole("dialog", { name: /¿De dónde sale S\/\s*650\?/ });
  await expect(h).toContainText(patron("Alcanzaría paraS/ 850.00"));
  await expect(h).toContainText(/Limitado por: Matrícula y Cuota préstamo del jue, 14 ene/);
  await expect(h).toContainText(patron("tu saldo quedaría en S/ 1,650"));
  await expect(h).toContainText(patron("Puedes gastar hoyS/ 650.00"));
  await h.getByRole("link", { name: /en el calendario/ }).click();
  await expect(page).toHaveURL(/\/calendario\?fecha=2027-01-14/);
});
