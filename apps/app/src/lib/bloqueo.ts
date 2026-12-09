import { NativeBiometric } from "@capgo/capacitor-native-biometric";
import { esNativa } from "./nativo.ts";

/**
 * E34: pedir Face ID, huella o el código del teléfono al abrir FINCAL (solo Android e iOS).
 * Viene apagado. Si la biometría falla o no hay, el sistema ofrece el código del teléfono.
 */
const CLAVE = "fincal:bloqueo-biometrico";
/** Al volver a la app después de este tiempo en segundo plano, se vuelve a pedir. */
export const ESPERA_MS = 60_000;

export const bloqueoActivo = (): boolean => {
  try { return esNativa() && localStorage.getItem(CLAVE) === "1"; } catch { return false; }
};
export const guardarBloqueo = (activo: boolean) => { try { if (activo) localStorage.setItem(CLAVE, "1"); else localStorage.removeItem(CLAVE); } catch { /* nada */ } };

export async function biometriaDisponible(): Promise<{ ok: boolean; nombre: string }> {
  try {
    const r = await NativeBiometric.isAvailable({ useFallback: true } as unknown as Parameters<typeof NativeBiometric.isAvailable>[0]);
    // 1 huella (Touch ID), 2 Face ID, 3 huella, 4 rostro, 5 iris (según el complemento).
    const tipo = Number((r as unknown as { biometryType?: number }).biometryType ?? 0);
    return { ok: Boolean((r as unknown as { isAvailable?: boolean }).isAvailable), nombre: tipo === 2 ? "Face ID" : tipo === 1 ? "Touch ID" : tipo === 4 ? "tu rostro" : "tu huella" };
  } catch {
    return { ok: false, nombre: "tu huella" };
  }
}

export async function verificar(): Promise<boolean> {
  try {
    await NativeBiometric.verifyIdentity({
      reason: "Desbloquear FINCAL", title: "Desbloquear FINCAL", subtitle: "", description: "Tus datos están cifrados en este teléfono.",
      negativeButtonText: "Cancelar", useFallback: true, fallbackTitle: "Usar el código del teléfono", maxAttempts: 3,
    } as unknown as Parameters<typeof NativeBiometric.verifyIdentity>[0]);
    return true;
  } catch {
    return false;
  }
}
