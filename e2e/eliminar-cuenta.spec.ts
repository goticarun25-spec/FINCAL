import { expect, test } from "@playwright/test";
import { abrirDemo, irA, sesionFicticia, sinServiciosExternos } from "./apoyo.ts";

/** Paso 9.3 (E36): «Eliminar mi cuenta» en Ajustes → Privacidad. */
async function ajustes(page: import("@playwright/test").Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
  else await irA(page, "Ajustes");
}

test("en la demostración no se puede eliminar la cuenta", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await ajustes(page, isMobile);
  const priv = page.getByRole("region", { name: "Privacidad" });
  await expect(priv).toContainText("No disponible en la demostración.");
  await expect(priv.getByRole("button", { name: "Eliminar mi cuenta" })).toBeDisabled();
  await expect(priv.getByRole("link", { name: "Política de privacidad" })).toHaveAttribute("href", "/privacidad");
});

test("pide escribir ELIMINAR, la contraseña y la verificación antes de habilitar el botón", async ({ page, context }) => {
  await sinServiciosExternos(page);
  await sesionFicticia(page);
  await page.goto("/ajustes");
  const priv = page.getByRole("region", { name: "Privacidad" });
  await priv.getByRole("button", { name: "Eliminar mi cuenta" }).click();
  const hoja = page.getByRole("dialog", { name: "Eliminar mi cuenta" });
  await expect(hoja).toContainText("No se puede deshacer.");
  await expect(hoja.getByRole("button", { name: "Descargar mis datos antes (.zip)" })).toBeEnabled();
  const boton = hoja.getByRole("button", { name: "Eliminar mi cuenta para siempre" });
  await expect(boton).toBeDisabled();
  await hoja.getByLabel("Escribe ELIMINAR para confirmar").fill("eliminar");
  await hoja.getByLabel("Tu contraseña").fill("una-clave");
  // Sin la verificación de seguridad (Turnstile bloqueado en las pruebas) sigue deshabilitado.
  await expect(boton).toBeDisabled();
  await context.setOffline(true);
  await expect(hoja).toContainText("Necesitas conexión para eliminar tu cuenta.");
});

test("después de eliminar, la pantalla de entrada lo confirma", async ({ page }) => {
  await sinServiciosExternos(page);
  await page.goto("/login?cuenta=eliminada");
  await expect(page.getByRole("status").filter({ hasText: "Tu cuenta y todos tus datos fueron eliminados." })).toBeVisible();
});
