import { AppNativa } from "./pages/AppNativa.tsx";
import { escucharVuelta } from "./lib/sesionNativa.ts";
import { esNativa } from "./lib/nativo.ts";
import { vigilarErrores } from "./lib/reporte.ts";
import { registrarServiceWorker } from "./lib/actualizacion.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import "./styles.css";
import { AppShell } from "./layout/AppShell.tsx";
import { Protegida } from "./layout/Protegida.tsx";
import { SesionProvider } from "./lib/auth.tsx";
import { DatosProvider } from "./lib/datos.tsx";
import { CalculoProvider } from "./lib/calculo.ts";
import { AvisoProvider } from "./lib/aviso.tsx";
import { FormularioProvider } from "./lib/formulario.tsx";
import { Inicio } from "./pages/Inicio.tsx";
import { Bienvenida } from "./pages/Bienvenida.tsx";
import { Ajustes } from "./pages/Ajustes.tsx";
import { Legal } from "./pages/Legal.tsx";
import { Entrar, NuevaContrasena, Recuperar, Registro, SegundoFactor, Verificar } from "./pages/Cuenta.tsx";
import { Calendario } from "./pages/Calendario.tsx";
import { AbrirNuevoMovimiento, NoEncontrada } from "./pages/Secciones.tsx";
import { Analisis } from "./pages/Analisis.tsx";
import { Tarjetas } from "./pages/Tarjetas.tsx";
import { Prestamos } from "./pages/Prestamos.tsx";
import { Simulador } from "./pages/Simulador.tsx";
import { Alertas } from "./pages/Alertas.tsx";
import { Cuentas } from "./pages/Cuentas.tsx";
import { Recurrentes } from "./pages/Recurrentes.tsx";
import { PreguntaProvider } from "./lib/pregunta.tsx";
import { EleccionProvider } from "./lib/eleccion.tsx";
import { Movimientos } from "./pages/Movimientos.tsx";

// Fase 10.6: los últimos errores se pueden adjuntar a «Reportar un problema».
vigilarErrores();
// E29: la app se guarda para abrir sin conexión (solo en la versión compilada).
// En Android e iOS la app ya está en el teléfono: no hace falta.
if (import.meta.env.PROD && !esNativa()) registrarServiceWorker();
// E37: la app nativa recibe aquí la vuelta del inicio de sesión en el navegador.
if (esNativa()) escucharVuelta();

const raiz = document.getElementById("root");
if (!raiz) throw new Error("Falta el elemento #root");

createRoot(raiz).render(
  <StrictMode>
    <SesionProvider>
      <DatosProvider>
      <CalculoProvider>
        <AvisoProvider>
        <PreguntaProvider>
        <EleccionProvider>
        <FormularioProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Entrar />} />
            <Route path="/registro" element={<Registro />} />
            <Route path="/verificar" element={<Verificar />} />
            <Route path="/recuperar" element={<Recuperar />} />
            <Route path="/nueva-contrasena" element={<NuevaContrasena />} />
            <Route path="/mfa" element={<SegundoFactor />} />
            <Route path="/terminos" element={<Legal tipo="terminos" />} />
            <Route path="/privacidad" element={<Legal tipo="privacidad" />} />
            <Route path="/app-nativa" element={<AppNativa />} />
            <Route path="/bienvenida" element={<Protegida><Bienvenida /></Protegida>} />
            <Route element={<Protegida><AppShell /></Protegida>}>
              <Route index element={<Inicio />} />
              <Route path="calendario" element={<Calendario />} />
              <Route path="movimientos" element={<Movimientos />} />
              <Route path="movimientos/nuevo" element={<AbrirNuevoMovimiento />} />
              <Route path="recurrentes" element={<Recurrentes />} />
              <Route path="analisis" element={<Analisis />} />
              <Route path="cuentas" element={<Cuentas />} />
              <Route path="tarjetas" element={<Tarjetas />} />
              <Route path="prestamos" element={<Prestamos />} />
              <Route path="simulador" element={<Simulador />} />
              <Route path="alertas" element={<Alertas />} />
              <Route path="ajustes" element={<Ajustes />} />
              <Route path="*" element={<NoEncontrada />} />
            </Route>
          </Routes>
        </BrowserRouter>
        </FormularioProvider>
        </EleccionProvider>
        </PreguntaProvider>
        </AvisoProvider>
      </CalculoProvider>
      </DatosProvider>
    </SesionProvider>
  </StrictMode>,
);
