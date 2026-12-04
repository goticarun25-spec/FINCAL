import { useMemo } from "react";
import { canArchiveAccount, computeSnapshot, realBalance, type CivilDate, type CurrencyCode } from "@fincal/engine";
import { engineInput } from "@fincal/data";
import { hoyDe, useFuente } from "./calculo.ts";

export interface CuentaVista {
  readonly id: string;
  readonly fila: Record<string, unknown> & { id: string };
  readonly nombre: string;
  readonly tipo: string;
  readonly moneda: CurrencyCode;
  readonly saldo: bigint;
  readonly paraGastar: boolean;
  readonly archivada: boolean;
  readonly puedeArchivar: boolean;
  readonly conciliaciones: readonly { id: string; fecha: CivilDate; antes: bigint; despues: bigint; delta: bigint; motivo: string }[];
}

export const TIPOS: Record<string, string> = { banco: "Banco", efectivo: "Efectivo", billetera: "Billetera digital", ahorro: "Ahorro", otra: "Otra" };

export function useCuentas() {
  const { fuente, userId, version, demo } = useFuente();
  return useMemo(() => {
    if (!fuente || !userId) return null;
    const input = engineInput(fuente, userId);
    const hoy = hoyDe(input, demo);
    const ajustes = fuente.list("balance_adjustments");
    const cuentas: CuentaVista[] = input.data.accounts.map((a) => {
      const fila = fuente.get("accounts", a.id)!;
      return {
        id: a.id, fila: { ...fila, id: a.id }, nombre: String(fila.name ?? ""), tipo: String(fila.kind ?? "banco"), moneda: a.currency,
        saldo: realBalance(a, input.data, hoy) ?? 0n, paraGastar: a.includeInAvailable, archivada: a.status === "archived",
        puedeArchivar: canArchiveAccount(a, input.data, hoy),
        conciliaciones: ajustes.filter((x) => x.target_kind === "account" && x.account_id === a.id)
          .map((x) => ({ id: x.id, fecha: String(x.date), antes: BigInt(Number(x.previous_minor)), despues: BigInt(Number(x.new_minor)), delta: BigInt(Number(x.delta_minor)), motivo: String(x.reason ?? "") }))
          .sort((x, y) => y.fecha.localeCompare(x.fecha)),
      };
    });
    const base = input.options.baseCurrency;
    const activas = cuentas.filter((c) => !c.archivada);
    return {
      hoy, input, base: base as CurrencyCode,
      cuentas: activas, archivadas: cuentas.filter((c) => c.archivada),
      paraGastar: activas.filter((c) => c.paraGastar && c.moneda === base).reduce((t, c) => t + c.saldo, 0n),
      aparte: activas.filter((c) => !c.paraGastar && c.moneda === base).reduce((t, c) => t + c.saldo, 0n),
      disponible: computeSnapshot(input.data, hoy, input.options).byCurrency[base]?.available.available ?? null,
    };
  }, [fuente, userId, version, demo]);
}
