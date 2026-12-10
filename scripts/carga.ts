/**
 * Pruebas de carga (paso 10.4, E41). SOLO contra el Supabase local de la máquina de GitHub: se
 * niega a correr contra cualquier otra dirección.
 *
 * Cada «persona» es un dispositivo real de FINCAL (Repository + Synchronizer de packages/data) que
 * inicia sesión, crea una cuenta, 3 fijos y 40 movimientos y los sincroniza; después un segundo
 * dispositivo de la misma persona descarga todo. Se mide con 10, 25 y 50 personas a la vez y al
 * final cuánto ocupa cada persona en la base, para estimar cuántas caben en el plan gratuito.
 *
 *   node --experimental-strip-types scripts/carga.ts   (con SUPABASE_URL_LOCAL, SUPABASE_ANON_LOCAL,
 *   SUPABASE_SERVICE_LOCAL y DB_URL_LOCAL)
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { MemoryStore, Repository, Synchronizer, supabaseTransport, uuidv7 } from "../packages/data/src/index.ts";

const URL_LOCAL = process.env.SUPABASE_URL_LOCAL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(URL_LOCAL)) throw new Error(`Solo contra Supabase local; recibí «${URL_LOCAL}».`);
const ANON = process.env.SUPABASE_ANON_LOCAL!;
const admin = createClient(URL_LOCAL, process.env.SUPABASE_SERVICE_LOCAL!, { auth: { persistSession: false } });
const CLAVE = "Fincal-Carga-2026-q8W";
const MOVIMIENTOS = 40;

interface Medida { fase: string; personas: number; ms: number; ok: boolean; error?: string }
const medidas: Medida[] = [];
const cronometrar = async <T>(fase: string, personas: number, fn: () => Promise<T>): Promise<T | null> => {
  const t0 = performance.now();
  try {
    const r = await fn();
    medidas.push({ fase, personas, ms: performance.now() - t0, ok: true });
    return r;
  } catch (e) {
    medidas.push({ fase, personas, ms: performance.now() - t0, ok: false, error: String(e).slice(0, 120) });
    return null;
  }
};

async function persona(n: number, ronda: number, total: number): Promise<void> {
  const correo = `carga-${ronda}-${n}-${Date.now()}@fincal.test`;
  const { data: creado, error } = await admin.auth.admin.createUser({ email: correo, password: CLAVE, email_confirm: true });
  if (error || !creado.user) throw new Error(`crear: ${error?.message}`);
  const uid = creado.user.id;
  const cliente = async () => {
    const c = createClient(URL_LOCAL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    const r = await cronometrar("iniciar sesión", total, () => c.auth.signInWithPassword({ email: correo, password: CLAVE }));
    if (!r || r.error) throw new Error("no inició sesión");
    return c;
  };
  // Dispositivo 1: crea datos y los sube.
  const repo = new Repository(new MemoryStore(uid, `carga-a-${n}`));
  const sync = new Synchronizer(repo, supabaseTransport(await cliente()));
  await cronometrar("primera sincronización", total, () => sync.sync());
  await repo.upsert("profiles", uid, { base_currency: "PEN", time_zone: "America/Lima", onboarding_done: true });
  const cuenta = uuidv7();
  await repo.upsert("accounts", cuenta, { name: "Cuenta sueldo", kind: "banco", currency: "PEN", opening_balance_minor: 500000, opening_date: "2026-12-01", include_in_available: true });
  for (const [i, [nombre, dir, monto, dia]] of ([["Sueldo", "income", 520000, 15], ["Alquiler", "expense", 150000, 5], ["Luz", "expense", 18000, 10]] as const).entries()) {
    await repo.upsert("recurring_rules", uuidv7(), {
      name: nombre, direction: dir, amount_minor: monto, currency: "PEN", source: "account", account_id: cuenta,
      frequency: "monthly", interval: 1, by_month_day: dia, weekend_policy: "keep", start_date: `2026-12-${String(dia).padStart(2, "0")}`,
      status: "active", initial_status: "pending", is_primary_income: i === 0, ...(dir === "income" ? { income_class: "ordinary" } : {}),
    });
  }
  for (let m = 0; m < MOVIMIENTOS; m += 1) {
    const dia = `2026-12-${String(1 + (m % 28)).padStart(2, "0")}`;
    await repo.upsert("movements", uuidv7(), {
      direction: "expense", status: "done", description: `Gasto ${m}`, amount_minor: 1000 + m * 37, currency: "PEN", source: "account",
      account_id: cuenta, due_date: dia, done_date: dia, affects_balance: true,
    });
  }
  const subida = await cronometrar("subir 45 cambios", total, () => sync.sync());
  if (!subida || subida.rejected > 0 || repo.pendingCount() > 0) throw new Error(`subida incompleta: ${JSON.stringify(subida)}`);
  // Dispositivo 2 de la misma persona: descarga todo.
  const repo2 = new Repository(new MemoryStore(uid, `carga-b-${n}`));
  const sync2 = new Synchronizer(repo2, supabaseTransport(await cliente()));
  await cronometrar("descargar todo en otro dispositivo", total, () => sync2.sync());
  const recibidos = repo2.list("movements").length;
  if (recibidos !== MOVIMIENTOS) throw new Error(`el segundo dispositivo recibió ${recibidos} de ${MOVIMIENTOS} movimientos`);
}

const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]! : 0; };
const fallos: string[] = [];
let ronda = 0;
for (const total of [10, 25, 50]) {
  ronda += 1;
  const t0 = performance.now();
  const r = await Promise.allSettled(Array.from({ length: total }, (_, i) => persona(i, ronda, total)));
  r.forEach((x) => { if (x.status === "rejected") fallos.push(`${total} a la vez: ${String(x.reason).slice(0, 160)}`); });
  console.log(`${total} personas a la vez: ${((performance.now() - t0) / 1000).toFixed(1)} s, ${r.filter((x) => x.status === "rejected").length} con error`);
}

// Espacio por persona en la base (tablas de datos de public).
const sql = "select sum(pg_total_relation_size(c.oid)) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'";
const bytes = Number(execFileSync("psql", [process.env.DB_URL_LOCAL!, "-X", "-A", "-t", "-c", sql]).toString().trim());
const personas = 85;
const porPersona = bytes / personas;

const filas = ["iniciar sesión", "primera sincronización", "subir 45 cambios", "descargar todo en otro dispositivo"].flatMap((fase) =>
  [10, 25, 50].map((n) => {
    const xs = medidas.filter((m) => m.fase === fase && m.personas === n);
    const ok = xs.filter((m) => m.ok).map((m) => m.ms);
    return `| ${fase} | ${n} | ${Math.round(pct(ok, 50))} ms | ${Math.round(pct(ok, 95))} ms | ${xs.length - ok.length} |`;
  }));
const informe = [
  "## Pruebas de carga (Supabase local, no la nube)", "",
  "| Operación | Personas a la vez | Mediana | 95 % | Errores |", "|---|---|---|---|---|", ...filas, "",
  `Espacio en la base: ${(bytes / 1048576).toFixed(1)} MB para ${personas} personas de prueba (con índices): unos **${(porPersona / 1024).toFixed(0)} KB por persona** con 45 registros.`,
  `Con 500 MB del plan gratuito caben del orden de **${Math.floor((500 * 1048576) / porPersona).toLocaleString("es-PE")} personas** con ese uso (más registros por persona, menos personas).`, "",
  fallos.length ? `**Errores:**\n${fallos.map((f) => `- ${f}`).join("\n")}` : "**Sin errores:** todas las personas subieron y descargaron sus datos completos.",
].join("\n");
console.log(informe);
writeFileSync("informe-carga.md", informe + "\n");
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, informe + "\n");
if (fallos.length) process.exit(1);
