import { expect, test } from "@playwright/test";
import { abrirDemo } from "./apoyo.ts";

/** Paso 9.2 (E29): la app se guarda en el dispositivo y abre sin conexión. */
test("el service worker guarda la app completa, sin mapas de código ni archivos de servidor", async ({ request }) => {
  const sw = await (await request.get("/sw.js")).text();
  const lista = JSON.parse(sw.slice(sw.indexOf("const ARCHIVOS = ") + 17, sw.indexOf(";\nconst CACHE"))) as string[];
  expect(lista).toEqual(expect.arrayContaining(["/", "/manifest.webmanifest", "/fuentes/inter-regular.woff", "/iconos/icono-192.png"]));
  expect(lista.some((f) => /^\/assets\/.+\.js$/.test(f))).toBe(true);
  expect(lista.some((f) => /^\/assets\/.+\.css$/.test(f))).toBe(true);
  expect(lista.filter((f) => f.endsWith(".map") || f.endsWith("_headers") || f.endsWith(".txt"))).toEqual([]);
  expect(sw).toMatch(/const VERSION = "[0-9a-f]{12}"/);
});

test("sin conexión: avisa, y la app vuelve a abrir y navega sin red", async ({ page, context }) => {
  await abrirDemo(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  const aviso = page.getByRole("status").filter({ hasText: "Sin conexión." });
  await expect(aviso).toContainText("La demostración sigue funcionando.");

  // Recargar sin red: la abre el service worker, con su letra propia (sin Google Fonts).
  await page.reload();
  const texto = async () => `${page.url()} → ${(await page.locator("body").innerText()).slice(0, 400)}`;
  await expect(page.getByRole("heading", { level: 1 }), await page.waitForTimeout(1500).then(texto)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Sin conexión." })).toBeVisible();
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 16px "Inter"'); })).toBe(true);
  await page.goto("/calendario");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole("status").filter({ hasText: "Sin conexión." })).toHaveCount(0);
});
