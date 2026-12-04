/**
 * Recoge las skills de IA de `src/skills/` como mapa ruta relativa →
 * contenido (separadores `/`, saltos normalizados a LF). Lo usan el plugin
 * de esbuild que genera el módulo virtual `virtual:devhelper-skills` y el
 * test que comprueba que todas las skills viajan dentro de `main.js`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const SKILLS_VIRTUAL_MODULE = "virtual:devhelper-skills";

/** @param {string} root  @returns {Record<string, string>} */
export function collectSkillFiles(root) {
  /** @type {Record<string, string>} */
  const files = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      if (name.startsWith(".")) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else {
        const rel = relative(root, full).split("\\").join("/");
        files[rel] = readFileSync(full, "utf8").replace(/\r\n/g, "\n");
      }
    }
  };
  walk(root);
  return files;
}

/**
 * Plugin de esbuild: resuelve `virtual:devhelper-skills` a un módulo que
 * exporta por defecto el mapa de ficheros de `root`. Registra cada fichero
 * como dependencia observada para que `npm run dev` re-genere al editarlas.
 * @param {string} root
 * @returns {import('esbuild').Plugin}
 */
export function skillsVirtualModule(root) {
  return {
    name: "devhelper-skills",
    setup(build) {
      build.onResolve({ filter: /^virtual:devhelper-skills$/ }, () => ({
        path: SKILLS_VIRTUAL_MODULE,
        namespace: "devhelper-skills",
      }));
      build.onLoad({ filter: /.*/, namespace: "devhelper-skills" }, () => {
        const files = collectSkillFiles(root);
        return {
          contents: `export default ${JSON.stringify(files)};`,
          loader: "js",
          watchFiles: Object.keys(files).map((rel) => join(root, rel)),
        };
      });
    },
  };
}
