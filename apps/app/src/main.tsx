import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import "./styles.css";
import { AppShell } from "./layout/AppShell.tsx";
import { Protegida } from "./layout/Protegida.tsx";
import { SesionProvider } from "./lib/auth.tsx";
import { DatosProvider } from "./lib/datos.tsx";
import { Inicio } from "./pages/Inicio.tsx";
import { Bienvenida } from "./pages/Bienvenida.tsx";
import { Ajustes } from "./pages/Ajustes.tsx";
import { Entrar, Legal, NuevaContrasena, Recuperar, Registro, SegundoFactor, Verificar } from "./pages/Cuenta.tsx";
import { Calendario } from "./pages/Calendario.tsx";
import { Analisis, Cuentas, Movimientos, NoEncontrada, NuevoMovimiento, Recurrentes, Tarjetas } from "./pages/Secciones.tsx";

const raiz = document.getElementById("root");
if (!raiz) throw new Error("Falta el elemento #root");

createRoot(raiz).render(
  <StrictMode>
    <SesionProvider>
      <DatosProvider>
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
            <Route path="/bienvenida" element={<Protegida><Bienvenida /></Protegida>} />
            <Route element={<Protegida><AppShell /></Protegida>}>
              <Route index element={<Inicio />} />
              <Route path="calendario" element={<Calendario />} />
              <Route path="movimientos" element={<Movimientos />} />
              <Route path="movimientos/nuevo" element={<NuevoMovimiento />} />
              <Route path="recurrentes" element={<Recurrentes />} />
              <Route path="analisis" element={<Analisis />} />
              <Route path="cuentas" element={<Cuentas />} />
              <Route path="tarjetas" element={<Tarjetas />} />
              <Route path="ajustes" element={<Ajustes />} />
              <Route path="*" element={<NoEncontrada />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </DatosProvider>
    </SesionProvider>
  </StrictMode>,
);
