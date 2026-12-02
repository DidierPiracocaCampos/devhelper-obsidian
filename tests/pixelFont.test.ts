import { describe, expect, test } from "vitest";
import { PIXEL_COLS, PIXEL_ROWS, pixelGlyph } from "../src/domain/pixelFont";

const render = (ch: string) => {
  const px = pixelGlyph(ch);
  const rows: string[] = [];
  for (let r = 0; r < PIXEL_ROWS; r++) {
    rows.push(px.slice(r * PIXEL_COLS, (r + 1) * PIXEL_COLS).map((b) => (b ? "#" : ".")).join(""));
  }
  return rows;
};

describe("pixelGlyph", () => {
  test("cada cifra tiene 4×6 píxeles", () => {
    for (const ch of "0123456789") expect(pixelGlyph(ch)).toHaveLength(24);
  });

  test("dibuja el 1 y el 4", () => {
    expect(render("1")).toEqual(["..#.", ".##.", "..#.", "..#.", "..#.", ".###"]);
    expect(render("4")).toEqual(["#..#", "#..#", "####", "...#", "...#", "...#"]);
  });

  test("todas las cifras son distintas", () => {
    const set = new Set("0123456789".split("").map((ch) => render(ch).join("/")));
    expect(set.size).toBe(10);
  });

  test("un carácter desconocido queda apagado", () => {
    expect(pixelGlyph(":").every((b) => !b)).toBe(true);
  });
});
