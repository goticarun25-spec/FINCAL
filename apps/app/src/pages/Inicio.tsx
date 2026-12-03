import { Cabecera } from "../components/Cabecera.tsx";
import { Icon } from "../components/Icon.tsx";
import { Pagina } from "../components/Pagina.tsx";

const hoy = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

export function Inicio() {
  return (
    <Pagina>
      <Cabecera titulo="Hola" subtitulo={hoy.charAt(0).toUpperCase() + hoy.slice(1)} />
      <section aria-labelledby="disp" className="rise flex flex-col gap-4 rounded-card border border-income/20 bg-hero p-6 text-[#f1f5f2] shadow-[0_0_20px_-6px_rgba(54,217,150,.12)] md:p-7">
        <div className="flex items-start gap-4">
          <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-[10px] border border-[#36d996]/20 bg-[#36d996]/10 text-[#36d996]">
            <Icon name="billetera" size={24} />
          </span>
          <div>
            <h2 id="disp" className="m-0 text-sm font-medium text-[#a9c2b6]">Puedes gastar hoy</h2>
            <div className="num text-[32px] font-semibold leading-tight text-[#4a5650] md:text-[40px]">S/ —</div>
          </div>
        </div>
        <p className="m-0 text-sm text-[#a9c2b6]">
          Cuando registres tu primera cuenta y tus pagos fijos, aquí verás cuánto puedes gastar sin poner en riesgo lo que ya debes pagar.
        </p>
      </section>
    </Pagina>
  );
}
