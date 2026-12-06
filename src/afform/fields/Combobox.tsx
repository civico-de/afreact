import { useCombobox } from "downshift";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";
import type { AutocompleteItem, SearchContext, SearchPage } from "./autocomplete";

/**
 * An ARIA 1.2 combobox over `<Entity>.autocomplete`, in the markup and classes of
 * $.fn.crmAutocomplete's select2 widget so the theme styles it. A lazy chunk: it imports
 * nothing of the entry, so callers hand it the search and the item text.
 */

/** select2's quietMillis in $.fn.crmAutocomplete. */
export const SEARCH_DELAY_MS = 250;

interface ComboboxBase {
  id: string;
  /** Names the listbox; the input is named by the field's <label>. */
  label: string | undefined;
  placeholder: string | undefined;
  describedBy: string | undefined;
  labelledBy?: string;
  dropdownAutoWidth?: boolean;
  className: string | undefined;
  disabled: boolean;
  required: boolean;
  multiple: boolean;
  /** Without autoOpen select2 waits for one character before it searches. */
  minLength: number;
  /** The records of the current value, in its order. */
  selected: AutocompleteItem[];
  /** True while the records of the current value load. */
  resolving: boolean;
  itemText: (item: AutocompleteItem) => string;
  onSelect: (item: AutocompleteItem) => void;
  onRemove: (item: AutocompleteItem) => void;
  /** Takes the focus on mount, for an editor whose first input it is. */
  autoFocus?: boolean;
  /** Shows the list on mount, as select2 opens a dropdown's search. */
  initialOpen?: boolean;
  invalid?: boolean;
  /** Identifies the remote search scope (e.g. dynamic target entity) so stale results are ignored. */
  scopeKey?: string;
}

/** A server search after select2's wait, or a local list filtered at once, as select2 over `data`. */
export type ComboboxProps = ComboboxBase &
  (
    | {
        /** Rejects with an Error carrying the server's message. */
        load: (input: string, context: SearchContext) => Promise<SearchPage>;
        filter?: undefined;
      }
    | { filter: (input: string) => AutocompleteItem[]; load?: undefined }
  );

interface Results {
  scopeKey: string;
  term: string;
  items: AutocompleteItem[];
  more: boolean;
  context: SearchContext | null;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  searchId: number;
}

let nextSearchId = 0;
function allocateSearchId(): number {
  nextSearchId += 1;
  return nextSearchId;
}
const loadingMoreIds = new Set<number>();

const NO_RESULTS: Results = {
  scopeKey: "",
  term: "",
  items: [],
  more: false,
  context: null,
  loading: false,
  loadingMore: false,
  error: null,
  searchId: 0,
};

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

function failure(error: unknown): string {
  return error instanceof Error ? error.message : JSON.stringify(error);
}

/** Sets a ref of either kind, as React does on attach and detach. */
function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
}

/** Consecutive items of one optgroup, with the list index of the first. */
function runs(items: AutocompleteItem[]) {
  const result: { group: string | undefined; start: number; members: AutocompleteItem[] }[] = [];
  items.forEach((item, index) => {
    const last = result.at(-1);
    if (last && last.group === item.group) last.members.push(item);
    else result.push({ group: item.group, start: index, members: [item] });
  });
  return result;
}

/** CRM.utils.formatSelect2Result. */
function ResultRow({ item, text }: { item: AutocompleteItem; text: string }) {
  return (
    <div className="crm-select2-row">
      {item.image !== undefined ? (
        <div className="crm-select2-image">
          <img src={item.image} alt="" />
        </div>
      ) : (
        item.icon_class && (
          <div className="crm-select2-icon">
            <div className={`crm-icon ${item.icon_class}-icon`} />
          </div>
        )
      )}
      <div>
        <div className={classes("crm-select2-row-label", item.label_class)}>
          <ItemMarks item={item} icon />
          {text}
        </div>
        <div className="crm-select2-row-description">
          {(item.description ?? []).map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </div>
      </div>
    </div>
  );
}

function ItemMarks({ item, icon }: { item: AutocompleteItem; icon: boolean }): ReactNode {
  return (
    <>
      {item.color && (
        <>
          <span className="crm-select-item-color" style={{ backgroundColor: item.color }} />{" "}
        </>
      )}
      {icon && item.icon && (
        <>
          <i className={`crm-i ${item.icon}`} role="img" aria-hidden="true" />{" "}
        </>
      )}
    </>
  );
}

// deviation:entityref-aria-combobox
export function Combobox(props: ComboboxProps) {
  const { id, multiple, selected, itemText, disabled } = props;
  // null while the input shows the value rather than what the user typed.
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<Results>(NO_RESULTS);
  const input = useRef<HTMLInputElement>(null);
  const chosen = new Set(selected.map((item) => String(item.id)));
  const term = query ?? "";
  const filter = props.filter;
  const local = useMemo(() => (filter ? filter(term) : null), [filter, term]);
  const scopeKey = props.scopeKey ?? "";
  const fresh =
    local !== null || (results.term === term && results.scopeKey === scopeKey && !results.loading);
  const found = local ?? (fresh && term.length >= props.minLength ? results.items : []);

  // select2 hides chosen records from a multi-select's results.
  const items = useMemo(
    () => (multiple ? found.filter((item) => !chosen.has(String(item.id))) : found),
    [multiple, found, chosen],
  );
  const grouped = useMemo(() => runs(items), [items]);
  const single = multiple ? undefined : selected[0];
  const remote = props.load;
  const load = useEffectEvent((searched: string, context: SearchContext) => {
    if (!remote) throw new Error("A local list has no search to load.");
    return remote(searched, context);
  });
  const isRemote = !!remote;

  const combobox = useCombobox<AutocompleteItem>({
    items,
    itemToString: (item) => (item ? itemText(item) : ""),
    selectedItem: null,
    inputValue: query ?? (single ? itemText(single) : ""),
    inputId: id,
    menuId: `${id}-listbox`,
    getItemId: (index) => `${id}-option-${String(index)}`,
    defaultHighlightedIndex: 0,
    initialIsOpen: props.initialOpen ?? false,
    stateReducer: (state, { type, changes }) =>
      // Leaving the field keeps the value; select2 selects nothing on blur.
      type === useCombobox.stateChangeTypes.InputBlur
        ? { ...changes, selectedItem: state.selectedItem }
        : changes,
    // Downshift reports changes from an effect, a render late; the input's own onChange keeps
    // the typed text, which a fast typist would otherwise lose.
    onStateChange: ({ type, selectedItem }) => {
      const types = useCombobox.stateChangeTypes;
      if (selectedItem && (type === types.ItemClick || type === types.InputKeyDownEnter)) {
        props.onSelect(selectedItem);
        setQuery(null);
      } else if (type === types.InputBlur || type === types.InputKeyDownEscape) setQuery(null);
    },
    onHighlightedIndexChange: ({ highlightedIndex }) => {
      if (highlightedIndex >= 0 && highlightedIndex === items.length - 1) loadMore();
    },
  });
  const { isOpen, highlightedIndex } = combobox;
  const searching = isOpen && term.length >= props.minLength;

  useEffect(() => {
    if (!searching || !isRemote) return undefined;
    let current = true;
    const searchId = allocateSearchId();
    const timer = setTimeout(() => {
      setResults({ ...NO_RESULTS, scopeKey, term, loading: true, searchId });
      load(term, { searchField: null, searchFields: [], previousIds: [] }).then(
        (page) => {
          if (current) setResults({ ...NO_RESULTS, scopeKey, term, searchId, ...page });
        },
        (error: unknown) => {
          if (current)
            setResults({ ...NO_RESULTS, scopeKey, term, searchId, error: failure(error) });
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [searching, term, isRemote, scopeKey]);

  function loadMore() {
    const {
      context,
      more,
      loadingMore,
      term: searched,
      scopeKey: searchedScope,
      searchId,
    } = results;
    if (
      !more ||
      loadingMore ||
      loadingMoreIds.has(searchId) ||
      !context ||
      !remote ||
      searchedScope !== scopeKey
    )
      return;
    loadingMoreIds.add(searchId);
    setResults({ ...results, loadingMore: true });
    const update = (change: (previous: Results) => Results) => {
      loadingMoreIds.delete(searchId);
      setResults((previous) =>
        previous.searchId === searchId &&
        previous.term === searched &&
        previous.scopeKey === searchedScope
          ? change(previous)
          : previous,
      );
    };
    remote(searched, context).then(
      (page) => {
        update((previous) => ({
          ...previous,
          ...page,
          items: [...previous.items, ...page.items],
          loadingMore: false,
        }));
      },
      (error: unknown) => {
        update((previous) => ({
          ...previous,
          loadingMore: false,
          more: false,
          error: failure(error),
        }));
      },
    );
  }

  const message = ((): [string, string] | null => {
    if (!isOpen) return null;
    if (!searching) return ["select2-no-results", ts("Enter search term or id...")];
    if (!fresh) return ["select2-searching", ts("Searching...")];
    if (results.error) return ["select2-ajax-error", results.error];
    if (!items.length) return ["select2-no-results", ts("None found.")];
    if (results.loadingMore) return ["select2-more-results", ts("Loading...")];
    return null;
  })();
  const count = items.length === 1 ? ts("1 result") : ts("%1 results", { 1: items.length });
  const announcement = message?.[1] ?? (isOpen ? count : "");

  const hasValue = selected.length > 0;
  const invalid = props.required && !hasValue && !props.resolving;
  useEffect(() => {
    input.current?.setCustomValidity(invalid ? ts("Please select a value.") : "");
  }, [invalid]);

  const removeLast = (event: KeyboardEvent<HTMLInputElement>) => {
    const last = selected.at(-1);
    if (multiple && event.key === "Backspace" && term === "" && last) props.onRemove(last);
  };
  const remove = (item: AutocompleteItem) => (event: KeyboardEvent | MouseEvent) => {
    if ("key" in event && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    props.onRemove(item);
    input.current?.focus();
  };
  // The input's own ref stays out of getInputProps, where the compiler cannot tell that
  // Downshift only stores it; both are set where React attaches the element.
  const { ref: downshiftRef, ...inputProps } = combobox.getInputProps({
    type: "text",
    className: classes("select2-input", !hasValue && "select2-default"),
    placeholder: hasValue ? undefined : props.placeholder,
    disabled,
    autoFocus: props.autoFocus,
    "aria-labelledby": props.labelledBy,
    "aria-describedby": props.describedBy,
    "aria-required": props.required,
    "aria-invalid": props.invalid,
    "aria-busy": props.resolving,
    onKeyDown: removeLast,
    onChange: (event) => {
      setQuery(event.currentTarget.value);
    },
    onFocus: (event) => {
      if (single) event.currentTarget.select();
    },
  });

  return (
    <div
      className={classes(
        "select2-container select2-container-multi form-control crm-ajax-select afreact-combobox",
        props.className,
        isOpen && "select2-dropdown-open select2-container-active",
        disabled && "select2-container-disabled",
        (props.resolving || (searching && !fresh)) && "loading",
        invalid && "ng-invalid",
      )}
    >
      <ul className="select2-choices">
        {multiple &&
          selected.map((item) => (
            <li key={String(item.id)} className="select2-search-choice">
              <div>
                <ItemMarks item={item} icon={false} />
                {itemText(item)}
              </div>
              {!disabled && (
                <a
                  role="button"
                  tabIndex={0}
                  className="select2-search-choice-close"
                  aria-label={ts("Remove %1", { 1: itemText(item) })}
                  onClick={remove(item)}
                  onKeyDown={remove(item)}
                />
              )}
            </li>
          ))}
        <li className="select2-search-field">
          <input
            {...inputProps}
            ref={(node) => {
              assignRef(downshiftRef, node);
              input.current = node;
            }}
          />
        </li>
      </ul>
      <div
        className={classes(
          "select2-drop select2-drop-active crm-container",
          multiple && "select2-drop-multi",
          !isOpen && "select2-display-none",
        )}
        style={props.dropdownAutoWidth ? { width: "max-content", minWidth: "100%" } : undefined}
        hidden={!isOpen}
      >
        <ul
          {...combobox.getMenuProps({
            className: "select2-results",
            "aria-labelledby": props.labelledBy,
            "aria-label": props.labelledBy ? undefined : (props.label ?? props.placeholder),
            onScroll: (event) => {
              const list = event.currentTarget;
              if (list.scrollTop + list.clientHeight >= list.scrollHeight - 1) loadMore();
            },
          })}
        >
          {isOpen &&
            fresh &&
            grouped.map(({ group, start, members }) => {
              const options = members.map((item, offset) => (
                <li
                  key={String(item.id)}
                  className={classes(
                    `select2-results-dept-${group === undefined ? "0" : "1"} select2-result select2-result-selectable`,
                    highlightedIndex === start + offset && "select2-highlighted",
                  )}
                  {...combobox.getItemProps({ item, index: start + offset })}
                >
                  <div className="select2-result-label">
                    <ResultRow item={item} text={itemText(item)} />
                  </div>
                </li>
              ));
              if (group === undefined) return options;
              const heading = `${id}-group-${String(start)}`;
              return (
                <li
                  key={heading}
                  role="group"
                  aria-labelledby={heading}
                  className="select2-results-dept-0 select2-result select2-result-unselectable select2-result-with-children"
                >
                  <div id={heading} className="select2-result-label" role="presentation">
                    {group}
                  </div>
                  <ul className="select2-result-sub" role="none">
                    {options}
                  </ul>
                </li>
              );
            })}
        </ul>
        {message && (
          <ul className="select2-results">
            <li className={message[0]}>{message[1]}</li>
          </ul>
        )}
      </div>
      <div className="sr-only" role="status">
        {announcement}
      </div>
    </div>
  );
}
