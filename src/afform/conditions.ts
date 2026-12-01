import { renderedCoreHas, TOKEN_EXPRESSIONS } from "../coreVersion";
import { literal } from "./expressions";
import type { FormData } from "./types";

/**
 * afForm's checkConditions(): the conditions FormBuilder writes into af-if,
 * af-required, af-disabled and option `if`, evaluated against the form data.
 */

export type Condition = [unknown, unknown, unknown?];

const isConditionList = (value: unknown): value is Condition[] =>
  Array.isArray(value) && value.every((clause) => Array.isArray(clause));

const isIndexable = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Whether the running core reads af-if, af-required, af-disabled and option `if` as JSON with tokens. */
const tokenExpressions = () => renderedCoreHas(TOKEN_EXPRESSIONS);

/** Whether an af-if, af-required or af-disabled attribute holds, read as the running core reads it. */
export function holds(attribute: string, data: FormData): boolean {
  return tokenExpressions()
    ? checkExpression(parseExpression(attribute), data)
    : checkConditions(parseConditions(attribute), data);
}

/** Whether an option's `if` holds: a condition list, or from 6.22 an expression as JSON text. */
export function optionHolds(condition: unknown, data: FormData): boolean {
  if (!tokenExpressions()) {
    if (!isConditionList(condition)) throw new Error("An option's if must be a condition list.");
    return checkConditions(condition, data);
  }
  return checkExpression(
    typeof condition === "string" ? parseExpression(condition) : condition,
    data,
  );
}

/** CRM.afform.parseExpression() of 6.22: JSON with tokens, reading the older form as well. */
export function parseExpression(attribute: string): unknown {
  const text = (
    attribute.startsWith("(") && attribute.endsWith(")") ? attribute.slice(1, -1) : attribute
  )
    .replace(/&quot;/g, '"')
    .trim();
  const parsed = parseJson(text);
  return angularTerms(Array.isArray(parsed) ? parsed : text);
}

/** JSON.parse(), or undefined for text that is no JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** replaceAngularTerms(): a path into the form data becomes a token, double-encoded JSON is read. */
function angularTerms(expression: unknown): unknown {
  if (Array.isArray(expression)) return expression.map(angularTerms);
  if (typeof expression !== "string") return expression;
  let text = expression;
  if (text.includes("[fields]") || text.includes("[joins]")) {
    const path = text.replaceAll("[", ".").replaceAll("]", "");
    text = `[${path.replace(".joins.", ".").replace(".fields.", ".")}]`;
  }
  const parsed = parseJson(text);
  return Array.isArray(parsed) || typeof parsed === "string" || typeof parsed === "boolean"
    ? parsed
    : text;
}

/** afForm's evaluateBooleanExpression() of 6.22: AND, OR and NOT over token clauses. */
export function checkExpression(expression: unknown, data: FormData): boolean {
  if (!Array.isArray(expression)) {
    throw new Error(`Unsupported expression, expected boolean array: ${asText(expression)}`);
  }
  // A bare list of clauses is an AND.
  if (expression.every(Array.isArray)) return expression.every((sub) => checkExpression(sub, data));
  const [head, operands, expected] = expression as unknown[];
  const list: unknown[] = Array.isArray(operands) ? operands : [];
  if (head === "AND") return list.every((sub) => checkExpression(sub, data));
  if (head === "OR") return list.some((sub) => checkExpression(sub, data));
  if (head === "NOT") return list.every((sub) => !checkExpression(sub, data));
  return compare(tokenValue(head, data), asText(operands), expected) === true;
}

/** afForm's getTokenValue(): `[Individual1.0.first_name]` or `[Individual1.0.Email.0.email]`. */
function tokenValue(token: unknown, data: FormData): unknown {
  if (typeof token !== "string") return "";
  const [entity = "", index = "", ...rest] = token.slice(1, -1).split(".");
  const item = data[entity]?.[Number(index)];
  if (!item) return "";
  // A custom field's name holds dots.
  const name = rest.join(".");
  if (item.fields[name] !== undefined) return item.fields[name];
  const [join = "", joinIndex = "", ...field] = rest;
  const joined = item.joins?.[join]?.[Number(joinIndex)];
  const value = joined?.[field.join(".")];
  return value === undefined ? "" : value;
}

/** af-if="(…)": a JSON condition list in parentheses, as FormDataModel.php decodes it. */
export function parseConditions(attribute: string): Condition[] {
  const json = attribute.trim().replace(/^\(([\s\S]*)\)$/, "$1");
  const conditions: unknown = JSON.parse(json);
  if (!isConditionList(conditions)) throw new Error(`Conditions must be a list: ${attribute}`);
  return conditions;
}

export function checkConditions(
  conditions: Condition[],
  data: FormData,
  op: unknown = "AND",
): boolean {
  const operator = op === "" || op === null || op === undefined ? "AND" : op;
  // OR and AND invert each other; NOT is OR flipped at the end.
  let result = operator === "AND";
  const flip = !result;
  for (const clause of conditions) {
    const group = clause[1];
    const matches = isConditionList(group)
      ? checkConditions(group, data, clause[0])
      : compare(evaluate(clause[0], data), String(clause[1]), evaluate(clause[2], data));
    if (matches === flip) result = flip;
  }
  return operator === "NOT" ? !result : result;
}

const PATH = /^[A-Za-z_$][\w$]*(?:\[[^\]]+\]|\.[A-Za-z_$][\w$]*)*$/;
const SEGMENT = /\[\s*(?:'([^']*)'|"([^"]*)"|([^\]]*?))\s*\]|\.?([A-Za-z_$][\w$]*)/g;

/** The two Angular expression shapes conditions use: a literal, or a path into the form data. */
export function evaluate(expression: unknown, data: FormData): unknown {
  if (typeof expression !== "string") return expression;
  const text = expression.trim();
  if (text === "") return undefined;
  if (/^'(?:[^'\\]|\\.)*'$/.test(text)) return literal(text);
  // $parse reads numbers JSON does not, such as .5, 5. and +5.
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return Number(text);
  if (!PATH.test(text) || text === "true" || text === "false" || text === "null") {
    const value: unknown = JSON.parse(text);
    return value;
  }
  let value: unknown = data;
  for (const match of text.matchAll(SEGMENT)) {
    const key = match[1] ?? match[2] ?? match[3] ?? match[4] ?? "";
    value = isIndexable(value) && Object.hasOwn(value, key) ? value[key] : undefined;
  }
  return value;
}

/** angular.equals(): deep equality where NaN equals NaN. */
function equals(a: unknown, b: unknown): boolean {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true;
  if (!isIndexable(a) || !isIndexable(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && equals(a[key], b[key]))
  );
}

function like(text: string, pattern: string): boolean {
  const source = pattern
    // An asterisk is text too, where core's escaping leaves it. deviation:condition-like-asterisk
    .replace(/([.*+?^=!:${}()|[\]/\\])/g, "\\$1")
    .replace(/%/g, ".*")
    .replace(/_/g, ".");
  return new RegExp(`^${source}$`, "i").test(text);
}

const lower = (value: unknown) => (typeof value === "string" ? value.toLowerCase() : value);

/** String() over JSON form data: a list joins its items, an object reads "[object Object]". */
export function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.join();
  if (isIndexable(value)) return Object.prototype.toString.call(value);
  if (value === null || value === undefined) return String(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  throw new TypeError(`Form data holds no ${typeof value} value.`);
}

/** A list or object compares as its text, as JavaScript's relational operators convert it. */
const primitive = (value: unknown) => (isIndexable(value) ? asText(value) : value);

/** JavaScript's relational comparison: two strings compare as text, anything else as numbers. */
function order(left: unknown, right: unknown): number {
  const a = primitive(left);
  const b = primitive(right);
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  return Number(a) - Number(b);
}

// deviation:condition-is-empty-values
/** No answer: unset, "", an empty list or an empty range; false and 0 are answers. */
function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return !value.length;
  return typeof value === "object" && !Object.keys(value).length;
}

/** undefined for an operator afForm does not know: the clause decides nothing. */
export function compare(left: unknown, op: string, right: unknown): boolean | undefined {
  const yes = op !== "!=" && !op.includes("NOT ");
  switch (op) {
    case "=":
    case "!=":
    case "==":
      return equals(lower(left), lower(right)) === yes;
    case ">":
      return order(left, right) > 0;
    case "<":
      return order(left, right) < 0;
    case ">=":
      return order(left, right) >= 0;
    case "<=":
      return order(left, right) <= 0;
    case "IS EMPTY":
    case "IS NOT EMPTY":
      return isEmpty(left) === yes;
    // Offered by the builder and checked by the server, as is_null(). deviation:condition-is-null
    case "IS NULL":
    case "IS NOT NULL":
      return (left === null || left === undefined) === yes;
    case "CONTAINS":
    case "NOT CONTAINS":
      if (Array.isArray(left)) return left.includes(right) === yes;
      if (typeof left === "string" && typeof right === "string") {
        return left.toLowerCase().includes(right.toLowerCase()) === yes;
      }
      return equals(left, right) === yes;
    case "IN":
    case "NOT IN":
      return (Array.isArray(right) ? right.includes(left) : equals(left, right)) === yes;
    case "BETWEEN":
    case "NOT BETWEEN":
      // Without a pair of bounds BETWEEN is false and NOT BETWEEN true.
      if (!Array.isArray(right) || right.length !== 2) return !yes;
      return (order(left, right[0]) >= 0 && order(left, right[1]) <= 0) === yes;
    case "LIKE":
    case "NOT LIKE":
      if (typeof left === "string" && typeof right === "string") return like(left, right) === yes;
      return equals(left, right) === yes;
    default:
      return undefined;
  }
}
