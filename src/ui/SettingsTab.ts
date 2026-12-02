import {
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  setIcon,
  type SettingDefinitionItem,
} from "obsidian";
import type { PluginSettings } from "../settings";
import {
  applySettingsEdit,
  mergePluginSettings,
  normalizePropertyName,
  normalizeVaultFolderPath,
} from "../settings";
import type { CredentialSession } from "../data/CredentialSession";
import type { ToolbarButtonRepository } from "../data/ToolbarButtonRepository";

/**
 * Settings tab that exposes the vault folder paths the plugin reads
 * Markdown from. Persistence is delegated to the plugin's `loadData` /
 * `saveData` cycle, so `data.json` never stores project or task records.
 * Credential key material (`credSaltB64` / `credVerifier`) is never shown
 * nor edited here — only preserved through `mergePluginSettings`.
 */
/**
 * Lo que la pestaña necesita del plugin. Es una interfaz propia (y no
 * `Plugin`) porque `Plugin.settings` solo existe desde Obsidian 1.13 y el
 * plugin declara `minAppVersion` 1.9.0.
 */
export interface SettingsHost {
  settings: PluginSettings;
  credentialSession?: CredentialSession;
  saveData(data: unknown): Promise<void>;
  buttonRepository: ToolbarButtonRepository;
  openNote(path: string): void;
  refreshViews(): void;
}

type FolderKey =
  | "projectsFolder"
  | "templatesFolder"
  | "calendarFolder"
  | "calendarTemplatesFolder"
  | "buttonsFolder";

const FOLDER_FIELDS: ReadonlyArray<{ key: FolderKey; name: string; desc: string }> = [
  {
    key: "projectsFolder",
    name: "Projects folder",
    desc: "Vault-relative folder that stores project Markdown notes.",
  },
  {
    key: "templatesFolder",
    name: "Carpeta de plantillas",
    desc: "Carpeta del vault donde se siembran las plantillas. Por defecto «Plantillas».",
  },
  {
    key: "calendarFolder",
    name: "Carpeta de calendario",
    desc: "Carpeta del vault donde se guardan los eventos del calendario. Por defecto «Calendario».",
  },
  {
    key: "calendarTemplatesFolder",
    name: "Carpeta de plantillas de calendario",
    desc: "Carpeta del vault donde se siembran las plantillas de eventos. Por defecto «Plantillas/Calendario».",
  },
];

const TIMEOUT_NAME = "Bloqueo de credenciales (minutos)";
const TIMEOUT_DESC =
  "Minutos sin usar las credenciales antes de volver a pedir la contraseña maestra.";
const BUTTONS_HEADING = "Botones de la barra";
const BUTTONS_FOLDER_NAME = "Carpeta de botones";
const BUTTONS_FOLDER_DESC = "Carpeta del vault con las notas de botón. Por defecto «Botones».";
const ALLOW_SCRIPTS_NAME = "Permitir botones con código";
const ALLOW_SCRIPTS_DESC =
  "Ejecuta el JavaScript de las notas de botón con acceso completo al vault y, en escritorio, al sistema. Actívalo sólo si confías en esas notas.";
const BUTTON_LIST_NAME = "Botones detectados";
const BUTTON_LIST_DESC = "Activa o desactiva cada botón de la barra, o abre su nota.";
const CREATE_BUTTON_NAME = "Crear botón";
const REPO_PROP_NAME = "Propiedad con la carpeta del repo";
const REPO_PROP_DESC =
  "Propiedad de la nota de proyecto con la ruta del repositorio en disco; el dashboard muestra su rama git. Por defecto «path».";
const NEW_BUTTON_NAME = "Nuevo botón";
const NEW_BUTTON_DESC = "Crea una nota de botón a partir de la plantilla «boton.md».";

export class SettingsTab extends PluginSettingTab {
  private readonly host: SettingsHost;
  private readonly defaults: PluginSettings;
  /** Contenedor de la lista de botones detectados (se repinta al cambiar). */
  private buttonListEl: HTMLElement | null = null;

  constructor(plugin: Plugin, host: SettingsHost, defaults: PluginSettings) {
    super(plugin.app, plugin);
    this.host = host;
    this.defaults = defaults;
  }

  /**
   * API declarativa (Obsidian ≥ 1.13): hace que los ajustes aparezcan en la
   * búsqueda de ajustes. Todas las filas son `render` para conservar el
   * comportamiento propio (las carpetas sólo se guardan al confirmar, la
   * lista de botones se carga asíncrona); el nombre y la descripción de cada
   * definición son los que indexa la búsqueda.
   */
  getSettingDefinitions(): SettingDefinitionItem[] {
    const settings = this.readSettings();
    const folder = (key: FolderKey, name: string, desc: string, afterCommit?: () => Promise<void>) => ({
      name,
      desc,
      render: (setting: Setting) =>
        this.configureFolder(setting.setName(name).setDesc(desc), settings, key, afterCommit),
    });
    return [
      {
        type: "group",
        items: [
          ...FOLDER_FIELDS.map((f) => folder(f.key, f.name, f.desc)),
          {
            name: TIMEOUT_NAME,
            desc: TIMEOUT_DESC,
            aliases: ["contraseña", "credenciales", "timeout"],
            render: (setting: Setting) => this.configureTimeout(setting, settings),
          },
          {
            name: REPO_PROP_NAME,
            desc: REPO_PROP_DESC,
            aliases: ["git", "rama", "repositorio", "path"],
            render: (setting: Setting) => this.configureRepoProperty(setting, settings),
          },
        ],
      },
      {
        type: "group",
        heading: BUTTONS_HEADING,
        items: [
          folder("buttonsFolder", BUTTONS_FOLDER_NAME, BUTTONS_FOLDER_DESC, () =>
            this.refreshButtonList(),
          ),
          {
            name: ALLOW_SCRIPTS_NAME,
            desc: ALLOW_SCRIPTS_DESC,
            aliases: ["javascript", "scripts", "código"],
            render: (setting: Setting) => this.configureAllowScripts(setting, settings),
          },
          {
            name: BUTTON_LIST_NAME,
            desc: BUTTON_LIST_DESC,
            render: (setting: Setting) => this.mountButtonList(setting),
          },
          {
            name: NEW_BUTTON_NAME,
            desc: NEW_BUTTON_DESC,
            render: (setting: Setting) =>
              this.configureCreateButton(setting.setName(NEW_BUTTON_NAME).setDesc(NEW_BUTTON_DESC)),
          },
        ],
      },
    ];
  }

  /** Respaldo imperativo para Obsidian < 1.13 (minAppVersion 1.9.0). */
  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const settings = this.readSettings();

    for (const field of FOLDER_FIELDS) {
      this.configureFolder(
        new Setting(containerEl).setName(field.name).setDesc(field.desc),
        settings,
        field.key,
      );
    }
    this.configureTimeout(new Setting(containerEl), settings);
    this.configureRepoProperty(new Setting(containerEl), settings);

    new Setting(containerEl).setName(BUTTONS_HEADING).setHeading();
    this.configureFolder(
      new Setting(containerEl).setName(BUTTONS_FOLDER_NAME).setDesc(BUTTONS_FOLDER_DESC),
      settings,
      "buttonsFolder",
      () => this.refreshButtonList(),
    );
    this.configureAllowScripts(new Setting(containerEl), settings);
    this.mountButtonList(new Setting(containerEl));
    this.configureCreateButton(new Setting(containerEl));
  }

  private configureTimeout(setting: Setting, settings: PluginSettings): void {
    setting
      .setName(TIMEOUT_NAME)
      .setDesc(TIMEOUT_DESC)
      .addText((text) => {
        text.setValue(String(settings.credentialLockTimeoutMinutes)).onChange(async (value) => {
          const parsed = Number.parseInt(value, 10);
          settings.credentialLockTimeoutMinutes =
            Number.isFinite(parsed) && parsed > 0
              ? parsed
              : this.defaults.credentialLockTimeoutMinutes;
          await this.writeSettings(settings);
        });
      });
  }

  /** Igual que las carpetas: guarda al confirmar, no en cada tecla. */
  private configureRepoProperty(setting: Setting, settings: PluginSettings): void {
    setting
      .setName(REPO_PROP_NAME)
      .setDesc(REPO_PROP_DESC)
      .addText((text) => {
        text.setPlaceholder(this.defaults.repoPathProperty).setValue(settings.repoPathProperty);
        text.inputEl.addEventListener("change", () => {
          void this.run("guardar la propiedad", async () => {
            settings.repoPathProperty = normalizePropertyName(
              text.getValue(),
              this.defaults.repoPathProperty,
            );
            await this.writeSettings(settings);
            settings.repoPathProperty = this.host.settings.repoPathProperty;
            text.setValue(settings.repoPathProperty);
          });
        });
      });
  }

  private configureAllowScripts(setting: Setting, settings: PluginSettings): void {
    setting
      .setName(ALLOW_SCRIPTS_NAME)
      .setDesc(ALLOW_SCRIPTS_DESC)
      .addToggle((toggle) => {
        toggle.setValue(settings.allowButtonScripts).onChange((value) => {
          void this.run("guardar el ajuste", async () => {
            settings.allowButtonScripts = value;
            await this.writeSettings(settings);
          });
        });
      });
  }

  /**
   * Fila con la lista de botones detectados debajo. Devuelve la limpieza
   * (la API declarativa la llama al desmontar la fila).
   */
  private mountButtonList(setting: Setting): () => void {
    setting.setName(BUTTON_LIST_NAME).setDesc(BUTTON_LIST_DESC);
    // La lista vive dentro de la propia fila (bajo nombre y descripción):
    // con la API declarativa la fila no está aún en el DOM al llamar a
    // `render`, así que no se puede colocar como hermana suya.
    const listEl = setting.infoEl.createDiv({ cls: "devhelper-settings-buttons" });
    this.buttonListEl = listEl;
    void this.renderButtonList(listEl);
    return () => {
      listEl.remove();
      if (this.buttonListEl === listEl) this.buttonListEl = null;
    };
  }

  private async refreshButtonList(): Promise<void> {
    if (this.buttonListEl) await this.renderButtonList(this.buttonListEl);
  }

  private configureCreateButton(setting: Setting): void {
    setting.addButton((button) => {
      button
        .setButtonText(CREATE_BUTTON_NAME)
        .setCta()
        .onClick(() => {
          void this.run("crear el botón", async () => {
            const path = await this.host.buttonRepository.createButton("Nuevo botón");
            this.host.openNote(path);
            await this.refreshButtonList();
          });
        });
    });
  }

  private async renderButtonList(listEl: HTMLElement): Promise<void> {
    let buttons;
    try {
      ({ buttons } = await this.host.buttonRepository.load());
    } catch (error) {
      new Notice(`No se pudo cargar los botones: ${errorMessage(error)}`);
      return;
    }
    listEl.empty();
    if (buttons.length === 0) {
      listEl.createEl("p", {
        text: "No hay botones. Crea uno o pide a tu IA que lo haga (skill devhelper-buttons).",
        cls: "setting-item-description",
      });
      return;
    }
    for (const record of buttons) {
      const setting = new Setting(listEl).setDesc(
        record.action.kind === "menu"
          ? `${record.action.options.length} opciones`
          : "Acción directa",
      );
      const iconEl = setting.nameEl.createSpan({
        cls: "devhelper-settings-button-icon",
      });
      setIcon(iconEl, record.icon);
      setting.nameEl.createSpan({ text: ` ${record.label}` });
      setting.addToggle((toggle) => {
        toggle.setValue(record.enabled).onChange((value) => {
          void this.run("cambiar el botón", async () => {
            await this.host.buttonRepository.setButtonEnabled(record.path, value);
            this.host.refreshViews();
          });
        });
      });
      setting.addButton((button) => {
        button.setButtonText("Abrir").onClick(() => {
          this.host.openNote(record.path);
        });
      });
    }
  }

  /**
   * Campo de carpeta que sólo guarda al confirmar (blur/Enter): guardar en
   * cada tecla crearía carpetas basura (`M/`, `Mi/`…) al sembrar plantillas.
   */
  private configureFolder(
    setting: Setting,
    settings: PluginSettings,
    key: FolderKey,
    afterCommit?: () => Promise<void>,
  ): void {
    setting.addText((text) => {
      text.setValue(settings[key]);
      text.inputEl.addEventListener("change", () => {
        void this.run("guardar la carpeta", async () => {
          settings[key] = normalizeVaultFolderPath(text.getValue(), this.defaults[key]);
          await this.writeSettings(settings);
          settings[key] = this.host.settings[key];
          text.setValue(settings[key]);
          await afterCommit?.();
        });
      });
    });
  }

  private async run(what: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (error) {
      new Notice(`No se pudo ${what}: ${errorMessage(error)}`);
    }
  }

  private readSettings(): PluginSettings {
    // `mergePluginSettings` keeps the credential timeout + key material
    // that this tab never edits, so a later `saveData` cannot wipe them.
    return mergePluginSettings(this.defaults, this.host.settings);
  }

  private async writeSettings(edited: PluginSettings): Promise<void> {
    // Normaliza (carpeta de botones, booleano estricto) antes de guardar.
    const settings = applySettingsEdit(
      this.defaults,
      this.host.settings,
      edited,
    );
    await this.host.saveData(settings);
    this.host.settings = settings;
    this.host.refreshViews();
    // A timeout change applies to the running session immediately;
    // key material itself is never touched here.
    this.host.credentialSession?.setTimeoutMinutes(
      settings.credentialLockTimeoutMinutes,
    );
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
