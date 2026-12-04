import type { Repository } from "@fincal/data";

export interface Categoria {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: "income" | "expense";
  readonly clase?: "ordinary" | "extraordinary";
  readonly icono: string;
  readonly color: string;
}

/**
 * Categorías del sistema: las mismas filas que la migración 20261204120000 (mismos ids).
 * Si la base de este dispositivo todavía no las recibió, la app usa esta copia.
 */
export const SISTEMA: readonly Categoria[] = [
  ["101", "Alimentación", "expense", "alimentacion", "#E0A34A"],
  ["102", "Restaurantes y delivery", "expense", "restaurantes", "#E07A4A"],
  ["103", "Transporte", "expense", "transporte", "#4A90E0"],
  ["104", "Vivienda", "expense", "vivienda", "#8C6BD6"],
  ["105", "Servicios", "expense", "servicios", "#3FB6B2"],
  ["106", "Salud", "expense", "salud", "#E05B64"],
  ["107", "Educación", "expense", "educacion", "#5B8DEF"],
  ["108", "Entretenimiento", "expense", "entretenimiento", "#D65BA8"],
  ["109", "Compras", "expense", "compras", "#C98A3D"],
  ["10a", "Suscripciones", "expense", "suscripciones", "#7A7FE0"],
  ["10b", "Familia y mascotas", "expense", "familia", "#5BB37A"],
  ["10c", "Intereses y comisiones", "expense", "comisiones", "#A0A69F"],
  ["10d", "Otros gastos", "expense", "otros", "#8A938E"],
  ["201", "Sueldo", "income", "sueldo", "#36D996", "ordinary"],
  ["202", "Honorarios y ventas", "income", "honorarios", "#2EB886", "ordinary"],
  ["203", "Gratificación y bonos", "income", "bonos", "#4AC0E0", "extraordinary"],
  ["204", "Reembolsos", "income", "reembolsos", "#7BC96F", "ordinary"],
  ["205", "Otros ingresos", "income", "otros", "#8A938E", "ordinary"],
].map(([n, nombre, tipo, icono, color, clase]): Categoria => {
  const base = { id: `0fca0000-0000-4000-8000-000000000${n}`, nombre: nombre!, tipo: tipo as Categoria["tipo"], icono: icono!, color: color! };
  return clase === "ordinary" || clase === "extraordinary" ? { ...base, clase } : base;
});

/** Categorías disponibles: las del sistema (de la base o de la copia) y las propias. */
export function categorias(fuente: Repository | null): Categoria[] {
  const porId = new Map(SISTEMA.map((c) => [c.id, c]));
  for (const r of fuente?.list("categories") ?? []) {
    porId.set(r.id, {
      id: r.id,
      nombre: String(r.name ?? ""),
      tipo: r.direction === "income" ? "income" : "expense",
      icono: String(r.icon ?? "otros"),
      color: String(r.color ?? "#8A938E"),
      ...(r.income_class === "extraordinary" || r.income_class === "ordinary" ? { clase: r.income_class as "ordinary" | "extraordinary" } : {}),
    });
  }
  return [...porId.values()];
}

/** Las categorías más usadas de un tipo, primero; después el resto en el orden de la lista. */
export function masUsadas(fuente: Repository | null, tipo: Categoria["tipo"]): Categoria[] {
  const usos = new Map<string, number>();
  for (const m of fuente?.list("movements") ?? []) {
    if (m.direction === tipo && typeof m.category_id === "string") usos.set(m.category_id, (usos.get(m.category_id) ?? 0) + 1);
  }
  const lista = categorias(fuente).filter((c) => c.tipo === tipo);
  return lista.map((c, i) => ({ c, i })).sort((a, b) => (usos.get(b.c.id) ?? 0) - (usos.get(a.c.id) ?? 0) || a.i - b.i).map((x) => x.c);
}
