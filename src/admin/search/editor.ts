import { isRecord } from "../../api/civi";
import { getEntity, parseExpr, type ApiParams, type SearchInfo } from "./expr";
import type { SearchAdminMetadata } from "./meta";
import { coreHas } from "../../coreVersion";
import { invalidDefaults } from "./display/model";
import { setsOf } from "./entitySets";

export interface SmartGroup {
  trashed?: boolean;
  id?: number;
  title: string;
  description: string;
  visibility: string;
  /** APIv4 may answer with numbers or numeric strings. */
  group_type: (string | number)[];
  [key: string]: unknown;
}

/** Marks stored groups for deletion, restores them, or drops a group that was never saved. */
export function toggleGroup(groups: SmartGroup[]): SmartGroup[] {
  const first = groups[0];
  if (!first?.id && !first?.trashed) return [];
  return groups.map(({ trashed, ...group }) => (trashed ? group : { ...group, trashed: true }));
}

/** An unsaved display's identity in the editor; JSON and structuredClone leave it out. */
export const DISPLAY_KEY = Symbol("display");
let displayCount = 0;

/** The display marked as a new one of its own, so edits made while a save runs find it again. */
export const newDisplay = (display: EditorDisplay): EditorDisplay => ({
  ...display,
  [DISPLAY_KEY]: ++displayCount,
});

export interface EditorDisplay {
  [DISPLAY_KEY]?: number;
  id?: number;
  name?: string;
  label: string;
  type: string;
  settings?: Record<string, unknown>;
  acl_bypass?: boolean;
  trashed?: boolean;
  [key: string]: unknown;
}

export interface EditorSearch extends SearchInfo {
  id?: number;
  name?: string;
  label: string;
  description?: string | null;
  is_template: boolean;
  expires_date?: string | null;
  timeout?: number | null;
  form_values: { join: Record<string, string>; [key: string]: unknown };
  tag_id: number[];
  groups: SmartGroup[];
  displays: EditorDisplay[];
}

const TAG_JOIN = [
  "EntityTag AS entity_tag",
  "LEFT",
  ["entity_tag.entity_table", "=", '"civicrm_saved_search"'],
  ["id", "=", "entity_tag.entity_id"],
];

/** The SavedSearch fields the editor reads and saves, each with the core it arrived in (coreHas()). */
export const SAVED_SEARCH_FIELDS: Record<string, Record<string, string>> = {
  label: {},
  description: {},
  api_entity: {},
  api_params: {},
  form_values: {},
  is_template: {},
  expires_date: {},
  timeout: {},
};

/** The SavedSearch.get core's edit and clone routes resolve, with groups and displays chained. */
export function loadParams(id: number, mode: "edit" | "clone", version: string): object {
  const base = Object.keys(SAVED_SEARCH_FIELDS).filter((field) =>
    coreHas(version, SAVED_SEARCH_FIELDS[field] ?? {}),
  );
  const tags = "GROUP_CONCAT(DISTINCT entity_tag.tag_id) AS tag_id";
  const where = [["saved_search_id", "=", "$id"]];
  return {
    select: mode === "edit" ? ["id", "name", ...base, tags] : [...base, tags],
    where: [["id", "=", id]],
    join: [TAG_JOIN],
    groupBy: ["id"],
    chain:
      mode === "edit"
        ? {
            groups: [
              "Group",
              "get",
              {
                select: ["id", "title", "description", "visibility", "group_type", "custom.*"],
                where,
              },
            ],
            displays: ["SearchDisplay", "get", { select: ["*", "is_autocomplete_default"], where }],
          }
        : { displays: ["SearchDisplay", "get", { select: ["label", "type", "settings"], where }] },
  };
}

const isApiParams = (value: unknown): value is ApiParams =>
  isRecord(value) &&
  Array.isArray(value.select) &&
  value.select.every((col) => typeof col === "string");
const isDisplay = (value: unknown): value is EditorDisplay =>
  isRecord(value) && typeof value.type === "string" && typeof value.label === "string";
const isGroup = (value: unknown): value is SmartGroup =>
  isRecord(value) && typeof value.title === "string";

/** $onInit: missing lists become empty, and PHP's `[]` for an empty pager becomes `{}` again. */
export function normalize(raw: Record<string, unknown>): EditorSearch {
  const record = structuredClone(raw);
  const apiEntity = record.api_entity;
  const apiParams = record.api_params;
  if (typeof apiEntity !== "string" || !isApiParams(apiParams))
    throw new Error(ts("The saved search has no entity or no select clause."));
  const formValues = isRecord(record.form_values) ? record.form_values : {};
  const join = isRecord(formValues.join) ? formValues.join : {};
  // Dropping a malformed display would delete it on save, so it stops the load instead.
  const displays = (Array.isArray(record.displays) ? record.displays : []).map((display, index) => {
    if (!isDisplay(display))
      throw new Error(ts("Display %1 of the saved search is malformed.", { 1: index + 1 }));
    const settings = display.settings;
    if (settings && Array.isArray(settings.pager)) settings.pager = {};
    return display;
  });
  const tags = Array.isArray(record.tag_id) ? record.tag_id.map(Number) : [];
  return {
    ...record,
    api_entity: apiEntity,
    api_params: apiParams,
    label: typeof record.label === "string" ? record.label : "",
    is_template: record.is_template === true,
    form_values: {
      ...formValues,
      join: Object.fromEntries(Object.entries(join).map(([k, v]) => [k, String(v)])),
    },
    tag_id: tags,
    groups: (Array.isArray(record.groups) ? record.groups : []).map((group) => {
      if (!isGroup(group)) throw new Error(ts("The smart group of the saved search is malformed."));
      return {
        ...group,
        group_type: Array.isArray(group.group_type) ? group.group_type : [],
        description: typeof group.description === "string" ? group.description : "",
      };
    }),
    displays,
  };
}

/** searchCreate plus $onInit's create defaults; URL params and label take precedence. */
export function newSearch(
  meta: SearchAdminMetadata,
  entityName: string,
  options: { isTemplate?: boolean; params?: ApiParams; label?: string } = {},
): EditorSearch {
  const entity = getEntity(meta, entityName);
  if (!entity) throw new Error(ts("Unknown entity %1.", { 1: entityName }));
  const defaults: ApiParams = {
    version: 4,
    select: [...(entity.default_columns ?? [])],
    orderBy: {},
    where: [],
  };
  for (const param of ["groupBy", "join", "having"])
    if (entity.params?.includes(param)) defaults[param] = [];
  return {
    api_entity: entityName,
    api_params: options.params ?? defaults,
    label: options.label ?? "",
    is_template: options.isTemplate ?? false,
    form_values: { join: {} },
    tag_id: [],
    groups: [],
    displays: [],
  };
}

/** searchClone: a copy keeps its kind with "(copy)"; a search from a template starts unnamed. */
export function cloneSearch(source: EditorSearch, makeTemplate: boolean): EditorSearch {
  const sameKind = source.is_template === makeTemplate;
  const { id: _id, name: _name, ...rest } = structuredClone(source);
  const copy = ts("(copy)");
  return {
    ...rest,
    label: sameKind ? `${source.label} ${copy}` : makeTemplate ? source.label : "",
    is_template: makeTemplate,
    groups: [],
    displays: rest.displays.map(({ id: _did, ...display }) =>
      newDisplay({
        ...display,
        acl_bypass: false,
        label: sameKind ? `${display.label} ${copy}` : display.label,
      }),
    ),
  };
}

export interface EditorError {
  message: string;
  tab?: string;
}

const INT_UNSIGNED_MAX = 4294967295;
/** The aggregates core marks preservesEntityReference, for cores whose metadata lacks the flag. */
const KEEPS_ID = ["MIN", "MAX", "GROUP_FIRST", "GROUP_NTH"];

export const validTimeout = (timeout: unknown) =>
  timeout === null ||
  timeout === undefined ||
  (Number.isInteger(timeout) && Number(timeout) >= 0 && Number(timeout) <= INT_UNSIGNED_MAX);

export function validate(
  meta: SearchAdminMetadata,
  search: EditorSearch,
  groupExists: boolean,
): EditorError[] {
  const required = (label: string) => ts("%1 is a required field.", { 1: label });
  const errors: EditorError[] = [];
  if (!search.label) errors.push({ message: required(ts("Search Label")) });
  if (groupExists && !search.groups[0]?.title)
    errors.push({ message: required(ts("Group Title")), tab: "group" });
  // Core reads the members from the first column of the search and of each set.
  // deviation:smart-group-aggregate-refused
  const firstColumns = [
    search.api_params.select[0],
    ...setsOf(search.api_params).map((set) => set[3].select[0]),
  ];
  const counted = groupExists
    ? firstColumns
        .map((column) => parseExpr(meta, column ?? "", search).fn)
        .find(
          (fn) =>
            fn?.category === "aggregate" &&
            !(fn.preservesEntityReference ?? KEEPS_ID.includes(fn.name)),
        )
    : undefined;
  if (counted)
    errors.push({
      message: ts(
        "The contact column of a smart group must hold contact IDs, not a %1. Group by the contact ID, or choose a function such as Min for this column.",
        { 1: counted.title },
      ),
      tab: "group",
    });
  // The column is int unsigned. deviation:search-timeout-invalid-blocks-save
  if (!validTimeout(search.timeout))
    errors.push({
      message: ts("Query Timeout must be a whole number of seconds, 0 or more."),
      tab: "settings",
    });
  search.displays.forEach((display, index) => {
    const tab = `display_${String(index)}`;
    if (display.trashed) return;
    if (!display.label) errors.push({ message: required(ts("Display Label")), tab });
    for (const label of invalidDefaults({ meta, search }, display.settings))
      errors.push({
        message: ts("The default value of %1 is not a valid number.", { 1: label }),
        tab,
      });
  });
  return errors;
}

/** save(): the API calls core sends, keyed as in its batch. */
export function savePayload(
  search: EditorSearch,
  groupExists: boolean,
  preSave?: (displays: EditorDisplay[], calls: Record<string, unknown[]>) => void,
): Record<string, unknown[]> {
  const { groups, displays, tag_id: tags, ...record } = structuredClone(search);
  const calls: Record<string, unknown[]> = {};
  const chain: Record<string, unknown[]> = {};
  const deletions: Record<string, unknown[]> = {};
  if (groupExists)
    chain.groups = ["Group", "save", { defaults: { saved_search_id: "$id" }, records: groups }];
  else if (record.id)
    deletions.deleteGroup = ["Group", "delete", { where: [["saved_search_id", "=", record.id]] }];
  const kept = displays.filter((display) => !display.trashed);
  if (kept.length) preSave?.(kept, calls);
  if (kept.length)
    chain.displays = [
      "SearchDisplay",
      "replace",
      {
        where: [["saved_search_id", "=", "$id"]],
        records: kept,
        reload: ["*", "is_autocomplete_default"],
      },
    ];
  else if (record.id)
    deletions.deleteDisplays = [
      "SearchDisplay",
      "delete",
      { where: [["saved_search_id", "=", record.id]] },
    ];
  const tagWhere = [
    ["entity_id", "=", "$id"],
    ["entity_table", "=", "civicrm_saved_search"],
  ];
  if (tags.length)
    chain.tag_id = [
      "EntityTag",
      "replace",
      {
        where: tagWhere,
        match: ["entity_id", "entity_table", "tag_id"],
        records: tags.map((id) => ({ tag_id: id })),
      },
    ];
  else if (record.id) chain.tag_id = ["EntityTag", "delete", { where: tagWhere }];
  calls.saved = ["SavedSearch", "save", { records: [record], chain }, 0];
  return { ...calls, ...deletions };
}

const clauseUsesField = (clause: unknown, field: string): boolean =>
  Array.isArray(clause) &&
  (clause[0] === field ||
    (clause[3] === true && clause[2] === field) ||
    (Array.isArray(clause[1]) && clause[1].some((sub: unknown) => clauseUsesField(sub, field))));

/** onChangeSelect: a removed column leaves orderBy and having with it, and columns stay unique. */
// deviation:removed-column-prunes-sort
/** The key a column goes by in sorts and displays: its alias, with a suffix where it has one. */
const columnKey = (expr: string): string => expr.split(" AS ").at(-1) ?? expr;
const aliasOf = (expr: string): string => columnKey(expr).split(":")[0] ?? "";

/**
 * Columns whose alias changed in place, as crmSearchAdmin's select watcher finds them: same
 * position, same count, and neither expression appears on the other side.
 */
function renamedAliases(before: string[], after: string[]): [string, string][] {
  if (before.length !== after.length) return [];
  return after.flatMap((expr, index) => {
    const old = before[index] ?? "";
    if (old === expr || after.includes(old) || before.includes(expr)) return [];
    const [from, to] = [aliasOf(old), aliasOf(expr)];
    return from === to ? [] : [[from, to] as [string, string]];
  });
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** cascadeAliasChange(): a renamed alias follows into sorting, having and every display. */
function renameAlias(search: EditorSearch, params: ApiParams, from: string, to: string) {
  const renamedKey = (name: string) =>
    name.replace(new RegExp(`^${escaped(from)}(:|$)`), `${to}$1`);
  const key = (value: unknown) => (typeof value === "string" ? renamedKey(value) : value);
  const tokens = (value: unknown) =>
    typeof value === "string"
      ? value.replace(new RegExp(`\\[${escaped(from)}([:\\]])`, "g"), `[${to}$1`)
      : value;
  const condition = ([field, op, ...rest]: unknown[]): unknown[] => {
    const [value, isField, ...tail] = rest;
    const args = isField === true ? [key(value), isField, ...tail] : rest;
    return [key(field), Array.isArray(op) ? op.map(clause) : op, ...args];
  };
  const clause = (value: unknown): unknown => (Array.isArray(value) ? condition(value) : value);
  const record = (value: unknown) => (isRecord(value) ? value : undefined);
  const column = (value: unknown) => {
    const col = record(value);
    if (!col) return value;
    const tally = record(col.tally);
    return {
      ...col,
      ...("key" in col && { key: key(col.key) }),
      ...("rewrite" in col && { rewrite: tokens(col.rewrite) }),
      ...(tally?.rewrite !== undefined && { tally: { ...tally, rewrite: tokens(tally.rewrite) } }),
    };
  };
  const settings = (value: Record<string, unknown> | undefined) => {
    if (!value) return value;
    const { columns, sort, searchFields } = value;
    return {
      ...value,
      ...(Array.isArray(columns) && { columns: columns.map(column) }),
      ...(Array.isArray(sort) && {
        sort: sort.map((entry: unknown) => {
          if (!Array.isArray(entry)) return entry;
          const list: unknown[] = entry;
          const [field, ...rest] = list;
          return [key(field), ...rest];
        }),
      }),
      ...(Array.isArray(searchFields) && { searchFields: searchFields.map(key) }),
    };
  };
  const orderBy =
    params.orderBy &&
    Object.fromEntries(
      // deviation:alias-rename-suffix-sort
      // A suffixed key that is a column of its own keeps its sort.
      Object.entries(params.orderBy).map(([name, dir]) => [
        name !== from && params.select.some((col) => columnKey(col) === name)
          ? name
          : renamedKey(name),
        dir,
      ]),
    );
  return {
    params: {
      ...params,
      ...(orderBy && { orderBy }),
      ...(params.having && { having: params.having.map(condition) }),
    },
    displays: search.displays.map((display) => ({
      ...display,
      settings: settings(display.settings),
    })),
  };
}

/** withSelect() for the whole search: a renamed alias carries its references along. */
export function withSearchSelect(
  search: EditorSearch,
  params: ApiParams,
  select: string[],
): EditorSearch {
  let next = { params: { ...params, select: search.api_params.select }, displays: search.displays };
  const renamed = renamedAliases(search.api_params.select, select);
  for (const [from, to] of renamed)
    next = renameAlias({ ...search, displays: next.displays }, next.params, from, to);
  return {
    ...search,
    api_params: withSelect(
      next.params,
      select,
      renamed.map(([from]) => from),
    ),
    displays: next.displays,
  };
}

export function withSelect(params: ApiParams, select: string[], renamed: string[] = []): ApiParams {
  const unique = [...new Set(select)];
  const gone = params.select
    .filter((col) => !unique.includes(col))
    .map(columnKey)
    .filter((col) => !renamed.includes(col.split(":")[0] ?? col));
  if (!gone.length) return { ...params, select: unique };
  const orderBy = Object.fromEntries(
    // deviation:alias-rename-suffix-sort
    Object.entries(params.orderBy ?? {}).filter(
      ([key]) =>
        unique.some((col) => columnKey(col) === key) ||
        !gone.some((col) => key === col || key.startsWith(`${col}:`)),
    ),
  );
  return {
    ...params,
    select: unique,
    ...(params.orderBy ? { orderBy } : {}),
    ...(params.having
      ? {
          having: params.having.filter(
            (clause) => !gone.some((col) => clauseUsesField(clause, col)),
          ),
        }
      : {}),
  };
}

export function addDisplay(
  meta: SearchAdminMetadata,
  search: EditorSearch,
  type: string,
): EditorDisplay[] {
  const typeLabel = meta.displayTypes.find((t) => t.id === type)?.label;
  if (!typeLabel) throw new Error(ts("Unknown display type %1.", { 1: type }));
  const count = search.displays.filter((d) => d.type === type).length;
  const searchLabel =
    search.label || (getEntity(meta, search.api_entity)?.title_plural ?? search.api_entity);
  return [
    ...search.displays,
    newDisplay({ type, label: `${searchLabel} ${typeLabel} ${String(count + 1)}` }),
  ];
}

/** removeDisplay: a saved display is marked and can come back; an unsaved one goes at once. */
export function removeDisplay(displays: EditorDisplay[], index: number): EditorDisplay[] {
  const display = displays[index];
  if (!display) return displays;
  return display.id
    ? displays.map((d, i) => (i === index ? { ...d, trashed: !d.trashed } : d))
    : displays.filter((_, i) => i !== index);
}

export function cloneDisplay(displays: EditorDisplay[], index: number): EditorDisplay[] {
  const source = displays[index];
  if (!source) return displays;
  const { id: _id, name: _name, trashed: _trashed, ...copy } = structuredClone(source);
  return [...displays, newDisplay({ ...copy, label: `${source.label} ${ts("(copy)")}` })];
}

export const newGroup = (): SmartGroup => ({
  title: "",
  description: "",
  visibility: "User and User Admin Only",
  group_type: [],
});

/** toggleEntitySet: the search becomes the first set of a union, or the first set becomes the search. */
export function toggleEntitySet(search: SearchInfo): SearchInfo {
  if (search.api_entity === "EntitySet") {
    const first = search.api_params.sets?.[0];
    const entity = first?.[1];
    const params = first?.[3];
    if (typeof entity !== "string" || !isApiParams(params))
      throw new Error(ts("The search has no set to restore."));
    return {
      ...search,
      api_entity: entity,
      api_params: { ...structuredClone(params), version: 4 },
    };
  }
  const { version: _version, having: _having, ...params } = structuredClone(search.api_params);
  return {
    ...search,
    api_entity: "EntitySet",
    api_params: {
      version: 4,
      select: params.select.map((field) => field.split(" AS ").at(-1) ?? field),
      sets: [["UNION ALL", search.api_entity, "get", params]],
    },
  };
}
