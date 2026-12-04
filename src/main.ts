import { FileSystemAdapter, Platform, Plugin } from "obsidian";
import { DEFAULT_SETTINGS, mergePluginSettings, type PluginSettings } from "./settings";
import { SettingsTab } from "./ui/SettingsTab";
import { CredentialSession } from "./data/CredentialSession";
import { ProjectTaskRepository } from "./data/ProjectTaskRepository";
import { ObsidianVaultAdapter } from "./data/ObsidianVaultAdapter";
import { ToolbarButtonRepository } from "./data/ToolbarButtonRepository";
import { createShellExec, type ExecFn } from "./ui/buttons/shellExec";
import {
  DashboardView,
  VIEW_TYPE_DEVHELPER_DASHBOARD,
} from "./ui/DashboardView";
import type {
  BranchReader,
  SystemSource,
} from "./ui/dataCenter/DataCenterWidget";
import { parseGitDirFile, parseGitHead } from "./domain/gitBranch";
import {
  CalendarView,
  VIEW_TYPE_DEVHELPER_CALENDAR,
} from "./ui/CalendarView";
import { installSkills } from "./data/skillInstaller";
import bundledSkills from "virtual:devhelper-skills";

/**
 * DevHelper Dashboard - Obsidian plugin entry point.
 *
 * Lifecycle:
 *  1. Merge persisted settings over the defaults.
 *  2. Build the vault adapter and the repository once the settings are
 *     available.
 *  3. Register the settings tab, the dashboard view, the command and
 *     the ribbon button.
 *  4. Subscribe to vault and metadata-cache events so external edits
 *     refresh the dashboard view automatically (debounced).
 *  5. On unload, Obsidian tears down every `registerEvent`/`registerView`
 *     subscription we own.
 */
export default class DevHelperDashboardPlugin extends Plugin {
  settings: PluginSettings = { ...DEFAULT_SETTINGS };
  repository!: ProjectTaskRepository;
  /** Notas de botón de la barra; la pestaña de ajustes también lo usa. */
  buttonRepository!: ToolbarButtonRepository;
  /** In-memory master-key session. Never persisted; see `CredentialSession`. */
  credentialSession!: CredentialSession;

  /**
   * Handle for the pending debounced refresh. We use a `number` because
   * `setTimeout` returns an integer in the browser/Electron runtime;
   * storing `null` means "no refresh scheduled".
   */
  private refreshTimer: number | null = null;

  async onload(): Promise<void> {
    this.settings = mergePluginSettings(
      DEFAULT_SETTINGS,
      (await this.loadData()) as Partial<PluginSettings> | undefined,
    );

    const adapter = new ObsidianVaultAdapter(this.app);
    this.repository = new ProjectTaskRepository(adapter, this.settings);
    // Getter perezoso: SettingsTab reemplaza `this.settings` al guardar.
    this.buttonRepository = new ToolbarButtonRepository(
      adapter,
      () => this.settings,
    );
    const vaultAdapter = this.app.vault.adapter;
    const execImpl = loadChildProcessExec();
    const canExec = execImpl !== undefined;
    const systemSource = loadOsModule();
    const branchReader = loadBranchReader();
    const buttonExec = createShellExec({
      isDesktop: canExec,
      defaultCwd:
        canExec && vaultAdapter instanceof FileSystemAdapter
          ? vaultAdapter.getBasePath()
          : null,
      execImpl,
    });

    this.credentialSession = new CredentialSession(
      this.settings.credentialLockTimeoutMinutes,
    );
    // When the timeout fires behind the user's back, every open
    // dashboard falls back to the locked state on its own.
    this.credentialSession.setOnExpire(() => {
      void this.refreshDashboard();
    });

    this.addSettingTab(new SettingsTab(this, this, DEFAULT_SETTINGS));

    // Skills de IA embebidas en main.js → `<plugin>/skills/`, vía la API
    // del vault. Tras el layout para no retrasar el arranque; sólo escribe
    // lo que cambió y un fallo nunca impide cargar el plugin.
    this.app.workspace.onLayoutReady(() => {
      const pluginDir =
        this.manifest.dir ??
        `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
      installSkills(this.app.vault.adapter, `${pluginDir}/skills`, bundledSkills).catch(
        (error: unknown) => {
          console.warn("DevHelper: no se pudieron instalar las skills de IA", error);
        },
      );
    });

    this.registerView(
      VIEW_TYPE_DEVHELPER_DASHBOARD,
      (leaf) =>
        new DashboardView(
          leaf,
          this.repository,
          this.settings,
          {
            session: this.credentialSession,
            getSaltB64: () => this.settings.credSaltB64,
            getVerifier: () => this.settings.credVerifier,
            saveKeyMaterial: async (saltB64, verifier) => {
              this.settings.credSaltB64 = saltB64;
              this.settings.credVerifier = verifier;
              await this.saveData(this.settings);
            },
            clearKeyMaterial: async () => {
              this.settings.credSaltB64 = undefined;
              this.settings.credVerifier = undefined;
              this.credentialSession.lock();
              await this.saveData(this.settings);
            },
          },
          (isoDate?: string) => {
            void this.activateCalendarView(isoDate);
          },
          {
            repository: this.buttonRepository,
            isAllowed: () => this.settings.allowButtonScripts,
            exec: buttonExec,
            refresh: () => this.scheduleDashboardRefresh(),
          },
          systemSource,
          branchReader,
          () => this.settings.repoPathProperty,
        ),
    );

    this.registerView(
      VIEW_TYPE_DEVHELPER_CALENDAR,
      (leaf) => new CalendarView(leaf, this.repository, this.settings),
    );

    this.addCommand({
      id: "open-dashboard",
      name: "Abrir el dashboard de proyectos y tareas",
      callback: () => this.activateDashboardView(),
    });

    this.addRibbonIcon(
      "layout-dashboard",
      "Abrir dashboard DevHelper",
      () => this.activateDashboardView(),
    );

    this.addCommand({
      id: "open-calendar",
      name: "Abrir calendario",
      callback: () => this.activateCalendarView(),
    });

    this.addRibbonIcon(
      "calendar-days",
      "Abrir calendario",
      () => this.activateCalendarView(),
    );

    // Wire vault + metadata-cache events so external Markdown edits
    // refresh the dashboard without restarting Obsidian. `registerEvent`
    // detaches the listener automatically on `onunload`; we must NOT
    // rely on a manual cleanup.
    const schedule = () => this.scheduleDashboardRefresh();
    this.registerEvent(this.app.vault.on("create", schedule));
    this.registerEvent(this.app.vault.on("modify", schedule));
    this.registerEvent(this.app.vault.on("delete", schedule));
    this.registerEvent(this.app.vault.on("rename", schedule));
    // Metadata-cache changes do NOT fire on rename (see Obsidian docs);
    // the vault 'rename' subscription above covers that case.
    this.registerEvent(this.app.metadataCache.on("changed", schedule));
  }

  onunload(): void {
    // Nothing to clean up explicitly: Obsidian tears down every
    // `registerEvent`/`registerView` subscription when the plugin
    // unloads. Cancel any pending debounced refresh so it cannot fire
    // against a half-torn-down vault, and drop the master key so its
    // expiry timer cannot fire post-unload.
    this.credentialSession?.lock();
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  /**
   * Open (or focus) the dashboard view. Like the calendar, only one
   * dashboard instance may exist: reusing an open leaf keeps repeated
   * ribbon/command invocations from stacking tabs.
   */
  async activateDashboardView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(
      VIEW_TYPE_DEVHELPER_DASHBOARD
    );
    if (existing.length > 0) {
      const leaf = existing[0];
      void this.app.workspace.revealLeaf(leaf);
      const openView = leaf.view as DashboardView;
      // Ask the view to pull data immediately so the user does not see
      // a loading placeholder on activation.
      if (openView && typeof openView.refresh === "function") {
        await openView.refresh();
      }
      return;
    }

    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({
      type: VIEW_TYPE_DEVHELPER_DASHBOARD,
      active: true,
    });
    const view = leaf.view;
    if (view && typeof (view as DashboardView).refresh === "function") {
      await (view as DashboardView).refresh();
    }
  }

  /**
   * Open (or focus) the calendar view. There must be at most ONE monthly
   * calendar open at a time: the dashboard's mini-calendar rail calls
   * this on every day click, and `getLeaf("tab")` unconditionally creates
   * a fresh tab. So we reuse an already-mounted calendar leaf when one
   * exists and only create a new one when none does. When `isoDate` is
   * provided, the view is navigated to that month/day before refreshing.
   */
  async activateCalendarView(isoDate?: string): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(
      VIEW_TYPE_DEVHELPER_CALENDAR
    );
    let view: CalendarView | undefined;

    if (existing.length > 0) {
      // Already open: focus it, never mount a second instance.
      const leaf = existing[0];
      void this.app.workspace.revealLeaf(leaf);
      view = leaf.view as CalendarView;
    } else {
      const leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({
        type: VIEW_TYPE_DEVHELPER_CALENDAR,
        active: true,
      });
      view = leaf.view as CalendarView;
    }

    if (view && typeof view.refresh === "function") {
      if (
        isoDate !== undefined &&
        typeof view.setSelectedIsoDate === "function"
      ) {
        view.setSelectedIsoDate(isoDate);
      }
      await view.refresh();
    }
  }

  /** Abre una nota del vault por ruta (usado por la pestaña de ajustes). */
  openNote(path: string): void {
    void this.app.workspace.openLinkText(path, "", false);
  }

  /** Repinta las vistas abiertas (p. ej. tras cambiar ajustes). */
  refreshViews(): void {
    this.scheduleDashboardRefresh();
  }

  /**
   * Schedule a refresh of every open plugin view. Repeated calls within
   * `DEBOUNCE_MS` collapse into a single refresh so a flurry of vault
   * writes produces one re-render rather than one per event.
   */
  private scheduleDashboardRefresh(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refreshAllViews();
    }, DEBOUNCE_MS);
  }

  /**
   * Refresh dashboards and calendar leaves independently. The credential
   * session expiry only refreshes dashboards (no secrets in the calendar).
   */
  private async refreshAllViews(): Promise<void> {
    await Promise.all([this.refreshDashboard(), this.refreshCalendar()]);
  }

  /**
   * Iterate every open dashboard leaf and call `refresh()` on it. Each
   * view loads its own copy of the data so two leaves can show
   * different projects without coordinating state.
   */
  private async refreshDashboard(): Promise<void> {
    const leaves = this.app.workspace.getLeavesOfType(
      VIEW_TYPE_DEVHELPER_DASHBOARD,
    );
    for (const leaf of leaves) {
      const view = leaf.view;
      if (view && typeof (view as DashboardView).refresh === "function") {
        await (view as DashboardView).refresh();
      }
    }
  }

  /**
   * Iterate every open calendar leaf and call `refresh()` on it.
   */
  private async refreshCalendar(): Promise<void> {
    const leaves = this.app.workspace.getLeavesOfType(
      VIEW_TYPE_DEVHELPER_CALENDAR,
    );
    for (const leaf of leaves) {
      const view = leaf.view;
      if (view && typeof (view as CalendarView).refresh === "function") {
        await (view as CalendarView).refresh();
      }
    }
  }
}

/** Time window (in ms) used to coalesce bursty vault events. */
const DEBOUNCE_MS = 250;

/*
 * Módulos de Node (sólo escritorio). Cada `require()` va DENTRO de
 * `if (Platform.isDesktopApp && !Platform.isMobile)`: es la forma que la
 * revisión de community.obsidian.md (obsidianmd/no-nodejs-modules) reconoce
 * como protegida. El try/catch cubre la emulación móvil de Obsidian en
 * escritorio, donde `isDesktopApp` sigue a `true` pero `require` lanza.
 */

/**
 * Módulo `os` para el «centro de datos» (CPU/RAM/uptime). En móvil devuelve
 * `null` y el widget sólo muestra hora + notas.
 */
function loadOsModule(): SystemSource | null {
  if (Platform.isDesktopApp && !Platform.isMobile) {
    try {
      return require("os") as SystemSource;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Lector de la rama git para el «centro de datos»: lee `<dir>/.git/HEAD`
 * con `fs` (sin lanzar `git`). Si `.git` es un fichero (worktree/submódulo)
 * sigue su `gitdir:`. En móvil devuelve `null`.
 */
function loadBranchReader(): BranchReader | null {
  if (Platform.isDesktopApp && !Platform.isMobile) {
    try {
      const fs = require("fs") as typeof import("fs");
      const nodePath = require("path") as typeof import("path");
      return async (dir) => {
        try {
          const dotGit = nodePath.join(dir, ".git");
          const stat = await fs.promises.stat(dotGit);
          let gitDir = dotGit;
          if (stat.isFile()) {
            const target = parseGitDirFile(await fs.promises.readFile(dotGit, "utf8"));
            if (target === null) return null;
            gitDir = nodePath.resolve(dir, target);
          }
          const head = await fs.promises.readFile(nodePath.join(gitDir, "HEAD"), "utf8");
          return parseGitHead(head);
        } catch {
          return null;
        }
      };
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * `child_process.exec` para `ctx.run` de los botones. En móvil (o emulación
 * móvil) devuelve `undefined`: los botones pierden `ctx.run` pero el plugin
 * carga igual.
 */
function loadChildProcessExec(): ExecFn | undefined {
  if (Platform.isDesktopApp && !Platform.isMobile) {
    try {
      return (require("child_process") as { exec: ExecFn }).exec;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
