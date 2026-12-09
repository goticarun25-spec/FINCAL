import { expect, test } from "@playwright/test";
import { abrirDemo, patron } from "./apoyo.ts";

/**
 * Inicio completo (paso 7.1) con la demostración, cifras del motor: saldo real S/ 4,250 en 1 cuenta;
 * ingresos del mes S/ 0 con S/ 5,200 por cobrar el 15; gastos del mes S/ 230 con S/ 2,400 por pagar;
 * al 31 dic S/ 7,050. Alertas: el pago grande del alquiler (una vez, no cada mes) y el aviso E1
 * (si el sueldo del 15 dic no llega, el 5 ene faltarían S/ 100).
 */
test("Inicio: resumen del mes, alertas y enlaces al calendario", async ({ page }) => {
  await abrirDemo(page);
  const resumen = page.getByRole("region", { name: "Resumen del mes" });
  await expect(resumen).toContainText(patron("Saldo realS/ 4,250en 1 cuenta"));
  await expect(resumen).toContainText(patron("Ingresos del mesS/ 0S/ 5,200 por cobrar el"));
  await expect(resumen).toContainText(patron("Gastos del mesS/ 230S/ 2,400 por pagar"));
  await expect(resumen).toContainText(patron("S/ 7,050proyectado"));

  const hero = page.getByRole("region", { name: "Puedes gastar hoy" });
  await expect(hero).toContainText(patron("Pagos hasta el sueldo S/ 2,400"));
  await expect(hero).toContainText(patron("Reserva S/ 1,000"));

  const alertas = page.getByRole("region", { name: "Alertas" });
  await expect(alertas.getByRole("article")).toHaveCount(2);
  await expect(alertas).toContainText(patron("Pago grande: Alquiler S/ 1,500"));
  await expect(alertas).toContainText(patron("te faltarían S/ 100"));

  await alertas.getByRole("link", { name: "Ver el día" }).click();
  await expect(page).toHaveURL(/\/calendario\?fecha=2026-12-05/);
  await expect(page.locator('[data-fecha="2026-12-05"][aria-pressed="true"]').first()).toBeVisible();
});
