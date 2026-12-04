import { expect, test } from "@playwright/test";
import { abrirDemo, esperado, irA, limpio, patron } from "./apoyo.ts";

/**
 * El calendario muestra exactamente lo que calcula el motor (I11): cada día de tres meses se
 * compara con computeSnapshot ejecutado fuera del navegador con los mismos datos.
 */
const motor = esperado("2026-11-30", "2027-03-07");
const MESES = [
  { titulo: "Diciembre 2026", mes: "2026-12" },
  { titulo: "Enero 2027", mes: "2027-01" },
  { titulo: "Febrero 2027", mes: "2027-02" },
];

test("Inicio muestra el mismo disponible que el motor", async ({ page }) => {
  await abrirDemo(page);
  await expect(page.getByText(patron(motor.disponible, "^", "$")).first()).toBeVisible();
});

test("cada día del calendario coincide con el motor durante tres meses", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await irA(page, "Calendario");
  for (const [i, m] of MESES.entries()) {
    if (i > 0) await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(page.getByRole("heading", { level: 1, name: m.titulo })).toBeVisible();
    const celdas = page.locator("[data-fecha]");
    await expect(celdas.first()).toBeVisible();
    const filas = await celdas.evaluateAll((els) => els.map((e) => ({
      fecha: e.getAttribute("data-fecha")!, cierre: e.getAttribute("data-cierre"), riesgo: e.getAttribute("data-riesgo"), texto: (e as HTMLElement).innerText,
    })));
    expect(filas.filter((f) => f.fecha.startsWith(m.mes)).length).toBeGreaterThanOrEqual(28);
    for (const f of filas) {
      const e = motor.dias[f.fecha];
      expect(e, `el motor no tiene ${f.fecha}`).toBeDefined();
      expect(f.cierre, `saldo de ${f.fecha}`).toBe(e!.cierre);
      expect(f.riesgo, `riesgo de ${f.fecha}`).toBe(e!.riesgo);
      // En computadora la cifra se ve dentro del día; en celular va en el panel.
      if (!isMobile) expect(limpio(f.texto), `cifra visible de ${f.fecha}`).toContain(limpio(e!.texto));
    }
  }
});

test("el panel del día cuadra con el motor", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await irA(page, "Calendario");
  for (const fecha of ["2026-12-05", "2026-12-14", "2026-12-15"]) {
    await page.locator(`[data-fecha="${fecha}"]`).click();
    const panel = isMobile ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Detalle del día" });
    await expect(panel).toBeVisible();
    const final = panel.locator("dl div").filter({ hasText: "Saldo final" });
    await expect(final).toHaveText(patron(motor.dias[fecha]!.texto, "Saldo final\\s*", "$"));
    if (isMobile) await panel.getByRole("button", { name: "Cerrar" }).click();
  }
});

test("las vistas Semana, Día y Agenda abren sin errores", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await abrirDemo(page);
  await irA(page, "Calendario");
  for (const vista of ["Semana", "Día", "Agenda", "Mes"]) {
    await page.getByRole("radio", { name: vista, exact: true }).click();
    await expect(page.getByRole("radio", { name: vista, exact: true })).toHaveAttribute("aria-checked", "true");
  }
  await page.getByRole("radio", { name: "Agenda", exact: true }).click();
  await expect(page.getByText(patron(motor.dias["2026-12-05"]!.texto, "cierre\\s*")).first()).toBeVisible();
  expect(errores).toEqual([]);
});
