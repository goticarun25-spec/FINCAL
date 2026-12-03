/**
 * Reloj lógico híbrido (HLC) por dispositivo (sección 7, M3).
 *
 * Formato, igual que en el servidor: 15 dígitos de milisegundos, 5 de contador y el id del
 * dispositivo ("001764770400000:00003:telefono"). Dos HLC se comparan como texto.
 *
 * - Nunca retrocede: si la hora del dispositivo vuelve atrás, sigue desde el último valor.
 * - Al recibir datos del servidor avanza hasta el HLC más alto visto, así un dispositivo con la
 *   hora atrasada no pierde siempre los conflictos.
 * - No acepta saltos al futuro: un HLC remoto más de 5 minutos adelantado se ignora (el servidor
 *   ya los limita, ver hlc_clamp).
 */

export interface HlcState {
  readonly wall: number;
  readonly counter: number;
}

export const MAX_DRIFT_MS = 5 * 60 * 1000;
const MAX_COUNTER = 99_999;
const NODE_PATTERN = /^[0-9a-z-]{1,40}$/;
const HLC_PATTERN = /^(\d{15}):(\d{5}):([0-9a-z-]{1,40})$/;

export function formatHlc(wall: number, counter: number, node: string): string {
  return `${String(wall).padStart(15, "0")}:${String(counter).padStart(5, "0")}:${node}`;
}

export function parseHlc(value: string): { wall: number; counter: number; node: string } {
  const match = HLC_PATTERN.exec(value);
  if (!match) throw new RangeError(`HLC mal formado: ${value}`);
  return { wall: Number(match[1]), counter: Number(match[2]), node: match[3] as string };
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export class HybridLogicalClock {
  private wall: number;
  private counter: number;
  readonly node: string;
  private readonly now: () => number;

  constructor(node: string, now: () => number = Date.now, state: HlcState = { wall: 0, counter: 0 }) {
    this.node = node;
    this.now = now;
    if (!NODE_PATTERN.test(node)) throw new RangeError("El id del dispositivo debe ser [0-9a-z-], de 1 a 40 caracteres");
    this.wall = state.wall;
    this.counter = state.counter;
  }

  /** Estado a guardar junto con los datos, para que tras un reinicio el reloj no retroceda. */
  state(): HlcState {
    return { wall: this.wall, counter: this.counter };
  }

  /** Nuevo HLC para un cambio local. */
  tick(): string {
    const physical = this.now();
    if (physical > this.wall) {
      this.wall = physical;
      this.counter = 0;
    } else {
      this.bump();
    }
    return formatHlc(this.wall, this.counter, this.node);
  }

  /**
   * Avanza el reloj al ver un HLC remoto. Por defecto no sigue a un valor más de 5 minutos por
   * delante de la hora local. Los valores que llegan del servidor ya vienen limitados a la hora
   * del servidor (hlc_clamp), así que se aceptan con `trusted`: un dispositivo con la hora
   * atrasada se pone al día al sincronizar.
   */
  receive(remote: string, options: { trusted?: boolean } = {}): void {
    const { wall: remoteWall, counter: remoteCounter } = parseHlc(remote);
    const physical = this.now();
    if (!options.trusted && remoteWall > physical + MAX_DRIFT_MS) return; // no seguir a un reloj adelantado
    if (remoteWall > this.wall) {
      this.wall = remoteWall;
      this.counter = remoteCounter;
    } else if (remoteWall === this.wall && remoteCounter > this.counter) {
      this.counter = remoteCounter;
    }
  }

  private bump(): void {
    if (this.counter >= MAX_COUNTER) {
      this.wall += 1;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
  }
}
