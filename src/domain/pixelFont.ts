/**
 * Fuente de píxeles 4×6 para el reloj del «centro de datos» (puro).
 * Cada cifra son 6 filas de 4 bits; `1` = píxel encendido.
 */
export const PIXEL_COLS = 4;
export const PIXEL_ROWS = 6;

const GLYPHS: Record<string, readonly string[]> = {
  "0": ["1111", "1001", "1001", "1001", "1001", "1111"],
  "1": ["0010", "0110", "0010", "0010", "0010", "0111"],
  "2": ["1111", "0001", "1111", "1000", "1000", "1111"],
  "3": ["1111", "0001", "0111", "0001", "0001", "1111"],
  "4": ["1001", "1001", "1111", "0001", "0001", "0001"],
  "5": ["1111", "1000", "1111", "0001", "0001", "1111"],
  "6": ["1111", "1000", "1111", "1001", "1001", "1111"],
  "7": ["1111", "0001", "0010", "0100", "0100", "0100"],
  "8": ["1111", "1001", "1111", "1001", "1001", "1111"],
  "9": ["1111", "1001", "1111", "0001", "0001", "1111"],
};

/**
 * Píxeles de una cifra, fila a fila (24 booleanos). Un carácter que no es
 * cifra devuelve todo apagado (nunca lanza).
 */
export function pixelGlyph(char: string): boolean[] {
  const rows = GLYPHS[char];
  const out: boolean[] = [];
  for (let r = 0; r < PIXEL_ROWS; r++) {
    for (let c = 0; c < PIXEL_COLS; c++) {
      out.push(rows !== undefined && rows[r][c] === "1");
    }
  }
  return out;
}
