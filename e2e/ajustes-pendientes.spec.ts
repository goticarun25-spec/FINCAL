import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/** Paso 7.6: la reserva en Ajustes y los pendientes de la fase 6. Cifras del motor con la demostración. */
async function ajustes(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
  else await irA(page, "Ajustes");
}

test("cambiar la reserva a S/ 1,200 baja lo que puedes gastar a S/ 650", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  const r = page.getByRole("region", { name: "Reserva de seguridad" });
  await r.getByLabel("Monto").fill("1200");
  await expect(r).toContainText(patron("S/ 650.00"));
  await r.getByRole("button", { name: "Guardar reserva" }).click();
  await irA(page, "Inicio");
  await expect(page.getByRole("region", { name: "Puedes gastar hoy" })).toContainText(patron("S/ 650.00"));
  await expect(page.getByRole("region", { name: "Puedes gastar hoy" })).toContainText(patron("Reserva S/ 1,200"));
});

test("saldo a favor en «Actualizar deuda» y cuota de préstamo pagada ayer", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
  if (isMobile) await page.getByRole("link", { name: "Tarjetas", exact: true }).filter({ visible: true }).first().click();
  else await irA(page, "Tarjetas");
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill("BBVA");
  await h.getByLabel("Deuda actual").fill("300");
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();
  await expect(h).toBeHidden();
  if (isMobile) await page.getByRole("button", { name: /BBVA/ }).first().click();
  await page.getByRole("button", { name: "Actualizar deuda" }).filter({ visible: true }).first().click();
  const d = page.getByRole("dialog", { name: "Actualizar deuda de BBVA" });
  await d.getByRole("button", { name: "Tengo saldo a favor" }).click();
  await d.getByLabel("Saldo a favor según tu banco").fill("50");
  await d.getByRole("button", { name: "Guardar deuda" }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole("region", { name: /Resumen de tarjetas/ })).toContainText(patron("Deuda totalS/ 0.00"));
  if (isMobile) await page.getByRole("button", { name: /BBVA/ }).first().click();
  await expect(page.getByText(patron("Saldo a favor S/ 50")).filter({ visible: true }).first()).toBeVisible();

  // Préstamo: la cuota se registra pagada ayer.
  if (isMobile) { await page.getByRole("dialog", { name: "BBVA" }).getByRole("button", { name: "Cerrar" }).click(); await ajustes(page, true); await page.getByRole("link", { name: "Préstamos", exact: true }).filter({ visible: true }).first().click(); }
  else await irA(page, "Préstamos");
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const p = page.getByRole("dialog", { name: "Agregar préstamo" });
  await p.getByLabel("Nombre").fill("Préstamo auto");
  await p.getByRole("radio", { name: "Ya lo estoy pagando" }).click();
  await p.getByLabel(/Capital que debes hoy/).fill("4000");
  await p.getByLabel("Cuota", { exact: true }).fill("470");
  await p.getByLabel("Día de pago").fill("3");
  await p.getByRole("button", { name: "Agregar préstamo" }).click();
  await expect(p).toBeHidden();
  const tarjeta = page.getByRole("region", { name: "Préstamo auto" });
  await tarjeta.getByLabel("Fecha de pago").fill("2026-12-02");
  await tarjeta.getByRole("button", { name: /Pagar cuota/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /Cuota pagada el .*2 dic/ })).toBeVisible();
});
