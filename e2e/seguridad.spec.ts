import { expect, test } from "@playwright/test";
import { abrirDemo, irA } from "./apoyo.ts";

/** Paso 10.3 (E42): la política de seguridad de contenido está y no bloquea nada de la app. */
test("la página trae la CSP y recorrer la app no produce ninguna violación", async ({ page, isMobile }) => {
  const violaciones: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violaciones.push(m.text()); });
  await abrirDemo(page);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toMatch(/script-src 'self' 'sha256-[A-Za-z0-9+/=]+' https:\/\/challenges\.cloudflare\.com/);
  expect(csp).not.toContain("'unsafe-eval'");
  for (const seccion of ["Calendario", "Movimientos", "Análisis"]) await irA(page, seccion);
  if (!isMobile) await irA(page, "Ajustes");
  await page.goto("/login");
  await page.waitForTimeout(500);
  expect(violaciones).toEqual([]);
});
