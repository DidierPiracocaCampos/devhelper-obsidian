/**
 * Plugin settings and folder-path normalization helpers.
 *
 * This module is intentionally framework-free (no Obsidian imports) so the
 * normalization rules can be unit-tested under Vitest without a DOM.
 */

export interface PluginSettings {
  projectsFolder: string;
  templatesFolder: string;
  calendarFolder: string;
  calendarTemplatesFolder: string;
  credentialLockTimeoutMinutes: number;
  buttonsFolder: string;
  allowButtonScripts: boolean;
  /**
   * Propiedad del hub de proyecto con la carpeta del repo en disco (para
   * mostrar la rama git). Configurable porque cada usuario la llama a su
   * manera (`path`, `repo`, `ruta`…).
   */
  repoPathProperty: string;
  credSaltB64?: string;
  credVerifier?: string;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  projectsFolder: "Projects",
  templatesFolder: "Plantillas",
  calendarFolder: "Calendario",
  calendarTemplatesFolder: "Plantillas/Calendario",
  credentialLockTimeoutMinutes: 15,
  buttonsFolder: "Botones",
  allowButtonScripts: false,
  repoPathProperty: "path",
};

/** Propiedades que el plugin ya usa con otro significado en el hub. */
const RESERVED_PROPERTIES = new Set([
  "type",
  "status",
  "created",
  "tags",
  "description",
  "client",
  "favorite",
  "project",
  "isGeneral",
]);

/**
 * Normaliza el nombre de una propiedad de frontmatter escrito por el
 * usuario: recorta espacios; vacío, con `:`, `#` o saltos de línea, o una
 * propiedad reservada del plugin → `fallback`. Nunca lanza.
 */
export function normalizePropertyName(name: unknown, fallback: string): string {
  if (typeof name !== "string") return fallback;
  const trimmed = name.trim();
  if (trimmed.length === 0) return fallback;
  if (/[:#\r\n]/.test(trimmed)) return fallback;
  if (RESERVED_PROPERTIES.has(trimmed)) return fallback;
  return trimmed;
}

/**
 * Normalize a user-supplied folder path into a vault-relative path.
 *
 * Rules:
 * - `undefined`, empty, or whitespace-only input returns `fallback`.
 * - Surrounding whitespace and `/` characters are trimmed.
 * - Backslashes are converted to forward slashes.
 * - Runs of `/` are collapsed to a single `/`.
 * - Absolute paths (starting with `/` or matching a Windows drive letter such
 *   as `C:`) return `fallback`.
 * - Paths whose segments include `..` (parent traversal) return `fallback`.
 *
 * @param path The user-supplied path.
 * @param fallback The safe default to return when the input is unusable.
 */
export function normalizeVaultFolderPath(path: string, fallback: string): string {
  if (path === undefined || path === null) return fallback;
  if (typeof path !== "string") return fallback;

  const stripped = path.trim();
  if (stripped.length === 0) return fallback;

  const slashed = stripped.replace(/\\/g, "/");
  const deduped = slashed.replace(/\/+/g, "/");

  // Reject absolute paths BEFORE we trim the leading `/`, otherwise an
  // input like "/etc/Projects" would silently become "etc/Projects".
  if (isAbsolute(deduped)) return fallback;

  const trimmed = deduped.replace(/^\/+/, "").replace(/\/+$/, "");
  if (trimmed.length === 0) return fallback;
  if (hasParentTraversal(trimmed)) return fallback;

  return trimmed;
}

/**
 * Merge persisted settings over the defaults without losing fields the
 * settings tab does not edit.
 *
 * The tab only exposes the folder paths and the lock timeout, but
 * `data.json` also carries the credential key material (`credSaltB64` /
 * `credVerifier`). A naive `{...defaults, folders}` merge would drop the
 * key material, and the next `saveData` would wipe it from disk
 * (locking the user out of every credential). Spreading `stored` first
 * keeps timeout + key material; only the folder paths are re-normalized.
 */
export function mergePluginSettings(
  defaults: PluginSettings,
  stored: Partial<PluginSettings> | undefined,
): PluginSettings {
  const folder = (key: FolderKey): string => {
    const value: unknown = stored?.[key];
    return typeof value === "string"
      ? normalizeVaultFolderPath(value, defaults[key])
      : defaults[key];
  };
  const projectsFolder = folder("projectsFolder");
  const templatesFolder = folder("templatesFolder");
  let buttonsFolder = folder("buttonsFolder");
  // Una carpeta de botones dentro de projectsFolder se escanearía como
  // proyecto; dentro de templatesFolder, `boton.md` sería un botón vivo.
  const conflicts = (candidate: string): boolean =>
    isSameOrInside(candidate, projectsFolder) ||
    isSameOrInside(candidate, templatesFolder);
  if (conflicts(buttonsFolder)) {
    buttonsFolder = conflicts(defaults.buttonsFolder)
      ? ALTERNATE_BUTTONS_FOLDER
      : defaults.buttonsFolder;
  }
  return {
    ...defaults,
    ...stored,
    projectsFolder,
    buttonsFolder,
    allowButtonScripts: stored?.allowButtonScripts === true,
    repoPathProperty: normalizePropertyName(
      stored?.repoPathProperty,
      defaults.repoPathProperty,
    ),
    templatesFolder,
    calendarFolder: folder("calendarFolder"),
    calendarTemplatesFolder: folder("calendarTemplatesFolder"),
  };
}

type FolderKey =
  | "projectsFolder"
  | "templatesFolder"
  | "calendarFolder"
  | "calendarTemplatesFolder"
  | "buttonsFolder";

/** Fallback determinista cuando «Botones» también choca. */
const ALTERNATE_BUTTONS_FOLDER = "Botones de la barra";

function isSameOrInside(candidate: string, container: string): boolean {
  const c = candidate.toLowerCase();
  const p = container.toLowerCase();
  return c === p || c.startsWith(p + "/");
}

/**
 * Aplica una edición de la pestaña de ajustes sobre los ajustes ACTUALES del
 * plugin. El material clave de credenciales se toma siempre de `current`: la
 * pestaña edita una instantánea y, si mientras tanto el dashboard fijó o
 * limpió la maestra, guardar la instantánea lo restauraría obsoleto.
 */
export function applySettingsEdit(
  defaults: PluginSettings,
  current: Partial<PluginSettings> | undefined,
  edited: PluginSettings,
): PluginSettings {
  return mergePluginSettings(defaults, {
    ...edited,
    credSaltB64: current?.credSaltB64,
    credVerifier: current?.credVerifier,
  });
}

function splitSegments(value: string): string[] {
  return value.split("/");
}

function isAbsolute(value: string): boolean {
  // POSIX absolute path.
  if (value.startsWith("/")) return true;
  // Windows drive letter, e.g. "C:foo", "C:/foo", "C:\foo".
  if (/^[A-Za-z]:/.test(value)) return true;
  return false;
}

function hasParentTraversal(value: string): boolean {
  const segments = splitSegments(value);
  return segments.some((segment) => segment === "..");
}