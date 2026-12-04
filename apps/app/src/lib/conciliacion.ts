import { useCallback } from "react";
import { compensatingReconciliation, reverseReconciliation, type BalanceAdjustment } from "@fincal/engine";
import { engineInput, toMovement, uuidv7 } from "@fincal/data";
import { useFuente } from "./calculo.ts";
import { useElegir } from "./eleccion.tsx";
import { dinero, fecha as fechaCorta } from "./formato.ts";

type Valor = string | number | boolean | null;

/**
 * R17 · Antes de cambiar o cancelar un movimiento que afecta un saldo ya conciliado, pregunta:
 * mantener el saldo conciliado (se registra una conciliación compensatoria) o aceptar que
 * cambie. Devuelve null si la persona cancela; si no, una función que se llama después de
 * guardar el cambio y que devuelve cómo deshacer la compensación.
 */
export function useCompensacion() {
  const { fuente, userId } = useFuente();
  const elegir = useElegir();
  return useCallback(async (id: string, campos: Record<string, Valor>, nombre: string): Promise<null | (() => Promise<() => Promise<void>>)> => {
    const nada = async () => async () => {};
    if (!fuente || !userId) return nada;
    const fila = fuente.get("movements", id);
    if (!fila) return nada;
    const input = engineInput(fuente, userId);
    const despues = { ...input.data, movements: input.data.movements.map((m) => (m.id === id ? toMovement({ ...fila, ...campos, id }) : m)) };
    const cuentas = new Set([fila.account_id, campos.account_id].filter((x): x is string => typeof x === "string"));
    const ajustes: { ajuste: BalanceAdjustment; cuenta: string }[] = [];
    for (const c of cuentas) {
      const cuenta = input.data.accounts.find((a) => a.id === c);
      if (!cuenta) continue;
      const a = compensatingReconciliation({ id: uuidv7(Date.now()), account: cuenta, before: input.data, after: despues, movementName: nombre });
      if (a) ajustes.push({ ajuste: a, cuenta: String(fuente.get("accounts", c)?.name ?? "") });
    }
    if (ajustes.length === 0) return nada;
    const primero = ajustes[0]!;
    const moneda = String(fila.currency ?? "PEN") as "PEN";
    const decision = await elegir({
      titulo: "¿Mantener el saldo conciliado?",
      descripcion: `${nombre} es anterior a tu conciliación de ${primero.cuenta} del ${fechaCorta(primero.ajuste.date)}. Este cambio movería ese saldo.`,
      opciones: [
        { valor: "mantener", titulo: "Mantener el saldo conciliado", sub: `Se registra un ajuste de ${dinero(primero.ajuste.delta, moneda, { signo: primero.ajuste.delta > 0n, centimos: true })} para que el saldo de esa fecha siga igual al de tu banco.` },
        { valor: "cambiar", titulo: "Aceptar que el saldo cambie", sub: "Úsalo si el banco también lo cambió. Después conviene conciliar de nuevo." },
      ],
    });
    if (decision === null) return null;
    if (decision === "cambiar") return nada;
    return async () => {
      for (const { ajuste } of ajustes) {
        await fuente.upsert("balance_adjustments", ajuste.id, {
          target_kind: "account", account_id: ajuste.targetId, date: ajuste.date, previous_minor: Number(ajuste.previous), new_minor: Number(ajuste.next),
          delta_minor: Number(ajuste.delta), compensates_movement_id: id, ...(ajuste.reason ? { reason: ajuste.reason.slice(0, 200) } : {}),
        });
      }
      return async () => {
        for (const { ajuste } of ajustes) {
          const r = reverseReconciliation(ajuste, uuidv7(Date.now()), ajuste.date, ajuste.next);
          await fuente.upsert("balance_adjustments", r.id, { target_kind: "account", account_id: r.targetId, date: r.date, previous_minor: Number(r.previous), new_minor: Number(r.next), delta_minor: Number(r.delta), reason: "Deshecha" });
        }
      };
    };
  }, [fuente, userId, elegir]);
}
