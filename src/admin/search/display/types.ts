/** The display types whose settings the React DisplayEditor knows. */
const DISPLAY_EDITOR_TYPES = new Set([
  "table",
  "list",
  "grid",
  "autocomplete",
  "entity",
  "batch",
  "tree",
  "chart-kit",
]);

export const hasDisplayEditor = (type: string) => DISPLAY_EDITOR_TYPES.has(type);
