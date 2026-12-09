import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, tema } from "./apoyo.ts";

/** Pantallas nuevas de la fase 7: WCAG 2.2 AA en los dos temas y botones de 44 px en el celular. */
async function revisar(page: Page, donde: string) {
  await page.waitForTimeout(350);
  // El botón flotante «+» queda fuera: axe lo marca por superponerse a lo que tenga debajo (ver informe).
  const r = await new AxeBuilder({ page }).exclude('[aria-label="Nuevo movimiento"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const detalle = r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.failureSummary?.split("\n")[1] ?? ""}`).join(" | ")}`);
  expect(detalle, `${donde}:\n${detalle.join("\n")}`).toEqual([]);
}

async function chicos(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const fuera: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=radio], [role=switch], summary")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("p, label") && el.tagName !== "BUTTON") continue;
      if ((el as HTMLInputElement).type === "date" || el.tagName === "TEXTAREA") continue;
      if (r.width < 43.5 || r.height < 43.5) fuera.push(`${el.tagName.toLowerCase()} «${(el.getAttribute("aria-label") ?? el.innerText).trim().slice(0, 40)}» ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return fuera;
  });
}

for (const t of ["oscuro", "claro"] as const) {
  test(`accesibilidad de Inicio, desglose, gráfico, simulador, alertas y reserva (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await abrirDemo(page);
    const malos: string[] = [];
    const medir = async (donde: string) => { await revisar(page, `${donde} (${t})`); if (isMobile) malos.push(...(await chicos(page)).map((m) => `${donde}: ${m}`)); };

    await medir("Inicio completo");
    await page.getByRole("region", { name: "Tu saldo" }).getByRole("button", { name: "Ver como tabla" }).click();
    await medir("Gráfico como tabla");
    await page.getByRole("button", { name: "¿De dónde sale?" }).click();
    await expect(page.getByRole("dialog", { name: /¿De dónde sale/ })).toBeVisible();
    await medir("¿De dónde sale?");
    await page.getByRole("dialog", { name: /¿De dónde sale/ }).getByRole("button", { name: "Cerrar" }).last().click();

    await page.getByRole("link", { name: "Simular una compra" }).click();
    await page.getByLabel("¿Cuánto cuesta?").fill("1200");
    await expect(page.getByRole("table")).toBeVisible();
    await medir("Simulador");

    if (isMobile) { await irA(page, "Inicio"); await page.locator('a[href="/alertas"][aria-label^="Alertas"]').click(); }
    else await page.getByRole("navigation", { name: "Secciones" }).locator('a[href="/alertas"]').click();
    await expect(page.getByRole("heading", { level: 1, name: "Alertas" })).toBeVisible();
    await medir("Alertas");

    if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
    else await irA(page, "Ajustes");
    await page.getByRole("region", { name: "Reserva de seguridad" }).getByLabel("Monto").fill("1200");
    await medir("Ajustes con reserva");
    expect(malos, malos.join("\n")).toEqual([]);
  });
}
