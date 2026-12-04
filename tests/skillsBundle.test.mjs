/**
 * Las skills de IA viajan dentro de `main.js` (la tienda de Obsidian sólo
 * descarga main.js, manifest.json y styles.css). Este test construye un
 * bundle con el plugin real de esbuild y comprueba que lleva cada SKILL.md.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { expect, test } from "vitest";
import {
  collectSkillFiles,
  skillsVirtualModule,
} from "../scripts/skillsBundle.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skillsRoot = path.join(repoRoot, "src/skills");

test("collectSkillFiles recoge las 10 skills con rutas relativas y LF", () => {
  const files = collectSkillFiles(skillsRoot);
  const skillDocs = Object.keys(files).filter((k) => k.endsWith("/SKILL.md"));
  expect(skillDocs).toHaveLength(10);
  expect(skillDocs).toContain("devhelper-dashboard/SKILL.md");
  for (const [rel, content] of Object.entries(files)) {
    expect(rel).not.toMatch(/\\/);
    expect(content).not.toMatch(/\r\n/);
  }
});

test("el bundle embebe todas las skills vía virtual:devhelper-skills", async () => {
  const result = await build({
    stdin: {
      contents: 'import skills from "virtual:devhelper-skills"; export default skills;',
      resolveDir: repoRoot,
      loader: "js",
    },
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    plugins: [skillsVirtualModule(skillsRoot)],
    logLevel: "silent",
  });
  const code = result.outputFiles[0].text;
  const mod = { exports: {} };
  new Function("module", "exports", code)(mod, mod.exports);
  const embedded = mod.exports.default;
  expect(embedded).toEqual(collectSkillFiles(skillsRoot));
});
