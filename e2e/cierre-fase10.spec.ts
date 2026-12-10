import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { sesionFicticia, sinServiciosExternos, tema } from "./apoyo.ts";

/** Fase 10.5 y 10.6: política pública y «Reportar un problema». WCAG 2.2 AA en los dos temas. */
async function revisar(page: Page, donde: string) {
  await page.waitForTimeout(350);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const detalle = r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.failureSummary?.split("\n")[1] ?? ""}`).join(" | ")}`);
  expect(detalle, `${donde}:\n${detalle.join("\n")}`).toEqual([]);
}

async function chicos(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const fuera: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, [role=switch], summary")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("p, label") && el.tagName !== "BUTTON") continue;
      if (r.width < 43.5 || r.height < 43.5) fuera.push(`${el.tagName.toLowerCase()} «${(el.getAttribute("aria-label") ?? el.innerText).trim().slice(0, 40)}» ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return fuera;
  });
}

for (const t of ["oscuro", "claro"] as const) {
  test(`la política de privacidad y los términos se abren sin iniciar sesión (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await sinServiciosExternos(page);
    await page.goto("/privacidad");
    await expect(page.getByRole("heading", { level: 1, name: "Política de privacidad" })).toBeVisible();
    await expect(page.getByText("Responsable: Carlos Chavez")).toBeVisible();
    const indice = page.getByRole("navigation", { name: "Contenido" });
    await expect(indice.getByRole("link")).toHaveCount(10);
    await indice.getByRole("link", { name: "5. Tus derechos" }).click();
    await expect(page).toHaveURL(/#derechos$/);
    await expect(page.getByRole("heading", { name: "5. Tus derechos" })).toBeInViewport();
    await expect(page.getByText("cierra sesión al terminar")).toBeVisible();
    await expect(page.getByText("escribe a fincal.appcarunder@gmail.com")).toBeVisible();
    await revisar(page, `Política (${t})`);
    if (isMobile) expect(await chicos(page)).toEqual([]);
    await page.getByRole("link", { name: "Ver los términos de uso" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Términos de uso" })).toBeVisible();
    await expect(page).toHaveTitle("Términos de uso · FINCAL");
    await revisar(page, `Términos (${t})`);
  });

  test(`Ajustes → Ayuda: preguntas y reportar un problema (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await sinServiciosExternos(page);
    await sesionFicticia(page);
    let enviado: Record<string, unknown> | null = null;
    await page.route(/\/rest\/v1\/rpc\/reportar_problema/, async (r) => {
      enviado = r.request().postDataJSON() as Record<string, unknown>;
      await r.fulfill({ status: 200, contentType: "application/json", body: "12" });
    });
    await page.goto("/ajustes");
    const ayuda = page.getByRole("region", { name: "Ayuda" });
    await expect(ayuda).toBeVisible();
    await ayuda.getByText("Uso una computadora compartida").click();
    await expect(ayuda.getByText("Cierra sesión al terminar")).toBeVisible();
    await revisar(page, `Ayuda (${t})`);
    if (isMobile) expect(await chicos(page)).toEqual([]);

    await ayuda.getByRole("button", { name: "Reportar un problema" }).click();
    const hoja = page.getByRole("dialog", { name: "Reportar un problema" });
    await expect(hoja.getByRole("button", { name: "Enviar" })).toBeDisabled();
    await hoja.getByLabel("¿Qué pasó?").fill("El disponible no cambió al guardar un gasto");
    await hoja.getByLabel("¿Dónde? (opcional)").selectOption("Inicio");
    await expect(hoja.getByLabel("Incluir datos técnicos", { exact: false })).toBeChecked();
    await hoja.getByText("Ver exactamente qué se envía").click();
    await revisar(page, `Reportar un problema (${t})`);
    if (isMobile) expect(await chicos(page)).toEqual([]);
    await hoja.getByRole("button", { name: "Enviar" }).click();
    await expect(ayuda.getByRole("status")).toHaveText("Gracias. Recibimos tu reporte n.º 12.");
    await expect(hoja).toBeHidden();

    expect(enviado).not.toBeNull();
    const cuerpo = enviado as unknown as { p_texto: string; p_lugar: string; p_tecnico: Record<string, unknown> };
    expect(cuerpo.p_texto).toBe("El disponible no cambió al guardar un gasto");
    expect(cuerpo.p_lugar).toBe("Inicio");
    expect(Object.keys(cuerpo.p_tecnico).sort()).toEqual(["errores", "navegador", "pantalla", "plataforma", "ruta", "tema", "version"]);
    expect(cuerpo.p_tecnico.ruta).toBe("/ajustes");
  });
}

test("sin datos técnicos, el reporte solo lleva el texto", async ({ page }) => {
  await sinServiciosExternos(page);
  await sesionFicticia(page);
  let tecnico: unknown = "sin enviar";
  await page.route(/\/rest\/v1\/rpc\/reportar_problema/, async (r) => {
    tecnico = (r.request().postDataJSON() as { p_tecnico: unknown }).p_tecnico;
    await r.fulfill({ status: 200, contentType: "application/json", body: "13" });
  });
  await page.goto("/ajustes");
  await page.getByRole("region", { name: "Ayuda" }).getByRole("button", { name: "Reportar un problema" }).click();
  const hoja = page.getByRole("dialog", { name: "Reportar un problema" });
  await hoja.getByLabel("¿Qué pasó?").fill("Un botón se ve cortado");
  await hoja.getByLabel("Incluir datos técnicos", { exact: false }).uncheck();
  await expect(hoja.getByText("Ver exactamente qué se envía")).toBeHidden();
  await hoja.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Gracias. Recibimos tu reporte n.º 13.")).toBeVisible();
  expect(tecnico).toBeNull();
});
