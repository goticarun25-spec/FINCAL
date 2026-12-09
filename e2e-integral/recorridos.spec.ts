import { expect, test } from "@playwright/test";
import { admin, bienvenida, confirmar, correoNuevo, entrar, gasto, movimientosEnServidor, registrar } from "./apoyo.ts";

test("registro, confirmación del correo, bienvenida e Inicio con datos guardados en el servidor", async ({ page }) => {
  const correo = correoNuevo("registro");
  await registrar(page, correo);
  const uid = await confirmar(correo);
  await entrar(page, correo);
  await bienvenida(page);
  await expect(page.getByText(/1,000/).first()).toBeVisible();
  // La cuenta llegó al servidor (sincronización real) y los términos quedaron aceptados.
  await expect.poll(async () => (await admin.from("accounts").select("name").eq("user_id", uid)).data?.map((a) => a.name), { timeout: 30_000 }).toEqual(["Cuenta sueldo"]);
  const { data: perfil } = await admin.from("profiles").select("terms_version, onboarding_done").eq("user_id", uid).single();
  expect(perfil?.onboarding_done).toBe(true);
  expect(perfil?.terms_version).toBeTruthy();
});

test("dos dispositivos: un gasto hecho sin conexión llega al otro una sola vez", async ({ browser }) => {
  const correo = correoNuevo("dos");
  const a = await browser.newContext();
  const b = await browser.newContext();
  const pa = await a.newPage();
  const pb = await b.newPage();
  await registrar(pa, correo);
  const uid = await confirmar(correo);
  await entrar(pa, correo);
  await bienvenida(pa);

  // El segundo dispositivo entra y recibe lo del primero.
  await entrar(pb, correo);
  await expect(pb.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible({ timeout: 30_000 });
  await expect(pb.getByText(/1,000/).first()).toBeVisible({ timeout: 30_000 });

  // Sin conexión, el primero registra un gasto: queda guardado en el dispositivo.
  await a.setOffline(true);
  await gasto(pa, "35", "Mercado sin red");
  await expect(pa.getByRole("status").filter({ hasText: "Sin conexión." })).toBeVisible();
  expect(await movimientosEnServidor(uid)).toEqual([]);

  // Vuelve la red: se sube una sola vez y el otro dispositivo lo ve.
  await a.setOffline(false);
  await expect.poll(async () => (await movimientosEnServidor(uid)).length, { timeout: 60_000 }).toBe(1);
  expect((await movimientosEnServidor(uid))[0]!.amount_minor).toBe(3500);
  await pb.reload();
  await expect(pb.getByText(/965/).first()).toBeVisible({ timeout: 30_000 });
  // Recargar y volver a sincronizar no crea duplicados.
  await pa.reload();
  await pa.waitForTimeout(3000);
  expect((await movimientosEnServidor(uid)).length).toBe(1);
  await a.close();
  await b.close();
});

test("eliminar la cuenta borra la persona y sus datos del servidor, y no toca a otra", async ({ page, browser }) => {
  const otro = correoNuevo("otro");
  const ctxOtro = await browser.newContext();
  const pOtro = await ctxOtro.newPage();
  await registrar(pOtro, otro);
  const uidOtro = await confirmar(otro);
  await entrar(pOtro, otro);
  await bienvenida(pOtro);
  await ctxOtro.close();

  const correo = correoNuevo("eliminar");
  await registrar(page, correo);
  const uid = await confirmar(correo);
  await entrar(page, correo);
  await bienvenida(page);
  await expect.poll(async () => (await admin.from("accounts").select("id").eq("user_id", uid)).data?.length, { timeout: 30_000 }).toBe(1);

  await page.goto("/ajustes");
  await page.getByRole("region", { name: "Privacidad" }).getByRole("button", { name: "Eliminar mi cuenta" }).click();
  const hoja = page.getByRole("dialog", { name: "Eliminar mi cuenta" });
  await hoja.getByLabel("Escribe ELIMINAR para confirmar").fill("ELIMINAR");
  await hoja.getByLabel("Tu contraseña").fill("Fincal-Prueba-2026-k7Q");
  await expect(hoja.getByRole("button", { name: "Eliminar mi cuenta para siempre" })).toBeEnabled({ timeout: 30_000 });
  await hoja.getByRole("button", { name: "Eliminar mi cuenta para siempre" }).click();
  await expect(page).toHaveURL(/\/login\?cuenta=eliminada/, { timeout: 30_000 });

  expect((await admin.auth.admin.getUserById(uid)).data.user).toBeNull();
  expect((await admin.from("accounts").select("id").eq("user_id", uid)).data).toEqual([]);
  expect((await admin.from("accounts").select("id").eq("user_id", uidOtro)).data?.length).toBe(1);
});

test("seguridad: sin sesión no se lee nada y una persona no ve los datos de otra", async ({ page, request }) => {
  const url = process.env.SUPABASE_URL_LOCAL!, anon = process.env.SUPABASE_ANON_LOCAL!;
  const correo = correoNuevo("seguridad");
  await registrar(page, correo);
  const uid = await confirmar(correo);
  await entrar(page, correo);
  await bienvenida(page);
  await expect.poll(async () => (await admin.from("accounts").select("id").eq("user_id", uid)).data?.length, { timeout: 30_000 }).toBe(1);

  // Sin sesión (solo la llave pública): ninguna fila.
  const sinSesion = await request.get(`${url}/rest/v1/accounts?select=id`, { headers: { apikey: anon, Authorization: `Bearer ${anon}` } });
  expect(sinSesion.ok() ? await sinSesion.json() : []).toEqual([]);

  // Otra persona con su propia sesión: no ve las cuentas ajenas.
  const otro = correoNuevo("intruso");
  await admin.auth.admin.createUser({ email: otro, password: "Fincal-Intruso-2026-x9", email_confirm: true });
  const login = await request.post(`${url}/auth/v1/token?grant_type=password`, { headers: { apikey: anon }, data: { email: otro, password: "Fincal-Intruso-2026-x9" } });
  const token = (await login.json()).access_token as string;
  const ajenas = await request.get(`${url}/rest/v1/accounts?select=id&user_id=eq.${uid}`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } });
  expect(await ajenas.json()).toEqual([]);
  const escribir = await request.patch(`${url}/rest/v1/accounts?user_id=eq.${uid}`, { headers: { apikey: anon, Authorization: `Bearer ${token}`, Prefer: "return=representation" }, data: { name: "hackeada" } });
  expect(escribir.ok() ? await escribir.json() : []).toEqual([]);
  expect((await admin.from("accounts").select("name").eq("user_id", uid)).data?.[0]?.name).toBe("Cuenta sueldo");

  // Funciones: sin sesión no hacen nada.
  for (const f of ["delete-account", "push-test"]) {
    const r = await request.post(`${url}/functions/v1/${f}`, { headers: { apikey: anon } });
    expect(r.status(), f).toBeGreaterThanOrEqual(400);
  }
  const canje = await request.post(`${url}/functions/v1/sesion-nativa`, { headers: { apikey: anon }, data: { accion: "canjear", codigo: "a".repeat(43), verificador: "b".repeat(43) } });
  expect(canje.status()).toBe(400);
  expect((await admin.auth.admin.getUserById(uid)).data.user).not.toBeNull();
});

test("reportar un problema: llega al servidor sin montos y solo lo lee el responsable", async ({ page }) => {
  const correo = correoNuevo("reporte");
  await registrar(page, correo);
  const userId = await confirmar(correo);
  await entrar(page, correo);
  await bienvenida(page);
  await gasto(page, "1234.56", "Compra secreta");
  await page.goto("/ajustes");
  await page.getByRole("region", { name: "Ayuda" }).getByRole("button", { name: "Reportar un problema" }).click();
  const hoja = page.getByRole("dialog", { name: "Reportar un problema" });
  await hoja.getByLabel("¿Qué pasó?").fill("Prueba integral del reporte");
  await hoja.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText(/Gracias\. Recibimos tu reporte n\.º \d+\./)).toBeVisible();

  const { data, error } = await admin.from("problem_reports").select("texto, tecnico").eq("user_id", userId);
  expect(error).toBeNull();
  expect(data).toHaveLength(1);
  expect(data![0]!.texto).toBe("Prueba integral del reporte");
  const tecnico = JSON.stringify(data![0]!.tecnico);
  expect(tecnico).not.toContain("1234");
  expect(tecnico).not.toContain("Compra secreta");
  expect(tecnico).not.toContain(correo);
});
