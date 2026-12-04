/** Ícono de categoría en su cuadro de color (listas de Movimientos y Recurrentes). */
const RUTAS: Record<string, string> = {
  alimentacion: "M5 3v8a3 3 0 0 0 6 0V3M8 3v18M17 3c-2 2-2 6 0 8v10",
  restaurantes: "M4 11h16a8 8 0 0 1-16 0zM12 3v4M8 5v2M16 5v2",
  transporte: "M5 17h14M6 17l1-6h10l1 6M8 11l1-4h6l1 4M7 20v-3M17 20v-3",
  vivienda: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
  servicios: "M13 2L4 14h7l-1 8 9-12h-7z",
  salud: "M12 21s-7-4.5-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z",
  educacion: "M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5",
  entretenimiento: "M4 6h16v12H4zM10 9l5 3-5 3z",
  compras: "M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0",
  suscripciones: "M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3",
  familia: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 11a2.5 2.5 0 1 0 0-5M3 20a6 6 0 0 1 12 0M15 14a5 5 0 0 1 6 6",
  comisiones: "M12 3v18M17 7H9.5a2.5 2.5 0 0 0 0 5h5a2.5 2.5 0 0 1 0 5H7",
  sueldo: "M3 7h18v12H3zM3 11h18M8 15h3",
  honorarios: "M4 7h16v12H4zM9 7V5h6v2M4 12h16",
  bonos: "M4 11h16v9H4zM3 8h18v3H3zM12 8v12M12 8c-2-4-6-3-5 0M12 8c2-4 6-3 5 0",
  reembolsos: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5",
  otros: "M5 12h.01M12 12h.01M19 12h.01",
  transferencia: "M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7",
};

export function CategoriaIcono({ icono, color, tam = 36, apagado = false }: { icono: string; color: string; tam?: number; apagado?: boolean }) {
  const c = apagado ? "#7E8B85" : color;
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-[10px] border"
      style={{ width: tam, height: tam, background: `${c}1A`, borderColor: `${c}2E`, color: c }}>
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        <path d={RUTAS[icono] ?? RUTAS.otros} />
      </svg>
    </span>
  );
}
