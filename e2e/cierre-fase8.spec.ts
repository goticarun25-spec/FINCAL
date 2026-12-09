import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, tema } from "./apoyo.ts";

/** Pantallas nuevas de la fase 8: WCAG 2.2 AA en los dos temas y botones de 44 px en el celular. */
async function revisar(page: Page, donde: string) {
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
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
  test(`accesibilidad de Análisis, sus tablas, filtros, exportación, Movimientos filtrados y Privacidad (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await abrirDemo(page);
    const malos: string[] = [];
    const medir = async (donde: string) => { await revisar(page, `${donde} (${t})`); if (isMobile) malos.push(...(await chicos(page)).map((m) => `${donde}: ${m}`)); };

    await irA(page, "Análisis");
    await expect(page.getByRole("region", { name: "Gastos por categoría" })).toBeVisible();
    await medir("Análisis");
    for (const g of ["Ingresos y gastos por mes", "Gastos por categoría", "Saldo durante el periodo"]) {
      await page.getByRole("region", { name: g }).getByRole("button", { name: "Ver como tabla" }).click();
    }
    await medir("Análisis con las tablas");
    await page.getByRole("button", { name: "Otras fechas" }).click();
    await expect(page.getByLabel("Desde")).toBeVisible();
    await medir("Otras fechas");
    await page.getByRole("radio", { name: "Mismo mes de 2025" }).click();
    await medir("Comparado con el año pasado");

    await page.getByRole("button", { name: /Todas las categorías/ }).click();
    await expect(page.getByRole("dialog", { name: "Categorías" })).toBeVisible();
    await medir("Hoja de categorías");
    await page.getByRole("dialog", { name: "Categorías" }).getByRole("button", { name: "Ver resultados" }).click();

    await page.getByRole("button", { name: "Exportar CSV" }).click();
    await expect(page.getByRole("dialog", { name: "Exportar movimientos" })).toBeVisible();
    await medir("Exportar CSV");
    await page.getByRole("dialog", { name: "Exportar movimientos" }).getByRole("button", { name: "Cerrar" }).last().click();

    await page.getByRole("link", { name: /Ver estos movimientos/ }).click();
    await expect(page.getByRole("region", { name: "Totales del filtro" })).toBeVisible();
    await medir("Movimientos con el filtro");

    if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
    else await irA(page, "Ajustes");
    await expect(page.getByRole("region", { name: "Privacidad" })).toBeVisible();
    await medir("Ajustes · Privacidad");
    expect(malos, malos.join("\n")).toEqual([]);
  });
}
