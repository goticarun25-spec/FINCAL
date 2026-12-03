import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import "./styles.css";
import { AppShell } from "./layout/AppShell.tsx";
import { Inicio } from "./pages/Inicio.tsx";
import { Ajustes } from "./pages/Ajustes.tsx";
import { Entrar, Registro } from "./pages/Cuenta.tsx";
import { Analisis, Calendario, Cuentas, Movimientos, NoEncontrada, NuevoMovimiento, Recurrentes, Tarjetas } from "./pages/Secciones.tsx";

const raiz = document.getElementById("root");
if (!raiz) throw new Error("Falta el elemento #root");

createRoot(raiz).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Entrar />} />
        <Route path="/registro" element={<Registro />} />
        <Route element={<AppShell />}>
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
  </StrictMode>,
);
