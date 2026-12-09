import { expect, test } from "@playwright/test";
import { abrirDemo } from "./apoyo.ts";

/** Paso 9.1: PWA instalable (manifiesto, iconos, etiquetas de iPhone) y la invitación a instalar (E30). */
test("manifiesto válido con iconos que existen", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/apple-touch-icon.png");
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
  const r = await request.get("/manifest.webmanifest");
  expect(r.ok()).toBe(true);
  const m = await r.json();
  expect(m).toMatchObject({ name: "FINCAL", lang: "es", display: "standalone", start_url: "/?origen=app", scope: "/" });
  const tamanos = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(tamanos).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
  for (const src of [...m.icons.map((i: { src: string }) => i.src), "/apple-touch-icon.png", "/favicon.svg"]) {
    const icono = await request.get(src);
    expect(icono.ok(), src).toBe(true);
    expect(icono.headers()["content-type"]).toMatch(/image\//);
  }
  for (const s of m.shortcuts) expect((await request.get(s.url)).ok(), s.url).toBe(true);
});

test("Android: la tarjeta «Instalar» usa el aviso del navegador y «Ahora no» la oculta", async ({ page, isMobile }) => {
  test.skip(!isMobile, "La tarjeta es del celular; en computadora el botón está en la barra lateral.");
  await abrirDemo(page);
  // Simula el evento que Chrome dispara cuando la app se puede instalar.
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    (window as unknown as { pedido: number }).pedido = 0;
    e.prompt = async () => { (window as unknown as { pedido: number }).pedido += 1; };
    e.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(e);
  });
  const tarjeta = page.getByRole("region", { name: "Instala FINCAL en tu teléfono" });
  await expect(tarjeta).toBeVisible();
  await tarjeta.getByRole("button", { name: "Instalar" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { pedido: number }).pedido)).toBe(1);
  await expect(tarjeta).toHaveCount(0);
});

test.describe("iPhone", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  test("sin botón de instalar: muestra la guía de tres toques; «Ahora no» la oculta", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Solo en el celular.");
    await abrirDemo(page);
    const tarjeta = page.getByRole("region", { name: "Instala FINCAL en tu teléfono" });
    await tarjeta.getByRole("button", { name: "Instalar" }).click();
    const guia = page.getByRole("dialog", { name: "Instalar FINCAL en tu iPhone" });
    await expect(guia.getByRole("listitem")).toHaveCount(3);
    await expect(guia).toContainText("Agregar a inicio");
    await guia.getByRole("button", { name: "Entendido" }).click();
    await tarjeta.getByRole("button", { name: "Ahora no" }).click();
    await expect(tarjeta).toHaveCount(0);
    expect(Number(await page.evaluate(() => localStorage.getItem("fincal:instalar-oculto-hasta")))).toBeGreaterThan(Date.now() + 29 * 86_400_000);
  });
});
