/**
 * @fincal/data — base local del dispositivo, cola de operaciones y sincronización.
 * La interfaz solo habla con el repositorio; el sincronizador es la única pieza que habla con
 * Supabase (sección 1, capas 4 y 5).
 */
export * from "./hlc.ts";
export * from "./ids.ts";
export * from "./store.ts";
export * from "./repository.ts";
export * from "./sync.ts";
export * from "./password.ts";
export * from "./indexeddb-store.ts";
export * from "./sqlite-store.ts";
export * from "./engine-data.ts";
// file-store.ts usa node:fs y se importa aparte (pruebas y herramientas en Node).
export * from "./ocurrencias.ts";
export * from "./importe.ts";
export * from "./series.ts";
export * from "./avisos.ts";
