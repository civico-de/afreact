/** Version gates for core changes; the builder and the renderer each know the running version. */

/** Core reads and writes conditions as JSON with tokens instead of data paths. */
export const TOKEN_EXPRESSIONS = { "6.22": "6.22.alpha1" };

/** An entity-less af-fieldset is named after its search and display, `search.display`. */
export const SEARCH_FIELDSET_NAMES = { "6.22": "6.22.alpha1" };

/**
 * Whether the core a renderer page runs on has the change; Civi\Afreact\Assets::load() tells
 * every such page its version, and a page without one counts as older than any gate.
 */
export function renderedCoreHas(firstOnBranch: Record<string, string>): boolean {
  const version = window.CRM.vars?.afreact?.coreVersion;
  return version !== undefined && coreHas(version, firstOnBranch);
}

/**
 * Whether the running core has a change that reached each branch in a release of its own:
 * `firstOnBranch` maps a minor (`6.19`) to the first patch carrying it (`6.19.2`). A minor
 * missing from the map has it when it is newer than every listed one.
 */
export function coreHas(version: string, firstOnBranch: Record<string, string>): boolean {
  const running = parse(version);
  const minor = `${String(running[0])}.${String(running[1])}`;
  const first = firstOnBranch[minor];
  if (first !== undefined) return compare(running, parse(first)) >= 0;
  return Object.keys(firstOnBranch).every((listed) => compare(running, parse(`${listed}.0`)) > 0);
}

/** Major, minor, patch; an alpha or beta counts as before its .0. */
function parse(version: string): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(?:(\d+)|(alpha|beta)\d*)/.exec(version);
  if (!match) throw new Error(`Unreadable CiviCRM version "${version}"`);
  return [Number(match[1]), Number(match[2]), match[3] === undefined ? -1 : Number(match[3])];
}

function compare(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}
