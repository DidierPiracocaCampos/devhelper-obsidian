import { describe, expect, test } from "vitest";
import {
  atRuleBodies,
  decls,
  onlyAtRule,
  readStyles,
  ruleBody,
  ruleBodyContaining,
  splitSections,
  stripComments,
} from "./helpers/cssBlocks";

const raw = readStyles();
const css = stripComments(raw);
const { dashboard } = splitSections(raw);

const C640 = /^@container devhelper-dashboard \(max-width: 640px\)$/;
const C380 = /^@container devhelper-dashboard \(max-width: 380px\)$/;

describe("dashboard: base de container queries", () => {
  test("declara la hoja del dashboard como contenedor", () => {
    const body = ruleBody(
      css,
      '.workspace-leaf-content[data-type="devhelper-dashboard"]',
    );
    expect(decls(body)).toContain("container: devhelper-dashboard / inline-size");
  });

  test("usa container queries y no @media de ancho", () => {
    expect(atRuleBodies(dashboard, /^@media[^{]*\((max|min)-width/)).toHaveLength(0);
  });

  test("compacto apila en columna", () => {
    const body = onlyAtRule(dashboard, C640);
    expect(decls(ruleBody(body, ".devhelper-dashboard-root"))).toContain(
      "flex-direction: column",
    );
  });

  test("mínimo apila la tarjeta", () => {
    const body = onlyAtRule(dashboard, C380);
    expect(decls(ruleBody(body, ".devhelper-task-card"))).toContain(
      "flex-direction: column",
    );
  });

  test("escritorio (>900px) cabe en la hoja: tareas 3fr, inferior 2fr", () => {
    const desktop = onlyAtRule(
      dashboard,
      /^@container devhelper-dashboard \(min-width: 901px\)$/,
    );
    expect(decls(ruleBody(desktop, ".devhelper-dashboard-root"))).toContain(
      "grid-template-rows: auto minmax(auto, 3fr) minmax(200px, 2fr) auto",
    );
    expect(
      decls(ruleBodyContaining(desktop, ".devhelper-credential-list")),
    ).toContain("max-height: none");
  });

  test("escritorio: el rail fija el mínimo y el calendario no encoge", () => {
    const desktop = onlyAtRule(
      dashboard,
      /^@container devhelper-dashboard \(min-width: 901px\)$/,
    );
    expect(decls(ruleBody(desktop, ".devhelper-side-column"))).toContain(
      "min-height: auto",
    );
    expect(
      decls(ruleBody(desktop, ".devhelper-side-column .devhelper-calendar")),
    ).toContain("flex: 1 0 auto");
    expect(
      decls(ruleBody(desktop, ".devhelper-calendar .devhelper-calendar-agenda")),
    ).toEqual(expect.arrayContaining(["flex: 1 1 0", "flex-flow: column wrap"]));
  });

  test("escritorio: chips y buscador comparten una sola fila", () => {
    const desktop = onlyAtRule(
      dashboard,
      /^@container devhelper-dashboard \(min-width: 901px\)$/,
    );
    expect(decls(ruleBody(desktop, ".devhelper-topbar"))).toContain(
      "flex-wrap: nowrap",
    );
    expect(decls(ruleBody(desktop, ".devhelper-chip-list"))).toEqual(
      expect.arrayContaining(["flex-wrap: nowrap", "overflow-x: auto"]),
    );
  });

  test("flechas «‹ ›» de favoritos: ocultas salvo con chips fuera de vista", () => {
    expect(decls(ruleBody(dashboard, ".devhelper-chip-list .devhelper-chip-nav"))).toEqual(
      expect.arrayContaining(["display: none", "position: sticky"]),
    );
    expect(
      decls(
        ruleBodyContaining(
          dashboard,
          ".devhelper-chip-list.has-more-right .devhelper-chip-nav--next",
        ),
      ),
    ).toContain("display: inline-flex");
    expect(
      decls(
        ruleBodyContaining(
          dashboard,
          ".devhelper-chip-list.has-more-left .devhelper-chip-nav--prev",
        ),
      ),
    ).toContain("display: inline-flex");
  });
});


const C900 = /^@container devhelper-dashboard \(max-width: 900px\)$/;

describe("dashboard: escalón medio (≤900px)", () => {
  test("medio: tareas + rail, calendario debajo", () => {
    const body = onlyAtRule(dashboard, C900);
    expect(decls(ruleBody(body, ".devhelper-dashboard-root"))).toContain(
      "grid-template-columns: 1fr auto",
    );
    expect(decls(ruleBody(body, ".devhelper-side-column"))).toContain(
      "grid-column: 1 / -1",
    );
  });

  test("medio: el mini-calendario reparte los días", () => {
    const body = onlyAtRule(dashboard, C900);
    expect(
      decls(ruleBody(body, ".devhelper-calendar .devhelper-calendar-day")),
    ).toContain("flex: 1 1 0");
    expect(decls(ruleBody(body, ".devhelper-calendar-weekdays span"))).toContain(
      "flex: 1 1 0",
    );
  });

  test("el buscador nunca supera su contenedor", () => {
    expect(decls(ruleBody(dashboard, ".devhelper-search-wrap"))).toContain(
      "max-width: 100%",
    );
  });
});

describe("dashboard: escalón compacto (≤640px)", () => {
  const body = () => onlyAtRule(dashboard, C640);

  test("chips en una fila desplazable en compacto", () => {
    const list = decls(ruleBody(body(), ".devhelper-chip-list"));
    expect(list).toContain("flex-wrap: nowrap");
    expect(list).toContain("overflow-x: auto");
    expect(list).toContain("scrollbar-width: none");
    expect(decls(ruleBody(body(), ".devhelper-chip-list .devhelper-chip"))).toContain(
      "flex: 0 0 auto",
    );
  });

  test("la raíz compacta no desborda en horizontal", () => {
    const root = decls(ruleBody(body(), ".devhelper-dashboard-root"));
    expect(root).toContain(
      "padding: 8px 12px calc(16px + env(safe-area-inset-bottom))",
    );
    expect(root).toContain("min-width: 0");
    expect(decls(ruleBody(body(), ".devhelper-task-main"))).toContain("min-width: 0");
  });

  test("el buscador ocupa la fila", () => {
    const search = decls(
      ruleBody(body(), ".devhelper-topbar-controls .devhelper-search-wrap"),
    );
    expect(search).toContain("width: 100%");
    expect(search).toContain("height: 44px");
  });

  test("paneles más compactos", () => {
    const tasks = decls(ruleBody(body(), ".devhelper-tasks-panel"));
    expect(tasks).toContain("padding: 12px 14px");
    expect(tasks).toContain("border-radius: 16px");
    expect(decls(ruleBody(body(), ".devhelper-section"))).toContain(
      "padding: 12px 14px",
    );
  });

  test("sin pista Ctrl+K en compacto ni en móvil", () => {
    expect(decls(ruleBody(body(), ".devhelper-search-hint"))).toContain("display: none");
    expect(decls(ruleBody(dashboard, ".is-mobile .devhelper-search-hint"))).toContain(
      "display: none",
    );
  });
});

describe("dashboard: táctil y móvil", () => {
  test("objetivos táctiles ≥ 40px", () => {
    const coarse = onlyAtRule(dashboard, /^@media \(pointer: coarse\)$/);
    for (const selector of [
      ".devhelper-task-actions .devhelper-icon-button",
      ".devhelper-chip-list .devhelper-chip-add",
      ".devhelper-calendar .devhelper-calendar-header .devhelper-icon-button",
    ]) {
      const d = decls(ruleBodyContaining(coarse, selector));
      expect(d, selector).toContain("min-width: 40px");
      expect(d, selector).toContain("min-height: 40px");
    }
  });

  // 7 × 40px + huecos no caben en la tarjeta del rail a 360px: el día sólo
  // gana alto y el ancho lo reparte el flex del escalón medio.
  test("días del mini-calendario: alto táctil, ancho repartido", () => {
    const coarse = onlyAtRule(dashboard, /^@media \(pointer: coarse\)$/);
    const d = decls(
      ruleBodyContaining(coarse, ".devhelper-calendar .devhelper-calendar-day"),
    );
    expect(d).toContain("min-height: 40px");
    expect(d).not.toContain("min-width: 40px");
  });

  test("inputs a 16px en móvil", () => {
    for (const selector of [
      ".is-mobile .devhelper-task-filters .devhelper-task-search",
      ".is-mobile .devhelper-search-wrap .devhelper-search",
      // Los <select> de filtro también hacen zoom en iOS por debajo de 16px.
      ".is-mobile .devhelper-task-filters .devhelper-task-status-select",
      ".is-mobile .devhelper-task-filters .devhelper-task-kind-select",
    ]) {
      expect(decls(ruleBodyContaining(dashboard, selector)), selector).toContain(
        "font-size: 16px",
      );
    }
    expect(
      decls(ruleBodyContaining(dashboard, ".is-mobile .devhelper-task-filters .devhelper-task-search")),
    ).toContain("height: 40px");
  });
});

describe("dashboard: «hoy» del mini-calendario sigue redondo", () => {
  // En ≤900px el día se estira (flex: 1 1 0): con border-radius: 50% el
  // relleno de «hoy» salía ovalado. El círculo se pinta como fondo radial
  // ajustado al lado corto, así es redondo con cualquier ancho.
  test("hoy usa un fondo radial en el escalón medio", () => {
    const today = decls(
      ruleBody(onlyAtRule(dashboard, C900), ".devhelper-calendar .devhelper-calendar-day.is-today"),
    );
    expect(today).toContain(
      "background: radial-gradient(circle closest-side, #18181b 96%, transparent 100%)",
    );
    expect(today).toContain("background-color: transparent");
  });
});

describe("styles.css: lint de la revisión de Obsidian", () => {
  // La revisión de community.obsidian.md marca `:has` por invalidación amplia
  // de selectores; las etiquetas usan la clase `has-badges` en su lugar.
  test("sin la pseudo-clase :has", () => {
    expect(raw).not.toMatch(/:has\(/);
  });
});
