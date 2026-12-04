/**
 * Desplazamiento horizontal de la fila de favoritos: destino de las flechas
 * «‹ ›» (puro, testeable) y animación suavizada para rueda y flechas.
 * Sin imports de Obsidian.
 */

/** Ancho de cada flecha «‹ ›» (espejo de `.devhelper-chip-nav` en styles.css). */
export const CHIP_NAV_WIDTH = 24;

/** Caja de un chip en coordenadas del contenido desplazable (sin scroll). */
export interface ChipBox {
  left: number;
  right: number;
}

export interface ChipViewport {
  /** `scrollLeft` actual. */
  scrollLeft: number;
  /** `clientWidth` de la fila. */
  clientWidth: number;
  /** `scrollWidth - clientWidth`. */
  maxScroll: number;
  /** Ancho tapado a la izquierda por la flecha «‹» pegada (si se ve). */
  insetLeft: number;
  /** Ancho tapado a la derecha por «›» + «+» pegados. */
  insetRight: number;
}

/**
 * Destino de una flecha: pasa una «página». El chip que asomaba cortado por
 * ese lado queda entero junto a la flecha contraria y, detrás de él, entran
 * todos los que quepan; el último se alinea entero con el borde de la flecha
 * pulsada. Así cada clic muestra varios proyectos nuevos y ninguno cortado.
 * Si no queda nada oculto, devuelve el scroll actual. Siempre dentro de
 * `[0, maxScroll]`.
 */
export function chipPageTarget(
  chips: readonly ChipBox[],
  view: ChipViewport,
  dir: "prev" | "next",
): number {
  const clamp = (x: number): number =>
    Math.min(view.maxScroll, Math.max(0, Math.round(x)));
  const start = view.scrollLeft + view.insetLeft;
  const end = view.scrollLeft + view.clientWidth - view.insetRight;
  /** Ancho útil entre «‹» y «›» + «+». */
  const usable = view.clientWidth - view.insetRight;

  if (dir === "next") {
    const incoming = chips.find((c) => c.right > end + 1);
    if (incoming === undefined) return clamp(view.scrollLeft);
    // Como mucho hasta dejar `incoming` justo tras «‹»…
    const limit = incoming.left - view.insetLeft;
    // …y el último chip que entra se alinea entero con el borde derecho.
    let last = incoming;
    for (const c of chips) {
      if (c.left >= incoming.left && c.right - usable <= limit) last = c;
    }
    return clamp(last.right - usable);
  }

  let incoming: ChipBox | undefined;
  for (const c of chips) if (c.left < start - 1) incoming = c;
  if (incoming === undefined) return clamp(view.scrollLeft);
  // Como mucho hasta dejar `incoming` justo antes de «›»…
  const limit = incoming.right - usable;
  // …y el primer chip que entra se alinea entero con el borde izquierdo.
  let first = incoming;
  for (let i = chips.length - 1; i >= 0; i--) {
    const c = chips[i];
    if (c.right <= incoming.right && c.left - view.insetLeft >= limit) first = c;
  }
  return clamp(first.left - view.insetLeft);
}

/**
 * Factor de aproximación exponencial independiente de la tasa de refresco:
 * con `perFrame` a 60 Hz, un frame de `dtMs` recorre la misma fracción.
 */
export function easeFactor(perFrame: number, dtMs: number): number {
  const frames = Math.max(0, dtMs) / (1000 / 60);
  return 1 - Math.pow(1 - perFrame, frames);
}

interface ScrollHost {
  scrollLeft: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

interface FrameApi {
  requestAnimationFrame(cb: (t: number) => void): number;
  cancelAnimationFrame(id: number): void;
}

/**
 * Anima `scrollLeft` hacia un destino con ease-out exponencial. Varias
 * llamadas seguidas (rueda) acumulan sobre el destino pendiente en vez de
 * reiniciar desde la posición actual, así la rueda se siente continua.
 */
export class SmoothHorizontalScroller {
  private target = 0;
  private pos = 0;
  private frame = 0;
  private lastTime = 0;

  constructor(
    private readonly el: ScrollHost,
    private readonly frames: FrameApi,
    private readonly reduceMotion: () => boolean,
    private readonly perFrame = 0.2,
  ) {}

  private get max(): number {
    return Math.max(0, this.el.scrollWidth - this.el.clientWidth);
  }

  get animating(): boolean {
    return this.frame !== 0;
  }

  /** Destino de la animación en curso (o el último fijado). */
  get pendingTarget(): number {
    return this.target;
  }

  scrollTo(x: number): void {
    this.target = Math.min(this.max, Math.max(0, x));
    if (this.reduceMotion()) {
      this.stop();
      this.el.scrollLeft = this.target;
      return;
    }
    if (this.frame === 0) {
      this.pos = this.el.scrollLeft;
      this.lastTime = 0;
      this.frame = this.frames.requestAnimationFrame(this.tick);
    }
  }

  scrollBy(delta: number): void {
    const base = this.frame !== 0 ? this.target : this.el.scrollLeft;
    this.scrollTo(base + delta);
  }

  stop(): void {
    if (this.frame !== 0) this.frames.cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private readonly tick = (time: number): void => {
    const dt = this.lastTime === 0 ? 1000 / 60 : time - this.lastTime;
    this.lastTime = time;
    const remaining = this.target - this.pos;
    if (Math.abs(remaining) < 0.5) {
      this.el.scrollLeft = this.target;
      this.frame = 0;
      return;
    }
    this.pos += remaining * easeFactor(this.perFrame, dt);
    this.el.scrollLeft = this.pos;
    this.frame = this.frames.requestAnimationFrame(this.tick);
  };
}
