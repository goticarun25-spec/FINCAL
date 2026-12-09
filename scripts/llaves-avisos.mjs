// Crea las llaves de los avisos push (VAPID) y el secreto del proceso diario, y los escribe en un
// archivo de variables para «supabase secrets set --env-file». Nunca los imprime: cada valor se
// marca como secreto en el registro de GitHub antes de escribirse.
import { writeFileSync } from "node:fs";

const [archivo, sujeto, soloCron] = process.argv.slice(2);
if (!archivo || !sujeto) throw new Error("Uso: node scripts/llaves-avisos.mjs <archivo.env> <sujeto> [solo-cron]");
const b64url = (b) => Buffer.from(b).toString("base64url");
const ocultar = (v) => console.log(`::add-mask::${v}`);
const lineas = [];
if (soloCron !== "solo-cron") {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const privada = (await crypto.subtle.exportKey("jwk", par.privateKey)).d;
  const publica = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey)));
  ocultar(privada);
  lineas.push(`VAPID_PUBLIC_KEY=${publica}`, `VAPID_PRIVATE_KEY=${privada}`, `VAPID_SUBJECT=${sujeto}`);
}
const cron = b64url(crypto.getRandomValues(new Uint8Array(32)));
ocultar(cron);
lineas.push(`FINCAL_CRON_SECRET=${cron}`);
writeFileSync(archivo, lineas.join("\n") + "\n", { mode: 0o600 });
console.log(`Listo: ${lineas.length} valores en el archivo (no se muestran).`);
