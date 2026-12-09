import { expect, test } from "@playwright/test";
import { abrirDemo, irA, sesionFicticia, sinServiciosExternos } from "./apoyo.ts";

/** Paso 9.4 (E31): Ajustes → Notificaciones. El envío y el cifrado se prueban con Node (supabase/functions/_shared). */
test("en la demostración los avisos no se pueden activar", async ({ page, isMobile }) => {
  await abrirDemo(page);
  if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
  else await irA(page, "Ajustes");
  const n = page.getByRole("region", { name: "Notificaciones" });
  await expect(n).toContainText("No disponible en la demostración.");
  await expect(n.getByRole("switch", { name: /Avisos en este dispositivo/ })).toBeDisabled();
  await expect(n).toContainText("nunca montos");
});

test("activar: pide permiso y, si el servidor no tiene las llaves, lo explica sin romperse", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  await sinServiciosExternos(page);
  await sesionFicticia(page);
  await page.route(/\/functions\/v1\/push-config/, (r) => r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"Los avisos aún no están configurados"}' }));
  await page.goto("/ajustes");
  const n = page.getByRole("region", { name: "Notificaciones" });
  const interruptor = n.getByRole("switch", { name: /Avisos en este dispositivo/ });
  await expect(interruptor).toHaveAttribute("aria-checked", "false");
  await expect(n).toContainText("Te pediremos permiso al activarlos.");
  await interruptor.click();
  await expect(n.getByRole("alert")).toContainText("Los avisos aún no están disponibles");
  await expect(interruptor).toHaveAttribute("aria-checked", "false");
});

test("permiso bloqueado: explica cómo activarlo", async ({ page, context }) => {
  await context.clearPermissions();
  await sinServiciosExternos(page);
  await sesionFicticia(page);
  await page.addInitScript(() => { Object.defineProperty(Notification, "requestPermission", { value: async () => "denied" }); });
  await page.goto("/ajustes");
  const n = page.getByRole("region", { name: "Notificaciones" });
  await n.getByRole("switch", { name: /Avisos en este dispositivo/ }).click();
  await expect(n.getByRole("alert")).toContainText("Los avisos están bloqueados para FINCAL");
});
