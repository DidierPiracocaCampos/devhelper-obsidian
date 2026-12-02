import { describe, it, expect } from "vitest";
import {
  DEFAULT_SETTINGS,
  applySettingsEdit,
  mergePluginSettings,
  normalizePropertyName,
  normalizeVaultFolderPath,
  type PluginSettings,
} from "../src/settings";

describe("settings", () => {
  describe("usesDefaultFolders", () => {
    it("exposes Projects and Plantillas as the default folder names", () => {
      const defaults: PluginSettings = DEFAULT_SETTINGS;

      expect(defaults.projectsFolder).toBe("Projects");
      expect(defaults.templatesFolder).toBe("Plantillas");
    });
  });

  describe("usesDefaultCalendarFolders", () => {
    it("exposes Calendario and Plantillas/Calendario as the default calendar folders", () => {
      const defaults: PluginSettings = DEFAULT_SETTINGS;

      expect(defaults.calendarFolder).toBe("Calendario");
      expect(defaults.calendarTemplatesFolder).toBe("Plantillas/Calendario");
    });

    it("normalizes a user-supplied calendar folder path", () => {
      expect(normalizeVaultFolderPath("  Calendario/ ", "Calendario")).toBe("Calendario");
      expect(normalizeVaultFolderPath(" Calendario//_templates ", "Calendario/_templates")).toBe(
        "Calendario/_templates",
      );
    });
  });

  describe("defaultsCredentialLock", () => {
    it("locks credentials after 15 minutes with no key material by default", () => {
      const defaults: PluginSettings = DEFAULT_SETTINGS;

      expect(defaults.credentialLockTimeoutMinutes).toBe(15);
      expect(defaults.credSaltB64).toBeUndefined();
      expect(defaults.credVerifier).toBeUndefined();
    });
  });

  describe("mergePluginSettings", () => {
    it("returns a copy of the defaults when nothing is stored", () => {
      const merged = mergePluginSettings(DEFAULT_SETTINGS, undefined);

      expect(merged).toEqual(DEFAULT_SETTINGS);
      expect(merged).not.toBe(DEFAULT_SETTINGS);
    });

    it("round-trips the credential timeout and key material untouched", () => {
      // Regression: the settings tab used to rebuild only the two folder
      // paths, so opening it and touching any field wiped the salt,
      // verifier and timeout from data.json on the next save.
      const stored: PluginSettings = {
        ...DEFAULT_SETTINGS,
        calendarFolder: "  Agenda personal/ ",
        calendarTemplatesFolder: "Plantillas//Calendario",
        credentialLockTimeoutMinutes: 30,
        credSaltB64: "c2FsdA==",
        credVerifier: "dmVyaWZpZXI=",
      };

      const merged = mergePluginSettings(DEFAULT_SETTINGS, stored);

      // Nuevas keys de calendario: se normalizan y sobreviven al merge
      // junto al material clave, sin que la pestaña de ajustes las edite.
      expect(merged.calendarFolder).toBe("Agenda personal");
      expect(merged.calendarTemplatesFolder).toBe("Plantillas/Calendario");
      expect(merged.credentialLockTimeoutMinutes).toBe(30);
      expect(merged.credSaltB64).toBe("c2FsdA==");
      expect(merged.credVerifier).toBe("dmVyaWZpZXI=");
      // A second merge (read → save → read) keeps everything.
      expect(mergePluginSettings(DEFAULT_SETTINGS, merged)).toEqual(merged);
    });

    it("normalizes folders but preserves key material", () => {
      const merged = mergePluginSettings(DEFAULT_SETTINGS, {
        projectsFolder: "  Areas//Web  ",
        templatesFolder: "/absoluta",
        calendarFolder: "  Agenda/ ",
        calendarTemplatesFolder: "/absoluta",
        credSaltB64: "c2FsdA==",
        credVerifier: "dmVyaWZpZXI=",
      });

      expect(merged.projectsFolder).toBe("Areas/Web");
      expect(merged.templatesFolder).toBe(DEFAULT_SETTINGS.templatesFolder);
      expect(merged.calendarFolder).toBe("Agenda");
      expect(merged.calendarTemplatesFolder).toBe(DEFAULT_SETTINGS.calendarTemplatesFolder);
      expect(merged.credSaltB64).toBe("c2FsdA==");
      expect(merged.credVerifier).toBe("dmVyaWZpZXI=");
      expect(merged.credentialLockTimeoutMinutes).toBe(
        DEFAULT_SETTINGS.credentialLockTimeoutMinutes,
      );
    });
  });

  describe("buttons settings", () => {
    it("has defaults", () => {
      expect(DEFAULT_SETTINGS.buttonsFolder).toBe("Botones");
      expect(DEFAULT_SETTINGS.allowButtonScripts).toBe(false);
    });

    it("normalizes buttonsFolder", () => {
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { buttonsFolder: " Mis/Botones/ " }).buttonsFolder,
      ).toBe("Mis/Botones");
      expect(mergePluginSettings(DEFAULT_SETTINGS, { buttonsFolder: "../x" }).buttonsFolder).toBe(
        "Botones",
      );
    });

    it("rejects buttonsFolder inside projectsFolder (case-insensitive)", () => {
      const base = { projectsFolder: "Projects" };
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { ...base, buttonsFolder: "Projects/Botones" })
          .buttonsFolder,
      ).toBe("Botones");
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { ...base, buttonsFolder: "Projects" }).buttonsFolder,
      ).toBe("Botones");
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { ...base, buttonsFolder: "projects/x" })
          .buttonsFolder,
      ).toBe("Botones");
    });

    it("ignores non-string folder values without throwing", () => {
      const merged = mergePluginSettings(DEFAULT_SETTINGS, {
        projectsFolder: 42,
        buttonsFolder: null,
        templatesFolder: {},
      } as unknown as Partial<typeof DEFAULT_SETTINGS>);
      expect(merged.projectsFolder).toBe("Projects");
      expect(merged.buttonsFolder).toBe("Botones");
      expect(merged.templatesFolder).toBe("Plantillas");
    });

    it("uses a deterministic alternate when the default buttons folder also collides", () => {
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { projectsFolder: "Botones", buttonsFolder: "Botones" })
          .buttonsFolder,
      ).toBe("Botones de la barra");
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { templatesFolder: "Botones", buttonsFolder: "Botones/x" })
          .buttonsFolder,
      ).toBe("Botones de la barra");
    });

    it("rejects buttonsFolder equal to or inside templatesFolder", () => {
      const base = { templatesFolder: "Plantillas" };
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { ...base, buttonsFolder: "Plantillas" }).buttonsFolder,
      ).toBe("Botones");
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { ...base, buttonsFolder: "plantillas/b" }).buttonsFolder,
      ).toBe("Botones");
    });

    it("coerces allowButtonScripts strictly", () => {
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, {
          allowButtonScripts: "true" as unknown as boolean,
        }).allowButtonScripts,
      ).toBe(false);
      expect(
        mergePluginSettings(DEFAULT_SETTINGS, { allowButtonScripts: true }).allowButtonScripts,
      ).toBe(true);
    });

    it("keeps key material with allowButtonScripts", () => {
      const m = mergePluginSettings(DEFAULT_SETTINGS, {
        credSaltB64: "s",
        credVerifier: "v",
        allowButtonScripts: true,
      });
      expect(m.credSaltB64).toBe("s");
      expect(m.credVerifier).toBe("v");
      expect(m.allowButtonScripts).toBe(true);
    });
  });

  describe("normalizesFolderPath", () => {
    it("returns the fallback for an empty string", () => {
      expect(normalizeVaultFolderPath("", "Projects")).toBe("Projects");
    });

    it("returns the fallback for whitespace-only input", () => {
      expect(normalizeVaultFolderPath("   ", "Tasks")).toBe("Tasks");
    });

    it("trims surrounding whitespace from a valid folder name", () => {
      expect(normalizeVaultFolderPath("  Projects  ", "fallback")).toBe("Projects");
      expect(normalizeVaultFolderPath("  Tasks  ", "fallback")).toBe("Tasks");
    });
  });

  describe("backslashToSlash", () => {
    it("converts backslashes to forward slashes", () => {
      expect(normalizeVaultFolderPath("Projects\\Sub", "fallback")).toBe("Projects/Sub");
    });
  });

  describe("rejectsAbsolutePath", () => {
    it("returns the fallback for POSIX absolute paths", () => {
      expect(normalizeVaultFolderPath("/etc/Projects", "Tasks")).toBe("Tasks");
      expect(normalizeVaultFolderPath("/", "Tasks")).toBe("Tasks");
    });

    it("returns the fallback for Windows drive-letter paths", () => {
      expect(normalizeVaultFolderPath("C:\\Projects", "Tasks")).toBe("Tasks");
      expect(normalizeVaultFolderPath("D:/Projects", "Tasks")).toBe("Tasks");
    });
  });

  describe("rejectsParentTraversal", () => {
    it("returns the fallback for parent traversal segments", () => {
      expect(normalizeVaultFolderPath("..", "Tasks")).toBe("Tasks");
      expect(normalizeVaultFolderPath("../Projects", "Tasks")).toBe("Tasks");
      expect(normalizeVaultFolderPath("Projects/../etc", "Tasks")).toBe("Tasks");
      expect(normalizeVaultFolderPath("Projects/..", "Tasks")).toBe("Tasks");
    });
  });

  describe("collapsesSlashes", () => {
    it("collapses runs of forward slashes into one", () => {
      expect(normalizeVaultFolderPath("Projects//Sub///Inner", "fallback")).toBe(
        "Projects/Sub/Inner",
      );
    });

    it("collapses mixed backslashes and forward slashes", () => {
      expect(normalizeVaultFolderPath("Projects\\\\Sub//Inner", "fallback")).toBe(
        "Projects/Sub/Inner",
      );
    });
  });

  describe("applySettingsEdit", () => {
    it("takes key material from current settings, not the stale snapshot", () => {
      const stale = { ...DEFAULT_SETTINGS, calendarFolder: "Cal" };
      const current = { ...DEFAULT_SETTINGS, credSaltB64: "SAL", credVerifier: "VER" };
      const out = applySettingsEdit(DEFAULT_SETTINGS, current, stale);
      expect(out.credSaltB64).toBe("SAL");
      expect(out.credVerifier).toBe("VER");
      expect(out.calendarFolder).toBe("Cal");
    });

    it("respects a cleared master (current has no key material)", () => {
      const stale = { ...DEFAULT_SETTINGS, credSaltB64: "OLD", credVerifier: "OLD" };
      const out = applySettingsEdit(DEFAULT_SETTINGS, DEFAULT_SETTINGS, stale);
      expect(out.credSaltB64).toBeUndefined();
      expect(out.credVerifier).toBeUndefined();
    });
  });
});

describe("repoPathProperty", () => {
  it("por defecto es «path»", () => {
    expect(DEFAULT_SETTINGS.repoPathProperty).toBe("path");
    expect(mergePluginSettings(DEFAULT_SETTINGS, {}).repoPathProperty).toBe("path");
  });

  it("conserva un nombre propio recortado", () => {
    expect(
      mergePluginSettings(DEFAULT_SETTINGS, { repoPathProperty: "  repo " }).repoPathProperty,
    ).toBe("repo");
  });

  it("rechaza vacíos, caracteres de YAML y propiedades reservadas", () => {
    for (const bad of ["", "   ", "a:b", "#x", "a\nb", "type", "status", "favorite", 42]) {
      expect(normalizePropertyName(bad, "path")).toBe("path");
    }
    expect(normalizePropertyName("ruta-repo", "path")).toBe("ruta-repo");
  });
});
