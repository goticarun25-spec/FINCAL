import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { CurrencyCode } from "@fincal/engine";
import { useCalculo, useFuente } from "./calculo.ts";
import { alertasDe, type AlertaVista } from "./alertas.ts";

/**
 * Alertas ocultas con «Entendido» (E19): se guardan en este dispositivo, por usuario. La clave de
 * cada alerta incluye su importe y su fecha, así que si cambian, la alerta vuelve a aparecer.
 */
const PREFIJO = "fincal:alertas-vistas:";
const oyentes = new Set<() => void>();
const avisar = () => { for (const o of oyentes) o(); };
const cache = new Map<string, { crudo: string | null; valor: ReadonlySet<string> }>();

function leer(usuario: string): ReadonlySet<string> {
  let crudo: string | null = null;
  try { crudo = localStorage.getItem(PREFIJO + usuario); } catch { /* sin almacenamiento */ }
  const previo = cache.get(usuario);
  if (previo && previo.crudo === crudo) return previo.valor;
  let valor: ReadonlySet<string> = new Set();
  try { valor = new Set(JSON.parse(crudo ?? "[]") as string[]); } catch { /* dato dañado: se ignora */ }
  cache.set(usuario, { crudo, valor });
  return valor;
}

function guardar(usuario: string, claves: Set<string>) {
  try { localStorage.setItem(PREFIJO + usuario, JSON.stringify([...claves])); } catch { /* sin almacenamiento */ }
  avisar();
}

export function useAlertas() {
  const calculo = useCalculo();
  const { userId } = useFuente();
  const usuario = userId ?? "anonimo";
  const vistas = useSyncExternalStore(
    (o) => { oyentes.add(o); return () => oyentes.delete(o); },
    () => leer(usuario),
    () => leer(usuario),
  );
  const todas = useMemo<AlertaVista[]>(() => {
    if (!calculo) return [];
    const monedas = Object.keys(calculo.snapshot.byCurrency) as CurrencyCode[];
    return monedas.flatMap((m) => alertasDe(calculo, m));
  }, [calculo]);
  // Solo se recuerdan las claves de alertas que siguen existiendo.
  const visibles = todas.filter((a) => !a.ocultable || !vistas.has(a.clave));
  const ocultas = todas.filter((a) => a.ocultable && vistas.has(a.clave));
  const ocultar = useCallback((clave: string) => {
    const vigentes = new Set(todas.map((a) => a.clave));
    guardar(usuario, new Set([...leer(usuario)].filter((c) => vigentes.has(c)).concat(clave)));
  }, [todas, usuario]);
  const mostrar = useCallback((clave: string) => {
    const s = new Set(leer(usuario)); s.delete(clave); guardar(usuario, s);
  }, [usuario]);
  return { visibles, ocultas, ocultar, mostrar, listo: calculo !== null };
}
