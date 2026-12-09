/**
 * Fase 10.5 · Textos de la política de privacidad y de los términos de uso. Son el borrador que
 * revisará el abogado (Ley N.º 29733 y su reglamento): al cambiarlos, sube VERSION_TERMINOS en
 * config.ts para que cada persona los acepte de nuevo.
 */
export const RESPONSABLE = "Carlos Chavez, persona natural (Perú)";
/** Correo público de contacto. Vacío: se pide escribir desde «Reportar un problema». */
export const CORREO_CONTACTO = "fincal.appcarunder@gmail.com";
export const VERSION_LEGAL = "2026-12 (borrador)";
export const FECHA_LEGAL = "10 de diciembre de 2026";

export type Seccion = { id: string; titulo: string; parrafos: string[] };

const contacto = CORREO_CONTACTO
  ? `escribe a ${CORREO_CONTACTO} o usa Ajustes → Ayuda → Reportar un problema`
  : "usa Ajustes → Ayuda → Reportar un problema";

export const PRIVACIDAD: Seccion[] = [
  { id: "datos", titulo: "Qué datos guardamos", parrafos: [
    "Tu correo electrónico y, si lo eliges, tu nombre. Si entras con Google, recibimos solo tu correo y tu nombre de esa cuenta.",
    "Los datos financieros que tú registras: cuentas, movimientos, pagos fijos, tarjetas, préstamos, alertas y ajustes.",
    "Datos técnicos mínimos para que la app funcione y sea segura: fecha de tus sesiones, el registro de cambios para sincronizar tus dispositivos y, si activas los avisos, la dirección de avisos de tu navegador.",
    "Nunca pedimos números de tarjeta, códigos de seguridad, claves bancarias ni fotos de documentos.",
  ] },
  { id: "finalidad", titulo: "Para qué los usamos", parrafos: [
    "Solo para darte el servicio: calcular cuánto puedes gastar, mostrarte tu calendario y tus análisis, sincronizar tus dispositivos y enviarte los avisos que actives.",
    "No vendemos, alquilamos ni compartimos tus datos con fines comerciales o publicitarios. No hacemos perfiles para terceros.",
  ] },
  { id: "donde", titulo: "Dónde se guardan", parrafos: [
    "En Supabase, con servidores en São Paulo (Brasil), cifrados en tránsito y en reposo; y en tu propio dispositivo (en el teléfono, cifrados).",
    "Como los servidores están fuera del Perú, esto es una transferencia internacional de datos, que aceptas al usar FINCAL.",
  ] },
  { id: "tiempo", titulo: "Cuánto tiempo", parrafos: [
    "Mientras tu cuenta exista. Si la eliminas, tus datos se borran de inmediato de la base principal.",
    "Las copias de seguridad semanales están cifradas y se borran solas a los 30 días.",
  ] },
  { id: "derechos", titulo: "Tus derechos", parrafos: [
    "Puedes acceder, rectificar, cancelar y oponerte al uso de tus datos (derechos ARCO). En la app: descarga todos tus datos o elimina tu cuenta desde Ajustes → Privacidad, en cualquier momento.",
    `Para cualquier otra solicitud, ${contacto}. Respondemos en los plazos de la ley.`,
  ] },
  { id: "seguridad", titulo: "Seguridad", parrafos: [
    "Cada persona solo puede ver sus propios datos. Ofrecemos doble factor de autenticación y, en el teléfono, bloqueo con Face ID o huella.",
    "Si usas una computadora compartida, cierra sesión al terminar: así tus datos se borran de esa computadora.",
    "Si ocurriera un incidente que afecte tus datos, te avisaremos por correo y a la Autoridad Nacional de Protección de Datos Personales según la ley.",
  ] },
  { id: "proveedores", titulo: "Proveedores", parrafos: [
    "Supabase (base de datos e inicio de sesión), Cloudflare (sirve la app web y la verificación contra robots), Google (si entras con Google, y el envío de correos), GitHub (guarda las copias de seguridad cifradas) y los servicios de avisos de tu navegador o teléfono (Google, Apple o Mozilla), que solo reciben avisos cifrados.",
    "Si reportas un problema, el texto y, si lo eliges, datos técnicos sin montos ni nombres se guardan para revisarlo.",
  ] },
  { id: "cambios", titulo: "Cambios a esta política", parrafos: [
    "Si la cambiamos, publicaremos la nueva versión aquí y te pediremos aceptarla al abrir la app.",
  ] },
  { id: "menores", titulo: "Menores de edad", parrafos: [
    "FINCAL es para mayores de 18 años. No recogemos a sabiendas datos de menores.",
  ] },
  { id: "reclamos", titulo: "Cómo reclamar", parrafos: [
    `Responsable del banco de datos: ${RESPONSABLE}. Contacto: ${CORREO_CONTACTO}.`,
    "Si no quedas conforme con nuestra respuesta, puedes reclamar ante la Autoridad Nacional de Protección de Datos Personales del Ministerio de Justicia y Derechos Humanos.",
  ] },
];

export const TERMINOS: Seccion[] = [
  { id: "servicio", titulo: "Qué es FINCAL", parrafos: [
    "FINCAL es una herramienta gratuita para planificar tu dinero con los datos que tú registras. No es un banco, no mueve dinero y no da asesoría financiera, legal ni tributaria.",
  ] },
  { id: "cifras", titulo: "Las cifras son proyecciones", parrafos: [
    "Los saldos, el disponible, los intereses y las simulaciones se calculan con tus datos y pueden diferir de los de tu banco. Revísalos antes de tomar decisiones.",
  ] },
  { id: "cuenta", titulo: "Tu cuenta", parrafos: [
    "Debes ser mayor de 18 años. Eres responsable de la información que ingresas y de proteger el acceso a tu cuenta; te recomendamos activar el doble factor.",
  ] },
  { id: "uso", titulo: "Uso permitido", parrafos: [
    "No uses FINCAL para fines ilegales, para intentar acceder a datos de otras personas ni para sobrecargar el servicio.",
  ] },
  { id: "disponibilidad", titulo: "Disponibilidad", parrafos: [
    "Hacemos lo posible para que FINCAL funcione siempre, pero puede haber interrupciones. La app guarda tus datos en tu dispositivo para que puedas seguir usándola sin conexión.",
  ] },
  { id: "fin", titulo: "Fin del servicio", parrafos: [
    "Puedes eliminar tu cuenta cuando quieras. Si algún día FINCAL deja de funcionar, avisaremos con anticipación para que descargues tus datos.",
  ] },
  { id: "ley", titulo: "Ley aplicable", parrafos: [
    `Estos términos se rigen por las leyes del Perú. Responsable: ${RESPONSABLE}.`,
  ] },
];
