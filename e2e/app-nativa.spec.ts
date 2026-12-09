import { expect, test } from "@playwright/test";
import { sesionFicticia, sinServiciosExternos } from "./apoyo.ts";

/** E37 (paso 9.6): la página web que usa la app nativa para iniciar sesión en el navegador. */
const reto = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

test("sin sesión: guarda el reto y pide iniciar sesión", async ({ page }) => {
  await sinServiciosExternos(page);
  await page.goto(`/app-nativa?reto=${reto}`);
  await expect(page).toHaveURL(/\/login$/);
  const guardado = await page.evaluate(() => JSON.parse(localStorage.getItem("fincal:reto-nativo") ?? "null"));
  expect(guardado.reto).toBe(reto);
});

test("con sesión: pide el código y vuelve a la app con él", async ({ page }) => {
  await sinServiciosExternos(page);
  await sesionFicticia(page);
  let pedido: unknown = null;
  await page.route(/\/functions\/v1\/sesion-nativa/, async (r) => { pedido = r.request().postDataJSON(); await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ codigo: "c".repeat(43) }) }); });
  // El navegador de prueba no conoce el esquema de la app: se detecta el intento de abrirla.
  const vuelta = page.waitForEvent("framenavigated").catch(() => null);
  await page.goto(`/app-nativa?reto=${reto}`);
  await expect(page.getByRole("link", { name: "Abrir FINCAL" })).toHaveAttribute("href", `pe.fincal.app://entrar?codigo=${"c".repeat(43)}`);
  expect(pedido).toEqual({ accion: "crear", reto });
  expect(await page.evaluate(() => localStorage.getItem("fincal:reto-nativo"))).toBeNull();
  await vuelta;
});

test("después de iniciar sesión en la web, una vuelta pendiente lleva a /app-nativa", async ({ page }) => {
  await sinServiciosExternos(page);
  await sesionFicticia(page);
  await page.route(/\/functions\/v1\/sesion-nativa/, (r) => r.fulfill({ status: 500, body: "{}" }));
  await page.addInitScript((r) => localStorage.setItem("fincal:reto-nativo", JSON.stringify({ reto: r, hasta: Date.now() + 60_000 })), reto);
  await page.goto("/");
  await expect(page).toHaveURL(/\/app-nativa$/);
  await expect(page.getByRole("alert")).toContainText("No se pudo preparar el acceso");
});

test("un reto con formato inválido no hace nada", async ({ page }) => {
  await sinServiciosExternos(page);
  await page.goto("/app-nativa?reto=malo");
  await expect(page).not.toHaveURL(/app-nativa/);
});
