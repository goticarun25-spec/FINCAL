import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import { addDays, computeSnapshot } from "@fincal/engine";
import { avisosDelDia } from "@fincal/data";
import type { Calculo } from "./calculo.ts";
import { PREFERENCIAS_INICIALES, type PreferenciasAvisos } from "./avisos.ts";

/**
 * E32: en Android e iOS los avisos se programan en el propio teléfono (sin servidor ni Firebase):
 * se calculan con el mismo motor los avisos de los próximos 14 días, a la hora elegida, y se
 * vuelven a programar cada vez que cambian los datos. Mismos textos que los push: sin montos.
 */
const CLAVE = "fincal:avisos-locales";
const DIAS = 14;
const BASE_ID = 1000;

export interface ConfigLocal extends PreferenciasAvisos { activo: boolean }
export function leerConfig(): ConfigLocal {
  try { return { activo: false, ...PREFERENCIAS_INICIALES, ...(JSON.parse(localStorage.getItem(CLAVE) ?? "{}") as Partial<ConfigLocal>) }; }
  catch { return { activo: false, ...PREFERENCIAS_INICIALES }; }
}
export function guardarConfig(c: ConfigLocal): void { try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch { /* nada */ } }

export async function pedirPermiso(): Promise<boolean> {
  const p = await LocalNotifications.checkPermissions();
  if (p.display === "granted") return true;
  return (await LocalNotifications.requestPermissions()).display === "granted";
}

async function cancelarProgramados(): Promise<void> {
  const { notifications } = await LocalNotifications.getPending();
  const nuestros = notifications.filter((n) => n.id >= BASE_ID && n.id < BASE_ID + DIAS * 10);
  if (nuestros.length) await LocalNotifications.cancel({ notifications: nuestros.map((n) => ({ id: n.id })) });
}

/** Vuelve a programar los avisos de los próximos 14 días. Devuelve cuántos quedaron. */
export async function reprogramar(calculo: Calculo, c: ConfigLocal, ahora = new Date()): Promise<number> {
  await cancelarProgramados();
  if (!c.activo || (await LocalNotifications.checkPermissions()).display !== "granted") return 0;
  const tarjetas = new Map(calculo.input.data.cards.map((t) => [t.id, t.name]));
  const programar: LocalNotificationSchema[] = [];
  for (let k = 0; k < DIAS; k += 1) {
    const dia = addDays(calculo.hoy, k);
    const [y, m, d] = dia.split("-").map(Number) as [number, number, number];
    const cuando = new Date(y, m - 1, d, c.hora, 0, 0);
    if (cuando.getTime() <= ahora.getTime()) continue;
    const snapshot = computeSnapshot(calculo.input.data, dia, calculo.input.options);
    avisosDelDia(snapshot, c, (id) => tarjetas.get(id) ?? "").slice(0, 4).forEach((a, i) => {
      programar.push({ id: BASE_ID + k * 10 + i, title: a.titulo, body: a.cuerpo, schedule: { at: cuando, allowWhileIdle: true }, extra: { url: a.url }, group: a.etiqueta });
    });
  }
  if (programar.length) await LocalNotifications.schedule({ notifications: programar });
  return programar.length;
}

export async function avisoDePrueba(): Promise<void> {
  await LocalNotifications.schedule({ notifications: [{ id: BASE_ID - 1, title: "Aviso de prueba", body: "Así te avisará FINCAL. Puedes cambiar qué avisos recibes en Ajustes.", schedule: { at: new Date(Date.now() + 3000) }, extra: { url: "/ajustes" } }] });
}

export async function apagar(): Promise<void> { await cancelarProgramados(); }
