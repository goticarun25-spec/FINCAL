import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { abrirDemo, irA } from "./apoyo.ts";

/** Paso 8.6 (E24): el botón «+» se esconde al bajar y vuelve al subir. Solo existe en el celular. */
test("el botón «+» se esconde al bajar y vuelve al subir", async ({ page, isMobile }) => {
  test.skip(!isMobile, "En computadora el botón está en la barra lateral.");
  await abrirDemo(page);
  await irA(page, "Análisis");
  const boton = page.getByRole("button", { name: "Nuevo movimiento" });
  await expect(boton).not.toHaveAttribute("data-oculto");
  await page.mouse.wheel(0, 400);
  await expect(boton).toHaveAttribute("data-oculto", "true");
  await expect(boton).toHaveCSS("opacity", "0");
  await page.mouse.wheel(0, -200);
  await expect(boton).not.toHaveAttribute("data-oculto");
  // Escondido y enfocado con el teclado: vuelve a aparecer.
  await page.mouse.wheel(0, 300);
  await expect(boton).toHaveAttribute("data-oculto", "true");
  await boton.focus();
  await expect(boton).not.toHaveAttribute("data-oculto");
});

test("accesibilidad incluyendo el botón «+» (sin excluirlo)", async ({ page }) => {
  await abrirDemo(page);
  await page.waitForTimeout(400);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} — ${n.failureSummary?.replace(/\s+/g, " ")}`).join(", ")}`)).toEqual([]);
});
