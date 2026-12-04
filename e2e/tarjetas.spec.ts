import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, patron } from "./apoyo.ts";

/**
 * Tarjetas (R7, R8, D8) con la demostración: activar el módulo, agregar la «Tarjeta principal»
 * de las maquetas (deuda S/ 1,000, límite S/ 5,000, cierre 25, pago 5) y la «Tarjeta compras»
 * (S/ 450, sin fechas: se reserva completa). Apagar el módulo no borra nada.
 */
async function ajustes(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
  else await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Ajustes" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
}
async function abrirTarjetas(page: Page, isMobile: boolean) {
  if (isMobile) { await ajustes(page, true); await page.getByRole("link", { name: "Tarjetas", exact: true }).filter({ visible: true }).first().click(); }
  else await irA(page, "Tarjetas");
  await expect(page.getByRole("heading", { level: 1, name: "Tarjetas de crédito" })).toBeVisible();
}

test("activar, agregar dos tarjetas y ver sus cifras", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  const modulo = page.getByRole("switch", { name: /Tarjetas de crédito/ });
  await expect(modulo).toHaveAttribute("aria-checked", "false");
  await modulo.click();
  await expect(modulo).toHaveAttribute("aria-checked", "true");
  await abrirTarjetas(page, isMobile);

  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  let h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill("4111 1111 1111 1111");
  await h.getByLabel("Deuda actual").fill("1000");
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();
  await expect(h.getByText("No escribas el número de la tarjeta")).toBeVisible();
  await h.getByLabel("Nombre").fill("Tarjeta principal");
  await h.getByRole("button", { name: /Más datos/ }).click();
  await h.getByLabel("Límite de crédito").fill("5000");
  await h.getByLabel("Día de cierre").fill("25");
  await h.getByLabel("Día de pago").fill("5");
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();

  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill("Tarjeta compras");
  await h.getByLabel("Deuda actual").fill("450");
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();

  const resumen = page.getByRole("region", { name: /Resumen de tarjetas/ });
  await expect(resumen).toContainText(patron("Deuda totalS/ 1,450.00"));
  await expect(resumen).toContainText(patron("Crédito disponibleS/ 4,000"));
  await expect(resumen).toContainText(patron("Deuda sin fechaS/ 450"));
  await expect(page.getByRole("button", { name: /Tarjeta principal/ }).first()).toContainText("20 % usado");

  // La deuda de hoy de la principal vence el 5 (S/ 1,000) y la sin fecha se reserva completa (P8):
  // con S/ 850 libres, el disponible queda en S/ 0 y faltan S/ 600 (estado de riesgo de las maquetas).
  await expect(resumen).toContainText(patron("Próximo pagoS/ 1,000"));
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 0.00", "^", "$")).first()).toBeVisible();

  // Apagar el módulo: desaparece del menú, pero la reserva sigue (D8).
  await ajustes(page, isMobile);
  await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
  if (!isMobile) await expect(page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Tarjetas" })).toHaveCount(0);
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 0.00", "^", "$")).first()).toBeVisible();
});

test("una tarjeta pasada de su límite no muestra disponible negativo", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
  await abrirTarjetas(page, isMobile);
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill("BBVA");
  await h.getByLabel("Deuda actual").fill("1000");
  await h.getByRole("button", { name: /Más datos/ }).click();
  await h.getByLabel("Límite de crédito").fill("500");
  await expect(h.getByText("La deuda es mayor que el límite")).toBeVisible();
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();
  const resumen = page.getByRole("region", { name: /Resumen de tarjetas/ });
  await expect(resumen).toContainText(patron("Crédito disponibleS/ 0"));
  await expect(resumen).toContainText(patron("pasaste el límite por S/ 500"));
  await expect(resumen).not.toContainText("−");
  await expect(page.getByRole("button", { name: /BBVA/ }).first()).toContainText(patron("Pasaste el límite por S/ 500"));
});

test("compra en cuotas con la pregunta H3, y una compra que ya estaba en la deuda", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
  await abrirTarjetas(page, isMobile);
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill("Tarjeta principal");
  await h.getByLabel("Deuda actual").fill("1000");
  await h.getByRole("button", { name: /Más datos/ }).click();
  await h.getByLabel("Límite de crédito").fill("5000");
  await h.getByLabel("Día de cierre").fill("25");
  await h.getByLabel("Día de pago").fill("5");
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();

  // Compra de S/ 900 en 3 cuotas, hoy (mismo día que la deuda inicial: pregunta H3 sin respuesta por defecto).
  await page.getByRole("button", { name: /Tarjeta principal/ }).first().click();
  await page.getByRole("button", { name: "+ Compra" }).filter({ visible: true }).first().click();
  const form = page.getByRole("dialog", { name: "Nuevo movimiento" });
  await page.keyboard.type("900");
  await expect(form.getByRole("button", { name: /Tarjeta principal/ })).toHaveAttribute("aria-pressed", "true");
  await form.getByRole("radio", { name: "En cuotas" }).click();
  await expect(form.getByText(/3 cuotas de S\/\s*300\.00/)).toBeVisible();
  await form.getByRole("button", { name: "Guardar compra" }).click();
  await expect(form.getByText("Responde si esta compra ya estaba incluida")).toBeVisible();
  await form.getByRole("button", { name: "No, súmala" }).click();
  await form.getByRole("button", { name: "Guardar compra" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Compra con tarjeta guardada · 3 cuotas" })).toBeVisible();

  const resumen = page.getByRole("region", { name: /Resumen de tarjetas/ });
  await expect(resumen).toContainText(patron("Deuda totalS/ 1,900.00"));
  await expect(page.getByRole("button", { name: /Tarjeta principal/ }).first()).toContainText("38 % usado");

  // Una compra de ayer que ya estaba en la deuda inicial: cuenta como gasto, la deuda no cambia.
  if (isMobile) await page.getByRole("button", { name: /Tarjeta principal/ }).first().click();
  await page.getByRole("button", { name: "+ Compra" }).filter({ visible: true }).first().click();
  await page.keyboard.type("200");
  await form.getByRole("button", { name: "Ayer" }).click();
  await form.getByRole("button", { name: "Sí, ya estaba" }).click();
  await form.getByRole("button", { name: "Guardar compra" }).click();
  await expect(form).toBeHidden();
  await expect(resumen).toContainText(patron("Deuda totalS/ 1,900.00"));
  if (isMobile) await page.getByRole("button", { name: /Tarjeta principal/ }).first().click();
  await expect(page.getByRole("region", { name: "Últimos cargos" }).filter({ visible: true }).first()).toContainText("ya estaba en la deuda");
});

test("pagar la tarjeta no cambia el disponible; actualizar deuda, mínimo y efectivo", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
  await abrirTarjetas(page, isMobile);
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill("BBVA");
  await h.getByLabel("Deuda actual").fill("300");
  await h.getByRole("button", { name: /Más datos/ }).click();
  await h.getByLabel("Límite de crédito").fill("5000");
  await h.getByLabel("Día de cierre").fill("25");
  await h.getByLabel("Día de pago").fill("5");
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();
  const detalle = async () => { if (isMobile) await page.getByRole("button", { name: /BBVA/ }).first().click(); };
  const resumen = page.getByRole("region", { name: /Resumen de tarjetas/ });

  // Pagar S/ 300 hoy desde la Cuenta sueldo: la deuda queda en 0 y «Puedes gastar hoy» sigue en S/ 550 (R9).
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 550.00", "^", "$")).first()).toBeVisible();
  await abrirTarjetas(page, isMobile);
  await detalle();
  await page.getByRole("button", { name: /^Pagar S\/\s*300/ }).filter({ visible: true }).first().click();
  const pagar = page.getByRole("dialog", { name: "Pagar BBVA" });
  await expect(pagar.getByRole("button", { name: /Vence/ })).toHaveAttribute("aria-pressed", "true");
  await pagar.getByRole("button", { name: "Hoy, ya lo pagué" }).click();
  await pagar.getByRole("button", { name: "Registrar pago" }).click();
  await expect(resumen).toContainText(patron("Deuda totalS/ 0.00"));
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 550.00", "^", "$")).first()).toBeVisible();

  // Actualizar deuda a S/ 120 (un ajuste, no un gasto): vence el 5 y baja el disponible a S/ 430.
  await abrirTarjetas(page, isMobile);
  await detalle();
  await page.getByRole("button", { name: "Actualizar deuda" }).filter({ visible: true }).first().click();
  const deuda = page.getByRole("dialog", { name: "Actualizar deuda de BBVA" });
  await deuda.getByLabel("Deuda según tu banco").fill("120");
  await deuda.getByRole("button", { name: "Guardar deuda" }).click();
  await expect(resumen).toContainText(patron("Deuda totalS/ 120.00"));
  await irA(page, "Inicio");
  await expect(page.getByText(patron("S/ 430.00", "^", "$")).first()).toBeVisible();

  // Mínimo del banco en el vencimiento del 5.
  await abrirTarjetas(page, isMobile);
  await detalle();
  await page.getByRole("region", { name: "Vencimientos" }).filter({ visible: true }).first().getByRole("button").first().click();
  const estado = page.getByRole("dialog", { name: /Estado que vence/ });
  await estado.getByLabel(/Pago mínimo del banco/).fill("50");
  await estado.getByRole("button", { name: "Guardar" }).click();
  await detalle();
  await expect(page.getByRole("region", { name: "Vencimientos" }).filter({ visible: true }).first()).toContainText(patron("mínimo S/ 50"));

  // Sacar S/ 200 de efectivo con S/ 10 de comisión: la deuda sube S/ 210.
  await page.getByRole("button", { name: "Sacar efectivo" }).filter({ visible: true }).first().click();
  const efectivo = page.getByRole("dialog", { name: "Efectivo de BBVA" });
  await efectivo.getByLabel("Monto").fill("200");
  await efectivo.getByLabel("Comisión (opcional)").fill("10");
  await efectivo.getByRole("button", { name: "Registrar disposición" }).click();
  await expect(resumen).toContainText(patron("Deuda totalS/ 330.00"));
});

test("el pago previsto de la tarjeta en el calendario abre «Pagar»", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
  await abrirTarjetas(page, isMobile);
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill("BBVA");
  await h.getByLabel("Deuda actual").fill("300");
  await h.getByRole("button", { name: /Más datos/ }).click();
  await h.getByLabel("Día de cierre").fill("25");
  await h.getByLabel("Día de pago").fill("5");
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();
  await expect(h).toBeHidden();

  await irA(page, "Calendario");
  await page.locator('[data-fecha="2026-12-05"]').click();
  const panel = isMobile ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Detalle del día" });
  await panel.getByRole("button", { name: /Pago de BBVA \(previsto\)/ }).click();
  await expect(page.getByRole("dialog", { name: "Pagar BBVA" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Pagar BBVA" }).getByRole("button", { name: /Vence/ })).toContainText(patron("S/ 300.00"));
});
