import { decodeJs, rawProps } from "../afform/bundle";
import { isRecord, type ApiResult } from "../api/civi";
import { editorFor } from "./inlineEdit";
import type { DisplaySettings, EditableInfo, EditOption, RowKey } from "./types";

/**
 * SearchKit's bulk actions as SearchDisplay.getSearchTasks returns them, and how the renderer
 * runs each kind (searchDisplayTasksTrait's doTask, crmSearchTaskApiBatch, crmSearchBatchRunner).
 */

export type Key = RowKey;

export interface EntityInfo {
  name: string;
  title: string;
  title_plural: string;
  primary_key: string[];
}

export interface ApiBatch {
  entity?: string;
  action: string;
  /** PHP sends empty params as `[]`. */
  params?: Record<string, unknown> | unknown[] | null;
  idField?: string;
  /** Values the user enters before the run (crm-search-input), e.g. a soft credit's contact. */
  fields?: UpdateField[];
  confirmMsg?: string;
  runMsg?: string;
  /** runMsg's plural with %count, where the dialog's heading counts the records. */
  runMsgPlural?: string;
  /** Literal ts() call for pluralized progress headings so the build extracts both forms. */
  runTitle?: (count: number) => string;
  successMsg?: string;
  /** The success alert's title; the task's "… Complete" when unset. */
  successTitle?: string;
  /** The renderer's own dialogs word the result from the counts; takes the place of successMsg. */
  summary?: (counts: BatchCounts) => string;
  /** A delete the renderer's own dialog settled already runs without the forced question. */
  settled?: boolean;
  /** The page a successful run opens (CRM.url path), instead of the success alert. */
  successUrl?: string;
  errorMsg?: string;
}

/** crmSearchBatchRunner's batchCount, countMatched and result rows over every batch. */
export interface BatchCounts {
  fetched: number;
  matched: number;
  rows: Record<string, unknown>[];
}

/** GetSearchTasks::getRelationshipTypes(): one entry per direction, keyed "<type>_<a>_<b>". */
export interface RelationshipType {
  id: string;
  text: string;
  description?: string | null;
  contact_type: string;
  contact_sub_type?: string | null;
}

/** Angular expressions over the task's data (ids, entity, …), as GetSearchTasks writes them. */
export interface TaskTarget {
  path: string;
  query?: string;
  data?: string;
  mode?: string;
}

export interface SearchTask {
  name: string;
  title: string;
  /** The search's entity, which GetSearchTasks writes on every task. */
  entity?: string;
  icon?: string;
  /** How many selected rows the task takes, e.g. "> 0", "=== 2", ">= 0". */
  number: string;
  apiBatch?: ApiBatch;
  crmPopup?: TaskTarget;
  redirect?: TaskTarget;
  uiDialog?: { templateUrl?: string };
  /** Values the update task starts with, set by hook_civicrm_searchKitTasks. */
  values?: Record<string, unknown> | unknown[];
  relationshipTypes?: RelationshipType[];
  /** The open-case task: one case for all selected contacts is allowed (civicaseAllowMultipleClients). */
  allowMultipleClients?: boolean;
  /** From 6.22, the join or FK alias the task acts on; '' for the search's entity, null for all. */
  join?: string | null;
  entityLabel?: string;
  /** From 6.22, the place of the task's id in a row key of several ids ("3,17"). */
  keyIndex?: number | null;
  /** From 6.22, false for a task only a row link runs. */
  inMenu?: boolean;
}

export interface TaskList {
  tasks: SearchTask[];
  /** The search's entity. */
  entityInfo: EntityInfo;
  /** Every entity a task acts on, by name; empty before 6.22. */
  entityInfoMap: Record<string, EntityInfo>;
  /** Whether core takes the selection as `rowKeys` (6.22 and later), which it says by the map. */
  rowKeys: boolean;
}

export { isRecord } from "../api/civi";

const isString = (value: unknown): value is string => typeof value === "string";

const isIndexable = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function isEntityInfoMap(value: unknown): value is Record<string, EntityInfo> {
  return isRecord(value) && Object.values(value).every(isEntityInfo);
}

function isEntityInfo(value: unknown): value is EntityInfo {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isString(value.title) &&
    isString(value.title_plural) &&
    Array.isArray(value.primary_key) &&
    value.primary_key.every(isString)
  );
}

const isField = (value: unknown) =>
  isRecord(value) && isString(value.name) && isString(value.label) && isString(value.data_type);

function isTask(value: unknown): value is SearchTask {
  if (!isRecord(value) || !isString(value.name) || !isString(value.title)) return false;
  if (!isString(value.number)) return false;
  const fields = isRecord(value.apiBatch) ? value.apiBatch.fields : undefined;
  return fields === undefined || (Array.isArray(fields) && fields.every(isField));
}

/** getSearchTasks' answer: the tasks, and the entity the result object carries in `editable`. */
export function parseTaskList(result: ApiResult<unknown>): TaskList {
  const editable: unknown = Object.getOwnPropertyDescriptor(result, "editable")?.value;
  const entityInfo = isRecord(editable) ? editable.entityInfo : undefined;
  if (!isEntityInfo(entityInfo))
    throw new Error("SearchDisplay.getSearchTasks answered without the entity of the search.");
  const tasks = [...result];
  if (!tasks.every(isTask))
    throw new Error("SearchDisplay.getSearchTasks answered with a task without name or title.");
  const map: unknown = isRecord(editable) ? editable.entityInfoMap : undefined;
  if (map !== undefined && !isEntityInfoMap(map))
    throw new Error("SearchDisplay.getSearchTasks answered with an entity map it cannot read.");
  return {
    tasks,
    entityInfo,
    entityInfoMap: map ?? {},
    rowKeys: map !== undefined,
  };
}

/** getEntityInfo(): the entity the task acts on, else the search's. */
export const taskEntity = (list: TaskList, task: SearchTask): EntityInfo =>
  (task.entity ? list.entityInfoMap[task.entity] : undefined) ?? list.entityInfo;

/** getIdsForTask(): the task's own ids out of the selected row keys, each once. */
export function idsForTask(task: SearchTask, keys: Key[]): Key[] {
  const index = task.keyIndex;
  if (!keys.length || typeof index !== "number") return keys;
  const ids = keys.flatMap((key) => {
    const raw =
      typeof key === "string" && key.includes(",")
        ? key.split(",")[index]
        : index === 0
          ? key
          : undefined;
    if (raw === undefined || raw === "") return [];
    const number = Number(raw);
    return [!Number.isNaN(number) && String(number) === String(raw) ? number : raw];
  });
  return [...new Set(ids)];
}

/** updateTaskGroups(): the menu's tasks by the join they act on, each with its label. */
export function taskGroups(tasks: SearchTask[]): { label: string; tasks: SearchTask[] }[] {
  const groups = new Map<string, { label: string; tasks: SearchTask[] }>();
  for (const task of tasks.filter((candidate) => candidate.inMenu !== false)) {
    const key = task.join === null ? "\u0000all" : (task.join ?? "");
    const group = groups.get(key) ?? { label: task.entityLabel ?? "", tasks: [] };
    group.tasks.push(task);
    groups.set(key, group);
  }
  return [...groups.values()];
}

const NUMBER = /^\s*(===|==|!==|!=|>=|<=|>|<)\s*(\d+)\s*$/;

/** isActionAllowed(): the selected count against the task's `number`; null when unreadable. */
export function allows(number: string, count: number): boolean | null {
  const match = NUMBER.exec(number);
  if (!match) return null;
  const limit = Number(match[2]);
  switch (match[1]) {
    case "===":
    case "==":
      return count === limit;
    case "!==":
    case "!=":
      return count !== limit;
    case ">=":
      return count >= limit;
    case "<=":
      return count <= limit;
    case ">":
      return count > limit;
    default:
      return count < limit;
  }
}

/** getActionTitle() of crmSearchTasksMenu. */
export function actionTitle(task: SearchTask, count: number, entity: EntityInfo): string {
  if (!allows(task.number, count))
    return ts("Selected number must be %1", { 1: task.number.replace("===", "") });
  return count
    ? ts("Perform action on %1 %2", {
        1: count,
        2: count === 1 ? entity.title : entity.title_plural,
      })
    : ts("Perform action on all %1", { 1: entity.title_plural });
}

const PATH = /^[A-Za-z_$][\w$]*(?:\[\d+\]|\.[A-Za-z_$][\w$]*)*$/;
const SEGMENT = /\[(\d+)\]|\.?([A-Za-z_$][\w$]*)/g;
const JOIN = /^([A-Za-z_$][\w$]*)\.join\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*\)$/;
const LITERAL = /^(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?|true|false|null)$/;

function lookup(path: string, data: Record<string, unknown>): unknown {
  let value: unknown = data;
  for (const [index, match] of [...path.matchAll(SEGMENT)].entries()) {
    const key = match[1] ?? match[2] ?? "";
    if (index === 0 && !(key in data)) throw new Error(`Unknown name in task expression: ${key}`);
    value = isIndexable(value) ? value[key] : undefined;
  }
  return value;
}

/**
 * The Angular expressions tasks use for crmPopup and redirect: literals, object literals,
 * paths into the data (`ids[0]`) and `ids.join(',')`. Anything else throws.
 */
export function evaluateTaskExpression(expression: string, data: Record<string, unknown>): unknown {
  const text = expression.trim();
  if (text.startsWith("{") && text.endsWith("}"))
    return Object.fromEntries(
      rawProps(text).map(([key, value]) => [String(key), evaluateTaskExpression(value, data)]),
    );
  if (LITERAL.test(text)) return decodeJs(text);
  const join = JOIN.exec(text);
  if (join) {
    const list = lookup(join[1] ?? "", data);
    if (!Array.isArray(list)) throw new Error(`Not a list in task expression: ${text}`);
    return list.join(String(decodeJs(join[2] ?? "")));
  }
  if (PATH.test(text)) return lookup(text, data);
  throw new Error(`Unsupported task expression: ${text}`);
}

export type TaskRun =
  | { kind: "batch"; apiBatch: ApiBatch }
  | { kind: "popup" | "redirect"; target: TaskTarget }
  | { kind: "download" }
  | { kind: "update" }
  | { kind: "tag" }
  | { kind: "relationship" }
  | { kind: "mailing" }
  | { kind: "case" }
  | { kind: "caseRole" }
  | { kind: "grant" }
  | { kind: "tagMerge" }
  | { kind: "translation" }
  | { kind: "unsupported"; reason: string };

/** The core task dialogs the renderer replaces with its own. */
const DOWNLOAD_DIALOG = "~/crmSearchTasks/crmSearchTaskDownload.html";
const UPDATE_DIALOG = "~/crmSearchTasks/crmSearchTaskUpdate.html";
const TAG_DIALOG = "~/crmSearchTasks/crmSearchTaskTag.html";
const RELATIONSHIP_DIALOG = "~/crmSearchTasks/crmSearchTaskRelationship.html";
const MAILING_DIALOG = "~/crmSearchTasks/crmSearchTaskMailing.html";
const CASE_DIALOG = "~/civiCaseTasks/civiCaseTaskOpenCase.html";
const CASE_ROLE_DIALOG = "~/civiCaseTasks/civiCaseTaskCaseRole.html";
const GRANT_DIALOG = "~/civiGrantTasks/civiGrantTaskAddGrant.html";
const TAG_MERGE_DIALOG = "~/crmSearchTasks/crmSearchTaskTagMerge.html";
const TRANSLATION_DIALOG = "~/crmMsgadmTasks/AddTranslation.html";

/** A field the update task may set, as searchTaskFieldsTrait and GetSearchTasks read getFields. */
export interface UpdateField {
  name: string;
  label: string;
  description?: string | null;
  input_type: string | null;
  data_type: string;
  serialize?: number | boolean | null;
  options?: EditOption[] | false | null;
  fk_entity?: string | null;
  nullable?: boolean;
  required?: boolean;
  default_value?: unknown;
}

/**
 * searchTaskFieldsTrait's getFields call: the writable, current fields of `action` with their
 * options, less the names in `exclude`.
 */
export function taskFieldsCall(entity: string, action = "update", exclude: string[] = []): ApiCall {
  return [
    entity,
    "getFields",
    {
      action,
      select: [
        "name",
        "label",
        "description",
        "input_type",
        "data_type",
        "serialize",
        "options",
        "fk_entity",
        "nullable",
        "required",
        "default_value",
      ],
      loadOptions: ["id", "name", "label", "description", "color", "icon"],
      where: [
        ...(exclude.length ? [["name", "NOT IN", exclude]] : []),
        ["deprecated", "=", false],
        ["readonly", "=", false],
      ],
    },
  ];
}

/** civiCaseTaskOpenCase's getFields call: the fields a new case takes, less the client and the flag. */
export const caseFieldsCall = (): ApiCall =>
  taskFieldsCall("Case", "create", ["contact_id", "is_deleted"]);

/**
 * The fields a create dialog starts with: the required ones without a default, as the trait adds
 * them, then the dialog's own, in that order, each once.
 */
export function initialCreateFields(fields: UpdateField[], own: string[]): string[] {
  const required = fields.filter((f) => f.required && !f.default_value).map((f) => f.name);
  return [...new Set([...required, ...own])].filter((name) => fields.some((f) => f.name === name));
}

/** civiCaseTaskOpenCase's lookup of the selected contacts that have a case not yet closed. */
export function openCasesCall(ids: Key[]): ApiCall {
  return [
    "CaseContact",
    "get",
    {
      select: ["contact_id"],
      where: [
        ["contact_id", "IN", ids],
        ["case_id.status_id:name", "!=", "Closed"],
      ],
    },
  ];
}

/** civiCaseTaskOpenCase's run for a case per contact: Case.save with the values, the client per id. */
export function caseBatch(values: Record<string, unknown>): ApiBatch {
  return {
    entity: "Case",
    action: "save",
    idField: "contact_id",
    params: { records: [values] },
    runMsg: "Opening case...",
    runMsgPlural: "Opening %count cases...",
    runTitle: (count: number) =>
      ts("Opening case...", { plural: "Opening %count cases...", count }),
    successTitle: "Saved",
    summary: ({ rows }: BatchCounts) =>
      ts("Successfully opened 1 case.", {
        plural: "Successfully opened %count cases.",
        count: rows.length,
      }),
  };
}

/** civiGrantTaskAddGrant's getFields call: the fields a new grant takes, less the contact and the flag. */
export const grantFieldsCall = (): ApiCall =>
  taskFieldsCall("Grant", "create", ["contact_id", "is_deleted"]);

/** civiGrantTaskAddGrant's lookup of the selected contacts that have a grant. */
export function grantsCall(ids: Key[]): ApiCall {
  return ["Grant", "get", { select: ["contact_id"], where: [["contact_id", "IN", ids]] }];
}

/** civiGrantTaskAddGrant's run: Grant.save with the values, the contact per id. */
export function grantBatch(values: Record<string, unknown>): ApiBatch {
  return {
    entity: "Grant",
    action: "save",
    idField: "contact_id",
    params: { records: [values] },
    runMsg: "Adding grant...",
    runMsgPlural: "Adding %count grants...",
    runTitle: (count: number) =>
      ts("Adding grant...", { plural: "Adding %count grants...", count }),
    successTitle: "Saved",
    summary: ({ rows }: BatchCounts) =>
      ts("Successfully added 1 grant.", {
        plural: "Successfully added %count grants.",
        count: rows.length,
      }),
  };
}

/** The relationship type id and the sides a, b of a type key "<type>_<a>_<b>". */
function relationshipSides(type: string): [typeId: string, a: string, b: string] {
  const [typeId, a, b] = type.split("_");
  if (!typeId || !a || !b) throw new Error(`Unexpected relationship type key: ${type}`);
  return [typeId, a, b];
}

/** civiCaseTaskCaseRole's lookup of how many selected cases hold the role already. */
export function caseRolesCall(ids: Key[], type: string): ApiCall {
  const [typeId] = relationshipSides(type);
  return [
    "Relationship",
    "get",
    {
      select: ["row_count"],
      where: [
        ["case_id", "IN", ids],
        ["is_current", "=", true],
        ["relationship_type_id", "=", typeId],
      ],
      groupBy: ["case_id"],
    },
  ];
}

/** civiCaseTaskCaseRole's "Replace existing roles": the role's other holders end today. */
export function caseRoleReplaceCall(ids: Key[], type: string, contactId: number): ApiCall {
  const [typeId, , b] = relationshipSides(type);
  return [
    "Relationship",
    "update",
    {
      values: { end_date: "now", is_active: false },
      where: [
        ["case_id", "IN", ids],
        ["is_current", "=", true],
        ["relationship_type_id", "=", typeId],
        [`contact_id_${b}`, "!=", contactId],
      ],
    },
  ];
}

/**
 * civiCaseTaskCaseRole's run: a relationship from each case's clients to the contact, chained
 * onto CaseContact.get over the selected cases.
 */
export function caseRoleBatch(type: string, contactId: number): ApiBatch {
  const [typeId, a, b] = relationshipSides(type);
  const summary = ({ rows }: BatchCounts) => {
    const relationships = rows.flatMap((row) =>
      Array.isArray(row.relationship) ? row.relationship.filter(isRecord) : [],
    );
    const duplicate = relationships.filter((row) => !!row.duplicate_id).length;
    const added = ts("1 case role added.", {
      plural: "%count case roles added.",
      count: relationships.length - duplicate,
    });
    const occupied = ts("1 case role already occupied by the selected contact.", {
      plural: "%count case roles already occupied by the selected contact.",
      count: duplicate,
    });
    return duplicate > 0 ? `${added} ${occupied}` : added;
  };
  return {
    entity: "CaseContact",
    action: "get",
    idField: "case_id",
    params: {
      chain: {
        relationship: [
          "Relationship",
          "create",
          {
            values: {
              case_id: "$case_id",
              relationship_type_id: typeId,
              start_date: "now",
              [`contact_id_${a}`]: "$contact_id",
              [`contact_id_${b}`]: contactId,
            },
          },
        ],
      },
    },
    runMsg: ts("Adding roles..."),
    successTitle: "Saved",
    summary,
  };
}

/** searchTaskFieldsTrait.addField(): the value a field starts with when added to the update. */
export function initialUpdateValue(field: UpdateField): unknown {
  if (field.serialize || field.data_type === "Array") return [];
  if (field.data_type === "Boolean") return true;
  if (field.default_value) return field.default_value;
  const options = Array.isArray(field.options) ? field.options : [];
  return options.length ? options[0]?.id : "";
}

/** crmSearchTaskApiBatch's start values: a set default first, even an empty one. */
export function initialBatchValue(field: UpdateField): unknown {
  if ("default_value" in field) return field.default_value;
  if (field.serialize || field.data_type === "Array") return [];
  if (field.data_type === "Boolean") return true;
  const options = Array.isArray(field.options) ? field.options : [];
  return options.length ? options[0]?.id : "";
}

/** What Input needs to know about a task's field, as the server describes an editable column. */
export function fieldEditableInfo(entity: string, field: UpdateField): EditableInfo {
  return {
    entity,
    input_type: field.input_type,
    input_attrs: null,
    data_type: field.data_type,
    options: Array.isArray(field.options) ? field.options : false,
    serialize: !!field.serialize,
    nullable: !!field.nullable,
    fk_entity: field.fk_entity ?? null,
    value_key: field.name,
    value_path: field.name,
    id_key: "id",
    id_path: "id",
    explicit_join: null,
    control_field: null,
    grouping_fields: [],
  };
}

/** The first of a batch's input fields the in-place editors cannot show, or nothing. */
export function unsupportedBatchField(task: SearchTask, batch: ApiBatch): string | undefined {
  for (const field of batch.fields ?? []) {
    const editor = editorFor(fieldEditableInfo(batch.entity ?? task.entity ?? "", field));
    if ("unsupported" in editor) return `input field ${field.name} (${editor.unsupported})`;
  }
  return undefined;
}

/** crmSearchTaskUpdate's batch: one update of every id with the chosen values, core's messages. */
export function updateBatch(values: Record<string, unknown>): ApiBatch {
  return {
    action: "update",
    params: { values },
    runMsg: ts("Updating %1 %2..."),
    successMsg: ts("Successfully updated %1 %2."),
    successTitle: ts("Saved"),
    errorMsg: ts("An error occurred while attempting to update %1 %2."),
  };
}

/** A tag's row of Tag.get as the tag dialog reads it. */
export interface TagRow {
  id: number;
  label: string;
  color?: string | null;
  description?: string | null;
  is_selectable?: boolean;
  parent_id?: number | null;
}

export interface Tagset {
  id: number;
  name: string;
  label: string;
}

// deviation:tag-task-contact-types
/** Tags are used for "Contact", whatever contact type a search lists (see upstream-bugs.md). */
export function tagEntity(entity: string): string {
  return ["Individual", "Organization", "Household"].includes(entity) ? "Contact" : entity;
}

/** crmSearchTaskTag's two queries: the plain tags in a hierarchy, and the tagsets. */
export function tagCalls(entity: string): { tags: ApiCall; tagsets: ApiCall } {
  const usedFor = ["used_for:name", "CONTAINS", tagEntity(entity)];
  return {
    tags: [
      "Tag",
      "get",
      {
        select: ["id", "label", "color", "description", "is_selectable", "parent_id"],
        where: [
          ["is_tagset", "=", false],
          usedFor,
          [
            "OR",
            [
              ["parent_id", "IS NULL"],
              ["parent_id.is_tagset", "=", false],
            ],
          ],
        ],
        orderBy: { label: "ASC" },
      },
    ],
    tagsets: [
      "Tag",
      "get",
      { select: ["id", "name", "label"], where: [["is_tagset", "=", true], usedFor] },
    ],
  };
}

/** sortTagsForSelect2(): the tags in a tree, each with its depth, children under their parent. */
export function tagTree(tags: TagRow[]): { tag: TagRow; depth: number }[] {
  const byParent = new Map<number | null, TagRow[]>();
  const known = new Set(tags.map((tag) => tag.id));
  const parentOf = new Map<number, number>();
  const createsCycle = (id: number, candidate: number): boolean => {
    let cursor: number | undefined = candidate;
    while (cursor !== undefined) {
      if (cursor === id) return true;
      cursor = parentOf.get(cursor);
    }
    return false;
  };
  for (const tag of tags) {
    const parent =
      tag.parent_id && known.has(tag.parent_id) && !createsCycle(tag.id, tag.parent_id)
        ? tag.parent_id
        : null;
    if (parent !== null) parentOf.set(tag.id, parent);
    byParent.set(parent, [...(byParent.get(parent) ?? []), tag]);
  }
  const walk = (parent: number | null, depth: number): { tag: TagRow; depth: number }[] =>
    (byParent.get(parent) ?? []).flatMap((tag) => [{ tag, depth }, ...walk(tag.id, depth + 1)]);
  return walk(null, 0);
}

/** saveTags(): an EntityTag per record and tag, or the chosen tags' removal; core's messages. */
export function tagBatch(action: "save" | "delete", entity: string, tagIds: number[]): ApiBatch {
  const table = tagEntity(entity);
  const summary = ({ fetched, matched }: BatchCounts) => {
    if (action === "delete")
      return ts("1 tag removed.", { plural: "%count tags removed.", count: fetched });
    const added = ts("1 tag added", { plural: "%count tags added.", count: fetched - matched });
    const existing = ts("1 tag already exists and was not added.", {
      plural: "%count tags already exist and were not added.",
      count: matched,
    });
    return matched > 0 ? `${added} ${existing}` : added;
  };
  return {
    entity: "EntityTag",
    action,
    idField: "entity_id",
    params:
      action === "save"
        ? {
            defaults: { "entity_table:name": table },
            records: tagIds.map((tag_id) => ({ tag_id })),
            match: ["entity_id", "tag_id", "entity_table"],
          }
        : {
            where: [
              ["entity_table:name", "=", table],
              ["tag_id", "IN", tagIds],
            ],
          },
    runMsg: action === "save" ? ts("Adding tags...") : ts("Removing tags..."),
    successTitle: "Saved",
    summary,
    settled: true,
    errorMsg: "An error occurred while updating tags.",
  };
}

/** crmSearchTaskRelationship's onChangeRelationship(): a relationship type's editable fields. */
export function relationshipFieldsCall(typeId: string): ApiCall {
  return [
    "Relationship",
    "getFields",
    {
      action: "create",
      values: { relationship_type_id: typeId },
      loadOptions: ["id", "name", "label", "description", "color", "icon"],
      select: [
        "name",
        "label",
        "description",
        "input_type",
        "data_type",
        "serialize",
        "options",
        "fk_entity",
        "nullable",
        "required",
      ],
      where: [
        ["readonly", "=", false],
        [
          "OR",
          [
            ["type", "=", "Custom"],
            ["name", "IN", ["description", "start_date", "end_date"]],
          ],
        ],
      ],
    },
  ];
}

/**
 * crmSearchTaskRelationship's submit(): one relationship of the chosen type between every
 * selected contact (side a) and the chosen one (side b); core's messages.
 */
export function relationshipBatch(
  type: string,
  contactId: number,
  values: Record<string, unknown>,
): ApiBatch {
  const [typeId, a, b] = relationshipSides(type);
  const summary = ({ rows }: BatchCounts) => {
    const duplicate = rows.filter((row) => !!row.duplicate_id).length;
    const added = ts("1 relationship added.", {
      plural: "%count relationships added.",
      count: rows.length - duplicate,
    });
    const existing = ts("1 relationship already exists.", {
      plural: "%count relationships already exist.",
      count: duplicate,
    });
    return duplicate > 0 ? `${added} ${existing}` : added;
  };
  return {
    entity: "Relationship",
    action: "save",
    idField: `contact_id_${a}`,
    params: {
      defaults: { ...values, relationship_type_id: typeId, [`contact_id_${b}`]: contactId },
    },
    runMsg: ts("Adding relationships..."),
    successTitle: "Saved",
    summary,
  };
}

/** crmSearchTaskMailing's lookups: the mailing types and how many selected contacts can be mailed. */
export function mailingCalls(ids: Key[]): { templateTypes: ApiCall; recipientCount: ApiCall } {
  return {
    templateTypes: [
      "Mailing",
      "getFields",
      { loadOptions: ["id", "label", "description"], where: [["name", "=", "template_type"]] },
    ],
    recipientCount: [
      "Contact",
      "get",
      {
        select: ["row_count"],
        join: [["Email AS email", "INNER", ["id", "=", "email.contact_id"]]],
        where: [
          ["id", "IN", ids],
          ["do_not_email", "!=", true],
          ["is_opt_out", "!=", true],
          ["email.on_hold", "=", 0],
        ],
        groupBy: ["id"],
      },
    ],
  };
}

/** crmSearchTaskMailing's submit(): a hidden group, its mailing and the include group chained. */
export function mailingGroupCall(mailing: { name: string; template_type: string | null }): ApiCall {
  return [
    "Group",
    "create",
    {
      values: {
        title: `Hidden Group ${String(Date.now())}`,
        is_hidden: true,
        "group_type:name": ["Mailing List"],
      },
      chain: {
        // template_options carries a nonce, as core's task sends against CRM-19756.
        mailing: [
          "Mailing",
          "create",
          { values: { ...mailing, template_options: { nonce: 1 } } },
          0,
        ],
        mailingGroup: [
          "MailingGroup",
          "create",
          {
            values: {
              group_type: "Include",
              "entity_table:name": "Group",
              entity_id: "$id",
              mailing_id: "$mailing.id",
            },
          },
          0,
        ],
      },
    },
  ];
}

/** The contacts join the hidden group, then the mailing opens; core's messages. */
export function mailingBatch(groupId: number, mailingId: number): ApiBatch {
  return {
    entity: "GroupContact",
    action: "save",
    idField: "contact_id",
    params: { defaults: { group_id: groupId } },
    runMsg: ts("Adding contacts..."),
    successUrl: `civicrm/a#/mailing/${String(mailingId)}`,
    errorMsg: ts("An error occurred while attempting to create mailing."),
  };
}

/** searchTaskFieldsTrait: the clauses a hook preset for the update task; a list presets none. */
export function presetValues(task: SearchTask): [string, unknown][] {
  const values = task.values;
  return values && !Array.isArray(values) ? Object.entries(values) : [];
}

/** The spreadsheet formats SearchDisplay.download writes, labelled as in crmSearchTaskDownload. */
export const DOWNLOAD_FORMATS = ["csv", "xlsx", "ods", "pdf"] as const;
export type DownloadFormat = (typeof DOWNLOAD_FORMATS)[number];

/**
 * crmSearchTaskDownload's request: the run's parameters without a page, filtered to the ids, which
 * from 6.22 are the selected row keys unless every row is selected.
 */
export function downloadParams(
  runParams: Record<string, unknown>,
  ids: Key[],
  format: DownloadFormat,
  { rowKeys, all }: { rowKeys: boolean; all: boolean },
): Record<string, unknown> {
  const { return: _return, limit: _limit, ...params } = runParams;
  if (rowKeys) return { ...params, ...(ids.length && !all && { rowKeys: ids }), format };
  const filters = isRecord(params.filters) ? params.filters : {};
  return { ...params, filters: { ...filters, id: ids }, format };
}

/** The file name in a Content-Disposition header, as crmSearchTaskDownload reads it. */
export function dispositionFileName(header: string | null): string | null {
  const utf8 = /filename\*=utf-8''([\w%\-.]+)(?:; ?|$)/i.exec(header ?? "");
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      // Fall back to ASCII filename or null on malformed percent-encoding.
    }
  }
  const ascii = /filename=(["']?)(.*?[^\\])\1(?:; ?|$)/.exec(header ?? "");
  return ascii?.[2] ?? null;
}

/** The data doTask() hands to a task's expressions. */
/** A saved search or display by name, or inline as the search editor runs an unsaved one. */
export type SearchRef = string | Record<string, unknown>;

export function taskData(
  task: SearchTask,
  ids: Key[],
  list: TaskList | null,
  names: { search: SearchRef; display: SearchRef | null },
  isLink: boolean,
): Record<string, unknown> {
  const entity = list ? taskEntity(list, task) : undefined;
  return {
    ids,
    entity: entity?.name,
    entityInfo: entity,
    search: names.search,
    display: names.display,
    isLink,
    task,
  };
}

function checkTarget(kind: "popup" | "redirect", target: TaskTarget, task: SearchTask): TaskRun {
  const data = taskData(task, [], null, { search: "", display: "" }, false);
  try {
    if (!isString(evaluateTaskExpression(target.path, data)))
      return { kind: "unsupported", reason: `path ${target.path}` };
    for (const expression of [target.query, target.data])
      if (expression) evaluateTaskExpression(expression, data);
  } catch (error) {
    return { kind: "unsupported", reason: error instanceof Error ? error.message : String(error) };
  }
  return { kind, target };
}

/** doTask()'s choice: a popup form, a new window, an Angular dialog, or crmSearchTaskApiBatch. */
export function taskRun(task: SearchTask): TaskRun {
  if (allows(task.number, 0) === null)
    return { kind: "unsupported", reason: `number ${task.number}` };
  if (isRecord(task.crmPopup) && isString(task.crmPopup.path))
    return checkTarget("popup", task.crmPopup, task);
  if (isRecord(task.redirect) && isString(task.redirect.path))
    return checkTarget("redirect", task.redirect, task);
  const template = task.uiDialog?.templateUrl;
  if (template === DOWNLOAD_DIALOG) return { kind: "download" };
  if (template === UPDATE_DIALOG) return { kind: "update" };
  if (template === TAG_DIALOG) return { kind: "tag" };
  if (template === RELATIONSHIP_DIALOG) return { kind: "relationship" };
  if (template === MAILING_DIALOG) return { kind: "mailing" };
  if (template === CASE_DIALOG) return { kind: "case" };
  if (template === CASE_ROLE_DIALOG) return { kind: "caseRole" };
  if (template === GRANT_DIALOG) return { kind: "grant" };
  if (template === TAG_MERGE_DIALOG) return { kind: "tagMerge" };
  if (template === TRANSLATION_DIALOG) return { kind: "translation" };
  if (template) return { kind: "unsupported", reason: `Angular dialog ${template}` };
  const batch = task.apiBatch;
  if (!isRecord(batch) || !isString(batch.action))
    return { kind: "unsupported", reason: "no apiBatch, crmPopup or redirect" };
  const field = unsupportedBatchField(task, batch);
  if (field) return { kind: "unsupported", reason: field };
  return { kind: "batch", apiBatch: batch };
}

/** The tasks a display offers or links to: its `actions` (all for true) and its row links' tasks. */
export function referencedTasks(settings: DisplaySettings): "all" | Set<string> {
  if (settings.actions === true) return "all";
  const names = new Set(Array.isArray(settings.actions) ? settings.actions : []);
  // Column links as configured; SearchDisplay.run applies them, so the type leaves them out.
  for (const column of settings.columns) {
    const links = "links" in column && Array.isArray(column.links) ? column.links : [];
    for (const link of links) if (isRecord(link) && isString(link.task)) names.add(link.task);
  }
  return names;
}

/** Notes for the tasks the renderer cannot run, among those the display refers to. */
export function unsupportedTaskNotes(
  tasks: SearchTask[],
  referenced: "all" | Set<string>,
): string[] {
  return tasks.flatMap((task) => {
    if (referenced !== "all" && !referenced.has(task.name)) return [];
    const run = taskRun(task);
    return run.kind === "unsupported" ? [`task ${task.name} (${run.reason})`] : [];
  });
}

/** Number of records per call, as crmSearchBatchRunner. */
export const BATCH_SIZE = 500;

export type ApiCall = [entity: string, action: string, params: Record<string, unknown>];

/** A copy of the task's params; PHP sends empty ones as `[]`. `deviation:batch-empty-params` */
function ownParams(batch: ApiBatch): Record<string, unknown> {
  return isRecord(batch.params) ? structuredClone(batch.params) : {};
}

/**
 * crmSearchBatchRunner's runBatch(): a create without idField makes one record; save copies the values onto a record per id; every other
 * action gets the ids in its where clause.
 */
export function batchCall(batch: ApiBatch, entity: EntityInfo, ids: Key[]): ApiCall {
  const target = batch.entity ?? entity.name;
  if (createsOne(batch)) return [target, "create", ownParams(batch)];
  const idField = batch.idField ?? entity.primary_key[0];
  if (!idField) throw new Error(`Entity ${entity.name} has no primary key.`);
  const params: Record<string, unknown> = ownParams(batch);
  if (batch.action === "save" || batch.action === "create") {
    const records = "values" in params ? [params.values] : (params.records ?? [{}]);
    delete params.values;
    params.records = ids.flatMap((id) =>
      (Array.isArray(records) ? records : [records]).map((record: unknown) => ({
        ...(isRecord(record) ? record : {}),
        [idField]: id,
      })),
    );
    return [target, "save", params];
  }
  const where: unknown[] = Array.isArray(params.where) ? params.where : [];
  return [target, batch.action, { ...params, where: [...where, [idField, "IN", ids]] }];
}

/**
 * A row link updating one row runs SearchDisplay.inlineEdit, as crmSearchBatchRunner does, so
 * the display's permissions (acl_bypass) apply as in core.
 */
export function inlineEditCall(
  batch: ApiBatch,
  display: Record<string, unknown>,
  rowKey: Key,
): ApiCall {
  const params: Record<string, unknown> = { ...ownParams(batch), ...display };
  delete params.where;
  return ["SearchDisplay", "inlineEdit", { ...params, return: null, rowKey }];
}

/** A create without idField runs once, ignoring the selection, as core's batch runner does. */
export const createsOne = (batch: ApiBatch) => batch.action === "create" && !batch.idField;

/** The batches of `ids`; one call even without ids, as core runs one. */
export function batches(ids: Key[]): { first: number; last: number }[] {
  const ranges = [];
  for (let first = 0; first === 0 || first < ids.length; first += BATCH_SIZE)
    ranges.push({ first, last: Math.min(first + BATCH_SIZE, ids.length) });
  return ranges;
}
