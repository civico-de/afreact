import { isRecord } from "../api/civi";
import { splitHash } from "../url/hash";
import type { ElementNode, EntityItem, FormData, LayoutNode, Scope, Values } from "./types";
import { isElement, isFieldDefn } from "./types";

export function findElements(nodes: LayoutNode[], tag: string): ElementNode[] {
  return nodes
    .filter(isElement)
    .flatMap((node) => [
      ...(node["#tag"] === tag ? [node] : []),
      ...findElements(node["#children"] ?? [], tag),
    ]);
}

/** Registered blocks carry their compiled children, including an empty layout. */
export function missingBlocks(nodes: LayoutNode[]): string[] {
  return nodes
    .filter(isElement)
    .flatMap((node) =>
      node["#tag"].startsWith("afblock-") && !Array.isArray(node["#children"])
        ? [node["#tag"]]
        : missingBlocks(node["#children"] ?? []),
    );
}

export function missingBlockMessage(names: string[]): string {
  return ts("Missing Afform block: %1", { 1: [...new Set(names)].join(", ") });
}

/** What the client uses of an af-entity: type, preset values, allowed actions, duplicate rule. */
export interface EntityDeclaration {
  type: string;
  data: Values;
  actions: Record<string, unknown>;
  /** The dedupe rule of the ContactDupeCheck behavior (`contact-dupe-check`), from 6.21. */
  dupeCheckRule?: string;
}

/** afForm's getTokenValue(): `[Entity.index.field]` or `[Entity.index.Join.joinIndex.field]`. */
export function readToken(token: string, data: FormData): unknown {
  const [entity = "", index = "", ...path] = token.slice(1, -1).split(".");
  const items = Object.hasOwn(data, entity) ? data[entity] : undefined;
  const item = items?.[Number(index)];
  if (!item) return undefined;
  const fieldName = path.join(".");
  if (Object.hasOwn(item.fields, fieldName) && item.fields[fieldName] !== undefined) {
    return item.fields[fieldName];
  }
  const [join = "", joinIndex = "", ...field] = path;
  const joins = item.joins;
  const joinRows = joins && Object.hasOwn(joins, join) ? joins[join] : undefined;
  const joined = joinRows?.[Number(joinIndex)];
  const joinedField = field.join(".");
  return joined && Object.hasOwn(joined, joinedField) ? joined[joinedField] : undefined;
}

/** The form's af-entity declarations by name; afEntity defaults the actions to create and update. */
export function entityDeclarations(layout: LayoutNode[]): Record<string, EntityDeclaration> {
  return Object.fromEntries(
    findElements(layout, "af-entity").map((entity) => [
      String(entity.name),
      {
        type: typeof entity.type === "string" ? entity.type : "",
        data: isRecord(entity.data) ? entity.data : {},
        actions: isRecord(entity.actions) ? entity.actions : { create: true, update: true },
        ...(typeof entity["contact-dupe-check"] === "string" &&
          entity["contact-dupe-check"] && { dupeCheckRule: entity["contact-dupe-check"] }),
      },
    ]),
  );
}

/** afForm keeps an af-field without a name (an "extra" field) in data.extra, outside any entity. */
export const EXTRA_SCOPE: Scope = { entity: "extra", index: 0 };

/**
 * Where an af-field's value lives and its key there: an extra field's is its definition's name,
 * in the item's `extras` when its nearest repeat item is one of a fieldset (afRepeatItem).
 */
export function fieldPlace(
  node: ElementNode,
  scope: Scope | null,
): { scope: Scope; name: string } | null {
  if (typeof node.name === "string" && node.name) return scope && { scope, name: node.name };
  if (!isFieldDefn(node.defn)) return null;
  // deviation:repeat-extra-fields-per-item
  const place =
    scope?.slot && !scope.repeated
      ? { entity: scope.entity, index: scope.index, extras: true }
      : EXTRA_SCOPE;
  return { scope: place, name: node.defn.name };
}

/** An extra field's place, which the route fills by the plain field name only. */
export const isExtraScope = (scope: Scope): boolean => scope === EXTRA_SCOPE || !!scope.extras;

/**
 * The values afForm submits and announces: extra fields as one record, `extra: {fields}`, beside
 * the values elements add to data.extra, such as a captcha's response.
 */
type ExtraSubmission = { fields: Values } & Values;
export type Submission = Record<string, EntityItem[] | ExtraSubmission> & {
  extra: ExtraSubmission;
};

export function submission(data: FormData, beside: Values = {}): Submission {
  // Always, as afForm: the server stores what is sent, and prefills a missing entity's definition.
  const { extra, ...entities } = data;
  return { ...entities, extra: { ...beside, fields: extra?.[0]?.fields ?? {} } };
}

/** The field a CheckoutBlock writes; card details never go into a draft. */
const CHECKOUT_PARAMS = "checkout_params";

// deviation:checkout-params-not-in-drafts
/** What autosave and the draft button send: the submission without checkout details. */
export function draftValues(data: FormData): Submission {
  const without = <T extends { fields: Values }>(item: T): T => {
    if (!(CHECKOUT_PARAMS in item.fields)) return item;
    const { [CHECKOUT_PARAMS]: _, ...fields } = item.fields;
    return { ...item, fields };
  };
  return submission(
    Object.fromEntries(Object.entries(data).map(([entity, items]) => [entity, items.map(without)])),
  );
}

export function emptyData(names: string[]): FormData {
  return Object.fromEntries(names.map((name) => [name, []]));
}

function queryParams(query: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(query));
}

/** afCore's routeParams: the hash parameters ("#?Individual1=5"), not the page's query string. */
export function routeParams(location: { hash: string }): Record<string, string> {
  // deviation:route-params-as-text
  // Field defaults and submission arguments use the last string value, including in popups.
  return Object.fromEntries(splitHash(location.hash).params);
}

/**
 * Route arguments as afForm sends them to the server: the query string, the route parameters
 * over it, then the placement's options (e.g. contact_id on a contact summary tab) over them, with
 * comma-separated IDs split for entity names.
 */
export function routeArgs(
  location: { search: string; hash: string },
  names: string[],
  options: Record<string, unknown> = {},
): Record<string, unknown> {
  const args: Record<string, unknown> = {
    // deviation:route-args-query-string
    ...queryParams(location.search.replace(/^\?/, "")),
    ...routeParams(location),
    ...options,
  };
  for (const name of names) {
    const value = args[name];
    if (typeof value === "string" && value) args[name] = value.split(",");
  }
  return args;
}

/** The options attribute of a placed form: a JSON object, or "null" where the page set none. */
export function placementOptions(attribute: string | null): Record<string, unknown> | undefined {
  // Placements always write the attribute; without it the form is not placed.
  if (attribute === null) return undefined;
  const value: unknown = JSON.parse(attribute);
  if (value === null) return {};
  if (!isRecord(value)) throw new Error(`options must be a JSON object, got ${attribute}`);
  return value;
}

export interface PrefillItem {
  name: string;
  /**
   * Items by index; a stored draft's extra fields ("extra") come as one `{fields}` record, and an
   * entity the stored data lacks as its definition.
   */
  values: EntityItem[] | Record<string, unknown>;
}

const isEntityItem = (value: unknown): value is EntityItem =>
  isRecord(value) && isRecord(value.fields);

/** The first record of a prefill entry. */
export function firstPrefilled(item: PrefillItem, index?: number): EntityItem | undefined {
  if (index !== undefined) {
    const entry = Object.entries(item.values).find(([key]) => key === String(index))?.[1];
    if (isEntityItem(entry)) return entry;
  }
  return Object.values(item.values).find(isEntityItem);
}

/**
 * Merges an Afform.prefill result; `values` may arrive as an object when indexes are sparse.
 * The entity's preset `data` wins over prefilled fields, as in afForm.
 */
export function applyPrefill(
  data: FormData,
  prefill: PrefillItem[],
  entities: Record<string, EntityDeclaration>,
): FormData {
  const next = structuredClone(data);
  for (const { name, values } of prefill) {
    // deviation:draft-extra-fields-restored
    // A stored draft holds extra fields as they were submitted.
    // Data stored without `extra` comes back as FormDataModel's definition, `{type, fields}`.
    if (name === EXTRA_SCOPE.entity) {
      const fields: unknown = Array.isArray(values) || "type" in values ? undefined : values.fields;
      if (!isRecord(fields)) continue;
      // A processed submission's data adds `joins: []` among them (combineValuesAndIds()).
      const { joins, ...rest } = fields;
      const kept = Array.isArray(joins) && !joins.length ? rest : fields;
      // 6.21 hands a draft's extra fields back as `{fields: []}`, which holds no values.
      if (Array.isArray(kept.fields) && Object.keys(kept).length === 1) continue;
      next.extra = [{ fields: { ...kept }, joins: {} }];
      continue;
    }
    const items = (next[name] ??= []);
    for (const [index, item] of Object.entries(values)) {
      // An entity the stored data lacks comes back as its definition, whose keys hold no record.
      if (!/^\d+$/.test(index)) continue;
      if (!isEntityItem(item)) throw new Error(`Prefill of ${name} holds no record at ${index}.`);
      const current = items[Number(index)];
      // A stored draft also holds the extra fields of a repeated fieldset's items.
      const extras = { ...current?.extras, ...item.extras };
      items[Number(index)] = {
        fields: { ...current?.fields, ...item.fields, ...entities[name]?.data },
        joins: mergeJoins(current?.joins, item.joins),
        ...(Object.keys(extras).length > 0 && { extras }),
      };
    }
  }
  return next;
}

type Joins = NonNullable<EntityItem["joins"]>;

/** angular.merge over join records: by index, loaded fields over current ones, null replacing. */
export function mergeJoins(current: Joins | undefined, loaded: Joins | undefined): Joins {
  const joins = { ...current };
  for (const [name, records] of Object.entries(loaded ?? {})) {
    // Past the loaded records, a stored one belongs to another record; a typed one stays.
    // deviation:loaded-joins-replace-stored
    const merged = (current?.[name] ?? []).filter(
      (record, index) => index < records.length || record?.id === undefined || record.id === null,
    );
    for (const [index, record] of Object.entries(records)) {
      const before = merged[Number(index)];
      merged[Number(index)] = record === null ? null : { ...before, ...record };
    }
    joins[name] = merged;
  }
  return joins;
}

function entityItemAt(data: FormData, scope: Scope): EntityItem | undefined {
  return data[scope.entity]?.[scope.index];
}

/** The record a scope's values live in: an item's fields, extras or join record. */
export function recordAt(data: FormData, scope: Scope): Values | null | undefined {
  const entityItem = entityItemAt(data, scope);
  if (scope.extras) return entityItem?.extras;
  return scope.join === undefined
    ? entityItem?.fields
    : entityItem?.joins?.[scope.join]?.[scope.joinIndex ?? 0];
}

export function getValue(data: FormData, scope: Scope, field: string): unknown {
  return recordAt(data, scope)?.[field];
}

/**
 * Immutable write; creates the entity item, join record or item's extras on first use, as
 * afFieldset, afJoin and afRepeatItem.getExtrasData() do.
 */
export function setValue(data: FormData, scope: Scope, field: string, value: unknown): FormData {
  const prevItems = data[scope.entity];
  const prevItem = prevItems?.[scope.index];
  const items = prevItems ? [...prevItems] : [];
  const baseItem = prevItem ?? { fields: {}, joins: {} };
  let nextItem: EntityItem;
  if (scope.extras) {
    nextItem = { ...baseItem, extras: { ...baseItem.extras, [field]: value } };
  } else if (scope.join === undefined) {
    nextItem = { ...baseItem, fields: { ...baseItem.fields, [field]: value } };
  } else {
    const prevJoins = baseItem.joins;
    const prevRecords = prevJoins?.[scope.join];
    const records = prevRecords ? [...prevRecords] : [];
    const joinIndex = scope.joinIndex ?? 0;
    records[joinIndex] = { ...records[joinIndex], [field]: value };
    nextItem = { ...baseItem, joins: { ...prevJoins, [scope.join]: records } };
  }
  items[scope.index] = nextItem;
  return { ...data, [scope.entity]: items };
}

/** afField on afIfDestroy: the field's key leaves the record. */
export function deleteValue(data: FormData, scope: Scope, field: string): FormData {
  const record = recordAt(data, scope);
  if (!record || !(field in record)) return data;
  const prevItems = data[scope.entity];
  const prevItem = prevItems?.[scope.index];
  if (!prevItems || !prevItem) return data;
  const items = [...prevItems];
  const omit = (obj: Record<string, unknown>) => {
    const copy = { ...obj };
    delete copy[field];
    return copy;
  };
  let nextItem: EntityItem;
  if (scope.extras) {
    nextItem = { ...prevItem, extras: omit(prevItem.extras ?? {}) };
  } else if (scope.join === undefined) {
    nextItem = { ...prevItem, fields: omit(prevItem.fields) };
  } else {
    const prevRecords = prevItem.joins?.[scope.join];
    if (!prevRecords) return data;
    const joinIndex = scope.joinIndex ?? 0;
    const records = [...prevRecords];
    records[joinIndex] = omit(records[joinIndex] ?? {});
    nextItem = { ...prevItem, joins: { ...prevItem.joins, [scope.join]: records } };
  }
  items[scope.index] = nextItem;
  return { ...data, [scope.entity]: items };
}

/** afField's validateValue(): a value, or list items, the visible options no longer offer leave the record. */
export function keepOffered(
  data: FormData,
  scope: Scope,
  field: string,
  offered: unknown[],
): FormData {
  const current = getValue(data, scope, field);
  const allowed = new Set(offered.map(String));
  if (Array.isArray(current)) {
    const valid = current.filter((item) => allowed.has(String(item)));
    return valid.length < current.length ? setValue(data, scope, field, valid) : data;
  }
  if (current === undefined) return data;
  const kept =
    (typeof current === "string" || typeof current === "number" || typeof current === "boolean") &&
    allowed.has(String(current));
  return kept ? data : deleteValue(data, scope, field);
}

/** Items a repeat iterates: entity items for a fieldset, join records for a join. */
export function repeatCount(data: FormData, scope: Scope): number {
  return scope.join === undefined
    ? (data[scope.entity]?.length ?? 0)
    : (entityItemAt(data, scope)?.joins?.[scope.join]?.length ?? 0);
}

export function addRepeatItem(data: FormData, scope: Scope): FormData {
  const next = structuredClone(data);
  const items = (next[scope.entity] ??= []);
  if (scope.join === undefined) {
    items.push({ fields: {}, joins: {} });
    return next;
  }
  const entityItem = (items[scope.index] ??= { fields: {}, joins: {} });
  ((entityItem.joins ??= {})[scope.join] ??= []).push({});
  return next;
}

// deviation:repeat-copy-new-record
/** A copy is a new record: it has no id and is not the primary one. */
function copied(record: Values): Values {
  const { id: _id, ...rest } = structuredClone(record);
  if ("is_primary" in rest) rest.is_primary = false;
  // deviation:repeat-copy-stored-file
  // The server keeps a stored file only on its own record, so the copy offers an empty chooser.
  for (const [field, value] of Object.entries(rest)) {
    if (isRecord(value) && "file_name" in value) delete rest[field];
  }
  return rest;
}

/**
 * afRepeat's copyItem(): appends a copy of the last item; an entity's copy leaves its joins and
 * extra fields out.
 */
export function copyRepeatItem(data: FormData, scope: Scope): FormData {
  const next = structuredClone(data);
  if (scope.join === undefined) {
    const items = next[scope.entity] ?? [];
    const last = items.at(-1);
    if (last) items.push({ fields: copied(last.fields), joins: {} });
    return next;
  }
  const records = entityItemAt(next, scope)?.joins?.[scope.join] ?? [];
  const last = records.at(-1);
  if (last) records.push(copied(last));
  return next;
}

export function removeRepeatItem(data: FormData, scope: Scope, position: number): FormData {
  const next = structuredClone(data);
  if (scope.join === undefined) {
    next[scope.entity]?.splice(position, 1);
  } else {
    entityItemAt(next, scope)?.joins?.[scope.join]?.splice(position, 1);
  }
  return next;
}

/** Pads a repeat to its minimum item count (afRepeat: af-repeat-default, at least `min`, else 1). */
export function ensureRepeatItems(data: FormData, scope: Scope, count: number): FormData {
  let next = data;
  while (repeatCount(next, scope) < count) {
    next = addRepeatItem(next, scope);
  }
  return next;
}

/**
 * is_primary within a repeat of join records, as afField enforces it: exactly
 * one record is primary, and choosing one clears the others.
 */
export function setPrimary(data: FormData, scope: Scope): FormData {
  const next = structuredClone(data);
  const records =
    scope.join === undefined ? undefined : next[scope.entity]?.[scope.index]?.joins?.[scope.join];
  records?.forEach((record, position) => {
    records[position] = { ...record, is_primary: position === (scope.joinIndex ?? 0) };
  });
  return next;
}

/** First record becomes primary when none is (afField's watcher on the repeat). */
export function ensurePrimary(data: FormData, scope: Scope): FormData {
  const records =
    scope.join === undefined ? undefined : data[scope.entity]?.[scope.index]?.joins?.[scope.join];
  return records?.length && !records.some((record) => record?.is_primary)
    ? setPrimary(data, { ...scope, joinIndex: 0 })
    : data;
}
