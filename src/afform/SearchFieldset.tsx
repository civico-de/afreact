import { useQuery } from "@tanstack/react-query";
import { renderedCoreHas, SEARCH_FIELDSET_NAMES } from "../coreVersion";
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ActionDispatch,
  type ReactNode,
  type RefObject,
} from "react";
import { api4, errorMessage, isRecord } from "../api/civi";
import { AfreactSearch } from "../search/AfreactSearch";
import { savedColumnsOf } from "../search/ColumnPicker";
import { evaluateDisplayFilters, routeKeys, RouteOptionsContext } from "../search/displayFilters";
import { SmartChart } from "../search/SmartChart";
import { SMART_CHART_TAG, displayTypeOf } from "../search/types";
import {
  defaultValues,
  fieldsetReducer,
  filterValues,
  initialState,
  operatorOf,
  SEARCH_DELAY_MS,
  urlText,
  writesWhole,
  type FieldsetAction,
  type FieldsetReducerState,
  type FilterField,
  type FilterValues,
  type ParamSet,
  type ValueContext,
} from "../search/filters";
import { useHashParams, useParamStore, useUrlPrefix } from "../url/UrlState";
import { Field, fieldClasses } from "./Field";
import {
  fieldAttributesNote,
  searchDisplayCheck,
  searchRangeNote,
  unknownFilterAttributes,
} from "./support";
import { TabCount, useTab } from "./Tabs";
import { TAB_COUNT } from "./tabsets";
import { holds as conditionHolds } from "./conditions";
import type { ElementNode, FormData, LayoutNode } from "./types";
import { isElement, isFieldDefn } from "./types";
import { FieldEnvContext } from "./fields/env";
import { RANGE_TYPES } from "./fields/SearchRange";
import { Unsupported } from "./Unsupported";

/**
 * A search form's af-fieldset without entity: its af-fields are filters, and the search
 * displays inside search with their values (afFieldset + searchDisplayBaseTrait).
 */

interface FieldsetContextValue {
  state: FieldsetReducerState;
  dispatch: ActionDispatch<[FieldsetAction]>;
  /** False until a saved filter set (`#?_s=`) has loaded. */
  ready: boolean;
  /** afFieldset.getName() and the form, for the fields that call the server. */
  name: string;
  formName: string;
  /** The saved set's shown columns, per "search.display". */
  columns: unknown;
  fields: FilterField[];
  /** The saved set the URL names (`_s`), if any. */
  setId: string | null;
  /** Applies a saved set as afSearchParamSets does: a new history entry `#?_s=<id>`. */
  select: (id: number) => void;
  /** The tables' picked columns per "search.display", as getToggledColumns() reports them. */
  toggled: Record<string, Record<string, string>>;
  reportColumns: (key: string, columns: Record<string, string>) => void;
}

const SearchFieldsetContext = createContext<FieldsetContextValue | null>(null);

interface SearchDisplayContextValue {
  applied: FilterValues;
  latestValues: RefObject<FilterValues>;
  columns: unknown;
  setId: string | null;
  ready: boolean;
  reportColumns: (key: string, columns: Record<string, string>) => void;
}

/** Applied-only slice for embedded displays so typing in filters does not re-render tables until debounce. */
const SearchDisplayContext = createContext<SearchDisplayContextValue | null>(null);

export function useSearchFieldset(): FieldsetContextValue | null {
  return useContext(SearchFieldsetContext);
}

/** The af-fields of a fieldset, without those of fieldsets nested in it, with their af-if rules. */
export function filterFields(nodes: LayoutNode[], outer: string[] = []): FilterField[] {
  return nodes.filter(isElement).flatMap((node) => {
    if (node["af-fieldset"] !== undefined) return [];
    const rule = node["af-if"];
    const conditions = typeof rule === "string" ? [...outer, rule] : outer;
    if (node["#tag"] === "af-field" && isFieldDefn(node.defn))
      return [{ name: String(node.name), defn: node.defn, conditions }];
    return filterFields(node["#children"] ?? [], conditions);
  });
}

/** Whether every af-if around a field holds; a rule that cannot be read hides it, as afIf. */
function holds(field: FilterField, data: FormData): boolean {
  try {
    return (field.conditions ?? []).every((rule) => conditionHolds(rule, data));
  } catch {
    return false;
  }
}

/**
 * afFieldset.getName() without an entity: the first search display inside, by its display name,
 * or from 6.22 as `search.display`, which also names a default display without one.
 */
export function fieldsetName(nodes: LayoutNode[], keyed: boolean): string {
  for (const node of nodes.filter(isElement)) {
    const search = node["search-name"];
    const display = node["display-name"];
    if (keyed && typeof search === "string") {
      return typeof display === "string" && display ? `${search}.${display}` : search;
    }
    if (!keyed && typeof display === "string" && typeof search === "string") return display;
    const inner = fieldsetName(node["#children"] ?? [], keyed);
    if (inner) return inner;
  }
  return "";
}

/** The bound `store-values` attribute; FormBuilder writes "1". */
function storesValues(value: unknown): boolean {
  return typeof value === "string" && !["", "0", "false"].includes(value.trim());
}

function readStored(key: string): FilterValues | undefined {
  const stored = window.CRM.cache?.get(key, {});
  return isRecord(stored) ? stored : undefined;
}

async function loadParamSet(formName: string, id: string): Promise<ParamSet> {
  const [found] = await api4<ParamSet>("SearchParamSet", "get", {
    where: [
      ["id", "=", id],
      ["afform_name", "=", formName],
    ],
    select: ["filters", "columns"],
  });
  // afFieldset keeps an empty set when the id belongs to no set of this form.
  return found ?? { missing: true };
}

/** What a set that failed to load counts as: one the id names not. */
const UNLOADED: ParamSet = { missing: true };

interface SearchFieldsetProps {
  node: ElementNode;
  formName: string;
  /** The form's data, which the fields' af-if rules read. */
  data?: FormData;
  children: ReactNode;
}

const NO_DATA: FormData = {};

export function SearchFieldset({ node, formName, data = NO_DATA, children }: SearchFieldsetProps) {
  const store = useParamStore();
  const everyField = useMemo(() => filterFields(node["#children"] ?? []), [node]);
  // A filter under an af-if that fails neither starts with a value nor keeps one, as afIf.
  const shownKey = everyField
    .flatMap((field, index) => (holds(field, data) ? [String(index)] : []))
    .join(",");
  const fields = useMemo(() => {
    const shown = new Set(shownKey ? shownKey.split(",") : []);
    return everyField.filter((_, index) => shown.has(String(index)));
  }, [everyField, shownKey]);
  const name = useMemo(
    () => fieldsetName(node["#children"] ?? [], renderedCoreHas(SEARCH_FIELDSET_NAMES)),
    [node],
  );
  const cacheKey = `afform:${formName}${name}`;
  const stores = storesValues(node["store-values"]);
  const [context] = useState<ValueContext>(() => ({ userContactId: window.CRM.config?.cid }));
  // Read once, as afFieldset's reloadedStoredValues: a filter shown later still finds its value.
  const [stored] = useState(() => (stores ? readStored(cacheKey) : undefined));
  const [route, setRoute] = useState(() => store.params());
  // The route last set, ahead of `route` until the render that shows it.
  const latestRoute = useRef(route);
  const reroute = useCallback((next: URLSearchParams) => {
    latestRoute.current = next;
    setRoute(next);
  }, []);
  useEffect(
    () =>
      store.external(() => {
        reroute(store.params());
      }),
    [store, reroute],
  );
  const setId = route.get("_s");
  const paramSet = useQuery({
    queryKey: ["SearchParamSet", "get", formName, setId],
    queryFn: () => loadParamSet(formName, setId ?? ""),
    enabled: !!setId,
  });
  // deviation:param-set-load-error-shown
  const loadedSet = paramSet.data ?? (paramSet.isError ? UNLOADED : undefined);
  const loadedAt = paramSet.dataUpdatedAt || paramSet.errorUpdatedAt;
  const [state, dispatch] = useReducer(fieldsetReducer, null, () => {
    const initial = initialState({
      fields,
      fieldsetName: name,
      params: route,
      stored,
      paramSet: loadedSet,
      context,
    });
    return { ...initial, applied: initial.values, commits: 0 };
  });

  // A new hash or a settled saved set (loaded or failed) sets the fields again, as afField's
  // routeParams watcher; by identity, as own writes leave `route` behind and a link back is new.
  const [seen, setSeen] = useState({ route, loaded: loadedAt });
  if (seen.route !== route || seen.loaded !== loadedAt) {
    setSeen({ route, loaded: loadedAt });
    dispatch({
      type: "route",
      fields,
      fieldsetName: name,
      params: route,
      paramSet: loadedSet,
      context,
    });
  }
  const [shownBefore, setShownBefore] = useState(shownKey);
  if (shownBefore !== shownKey) {
    setShownBefore(shownKey);
    const before = new Set(shownBefore ? shownBefore.split(",") : []);
    const now = new Set(shownKey ? shownKey.split(",") : []);
    dispatch({
      type: "shown",
      shown: everyField.filter((_, index) => now.has(String(index)) && !before.has(String(index))),
      // afIfDestroy leaves a display-only field's value.
      hidden: everyField.filter(
        (field, index) =>
          before.has(String(index)) &&
          !now.has(String(index)) &&
          field.defn.input_type !== "DisplayOnly",
      ),
      fieldsetName: name,
      params: route,
      stored,
      paramSet: loadedSet,
      context,
    });
  }

  // A commit without a change leaves the state as it is. Until a saved set has loaded or
  // failed to, nothing commits: the set replaces what was typed, as in afField.
  const ready = !setId || loadedSet !== undefined;
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => {
      dispatch({ type: "commit" });
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [state.values, ready]);

  // afFieldset's watcher stores every change, the untouched first values included.
  useEffect(() => {
    if (stores && Object.keys(state.values).length) window.CRM.cache?.set(cacheKey, state.values);
  }, [stores, cacheKey, state.values]);

  useUrlWriter(fields, everyField, name, state, context, route, latestRoute, loadedSet);

  const [toggled, setToggled] = useState<Record<string, Record<string, string>>>({});
  const reportColumns = useCallback((key: string, picked: Record<string, string>) => {
    setToggled((all) => {
      if (JSON.stringify(all[key] ?? {}) === JSON.stringify(picked)) return all;
      const rest = Object.fromEntries(Object.entries(all).filter(([other]) => other !== key));
      return Object.keys(picked).length ? { ...rest, [key]: picked } : rest;
    });
  }, []);
  const select = useCallback(
    (id: number) => {
      store.write(new URLSearchParams({ _s: String(id) }), { push: true });
      reroute(store.params());
    },
    [store, reroute],
  );
  const latestValues = useRef(state.values);
  useEffect(() => {
    latestValues.current = state.values;
  }, [state.values]);
  const columns = loadedSet?.columns;
  const value = useMemo(
    () => ({
      state,
      dispatch,
      ready,
      name,
      formName,
      columns,
      fields,
      setId,
      select,
      toggled,
      reportColumns,
    }),
    [state, ready, name, formName, columns, fields, setId, select, toggled, reportColumns],
  );
  const displayValue = useMemo(
    () => ({
      applied: state.applied,
      latestValues,
      columns,
      setId,
      ready,
      reportColumns,
    }),
    [state.applied, columns, setId, ready, reportColumns],
  );
  return (
    <SearchDisplayContext.Provider value={displayValue}>
      <SearchFieldsetContext.Provider value={value}>
        {paramSet.isError && (
          <div className="alert alert-danger" role="alert">
            {errorMessage(paramSet.error)}
          </div>
        )}
        {children}
      </SearchFieldsetContext.Provider>
    </SearchDisplayContext.Provider>
  );
}

/**
 * Writes the user's filter changes to the hash under the keys afField reads. Values equal to
 * what a reload would give anyway stay out: the saved set's (`_s`), else the defaults.
 */
// deviation:param-set-edits-in-url
function useUrlWriter(
  fields: FilterField[],
  everyField: FilterField[],
  name: string,
  state: FieldsetReducerState,
  context: ValueContext,
  route: URLSearchParams,
  latestRoute: RefObject<URLSearchParams>,
  paramSet: ParamSet | undefined,
) {
  const store = useParamStore();
  const prefix = useUrlPrefix(name);
  // Every filter once, a shown one ahead of a hidden one of the same name.
  const unique = useMemo(() => {
    const seen = new Set<string>();
    const result: typeof fields = [];
    for (const field of [...fields, ...everyField]) {
      if (seen.has(field.name)) continue;
      seen.add(field.name);
      result.push(field);
    }
    return result;
  }, [fields, everyField]);
  const shown = useMemo(() => new Set(fields.map((field) => field.name)), [fields]);
  const defaults = useMemo(() => filterValues(defaultValues(fields, context)), [fields, context]);
  const write = useEffectEvent(() => {
    const setId = route.get("_s");
    // A set still loading decides the values once it lands, as afFormReset does; a route set
    // since this render (a picked set, a link) decides them in the render that shows it.
    if ((setId && paramSet === undefined) || latestRoute.current !== route) return;
    const params = store.params();
    const filters = filterValues(state.applied);
    const base = setId && !paramSet?.missing ? filterValues(paramSet?.filters ?? {}) : defaults;
    for (const field of unique) {
      const plain = field.name;
      const full = `${name}.${field.name}`;
      params.delete(prefix ? plain : full);
      // A filter an af-if hides has no value, so the hash carries none either.
      if (!shown.has(plain) || JSON.stringify(filters[plain]) === JSON.stringify(base[plain]))
        params.delete(prefix ? full : plain);
      // A chosen operator travels with the value: a reload assumes the field's own.
      else params.set(prefix ? full : plain, urlText(state.applied[plain], operatorOf(field, {})));
    }
    // Written at once, not queued, so a pick that replaces the hash after it cannot be overtaken.
    store.write(params);
  });
  useEffect(() => {
    if (state.commits > 0) write();
  }, [state.commits]);
}

/** An af-field inside a search fieldset: its value is a filter. */
export function FilterFieldNode({
  node,
  fieldset,
  rules,
}: {
  node: ElementNode;
  fieldset: FieldsetContextValue;
  /** The af-required and af-disabled conditions as they stand, and those it cannot read. */
  rules: { required: boolean | undefined; disabled: boolean; errors: string[] };
}) {
  const name = String(node.name);
  const given = node.defn;
  if (!isFieldDefn(given)) return <Unsupported what={`field ${name} without metadata`} />;
  const defn = { ...given, required: rules.required ?? given.required };
  const field = { name, defn };
  const { state, dispatch } = fieldset;
  const operator = operatorOf(field, state.operators);
  const current = state.values[name];
  const value =
    operator && !writesWhole(defn) ? (isRecord(current) ? current[operator] : undefined) : current;
  const unknown = [...unknownFilterAttributes(node), ...rules.errors];
  const label = defn.label === false ? name : (defn.label ?? name);
  return createElement(
    "af-field",
    {
      name,
      className: `${fieldClasses(defn)} ${typeof node.class === "string" ? node.class : ""}`.trim(),
    },
    unknown.length > 0 && <Unsupported what={fieldAttributesNote(unknown, name)} />,
    defn.search_range && !RANGE_TYPES.has(defn.input_type) ? (
      <Unsupported what={searchRangeNote(label)} />
    ) : (
      <FieldEnvContext.Provider
        value={{
          formName: fieldset.formName,
          modelName: fieldset.name,
          fieldName: name,
          values: state.values,
        }}
      >
        <Field
          defn={defn}
          value={value}
          disabled={rules.disabled}
          onChange={(next) => {
            dispatch({ type: "input", field, value: next });
          }}
          operator={
            defn.expose_operator ? (
              <select
                className="form-control afform-search-operator"
                aria-label={ts("Operator")}
                value={operator ?? ""}
                onChange={(event) => {
                  dispatch({ type: "operator", field, operator: event.target.value });
                }}
              >
                {Object.entries(defn.operators ?? {}).map(([key, text]) => (
                  <option key={key} value={key}>
                    {text}
                  </option>
                ))}
              </select>
            ) : undefined
          }
        />
      </FieldEnvContext.Provider>
    ),
  );
}

interface FieldsetDisplayProps {
  node: ElementNode;
  formName: string;
  /** Takes the labels of the display's own filters; core reads them only inside a fieldset. */
  onLabels: (labels: string[]) => void;
}

/**
 * An embedded search display: searches with the fieldset's values and its own `filters`,
 * which win on the same key (getFilters()).
 */
export function FieldsetDisplay({ node, formName, onLabels }: FieldsetDisplayProps) {
  const search = String(node["search-name"]);
  const display = String(node["display-name"]);
  const fieldset = useContext(SearchDisplayContext);
  const options = useContext(RouteOptionsContext);
  const tab = useTab();
  const inTab = tab !== null;
  const type = displayTypeOf(node["#tag"]) ?? "table";
  const check = useMemo(() => searchDisplayCheck(node, options, inTab), [node, options, inTab]);
  const params = useHashParams(check.filters ? routeKeys(check.filters) : []);
  const notes = check.notes.map((note) => <Unsupported key={note} what={note} />);
  if (check.filters === null) return notes;
  const own = evaluateDisplayFilters(check.filters, params, options);
  const merged = (values: FilterValues | undefined) => ({
    ...(values ? filterValues(values) : {}),
    ...own,
  });
  const enabled = (fieldset?.ready ?? true) && (tab?.shown ?? true);
  if (node["#tag"] === SMART_CHART_TAG) {
    return (
      <>
        {notes}
        {inTab && node["total-count"] === TAB_COUNT && (
          <TabCount search={search} display={display} afform={formName} filters={own} />
        )}
        {enabled && (
          <SmartChart
            search={search}
            display={display}
            formName={formName}
            entity={node["api-entity"]}
            settings={check.settings}
            ownFilters={own}
            readFormFilters={() => {
              if (!fieldset) return {};
              return filterValues(
                check.settings?.button ? fieldset.latestValues.current : fieldset.applied,
              );
            }}
            onLabels={fieldset ? onLabels : undefined}
          />
        )}
      </>
    );
  }
  return (
    <>
      {notes}
      {/* A chart aggregates its rows, so their count is not what it shows. */}
      {inTab && node["total-count"] === TAB_COUNT && type !== "chart-kit" && (
        <TabCount
          search={String(node["search-name"])}
          display={String(node["display-name"])}
          afform={formName}
          filters={own}
        />
      )}
      <AfreactSearch
        search={search}
        display={display}
        type={type}
        settings={check.settings}
        label={typeof node["display-label"] === "string" ? node["display-label"] : undefined}
        savedColumns={savedColumnsOf(fieldset?.columns, `${search}.${display}`)}
        savedSet={fieldset?.setId ?? null}
        // The form also outside a fieldset, so its markup filters apply. deviation:display-outside-fieldset-form
        afform={formName}
        filters={merged(fieldset?.applied)}
        readTyped={() => merged(fieldset?.latestValues.current)}
        enabled={enabled}
        onLabels={fieldset ? onLabels : undefined}
        onColumns={fieldset?.reportColumns}
      />
    </>
  );
}

/** Search displays in a layout: with more than one, their URL keys carry their names. */
export function countDisplays(nodes: LayoutNode[]): number {
  return nodes
    .filter(isElement)
    .reduce(
      (count, node) =>
        count +
        (node["#tag"].startsWith("crm-search-display-") ? 1 : 0) +
        countDisplays(node["#children"] ?? []),
      0,
    );
}
