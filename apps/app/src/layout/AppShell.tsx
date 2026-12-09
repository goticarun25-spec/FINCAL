import { NavLink, Outlet } from "react-router";
import { Icon } from "../components/Icon.tsx";
import { HERRAMIENTAS, PRINCIPALES, SECUNDARIAS, type Seccion } from "./nav.ts";
import { useNuevoMovimiento } from "../lib/formulario.tsx";
import { useDatos } from "../lib/datos.tsx";
import { useCalculo } from "../lib/calculo.ts";
import { useAlertas } from "../lib/useAlertas.ts";
import { useOcultarAlBajar } from "../lib/useOcultarAlBajar.ts";
import { InstalarLateral } from "../components/Instalar.tsx";
import { AvisoSinConexion, AvisoVersionNueva } from "../components/AvisosApp.tsx";
import { AvisosLocales } from "../components/AvisosLocales.tsx";
import { Bloqueo } from "../components/Bloqueo.tsx";
import { esNativa } from "../lib/nativo.ts";

function Logo({ compacto = false }: { compacto?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 ${compacto ? "justify-center px-0" : "px-3"} pb-7`}>
      <span aria-hidden="true"
        className="flex size-10 items-center justify-center rounded-[11px] bg-primary text-xl font-semibold text-on-primary shadow-[0_0_16px_-6px_rgba(54,217,150,.4)]">
        F
      </span>
      {!compacto && <span className="text-lg font-semibold tracking-wide">FINCAL</span>}
    </div>
  );
}

function ItemLateral({ s, contador = 0 }: { s: Seccion; contador?: number }) {
  return (
    <NavLink to={s.ruta} end={s.ruta === "/"} title={s.nombre}
      className={({ isActive }) =>
        `press flex items-center gap-3 rounded-control px-3 py-2.5 text-sm md:max-lg:justify-center ${
          isActive ? "bg-card font-medium text-text shadow-[inset_2px_0_0_var(--color-income)]" : "text-muted hover:bg-card hover:text-text"
        }`}>
      <Icon name={s.icono} />
      <span className="flex-1 md:max-lg:sr-only">{s.nombre}{contador > 0 && <span className="sr-only">: {contador} {contador === 1 ? "nueva" : "nuevas"}</span>}</span>
      {contador > 0 && <span aria-hidden="true" className="num flex h-5 min-w-5 items-center justify-center rounded-full bg-info px-1.5 text-xs font-semibold text-bg md:max-lg:hidden">{contador}</span>}
    </NavLink>
  );
}

function BarraLateral() {
  // Tarjetas aparece solo si el módulo está activo (sección 3).
  const tarjetas = useCalculo()?.input.cardsEnabled ?? false;
  const alertas = useAlertas().visibles.length;
  return (
    <nav aria-label="Secciones"
      className="sticky top-0 hidden h-dvh shrink-0 flex-col gap-0.5 border-r border-border bg-surface px-3 py-6 md:flex md:w-[72px] lg:w-60">
      <div className="hidden lg:block"><Logo /></div>
      <div className="lg:hidden"><Logo compacto /></div>
      {PRINCIPALES.map((s) => <ItemLateral key={s.ruta} s={s} />)}
      {HERRAMIENTAS.map((s) => <ItemLateral key={s.ruta} s={s} contador={s.ruta === "/alertas" ? alertas : 0} />)}
      <div className="mx-3 my-3 h-px bg-border" />
      {SECUNDARIAS.filter((s) => s.ruta !== "/tarjetas" || tarjetas).map((s) => <ItemLateral key={s.ruta} s={s} />)}
      <div className="flex-1" />
      <ItemLateral s={{ ruta: "/ajustes", nombre: "Ajustes", icono: "ajustes" }} />
      <InstalarLateral />
    </nav>
  );
}

function BarraInferior() {
  return (
    <nav aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-surface/95 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
      {PRINCIPALES.map((s) => (
        <NavLink key={s.ruta} to={s.ruta} end={s.ruta === "/"}
          className={({ isActive }) =>
            `press flex min-h-14 flex-col items-center justify-center gap-1 text-xs tracking-tight ${isActive ? "font-medium text-text" : "text-muted"}`}>
          {({ isActive }) => (
            <>
              <span className={`flex h-7 w-12 items-center justify-center rounded-full ${isActive ? "bg-income/15 text-income" : ""}`}>
                <Icon name={s.icono} />
              </span>
              {s.nombre}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/** Los datos de demostración se identifican con una franja visible y se quitan con un toque. */
function FranjaDemo() {
  const { demo, setDemo } = useDatos();
  if (!demo) return null;
  return (
    <div role="status" className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-info/40 bg-info/15 px-4 py-2.5 text-sm backdrop-blur">
      <span><strong className="font-semibold">Datos de demostración.</strong> <span className="text-soft">No son tuyos y no se guardan.</span></span>
      <button type="button" onClick={() => setDemo(false)} className="press min-h-11 shrink-0 cursor-pointer rounded-control border border-info/50 bg-transparent px-3 text-sm font-medium text-text">Salir</button>
    </div>
  );
}

export function AppShell() {
  const abrir = useNuevoMovimiento();
  const [oculto, mostrar] = useOcultarAlBajar();
  const nativa = esNativa();
  return (
    <div className="flex min-h-dvh">
      <BarraLateral />
      {/* Espacio para la barra inferior y el botón «+» (148 px): el final de cada pantalla no queda tapado. */}
      <main className="min-w-0 flex-1 pb-[176px] md:pb-0">
        <FranjaDemo />
        <AvisoSinConexion />
        <Outlet />
      </main>
      {/* Si se enfoca con el teclado mientras está escondido, vuelve a aparecer. */}
      <button type="button" onClick={() => abrir()} onFocus={mostrar} aria-label="Nuevo movimiento" data-oculto={oculto || undefined}
        className="press fixed right-4 bottom-[92px] z-20 flex transition-[transform,opacity] duration-200 data-[oculto]:pointer-events-none data-[oculto]:translate-y-[150%] data-[oculto]:opacity-0 motion-reduce:transition-none size-14 cursor-pointer items-center justify-center rounded-2xl border-0 bg-primary text-on-primary shadow-[0_8px_24px_rgba(0,0,0,.35)] hover:bg-primary-hover md:hidden">
        <Icon name="mas" size={24} strokeWidth={2.4} />
      </button>
      <BarraInferior />
      <AvisoVersionNueva />
      {nativa && <><AvisosLocales /><Bloqueo /></>}
    </div>
  );
}
