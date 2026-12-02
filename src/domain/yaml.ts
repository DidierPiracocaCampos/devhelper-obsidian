/**
 * Único punto de entrada YAML del plugin (sobre el paquete `yaml`, sin
 * dependencias; sustituye a `js-yaml`, que la revisión de Obsidian pide
 * reemplazar). Puro: sin imports de Obsidian.
 *
 * Mantiene el comportamiento del que dependen los parsers:
 *  - fechas sin comillas (`created: 2026-01-15`) llegan como `Date`
 *    (etiqueta `timestamp`, como hacía `js-yaml`);
 *  - `yes`/`no` siguen siendo texto (esquema YAML 1.2 core);
 *  - un YAML vacío devuelve `null`; uno roto lanza (los llamadores lo
 *    convierten en issue).
 */
import { parse, stringify } from "yaml";

export function loadYaml(source: string): unknown {
  return parse(source, { customTags: ["timestamp"] });
}

/** Serializa sin plegar líneas largas (equivale a `lineWidth: -1` de js-yaml). */
export function dumpYaml(value: unknown): string {
  return stringify(value, { customTags: ["timestamp"], lineWidth: 0 });
}
