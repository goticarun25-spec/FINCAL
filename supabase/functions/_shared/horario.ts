/** E31: cada dispositivo recibe sus avisos una vez al día, a su hora local elegida. */
export function horaLocal(zona: string, instante: Date): { fecha: string; hora: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(instante).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

/**
 * El proceso corre cada hora. Toca enviar si ya es la hora elegida (o pasó, por si una corrida se
 * perdió) y hoy todavía no se envió. Nunca dos veces el mismo día.
 */
export function tocaEnviar(s: { hora: number; zona_horaria: string; ultimo_envio: string | null }, instante: Date): { toca: boolean; fecha: string } {
  let local: { fecha: string; hora: number };
  try { local = horaLocal(s.zona_horaria, instante); } catch { local = horaLocal("America/Lima", instante); }
  return { toca: local.hora >= s.hora && (s.ultimo_envio === null || s.ultimo_envio < local.fecha), fecha: local.fecha };
}
