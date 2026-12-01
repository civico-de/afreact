import type { Condition } from "./conditions";

/** Afform layout in the deep array format of CRM_Afform_ArrayHtml. */
export interface TextNode {
  "#text": string;
}
export interface CommentNode {
  "#comment": string;
}
export interface ElementNode {
  "#tag": string;
  "#children"?: LayoutNode[];
  [attribute: string]: unknown;
}
export type LayoutNode = TextNode | CommentNode | ElementNode;

export interface FieldOption {
  id: string | number | boolean;
  label: string;
  /** Conditions under which FormBuilder shows the option. */
  /** A condition list; from 6.22 an expression, which the builder may save as JSON text. */
  if?: Condition[] | string;
}

/** Field metadata as merged by core's AfformMetadataInjector. */
export interface FieldDefn {
  name: string;
  label?: string | false;
  input_type: string;
  data_type: string;
  required?: boolean;
  /** FormBuilder's "Disable this field"; an af-disabled condition replaces it. */
  disabled?: boolean;
  options?: FieldOption[] | false;
  input_attrs?: {
    /** Entity action this field selects a record for, e.g. "update" on the id field. */
    autofill?: string;
    multiple?: boolean;
    placeholder?: string;
    /** Search ranges: the placeholder of the high input. */
    placeholder2?: string;
    time?: boolean;
    /** A custom field's date format, e.g. "yy" (year only) or "M yy" (month only). */
    date?: boolean | string;
    /** A Range field over options carries their ids, which may be numeric strings. */
    min?: number | string;
    max?: number | string;
    step?: number | string;
    maxlength?: number;
    /** Text and TextArea only, as in core's templates. */
    minlength?: number;
    rows?: number;
    cols?: number;
    /** EntityRef: list results before anything is typed. */
    autoOpen?: boolean;
    /** EntityRef: links to quick-add forms, all of the entity's (true) or by path. */
    quickAdd?: boolean | string[];
    /** ChainSelect: the field whose value filters the options; EntityRef: the one picking dfk_entities. */
    control_field?: string;
  };
  /** Classes for the inputs, e.g. "btn btn-default" for radio buttons styled as buttons. */
  input_style?: string | null;
  help_pre?: string | null;
  help_post?: string | null;
  /** DisplayOnly: how to show the value of a rich text, file or URL field. */
  display_format?: "html" | "file" | "url";
  serialize?: number | null;
  afform_default?: unknown;
  /** The template afField ng-includes: the input type's own unless an extension replaces it. */
  template?: string | null;
  /** Search filters: the operator a value is sent with, e.g. {title: {CONTAINS: "x"}}. */
  search_operator?: string | null;
  /** Search filters: the user picks the operator from `operators` (operator => label). */
  expose_operator?: boolean;
  operators?: Record<string, string>;
  /** Search filters: a low and a high value ({">=": …, "<=": …}). */
  search_range?: boolean;
  is_date?: boolean | number;
  fk_entity?: string | null;
  /** A dynamic foreign key: the entity for each value of input_attrs.control_field. */
  dfk_entities?: Record<string, string> | null;
}

export interface FormDefinition {
  name: string;
  title: string | null;
  type: string;
  /** afForm saves a draft on its own a while after each change. */
  autosave_draft?: boolean;
  /** afCore's form metadata, sent as `afform` with crmFormSuccess and crmFormError. */
  meta: Record<string, unknown>;
  layout: LayoutNode[];
  /** Translations of the ts() texts in the form's and its blocks' layouts; PHP sends [] for none. */
  strings: Record<string, string> | [];
}

export type Values = Record<string, unknown>;
export interface EntityItem {
  fields: Values;
  /** Prefill sends null for a location block whose location type the contact lacks. */
  joins?: Record<string, (Values | null)[]>;
  /** The extra fields of an item of a repeated fieldset, by their definition's name. */
  extras?: Values;
}
/** Afform submission values: entity name => items. */
export type FormData = Record<string, EntityItem[]>;

/** Where a field's value lives: an entity item, one of its join records, or its extra fields. */
export interface Scope {
  entity: string;
  index: number;
  join?: string;
  joinIndex?: number;
  /** Set inside an af-repeat of join records, where is_primary is exclusive. */
  repeated?: boolean;
  /** Set inside an item of a repeated fieldset, whose extra fields keep values of their own. */
  slot?: boolean;
  /** The item's extra fields (`extras`) rather than its entity fields. */
  extras?: boolean;
}

/** Metadata the server merges into an af-field; a field without it renders as unsupported. */
export function isFieldDefn(value: unknown): value is FieldDefn {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "data_type" in value &&
    typeof value.data_type === "string" &&
    "input_type" in value &&
    typeof value.input_type === "string" &&
    value.input_type !== ""
  );
}

export function fieldLabel(defn: FieldDefn): string {
  return defn.label === false ? defn.name : (defn.label ?? defn.name);
}

export function isElement(node: LayoutNode): node is ElementNode {
  return "#tag" in node;
}
