import type { CurrencyCode, Minor } from "@fincal/engine";

const formatos = new Map<string, Intl.NumberFormat>();
function formato(moneda: CurrencyCode, centimos: boolean): Intl.NumberFormat {
  const clave = `${moneda}-${centimos}`;
  let f = formatos.get(clave);
  if (!f) {
    f = new Intl.NumberFormat("es-PE", { style: "currency", currency: moneda, minimumFractionDigits: centimos ? 2 : 0, maximumFractionDigits: 2 });
    formatos.set(clave, f);
  }
  return f;
}

/**
 * Importe con el formato de FINCAL (E10): «S/ 1,250.00» en la cifra principal y los formularios;
 * «S/ 1,250» en listas y resúmenes, salvo que tenga céntimos distintos de cero.
 */
export function dinero(monto: Minor, moneda: CurrencyCode = "PEN", opciones: { centimos?: boolean; signo?: boolean } = {}): string {
  const negativo = monto < 0n;
  const abs = negativo ? -monto : monto;
  const conCentimos = opciones.centimos ?? abs % 100n !== 0n;
  const texto = formato(moneda, conCentimos).format(Number(abs) / 100);
  if (negativo) return `−${texto}`;
  return opciones.signo ? `+${texto}` : texto;
}

const fechaCorta = new Intl.DateTimeFormat("es-PE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** «sáb 5 dic» a partir de una fecha civil AAAA-MM-DD. */
export function fecha(civil: string): string {
  return fechaCorta.format(new Date(`${civil}T12:00:00Z`)).replace(/\./g, "");
}
