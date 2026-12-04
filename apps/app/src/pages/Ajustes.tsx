import { Cabecera } from "../components/Cabecera.tsx";
import { Icon } from "../components/Icon.tsx";
import { Pagina } from "../components/Pagina.tsx";
import { useTema, type Tema } from "../lib/theme.ts";
import { DobleFactor, SesionAjustes } from "./Seguridad.tsx";
import { Link } from "react-router";
import { useCalculo, useFuente } from "../lib/calculo.ts";
import { useDatos } from "../lib/datos.tsx";
import { useAviso } from "../lib/aviso.tsx";

const OPCIONES: { valor: Tema; nombre: string; ayuda: string; vista: [string, string] }[] = [
  { valor: "automatico", nombre: "Automático", ayuda: "Sigue el ajuste de tu celular o computadora: claro de día y oscuro de noche, si así lo tienes configurado.", vista: ["#e8edea", "#0b0f0e"] },
  { valor: "claro", nombre: "Claro", ayuda: "Siempre claro, sin importar el ajuste del dispositivo.", vista: ["#e8edea", "#e8edea"] },
  { valor: "oscuro", nombre: "Oscuro", ayuda: "Siempre oscuro, sin importar el ajuste del dispositivo.", vista: ["#0b0f0e", "#0b0f0e"] },
];

/** Activar o desactivar el módulo de tarjetas (D8): solo cambia la interfaz; nada se borra. */
function ModuloTarjetas() {
  const calculo = useCalculo();
  const { fuente, userId } = useFuente();
  const { cambio } = useDatos();
  const avisar = useAviso();
  const activo = calculo?.input.cardsEnabled ?? false;
  const cambiar = async () => {
    if (!fuente || !userId) return;
    await fuente.upsert("settings", userId, { cards_enabled: !activo });
    cambio();
    avisar({ texto: activo ? "Tarjetas ocultas" : "Tarjetas activadas", detalle: activo ? "Tus tarjetas y deudas siguen contando." : "",
      deshacer: async () => { await fuente.upsert("settings", userId, { cards_enabled: activo }); cambio(); } });
  };
  return (
    <div className="rise flex max-w-xl flex-col gap-3">
      <h2 className="m-0 text-base font-semibold">Módulos</h2>
      <button type="button" role="switch" aria-checked={activo} onClick={() => void cambiar()}
        className="press flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-card border border-border bg-card px-4 py-3 text-left text-text">
        <span className="flex flex-col"><span className="text-sm font-medium">Tarjetas de crédito</span>
          <span className="text-xs text-muted">{activo ? "Visible en el menú y en el formulario de gastos." : "Oculto. Si tienes deudas de tarjeta, siguen apartadas en lo que puedes gastar."}</span></span>
        <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${activo ? "bg-primary" : "bg-border-strong"}`}><span className={`size-5 rounded-full bg-white transition-transform ${activo ? "translate-x-5" : ""}`} /></span>
      </button>
    </div>
  );
}

export function Ajustes() {
  const [tema, elegir] = useTema();
  const tarjetas = useCalculo()?.input.cardsEnabled ?? false;
  const actual = OPCIONES.find((o) => o.valor === tema) ?? OPCIONES[0]!;
  return (
    <Pagina>
      <Cabecera titulo="Ajustes" />
      <nav aria-label="Más secciones" className="rise grid max-w-xl grid-cols-2 gap-2.5 md:hidden">
        <Link to="/cuentas" className="press flex min-h-14 items-center gap-3 rounded-card border border-border bg-card px-4 text-sm font-medium text-text">
          <Icon name="cuentas" className="text-muted" />Cuentas
        </Link>
        {tarjetas && <Link to="/tarjetas" className="press flex min-h-14 items-center gap-3 rounded-card border border-border bg-card px-4 text-sm font-medium text-text">
          <Icon name="tarjetas" className="text-muted" />Tarjetas
        </Link>}
        <Link to="/prestamos" className="press flex min-h-14 items-center gap-3 rounded-card border border-border bg-card px-4 text-sm font-medium text-text">
          <Icon name="billetera" className="text-muted" />Préstamos
        </Link>
      </nav>
      <fieldset className="rise m-0 flex max-w-xl flex-col gap-3 border-0 p-0">
        <legend className="mb-3 p-0 text-base font-semibold">Apariencia</legend>
        <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-2.5">
          {OPCIONES.map((o) => {
            const activo = o.valor === tema;
            return (
              <button key={o.valor} type="button" role="radio" aria-checked={activo} onClick={() => elegir(o.valor)}
                className={`press flex cursor-pointer flex-col gap-2.5 rounded-card bg-card p-2 pb-2.5 text-left text-text ${activo ? "border-2 border-income" : "m-px border border-border hover:border-border-strong"}`}>
                <span aria-hidden="true" className="h-16 rounded-control border border-border"
                  style={{ background: `linear-gradient(90deg, ${o.vista[0]} 50%, ${o.vista[1]} 50%)` }} />
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <span className={`size-3.5 rounded-full ${activo ? "border-4 border-income" : "border-[1.5px] border-muted"}`} />
                  {o.nombre}
                </span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="m-0 text-sm text-muted">{actual.ayuda}</p>
        <div className="flex items-start gap-3 rounded-card border border-border bg-card px-4 py-3.5 text-sm">
          <Icon name="sol" className="mt-0.5 shrink-0 text-warning" />
          <div><strong className="font-semibold">¿Estás afuera con mucho sol?</strong><div className="text-muted">El tema claro se lee mejor con reflejos en la pantalla.</div></div>
        </div>
      </fieldset>
      <ModuloTarjetas />
      <div className="rise flex max-w-xl flex-col gap-3">
        <h2 className="m-0 text-base font-semibold">Seguridad y cuenta</h2>
        <DobleFactor />
        <SesionAjustes />
      </div>
    </Pagina>
  );
}
