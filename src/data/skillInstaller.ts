/**
 * Instala las skills de IA embebidas en `main.js` en la carpeta del plugin
 * (`<configDir>/plugins/devhelper-dashboard/skills/`). La tienda de Obsidian
 * sólo descarga `main.js`, `manifest.json` y `styles.css`, así que las skills
 * viajan dentro del bundle (módulo virtual `virtual:devhelper-skills`, que
 * genera esbuild desde `src/skills/`) y se escriben al cargar.
 *
 * Sin imports de Obsidian: recibe un adaptador mínimo con la forma de
 * `app.vault.adapter` (API del vault, no `fs`), testeable en memoria.
 */

/** Subconjunto de `DataAdapter` de Obsidian que usa el instalador. */
export interface SkillFileAdapter {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
  mkdir(path: string): Promise<void>;
}

export interface SkillInstallResult {
  /** Ficheros escritos (nuevos o con contenido distinto). */
  written: number;
  /** Ficheros que ya estaban al día. */
  unchanged: number;
}

/**
 * Escribe cada fichero de `files` (ruta relativa → contenido) bajo
 * `targetDir`, creando las carpetas que falten. Sólo escribe si el contenido
 * cambia, así que es barato en cada arranque y una actualización del plugin
 * refresca las skills. Nunca borra: los ficheros que el usuario añada a la
 * carpeta se conservan.
 */
export async function installSkills(
  adapter: SkillFileAdapter,
  targetDir: string,
  files: Readonly<Record<string, string>>,
): Promise<SkillInstallResult> {
  const result: SkillInstallResult = { written: 0, unchanged: 0 };
  const madeDirs = new Set<string>();

  const ensureDir = async (dir: string): Promise<void> => {
    if (dir === "" || madeDirs.has(dir)) return;
    const parent = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";
    await ensureDir(parent);
    if (!(await adapter.exists(dir))) await adapter.mkdir(dir);
    madeDirs.add(dir);
  };

  const base = targetDir.replace(/\/+$/, "");
  for (const relative of Object.keys(files).sort()) {
    const clean = relative.replace(/\\/g, "/").replace(/^\/+/, "");
    if (clean === "" || clean.split("/").includes("..")) continue;
    const path = `${base}/${clean}`;
    const content = files[relative];
    if ((await adapter.exists(path)) && (await adapter.read(path)) === content) {
      result.unchanged++;
      continue;
    }
    await ensureDir(path.slice(0, path.lastIndexOf("/")));
    await adapter.write(path, content);
    result.written++;
  }
  return result;
}
