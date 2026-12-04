import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { abrirDemo, irA, patron, tema } from "./apoyo.ts";

async function abrirCuentas(page: Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
    await page.getByRole("link", { name: "Cuentas", exact: true }).filter({ visible: true }).first().click();
  } else {
    await irA(page, "Cuentas");
  }
  await expect(page.getByRole("heading", { level: 1, name: "Cuentas" })).toBeVisible();
}

async function conciliar(page: Page, isMobile: boolean, banco: string) {
  await abrirCuentas(page, isMobile);
  await page.getByRole("button", { name: /Conciliar/ }).click();
  const c = page.getByRole("dialog", { name: "Conciliar Cuenta sueldo" });
  await c.getByLabel("Saldo en tu banco").fill(banco);
  await c.getByRole("button", { name: /Guardar ajuste/ }).click();
}

test("R17: cancelar un gasto ya conciliado mantiene el saldo conciliado", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await conciliar(page, isMobile, "4232.50");
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("S/ 4,232.50"));

  await irA(page, "Movimientos");
  await page.getByRole("radio", { name: "Historial" }).click();
  await page.getByRole("button", { name: /Almuerzo/ }).click();
  const detalle = isMobile ? page.getByRole("dialog", { name: "Almuerzo" }) : page.getByRole("complementary", { name: "Detalle del movimiento" });
  await detalle.getByRole("button", { name: "Cancelar" }).click();
  const pregunta = page.getByRole("dialog", { name: "¿Mantener el saldo conciliado?" });
  await expect(pregunta.getByRole("radio", { name: /Mantener el saldo conciliado/ })).toHaveAttribute("aria-checked", "true");
  await expect(pregunta).toContainText(patron("ajuste de −S/ 80.00"));
  await pregunta.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("button", { name: /Almuerzo/ })).toHaveCount(0);

  await abrirCuentas(page, isMobile);
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("S/ 4,232.50"));
});

test("R17: aceptar que el saldo cambie", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await conciliar(page, isMobile, "4232.50");
  await irA(page, "Movimientos");
  await page.getByRole("radio", { name: "Historial" }).click();
  await page.getByRole("button", { name: /Almuerzo/ }).click();
  const detalle = isMobile ? page.getByRole("dialog", { name: "Almuerzo" }) : page.getByRole("complementary", { name: "Detalle del movimiento" });
  await detalle.getByRole("button", { name: "Cancelar" }).click();
  const pregunta = page.getByRole("dialog", { name: "¿Mantener el saldo conciliado?" });
  await pregunta.getByRole("radio", { name: /Aceptar que el saldo cambie/ }).click();
  await pregunta.getByRole("button", { name: "Continuar" }).click();
  await abrirCuentas(page, isMobile);
  await expect(page.getByRole("region", { name: "Resumen de cuentas" })).toContainText(patron("S/ 4,312.50"));
});

test("las transferencias se ven en el panel del día del calendario", async ({ page, isMobile }) => {
  await abrirDemo(page);
  await abrirCuentas(page, isMobile);
  await page.getByRole("button", { name: "+ Nueva" }).click();
  const nueva = page.getByRole("dialog", { name: "Nueva cuenta" });
  await nueva.getByLabel("Nombre").fill("Efectivo");
  await nueva.getByRole("button", { name: "Efectivo", exact: true }).click();
  await nueva.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByRole("button", { name: /Transferir/ }).first().click();
  const t = page.getByRole("dialog", { name: "Transferir" });
  await t.getByLabel("Importe").fill("200");
  await t.getByRole("button", { name: /Transferir S\/\s*200/ }).click();

  await irA(page, "Calendario");
  await page.locator('[data-fecha="2026-12-03"]').click();
  const panel = isMobile ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Detalle del día" });
  await expect(panel.getByRole("button", { name: /Cuenta sueldo → Efectivo/ })).toBeVisible();
  // Entre dos cuentas para gastar, el saldo del día no cambia.
  await expect(page.locator('[data-fecha="2026-12-03"]')).toHaveAttribute("data-cierre", "425000");
});

/** Pantallas nuevas de la fase 5: WCAG 2.2 AA en los dos temas y botones de 44 px en el celular. */
async function revisar(page: Page, donde: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const detalle = r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.failureSummary?.split("\n")[1] ?? ""}`).join(" | ")}`);
  expect(detalle, `${donde}:\n${detalle.join("\n")}`).toEqual([]);
}

async function chicos(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const fuera: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=radio], [role=switch]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("p, label") && el.tagName !== "BUTTON") continue;
      if ((el as HTMLInputElement).type === "date" || el.tagName === "TEXTAREA") continue;
      if (r.width < 43.5 || r.height < 43.5) fuera.push(`${el.tagName.toLowerCase()} «${(el.getAttribute("aria-label") ?? el.innerText).trim().slice(0, 40)}» ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return fuera;
  });
}

for (const t of ["oscuro", "claro"] as const) {
  test(`accesibilidad de Movimientos, Recurrentes y Cuentas (tema ${t})`, async ({ page, isMobile }) => {
    await tema(page, t);
    await abrirDemo(page);
    const malos: string[] = [];
    await irA(page, "Movimientos");
    await page.getByRole("button", { name: /Alquiler/ }).click();
    await revisar(page, `Movimientos con detalle (${t})`);
    if (isMobile) { malos.push(...(await chicos(page)).map((m) => `Detalle: ${m}`)); await page.getByRole("dialog", { name: "Alquiler" }).getByRole("button", { name: "Cerrar" }).click(); }
    await irA(page, "Recurrentes");
    await revisar(page, `Recurrentes (${t})`);
    if (isMobile) malos.push(...(await chicos(page)).map((m) => `Recurrentes: ${m}`));
    await page.getByRole("button", { name: /Alquiler/ }).click();
    await page.getByRole("dialog", { name: "Alquiler" }).getByRole("button", { name: "Editar" }).click();
    await revisar(page, `Editor de fijo (${t})`);
    if (isMobile) malos.push(...(await chicos(page)).map((m) => `Editor: ${m}`));
    await page.getByRole("dialog", { name: "Editar Alquiler" }).getByRole("button", { name: "Cerrar" }).first().click();
    await abrirCuentas(page, isMobile);
    await revisar(page, `Cuentas (${t})`);
    if (isMobile) malos.push(...(await chicos(page)).map((m) => `Cuentas: ${m}`));
    await page.getByRole("button", { name: /Conciliar/ }).click();
    await revisar(page, `Conciliar (${t})`);
    if (isMobile) malos.push(...(await chicos(page)).map((m) => `Conciliar: ${m}`));
    expect(malos, malos.join("\n")).toEqual([]);
  });
}

test("el botón de Google sigue las pautas de marca", async ({ page }) => {
  await page.route(/supabase\.co|challenges\.cloudflare\.com/, (r) => r.abort());
  await page.goto("/login");
  const boton = page.getByRole("button", { name: "Continuar con Google" });
  await expect(boton).toBeVisible();
  await expect(boton.locator("svg path")).toHaveCount(4);
});
