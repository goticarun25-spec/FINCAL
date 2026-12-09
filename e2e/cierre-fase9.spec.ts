import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, sesionFicticia, sinServiciosExternos, tema } from "./apoyo.ts";

/** Pantallas nuevas de la fase 9: WCAG 2.2 AA en los dos temas y botones de 44 px en el celular. */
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

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

for (const t of ["oscuro", "claro"] as const) {
  test(`accesibilidad de instalar, sin conexión, notificaciones, privacidad y eliminar cuenta (tema ${t})`, async ({ page, context, isMobile }) => {
    await tema(page, t);
    await abrirDemo(page);
    const malos: string[] = [];
    const medir = async (donde: string) => { await revisar(page, `${donde} (${t})`); if (isMobile) malos.push(...(await chicos(page)).map((m) => `${donde}: ${m}`)); };

    if (isMobile) {
      await page.evaluate(() => {
        const e = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
        e.prompt = async () => undefined;
        e.userChoice = Promise.resolve({ outcome: "dismissed" });
        window.dispatchEvent(e);
      });
      await expect(page.getByRole("region", { name: "Instala FINCAL en tu teléfono" })).toBeVisible();
      await medir("Inicio con la tarjeta de instalar");
    }
    await context.setOffline(true);
    await expect(page.getByRole("status").filter({ hasText: "Sin conexión." })).toBeVisible();
    await medir("Sin conexión");
    await context.setOffline(false);
    expect(malos, malos.join("\n")).toEqual([]);
  });

  test(`accesibilidad de Ajustes de la fase 9 con una cuenta (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await sinServiciosExternos(page);
    await sesionFicticia(page);
    const malos: string[] = [];
    const medir = async (donde: string) => { await revisar(page, `${donde} (${t})`); if (isMobile) malos.push(...(await chicos(page)).map((m) => `${donde}: ${m}`)); };
    await page.goto("/ajustes");
    await expect(page.getByRole("region", { name: "Notificaciones" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Privacidad" })).toBeVisible();
    await medir("Ajustes: notificaciones y privacidad");
    await page.getByRole("region", { name: "Privacidad" }).getByRole("button", { name: "Eliminar mi cuenta" }).click();
    await expect(page.getByRole("dialog", { name: "Eliminar mi cuenta" })).toBeVisible();
    await medir("Eliminar mi cuenta");
    await page.goto("/app-nativa?reto=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    await expect(page.getByRole("heading", { name: "Volviendo a la app" })).toBeVisible();
    await medir("Volver a la app");
    expect(malos, malos.join("\n")).toEqual([]);
  });
}

test.describe("iPhone", () => {
  test.use({ userAgent: IPHONE });
  test("accesibilidad de la guía para instalar en iPhone", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Solo en el celular.");
    await abrirDemo(page);
    await page.getByRole("region", { name: "Instala FINCAL en tu teléfono" }).getByRole("button", { name: "Instalar" }).click();
    await expect(page.getByRole("dialog", { name: "Instalar FINCAL en tu iPhone" })).toBeVisible();
    await revisar(page, "Guía de iPhone");
    expect(await chicos(page)).toEqual([]);
  });
});
