import { setIcon } from "obsidian";
import { PIXEL_COLS, PIXEL_ROWS, pixelGlyph } from "../../domain/pixelFont";
import {
  cpuPercent,
  formatUptime,
  litBlocks,
  ramPercent,
  snapshotCpu,
  type CpuSnapshot,
  type CpuTimes,
} from "../../domain/systemStats";

/** Subconjunto de `os` de Node que usa el widget (sólo escritorio). */
export interface SystemSource {
  cpus(): Array<{ times: CpuTimes }>;
  totalmem(): number;
  freemem(): number;
  /** Segundos desde que arrancó el sistema. */
  uptime(): number;
}

/** Una fila de bloques: los `BLOCKS` segmentos y el valor numérico. */
interface BlockBar {
  blocks: HTMLElement[];
  value: HTMLElement;
}

const BLOCKS = 20;

/** Lee la rama git actual de una carpeta (`null` si no es un repo). */
export type BranchReader = (dir: string) => Promise<string | null>;

/** Cada cuánto se vuelve a leer `.git/HEAD` (un `checkout` no avisa al vault). */
const BRANCH_POLL_MS = 5000;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
}

// Paleta del theme DevHelper: texto, verde, azul y texto atenuado.
const COLORS = ["#e8e8e8", "oklch(55% 0.22 145)", "oklch(70% 0.2 265)", "#8a8a88"];
const LINK_DISTANCE = 48;
/** Una partícula cada ~650px² de tarjeta, con tope para no castigar la CPU. */
const AREA_PER_PARTICLE = 650;
const MAX_PARTICLES = 140;

/**
 * «Centro de datos» del rail: constelación animada en canvas + hora +
 * chips CPU / RAM / notas.
 *
 * Se crea UNA vez por vista y se re-adjunta en cada `refresh()` (que vacía
 * `contentEl`), así la animación no se reinicia al editar notas.
 */
export class DataCenterWidget {
  readonly el: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly timeEl: HTMLElement;
  /** Píxeles de cada cifra (H H M M S S) y el carácter que muestran. */
  private readonly glyphCells: HTMLElement[][] = [];
  private readonly glyphChars: string[] = [];
  private cpuBar: BlockBar | null = null;
  private ramBar: BlockBar | null = null;
  private uptimeEl: HTMLElement | null = null;
  private readonly notesEl: HTMLElement;

  private particles: Particle[] = [];
  private agitation = 1;
  private rafId: number | null = null;
  private clockTimer: number | null = null;
  private statsTimer: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private prevCpu: CpuSnapshot | null = null;
  private readonly reducedMotion: boolean;
  private readonly branchEl: HTMLElement;
  private readonly branchNameEl: HTMLElement;
  private repoDir: string | null = null;
  private branchTimer: number | null = null;

  constructor(
    private readonly system: SystemSource | null,
    private readonly readBranch: BranchReader | null = null,
  ) {
    this.reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    this.el = createDiv({ cls: "devhelper-datacenter" });
    this.canvas = this.el.createEl("canvas", {
      cls: "devhelper-datacenter-canvas",
      attr: { "aria-hidden": "true" },
    });
    this.ctx = this.canvas.getContext("2d");
    this.el.createDiv({ cls: "devhelper-datacenter-scrim" });
    this.el.createDiv({
      cls: "devhelper-datacenter-scrim devhelper-datacenter-scrim--bottom",
    });

    const over = this.el.createDiv({ cls: "devhelper-datacenter-over" });
    const top = over.createDiv({ cls: "devhelper-datacenter-top" });
    // Reloj de píxeles: HH:MM grande + segundos pequeños, sin fecha (el
    // mini-calendario de arriba ya la muestra).
    // Visor HUD: cuatro esquinas alrededor del reloj (estáticas).
    const frame = top.createDiv({ cls: "devhelper-datacenter-frame" });
    for (const corner of ["tl", "tr", "bl", "br"]) {
      frame.createSpan({
        cls: `devhelper-datacenter-corner devhelper-datacenter-corner--${corner}`,
        attr: { "aria-hidden": "true" },
      });
    }
    this.timeEl = frame.createDiv({
      cls: "devhelper-datacenter-time",
      attr: { role: "img" },
    });
    for (let i = 0; i < 6; i++) {
      if (i === 2) {
        const colon = this.timeEl.createDiv({
          cls: "devhelper-datacenter-pixcolon",
          attr: { "aria-hidden": "true" },
        });
        for (let r = 0; r < PIXEL_ROWS; r++) {
          colon.createSpan({ cls: r === 1 || r === 4 ? "is-on" : "" });
        }
      }
      const glyph = this.timeEl.createDiv({
        cls: i >= 4
          ? "devhelper-datacenter-pixglyph devhelper-datacenter-pixglyph--sec"
          : "devhelper-datacenter-pixglyph",
        attr: { "aria-hidden": "true" },
      });
      const cells: HTMLElement[] = [];
      for (let p = 0; p < PIXEL_ROWS * PIXEL_COLS; p++) cells.push(glyph.createSpan());
      this.glyphCells.push(cells);
    }
    this.branchEl = top.createDiv({ cls: "devhelper-datacenter-branch" });
    const branchIcon = this.branchEl.createSpan({
      cls: "devhelper-datacenter-branch-icon",
      attr: { "aria-hidden": "true" },
    });
    setIcon(branchIcon, "git-branch");
    this.branchNameEl = this.branchEl.createSpan();
    this.branchEl.hide();

    // Barras de bloques CPU / RAM (sólo escritorio).
    if (system) {
      const rows = over.createDiv({ cls: "devhelper-datacenter-rows" });
      this.cpuBar = this.blockRow(rows, "cpu", "CPU");
      this.ramBar = this.blockRow(rows, "ram", "RAM");
    }

    // Pie: tiempo encendido (escritorio) + notas.
    const foot = over.createDiv({ cls: "devhelper-datacenter-foot" });
    if (system) {
      const up = foot.createSpan();
      up.appendText("UPTIME ");
      this.uptimeEl = up.createEl("b", { text: "–" });
    }
    const notes = foot.createSpan({ cls: "devhelper-datacenter-foot-notes" });
    this.notesEl = notes.createEl("b", { text: "0" });
    notes.appendText(" NOTAS");

    this.tickClock();
    this.clockTimer = window.setInterval(() => this.tickClock(), 1000);
    if (system) {
      this.sampleSystem();
      this.statsTimer = window.setInterval(() => this.sampleSystem(), 2000);
    }

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.el);
    this.loop();
  }

  private blockRow(parent: HTMLElement, kind: string, label: string): BlockBar {
    const row = parent.createDiv({ cls: "devhelper-datacenter-row" });
    row.createSpan({ text: label });
    const bar = row.createDiv({
      cls: `devhelper-datacenter-blocks devhelper-datacenter-blocks--${kind}`,
      attr: { "aria-hidden": "true" },
    });
    const blocks: HTMLElement[] = [];
    for (let i = 0; i < BLOCKS; i++) blocks.push(bar.createSpan());
    const value = row.createEl("b", { text: "–" });
    return { blocks, value };
  }

  private setBar(bar: BlockBar | null, pct: number): void {
    if (!bar) return;
    const lit = litBlocks(pct, BLOCKS);
    bar.blocks.forEach((b, i) => b.toggleClass("is-on", i < lit));
    bar.value.setText(`${pct}%`);
  }

  setNoteCount(count: number): void {
    this.notesEl.setText(String(count));
  }

  /**
   * Carpeta del repo del proyecto seleccionado (prop `path` del hub) o
   * `null` en «Todos» / proyecto sin `path`. Sólo relee si cambia.
   */
  setRepoDir(dir: string | null): void {
    const next = this.readBranch ? dir : null;
    if (next === this.repoDir) return;
    this.repoDir = next;
    if (this.branchTimer !== null) window.clearInterval(this.branchTimer);
    this.branchTimer = null;
    if (next === null) {
      this.showBranch(null);
      return;
    }
    void this.pollBranch();
    this.branchTimer = window.setInterval(() => void this.pollBranch(), BRANCH_POLL_MS);
  }

  private async pollBranch(): Promise<void> {
    const dir = this.repoDir;
    if (dir === null || !this.readBranch) return;
    let branch: string | null = null;
    try {
      branch = await this.readBranch(dir);
    } catch {
      branch = null;
    }
    // La selección pudo cambiar mientras se leía el disco.
    if (dir === this.repoDir) this.showBranch(branch);
  }

  private showBranch(branch: string | null): void {
    if (branch === null) {
      this.branchEl.hide();
      return;
    }
    this.branchNameEl.setText(branch);
    this.branchEl.setAttr("title", `Rama git: ${branch}`);
    this.branchEl.show();
  }

  private tickClock(): void {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const hhmm = `${pad(d.getHours())}${pad(d.getMinutes())}`;
    const digits = `${hhmm}${pad(d.getSeconds())}`;
    for (let i = 0; i < digits.length; i++) {
      const ch = digits[i];
      if (this.glyphChars[i] === ch) continue;
      this.glyphChars[i] = ch;
      const on = pixelGlyph(ch);
      this.glyphCells[i].forEach((cell, p) => cell.toggleClass("is-on", on[p]));
    }
    this.timeEl.setAttr("aria-label", `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`);
  }

  private sampleSystem(): void {
    if (!this.system) return;
    try {
      const snap = snapshotCpu(this.system.cpus());
      if (this.prevCpu) {
        const cpu = cpuPercent(this.prevCpu, snap);
        this.setBar(this.cpuBar, cpu);
        this.agitation = 0.6 + cpu / 30;
      }
      this.prevCpu = snap;
      this.setBar(this.ramBar, ramPercent(this.system.totalmem(), this.system.freemem()));
      this.uptimeEl?.setText(formatUptime(this.system.uptime()));
    } catch (err) {
      console.error("DevHelper: no se pudo leer el sistema", err);
    }
  }

  private resize(): void {
    const rect = this.el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);

    const target = Math.min(
      MAX_PARTICLES,
      Math.max(20, Math.round((rect.width * rect.height) / AREA_PER_PARTICLE)),
    );
    while (this.particles.length < target) {
      this.particles.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.0012,
        vy: (Math.random() - 0.5) * 0.0012,
        color: COLORS[this.particles.length % COLORS.length],
      });
    }
    this.particles.length = target;
    if (this.reducedMotion) this.draw(false);
  }

  private loop = (): void => {
    this.rafId = window.requestAnimationFrame(this.loop);
    // Pausa: pestaña oculta, hoja no visible o fuera del DOM.
    if (activeDocument.hidden || !this.el.isConnected || this.el.offsetParent === null) return;
    if (this.reducedMotion) return;
    this.draw(true);
  };

  private draw(move: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, W, H);
    // La velocidad se normaliza al ancho: tarjetas altas no van más rápido.
    const sx = 1;
    const sy = H > 0 ? W / H : 1;

    if (move) {
      for (const p of this.particles) {
        p.x += p.vx * this.agitation * sx;
        p.y += p.vy * this.agitation * sy;
        if (p.x < 0 || p.x > 1) p.vx *= -1;
        if (p.y < 0 || p.y > 1) p.vy *= -1;
      }
    }

    const maxD = LINK_DISTANCE * dpr;
    ctx.lineWidth = 0.6 * dpr;
    for (let i = 0; i < this.particles.length; i++) {
      const a = this.particles[i];
      for (let j = i + 1; j < this.particles.length; j++) {
        const b = this.particles[j];
        const dx = (a.x - b.x) * W;
        const dy = (a.y - b.y) * H;
        if (Math.abs(dx) > maxD || Math.abs(dy) > maxD) continue;
        const dist = Math.hypot(dx, dy);
        if (dist < maxD) {
          ctx.strokeStyle = `rgba(232,232,232,${((1 - dist / maxD) * 0.35).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.x * W, a.y * H);
          ctx.lineTo(b.x * W, b.y * H);
          ctx.stroke();
        }
      }
    }
    ctx.shadowBlur = 6 * dpr;
    for (const p of this.particles) {
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.beginPath();
      ctx.arc(p.x * W, p.y * H, 1.4 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  destroy(): void {
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.clockTimer !== null) window.clearInterval(this.clockTimer);
    if (this.statsTimer !== null) window.clearInterval(this.statsTimer);
    if (this.branchTimer !== null) window.clearInterval(this.branchTimer);
    this.branchTimer = null;
    this.resizeObserver?.disconnect();
    this.rafId = this.clockTimer = this.statsTimer = null;
    this.el.remove();
  }
}
