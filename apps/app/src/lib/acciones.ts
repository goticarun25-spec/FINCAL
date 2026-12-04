import { useCallback } from "react";
import type { CivilDate } from "@fincal/engine";
import { useDatos } from "./datos.tsx";
import { useFuente } from "./calculo.ts";
import { useAviso } from "./aviso.tsx";
import { useNuevoMovimiento } from "./formulario.tsx";
import { dinero, fecha as fechaCorta } from "./formato.ts";
import { asegurarGuardado, camposPrevios, type Item } from "./movimientos.ts";

/** Acciones sobre un movimiento, cada una con su «Deshacer». */
export function useAcciones() {
  const { fuente } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const abrir = useNuevoMovimiento();

  const aplicar = useCallback(async (item: Item, cambios: Record<string, string | number | boolean | null>, texto: string) => {
    if (!fuente) return;
    const id = await asegurarGuardado(fuente, item);
    const fila = fuente.get("movements", id) ?? item.fila;
    const previo = camposPrevios({ ...fila, id }, Object.keys(cambios));
    await fuente.upsert("movements", id, cambios);
    cambio();
    const monto = dinero(item.tipo === "expense" ? -item.monto : item.monto, item.moneda, { signo: item.tipo === "income" });
    avisar({ texto, detalle: `${item.nombre} ${monto}`, deshacer: async () => { await fuente.upsert("movements", id, previo); cambio(); } });
  }, [fuente, cambio, avisar]);

  return {
    pagar: (item: Item, el: CivilDate) => aplicar(item, { status: "done", done_date: el, done_at: new Date().toISOString() },
      `${item.tipo === "expense" ? "Pagado" : "Cobrado"} el ${fechaCorta(el)}`),
    desmarcar: (item: Item) => aplicar(item, { status: "pending", done_date: null, done_at: null },
      item.tipo === "expense" ? "Vuelve a «Por pagar»" : "Vuelve a «Por cobrar»"),
    cancelar: (item: Item) => aplicar(item, { status: "cancelled" }, "Movimiento cancelado"),
    reprogramar: (item: Item, a: CivilDate) => aplicar(item, { due_date: a, ...(item.reglaId ? { is_exception: true } : {}) }, `Movido al ${fechaCorta(a)}`),
    editar: async (item: Item) => {
      if (!fuente) return;
      const id = await asegurarGuardado(fuente, item);
      const fila = fuente.get("movements", id);
      if (fila) abrir({ modo: "editar", movimiento: { ...fila, id } });
    },
    duplicar: (item: Item) => abrir({ modo: "duplicar", movimiento: item.fila }),
  };
}
