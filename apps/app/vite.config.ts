import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// vite.config.ts se ejecuta en Node: fuera del tsconfig de la app, que es solo para el navegador.
const AQUI = dirname(fileURLToPath(import.meta.url));
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** Archivos de public/ que se guardan para usar sin conexión (no los que solo sirven al servidor). */
function archivosPublicos(dir: string): string[] {
  const lista: string[] = [];
  const recorrer = (d: string) => {
    for (const n of readdirSync(d)) {
      const ruta = join(d, n);
      if (statSync(ruta).isDirectory()) recorrer(ruta);
      else if (!/^_headers$|\.txt$/.test(n)) lista.push("/" + relative(dir, ruta).split("\\").join("/"));
    }
  };
  recorrer(dir);
  return lista.sort();
}

/**
 * E29: escribe sw.js con la lista exacta de archivos de este build y una versión que cambia
 * cuando cambia cualquiera de ellos. Sin dependencias.
 */
function serviceWorker(): Plugin {
  return {
    name: "fincal-service-worker",
    apply: "build",
    generateBundle(_opciones, bundle) {
      const publico = join(AQUI, "public");
      const delBuild = Object.values(bundle)
        .filter((b) => !b.fileName.endsWith(".map"))
        .map((b) => "/" + b.fileName);
      const archivos = ["/", ...archivosPublicos(publico), ...delBuild.filter((f) => f !== "/index.html")].sort();
      const huella = createHash("sha256");
      for (const b of Object.values(bundle)) huella.update(b.fileName).update(b.type === "chunk" ? b.code : typeof b.source === "string" ? b.source : Buffer.from(b.source));
      for (const f of archivosPublicos(publico)) huella.update(f).update(readFileSync(join(publico, f)));
      const plantilla = readFileSync(join(AQUI, "sw", "sw.js"), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: plantilla.replace("__VERSION__", huella.digest("hex").slice(0, 12)).replace("__ARCHIVOS__", JSON.stringify(archivos, null, 1)),
      });
    },
  };
}

/**
 * E42 · Paso 10.3: política de seguridad de contenido (CSP) en la página compilada. Solo permite
 * los scripts de la propia app (y el script en línea del tema, por su huella SHA-256), la
 * verificación de seguridad de Cloudflare y las conexiones a Supabase y a la revisión de
 * contraseñas filtradas. Va como <meta> para que valga igual en la web, en las pruebas y en las
 * apps de Android e iOS. Lo que una <meta> no cubre (marcos) va en public/_headers.
 */
function politicaDeSeguridad(): Plugin {
  return {
    name: "fincal-csp",
    apply: "build",
    transformIndexHtml(html) {
      const publico = JSON.parse(readFileSync(join(AQUI, "..", "..", "config", "supabase-publico.json"), "utf8")) as { url: string };
      const supabase = new URL(process.env.VITE_SUPABASE_URL || publico.url);
      const ws = `${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}`;
      const huellas = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]!).digest("base64")}'`);
      const csp = [
        "default-src 'self'",
        `script-src 'self' ${huellas.join(" ")} https://challenges.cloudflare.com`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        `connect-src 'self' ${supabase.origin} ${ws} https://api.pwnedpasswords.com https://challenges.cloudflare.com`,
        "frame-src https://challenges.cloudflare.com",
        "worker-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join("; ");
      return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
    },
  };
}

// El motor usa bigint: se compila para navegadores de 2022 en adelante.
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker(), politicaDeSeguridad()],
  build: { target: "es2022", sourcemap: true },
  // Versión de la app para «Reportar un problema»: el commit que se compiló (Cloudflare o GitHub).
  define: { __FINCAL_VERSION__: JSON.stringify((process.env.WORKERS_CI_COMMIT_SHA ?? process.env.GITHUB_SHA ?? "local").slice(0, 7)) },
  server: { port: 5173 },
});
