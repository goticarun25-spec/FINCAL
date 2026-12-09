/**
 * E36: eliminar la cuenta exige haber confirmado la identidad hace poco (contraseña, Google o el
 * código del doble factor). Se mira el «amr» del token: guarda cuándo se usó cada método, y un
 * token renovado conserva esas horas, así que renovar la sesión no cuenta como confirmar.
 * Sin dependencias de Deno: se prueba con Node.
 */
export const VENTANA_SEGUNDOS = 10 * 60;

export interface CargaToken {
  readonly aal?: string;
  readonly amr?: readonly { readonly method: string; readonly timestamp: number }[];
}

export function leerCarga(token: string): CargaToken | null {
  const parte = token.split(".")[1];
  if (!parte) return null;
  try {
    const base64 = parte.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parte.length / 4) * 4, "=");
    return JSON.parse(atob(base64)) as CargaToken;
  } catch {
    return null;
  }
}

export type Veredicto = "ok" | "confirmar-identidad" | "falta-doble-factor";

/** tieneDobleFactor: la persona tiene un factor verificado, así que también debe haberlo usado. */
export function reautenticacionReciente(carga: CargaToken | null, ahoraSegundos: number, tieneDobleFactor: boolean): Veredicto {
  if (!carga?.amr?.length) return "confirmar-identidad";
  const reciente = (m: { timestamp: number }) => ahoraSegundos - m.timestamp <= VENTANA_SEGUNDOS && m.timestamp <= ahoraSegundos + 60;
  const primerFactor = carga.amr.some((m) => (m.method === "password" || m.method === "oauth") && reciente(m));
  if (!primerFactor) return "confirmar-identidad";
  if (tieneDobleFactor && !(carga.aal === "aal2" && carga.amr.some((m) => m.method === "totp" && reciente(m)))) return "falta-doble-factor";
  return "ok";
}
