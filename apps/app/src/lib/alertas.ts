import { addDays, type Alert, type CivilDate, type CurrencyCode } from "@fincal/engine";
import type { Calculo } from "./calculo.ts";
import { dinero, fecha } from "./formato.ts";

/** Una alerta de R11 lista para mostrar: qué pasa, por qué y qué hacer. */
export interface AlertaVista {
  /** Clave estable: cambia si cambian el importe o la fecha (E19). */
  readonly clave: string;
  readonly gravedad: "critical" | "warning" | "info";
  readonly titulo: string;
  readonly detalle: string;
  readonly accion: { readonly texto: string; readonly ruta: string };
  readonly fecha: CivilDate;
  /** Las urgentes no se pueden ocultar (E19). */
  readonly ocultable: boolean;
}

const ORDEN = { critical: 0, warning: 1, info: 2 } as const;
const VENTANA = 92;

/** Nombre visible de lo que causa una alerta (regla, movimiento, pago de tarjeta o cuota). */
function nombreDe(calculo: Calculo, id: string): string {
  const partes = id.split(":");
  const regla = id.startsWith("virtual:") ? partes[1] : undefined;
  return calculo.nombres.get(regla ?? id) || calculo.nombres.get(partes[0] ?? "") || "Un pago";
}

function lista(nombres: string[]): string {
  const unicos = [...new Set(nombres)];
  if (unicos.length <= 1) return unicos[0] ?? "";
  return `${unicos.slice(0, -1).join(", ")} y ${unicos.at(-1)}`;
}

const dia = (d: CivilDate) => `/calendario?fecha=${d}`;

/** Convierte las alertas del motor en texto (R11), sin repetir los pagos grandes de cada mes. */
export function alertasDe(calculo: Calculo, moneda?: CurrencyCode): AlertaVista[] {
  const m = moneda ?? calculo.input.options.baseCurrency;
  const base = calculo.snapshot.byCurrency[m];
  if (!base) return [];
  const hoy = calculo.hoy;
  const hasta = addDays(hoy, VENTANA);
  const $ = (v: bigint | undefined) => dinero(v ?? 0n, m);
  const cuentas = new Map(calculo.input.data.accounts.map((a) => [a.id, calculo.nombres.get(a.id) ?? ""]));
  const tarjetas = new Map(calculo.input.data.cards.map((c) => [c.id, c.name]));
  const prestamos = new Map(calculo.input.data.liabilities.map((l) => [l.id, l.name]));
  const principal = calculo.input.options.primaryIncomeRuleIds[0];
  const sueldo = (principal && calculo.nombres.get(principal)?.toLowerCase()) || "ingreso principal";
  const vistos = new Set<string>();
  const salida: AlertaVista[] = [];

  for (const a of base.alerts) {
    if (a.date > hasta) continue;
    const rango = a.until && a.until !== a.date ? `del ${fecha(a.date)} al ${fecha(a.until)}` : `el ${fecha(a.date)}`;
    const causa = a.causes[0] ? nombreDe(calculo, a.causes[0]) : "";
    let v: Omit<AlertaVista, "clave" | "gravedad" | "fecha" | "ocultable"> | null = null;
    switch (a.kind) {
      case "critical":
        v = { titulo: `${rango.charAt(0).toUpperCase()}${rango.slice(1)} tu saldo queda en negativo: ${$(a.projected)}`, detalle: causa ? `Lo causa ${causa}.` : "Revisa los pagos de esos días.", accion: { texto: "Ver el día", ruta: dia(a.date) } };
        break;
      case "warning":
        v = { titulo: `${rango.charAt(0).toUpperCase()}${rango.slice(1)} tu saldo queda en ${$(a.projected)}, ${$(a.amount)} bajo la reserva`, detalle: causa ? `Lo causa ${causa}.` : "Revisa los pagos de esos días.", accion: { texto: "Ver el día", ruta: dia(a.date) } };
        break;
      case "shortfall": {
        const fin = base.available.horizon.reason === "next-primary-income" ? ` antes de tu ${sueldo} del ${fecha(addDays(base.available.horizon.end, 1))}` : "";
        v = { titulo: `Te faltan ${$(a.amount)} para lo que vence${fin}`, detalle: `Puedes gastar hoy: ${$(base.available.available)}.`, accion: { texto: "¿De dónde sale?", ruta: "/?desglose=1" } };
        break;
      }
      case "primary-income-missing":
        v = { titulo: `Tu ${sueldo} no llegó`, detalle: `Sin él faltan ${$(a.amount)}. Si ya lo cobraste, márcalo como cobrado.`, accion: { texto: "Ver movimientos", ruta: "/movimientos" } };
        break;
      case "primary-income-expected-today":
        v = { titulo: `Hoy esperas tu ${sueldo}`, detalle: "Cuando llegue, márcalo como cobrado.", accion: { texto: "Ver movimientos", ruta: "/movimientos" } };
        break;
      case "primary-income-at-risk": {
        const cuando = a.causes[0]?.split(":").at(-1);
        v = { titulo: `Si tu ${sueldo}${cuando && /^\d{4}-/.test(cuando) ? ` del ${fecha(cuando)}` : ""} no llega, ${rango} te faltarían ${$(a.amount)}`, detalle: "Es solo un aviso: hoy todo está cubierto.", accion: { texto: `Ver el ${fecha(a.date)}`, ruta: dia(a.date) } };
        break;
      }
      case "overdue-expense":
        v = { titulo: `Pago atrasado: ${causa} ${$(a.amount)}`, detalle: `Vencía el ${fecha(a.date)}. Si ya lo pagaste, márcalo como pagado.`, accion: { texto: "Ver movimientos", ruta: "/movimientos" } };
        break;
      case "overdue-income":
        v = { titulo: `Cobro atrasado: ${causa} ${$(a.amount)}`, detalle: `Era para el ${fecha(a.date)}. Si ya lo cobraste, márcalo como cobrado.`, accion: { texto: "Ver movimientos", ruta: "/movimientos" } };
        break;
      case "accumulation":
        v = { titulo: `${a.causes.length} pagos ${rango} · ${$(a.amount)}`, detalle: `${lista(a.causes.map((c) => nombreDe(calculo, c)))}.`, accion: { texto: "Ver en el calendario", ruta: dia(a.date) } };
        break;
      case "large-payment": {
        // El mismo pago grande se repite cada mes: se avisa solo del próximo.
        const id = a.causes[0] ?? "";
        const llave = id.startsWith("virtual:") ? `grande:${id.split(":")[1]}` : `grande:${id}`;
        if (vistos.has(llave)) continue;
        vistos.add(llave);
        v = { titulo: `Pago grande: ${causa} ${$(a.amount)} el ${fecha(a.date)}`, detalle: "Es más del 30 % de tu saldo real.", accion: { texto: "Ver el día", ruta: dia(a.date) } };
        break;
      }
      case "card-due":
        v = { titulo: `${tarjetas.get(a.targetId ?? "") ?? "Tu tarjeta"} vence el ${fecha(a.date)} · ${$(a.amount)}`, detalle: "Pago en 3 días o menos con saldo pendiente.", accion: { texto: "Pagar", ruta: `/tarjetas?pagar=${a.targetId ?? ""}` } };
        break;
      case "card-utilization":
        v = { titulo: `${tarjetas.get(a.targetId ?? "") ?? "Tu tarjeta"} usa el 80 % o más de su límite`, detalle: `Debes ${$(a.amount)}.`, accion: { texto: "Ver la tarjeta", ruta: "/tarjetas" } };
        break;
      case "loan-installment":
        v = { titulo: `Cuota de ${prestamos.get(a.targetId ?? "") ?? "tu préstamo"} el ${fecha(a.date)} · ${$(a.amount)}`, detalle: "Vence en 3 días o menos.", accion: { texto: "Ver el préstamo", ruta: "/prestamos" } };
        break;
      case "loan-reconciliation":
        v = { titulo: `${prestamos.get(a.targetId ?? "") ?? "Tu préstamo"}: concilia con tu banco`, detalle: "Tiene cuotas pagadas sin desglose y su capital es estimado.", accion: { texto: "Conciliar", ruta: "/prestamos" } };
        break;
      case "account-reconciliation":
        v = { titulo: `${cuentas.get(a.targetId ?? "") ?? "Una cuenta"}: más de 30 días sin conciliar`, detalle: "Compara su saldo con tu banco o el efectivo que tienes.", accion: { texto: "Conciliar", ruta: "/cuentas" } };
        break;
    }
    if (!v) continue;
    salida.push({ ...v, clave: `${a.kind}:${a.targetId ?? a.causes[0] ?? ""}:${a.date}:${a.amount ?? ""}`, gravedad: a.severity, fecha: a.date, ocultable: a.severity !== "critical" });
  }
  return salida.sort((x, y) => ORDEN[x.gravedad] - ORDEN[y.gravedad] || x.fecha.localeCompare(y.fecha));
}

export type { Alert };
