import { defineConfig, devices } from "@playwright/test";

/**
 * Pruebas en un navegador real (E7): la app compilada se sirve con `vite preview` y se prueba
 * en un celular de 375 px y en una computadora de 1440 px. No usan la red: la sesión es
 * ficticia y las llamadas a Supabase se bloquean; los datos son los de la demostración.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    locale: "es-PE",
    timezoneId: "America/Lima",
    // Sin animaciones: axe mide los colores finales y no un fotograma de la entrada.
    contextOptions: { reducedMotion: "reduce" },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "celular-375", use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
    { name: "escritorio-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: "npm run preview -w @fincal/app -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
