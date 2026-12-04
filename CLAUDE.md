# AGENTS.md

Notas operativas para agentes de IA trabajando en este repositorio. OpenCode, Claude Code y
otros harnesses deberían leer este archivo al iniciar.

## Qué es este repo

Plugin de Obsidian escrito en TypeScript: **DevHelper Dashboard**. Presenta proyectos y
tareas respaldados por notas Markdown (`type: project`, `type: task`, `project: "[[…]]"`,
`status: open|done`) en una vista propia del plugin.

Estado: **V3 entregada** (favoritos + vista «Todos»). V1 (`0df6689` → 8 commits), V2
(`→ 13a4109`, 8 commits) y V3 (`→ c713c09`, 5 commits sobre `master`) están en `master`.
Sobre `master`: unificación **main + Archivos/General + credenciales cifradas** (proyecto
sombra `General`, `FileRecord` + binarios en vault, `type: credentials` con AES-GCM,
presenter acotado por selección, secciones Archivos/Contraseña/Notas vivas) y
**calendario mensual** (carpeta plana `Calendario/`, `type: calendar-event`, expansión
virtual de rangos/recurrencia, segundo `ItemView` `CalendarView`).
La suite completa pasa en verde, `main.js` se construye, `manifest.json` y `styles.css`
están listos para instalarse (conteo exacto en «Tests» y «Verificación local»).

## Comandos

```bash
npm install              # instala dependencias (genera package-lock.json)
npm run dev              # esbuild en watch + sourcemap inline
npm run build            # bundle de producción a main.js (minificado)
npm run typecheck        # tsc --noEmit
npm test                 # vitest run (suite completa)
npm test -- tests/<f>    # suite individual
npm run update:test-vault # build + copia main.js/manifest.json/styles.css al vault de prueba y recarga el plugin
```

Después de cualquier cambio, ejecuta **typecheck + test + build** antes de comprometer.

## Layout del código

- `src/main.ts` — entrypoint; exporta `DevHelperDashboardPlugin` como default.
  Carga settings, instancia `ProjectTaskRepository` con `ObsidianVaultAdapter`,
  registra **ambas** vistas (`VIEW_TYPE_DEVHELPER_DASHBOARD` y
  `VIEW_TYPE_DEVHELPER_CALENDAR` con `CalendarView`), comandos `open-dashboard` y
  `open-calendar` ("Abrir calendario"), ribbons (`layout-dashboard` y `calendar-days`),
  settings tab y listeners `vault.on('create|modify|delete|rename')` +
  `metadataCache.on('changed')` con debounce de 250 ms compartido: `scheduleDashboardRefresh`
  refresca las hojas abiertas de dashboard **y** calendario. `activateCalendarView(isoDate?)`
  abre/recupera la pestaña del calendario, aplica `setSelectedIsoDate(isoDate)` si se pasa
  fecha y llama a su `refresh()`. `onunload` cancela el timer pendiente.
- `src/settings.ts` — `PluginSettings`, `DEFAULT_SETTINGS = { projectsFolder: "Projects",
  templatesFolder: "Plantillas", calendarFolder: "Calendario",
  calendarTemplatesFolder: "Plantillas/Calendario", buttonsFolder: "Botones",
  allowButtonScripts: false, credentialLockTimeoutMinutes: 15, repoPathProperty: "path" }`,
  `normalizePropertyName(name, fallback)` (nombre de prop: vacío, `:`, `#`, saltos o
  reservada → fallback) y
  `normalizeVaultFolderPath(path, fallback): string`. La
  normalización RECHAZA rutas absolutas, letras de unidad y `..` ANTES de trim barras.
  `mergePluginSettings(defaults, stored)` conserva el material clave de credenciales
  (`credSaltB64` / `credVerifier`) al persistir: la pestaña de ajustes sólo edita las
  cinco carpetas + el timeout + el interruptor de botones, y un merge ingenuo borraría la sal y el verificador del
  `data.json` (bloqueando todas las credenciales). `data.json` guarda por tanto diez
  claves: `projectsFolder`, `templatesFolder`, `calendarFolder`,
  `calendarTemplatesFolder`, `buttonsFolder`, `allowButtonScripts` (booleano, default
  `false`; no booleano → `false`), `credentialLockTimeoutMinutes`, `repoPathProperty`
  (prop del hub con la carpeta del repo para la rama git del centro de datos),
  `credSaltB64` (sal PBKDF2 en base64, una por vault) y `credVerifier` (testigo cifrado
  de la maestra, `devhelper-ok`). Nunca edites `credSaltB64`/`credVerifier` a mano. `applySettingsEdit` aplica
  una edición de ajustes preservando ese material clave.
- `src/ui/SettingsTab.ts` — `PluginSettingTab` con cinco `TextComponent` de carpetas
  (proyectos, plantillas, calendario, plantillas de calendario y botones) más un
  campo numérico de timeout de bloqueo (`credentialLockTimeoutMinutes`, minutos),
  persiste vía `plugin.saveData()` con `mergePluginSettings` para no perder
  `credSaltB64`/`credVerifier`. No expone la sal ni el verificador. Sección «Botones de la barra»: carpeta
  de botones, toggle «Permitir botones con código» (`allowButtonScripts`), lista de
  botones detectados (toggle `enabled` + «Abrir») y «Crear botón» (copia
  `<templatesFolder>/boton.md`, `DEFAULT_BUTTON_TEMPLATE` si falta).
  Implementa `getSettingDefinitions()` (API declarativa de Obsidian ≥ 1.13, para la
  búsqueda de ajustes) con filas `render` que reutilizan los mismos `configure*`;
  `display()` queda como respaldo para < 1.13 (`minAppVersion` 1.9.0). Las carpetas
  NO usan `control: text` declarativo porque guarda en cada tecla (crearía carpetas
  basura); la lista de botones va dentro del `infoEl` de su fila (al llamar a
  `render` la fila aún no está en el DOM).
- Módulos de Node en `main.ts` (`os`, `fs`, `path`, `child_process`): cada
  `require()` va DENTRO de `if (Platform.isDesktopApp && !Platform.isMobile)` + try/catch,
  la forma que la revisión de community.obsidian.md (`obsidianmd/no-nodejs-modules`)
  acepta. No añadas `eslint-disable` para `no-require-imports` (el lint los marca
  como directivas sin uso).
- Botones de la barra (scripts de usuario): `src/domain/toolbarButtons.ts`
  (`parseToolbarButton` puro, nunca lanza; `type: toolbar-button` con `label`, `icon`
  Lucide default `square-terminal`, `order`, `enabled`; acción directa = primer bloque
  `js`/`javascript`, menú = un `## Opción` por opción con su primer bloque js;
  `sortToolbarButtons`), `src/data/ToolbarButtonRepository.ts` (carpeta `buttonsFolder`
  no recursiva, `load`, `seedTemplate`, `createButton`, `setButtonEnabled`),
  `src/ui/buttons/ButtonRunner.ts` (`new AsyncFunction("app","obsidian","ctx",code)`;
  `ctx` = `project`, `repo` con métodos ligados de `ButtonRepoApi`, `run`, `notice`,
  `refresh`, `openCalendar`, `button`; `RunResult` ok/blocked/busy/error; un menú sin
  opción es error), `src/ui/buttons/shellExec.ts` (`ctx.run`: `{code,stdout,stderr}`, código
  ≠ 0 no rechaza, timeout 60000 ms, cwd raíz del vault, sólo escritorio) y
  `src/ui/buttons/toolbarButtonsRail.ts` (pinta los botones en la barra; `DashboardView`
  recibe `ToolbarButtonDeps` como sexto parámetro del constructor). El plugin expone
  `buttonRepository`, `openNote` y `refreshViews`. `allowButtonScripts` apagado: los botones
  se ven atenuados y avisan con un `Notice`, sin compilar nada.
- `src/domain/types.ts` — interfaces puras: `ProjectRecord` (incluye `favorite: boolean`
  que el frontmatter expone como chip visible en la fila de favoritos, más `isGeneral?: boolean`
  sólo `true` en el hub sombra `Projects/General/General.md`, excluido de chips/favoritos/picker
  y de selección directa), `TaskRecord`,
  `DashboardIssue`, `DashboardData`, `NoteSnapshot`, `ParsedNote`, `ResolveProjectFn`,
  más `NoteRecord` (nota simple: sólo `project` + `created`, sin `status`), `CredentialEntry`
  (`service` en claro; `user`/`password`/`url`/`notes` cifrados; claves extra libres),
  `ParsedCredentialsNote` / `CredentialsRecord` (`projectPath` + `needsMigration` cuando
  alguna entrada sigue en claro), `FileRecord` (`path`, `name` con extensión, `extension`
  sin punto en minúsculas, `projectPath` del hub propietario) y los tipos de calendario:
  `CalendarKind` (`"evento" | "reunion" | "fecha_limite" | "aviso"`),
  `CalendarRecurrence` (`"none" | "daily" | "weekly" | "monthly" | "yearly"`) y
  `CalendarEventRecord` (`path`, `title`, `kind`, `date`/`endDate`/`recurrenceEnd` en
  `YYYY-MM-DD`, `time` `HH:mm` sólo con `allDay: false`, `recurrence`, `projectPath?`
  ausente = global, `status`); `DashboardData` suma `calendarEvents?: CalendarEventRecord[]`
  (opcional para no romper constructores existentes).
- `src/domain/parseNote.ts` — `parseProjectTaskNote(note, resolveProject): ParsedNote`.
  Devuelve siempre un `ParsedNote` discriminado; **nunca lanza**. Errores → `kind: "issue"`.
  Usa `loadYaml` (`src/domain/yaml.ts`, paquete `yaml` con la etiqueta `timestamp`: fechas sin comillas llegan como `Date`) y la portada `---` debe ser la PRIMERA línea. Acepta también
  `type: note` (sólo `project` + `created`), `type: credentials` (lista de entradas con
  `service` obligatorio; `password` en claro o `enc:v1:…`, nunca mezcla corrupta que tumbe
  el resto: las entradas malformadas van a `entryIssues` y las válidas se conservan) y
  `type: calendar-event` (devuelve `{ kind: "calendar-event"; event }`; valida `DATE_REGEX
  ^\d{4}-\d{2}-\d{2}$` + fecha real y `TIME_REGEX ^([01]\d|2[0-3]):[0-5]\d$`; `allDay`
  default `true` — si `time` está presente con `allDay: true` se ignora `time` —,
  `recurrence` default `none`, `status` default `open`, `endDate` debe ser `>= date`,
  `kind` uno de los cuatro fijos; `project` ausente = global válido, enlace irresoluble
  = issue; mensajes en español, nunca lanza).
- `src/domain/credentialsCrypto.ts` — cifrado puro sin imports de Obsidian (WebCrypto,
  funciona en Vitest/Node y en Electron). AES-GCM 256 + PBKDF2-SHA256 con 210 000
  iteraciones. Formato de campo cifrado `enc:v1:<iv-b64>:<cipher-b64>` (IV fresco de 12 B
  por cifrado; sal de 16 B, una por vault). `service` nunca se cifra (se usa para buscar);
  `user`/`password`/`url`/`notes` sí. `VERIFIER_PLAINTEXT = "devhelper-ok"`: al fijar la
  maestra se cifra y se guarda en `credVerifier`; desbloquear deriva la clave y la
  comprueba contra el testigo (`"Contraseña incorrecta."` si no coincide, sin dejar clave).
- `src/data/CredentialSession.ts` — clave maestra derivada **sólo en memoria** (`CryptoKey`,
  nunca en disco). `unlock(password, saltB64, verifier)`, `lock()`, `touch()` (rearma el
  temporizador), `setTimeoutMinutes(m)` y `msUntilLock()`. Auto-bloqueo por temporizador con
  callback `onExpire` (la vista vuelve al estado bloqueado). Sin imports de Obsidian:
  testeable con fake timers.
- `src/domain/presentDashboard.ts` — `presentDashboard(data, selection)` con
  `DashboardSelection` discriminado (`{ kind: "all" }` o `{ kind: "project"; path }`).
  Orden determinista: proyectos por `title` asc case-insensitive con desempate `path`;
  tareas por `status` (`open` antes que `done`) y luego título; notas por título;
  archivos por `name` case-insensitive con desempate `path`. Modo «all»: `selectedProject`
  es `null`, `showAll` es `true` y se listan todas las tareas **y notas**. **Regla Archivos/
  General:** en `showAll` sólo se muestran los `files` del proyecto sombra `General`
  (`isGeneral: true`; sin General → lista vacía, nunca lanza); en modo proyecto, sólo los
  del proyecto pedido (pedir General directo → fallback a «all»). Fallback: si la selección
  pide un proyecto inexistente o no hay proyectos, se cae a `{ kind: "all" }` para
  garantizar que el panel nunca quede vacío. `resolveVisibleCredentialsRecord(data, selection)`:
  en modo proyecto devuelve el `Credenciales.md` de ese proyecto (`null` si aún no existe —
  crear la primera entrada materializa la nota); en «all» devuelve el de **General**
  (credenciales compartidas/globales; `null` si no hay General y la vista pide elegir
  proyecto). General se reconoce por basename de carpeta o título `general` case-insensitive.
- `src/domain/bases.ts` — `BASE_FILES`: YAML estático de las cinco bases de Obsidian que el
  repositorio siembra (sin sobrescribir) en la carpeta `Bases/` (raíz del vault, constante
  `BASES_FOLDER`) en cada `load()`; las sueltas de versiones anteriores en `projectsFolder` se
  mueven allí:
  `Proyectos.base` (cards + tabla de `type: project`), `Tareas.base` (filtro
  `type == "task" && file.hasLink(this.file)`; se incrusta en cada hub con `![[Tareas.base]]`,
  donde `this` es el hub) y `Credenciales.base` (una fila por nota `type: credentials`, con
  nº de entradas; nunca muestra secretos) `Calendario.base` (eventos `calendar-event`
  por fecha) y `Plantillas.base` (generada con `buildTemplatesBase` a partir de
  `templatesFolder`/`calendarTemplatesFolder`). Van fuera de `projectsFolder`: cualquier carpeta ahí sería un proyecto sin hub. `Credenciales.md` lleva además
  `project: "[[…hub]]"` (extra libre, el parser lo ignora) para no quedar huérfana en el
  grafo; `load()` lo rellena en las notas heredadas que no lo tengan
  (`linkCredentialsToProject`, sólo esa prop).
- `src/domain/description.ts` — `extractDescription(properties, body)` puro (nunca
  lanza): prop `description` (texto no vacío) o, si falta, primer párrafo del cuerpo
  (salta encabezados, embeds, código, comentarios y reglas; limpia Markdown; recorta a
  200 caracteres con «…»). `parseNote` lo guarda en `TaskRecord.description` /
  `NoteRecord.description` (opcional) y las tarjetas lo pintan como subtítulo
  (fallback «Sin descripción» / «Nota simple»).
- `src/domain/weekStrip.ts` — función pura `getWeekStrip(today: Date): WeekStrip`;
  sin imports de Obsidian; calcula la semana ISO (Lun–Dom) de una fecha y el nombre
  del mes en español.
- `src/domain/calendar.ts` — dominio puro del calendario (sin imports de Obsidian;
  nada lanza: fechas corruptas las convierte el parser en issues). `getMonthGrid(year,
  month1_12, today?)` devuelve la rejilla fija 6×7 de lunes a domingo (`MonthCell` con
  `isoDate`, `day`, `inMonth`, `isToday`). `expandOccurrences(events, year, month)`
  expande **virtualmente** rangos inclusivos (`date..endDate`) y recurrencias a un
  `Map<isoDate, CalendarOccurrence[]>` limitado al mes pedido: **nunca se materializan
  notas**; sin `recurrenceEnd` topa a 6 meses desde `date`; un evento no se duplica dos
  veces en el mismo día aunque los bloques se solapen. `presentCalendar(data, year,
  month)` devuelve `CalendarPresentation` (`monthLabel`, `grid`, `byDate`, `counts`) con
  orden determinista por día: `allDay primero → time → title case-insensitive → path`.
  `formatMonthLabel(year, month1_12)` da el nombre del mes en español con inicial
  mayúscula (mismo `Intl.DateTimeFormat("es-ES", { month: "long" })` que `weekStrip`).
  `upcomingOccurrences(events, today, days, limit)` lista las ocurrencias abiertas
  desde hoy (cruza meses/años, omite `done`), para la agenda del mini-calendario.
- «Centro de datos» del rail (bajo el mini-calendario del dashboard):
  `src/ui/dataCenter/DataCenterWidget.ts` — constelación de partículas en canvas
  (pausa con pestaña oculta / hoja invisible, respeta `prefers-reduced-motion`),
  reloj de píxeles HH:MM + segundos dentro de un visor HUD con esquinas, barras de 20
  bloques CPU/RAM, pie `UPTIME` + nº de notas del vault y píldora violeta con la rama
  git del proyecto seleccionado (prop `path` del hub; relee `.git/HEAD` cada 5 s;
  `…` si es larga). **Se crea una vez por vista y se re-adjunta en cada `refresh()`**
  (que vacía `contentEl`) para no reiniciar la animación; `onClose` lo destruye.
  Puros y testeados: `src/domain/systemStats.ts` (`snapshotCpu`, `cpuPercent`,
  `ramPercent`, `litBlocks`, `formatUptime`), `src/domain/pixelFont.ts` (fuente 4×6,
  `pixelGlyph`) y `src/domain/gitBranch.ts` (`parseGitHead`, `parseGitDirFile`).
  `main.ts` inyecta `os` (`loadOsModule`) y el lector de rama con `fs`
  (`loadBranchReader`) como 7.º y 8.º parámetros de `DashboardView`, con las mismas
  guardas que `loadChildProcessExec`: en móvil son `null` y sólo quedan hora + notas.
  CSS: en escritorio (`≥901px`) el rail se estira, el widget crece hasta
  `max-height: 200px` y el mini-calendario ocupa el resto (días como mini rectángulos
  con número arriba y puntitos abajo, más la agenda `.devhelper-calendar-agenda`, que
  sólo se ve en escritorio). El widget lleva `contain: inline-size` para no ensanchar
  la columna.
- `src/data/VaultAdapter.ts` — interface pura (`VaultNoteRef`, 11 métodos:
  `listMarkdownFiles`, `read`, `createFolder`, `createMarkdown`, `rename`,
  `processFrontMatter`, `resolveLink`, `listSubfolders`, `exists`, `renameFolder`,
  `trash`).
- `src/data/ObsidianVaultAdapter.ts` — única con `import "obsidian"`. `createFolder` crea
  cada nivel por separado (Obsidian sólo crea uno). `processFrontMatter` usa
  `app.fileManager.processFrontMatter`. `rename` devuelve ref del nuevo path.
- `src/data/ProjectTaskRepository.ts` — escanea carpetas configuradas, llama al parser,
  expone veintidós mutaciones (proyectos/tareas/notas/archivos/credenciales/favoritos/
  calendario: `createProject`, `createTask`, `renameProject`, `renameTask`,
  `reassignTask`, `setTaskStatus`, `setProjectFavorite`, `deleteTask`, `createNote`,
  `renameNote`, `reassignNote`, `deleteNote`, `createCredential`, `updateCredential`,
  `deleteCredential`, `migratePlaintextCredentials`, `addFile`, `deleteFile`,
  `createCalendarEvent`, `updateCalendarEvent`, `setCalendarEventStatus`,
  `deleteCalendarEvent`). `createProject(title)` devuelve
  **`Promise<string>`** con el *hub path* del proyecto recién creado (la carpeta
  `Projects/<slug>/` que la vista usa para promoverlo a favorito y seleccionarlo).
  `migratePlaintextCredentials` devuelve **`Promise<number>`** (entradas migradas).
  El resto de mutaciones devuelven **`Promise<void>`**. `renameProject` actualiza la
  prop `project` de las tareas afectadas aunque Obsidian tenga auto-link-update
  desactivado (lee la nota raw, parsea con `loadYaml`, compara, y reescribe sólo esa
  prop con `processFrontMatter`). `setProjectFavorite(path, favorite)` opera sólo sobre
  la prop `favorite` y nunca toca el cuerpo ni otras props. Además: notas simples
  (`createNote` / `renameNote` / `deleteNote`, esta última a la papelera como las tareas);
  Archivos (el repositorio siembra el proyecto sombra `Projects/General/General.md` al
  primer uso vía el método privado `ensureGeneralProject`; `addFile` copia un binario o texto del sistema a `<Proyecto>/Archivos/` con
  desambiguación ` 2`, ` 3`, …; `deleteFile` a la papelera tras confirmación); y
  credenciales sobre `Credenciales.md` por carpeta de proyecto (`createCredential` /
  `updateCredential` / `deleteCredential` sólo con sesión desbloqueada, `service` en claro
  y resto cifrado; `migratePlaintextCredentials` cifra de una vez las entradas heredadas en
  claro y devuelve el conteo, ofrecida cuando `needsMigration` es `true`); y calendario
  sobre la carpeta plana `calendarFolder` (el escaneo la crea si falta y excluye
  `calendarTemplatesFolder`; `seedCalendarTemplates` siembra `evento.md` en
  `calendarTemplatesFolder` sin sobrescribir. `createCalendarEvent(input)` valida la
  plantilla, crea la nota desde ella con `sanitize + disambiguate` y devuelve
  **`Promise<string>`** con el path; `updateCalendarEvent(path, patch:
  Partial<CalendarEventPatch>)` sólo toca frontmatter vía `processFrontMatter` — `null`
  borra una propiedad opcional, `allDay: true` borra `time`, el título/cuerpo no son
  mutables por este método —; `setCalendarEventStatus(path, status)`; y
  `deleteCalendarEvent(path)` a la papelera).
- `src/ui/DashboardView.ts` — `ItemView`
  (`VIEW_TYPE_DEVHELPER_DASHBOARD = "devhelper-dashboard"`).
  El constructor recibe el callback `openCalendar(isoDate?)` que el lateral usa para
  abrir `CalendarView` en el día pedido. `selection: DashboardSelection` vive aquí (en
  memoria, nunca persistido), inicial
  `{ kind: "all" }` para que el dashboard siempre abra mostrando «Todos».
  Cada `refresh()` re-llama `repository.load()` + `presentDashboard` y reescribe
  `this.selection` con el resultado del presenter (cubriendo el fallback a «all»);
  **no hay snapshot en memoria**. La fila de chips se compone como «Todos» +
  favoritos (filtrados por `data.projects.filter(p => p.favorite)` y ordenados con
  el mismo comparador del presenter) + un chip final «+» que abre el picker. El
  menú contextual del botón derecho sobre cada chip de favorito expone tres
  opciones: «Abrir nota», «Abrir carpeta» y «Quitar de mis favoritos». En modo
  «Todos» cada tarjeta de tarea muestra un *badge* con el nombre del proyecto al
  que pertenece. `openProjectFolder(folderPath)` intenta la API interna de Obsidian
  y, si falla, lanza un `Notice` descriptivo como degradación elegante. El render
  se organiza en métodos `renderTopBar`, `renderProjectChips`, `renderTasksPanel`,
  `renderTaskCard`, `renderEmptyState`, `renderSideColumn` (rail de semana funcional:
  `‹ Hoy ›` con estado en memoria, puntitos por `kind` vía clases CSS y click-día o `+`
  que llaman a `openCalendar(isoDate)`; el día marcado «hoy» **no lleva círculo**, sólo
  número oscuro con más peso), `renderBottomSections` (Archivos + Contraseña)
  y `renderIssues`, más panel de Notas
  (tarjetas con filtro por título) y sección Archivos viva (filtro «Buscar archivos…»,
  botón «Añadir archivo» que copia a `<Proyecto>/Archivos/`, botón ver-en-explorador
  por archivo y papelera con confirmación). La sección Contraseña pide la maestra al
  desbloquear (fijarla la primera vez crea sal + verificador en `data.json`); bloqueada
  muestra sólo `service`; desbloqueada muestra tarjetas mínimas (servicio +
  usuario) con modal de detalle para ver/copiar cada campo, más CRUD completo
  (editar/borrar desde la tarjeta); «Olvidé mi contraseña» vive en el modal de desbloqueo
  (`MasterPasswordModal` con `onForgot`: aviso + «Restablecer y empezar de cero»), con aviso de migración en un clic si hay
  entradas en claro. Las credenciales se renderizan como tarjetas oscuras al
  estilo de las tareas. El lápiz de
  la tarjeta abre la nota; la papelera pide confirmación y manda la tarea a la
  papelera de Obsidian (`deleteTask`).
- `src/ui/ProjectFormModal.ts`, `src/ui/TaskFormModal.ts` — `obsidian.Modal` con
  validación inline. `TaskFormModal` recibe `defaultProjectPath` y por defecto usa el
  proyecto seleccionado.
- `src/ui/NoteFormModal.ts`, `src/ui/CredentialFormModal.ts` — modales de creación/edición
  de notas simples y de entradas de credencial (esta última sólo opera con la sesión
  desbloqueada y cifra `user`/`password`/`url`/`notes` antes de persistir).
- `src/ui/ProjectPickerModal.ts` — `obsidian.FuzzySuggestModal` que la vista usa para
  añadir favoritos. Lista los proyectos **no favoritos** (la vista los pre-filtra) con
  una entrada sintética inicial «Crear proyecto nuevo…» y devuelve
  `ProjectPickerResult` (`{ kind: "create" }` o `{ kind: "project"; project }`) al
  callback que se le pasa en el constructor; el placeholder del input es «Buscar
  proyecto…».
- `src/ui/CalendarView.ts` — segundo `ItemView`
  (`VIEW_TYPE_DEVHELPER_CALENDAR = "devhelper-calendar"`): vista mensual de los eventos
  `type: calendar-event`. Estado en memoria `year`, `month` (1–12) y `selectedIsoDate`
  (default hoy). `refresh()` re-llama `repository.load()` + `presentCalendar` y repinta;
  el click en una celda sólo repinta el panel de día **sin** `refresh()` completo. La
  topbar es «‹ …Mes Año… ›» a la izquierda + un grupo derecho con «Hoy» y «+ Nuevo»
  (`.devhelper-calendar-actions`); el panel de día lista cada
  ocurrencia (hora o «Todo el día» + título + badge `kind` + badge proyecto) con lápiz
  (abre la nota o el modal de edición) y papelera (`ConfirmDeleteModal` →
  `deleteCalendarEvent`), más «+ Añadir aquí». Las escrituras pasan siempre por el modal
  o la confirmación, nunca desde un render path.
  **Alarma de medianoche** (`scheduleMidnightRefresh` / `msUntilNextMidnight`, limpiada
  en `onClose`): como `today` sólo se calcula en el render, sin ella la marca `is-today`
  y la selección quedan congeladas en ayer si la pestaña sigue abierta al cruzar
  medianoche. Es una única alarma diaria, no un polling. En ancho compacto
  (`isCompactWidth(contentEl.clientWidth)`) el click en un día desplaza el panel de
  día a la vista con `scrollIntoView({ block: "nearest" })`; en ancho no se mueve.
- `src/ui/responsive.ts` — `COMPACT_MAX_WIDTH = 640` (el mismo umbral que las
  container queries) e `isCompactWidth(width)` (`0` = hoja oculta → `false`).
- `src/ui/longPress.ts` — `attachLongPress(target, onLongPress, options?)`: pulsación
  larga táctil (500ms, tolerancia 10px, un dedo) como sustituto del clic derecho,
  porque iOS no emite `contextmenu`. Tras disparar traga durante 800ms el `click` (no
  selecciona) y el `contextmenu`; si Android lanza su `contextmenu` antes (~400ms), gana
  el nativo y se cancela el temporizador (el menú saldría dos veces).
  `DashboardView` lo engancha a cada chip de favorito → `openFavoriteMenu`.
- `src/ui/CalendarEventFormModal.ts` — `obsidian.Modal` de creación/edición de eventos:
  título, `kind` (select de 4), fecha de inicio, «varios días» + fecha fin, «todo el
  día» + hora, recurrencia + fin de recurrencia y proyecto opcional en un desplegable
  nativo (`Setting.addDropdown`) con «— Ninguno (global) —» y los títulos de los
  proyectos (sin General); validación inline en español con la misma silueta
  que `TaskFormModal`.
- `styles.css` — paleta fija del plugin (lienzo oscuro `#0e0e10`, paneles oscuros
  `#141417` con hairline `#232328`, tarjetas `#1b1b1e`); no depende del tema de
  Obsidian. La vista de calendario usa la misma paleta en oscuro, dejando
  el claro `#fafafa` sólo como acento puntual: topbar con flechas `‹`/`›` sueltas
  sobre el lienzo (`.devhelper-calendar-step`, 28px, sin caja ni círculo) y
  etiqueta `Mes Año` en `nowrap` (el año nunca se recorta); a la derecha, un grupo
  `.devhelper-calendar-actions` (`margin-left: auto`) con la píldora oscura «Hoy»
  (28px) y la acción primaria clara `.devhelper-calendar-add` («+ Nuevo», 28px);
  la rejilla vive dentro del panel oscuro `.devhelper-calendar-month-card`
  (`max-width: 960px`, centrado), y el panel de día comparte ese tope y ancho;
  la cabecera de semana va sin cajas — el selector con padre anula el fondo gris
  que el mini-calendario del rail aplica a la misma clase
  `.devhelper-calendar-weekdays` —, hoy = círculo claro relleno `#fafafa` con
  número oscuro, seleccionado = celda `#26262c` con borde `#3f3f46`. En el
  mini-calendario del rail (`.devhelper-calendar`) los controles son **negros
  sin caja ni círculo** (`.devhelper-calendar-header .devhelper-icon-button`
  transparente, 28px) con «Hoy» como píldora oscura 28px; los días son celdas
  limpias sin círculo (`.devhelper-calendar-day` transparente, `border-radius: 8px`)
  y sólo **hoy** lleva círculo relleno oscuro `#18181b` con número claro. Todos
  estos selectores repiten el padre (0,2,0) porque, si no, la regla
  `button:not(.clickable-icon)` de Obsidian pinta cada día como un botón negro
  redondeado. Los selectores de
  botones repiten el padre (0,2,0) para ganar a la regla
  `button:not(.clickable-icon)` de Obsidian. Layout
  en grid de dos columnas (`1fr auto`)
  con la barra superior (`grid-column: 1 / -1`) y la fila inferior (Archivos +
  Contraseña) ocupando ambas columnas. La *topbar* ya no es un panel con borde ni
  título: es simplemente la fila transparente que aloja los chips de favoritos y los
  controles a la derecha; el selector `<select>` antiguo, el menú `···` del chip y el
  círculo de estado junto al título de la tarea han sido retirados. Los chips de
  favoritos conservan `is-selected` claro; las tarjetas de tarea muestran un *badge*
  con el nombre del proyecto (visible en modo «Todos»); FABs circulares; las credenciales
  reutilizan el estilo de tarjeta oscura de las tareas. Calendario: rejilla
  `.devhelper-calendar-grid`/`.devhelper-calendar-cell` (6×7, Lun–Dom), puntitos
  `.devhelper-dot--evento|--reunion|--fecha_limite|--aviso` por tipo y panel de día que
  reutiliza `.devhelper-task-card`.
  **Responsive por container queries, nunca por viewport:** la hoja de cada vista
  es el contenedor (`.workspace-leaf-content[data-type="devhelper-dashboard"]` →
  `container: devhelper-dashboard / inline-size`, ídem `devhelper-calendar`), así
  que un split o la sidebar se comportan como un teléfono. Va en la hoja y no en la
  raíz porque un contenedor no puede consultarse a sí mismo. Dashboard: `≤900px`
  buscador al 100%, tira de botones en fila debajo, tareas a todo el ancho con
  `min-height: 60vh` (fila `1fr`, no `minmax(0, 1fr)`) y mini-calendario debajo (días `flex: 1 1 0`;
  «hoy» se pinta con `radial-gradient(circle closest-side…)` para seguir redondo);
  `≤640px` una columna (tareas `60vh–75vh` con scroll interno; Archivos/Contraseña `flex: 0 0 auto`, `min-height: 200px`), chips de favoritos en una fila con scroll horizontal,
  buscador a fila completa sin pista `Ctrl+K`, padding inferior con
  `env(safe-area-inset-bottom)`; `≤380px` tarjetas apiladas (salvo Archivos y credenciales bloqueadas, que siguen en fila; con badge el título toma su propia línea vía la clase `has-badges` que la vista pone en `.devhelper-task-title-row`; nada de `:has`, que la revisión de Obsidian marca por rendimiento). Escritorio (`@container (min-width: 901px)`) cabe en la hoja sin scroll mientras haya alto:
  `auto minmax(auto, 3fr) minmax(200px, 2fr) auto` (tareas 60%, Archivos + Contraseña 40%; con zoom alto u hoja baja la fila de tareas no baja del alto natural del rail —calendario `flex: 1 0 auto`, agenda en columna `wrap` que oculta entradas enteras— ni la inferior de 200px, y la vista hace scroll; chips de favoritos y buscador comparten una fila, chips con scroll horizontal por rueda, «+» `sticky` a la derecha, flechas «‹ ›» (`.devhelper-chip-nav`, glifos sueltos superpuestos sin ocupar sitio, clases `has-more-left|right` vía `ResizeObserver` + scroll, entrada 200ms y salida 360ms) con fundido del color del lienzo en la esquina, que sólo aparecen si hay proyectos ocultos hacia ese lado; cada clic pasa una página: el chip cortado queda junto a la flecha contraria, entran todos los que quepan y el último se alinea entero con el borde (`chipPageTarget` en `src/ui/chipScroll.ts`) y rueda + flechas se animan con `SmoothHorizontalScroller` (ease-out independiente de los Hz, respeta `prefers-reduced-motion`), y el chip seleccionado se desplaza a la vista; listas
  `flex: 1` con scroll interno y sin tope de 260px). Calendario: `≤640px` celdas cuadradas (`aspect-ratio: 1` con
  `width: 100%` y `height: auto` — Obsidian fija `height` en los botones y anularía
  el ratio), número centrado y puntitos de 5px; `≤480px` «Nuevo» queda como «+»
  redondo (`.devhelper-calendar-add-label` oculta); `≤380px` topbar en dos filas.
  Táctil: `@media (pointer: coarse)` sube los objetivos a 40px mínimo (los días del
  rail sólo en alto: 7×40px no caben a 360px). Lo que sólo existe en Obsidian móvil
  cuelga de las clases de body: `.is-mobile` (inputs a 16px para que iOS no haga
  zoom, sin pista `Ctrl+K`) e `.is-phone` (filas en línea del modal apiladas; los
  modales no viven en la hoja y no les llega el contenedor).

## Tests (`tests/`) — 383 en total, todos en verde

- `tests/settings.test.ts` — 29 tests (normalización de carpetas —incluidas las de
  calendario y `buttonsFolder`—, `allowButtonScripts` + preservación del material clave `credSaltB64`/`credVerifier` en
  `mergePluginSettings`).
- `tests/parseNote.test.ts` — 60 tests con casos específicos por modo de error, la
  prop `favorite`, notas simples `type: note`, credenciales `type: credentials`
  (entradas válidas + `entryIssues` sin tumbar el resto) y eventos
  `type: calendar-event` (válido mínimo, hora/allDay, rango, recurrencia, global,
  `endDate<date` e `time`/`kind` inválidos como issues).
- `tests/presentDashboard.test.ts` — 20 tests sobre orden determinista, modo «all»,
  filtro por proyecto y fallback automático a «all» cuando el proyecto desaparece,
  más acotación de `tasks`/`notes`/`files` por selección y regla Archivos→General.
- `tests/calendar.test.ts` — 6 tests; cubre `getMonthGrid` (rejilla 6×7 Lun–Dom,
  `inMonth`, bisiesto, `isToday`) y `formatMonthLabel` en español.
- `tests/presentCalendar.test.ts` — 18 tests; cubre `expandOccurrences` (rango
  inclusivo, weekly con `recurrenceEnd`, tope 6 meses sin fin, mensual día 31 que omite
  febrero sin desplazar, solapes sin duplicar) y `presentCalendar` (orden
  allDay→time→title→path, `counts`, eventos globales).
- `tests/description.test.ts` — 10 tests de `extractDescription` (prop, fallback al
  cuerpo, saltos, limpieza de Markdown, recorte) y su paso por `parseProjectTaskNote`.
- `tests/weekStrip.test.ts` — 5 tests; cubre semana ISO, transición de mes,
  `monthLabel` y marca exacta de `isToday`.
- `tests/styles.dashboard-responsive.test.ts` — 21 tests y
  `tests/styles.calendar-responsive.test.ts` — 16 tests: contrato del CSS responsive
  (contenedor declarado en la hoja, cero `@media` de ancho en cada sección, reglas
  exactas por escalón, `pointer: coarse`, `.is-mobile`/`.is-phone`). Leen `styles.css`
  con `tests/helpers/cssBlocks.ts` (`readStyles`, `splitSections` por el banner
  «Calendar view (vista mensual)», `atRuleBodies`, `onlyAtRule`, `ruleBody`,
  `ruleBodyContaining`, `decls`), sin dependencias nuevas.
- `tests/longPress.test.ts` — 9 tests con fake timers y `EventTarget` de Node:
  umbral 500ms, tolerancia 10px, cancelación, dos dedos, tragado de click/contextmenu
  en 800ms, `contextmenu` nativo temprano (Android) que cancela el nuestro y detach.
- `tests/responsive.test.ts` — 3 tests del límite 640/641 de `isCompactWidth`.
- `tests/chipScroll.test.ts` — 8 tests (destino por páginas de las flechas de favoritos, `easeFactor` independiente de los Hz y `SmoothHorizontalScroller`: ease-out, acumulación de rueda, movimiento reducido).
- `tests/systemStats.test.ts` — 7 tests (CPU entre instantáneas, RAM, bloques
  encendidos, formato de uptime).
- `tests/pixelFont.test.ts` — 4 tests de la fuente de píxeles 4×6.
- `tests/upcomingOccurrences.test.ts` — 3 tests (orden y cruce de año, `done` y
  límite, recurrencias).
- `tests/templates.test.ts` — 17 tests; cubre validación y aplicación de plantillas,
  incluida `calendar-event` (`evento.md`, propiedades fijas y estampado de `created`).
- `tests/credentialsCrypto.test.ts` — 8 tests (formato `enc:v1`, round-trip AES-GCM,
  verificador, errores en español ante blob corrupto o clave errónea).
- `tests/CredentialSession.test.ts` — 8 tests (unlock/lock, timeout con fake timers,
  `touch`, `onExpire`, contraseña incorrecta sin dejar clave).
- `tests/ProjectTaskRepository.test.ts` — 66 tests con un `VaultAdapter` falso en
  memoria. Cubre sanitize, disambiguate, propiedades y cuerpo preservados, renombrado
  que actualiza tareas, edición manual round-tripped, `setProjectFavorite` aislado,
  `createProject` devolviendo el hub path y promoción automática del recién creado,
  `deleteTask` a la papelera (desaparece del siguiente `load`, error si no existe),
  más notas simples, siembra de General, `addFile`/`deleteFile`, CRUD de credenciales
  y `migratePlaintextCredentials`.
- `tests/ProjectTaskRepository.calendar.test.ts` — 8 tests con el mismo falso adapter:
  siembra de `Calendario/` + `Plantillas/Calendario/evento.md`, `createCalendarEvent` devolviendo
  el path, `updateCalendarEvent` por frontmatter preservando body y borrando props con
  `null`, `deleteCalendarEvent` a la papelera y `endDate<date` a issues.

- `tests/toolbarButtons.test.ts` — 16 tests del parser de botones (directa, menú,
  avisos, issues, defaults, vallas `~~~`, `##` dentro de código) y `sortToolbarButtons`.
- `tests/ToolbarButtonRepository.test.ts` — 11 tests (carpeta y plantilla sin
  sobrescribir, `load`, `createButton`, `setButtonEnabled`) con
  `tests/helpers/fakeVault.ts`.
- `tests/ButtonRunner.test.ts` — 11 tests (`await`, `blocked`, errores sync/async/sintaxis,
  `busy`, `ctx`).
- `tests/shellExec.test.ts` — 11 tests (móvil o sin `execImpl` rechaza, escritorio con `node -e`, código ≠ 0). `child_process.exec` se inyecta desde `main.ts` (`loadChildProcessExec`: sólo escritorio no móvil y en try/catch, porque la emulación móvil bloquea `require` de Node y tumbaba el plugin).
- `tests/skills.test.mjs` — 3 tests (frontmatter de las 10 skills en `src/skills` y en
  el espejo `skills/`).
- `tests/skillsBundle.test.mjs` — 2 tests (`collectSkillFiles` y bundle real de esbuild
  que embebe las 10 skills vía `virtual:devhelper-skills`).
- `tests/skillInstaller.test.ts` — 3 tests (crea carpetas, sólo reescribe lo que
  cambió, conserva ficheros del usuario e ignora rutas con `..`).

Los tests **no usan mocks** — usan un `VaultAdapter` en memoria que simula
determinísticamente los métodos del API.

## Skills de IA distribuidas (10)

El plugin transporta una familia de skills de IA a la carpeta del plugin en el
vault (`<vault>/.obsidian/plugins/devhelper-dashboard/skills/`). Las skills son
semiactivas, en español, y enseñan el modelo de datos del plugin a IAs
externas (no se cargan en el runtime del plugin).

Fuente: `src/skills/devhelper-*/SKILL.md`. **Viajan dentro de `main.js`**: el
plugin de esbuild de `scripts/skillsBundle.mjs` genera el módulo virtual
`virtual:devhelper-skills` (ruta relativa → contenido, tipado en
`src/types/virtual-skills.d.ts`) y `main.ts`, tras `onLayoutReady`, llama a
`installSkills` (`src/data/skillInstaller.ts`, puro) que las escribe con
`app.vault.adapter` en `<plugin>/skills/` sólo si cambian y nunca borra lo que
añada el usuario. Así llegan también a quien instala desde la tienda (que sólo
descarga main.js/manifest.json/styles.css). `esbuild.config.mjs` sigue copiando
el espejo `skills/` y `npm run update:test-vault` lo publica en el vault de prueba.

- `devhelper-dashboard` — núcleo: frontmatter universal, carpetas
  configurables, sanitización, regla Archivos/General, política de borrado,
  política de credenciales, plantillas.
- `devhelper-projects` — crear/renombrar/listar proyectos.
- `devhelper-tasks` — crear/cerrar/reabrir/reasignar tareas.
- `devhelper-notes` — crear/renombrar/reasignar notas simples.
- `devhelper-credentials` — listar `service`, contar entradas en claro,
  detectar maestra y delegar.
- `devhelper-files` — copiar/listar/borrar archivos del dashboard.
- `devhelper-general` — identificar el proyecto sombra `Projects/General/`.
- `devhelper-calendar` — crear/expandir eventos (rangos, recurrencias,
  reglas `allDay`/`time`).
- `devhelper-templates` — usar y sugerir plantillas configuradas (incluye `boton.md`).
- `devhelper-buttons` — crear/editar botones de la barra que ejecutan JavaScript
  (formato directa/menú, referencia de `ctx`, ejemplos y reglas).

**Reglas para los mantenedores**: cualquier cambio al modelo de datos
(frontmatter, props, carpetas, reglas de validación) debe actualizar la
skill correspondiente en el mismo commit. Si añades un nuevo subsistema,
crea `src/skills/devhelper-<área>/SKILL.md` y enlázalo desde
`devhelper-dashboard`.

**Reglas críticas para el frontmatter de las skills**: la `description:` debe
ir entrecomillada con `"` si contiene `: ` (colon + espacio dentro de
backticks). El parser YAML (`yaml`, y también `js-yaml` de los harnesses) rechaza escalares sin entrecomillar con esa forma.
El `description` es además donde el harness decide si carga la skill, así que
un fallo de parseo inutiliza la skill.

## Convenciones y reglas duras

- **Una mutación = un sólo cambio atómico en una prop.** Cada método de mutación opera
  sólo sobre la prop que controla: `type` en creación, `project` en creación de tarea /
  reasignación, `status` en cambio de estado. Nunca leer-y-reescribir el archivo
  completo; pasar siempre por `processFrontMatter`.
- **Sanitización de nombres de archivo** (en `ProjectTaskRepository`):
  `\ / : * ? " < > |` y `#` → `-`; colapsar `-` repetidos; trim `.`/espacios al borde;
  vacío → `"Untitled"`. En caso de colisión, sufija ` 2`, ` 3`, … antes de `.md`.
- **Borrado sólo a la papelera, con confirmación.** `deleteTask` / `deleteNote` /
  `deleteFile` / `deleteCalendarEvent` mandan a la papelera de Obsidian (recuperable,
  nunca borrado permanente) tras confirmación explícita (`ConfirmDeleteModal`).
  `deleteCredential` elimina la entrada de la nota `Credenciales.md` (también con
  confirmación). No hay borrado de proyectos ni de carpetas. No hay borrado silencioso.
- **Las notas Markdown son la única fuente de verdad.** No crees un store paralelo en
  la config del plugin; `data.json` sólo guarda las cinco carpetas configurables, el
  interruptor `allowButtonScripts`, el timeout de bloqueo y el material clave (`credSaltB64`, `credVerifier`). La sal y el
  verificador los gestiona el propio plugin al fijar/desbloquear la maestra; nunca los
  edites a mano ni los expongas en la UI.
- **Regla Archivos/General.** El proyecto sombra `Projects/General/General.md` se siembra
  automáticamente y nunca aparece en chips, favoritos, picker ni como selección directa.
  En modo «Todos» la sección Archivos muestra sólo los ficheros de General; en modo
  proyecto, sólo los de ese proyecto (`<Proyecto>/Archivos/`). Los binarios viven en el
  vault y se copian con `addFile` (con desambiguación); nunca se leen como notas.
- **Credenciales cifradas.** `service` en claro (es la clave de búsqueda); `user`,
  `password`, `url` y `notes` siempre cifrados (`enc:v1:…`) antes de persistir. La clave
  derivada vive sólo en `CredentialSession` en memoria, con auto-bloqueo por timeout
  configurable. Sin sesión desbloqueada no hay lectura ni escritura de secretos: la vista
  muestra sólo `service`. Las entradas heredadas en claro se marcan con `needsMigration`
  y se migran en un clic (`migratePlaintextCredentials`).
- **Rango + recurrencia se expande virtual, nunca se materializa.** Las ocurrencias de
  un evento (`date..endDate` inclusivo y `daily|weekly|monthly|yearly`) se calculan en
  memoria con `expandOccurrences` limitadas al mes pintado (sin `recurrenceEnd` topa a
  6 meses desde `date`); no se crean notas por expansión. `updateCalendarEvent` sólo
  muta frontmatter vía `CalendarEventPatch` (`null` borra una propiedad opcional); el
  título se edita abriendo la nota (renombrar el archivo es recrear) y el cuerpo se
  edita directo en Obsidian, igual que tareas y notas simples.
- **Las propiedades del usuario y el cuerpo se preservan al editar.** Es un requisito
  del spec, no una nice-to-have.
- **Todo el texto UI es en español** (panel, modales, issues, mensajes de error).

## Verificación local antes de commit

```bash
npm run typecheck   # debe quedar limpio
npm test            # 383/383 verde
npm run build       # emite main.js
git status --short  # ver qué se va a commitear
```

Luego `git log -5` para confirmar mensajes siguiendo conventional-commits Spanish
(`build:`, `feat:`, `fix:`, `docs:`).

## Releases

Las releases las crea GitHub Actions (`.github/workflows/release.yml`) al hacer push de
un tag igual a la versión del manifest (sin `v`). Flujo:

```bash
npm version patch          # sube package.json, manifest.json y versions.json + commit + tag
git push origin master --follow-tags
```

El release adjunta `main.js`, `manifest.json` y `styles.css`. `minAppVersion` es 1.9.0
porque el plugin siembra archivos `.base` (Bases). La tienda sólo distribuye esos tres
archivos: las skills van embebidas en `main.js` (ver «Skills de IA distribuidas»),
sin zip aparte (la revisión de Obsidian marca los assets extra).

## Habilidades (skills) cargadas en este harness

- `obsidian-cli` — para interactuar con un vault Obsidian abierto (lectura, escritura,
  comandos del plugin, eval, screenshots, reload).
- `subagent-driven-development` — flujo de implementación por tareas con revisión por
  revisor. Usado para entregar la V1; el estado del plan vive en git (8 commits).

## Vault de trabajo

`D:\vault\` es el vault personal (proyectos de `D:\proyects`) y tiene el plugin copiado en
`.obsidian/plugins/devhelper-dashboard/`. Para actualizarlo tras un cambio
usa `npm run update:test-vault` (hace build + copia `main.js`,
`manifest.json` y `styles.css` al vault e intenta recargar el plugin).
Para verificar manualmente:

1. Abrir Obsidian apuntando a ese vault
   (`obsidian://open?path=D:\vault` o desde el selector de
   vaults).
2. Activar el plugin **DevHelper Dashboard** en Settings → Community plugins.
3. Ejecutar el comando **Abrir el dashboard de proyectos y tareas** (o pulsar el
   icono de ribbon `layout-dashboard`).
4. El plugin siembra automáticamente el proyecto sombra `Projects/General/` al primer
   uso (Archivos globales y credenciales compartidas viven ahí).

El theme se desarrolla en su propio repo
(`D:\proyects\obsidian-devhelper-theme`, público en
`DidierPiracocaCampos/obsidian-devhelper-theme`) y se instala en
`D:\vault\.obsidian\themes\DevHelper\` (copiar `manifest.json` y `theme.css`). Es un vault con datos reales: no borrarlo
ni commitearlo al repo.

## Documentos de diseño

- Spec: `docs/superpowers/specs/2026-10-04-obsidian-project-dashboard-design.md`
- Plan ejecutado: `docs/superpowers/plans/2026-10-04-devhelper-dashboard-v1.md`
- Spec V2 (estructura de carpetas por proyecto, plantillas y credenciales):
  `docs/superpowers/specs/2026-10-17-projects-structure-design.md`
- Plan V2 (pendiente de ejecutar):
  `docs/superpowers/plans/2026-10-17-projects-structure-v2.md`
- Spec V3 (favoritos + vista «Todos»):
  `docs/superpowers/specs/2026-10-17-project-favorites-selector-design.md`
- Plan V3 ejecutado:
  `docs/superpowers/plans/2026-10-17-project-favorites-selector.md`
- Spec Archivos + proyecto sombra General:
  `docs/superpowers/specs/2026-10-18-archivos-y-proyecto-general-design.md`
- Plan Archivos + General ejecutado:
  `docs/superpowers/plans/2026-10-18-archivos-y-proyecto-general.md`
- Spec credenciales cifradas con maestra global:
  `docs/superpowers/specs/2026-10-18-encrypted-credentials-design.md`
- Plan credenciales ejecutado:
  `docs/superpowers/plans/2026-10-18-encrypted-credentials.md`
- Plan unificación main + Archivos + credenciales (Task 6, este cierre):
  `docs/superpowers/plans/2026-10-18-unify-main-archivos-credentials.md`
- Spec calendario mensual con vista propia:
  `docs/superpowers/specs/2026-10-19-calendario-mensual-design.md`
- Plan calendario mensual ejecutado:
  `docs/superpowers/plans/2026-10-19-calendario-mensual.md`
- Spec botones configurables de la barra:
  `docs/superpowers/specs/2026-11-09-botones-barra-design.md`
- Plan botones de la barra:
  `docs/superpowers/plans/2026-11-09-botones-barra.md`

Si recibes un plan nuevo en el mismo formato, emplea `superpowers:subagent-driven-development`
(o `superpowers:executing-plans` si no hay subagentes disponibles) para entregarlo
tarea por tarea, con ledger en
`.superpowers/sdd/<plan-basename>/progress.md`. Lee **primero** este AGENTS.md, luego
el spec, luego el plan, antes de tocar código.
