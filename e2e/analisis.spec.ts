import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { abrirDemo, irA, patron, tema } from "./apoyo.ts";

/**
 * Análisis (paso 8.1) con la demostración: en diciembre hay dos gastos realizados, Supermercado
 * S/ 150 (Alimentación) y Almuerzo S/ 80 (Restaurantes); noviembre está vacío. Los totales de
 * Análisis y los de «Ver estos movimientos» salen de la misma función: siempre cuadran.
 */
test("totales de este mes, filtro por categoría y los mismos totales en Movimientos", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Análisis");
  const totales = page.getByRole("region", { name: "Totales del periodo" });
  await expect(page.getByRole("button", { name: "Este mes" })).toHaveAttribute("aria-pressed", "true");
  await expect(totales).toContainText(patron("IngresosS/ 0"));
  await expect(totales).toContainText(patron("GastosS/ 230+S/ 230 frente a noviembre 2026"));
  await expect(totales).toContainText(patron("Ahorro del periodo−S/ 230"));

  await page.getByRole("link", { name: "Ver estos movimientos (2)" }).click();
  const mov = page.getByRole("region", { name: "Totales del filtro" });
  await expect(mov).toContainText(patron("GastosS/ 230"));
  await expect(page.getByRole("region", { name: "Movimientos (2)" }).getByRole("listitem")).toHaveCount(2);

  await page.getByRole("link", { name: "‹ Volver a Análisis" }).click();
  await page.getByRole("button", { name: /Todas las categorías/ }).click();
  await page.getByRole("dialog", { name: "Categorías" }).getByRole("button", { name: "Alimentación" }).click();
  await page.getByRole("dialog", { name: "Categorías" }).getByRole("button", { name: "Ver resultados" }).click();
  await expect(totales).toContainText(patron("GastosS/ 150"));
  await page.getByRole("link", { name: "Ver estos movimientos (1)" }).click();
  await expect(page.getByRole("region", { name: "Totales del filtro" })).toContainText(patron("GastosS/ 150"));
  await expect(page.getByRole("region", { name: "Movimientos (1)" })).toContainText("Supermercado");

  // Mes anterior: noviembre vacío.
  await page.getByRole("link", { name: "‹ Volver a Análisis" }).click();
  await page.getByRole("button", { name: "Mes anterior" }).click();
  await expect(totales).toContainText(patron("GastosS/ 0"));
});

test("gráficos: barras por mes, categorías que suman los gastos y vista como tabla", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Análisis");
  const barras = page.getByRole("region", { name: "Ingresos y gastos por mes" });
  await expect(barras.getByRole("img")).toHaveAttribute("aria-label", /diciembre 2026: ingresos S\/\s0(\.00)?, gastos S\/\s230/);
  await barras.getByRole("button", { name: "Ver como tabla" }).click();
  await expect(barras.getByRole("row", { name: /diciembre 2026/ })).toContainText(patron("S/ 0S/ 230−S/ 230"));
  await expect(barras.getByRole("row")).toHaveCount(7); // encabezado + 6 meses

  const cats = page.getByRole("region", { name: "Gastos por categoría" });
  const lista = cats.getByRole("list", { name: "Lista de categorías" });
  await expect(lista.getByRole("listitem")).toHaveCount(2);
  await expect(lista.getByRole("listitem").first()).toContainText(patron("Alimentación65 %S/ 150+S/ 150"));
  await expect(lista.getByRole("listitem").nth(1)).toContainText(patron("Restaurantes y delivery35 %S/ 80+S/ 80"));
  await expect(cats.getByRole("img")).toContainText(patron("S/ 230"));

  await expect(page.getByRole("region", { name: "Intereses y comisiones" })).toContainText("No pagaste intereses ni comisiones");
  await expect(page.getByRole("region", { name: "Saldo durante el periodo" }).getByRole("img")).toHaveAttribute("aria-label", /terminó en S\/\s4,250/);

  // Tocar una categoría abre sus movimientos.
  await lista.getByRole("link", { name: /Restaurantes y delivery/ }).click();
  await expect(page.getByRole("region", { name: "Movimientos (1)" })).toContainText("Almuerzo");
});

for (const t of ["oscuro", "claro"] as const) {
  test(`análisis sin problemas de accesibilidad (tema ${t})`, async ({ page }) => {
    await tema(page, t);
    await abrirDemo(page);
    await irA(page, "Análisis");
    await expect(page.getByRole("region", { name: "Gastos por categoría" })).toBeVisible();
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).exclude('[aria-label="Nuevo movimiento"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
}

test("indicadores: comprometido con lo fijo, ahorro con estimado al cierre y gastos fuera de lo común", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Análisis");
  const ind = page.getByRole("region", { name: "Indicadores" });
  // Gastos fijos de diciembre: alquiler 1,500 + seguro 450 + luz 180 + cuota 270 = 2,400; sueldo 5,200.
  await expect(ind).toContainText(patron("Comprometido en gastos fijos46.2 %S/ 2,400 de gastos fijos ÷ S/ 5,200"));
  await expect(ind).toContainText(patron("Ahorro del periodo−S/ 230"));
  await expect(ind).toContainText(patron("Al cierre, con lo confirmado que falta: S/ 2,570"));
  await expect(ind).toContainText("Gastos fuera de lo comúnNinguno");
  // Noviembre no tiene ingresos fijos: no se divide.
  await page.getByRole("button", { name: "Mes anterior" }).click();
  await expect(ind).toContainText("Sin ingresos fijos en el periodo no se puede calcular");
  await expect(ind).not.toContainText("Al cierre");
});

test("comparación: con el mes anterior o con el mismo mes del año pasado, total y por categoría", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Análisis");
  const comp = page.getByRole("region", { name: "Comparado con noviembre 2026" });
  await expect(comp).toContainText(patron("Gastos: noviembre 2026 S/ 0 → diciembre 2026 S/ 230+S/ 230"));
  await expect(comp).toContainText("En noviembre 2026 no registraste gastos.");

  await comp.getByRole("radio", { name: "Mismo mes de 2025" }).click();
  const anual = page.getByRole("region", { name: "Comparado con diciembre 2025" });
  await expect(anual).toContainText(patron("Gastos: diciembre 2025 S/ 0 → diciembre 2026 S/ 230"));
  await expect(anual.getByRole("radio", { name: "Mismo mes de 2025" })).toHaveAttribute("aria-checked", "true");
  // La elección se mantiene al cambiar de filtro y también cambia el texto de Gastos.
  await expect(page.getByRole("region", { name: "Totales del periodo" })).toContainText("frente a diciembre 2025");
  await page.getByRole("button", { name: /Todas las categorías/ }).click();
  await page.getByRole("dialog", { name: "Categorías" }).getByRole("button", { name: "Alimentación" }).click();
  await page.getByRole("dialog", { name: "Categorías" }).getByRole("button", { name: "Ver resultados" }).click();
  await expect(anual).toContainText(patron("diciembre 2026 S/ 150"));

  await anual.getByRole("radio", { name: "Mes anterior" }).click();
  await expect(page.getByRole("region", { name: "Comparado con noviembre 2026" })).toBeVisible();
});

test("exportar CSV: las mismas filas y la misma suma que Análisis", async ({ page }) => {
  await abrirDemo(page);
  await irA(page, "Análisis");
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  const hoja = page.getByRole("dialog", { name: "Exportar movimientos" });
  await expect(hoja).toContainText("2 movimientos");
  const [descarga] = await Promise.all([page.waitForEvent("download"), hoja.getByRole("button", { name: "Descargar CSV" }).click()]);
  expect(descarga.suggestedFilename()).toBe("fincal-movimientos-2026-12-01_2026-12-31.csv");
  const texto = Buffer.concat(await (async () => { const c: Buffer[] = []; for await (const b of (await descarga.createReadStream())) c.push(b as Buffer); return c; })()).toString("utf8");
  expect(texto.charCodeAt(0)).toBe(0xfeff);
  const lineas = texto.slice(1).trim().split("\r\n");
  expect(lineas[0]).toBe("Fecha,Descripción,Categoría,Tipo,Monto,Moneda,Cuenta o tarjeta,Estado");
  expect(lineas.slice(1)).toEqual([
    expect.stringMatching(/^2026-12-02,Supermercado,Alimentación,Gasto,150\.00,PEN,.+,Realizado$/),
    expect.stringMatching(/^2026-12-03,Almuerzo,Restaurantes y delivery,Gasto,80\.00,PEN,.+,Realizado$/),
  ]);
});

test("Ajustes → Privacidad: descargar mis datos arma un ZIP en el dispositivo", async ({ page, isMobile }) => {
  await abrirDemo(page);
  if (isMobile) await page.getByRole("link", { name: /ajustes, cuentas y tarjetas/i }).first().click();
  else await irA(page, "Ajustes");
  const priv = page.getByRole("region", { name: "Privacidad" });
  await expect(priv).toContainText("Estás en la demostración");
  const [descarga] = await Promise.all([page.waitForEvent("download"), priv.getByRole("button", { name: "Descargar mis datos (.zip)" }).click()]);
  expect(descarga.suggestedFilename()).toMatch(/^fincal-mis-datos-\d{4}-\d{2}-\d{2}\.zip$/);
  const c: Buffer[] = [];
  for await (const b of await descarga.createReadStream()) c.push(b as Buffer);
  const zip = Buffer.concat(c);
  expect(zip.subarray(0, 4).toString("hex")).toBe("504b0304");
  const texto = zip.toString("utf8");
  for (const nombre of ["LEEME.txt", "datos.json", "cuentas.csv", "movimientos.csv", "fijos.csv"]) expect(texto).toContain(nombre);
  expect(texto).toContain("Supermercado");
  await expect(priv.getByRole("status")).toContainText(/Listo: fincal-mis-datos-.+\.zip con \d+ registros/);
});
