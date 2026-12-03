import { EnConstruccion, Pagina } from "../components/Pagina.tsx";

export function Entrar() {
  return (
    <Pagina>
      <h1 className="m-0 text-2xl font-semibold">Entra a FINCAL</h1>
      <EnConstruccion fase="fase 4 (paso 4.3)" queMostrara="Inicio de sesión con correo o Google, verificación de seguridad y doble factor." />
    </Pagina>
  );
}
export function Registro() {
  return (
    <Pagina>
      <h1 className="m-0 text-2xl font-semibold">Crear cuenta</h1>
      <EnConstruccion fase="fase 4 (paso 4.3)" queMostrara="Registro con correo o Google, contraseña segura y aceptación de términos." />
    </Pagina>
  );
}
