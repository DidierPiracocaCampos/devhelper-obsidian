import { describe, expect, test } from "vitest";
import { installSkills, type SkillFileAdapter } from "../src/data/skillInstaller";

/** Adaptador en memoria con la forma de `app.vault.adapter`. */
function memoryAdapter(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const dirs = new Set<string>();
  const writes: string[] = [];
  const adapter: SkillFileAdapter = {
    exists: async (p) => files.has(p) || dirs.has(p),
    read: async (p) => {
      const v = files.get(p);
      if (v === undefined) throw new Error(`no existe ${p}`);
      return v;
    },
    write: async (p, data) => {
      const parent = p.slice(0, p.lastIndexOf("/"));
      if (!dirs.has(parent)) throw new Error(`falta la carpeta ${parent}`);
      files.set(p, data);
      writes.push(p);
    },
    mkdir: async (p) => {
      dirs.add(p);
    },
  };
  return { adapter, files, dirs, writes };
}

const SKILLS = {
  "devhelper-dashboard/SKILL.md": "# núcleo",
  "devhelper-tasks/SKILL.md": "# tareas",
};
const TARGET = ".obsidian/plugins/devhelper-dashboard/skills";

describe("installSkills", () => {
  test("crea las carpetas y escribe cada skill", async () => {
    const m = memoryAdapter();
    const r = await installSkills(m.adapter, TARGET, SKILLS);
    expect(r).toEqual({ written: 2, unchanged: 0 });
    expect(m.files.get(`${TARGET}/devhelper-tasks/SKILL.md`)).toBe("# tareas");
    expect(m.dirs.has(".obsidian/plugins/devhelper-dashboard/skills/devhelper-dashboard")).toBe(true);
  });

  test("no reescribe lo que ya está al día y actualiza lo que cambió", async () => {
    const m = memoryAdapter({
      [`${TARGET}/devhelper-dashboard/SKILL.md`]: "# núcleo",
      [`${TARGET}/devhelper-tasks/SKILL.md`]: "# versión vieja",
    });
    for (const d of [".obsidian", ".obsidian/plugins", ".obsidian/plugins/devhelper-dashboard", TARGET, `${TARGET}/devhelper-tasks`])
      m.dirs.add(d);
    const r = await installSkills(m.adapter, TARGET, SKILLS);
    expect(r).toEqual({ written: 1, unchanged: 1 });
    expect(m.writes).toEqual([`${TARGET}/devhelper-tasks/SKILL.md`]);
    expect(m.files.get(`${TARGET}/devhelper-tasks/SKILL.md`)).toBe("# tareas");
  });

  test("conserva ficheros del usuario e ignora rutas con ..", async () => {
    const m = memoryAdapter({ [`${TARGET}/mia/SKILL.md`]: "propia" });
    const r = await installSkills(m.adapter, `${TARGET}/`, {
      ...SKILLS,
      "../fuera.md": "no",
    });
    expect(r.written).toBe(2);
    expect(m.files.get(`${TARGET}/mia/SKILL.md`)).toBe("propia");
    expect([...m.files.keys()].some((k) => k.includes("fuera"))).toBe(false);
  });
});
