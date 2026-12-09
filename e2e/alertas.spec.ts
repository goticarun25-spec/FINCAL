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
 * Centro de alertas (R11, E19, paso 7.5). Demostración: 2 avisos (pago grande del alquiler y el
 * sueldo del 15 dic en riesgo). Con una tarjeta de S/ 1,000 que vence el 5 dic: faltante urgente
 * (no se oculta) y la tarjeta por vencer.
 */
async function abrirAlertas(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("link", { name: /^Alertas/ }).first().click();
  else await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: /^Alertas/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
}

test("ocultar un aviso con «Entendido», verlo en ocultas y volver a mostrarlo", async ({ page, isMobile }) => {
  await abrirDemo(page);
  const contador = () => isMobile ? page.locator('a[href="/alertas"][aria-label^="Alertas"]')
    : page.getByRole("navigation", { name: "Secciones" }).locator('a[href="/alertas"]');
  if (isMobile) await expect(contador()).toHaveAttribute("aria-label", "Alertas: 2 nuevas");
  else await expect(contador()).toContainText("2");
  await abrirAlertas(page, isMobile);
  const avisos = page.getByRole("region", { name: "Avisos" });
  await expect(avisos.getByRole("article")).toHaveCount(2);
  await avisos.getByRole("article").filter({ hasText: "Pago grande" }).getByRole("button", { name: "Entendido" }).click();
  await expect(avisos.getByRole("article")).toHaveCount(1);
  if (!isMobile) await expect(contador()).toContainText("1");

  // Sigue oculta al volver (la demostración no sobrevive a recargar la página).
  await irA(page, "Inicio");
  await expect(page.getByRole("region", { name: "Alertas" }).getByRole("article")).toHaveCount(1);
  await abrirAlertas(page, isMobile);
  await expect(page.getByRole("region", { name: "Avisos" }).getByRole("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Ver ocultas (1)" }).click();
  await page.getByRole("button", { name: "Volver a mostrar" }).click();
  await expect(page.getByRole("region", { name: "Avisos" }).getByRole("article")).toHaveCount(2);
});

for (const t of ["oscuro", "claro"] as const) {
  test(`alertas urgentes con tarjeta y accesibilidad (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await abrirDemo(page);
    if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
    else await irA(page, "Ajustes");
    await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
    if (isMobile) await page.getByRole("link", { name: "Tarjetas", exact: true }).filter({ visible: true }).first().click();
    else await irA(page, "Tarjetas");
    await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
    const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
    await h.getByLabel("Nombre").fill("BBVA");
    await h.getByLabel("Deuda actual").fill("1000");
    await h.getByRole("button", { name: /Más datos/ }).click();
    await h.getByLabel("Día de cierre").fill("25");
    await h.getByLabel("Día de pago").fill("5");
    await h.getByRole("button", { name: "Agregar tarjeta" }).click();
    await expect(h).toBeHidden();

    await irA(page, "Inicio");
    await abrirAlertas(page, isMobile);
    const urgentes = page.getByRole("region", { name: "Requieren atención" });
    await expect(urgentes).toContainText(patron("Te faltan S/ 150"));
    await expect(urgentes.getByRole("article").filter({ hasText: "Te faltan" }).getByRole("button", { name: "Entendido" })).toHaveCount(0);
    await expect(urgentes).toContainText(patron("BBVA vence el sáb, 5 dic · S/ 1,000"));
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).exclude(BOTON_FLOTANTE).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    await urgentes.getByRole("article").filter({ hasText: "BBVA vence" }).getByRole("link", { name: "Pagar" }).click();
    await expect(page.getByRole("dialog", { name: "Pagar BBVA" })).toBeVisible();
  });
}
