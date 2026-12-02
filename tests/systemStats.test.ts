import { describe, expect, test } from "vitest";
import {
  cpuPercent,
  formatUptime,
  litBlocks,
  ramPercent,
  snapshotCpu,
} from "../src/domain/systemStats";

const core = (user: number, idle: number) => ({
  times: { user, nice: 0, sys: 0, idle, irq: 0 },
});

describe("cpu", () => {
  test("suma los núcleos y calcula el % ocupado entre instantáneas", () => {
    const a = snapshotCpu([core(100, 900), core(100, 900)]);
    const b = snapshotCpu([core(150, 950), core(130, 970)]);
    // ocupado: 80 de 200 → 40%
    expect(cpuPercent(a, b)).toBe(40);
  });

  test("sin tiempo transcurrido devuelve 0", () => {
    const a = snapshotCpu([core(10, 10)]);
    expect(cpuPercent(a, a)).toBe(0);
  });
});

describe("ramPercent", () => {
  test("porcentaje usado redondeado", () => {
    expect(ramPercent(16, 6.6)).toBe(59);
  });
  test("total inválido → 0", () => {
    expect(ramPercent(0, 0)).toBe(0);
  });
});

describe("litBlocks", () => {
  test("reparte el % en los bloques y acota", () => {
    expect(litBlocks(0, 20)).toBe(0);
    expect(litBlocks(59, 20)).toBe(12);
    expect(litBlocks(100, 20)).toBe(20);
    expect(litBlocks(150, 20)).toBe(20);
    expect(litBlocks(Number.NaN, 20)).toBe(0);
  });
});

describe("formatUptime", () => {
  test("minutos, horas y días", () => {
    expect(formatUptime(45 * 60)).toBe("45m");
    expect(formatUptime(4 * 3600 + 12 * 60 + 30)).toBe("4h 12m");
    expect(formatUptime(3 * 86400 + 2 * 3600)).toBe("3d 2h");
  });
  test("valores no válidos → 0m", () => {
    expect(formatUptime(-5)).toBe("0m");
    expect(formatUptime(Number.NaN)).toBe("0m");
  });
});
