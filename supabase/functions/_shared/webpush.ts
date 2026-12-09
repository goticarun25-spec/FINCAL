/**
 * Web Push sin dependencias (E31): cifrado del mensaje (RFC 8291, aes128gcm) y firma VAPID
 * (RFC 8292) con WebCrypto. Funciona igual en Deno (Edge Functions) y en Node (pruebas).
 */
const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** Bytes respaldados por un ArrayBuffer propio (lo que piden WebCrypto y fetch en Deno). */
type Bytes = Uint8Array<ArrayBuffer>;
const propios = (u: Uint8Array): Bytes => { const c = new Uint8Array(new ArrayBuffer(u.length)); c.set(u); return c; };

export function desdeB64url(texto: string): Bytes {
  const b = atob(texto.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(texto.length / 4) * 4, "="));
  return propios(Uint8Array.from(b, (c) => c.charCodeAt(0)));
}
const unir = (...partes: Uint8Array[]): Bytes => {
  const total = new Uint8Array(new ArrayBuffer(partes.reduce((s, p) => s + p.length, 0)));
  let i = 0;
  for (const p of partes) { total.set(p, i); i += p.length; }
  return total;
};

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Bytes> {
  const clave = await crypto.subtle.importKey("raw", propios(ikm), "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: propios(salt), info: propios(info) }, clave, bytes * 8));
}

export interface Suscripcion { readonly endpoint: string; readonly p256dh: string; readonly auth: string }

/** Cifra el contenido para una suscripción. El servidor de push nunca puede leerlo. */
export async function cifrar(sus: Suscripcion, contenido: Uint8Array, saltFijo?: Uint8Array, efimeraFija?: CryptoKeyPair): Promise<Bytes> {
  const uaPublica = desdeB64url(sus.p256dh);
  const secreto = desdeB64url(sus.auth);
  const efimera = efimeraFija ?? (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const asPublica = new Uint8Array(await crypto.subtle.exportKey("raw", efimera.publicKey));
  const uaClave = await crypto.subtle.importKey("raw", uaPublica, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const compartido = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaClave }, efimera.privateKey, 256));
  const ikm = await hkdf(secreto, compartido, unir(enc.encode("WebPush: info\0"), uaPublica, asPublica), 32);
  const salt = propios(saltFijo ?? crypto.getRandomValues(new Uint8Array(16)));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const claveAes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, claveAes, unir(contenido, new Uint8Array([2]))));
  const encabezado = new Uint8Array(21);
  encabezado.set(salt, 0);
  new DataView(encabezado.buffer).setUint32(16, 4096);
  encabezado[20] = asPublica.length;
  return unir(encabezado, asPublica, cifrado);
}

export interface LlavesVapid { readonly publica: string; readonly privada: string; readonly sujeto: string }

/** Encabezado Authorization de VAPID: un JWT ES256 válido 12 horas para el servidor de push. */
export async function autorizacionVapid(endpoint: string, llaves: LlavesVapid, ahoraSegundos = Math.floor(Date.now() / 1000)): Promise<string> {
  const pub = desdeB64url(llaves.publica);
  const jwk: JsonWebKey = { kty: "EC", crv: "P-256", x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), d: llaves.privada, ext: true };
  const clave = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const parte = (o: object) => b64url(enc.encode(JSON.stringify(o)));
  const datos = `${parte({ typ: "JWT", alg: "ES256" })}.${parte({ aud: new URL(endpoint).origin, exp: ahoraSegundos + 12 * 3600, sub: llaves.sujeto })}`;
  const firma = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, clave, enc.encode(datos)));
  return `vapid t=${datos}.${b64url(firma)}, k=${llaves.publica}`;
}

export type ResultadoEnvio = "enviado" | "vencida" | "error";

/** Envía un aviso. «vencida» (404/410): la suscripción ya no existe y se debe borrar. */
export async function enviar(sus: Suscripcion, aviso: object, llaves: LlavesVapid, f: typeof fetch = fetch): Promise<ResultadoEnvio> {
  const cuerpo = await cifrar(sus, enc.encode(JSON.stringify(aviso)));
  const r = await f(sus.endpoint, {
    method: "POST",
    headers: {
      Authorization: await autorizacionVapid(sus.endpoint, llaves),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "43200",
      Urgency: "normal",
    },
    body: cuerpo,
  });
  if (r.status === 404 || r.status === 410) return "vencida";
  return r.ok ? "enviado" : "error";
}
