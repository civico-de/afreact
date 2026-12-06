import templates from "./views.gen.json";

const views: Readonly<Record<string, { source: string; replacement: string }>> = templates;

/** Match the result of the installed Angular template request, including site overrides. */
export function compiledPartial(path: string, html: unknown): string | undefined {
  const view = Object.hasOwn(views, path) ? views[path] : undefined;
  return view && view.source === html ? view.replacement : undefined;
}
