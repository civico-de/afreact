import { getEntity, getJoin, mustAggregate, parseExpr, type SearchInfo } from "./expr";
import type { SearchAdminMetadata } from "./meta";

/** An entity of a search's rows that tasks can act on; `join` is '' for the search's own. */
export interface ActionableEntity {
  join: string;
  entity: string;
  label: string;
}

/** Tasks act on the joined and referenced entities of a search's rows, `actions_entities`. */
export const MULTI_ENTITY_TASKS = { "6.22": "6.22.alpha1" };

/** crmSearchAdmin.getActionableEntities(): the search's entity, its joins and its FK fields. */
export function actionableEntities(
  meta: SearchAdminMetadata,
  search: SearchInfo,
): ActionableEntity[] {
  const params = search.api_params;
  const grouped = !!params.groupBy?.length;
  // An ungrouped aggregate query has no rows of records to act on.
  if (
    !grouped &&
    params.select.some((expr) => parseExpr(meta, expr, search).fn?.category === "aggregate")
  )
    return [];
  const entities: ActionableEntity[] = [];
  const add = (join: string, name: string, label: string) => {
    if (entities.some((known) => known.join === join)) return;
    const entity = name === "RelationshipCache" ? "Relationship" : name;
    if (getEntity(meta, entity) || getEntity(meta, name)) entities.push({ join, entity, label });
  };
  const idOf = (name: string) =>
    name === "RelationshipCache" ? "relationship_id" : getEntity(meta, name)?.primary_key[0];

  const main = getEntity(meta, search.api_entity);
  const mainId = idOf(search.api_entity);
  if (main && mainId && !mustAggregate(meta, mainId, search))
    add("", search.api_entity, main.title_plural ?? main.title ?? search.api_entity);

  for (const clause of params.join ?? []) {
    if (clause[1] === "EXCLUDE" || typeof clause[0] !== "string") continue;
    const join = getJoin(meta, search, clause[0]);
    const id = join && idOf(join.entity);
    if (join && id && !mustAggregate(meta, `${join.alias}.${id}`, search))
      add(join.alias, join.entity, join.label);
  }

  for (const expr of [...params.select, ...(params.groupBy ?? [])]) {
    if (typeof expr !== "string" || expr.includes(" AS ") || expr.includes("(")) continue;
    const arg = parseExpr(meta, expr, search).args[0];
    const field = arg?.field;
    if (!arg?.path || !field || !["Field", "Custom"].includes(field.type ?? "")) continue;
    let idFieldName: string | null = null;
    if (field.fk_entity && !arg.suffix) idFieldName = arg.path;
    else if (field.name !== field.fieldName && !field.custom_field_id)
      idFieldName = arg.path.slice(0, -1 - field.name.length);
    if (!idFieldName || entities.some((known) => known.join === idFieldName)) continue;
    const idArg = parseExpr(meta, idFieldName, search).args[0];
    const idField = idArg?.field;
    if (!idField?.fk_entity || idField.fk_entity === "Relationship") continue;
    if (mustAggregate(meta, idFieldName, search) || !getEntity(meta, idField.fk_entity)) continue;
    const attrs = idField.input_attrs;
    const own =
      attrs && typeof attrs === "object" && "label" in attrs && typeof attrs.label === "string"
        ? attrs.label
        : idField.label;
    add(idFieldName, idField.fk_entity, (idArg?.join ? `${idArg.join.label}: ` : "") + own);
  }
  return entities;
}

/**
 * The joins whose tasks the actions menu offers (searchAdminTasksConfig): the saved choice where
 * it still names actionable entities, else the search's own entity or the first one.
 */
export function enabledJoins(entities: ActionableEntity[], saved: unknown): string[] {
  const valid = new Set(entities.map((entity) => entity.join));
  if (Array.isArray(saved)) {
    const kept = saved.filter(
      (join): join is string => typeof join === "string" && valid.has(join),
    );
    if (kept.length || saved.length === 0) return kept;
  }
  const first = entities[0];
  if (!first) return [];
  return [valid.has("") ? "" : first.join];
}
