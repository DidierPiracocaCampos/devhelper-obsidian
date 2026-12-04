import { describe, expect, test } from "vitest";
import {
  chipPageTarget,
  easeFactor,
  SmoothHorizontalScroller,
  type ChipBox,
} from "../src/ui/chipScroll";

// Cinco chips de 100px con 10px de hueco: 0-100, 110-210, 220-320, 330-430, 440-540.
const chips: ChipBox[] = [0, 1, 2, 3, 4].map((i) => ({
  left: i * 110,
  right: i * 110 + 100,
}));
const base = { clientWidth: 300, maxScroll: 240, insetLeft: 0, insetRight: 56 };

describe("chipPageTarget", () => {
  test("next: pasa página y el último chip que entra queda entero", () => {
    // Visible 0..244: el chip 220-320 asoma cortado. Puede llegar hasta
    // dejarlo tras «‹» (220 - 24 = 196); cabe también el 330-430 entero, que
    // se alinea con el borde derecho (430 - 244 = 186): entran dos a la vez.
    expect(
      chipPageTarget(chips, { ...base, scrollLeft: 0, insetLeft: 24 }, "next"),
    ).toBe(186);
    // Siguiente clic (visible 210..430): entra el 440-540, fin de la fila.
    expect(
      chipPageTarget(chips, { ...base, scrollLeft: 186, insetLeft: 24 }, "next"),
    ).toBe(240);
  });

  test("next: con la fila más ancha entran más chips por clic", () => {
    const many: ChipBox[] = Array.from({ length: 12 }, (_, i) => ({
      left: i * 110,
      right: i * 110 + 100,
    }));
    const wide = { clientWidth: 600, maxScroll: 2000, insetLeft: 24, insetRight: 56 };
    // Visible 0..544: cortado el 440-540? no (entero); cortado el 550-650.
    // Límite 550 - 24 = 526; último que cabe: right - 544 ≤ 526 → 980.
    const t = chipPageTarget(many, { ...wide, scrollLeft: 0 }, "next");
    expect(t).toBe(980 - 544);
    // Entre el 550 y el 980 entran cuatro proyectos nuevos de golpe.
    const shown = many.filter((c) => c.left >= t + 24 && c.right <= t + 544);
    expect(shown.length).toBe(4);
  });

  test("prev: pasa página y el primer chip que entra queda entero", () => {
    // Visible 264..484 con «‹»: el 220-320 asoma cortado por la izquierda.
    // Puede bajar hasta dejarlo junto a «›» (320 - 244 = 76); el 110-210
    // también cabe entero junto a «‹» (110 - 24 = 86).
    expect(
      chipPageTarget(chips, { ...base, scrollLeft: 240, insetLeft: 24 }, "prev"),
    ).toBe(86);
    // Siguiente clic: el 0-100 vuelve y la fila llega al inicio.
    expect(
      chipPageTarget(chips, { ...base, scrollLeft: 86, insetLeft: 24 }, "prev"),
    ).toBe(0);
  });

  test("sin nada oculto no se mueve y siempre respeta los límites", () => {
    expect(chipPageTarget(chips, { ...base, scrollLeft: 240 }, "next")).toBe(240);
    expect(chipPageTarget(chips, { ...base, scrollLeft: 0 }, "prev")).toBe(0);
    expect(
      chipPageTarget(chips, { ...base, scrollLeft: 0, maxScroll: 50 }, "next"),
    ).toBe(50);
  });
});

describe("easeFactor", () => {
  test("independiente de la tasa de refresco", () => {
    const at60 = easeFactor(0.2, 1000 / 60);
    expect(at60).toBeCloseTo(0.2);
    // Dos frames a 120 Hz recorren lo mismo que uno a 60 Hz.
    const half = easeFactor(0.2, 1000 / 120);
    expect(1 - (1 - half) * (1 - half)).toBeCloseTo(at60);
  });
});

describe("SmoothHorizontalScroller", () => {
  function setup(reduce = false) {
    const el = { scrollLeft: 0, scrollWidth: 1000, clientWidth: 300 };
    const queue: ((t: number) => void)[] = [];
    let now = 0;
    const frames = {
      requestAnimationFrame: (cb: (t: number) => void) => queue.push(cb),
      cancelAnimationFrame: () => queue.splice(0),
    };
    const run = (n: number) => {
      for (let i = 0; i < n && queue.length; i++) {
        now += 1000 / 60;
        queue.shift()!(now);
      }
    };
    const s = new SmoothHorizontalScroller(el, frames, () => reduce);
    return { el, s, run };
  }

  test("llega al destino con ease-out y se detiene", () => {
    const { el, s, run } = setup();
    s.scrollTo(400);
    run(1);
    expect(el.scrollLeft).toBeGreaterThan(0);
    expect(el.scrollLeft).toBeLessThan(400);
    run(200);
    expect(el.scrollLeft).toBe(400);
    expect(s.animating).toBe(false);
  });

  test("la rueda acumula sobre el destino pendiente y respeta el máximo", () => {
    const { el, s, run } = setup();
    s.scrollBy(300);
    s.scrollBy(300);
    run(300);
    expect(el.scrollLeft).toBe(600);
    s.scrollBy(5000);
    run(300);
    expect(el.scrollLeft).toBe(700);
  });

  test("con movimiento reducido salta sin animar", () => {
    const { el, s } = setup(true);
    s.scrollTo(250);
    expect(el.scrollLeft).toBe(250);
    expect(s.animating).toBe(false);
  });
});
