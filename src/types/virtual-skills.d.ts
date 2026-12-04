/**
 * Módulo virtual que genera esbuild (`scripts/skillsBundle.mjs`) con las
 * skills de IA de `src/skills/`: ruta relativa (`devhelper-x/SKILL.md`) →
 * contenido del fichero.
 */
declare module "virtual:devhelper-skills" {
  const files: Readonly<Record<string, string>>;
  export default files;
}
