/**
 * Interpreta el contenido de `.git/HEAD` (puro, nunca lanza).
 *  - `ref: refs/heads/feat/x` → `feat/x`
 *  - un SHA (HEAD separado)   → sus 7 primeros caracteres
 *  - cualquier otra cosa      → `null`
 */
export function parseGitHead(content: string): string | null {
  const text = content.trim();
  const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(text);
  if (ref) return ref[1].trim() || null;
  if (/^[0-9a-f]{40,64}$/i.test(text)) return text.slice(0, 7);
  return null;
}

/**
 * En worktrees y submódulos `.git` es un fichero `gitdir: <ruta>`.
 * Devuelve esa ruta o `null` si el contenido no tiene esa forma.
 */
export function parseGitDirFile(content: string): string | null {
  const m = /^gitdir:\s*(.+)$/m.exec(content.trim());
  return m ? m[1].trim() : null;
}
