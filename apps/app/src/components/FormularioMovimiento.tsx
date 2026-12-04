import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { addDays, computeSnapshot, dueForCharge, dueForInstallment, splitInstallments, type CivilDate, type CurrencyCode, type InstallmentPlan } from "@fincal/engine";
import { dividirRegla, fotoRegla, generarOcurrencias, leerImporte, occurrenceId, restaurarRegla, toCard, toMovement, uuidv7, type Fields } from "@fincal/data";
import { usePregunta } from "../lib/pregunta.tsx";
import { useCompensacion } from "../lib/conciliacion.ts";
import { useDatos } from "../lib/datos.tsx";
import { useCalculo, useFuente } from "../lib/calculo.ts";
import { masUsadas, type Categoria } from "../lib/categorias.ts";
import { dinero, fecha as fechaCorta } from "../lib/formato.ts";
import { useAviso } from "../lib/aviso.tsx";
import { Aviso, Segmentado } from "./Formulario.tsx";
import { Icon } from "./Icon.tsx";

export interface Inicial {
  fecha?: CivilDate;
  tipo?: "expense" | "income";
  /** Editar un movimiento guardado o usarlo como base de uno nuevo. */
  movimiento?: Record<string, unknown> & { id: string };
  modo?: "editar" | "duplicar";
  /** Abrir ya como gasto o ingreso fijo (Recurrentes → «+ Nueva»). */
  repetir?: "mensual" | "semanal";
  /** Abrir con una tarjeta ya elegida (Tarjetas → «Registrar compra»). */
  tarjeta?: string;
}

type Tipo = "expense" | "income";
type Repetir = "no" | "mensual" | "semanal";
const CLAVE_CUENTA = "fincal.ultimaCuenta";
const MAX_CHIPS = 5;

const leerCuenta = () => { try { return localStorage.getItem(CLAVE_CUENTA); } catch { return null; } };
const guardarCuenta = (id: string) => { try { localStorage.setItem(CLAVE_CUENTA, id); } catch { /* sin almacenamiento */ } };

function Pildora({ activo, children, onClick, etiqueta }: { activo: boolean; children: React.ReactNode; onClick: () => void; etiqueta?: string }) {
  return (
    <button type="button" aria-pressed={activo} aria-label={etiqueta} onClick={onClick}
      className={`press min-h-11 shrink-0 cursor-pointer rounded-full border px-3.5 text-sm whitespace-nowrap ${activo ? "border-income bg-income/10 font-medium text-text" : "border-border bg-transparent text-soft"}`}>
      {children}
    </button>
  );
}

/**
 * Formulario de movimiento (sección 4): importe primero, tipo, descripción con autocompletado,
 * categorías más usadas, fecha (hoy), última cuenta. El estado se deduce de la fecha y
 * «Estimación» lo vuelve previsto. Un gasto típico: importe → categoría → Guardar.
 */
export function FormularioMovimiento({ inicial, onCerrar }: { inicial: Inicial; onCerrar: () => void }) {
  const { fuente, userId, demo } = useFuente();
  const { cambio } = useDatos();
  const calculo = useCalculo();
  const avisar = useAviso();
  const preguntar = usePregunta();
  const compensar = useCompensacion();
  const hoy = calculo?.hoy ?? new Date().toISOString().slice(0, 10);

  const cuentas = useMemo(() => (fuente?.list("accounts") ?? []).filter((c) => c.status !== "archived"), [fuente]);
  const base = inicial.movimiento;
  const editando = inicial.modo === "editar" && base !== undefined;
  const textoBase = typeof base?.amount_minor === "number" ? (base.amount_minor / 100).toFixed(2) : "";
  const [tipo, setTipo] = useState<Tipo>(inicial.tipo ?? (base?.direction === "income" ? "income" : "expense"));
  const [texto, setTexto] = useState(textoBase);
  const [descripcion, setDescripcion] = useState(typeof base?.description === "string" ? base.description : "");
  const [categoria, setCategoria] = useState<string | null>(typeof base?.category_id === "string" ? base.category_id : null);
  const [todas, setTodas] = useState(false);
  const fechaBase = editando ? String(base.status === "done" && typeof base.done_date === "string" ? base.done_date : base.due_date) : undefined;
  const [fechaSel, setFecha] = useState<CivilDate>(inicial.fecha ?? fechaBase ?? hoy);
  const [otraFecha, setOtraFecha] = useState(false);
  const [cuenta, setCuenta] = useState<string | null>(() => {
    if (typeof base?.account_id === "string") return base.account_id;
    const ultima = leerCuenta();
    return cuentas.find((c) => c.id === ultima)?.id ?? cuentas[0]?.id ?? null;
  });
  const [estimacion, setEstimacion] = useState(base?.status === "planned");
  const [mas, setMas] = useState((typeof base?.notes === "string" && base.notes !== "") || inicial.repetir !== undefined);
  const [notas, setNotas] = useState(typeof base?.notes === "string" ? base.notes : "");
  const [repetir, setRepetir] = useState<Repetir>(inicial.repetir ?? "no");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [incluido, setIncluido] = useState(false);
  // Tarjetas (fase 6): pagar con tarjeta, cuotas y la pregunta H3.
  const tarjetas = useMemo(() => (calculo?.input.cardsEnabled || typeof base?.card_id === "string" || inicial.tarjeta
    ? (fuente?.list("credit_cards") ?? []).filter((c) => c.status !== "archived" || c.id === base?.card_id) : []), [fuente, calculo, base, inicial.tarjeta]);
  const [tarjeta, setTarjeta] = useState<string | null>(typeof base?.card_id === "string" ? base.card_id : inicial.tarjeta ?? null);
  const planBase = useMemo(() => (base ? (fuente?.list("card_installment_plans") ?? []).find((pl) => pl.purchase_movement_id === base.id) : undefined), [fuente, base]);
  const [enCuotas, setEnCuotas] = useState(planBase !== undefined);
  const [nCuotas, setNCuotas] = useState(planBase ? String(planBase.n_installments) : "3");
  const [totalCuotas, setTotalCuotas] = useState(planBase && planBase.total_minor !== planBase.principal_minor ? (Number(planBase.total_minor) / 100).toFixed(2) : "");
  const [yaIncluida, setYaIncluida] = useState<boolean | null>(base?.affects_balance === false && typeof base?.card_id === "string" ? true : null);
  const importeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    importeRef.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCerrar]);

  const importe = leerImporte(texto);
  const cuentaFila = cuentas.find((c) => c.id === cuenta);
  const tarjetaFila = tarjeta ? tarjetas.find((c) => c.id === tarjeta) : undefined;
  const conTarjeta = tarjetaFila !== undefined;
  const moneda = (String(tarjetaFila?.currency ?? cuentaFila?.currency ?? calculo?.input.options.baseCurrency ?? "PEN")) as CurrencyCode;
  const tarjetaMotor = tarjetaFila ? toCard(tarjetaFila) : undefined;
  // Cuotas: solo compras con una tarjeta que tiene día de pago (R8, P3).
  const ofreceCuotas = conTarjeta && tipo === "expense" && tarjetaMotor?.dueDay !== undefined;
  const n = Number(nCuotas);
  const cuotasValidas = Number.isInteger(n) && n >= 2 && n <= 60;
  const totalT = totalCuotas.trim() === "" ? importe : leerImporte(totalCuotas);
  const plan: InstallmentPlan | null = ofreceCuotas && enCuotas && cuotasValidas && importe !== null && totalT !== null && totalT >= importe
    ? { id: String(planBase?.id ?? "plan-nuevo"), cardId: tarjeta!, purchaseMovementId: base && editando ? base.id : "nuevo", count: n, principal: importe, total: totalT } : null;
  // H3: compra con fecha igual o anterior a la deuda inicial o al último ajuste de la tarjeta.
  const corteTarjeta = useMemo(() => {
    if (!tarjetaFila) return null;
    const ajustes = (fuente?.list("balance_adjustments") ?? []).filter((a) => a.target_kind === "card" && a.card_id === tarjetaFila.id).map((a) => String(a.date));
    return [String(tarjetaFila.opening_debt_date ?? ""), ...ajustes].filter(Boolean).sort().at(-1) ?? null;
  }, [fuente, tarjetaFila]);
  // Una devolución a la tarjeta resta del gasto de su categoría: se elige entre categorías de gasto.
  const tipoCategoria = conTarjeta && tipo === "income" ? "expense" : tipo;
  const listaCategorias = useMemo(() => masUsadas(fuente, tipoCategoria), [fuente, tipoCategoria]);
  const visibles = todas ? listaCategorias : listaCategorias.slice(0, MAX_CHIPS);
  const catElegida: Categoria | undefined = listaCategorias.find((c) => c.id === categoria);
  // Al crear, la fecha decide el estado. Al editar, lo ya pagado sigue pagado y lo pendiente
  // sigue pendiente (aunque esté atrasado): marcarlo como pagado es otra acción.
  const estado = estimacion ? "planned"
    : editando ? (base.status === "done" ? "done" : "pending")
    : fechaSel <= hoy ? "done" : "pending";
  const porque = estimacion ? "no cambia tu saldo hasta confirmarlo"
    : editando ? (estado === "done" ? "ya estaba registrado como hecho" : "márcalo como pagado desde la lista")
    : fechaSel <= hoy ? "la fecha es hoy o ya pasó" : "la fecha es futura";
  const nombreEstado = { done: tipo === "expense" ? "Pagado" : "Cobrado", pending: tipo === "expense" ? "Por pagar" : "Por cobrar", planned: "Estimación" }[estado];
  const nombreEstadoTarjeta = { done: "Registrada", pending: "Programada", planned: "Estimación" }[estado];

  // Autocompletado: descripciones usadas antes que empiezan como lo escrito.
  const sugerencias = useMemo(() => {
    const q = descripcion.trim().toLowerCase();
    if (q.length < 2) return [];
    const vistas = new Set<string>();
    return (fuente?.list("movements") ?? [])
      .filter((m) => typeof m.description === "string" && m.direction === tipo)
      .sort((a, b) => String(b.due_date).localeCompare(String(a.due_date)))
      .filter((m) => {
        const d = String(m.description);
        const k = d.toLowerCase();
        if (!k.startsWith(q) || k === q || vistas.has(k)) return false;
        vistas.add(k);
        return true;
      })
      .slice(0, 3);
  }, [descripcion, fuente, tipo]);

  // R17: un movimiento realizado con fecha igual o anterior a la última conciliación de su cuenta.
  const conciliada = useMemo(() => (fuente?.list("balance_adjustments") ?? [])
    .filter((a) => a.target_kind === "account" && a.account_id === cuenta).map((a) => String(a.date)).sort().at(-1) ?? null, [fuente, cuenta]);
  const preguntaH3 = conTarjeta && tipo === "expense" && corteTarjeta !== null && fechaSel <= corteTarjeta && (!editando || base.affects_balance === false || String(base.card_id ?? "") !== tarjeta);
  const preguntaConciliacion = !conTarjeta && !editando && conciliada !== null && estado === "done" && fechaSel <= conciliada;
  const fila = (): Record<string, string | number | boolean> => ({
    ...(preguntaConciliacion && incluido ? { affects_balance: false, included_in: "reconciliation" } : {}),
    ...(preguntaH3 && yaIncluida ? { affects_balance: false, included_in: corteTarjeta === String(tarjetaFila?.opening_debt_date ?? "") ? "opening" : "adjustment" } : {}),
    direction: tipo,
    status: estado,
    ...(descripcion.trim() ? { description: descripcion.trim() } : {}),
    amount_minor: Number(importe ?? 0n),
    currency: moneda,
    ...(conTarjeta ? { source: "card", card_id: tarjeta!, charge_kind: tipo === "expense" ? "purchase" : "refund" } : { source: "account", account_id: cuenta ?? "" }),
    ...(categoria ? { category_id: categoria } : {}),
    due_date: fechaSel,
    ...(estado === "done" ? { done_date: fechaSel, done_at: new Date().toISOString() } : {}),
    ...(notas.trim() ? { notes: notas.trim() } : {}),
    ...(tipo === "income" && !conTarjeta ? { income_class: catElegida?.clase ?? "ordinary" } : {}),
  });

  // «Podrás gastar hoy» con este movimiento, calculado por el motor.
  const despues = useMemo(() => {
    if (!calculo || importe === null || (!cuenta && !conTarjeta)) return null;
    const id = editando ? base.id : "nuevo";
    const m = toMovement({ ...fila(), id });
    const planes = calculo.input.data.plans.filter((pl) => pl.purchaseMovementId !== id);
    const data = { ...calculo.input.data, movements: [...calculo.input.data.movements.filter((x) => x.id !== id), m], plans: plan ? [...planes, plan] : planes };
    return computeSnapshot(data, hoy, calculo.input.options).byCurrency[calculo.input.options.baseCurrency]?.available.available ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calculo, importe, cuenta, tipo, estado, fechaSel, moneda, tarjeta, plan?.count, plan?.total, yaIncluida, preguntaH3]);
  // Cuándo se paga: primera cuota o el vencimiento de la compra (con día de pago).
  const vencimientoTarjeta = tarjetaMotor?.dueDay !== undefined && tipo === "expense"
    ? (plan ? dueForInstallment(tarjetaMotor, fechaSel, 1) : dueForCharge(tarjetaMotor, fechaSel)) : null;
  const partes = plan ? splitInstallments(plan.total, plan.count) : null;

  const copiaPlan = (pl: Record<string, unknown>, movimientoId: string) => ({
    card_id: String(pl.card_id), purchase_movement_id: movimientoId, n_installments: Number(pl.n_installments),
    principal_minor: Number(pl.principal_minor), total_minor: Number(pl.total_minor),
  });
  /** Guarda, cambia o quita el plan de cuotas de una compra. Devuelve cómo deshacerlo. */
  const guardarPlan = async (movimientoId: string): Promise<() => Promise<void>> => {
    if (!fuente) return async () => {};
    const previo = (fuente.list("card_installment_plans") ?? []).find((pl) => pl.purchase_movement_id === movimientoId);
    if (plan) {
      const id = previo?.id ?? uuidv7(Date.now());
      const campos = { card_id: plan.cardId, purchase_movement_id: movimientoId, n_installments: plan.count, principal_minor: Number(plan.principal), total_minor: Number(plan.total) };
      await fuente.upsert("card_installment_plans", id, campos);
      return async () => {
        if (previo) await fuente.upsert("card_installment_plans", id, copiaPlan(previo, movimientoId));
        else await fuente.remove("card_installment_plans", id);
      };
    }
    if (previo) {
      await fuente.remove("card_installment_plans", previo.id);
      return async () => { await fuente.upsert("card_installment_plans", previo.id, copiaPlan(previo, movimientoId)); };
    }
    return async () => {};
  };
  const antes = calculo?.base?.available.available ?? null;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!fuente || !userId) return;
    if (importe === null) { setError("Escribe un importe mayor que cero, por ejemplo 35 o 35.50."); importeRef.current?.focus(); return; }
    if (!cuenta && !conTarjeta) { setError("Primero necesitas una cuenta. Créala en Cuentas."); return; }
    if (preguntaH3 && yaIncluida === null) { setError("Responde si esta compra ya estaba incluida en la deuda de la tarjeta."); return; }
    if (ofreceCuotas && enCuotas) {
      if (!cuotasValidas) { setError("Las cuotas van de 2 a 60."); return; }
      if (totalT === null || (importe !== null && totalT < importe)) { setError("El total con intereses no puede ser menor que el precio."); return; }
    }
    setGuardando(true);
    setError(null);
    if (editando) {
      try {
        const datos: Record<string, string | number | boolean | null> = { ...fila() };
        if (estado !== "done") { datos.done_date = null; datos.done_at = null; }
        if (!descripcion.trim()) datos.description = null;
        if (!categoria) datos.category_id = null;
        if (!notas.trim()) datos.notes = null;
        if (conTarjeta) { datos.account_id = null; } else { datos.card_id = null; datos.charge_kind = null; }
        if (!(preguntaH3 && yaIncluida) && !(preguntaConciliacion && incluido) && base.affects_balance === false && base.included_in !== "reconciliation") { datos.affects_balance = true; datos.included_in = null; }
        // La parte de una cuota de préstamo se edita sola: su regla se cambia en Préstamos (R16).
        const regla = typeof base.recurring_rule_id === "string" && typeof base.liability_id !== "string" ? base.recurring_rule_id : null;
        // ¿Solo este pago o también los siguientes? (solo si cambia algo que la regla tiene)
        const deRegla: Fields = {};
        if (regla) {
          if (Number(importe) !== Number(base.amount_minor)) deRegla.amount_minor = Number(importe);
          if ((descripcion.trim() || null) !== ((base.description as string | undefined) ?? null) && descripcion.trim()) deRegla.name = descripcion.trim();
          if ((categoria ?? null) !== ((base.category_id as string | undefined) ?? null)) deRegla.category_id = categoria;
          if (!conTarjeta && cuenta !== base.account_id) deRegla.account_id = cuenta;
          if (conTarjeta && tarjeta !== base.card_id) deRegla.card_id = tarjeta;
        }
        if (regla && Object.keys(deRegla).length > 0) {
          const alcance = await preguntar({
            titulo: "¿Qué pagos cambian?",
            descripcion: "Este movimiento se repite.",
            solo: `Solo el del ${fechaCorta(String(base.due_date))}. Los demás siguen igual.`,
            siguientes: `Desde el ${fechaCorta(String(base.occurrence_date))}. Los pagos ya hechos no cambian.`,
          });
          if (alcance === null) { setGuardando(false); return; }
          if (alcance === "siguientes") {
            await generarOcurrencias(fuente, hoy);
            const foto = fotoRegla(fuente, regla);
            if (base.status === "done") await fuente.upsert("movements", base.id, { ...datos, is_exception: true });
            const nueva = await dividirRegla(fuente, regla, String(base.occurrence_date), deRegla, hoy);
            cambio();
            onCerrar();
            avisar({ texto: "Cambiado desde este pago", detalle: descripcion.trim() || catElegida?.nombre || "", deshacer: async () => { await restaurarRegla(fuente, foto, [nueva]); cambio(); } });
            return;
          }
        }
        if (regla) datos.is_exception = true;
        const previo = Object.fromEntries(Object.keys(datos).map((k) => [k, (base[k] as string | number | boolean | undefined) ?? null]));
        const despues = await compensar(base.id, datos, descripcion.trim() || catElegida?.nombre || "Este movimiento");
        if (despues === null) { setGuardando(false); return; }
        await fuente.upsert("movements", base.id, datos);
        const deshacerPlan = await guardarPlan(base.id);
        const deshacerAjuste = await despues();
        cambio();
        onCerrar();
        avisar({ texto: "Cambios guardados", detalle: descripcion.trim() || catElegida?.nombre || "", deshacer: async () => { await deshacerPlan(); await fuente.upsert("movements", base.id, previo); await deshacerAjuste(); cambio(); } });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setGuardando(false);
      }
      return;
    }
    try {
      let regla: string | null = null;
      let id = uuidv7(Date.now());
      const datos = fila();
      if (repetir !== "no") {
        regla = uuidv7(Date.now());
        await fuente.upsert("recurring_rules", regla, {
          name: descripcion.trim() || catElegida?.nombre || (tipo === "expense" ? "Gasto fijo" : "Ingreso fijo"),
          direction: tipo, amount_minor: Number(importe), currency: moneda,
          ...(conTarjeta ? { source: "card", card_id: tarjeta } : { source: "account", account_id: cuenta }),
          ...(categoria ? { category_id: categoria } : {}),
          frequency: repetir === "mensual" ? "monthly" : "weekly", interval: 1,
          ...(repetir === "mensual" ? { by_month_day: Number(fechaSel.slice(8, 10)) } : {}),
          weekend_policy: "keep", start_date: fechaSel, status: "active",
          initial_status: estimacion ? "planned" : "pending",
          ...(tipo === "income" ? { income_class: catElegida?.clase ?? "ordinary" } : {}),
        });
        id = await occurrenceId(regla, fechaSel);
        Object.assign(datos, { recurring_rule_id: regla, occurrence_date: fechaSel });
      }
      await fuente.upsert("movements", id, datos);
      await guardarPlan(id);
      if (regla && !demo) await generarOcurrencias(fuente, hoy);
      if (cuenta && !conTarjeta) guardarCuenta(cuenta);
      cambio();
      onCerrar();
      const monto = dinero(tipo === "expense" ? -importe : importe, moneda, { signo: tipo === "income" });
      avisar({
        texto: `${conTarjeta ? (tipo === "expense" ? "Compra con tarjeta" : "Devolución") : tipo === "expense" ? "Gasto" : "Ingreso"} guardad${conTarjeta ? "a" : "o"}${plan ? ` · ${plan.count} cuotas` : ""}${regla ? " · se repite" : ""}`,
        detalle: `${descripcion.trim() || catElegida?.nombre || ""} ${monto}`.trim(),
        deshacer: async () => {
          if (regla) {
            for (const m of fuente.list("movements")) if (m.recurring_rule_id === regla) await fuente.remove("movements", m.id);
            await fuente.remove("recurring_rules", regla);
          } else if (fuente.get("movements", id)) {
            for (const pl of fuente.list("card_installment_plans")) if (pl.purchase_movement_id === id) await fuente.remove("card_installment_plans", pl.id);
            await fuente.remove("movements", id);
          }
          cambio();
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setGuardando(false);
    }
  };

  const fechas: { valor: CivilDate; texto: string }[] = [
    { valor: hoy, texto: "Hoy" },
    { valor: addDays(hoy, -1), texto: "Ayer" },
    ...(inicial.fecha && inicial.fecha !== hoy && inicial.fecha !== addDays(hoy, -1) ? [{ valor: inicial.fecha, texto: fechaCorta(inicial.fecha) }] : []),
  ];
  const fechaEnChips = fechas.some((f) => f.valor === fechaSel);
  const color = tipo === "expense" ? "text-expense" : "text-income";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <button type="button" aria-label="Cerrar sin guardar" onClick={onCerrar} className="absolute inset-0 cursor-default border-0 bg-black/60 [animation:fincal-fade_.2s_ease_both]" />
      <form onSubmit={guardar} role="dialog" aria-modal="true" aria-labelledby="nuevo-tit" noValidate
        className="relative flex max-h-[calc(100dvh-24px)] w-full flex-col gap-3 overflow-y-auto rounded-t-[20px] border-t border-border bg-surface px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] [animation:fincal-sheet_.3s_var(--ease-fincal)_both] md:max-w-md md:rounded-[20px] md:border md:p-6">
        <span aria-hidden="true" className="mx-auto mb-1 block h-1 w-10 rounded-full bg-border-strong md:hidden" />
        <div className="flex items-center justify-between">
          <h2 id="nuevo-tit" className="m-0 text-base font-semibold">{editando ? "Editar movimiento" : "Nuevo movimiento"}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar"
            className="press flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent text-muted"><Icon name="cerrar" size={14} /></button>
        </div>

        <label htmlFor="importe" className="flex flex-col items-center pt-1">
          <span className="text-xs text-muted">Importe</span>
          <span className={`flex items-baseline gap-1.5 ${color}`}>
            <span className="text-2xl font-medium">{tipo === "expense" ? "−" : "+"}{moneda === "USD" ? "US$" : "S/"}</span>
            <input id="importe" ref={importeRef} inputMode="decimal" autoComplete="off" placeholder="0.00" value={texto}
              onChange={(e) => { setTexto(e.target.value); setError(null); }}
              className={`num w-40 border-0 bg-transparent p-0 text-[40px] leading-tight font-semibold outline-none placeholder:text-border-strong ${color}`} />
          </span>
        </label>

        <Segmentado etiqueta="Tipo" valor={tipo} onChange={(v) => { setTipo(v); setCategoria(null); }}
          opciones={[{ valor: "expense", texto: "Gasto" }, { valor: "income", texto: "Ingreso" }] as const} />

        <div className="flex flex-col gap-1">
          <label htmlFor="descripcion" className="text-xs text-muted">Descripción (opcional)</label>
          <input id="descripcion" value={descripcion} maxLength={120} autoComplete="off" placeholder={tipo === "expense" ? "Ej.: Almuerzo" : "Ej.: Pago de cliente"}
            onChange={(e) => setDescripcion(e.target.value)}
            className="min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none placeholder:text-muted/70 focus:border-income" />
          {sugerencias.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1" aria-label="Usados antes">
              {sugerencias.map((m) => (
                <button key={m.id} type="button" onClick={() => {
                  setDescripcion(String(m.description));
                  if (typeof m.category_id === "string") setCategoria(m.category_id);
                  if (typeof m.account_id === "string" && cuentas.some((c) => c.id === m.account_id)) setCuenta(m.account_id);
                  if (!texto && typeof m.amount_minor === "number") setTexto((m.amount_minor / 100).toFixed(2));
                }} className="press min-h-11 cursor-pointer rounded-full border border-border bg-card px-3 text-sm text-text">
                  {String(m.description)} <span className="num text-muted">· {dinero(BigInt(Number(m.amount_minor ?? 0)), moneda)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1.5 p-0 text-xs text-muted">Categoría</legend>
          <div className={`-mx-4 flex gap-2 px-4 ${todas ? "flex-wrap" : "overflow-x-auto [scrollbar-width:none]"}`}>
            {visibles.map((c) => <Pildora key={c.id} activo={categoria === c.id} onClick={() => setCategoria(categoria === c.id ? null : c.id)}>{c.nombre}</Pildora>)}
            {!todas && listaCategorias.length > MAX_CHIPS && <Pildora activo={false} onClick={() => setTodas(true)}>Más…</Pildora>}
          </div>
        </fieldset>

        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1.5 p-0 text-xs text-muted">Fecha</legend>
          <div className="flex flex-wrap gap-2">
            {fechas.map((f) => <Pildora key={f.valor} activo={!otraFecha && fechaSel === f.valor} onClick={() => { setOtraFecha(false); setFecha(f.valor); }}>{f.texto}</Pildora>)}
            <Pildora activo={otraFecha || !fechaEnChips} onClick={() => setOtraFecha(true)}>{!fechaEnChips && !otraFecha ? fechaCorta(fechaSel) : "Otra fecha"}</Pildora>
          </div>
          {otraFecha && (
            <input type="date" aria-label="Otra fecha" value={fechaSel} onChange={(e) => e.target.value && setFecha(e.target.value)}
              className="mt-2 min-h-11 w-full rounded-control border border-border bg-card px-3 text-base text-text [color-scheme:dark] focus:border-income" />
          )}
        </fieldset>

        {(cuentas.length > 1 || tarjetas.length > 0) && (
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1.5 p-0 text-xs text-muted">{tipo === "expense" ? "Pagar con" : "Recibir en"}</legend>
            <div className="flex flex-wrap gap-2">
              {cuentas.map((c) => <Pildora key={c.id} activo={!conTarjeta && cuenta === c.id} onClick={() => { setCuenta(c.id); setTarjeta(null); }}>{String(c.name)}</Pildora>)}
              {tarjetas.map((c) => (
                <Pildora key={c.id} activo={tarjeta === c.id} onClick={() => { setTarjeta(c.id); setYaIncluida(null); }}>
                  <span className="flex items-center gap-1.5"><Icon name="tarjetas" size={14} className="text-info" />{String(c.name)}</span>
                </Pildora>
              ))}
            </div>
            {conTarjeta && (
              <p className="m-0 mt-1.5 text-xs text-muted">{tipo === "expense"
                ? <>No sale de tus cuentas: sube la deuda de la tarjeta{vencimientoTarjeta && !plan ? <>, y se paga el <strong className="font-medium text-text">{fechaCorta(vencimientoTarjeta)}</strong></> : ""}.</>
                : "Devolución del comercio: baja la deuda de la tarjeta y resta del gasto de su categoría."}</p>
            )}
          </fieldset>
        )}

        {ofreceCuotas && (
          <div className="flex flex-col gap-2">
            <Segmentado etiqueta="Forma de pago" valor={enCuotas ? "cuotas" : "uno"} onChange={(v) => setEnCuotas(v === "cuotas")}
              opciones={[{ valor: "uno", texto: "En 1 pago" }, { valor: "cuotas", texto: "En cuotas" }] as const} />
            {enCuotas && (
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs text-muted">Número de cuotas
                  <input value={nCuotas} inputMode="numeric" maxLength={2} onChange={(e) => setNCuotas(e.target.value.replace(/\D/g, ""))}
                    className="num min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none focus:border-income" />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted">Total con intereses
                  <input value={totalCuotas} inputMode="decimal" placeholder={importe !== null ? (Number(importe) / 100).toFixed(2) : "Sin intereses"} onChange={(e) => setTotalCuotas(e.target.value)}
                    className="num min-h-11 rounded-control border border-border bg-card px-3 text-base text-text outline-none placeholder:text-muted/70 focus:border-income" />
                </label>
              </div>
            )}
            {enCuotas && plan && partes && vencimientoTarjeta && (
              <p className="m-0 text-xs text-muted">
                {plan.count} cuotas de <strong className="num font-medium text-text">{dinero(partes[0]!, moneda, { centimos: true })}</strong>; la primera se paga el {fechaCorta(vencimientoTarjeta)}.
                {plan.total > plan.principal && <> Los intereses ({dinero(plan.total - plan.principal, moneda, { centimos: true })}) cuentan como gasto de «Intereses y comisiones».</>}
              </p>
            )}
            {enCuotas && importe !== null && totalT !== null && totalT < importe && <span className="text-xs text-warning">El total con intereses no puede ser menor que el precio.</span>}
          </div>
        )}
        {conTarjeta && tipo === "expense" && tarjetaMotor?.dueDay === undefined && (
          <p className="-mt-1 m-0 text-xs text-muted">Para pagar en cuotas, agrega el día de pago de la tarjeta en Tarjetas.</p>
        )}

        {preguntaH3 && (
          <fieldset className="m-0 flex flex-col gap-2 rounded-control border border-warning/30 bg-warning/8 p-3">
            <legend className="sr-only">Deuda de la tarjeta</legend>
            <span className="text-sm">¿Esta compra ya estaba incluida en la deuda que registraste el {fechaCorta(corteTarjeta!)}?</span>
            <div className="flex gap-2">
              <Pildora activo={yaIncluida === false} onClick={() => { setYaIncluida(false); setError(null); }}>No, súmala</Pildora>
              <Pildora activo={yaIncluida === true} onClick={() => { setYaIncluida(true); setError(null); }}>Sí, ya estaba</Pildora>
            </div>
            {yaIncluida === true && <span className="text-xs text-muted">Cuenta en Análisis, pero la deuda no cambia.</span>}
            {yaIncluida === false && <span className="text-xs text-muted">La deuda de la tarjeta sube.</span>}
          </fieldset>
        )}

        <div className="flex items-center justify-between gap-2 rounded-control border border-border bg-card py-1.5 pr-1.5 pl-3">
          <span className="text-sm">
            <span className="text-muted">Estado:</span> <strong className="font-semibold">{conTarjeta ? nombreEstadoTarjeta : nombreEstado}</strong>
            <span className="block text-xs text-muted">{porque}</span>
          </span>
          <Pildora activo={estimacion} onClick={() => setEstimacion(!estimacion)}>Estimación</Pildora>
        </div>

        {editando && typeof base.recurring_rule_id === "string" && typeof base.liability_id !== "string" && (
          <p className="m-0 text-xs text-muted">Se repite: al guardar te pregunto si el cambio es solo para este pago o también para los siguientes.</p>
        )}

        {!mas ? (
          <button type="button" onClick={() => setMas(true)} className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-info">{editando ? "+ Notas" : "+ Notas y repetir"}</button>
        ) : (
          <div className="flex flex-col gap-3 rounded-control border border-border p-3">
            <label className="flex flex-col gap-1 text-xs text-muted">Notas
              <textarea value={notas} maxLength={500} rows={2} onChange={(e) => setNotas(e.target.value)}
                className="rounded-control border border-border bg-card p-3 text-base text-text outline-none focus:border-income" />
            </label>
            {!editando && !(conTarjeta && tipo === "income") && <Segmentado etiqueta="Repetir" valor={repetir} onChange={setRepetir}
              opciones={[{ valor: "no", texto: "No se repite" }, { valor: "mensual", texto: "Cada mes" }, { valor: "semanal", texto: "Cada semana" }] as const} />}
            {repetir !== "no" && <p className="m-0 text-xs text-muted">Se crea un {tipo === "expense" ? "gasto" : "ingreso"} fijo desde {fechaCorta(fechaSel)}. Lo cambias o pausas en Recurrentes.</p>}
          </div>
        )}

        {preguntaConciliacion && (
          <fieldset className="m-0 flex flex-col gap-2 rounded-control border border-warning/30 bg-warning/8 p-3">
            <legend className="sr-only">Conciliación</legend>
            <span className="text-sm">Es anterior a tu conciliación del {fechaCorta(conciliada!)}. ¿Ya estaba incluido en ese saldo?</span>
            <div className="flex gap-2">
              <Pildora activo={!incluido} onClick={() => setIncluido(false)}>No, cambia el saldo</Pildora>
              <Pildora activo={incluido} onClick={() => setIncluido(true)}>Sí, ya estaba</Pildora>
            </div>
            {incluido && <span className="text-xs text-muted">Cuenta en Análisis, pero tu saldo no cambia.</span>}
          </fieldset>
        )}

        {error && <Aviso>{error}</Aviso>}

        {antes !== null && despues !== null && (
          <div className="num flex items-center justify-between rounded-control border border-income/25 bg-income/8 px-3 py-2.5 text-sm">
            <span className="text-muted">Podrás gastar hoy</span>
            {despues === antes ? <span className="text-muted">sigue en <strong className="font-semibold text-text">{dinero(antes, moneda)}</strong></span> : (
              <span className="flex items-center gap-2">
                <span className="text-muted line-through">{dinero(antes, moneda)}</span>
                <span aria-hidden="true" className="text-muted">→</span>
                <strong className={`text-base font-semibold ${despues < antes ? "text-warning" : "text-income"}`}>{dinero(despues, moneda, { centimos: true })}</strong>
              </span>
            )}
          </div>
        )}

        <button type="submit" disabled={guardando}
          className="press min-h-[52px] cursor-pointer rounded-control border-0 bg-primary text-base font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60">
          {guardando ? "Guardando…" : editando ? "Guardar cambios" : conTarjeta ? (tipo === "expense" ? "Guardar compra" : "Guardar devolución") : tipo === "expense" ? "Guardar gasto" : "Guardar ingreso"}
        </button>
      </form>
    </div>
  );
}
