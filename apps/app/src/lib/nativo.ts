import { Capacitor } from "@capacitor/core";

/**
 * ¿Corre como app de Android o iOS (Capacitor)? Ahí la app ya vive en el teléfono: no hace falta
 * service worker ni invitar a instalarla.
 */
export const esNativa = (): boolean => Capacitor.isNativePlatform();
export const plataforma = (): "android" | "ios" | "web" => Capacitor.getPlatform() as "android" | "ios" | "web";
