import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, patron, tema } from "./apoyo.ts";

/**
 * axe marca el botón «+» (target-size) cuando flota sobre otro enlace de la pantalla. En uso real
 * ya no tapa nada: se esconde al bajar (E24) y lo de debajo queda al alcance. axe no puede saberlo,
 * por eso aquí se excluye; en Inicio, Análisis y el simulador se revisa sin excluirlo.
 */
const BOTON_FLOTANTE = '[aria-label="Nuevo movimiento"]';

/**
 * Inicio con deuda de tarjetas (E11), como en la maqueta: Tarjeta principal S/ 1,000 que vence el
 * 5 y Tarjeta compras S/ 450 sin fecha (se reserva completa). Con S/ 850 libres, «Puedes gastar
 * hoy» queda en S/ 0 y faltan S/ 600 antes del sueldo. Saldo real S/ 4,250; saldo neto S/ 2,800.
 */
async function ajustes(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
  else await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Ajustes" }).filter({ visible: true }).first().click();
}
async function tarjeta(page: Page, nombre: string, deuda: string, pago?: string) {
  await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
  const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
  await h.getByLabel("Nombre").fill(nombre);
  await h.getByLabel("Deuda actual").fill(deuda);
  if (pago) {
    await h.getByRole("button", { name: /Más datos/ }).click();
    await h.getByLabel("Día de cierre").fill("25");
    await h.getByLabel("Día de pago").fill(pago);
  }
  await h.getByRole("button", { name: "Agregar tarjeta" }).click();
  await expect(h).toBeHidden();
}

for (const t of ["oscuro", "claro"] as const) {
  test(`Inicio con deuda de tarjetas y en riesgo (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await abrirDemo(page);
    await ajustes(page, isMobile);
    await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
    if (isMobile) await page.getByRole("link", { name: "Tarjetas", exact: true }).filter({ visible: true }).first().click();
    else await irA(page, "Tarjetas");
    await tarjeta(page, "Tarjeta principal", "1000", "5");
    await tarjeta(page, "Tarjeta compras", "450");

    await irA(page, "Inicio");
    const hero = page.getByRole("region", { name: "Puedes gastar hoy" });
    await expect(hero).toContainText(patron("S/ 0.00"));
    await expect(hero).toContainText(patron("Te faltan S/ 600 para lo que vence antes de tu sueldo del"));
    await expect(hero).toContainText(patron("incluye S/ 1,450 de tarjetas"));
    await expect(page.getByRole("link", { name: /Deuda de tarjetas/ })).toContainText(patron("S/ 1,450"));
    await expect(page.getByText(patron("Saldo neto: S/ 2,800"))).toBeVisible();
    await expect(page.getByText(/sin fecha de pago/)).toBeVisible();
    await page.waitForTimeout(400);
    // El botón flotante «+» del celular queda encima de lo que haya en esa altura según el desplazamiento
    // (axe lo marca por superposición); se revisa aparte en accesibilidad.spec.ts.
    const r = await new AxeBuilder({ page }).exclude(BOTON_FLOTANTE).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    // Módulo apagado: solo un aviso que abre Tarjetas; la reserva sigue.
    await ajustes(page, isMobile);
    await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
    await irA(page, "Inicio");
    await expect(page.getByRole("link", { name: /Tienes S\/\s*1,450 por pagar en tarjetas/ })).toBeVisible();
    await expect(hero).toContainText(patron("S/ 0.00"));
  });
}
