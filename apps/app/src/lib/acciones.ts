import { useCallback } from "react";
import { dividirRegla, fotoRegla, generarOcurrencias, restaurarRegla } from "@fincal/data";
import { usePregunta } from "./pregunta.tsx";
import { useCompensacion } from "./conciliacion.ts";
import { useCalculo } from "./calculo.ts";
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
  const preguntar = usePregunta();
  const calculo = useCalculo();
  const compensar = useCompensacion();

  const aplicar = useCallback(async (item: Item, cambios: Record<string, string | number | boolean | null>, texto: string) => {
    if (!fuente) return;
    const tabla = item.tabla;
    const id = tabla === "movements" ? await asegurarGuardado(fuente, item) : item.id;
    const fila = fuente.get(tabla, id) ?? item.fila;
    const previo = camposPrevios({ ...fila, id }, Object.keys(cambios));
    const despues = tabla === "movements" ? await compensar(id, cambios, item.nombre) : async () => async () => {};
    if (despues === null) return;
    await fuente.upsert(tabla, id, cambios);
    // Cuota de préstamo (R16): capital, interés y comisión se pagan, desmarcan o cancelan juntos.
    const grupo = typeof fila.group_id === "string" ? fila.group_id : null;
    const otros: { tabla: "movements" | "transfers"; id: string; previo: Record<string, string | number | boolean | null> }[] = [];
    if (grupo) {
      for (const t of ["movements", "transfers"] as const) {
        for (const f of fuente.list(t)) {
          if (f.group_id !== grupo || f.id === id) continue;
          const c = Object.fromEntries(Object.entries(cambios).filter(([k]) => t === "movements" || (k !== "is_exception" && k !== "done_at")));
          otros.push({ tabla: t, id: f.id, previo: camposPrevios(f, Object.keys(c)) });
          await fuente.upsert(t, f.id, c);
        }
      }
    }
    const deshacerAjuste = await despues();
    cambio();
    const monto = dinero(item.tipo === "expense" ? -item.monto : item.monto, item.moneda, { signo: item.tipo === "income" });
    avisar({ texto, detalle: `${item.nombre} ${monto}`, deshacer: async () => { await fuente.upsert(tabla, id, previo); for (const o of otros) await fuente.upsert(o.tabla, o.id, o.previo); await deshacerAjuste(); cambio(); } });
  }, [fuente, cambio, avisar, compensar]);

  return {
    pagar: (item: Item, el: CivilDate) => aplicar(item, { status: "done", done_date: el, ...(item.tabla === "movements" ? { done_at: new Date().toISOString() } : {}) },
      `${item.tipo === "expense" ? "Pagado" : item.tipo === "income" ? "Cobrado" : "Hecha"} el ${fechaCorta(el)}`),
    desmarcar: (item: Item) => aplicar(item, { status: "pending", done_date: null, ...(item.tabla === "movements" ? { done_at: null } : {}) },
      item.tipo === "expense" ? "Vuelve a «Por pagar»" : "Vuelve a «Por cobrar»"),
    cancelar: (item: Item) => aplicar(item, { status: "cancelled", ...(item.reglaId ? { is_exception: true } : {}) }, item.tipo === "transfer" ? "Transferencia cancelada" : "Movimiento cancelado"),
    reprogramar: async (item: Item, a: CivilDate) => {
      // Una cuota de préstamo se mueve sola (con todo su grupo); su regla se cambia en Préstamos.
      if (item.reglaId && typeof item.fila.liability_id === "string") return aplicar(item, { due_date: a, is_exception: true }, `Movido al ${fechaCorta(a)}`);
      if (!item.reglaId || !fuente || !calculo) return aplicar(item, { due_date: a }, `Movido al ${fechaCorta(a)}`);
      const regla = fuente.get("recurring_rules", item.reglaId);
      const frecuencia = regla?.frequency;
      const puede = frecuencia === "monthly" || frecuencia === "weekly";
      const alcance = await preguntar({
        titulo: "¿Qué pagos se mueven?",
        descripcion: `${item.nombre} se repite. Lo mueves al ${fechaCorta(a)}.`,
        solo: `Solo el del ${fechaCorta(item.vence)}. Los demás siguen en su fecha.`,
        siguientes: frecuencia === "weekly" ? `Desde este pago, cada semana el mismo día que el ${fechaCorta(a)}.` : `Desde este pago, cada mes el día ${Number(a.slice(8, 10))}.`,
        ...(puede ? {} : { sinSiguientes: "Para esta frecuencia, cambia el día en Recurrentes." }),
      });
      if (alcance === null) return;
      if (alcance === "solo") return aplicar(item, { due_date: a, is_exception: true }, `Movido al ${fechaCorta(a)}`);
      const hoy = calculo.hoy;
      await generarOcurrencias(fuente, hoy);
      const foto = fotoRegla(fuente, item.reglaId);
      const desde = String(item.fila.occurrence_date);
      const nueva = await dividirRegla(fuente, item.reglaId, desde,
        frecuencia === "weekly" ? { start_date: a } : { by_month_day: Number(a.slice(8, 10)), start_date: `${desde.slice(0, 8)}01` }, hoy);
      cambio();
      avisar({ texto: "Movido desde este pago", detalle: item.nombre, deshacer: async () => { await restaurarRegla(fuente, foto, [nueva]); cambio(); } });
    },
    editar: async (item: Item) => {
      if (!fuente) return;
      const id = await asegurarGuardado(fuente, item);
      const fila = fuente.get("movements", id);
      if (fila) abrir({ modo: "editar", movimiento: { ...fila, id } });
    },
    duplicar: (item: Item) => abrir({ modo: "duplicar", movimiento: item.fila }),
  };
}
