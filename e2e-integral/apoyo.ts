import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";

/** El Supabase local de la prueba (supabase start). La llave de servicio solo existe en esta máquina. */
export const admin = createClient(process.env.SUPABASE_URL_LOCAL!, process.env.SUPABASE_SERVICE_LOCAL!, { auth: { persistSession: false } });

export const CLAVE = "Fincal-Prueba-2026-k7Q";
export const correoNuevo = (n: string) => `prueba-${n}-${Date.now()}@fincal.test`;

export async function registrar(page: Page, correo: string): Promise<void> {
  await page.goto("/registro");
  await page.getByLabel("Correo", { exact: true }).fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill(CLAVE);
  await page.getByRole("checkbox").check();
  // La llave de prueba de Turnstile aprueba sola en unos segundos; si aún no, la app lo avisa y se
  // vuelve a intentar.
  for (let intento = 0; intento < 6 && !/\/verificar/.test(page.url()); intento += 1) {
    await page.getByRole("button", { name: "Crear cuenta" }).click();
    await page.waitForURL(/\/verificar/, { timeout: 5_000 }).catch(() => undefined);
  }
  const avisos = await page.getByRole("alert").allInnerTexts();
  expect(page.url(), `Avisos en el registro: ${avisos.join(" | ")}`).toMatch(/\/verificar/);
}

/** Confirma el correo como si la persona hubiera tocado el enlace (con la API de administración local). */
export async function confirmar(correo: string): Promise<string> {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const u = data.users.find((x) => x.email === correo);
  if (!u) throw new Error(`No existe ${correo}`);
  await admin.auth.admin.updateUserById(u.id, { email_confirm: true });
  return u.id;
}

const errores = new WeakMap<Page, string[]>();
/** Errores de la página (consola y excepciones), para explicar una pantalla en blanco. */
export function vigilar(page: Page): void {
  if (errores.has(page)) return;
  const lista: string[] = [];
  errores.set(page, lista);
  page.on("pageerror", (e) => lista.push(`excepción: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") lista.push(`consola: ${m.text().slice(0, 200)}`); });
}

export async function entrar(page: Page, correo: string): Promise<void> {
  vigilar(page);
  await page.goto("/login");
  await page.getByLabel("Correo", { exact: true }).fill(correo);
  // La etiqueta lleva también el enlace «¿La olvidaste?»: se ubica el campo por su función.
  await page.locator('input[autocomplete="current-password"]').fill(CLAVE);
  for (let intento = 0; intento < 6 && /\/login/.test(page.url()); intento += 1) {
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 5_000 }).catch(() => undefined);
  }
  const avisos = await page.getByRole("alert").allInnerTexts();
  expect(page.url(), `Avisos al entrar: ${avisos.join(" | ")}`).not.toMatch(/\/login/);
}

/** Bienvenida mínima: soles, una cuenta con S/ 1,000, sin tarjetas, sin fijos, reserva sugerida. */
export async function bienvenida(page: Page): Promise<void> {
  const titulo = page.getByRole("heading", { name: "Bienvenido a FINCAL" });
  await titulo.waitFor({ timeout: 30_000 }).catch(() => undefined);
  const estado = async () => `${page.url()} → «${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300)}» · ${(errores.get(page) ?? []).slice(0, 6).join(" ; ")}`;
  await expect(titulo, await estado()).toBeVisible({ timeout: 1_000 });
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nombre").fill("Cuenta sueldo");
  await page.getByLabel(/Saldo de hoy/).fill("1000");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Saltar este paso" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Terminar y ver cuánto puedo gastar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible({ timeout: 30_000 });
}

export async function gasto(page: Page, monto: string, descripcion: string): Promise<void> {
  await page.getByRole("button", { name: "+ Movimiento" }).filter({ visible: true }).first().click();
  const form = page.getByRole("dialog", { name: "Nuevo movimiento" });
  await page.keyboard.type(monto);
  const desc = form.getByLabel(/Descripción/);
  if (await desc.count()) await desc.fill(descripcion);
  await form.getByRole("button", { name: "Alimentación" }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();
}

/** Filas que el servidor guardó para esta persona (para comprobar que no hay duplicados). */
export async function movimientosEnServidor(userId: string): Promise<{ description: string | null; amount_minor: number }[]> {
  const { data } = await admin.from("movements").select("description, amount_minor").eq("user_id", userId).is("deleted_at", null);
  return (data ?? []) as { description: string | null; amount_minor: number }[];
}
