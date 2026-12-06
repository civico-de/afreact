import type { AngularAssets } from "../angular/island";
import { api4 } from "../api/civi";
import type { QueryClient } from "@tanstack/react-query";
import { compileBundle, isModuleFile, type BundleVars, type ModuleFile } from "./bundle";
import type { CheckoutSettings } from "./fields/CheckoutBlock";
import type { SimilarContactSettings } from "./similarContacts";
import { isElement, type FormDefinition, type LayoutNode } from "./types";

/**
 * Where <afreact-form source="…"> takes its layout from: auto (default: page → bundle → api),
 * the Afreact.getForm API, the page (Civi\Afreact\Assets::layouts), or the compiled Angular module file.
 */
export type LayoutSource = "auto" | "api" | "page" | "bundle";

export function layoutSource(value: string | null): LayoutSource {
  if (value === null || value === "auto") return "auto";
  if (value === "api" || value === "page" || value === "bundle") return value;
  throw new Error(`Unknown layout source "${value}"`);
}

/** Resolves "auto" to the fastest preloaded source available for `name` (page → bundle → api). */
export function resolveSource(name: string, source: LayoutSource): Exclude<LayoutSource, "auto"> {
  if (source !== "auto") return source;
  const available = vars();
  if (available.layouts?.[name]) return "page";
  if (available.bundle?.url && available.bundle.forms[name]) return "bundle";
  return "api";
}

export interface CompiledElementAsset {
  element: string;
  moduleUrl: string;
}

export interface AfreactVars {
  /** Verified component modules for otherwise unsupported, empty elements. */
  compiledElements?: Record<string, CompiledElementAsset>;
  layouts?: Record<string, FormDefinition | { error: string }>;
  tabPermissions?: Record<string, boolean>;
  bundle?: BundleVars;
  /** The site's default for Location fields (Civi\Afreact\Assets::load). */
  distanceUnit?: string;
  /** Civi\Checkout\Afform::getSettings(), while contributions through forms are enabled. */
  afCheckout?: CheckoutSettings;
  /** The running core's version (Civi\Afreact\Assets::load). */
  coreVersion?: string;
  /** Civi\Afform\DuplicateContactCheck::getSettings() from 6.21 (Civi\Afreact\Assets::load). */
  similarContacts?: SimilarContactSettings;
  /** chart_kit's scripts and styles in load order, or why they cannot load, while it is enabled. */
  chartKit?: { scripts: string[]; styles: string[] } | { error: string };
  /** Smart Chart's display module and its ECharts bundle. */
  smartChart?:
    | { angular: AngularAssets; bundle: { scripts: string[]; styles: string[] } }
    | { error: string };
}

function vars(): AfreactVars {
  return window.CRM.vars?.afreact ?? {};
}

function notProvided(source: LayoutSource): Error {
  return new Error(
    `The page provides no layouts for source="${source}" (Civi\\Afreact\\Assets::layouts).`,
  );
}

function forbidden(name: string): Error {
  return new Error(ts('Form "%1" does not exist or you may not open it.', { 1: name }));
}

async function moduleFile(url: string): Promise<ModuleFile> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) throw new Error(ts("Loading %1 failed: %2", { 1: url, 2: response.status }));
  const file: unknown = await response.json();
  if (!isModuleFile(file)) throw new Error(ts("%1 is no Angular module file.", { 1: url }));
  return file;
}

export async function loadDefinition(
  name: string,
  source: LayoutSource,
  client: QueryClient,
): Promise<FormDefinition> {
  const resolved = resolveSource(name, source);
  if (resolved === "page") {
    const layouts = vars().layouts;
    if (!layouts) throw notProvided(resolved);
    const layout = layouts[name];
    if (!layout) throw forbidden(name);
    if ("error" in layout) throw new Error(layout.error);
    return layout;
  }
  if (resolved === "bundle") {
    const bundle = vars().bundle;
    if (!bundle) throw notProvided(resolved);
    const { url } = bundle;
    if (url === null || !bundle.forms[name]) throw forbidden(name);
    // Every form on the page shares one file and one request.
    const file = await client.fetchQuery({
      queryKey: ["afreact-bundle", url],
      queryFn: () => moduleFile(url),
    });
    const form = compileBundle(bundle, file, name);
    return { ...form, layout: await labelDisplays(form.layout) };
  }
  const [form] = await api4<FormDefinition>("Afreact", "getForm", { name });
  if (!form) throw new Error(ts("Form %1 was not returned.", { 1: name }));
  return form;
}

/** Names each embedded display as Civi\Afreact\EmbeddedDisplay does. deviation:form-display-named */
function labelDisplays(nodes: LayoutNode[]): Promise<LayoutNode[]> {
  return Promise.all(
    nodes.map(async (node) => {
      if (!isElement(node)) return node;
      const element = { ...node };
      const search = element["search-name"];
      if (element["#tag"].startsWith("crm-search-display-") && element.settings !== undefined)
        element["display-label"] =
          typeof search === "string" && search !== ""
            ? await displayLabel(search, element["display-name"])
            : "";
      if (element["#children"]) element["#children"] = await labelDisplays(element["#children"]);
      return element;
    }),
  );
}

async function displayLabel(search: string, display: unknown): Promise<string> {
  const select = ["label"];
  const [found] =
    typeof display === "string" && display !== ""
      ? await api4<{ label?: string }>("SearchDisplay", "get", {
          select,
          where: [
            ["name", "=", display],
            ["saved_search_id.name", "=", search],
          ],
        })
      : await api4<{ label?: string }>("SearchDisplay", "getDefault", {
          savedSearch: search,
          select,
        });
  return found?.label ?? "";
}
