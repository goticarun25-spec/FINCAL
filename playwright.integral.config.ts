import { defineConfig, devices } from "@playwright/test";

/**
 * Pruebas integrales (paso 10.2, E40): la app compilada contra un Supabase real que corre en la
 * misma máquina de GitHub (supabase start), nunca contra el proyecto en la nube. Registro,
 * confirmación, bienvenida, dos dispositivos que sincronizan, sin conexión y eliminar la cuenta.
 */
export default defineConfig({
  testDir: "./e2e-integral",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report-integral" }]] : "list",
  use: {
    baseURL: "http://localhost:4174",
    locale: "es-PE",
    timezoneId: "America/Lima",
    contextOptions: { reducedMotion: "reduce" },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "integral-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "npx vite preview apps/app --outDir dist-integral --port 4174 --strictPort",
    url: "http://localhost:4174",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
