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
      const archivos = ["/index.html", ...archivosPublicos(publico), ...delBuild.filter((f) => f !== "/index.html")].sort();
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

// El motor usa bigint: se compila para navegadores de 2022 en adelante.
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  build: { target: "es2022", sourcemap: true },
  server: { port: 5173 },
});
