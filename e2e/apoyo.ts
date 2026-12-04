import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

const publico = JSON.parse(readFileSync("config/supabase-publico.json", "utf8")) as { url: string };

const ref = new URL(publico.url).hostname.split(".")[0];
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

/**
 * Sesión ficticia guardada donde supabase-js la busca. No es válida en el servidor (la firma es
 * falsa) y no hace falta: las llamadas a Supabase se bloquean y la app trabaja con su base local.
 */
export async function sesionFicticia(page: Page): Promise<void> {
  const ahora = Math.floor(Date.now() / 1000);
  const exp = ahora + 10 * 365 * 86_400;
  const id = "00000000-0000-4000-8000-0000000e2e01";
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, aud: "authenticated", role: "authenticated", aal: "aal1", amr: [{ method: "password", timestamp: ahora }], exp, iat: ahora, session_id: "e2e" })}.e2e`;
  const sesion = {
    access_token: token, refresh_token: "e2e", token_type: "bearer", expires_in: exp - ahora, expires_at: exp,
    user: { id, aud: "authenticated", role: "authenticated", email: "prueba@fincal.test", app_metadata: { provider: "email" }, user_metadata: {}, factors: [], created_at: new Date().toISOString() },
  };
  await page.addInitScript(([clave, valor]) => {
    if (!localStorage.getItem(clave!)) localStorage.setItem(clave!, valor!);
  }, [`sb-${ref}-auth-token`, JSON.stringify(sesion)]);
}

/** Sin red hacia Supabase ni Turnstile: las pruebas no dependen de servicios externos. */
export async function sinServiciosExternos(page: Page): Promise<void> {
  await page.route(/supabase\.co|challenges\.cloudflare\.com/, (r) => r.abort());
}

export async function tema(page: Page, valor: "claro" | "oscuro"): Promise<void> {
  await page.addInitScript((v) => localStorage.setItem("fincal.tema", v), valor);
}

/** Entra con la sesión ficticia y abre la demostración desde la bienvenida. */
export async function abrirDemo(page: Page): Promise<void> {
  await sinServiciosExternos(page);
  await sesionFicticia(page);
  await page.goto("/bienvenida");
  await page.getByRole("button", { name: "Explorar con datos de demostración" }).click();
  await page.getByText("Datos de demostración.").waitFor();
}

/** Abre una sección con la navegación visible (barra lateral o barra inferior). */
export async function irA(page: Page, seccion: string): Promise<void> {
  await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: seccion, exact: true }).filter({ visible: true }).first().click();
}

export interface Esperado {
  hoy: string;
  disponible: string;
  dias: Record<string, { cierre: string; texto: string; riesgo: string | null }>;
}

/** Lo que dice el motor, calculado fuera del navegador (e2e/esperado.ts). */
export function esperado(desde: string, hasta: string): Esperado {
  return JSON.parse(execFileSync(process.execPath, ["e2e/esperado.ts", desde, hasta], { encoding: "utf8" })) as Esperado;
}

/** Para comparar textos: los espacios duros de Intl se vuelven espacios normales. */
export const limpio = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** Expresión que encuentra un importe aunque los espacios sean duros (Intl usa U+00A0). */
export const patron = (texto: string, antes = "", despues = ""): RegExp =>
  new RegExp(`${antes}${texto.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&").replace(/\s+/g, "\\s*")}${despues}`);
