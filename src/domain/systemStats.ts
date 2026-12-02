/**
 * Cálculo puro de uso de CPU/RAM para el «centro de datos» del rail.
 * Sin imports de Obsidian ni de Node: recibe instantáneas con la forma de
 * `os.cpus()` y números de `os.totalmem()` / `os.freemem()`.
 */

export interface CpuTimes {
  user: number;
  nice: number;
  sys: number;
  idle: number;
  irq: number;
}

export interface CpuSnapshot {
  idle: number;
  total: number;
}

/** Suma los tiempos de todos los núcleos en una sola instantánea. */
export function snapshotCpu(cpus: ReadonlyArray<{ times: CpuTimes }>): CpuSnapshot {
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

/** % de CPU ocupada entre dos instantáneas (0–100, entero). */
export function cpuPercent(prev: CpuSnapshot, next: CpuSnapshot): number {
  const total = next.total - prev.total;
  const idle = next.idle - prev.idle;
  if (!(total > 0)) return 0;
  const busy = 1 - idle / total;
  return Math.round(Math.min(1, Math.max(0, busy)) * 100);
}

/** Bloques encendidos de una barra de `total` segmentos para un %. */
export function litBlocks(pct: number, total: number): number {
  if (!Number.isFinite(pct) || total <= 0) return 0;
  return Math.round((Math.min(100, Math.max(0, pct)) / 100) * total);
}

/**
 * Tiempo encendido compacto: `45m`, `4h 12m`, `3d 2h`. Valores no válidos
 * o negativos → `0m` (nunca lanza).
 */
export function formatUptime(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** % de RAM usada (0–100, entero). */
export function ramPercent(total: number, free: number): number {
  if (!(total > 0)) return 0;
  return Math.round(Math.min(1, Math.max(0, 1 - free / total)) * 100);
}
