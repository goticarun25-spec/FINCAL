/**
 * E31/E32: qué avisos recibe cada persona en el día, calculados con el mismo motor que la app.
 * Los usan el servidor (avisos push de la PWA) y la app nativa (avisos programados en el teléfono).
 * Los textos nunca llevan montos: el aviso se ve en la pantalla bloqueada.
 */
import { daysBetween, type CivilDate, type Snapshot } from "../../engine/src/index.ts";

export interface Preferencias {
  readonly saldo: boolean;
  readonly atrasos: boolean;
  readonly tarjetas: boolean;
  readonly hoy: boolean;
}

export interface Aviso {
  readonly tipo: keyof Preferencias;
  readonly titulo: string;
  readonly cuerpo: string;
  /** Pantalla que abre al tocarlo. */
  readonly url: string;
  /** Un aviso nuevo del mismo tipo reemplaza al anterior en vez de apilarse. */
  readonly etiqueta: string;
}

/** Días antes del vencimiento de una tarjeta en que se avisa. */
export const DIAS_ANTES_TARJETA = 3;

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function fechaCorta(d: CivilDate): string {
  const [y, m, dia] = d.split("-").map(Number) as [number, number, number];
  return `${DIAS[new Date(Date.UTC(y, m - 1, dia)).getUTCDay()]} ${dia} ${MESES[m - 1]}`;
}
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function avisosDelDia(snapshot: Snapshot, prefs: Preferencias, nombreTarjeta: (id: string) => string): Aviso[] {
  const hoy = snapshot.today;
  const avisos: Aviso[] = [];
  const monedas = Object.values(snapshot.byCurrency).filter((c) => c !== undefined);
  const alertas = monedas.flatMap((c) => c.alerts);
  const flujos = monedas.flatMap((c) => c.flows);

  if (prefs.saldo) {
    const faltaHoy = alertas.some((a) => a.kind === "shortfall");
    const critica = alertas.filter((a) => a.kind === "critical").sort((a, b) => a.date.localeCompare(b.date))[0];
    const enRiesgo = alertas.filter((a) => a.kind === "primary-income-at-risk").sort((a, b) => a.date.localeCompare(b.date))[0];
    if (faltaHoy) avisos.push({ tipo: "saldo", titulo: "Saldo insuficiente", cuerpo: "Hoy tu saldo no alcanza para los pagos que vencen. Revisa FINCAL.", url: "/?desglose=1", etiqueta: "saldo" });
    else if (critica) avisos.push({ tipo: "saldo", titulo: "Saldo insuficiente", cuerpo: `Un pago próximo no alcanzaría con tu saldo (${fechaCorta(critica.date)}). Revisa FINCAL.`, url: `/calendario?fecha=${critica.date}`, etiqueta: "saldo" });
    else if (enRiesgo) avisos.push({ tipo: "saldo", titulo: "Tu próximo ingreso es clave", cuerpo: `Si tu ingreso principal se retrasa, un pago del ${fechaCorta(enRiesgo.date)} no alcanzaría.`, url: `/calendario?fecha=${enRiesgo.date}`, etiqueta: "saldo" });
  }
  if (prefs.atrasos) {
    const atrasados = new Set(flujos.filter((f) => f.kind === "obligation" && f.overdue && f.source === "movement").map((f) => f.id)).size;
    if (atrasados > 0) avisos.push({ tipo: "atrasos", titulo: "Pagos atrasados", cuerpo: `Tienes ${plural(atrasados, "pago atrasado", "pagos atrasados")} sin marcar como hecho.`, url: "/movimientos", etiqueta: "atrasos" });
  }
  if (prefs.tarjetas) {
    for (const a of alertas) {
      if (a.kind !== "card-due" || daysBetween(hoy, a.date) !== DIAS_ANTES_TARJETA) continue;
      avisos.push({ tipo: "tarjetas", titulo: `Pago de tarjeta en ${DIAS_ANTES_TARJETA} días`, cuerpo: `${nombreTarjeta(a.targetId ?? "") || "Tu tarjeta"} vence el ${fechaCorta(a.date)}.`, url: "/tarjetas", etiqueta: `tarjeta-${a.targetId ?? ""}` });
    }
  }
  if (prefs.hoy) {
    const deHoy = new Set(flujos.filter((f) => f.kind === "obligation" && !f.overdue && f.dueDate === hoy).map((f) => f.id)).size;
    if (deHoy > 0) avisos.push({ tipo: "hoy", titulo: "Pagos de hoy", cuerpo: `Hoy ${deHoy === 1 ? "vence 1 pago" : `vencen ${deHoy} pagos`}.`, url: `/calendario?fecha=${hoy}&vista=dia`, etiqueta: "hoy" });
  }
  return avisos;
}
