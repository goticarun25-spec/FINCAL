/**
 * Lee un importe escrito por la persona («35», «35.5», «1,500», «1,500.75», «35,50», «S/ 35»)
 * y lo devuelve en céntimos. Formato de Perú: coma de miles y punto decimal; una coma seguida
 * de 1 o 2 cifras al final se toma como decimal. Devuelve null si no es un importe válido.
 */
export function leerImporte(texto: string, escala = 2): bigint | null {
  let t = texto.replace(/S\/|US\$|\$|\s/g, "");
  if (t === "") return null;
  if (t.includes(".") && t.includes(",")) t = t.replace(/,/g, "");
  else if (/,\d{1,2}$/.test(t) && (t.match(/,/g) ?? []).length === 1) t = t.replace(",", ".");
  else t = t.replace(/,(?=\d{3}(\D|$))/g, "");
  const m = /^(\d+)(?:\.(\d*))?$/.exec(t);
  if (!m) return null;
  const decimales = m[2] ?? "";
  if (decimales.length > escala) return null;
  const valor = BigInt((m[1] ?? "0") + decimales.padEnd(escala, "0"));
  return valor > 0n && valor < 10n ** 15n ? valor : null;
}
