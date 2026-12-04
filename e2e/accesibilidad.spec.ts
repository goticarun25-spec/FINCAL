import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, sinServiciosExternos, tema } from "./apoyo.ts";

/**
 * Accesibilidad (sección de calidad de la especificación): WCAG 2.2 AA con axe en los dos temas,
 * y botones de al menos 44 × 44 px en el celular.
 */
async function revisar(page: Page, donde: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const detalle = r.violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 5).map((n) => `   ${n.target.join(" ")} — ${n.failureSummary?.split("\n").slice(1).join(" ")}`).join("\n")}`);
  expect(detalle, `${donde}:\n${detalle.join("\n")}`).toEqual([]);
}

/** Elementos tocables más chicos que 44 px (los enlaces dentro de un texto quedan fuera, como permite WCAG). */
async function chicos(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const fuera: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=radio], [role=button]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("p, label") && el.tagName !== "BUTTON") continue;
      if (r.width < 44 - 0.5 || r.height < 44 - 0.5) fuera.push(`${el.tagName.toLowerCase()} «${(el.getAttribute("aria-label") ?? el.innerText).trim().slice(0, 40)}» ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return fuera;
  });
}

for (const t of ["oscuro", "claro"] as const) {
  test.describe(`tema ${t}`, () => {
    test.beforeEach(async ({ page }) => tema(page, t));

    test("pantalla de entrada", async ({ page }) => {
      await sinServiciosExternos(page);
      await page.goto("/login");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await revisar(page, `Entrar (${t})`);
    });

    test("Inicio", async ({ page }) => {
      await abrirDemo(page);
      await expect(page.getByText("Saldo real").first()).toBeVisible();
      await revisar(page, `Inicio (${t})`);
    });

    test("Calendario y panel del día", async ({ page, isMobile }) => {
      await abrirDemo(page);
      await irA(page, "Calendario");
      await page.locator('[data-fecha="2026-12-05"]').click();
      await expect(isMobile ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Detalle del día" })).toBeVisible();
      await revisar(page, `Calendario (${t})`);
    });
  });
}

test.describe("botones de 44 px en el celular", () => {
  test.skip(({ isMobile }) => !isMobile, "solo en el celular");

  test("Bienvenida, Inicio y Calendario", async ({ page }) => {
    await abrirDemo(page);
    const malos: string[] = [];
    malos.push(...(await chicos(page)).map((m) => `Inicio: ${m}`));
    await irA(page, "Calendario");
    await expect(page.locator("[data-fecha]").first()).toBeVisible();
    malos.push(...(await chicos(page)).map((m) => `Calendario: ${m}`));
    await page.locator('[data-fecha="2026-12-05"]').click();
    await expect(page.getByRole("dialog")).toBeVisible();
    malos.push(...(await chicos(page)).map((m) => `Panel del día: ${m}`));
    expect(malos, malos.join("\n")).toEqual([]);
  });
});
