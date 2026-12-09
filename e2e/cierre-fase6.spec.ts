import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, tema } from "./apoyo.ts";

/**
 * axe marca el botón «+» (target-size) cuando flota sobre otro enlace de la pantalla. En uso real
 * ya no tapa nada: se esconde al bajar (E24) y lo de debajo queda al alcance. axe no puede saberlo,
 * por eso aquí se excluye; en Inicio, Análisis y el simulador se revisa sin excluirlo.
 */
const BOTON_FLOTANTE = '[aria-label="Nuevo movimiento"]';

/** Pantallas nuevas de la fase 6: WCAG 2.2 AA en los dos temas y botones de 44 px en el celular. */
async function revisar(page: Page, donde: string) {
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).exclude(BOTON_FLOTANTE).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const detalle = r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.failureSummary?.split("\n")[1] ?? ""}`).join(" | ")}`);
  expect(detalle, `${donde}:\n${detalle.join("\n")}`).toEqual([]);
}

async function chicos(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const fuera: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=radio], [role=switch]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("p, label") && el.tagName !== "BUTTON") continue;
      if ((el as HTMLInputElement).type === "date" || el.tagName === "TEXTAREA") continue;
      if (r.width < 43.5 || r.height < 43.5) fuera.push(`${el.tagName.toLowerCase()} «${(el.getAttribute("aria-label") ?? el.innerText).trim().slice(0, 40)}» ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return fuera;
  });
}

async function ajustes(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
  else await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Ajustes" }).filter({ visible: true }).first().click();
}

for (const t of ["oscuro", "claro"] as const) {
  test(`accesibilidad de Tarjetas, pagos, compras en cuotas y Préstamos (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await abrirDemo(page);
    const malos: string[] = [];
    const medir = async (donde: string) => { await revisar(page, `${donde} (${t})`); if (isMobile) malos.push(...(await chicos(page)).map((m) => `${donde}: ${m}`)); };

    await ajustes(page, isMobile);
    await medir("Ajustes con módulos");
    await page.getByRole("switch", { name: /Tarjetas de crédito/ }).click();
    if (isMobile) await page.getByRole("link", { name: "Tarjetas", exact: true }).filter({ visible: true }).first().click();
    else await irA(page, "Tarjetas");
    await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
    const h = page.getByRole("dialog", { name: "Agregar tarjeta" });
    await h.getByLabel("Nombre").fill("BBVA");
    await h.getByLabel("Deuda actual").fill("1000");
    await h.getByRole("button", { name: /Más datos/ }).click();
    await h.getByLabel("Límite de crédito").fill("5000");
    await h.getByLabel("Día de cierre").fill("25");
    await h.getByLabel("Día de pago").fill("5");
    await medir("Agregar tarjeta");
    await h.getByRole("button", { name: "Agregar tarjeta" }).click();
    await expect(h).toBeHidden();
    await medir("Tarjetas");

    if (isMobile) { await page.getByRole("button", { name: /BBVA/ }).first().click(); await medir("Detalle de tarjeta"); }
    await page.getByRole("button", { name: /^Pagar S\// }).filter({ visible: true }).first().click();
    await expect(page.getByRole("dialog", { name: "Pagar BBVA" })).toBeVisible();
    await medir("Pagar tarjeta");
    await page.getByRole("dialog", { name: "Pagar BBVA" }).getByRole("button", { name: "Cerrar" }).last().click();

    if (isMobile) await page.getByRole("button", { name: /BBVA/ }).first().click();
    await page.getByRole("button", { name: "+ Compra" }).filter({ visible: true }).first().click();
    const form = page.getByRole("dialog", { name: "Nuevo movimiento" });
    await page.keyboard.type("900");
    await form.getByRole("radio", { name: "En cuotas" }).click();
    await medir("Compra en cuotas");
    await page.keyboard.press("Escape");
    await expect(form).toBeHidden();

    if (isMobile) { await ajustes(page, true); await page.getByRole("link", { name: "Préstamos", exact: true }).filter({ visible: true }).first().click(); }
    else await irA(page, "Préstamos");
    await page.getByRole("button", { name: "+ Agregar", exact: true }).click();
    const p = page.getByRole("dialog", { name: "Agregar préstamo" });
    await p.getByLabel("Nombre").fill("Préstamo auto");
    await p.getByLabel("Monto recibido").fill("5000");
    await p.getByLabel("Cuota", { exact: true }).fill("470");
    await p.getByLabel("Día de pago").fill("14");
    await medir("Agregar préstamo");
    await p.getByRole("button", { name: "Agregar préstamo" }).click();
    await expect(p).toBeHidden();
    await medir("Préstamos");
    expect(malos, malos.join("\n")).toEqual([]);
  });
}
