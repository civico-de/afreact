import { FieldErrorsContext } from "./fields/env";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  createElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { api4, errorMessage, isApiError } from "../api/civi";
import { DebugFacts, debugMode, DebugSection } from "../debug/debug";
import { crmAlert } from "../html";
import { RouteOptionsContext } from "../search/displayFilters";
import type { ExpressionContext } from "./expressions";
import { pageStore } from "../url/hash";
import { pageRoute } from "../url/pageRoute";
import { DisplayCountContext, useHashParams, useParamStore } from "../url/UrlState";
import { uploadAll, UploadsContext, type Uploads, type UploadsState } from "./fields/upload";
import {
  FormContext,
  FormExpressionsContext,
  SimilarContactChecks,
  Nodes,
  type AutofillRun,
  type DraftStatus,
  type FormState,
  type IslandForm,
} from "./Layout";
import {
  applyPrefill,
  draftValues,
  emptyData,
  entityDeclarations,
  findElements,
  routeArgs,
  missingBlocks,
  missingBlockMessage,
  routeParams,
  submission,
  type PrefillItem,
  type Submission,
} from "./model";
import { scoreChallenge } from "./Captcha";
import { replacePageTitle, titleWithLabels } from "./pageTitle";
import { announceSaved } from "./popup";
import { countDisplays } from "./SearchFieldset";
import { permittedTabs } from "./tabsets";
import { loadDefinition, resolveSource, type LayoutSource } from "./source";
import { useConditionalChanges } from "./conditionalChanges";
import type { Filled } from "./fields/autofill";
import { followRoute, initialiseData, joinOffsets } from "./structure";
import type { FormData, FormDefinition, LayoutNode } from "./types";

interface SubmitResponse {
  redirect?: string;
  message?: string;
  /** Authorises the file uploads for the saved records (Afform.submitFile). */
  token?: string;
}

interface SubmitRequest {
  values: Submission;
  challenge?: () => Promise<string>;
  /** The response of a submit whose uploads failed: the retry only uploads. */
  saved?: SubmitResponse[];
}

interface DraftRequest {
  values: Submission;
  /** The form's data and file choices when the save started. */
  snapshot: string;
  /** Saved by autosave rather than a button. */
  background: boolean;
}

/** afForm's postProcess(): a redirect path, also one starting with "//", stays on this site. */
export function redirectUrl(redirect: string): string {
  if (redirect.startsWith("civicrm/")) return window.CRM.url(redirect);
  if (!redirect.startsWith("/")) return redirect;
  return `${window.location.protocol}//${window.location.host}${redirect}`;
}

class UnsupportedLayout extends Error {}

interface AfreactFormProps {
  name: string;
  source?: LayoutSource;
  classicFallback?: { supports: (layout: LayoutNode[]) => boolean; url: string };
  /** Source of route arguments; defaults to the page URL like Afform's routeParams. */
  location?: { search: string; hash: string };
  /**
   * Arguments of the placement (contact summary tab or block, case block), over the route's;
   * search displays filter by them. Undefined outside a placement.
   */
  options?: Record<string, unknown>;
  /** The form is the page, as on core's Afform page: filter labels go into the page title. */
  pageTitle?: boolean;
}

interface Prefilled {
  initial: FormData;
  /** Why Afform.prefill refused the form, e.g. closed for submissions; afForm then disables it. */
  closed: string | null;
  /** False while Afform.prefill is still out: the form shows, blocked, as afForm shows it. */
  prefilled: boolean;
}

interface Loaded extends Prefilled {
  form: FormDefinition;
  /** The page's query string, under the route in `args`. */
  search: string;
  args: Record<string, unknown>;
  /** afCore's routeParams, which fill empty fields. */
  params: Record<string, string>;
}

/** Afform.prefill's records merged over `data`, then the layout's items and defaults ensured. */
function prefilledData(
  form: FormDefinition,
  data: FormData,
  prefill: PrefillItem[],
  params: Record<string, string>,
): FormData {
  const entities = entityDeclarations(form.layout);
  return initialiseData(form.layout, applyPrefill(data, prefill, entities), params);
}

/** afForm.loadData(): Angular prefills every af-form on load; search pages have none. */
async function prefillForm(
  name: string,
  form: FormDefinition,
  args: Record<string, unknown>,
  params: Record<string, string>,
): Promise<Prefilled> {
  // deviation:reset-refills-route-values
  const { initial } = unfilled(form, params);
  if (!isForm(form)) return { initial, closed: null, prefilled: true };
  try {
    const prefill = await api4<PrefillItem>("Afform", "prefill", { name, args, fillMode: "form" });
    return {
      initial: prefilledData(form, initial, prefill, params),
      closed: null,
      prefilled: true,
    };
  } catch (error) {
    return { initial, closed: errorMessage(error), prefilled: true };
  }
}

/** The form before its prefill: route values and defaults in place, nothing loaded yet. */
function unfilled(form: FormDefinition, params: Record<string, string>): Prefilled {
  const entities = entityDeclarations(form.layout);
  const initial = initialiseData(form.layout, emptyData(Object.keys(entities)), params);
  return { initial, closed: null, prefilled: !isForm(form) };
}

async function loadForm(
  name: string,
  source: LayoutSource,
  location: { search: string; hash: string },
  options: Record<string, unknown> | undefined,
  client: QueryClient,
  supports?: (layout: LayoutNode[]) => boolean,
): Promise<Loaded> {
  const definition = await loadDefinition(name, source, client);
  if (supports && !supports(definition.layout)) throw new UnsupportedLayout();
  const form = { ...definition, layout: permittedTabs(definition.layout) };
  const missing = missingBlocks(form.layout);
  if (missing.length) throw new Error(missingBlockMessage(missing));
  const args = routeArgs(location, Object.keys(entityDeclarations(form.layout)), options);
  const params = routeParams(location);
  return { form, search: location.search, args, params, ...unfilled(form, params) };
}

/**
 * ts() looks up the form's own translations first, then CiviCRM's page-wide strings; crmUrl() is
 * CRM.url; routeParams are the route's parameters.
 */
export function formExpressions(
  strings: FormDefinition["strings"],
  params: ExpressionContext["routeParams"],
): ExpressionContext {
  const own = new Map(Array.isArray(strings) ? [] : Object.entries(strings));
  return {
    translate: (text) => own.get(text) ?? ts(text),
    url: (path, query) => window.CRM.url(path, query),
    routeParams: params,
  };
}

function isForm(form: FormDefinition): boolean {
  return findElements(form.layout, "af-form").length > 0;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** ngMinlength: the minlength a set value falls short of, else 0. Browsers flag only typed values. */
function shortOf(control: Control): number {
  if (!("minLength" in control) || control.minLength <= 0) return 0;
  const { length } = control.value.trim();
  return length > 0 && length < control.minLength ? control.minLength : 0;
}

/** The radios or checkboxes of one field, which its label names. */
function groupOf(control: Control): Element | null {
  return control.type === "radio" || control.type === "checkbox"
    ? control.closest("[role=radiogroup], .crm-checkbox-list")
    : null;
}

/** The text of the control's field label, without afField's required marker; else its aria-label. */
function labelText(control: Control): string {
  const groupLabel = groupOf(control)?.getAttribute("aria-labelledby");
  const label = (groupLabel ? document.getElementById(groupLabel) : control.labels?.[0])?.cloneNode(
    true,
  );
  if (!(label instanceof HTMLElement)) return control.getAttribute("aria-label") ?? "";
  // deviation:minlength-message-without-marker
  label.querySelector(".crm-marker")?.remove();
  return label.textContent.trim();
}

/** Required fields marked invalid by the renderer: an autocomplete without a value, only spaces. */
function missingChoice(control: Control): boolean {
  return (
    control.validity.customError &&
    [ts("Please select a value."), ts("This field is required.")].includes(
      control.validationMessage,
    )
  );
}

/** afForm's message for the first invalid input: a missing value, a too short text, or else. */
function invalidMessage(control: Control): string {
  if (control.validity.valueMissing || missingChoice(control)) {
    return ts("Please fill all required fields.");
  }
  const minLength = shortOf(control);
  if (minLength) {
    const label = labelText(control);
    return label
      ? ts("%1 must be at least %2 characters.", { 1: label, 2: minLength })
      : ts("One or more fields must have at least %1 characters.", { 1: minLength });
  }
  return ts("Please check all answers are valid.");
}

/** The field's own error text: why its control is invalid. */
function fieldMessage(control: Control): string {
  const { validity } = control;
  // The renderer's own checks bring their text.
  if (validity.customError) return control.validationMessage;
  if (validity.valueMissing) return ts("This field is required.");
  const minLength = shortOf(control);
  if (minLength) return ts("Enter at least %1 characters.", { 1: minLength });
  if (control.type === "email") return ts("Please enter a valid email address.");
  if (control.type === "url") return ts("Please enter a valid URL.");
  if (control.type === "number") return ts("Please enter a valid number.");
  if (/^(date|datetime-local|month|time)$/.test(control.type))
    return ts("Please enter a valid date.");
  return ts("Please enter a valid value.");
}

/** What a submit refuses: validity alone counts disabled controls, which the browser leaves out. */
const isInvalid = (control: Control) =>
  control.willValidate && (!control.validity.valid || shortOf(control) > 0);

/** The error text of each field with a listed control still invalid, by its `data-afreact-field`. */
function fieldErrors(root: Element | null): ReadonlyMap<string, string> {
  const errors = new Map<string, string>();
  for (const control of root?.querySelectorAll<Control>(`[${LISTED}]`) ?? []) {
    const field = control.closest("[data-afreact-field]")?.getAttribute("data-afreact-field");
    if (field && isInvalid(control) && !errors.has(field)) errors.set(field, fieldMessage(control));
  }
  return errors;
}

const controlsOf = (root: Element | null) => [
  ...(root?.querySelectorAll<Control>("input, select, textarea") ?? []),
];

const NO_ERRORS: ReadonlyMap<string, string> = new Map();

/** An invalid field in the message above the form, one per group of radios or checkboxes. */
interface InvalidField {
  name: string;
  control: Control;
}

/** Marks the controls a blocked submit listed, for the error colours in afreact-form.css. */
const LISTED = "data-afreact-listed";

/** One entry per field; repeated names (a repeat's items) carry their position. */
function invalidFields(controls: Control[]): InvalidField[] {
  const fields = new Map<Element, InvalidField>();
  for (const control of controls) {
    const key = groupOf(control) ?? control;
    if (!fields.has(key))
      fields.set(key, { name: labelText(control) || ts("Field without a label"), control });
  }
  const listed = [...fields.values()];
  const totals = new Map<string, number>();
  for (const { name } of listed) totals.set(name, (totals.get(name) ?? 0) + 1);
  const seen = new Map<string, number>();
  return listed.map(({ name, control }) => {
    if ((totals.get(name) ?? 0) === 1) return { name, control };
    const index = (seen.get(name) ?? 0) + 1;
    seen.set(name, index);
    return { name: `${name} (${String(index)})`, control };
  });
}

/** Shows the control's tab and opens its collapsed sections, focuses it and lets the browser point at it. */
function pointAt(control: Control): void {
  // Only the browser's own checks fire `invalid`, which shows the control's tab.
  if (control.validity.valid) control.dispatchEvent(new Event("invalid", { cancelable: true }));
  else control.checkValidity();
  for (
    let section = control.closest("details");
    section;
    section = section.parentElement?.closest("details") ?? null
  )
    section.open = true;
  control.focus();
  control.reportValidity();
}

/** afForm's handleError(): validation messages as a warning, anything else as an error. */
function alertFailure(error: unknown): void {
  if (isApiError(error) && error.error_code !== "1")
    crmAlert(error.error_message, ts("Please resolve these issues"), "warning");
  else crmAlert(errorMessage(error), ts("There is a problem"), "error");
}

/** crmStatus(): CRM.status's box follows the call. */
async function withStatus<T>(
  options: Parameters<Window["CRM"]["status"]>[0],
  call: Promise<T>,
): Promise<T> {
  const box = window.CRM.status(options);
  try {
    const result = await call;
    box.resolve();
    return result;
  } catch (error) {
    box.reject();
    throw error;
  }
}

/** afForm saves drafts by itself every ten seconds after a change, for users it knows. */
const AUTOSAVE_MS = 10_000;

const focus = (element: HTMLElement | null) => {
  element?.focus();
};

export function AfreactForm({
  name,
  source = "auto",
  location = window.location,
  options,
  classicFallback,
  pageTitle = false,
}: AfreactFormProps) {
  // The address the form loaded with; LoadedForm follows later hash changes itself.
  const [{ search, hash }] = useState(() => ({ search: location.search, hash: location.hash }));
  const client = useQueryClient();
  const queryKey = ["Afreact", "form", name, source, search, hash, options, classicFallback?.url];
  const loaded = useQuery({
    queryKey,
    queryFn: () =>
      loadForm(name, source, { search, hash }, options, client, classicFallback?.supports),
  });
  /** The position among the form's reset buttons of the one focused when a reset started. */
  const [resetFocus, setResetFocus] = useState<number | null>(null);
  const classicUrl = loaded.error instanceof UnsupportedLayout ? classicFallback?.url : undefined;
  useEffect(() => {
    if (classicUrl) window.location.replace(classicUrl);
  }, [classicUrl]);
  if (classicUrl) return <a href={classicUrl}>{ts("Open the classic builder.")}</a>;
  return (
    <DebugSection value={ts("Form %1", { 1: name })}>
      {debugMode() && (
        <FormDebug
          name={name}
          source={resolveSource(name, source)}
          options={options}
          location={location}
        />
      )}
      {loaded.isSuccess ? (
        <RouteOptionsContext.Provider value={options}>
          {/* A reset loads the form afresh, so every part of it starts over. */}
          <LoadedForm
            // deviation:reset-reloads-form
            key={loaded.dataUpdatedAt}
            name={name}
            pageTitle={pageTitle}
            focusButton={resetFocus}
            onReset={(fresh, focused) => {
              setResetFocus(focused);
              client.setQueryData<Loaded>(queryKey, { ...loaded.data, ...fresh });
            }}
            {...loaded.data}
          />
        </RouteOptionsContext.Provider>
      ) : (
        <div className="afreact-form afform-directive" aria-busy={loaded.isPending}>
          {loaded.isError && (
            <div className="alert alert-danger" role="alert">
              {errorMessage(loaded.error)}
            </div>
          )}
          <p role="status" className="afreact-status">
            {loaded.isPending ? ts("Loading…") : ""}
          </p>
        </div>
      )}
    </DebugSection>
  );
}

/** Query parameters the Angular link leaves out: the render page's own, and tokens and modes bound to this page. */
const NOT_CARRIED = new Set(["q", "name", "renderer", "options", "_aff", "_authx", "snippet"]);

/** The form's facts in the debug panel, with the same form on the render page under Angular. */
function FormDebug({
  name,
  source,
  options,
  location,
}: {
  name: string;
  source: LayoutSource;
  options: Record<string, unknown> | undefined;
  location: { search: string; hash: string };
}) {
  const json = options ? JSON.stringify(options) : null;
  const query = new URLSearchParams(
    [...new URLSearchParams(location.search)].filter(([key]) => !NOT_CARRIED.has(key)),
  );
  // The same arguments React loads the form with; "{}" keeps the render page from picking any.
  query.set("name", name);
  query.set("renderer", "angular");
  query.set("options", json ?? "{}");
  const angular = `${window.CRM.url("civicrm/afreact/render", query.toString())}${location.hash}`;
  return (
    <DebugFacts
      facts={{
        [ts("Layout source")]: source,
        [ts("Placement arguments")]: json ?? [],
      }}
      links={[
        {
          label: json ? ts("Open with Angular, options %1", { 1: json }) : ts("Open with Angular"),
          href: angular,
        },
      ]}
    />
  );
}

interface LoadedFormProps extends Loaded {
  name: string;
  pageTitle: boolean;
  onReset: (fresh: Prefilled & Pick<Loaded, "args" | "params">, focused: number | null) => void;
  focusButton: number | null;
}

function LoadedForm(props: LoadedFormProps) {
  const { name, form, search, args, params, initial, pageTitle, onReset, focusButton } = props;
  const options = useContext(RouteOptionsContext);
  const [data, setData] = useState(initial);
  const [edits, setEdits] = useState(0);
  // What the form holds by the time the prefill lands, for the async callback below.
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  });
  // deviation:route-change-sets-changed-fields
  // The route as it changes after load: the fields it names follow, as afField watches it.
  const hashKey = useHashParams().toString();
  const seenHash = useRef(hashKey);
  const routeNow = useRef(params);
  const [route, setRoute] = useState(params);
  useEffect(() => {
    if (hashKey === seenHash.current) return;
    seenHash.current = hashKey;
    const before = routeNow.current;
    const next = Object.fromEntries(new URLSearchParams(hashKey));
    routeNow.current = next;
    setRoute(next);
    setData((current) => followRoute(form.layout, current, before, next));
  }, [hashKey, form.layout]);
  const [closed, setClosed] = useState(props.closed);
  const [prefilled, setPrefilled] = useState(props.prefilled);
  /** The message above the form; the summary takes focus for what the server rejected. */
  const [failure, setFailure] = useState<{
    message: string;
    focus: boolean;
    /** The fields a blocked submit found invalid. */
    fields?: InvalidField[];
    /** From a draft save, whose next success takes it away. */
    draft?: boolean;
  } | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLFormElement>(null);
  /** afForm's element, where its crmFormSuccess and crmFormError start. */
  const afFormElement = () => root.current?.querySelector(":scope > af-form");
  const summary = useRef<HTMLDivElement>(null);
  const announceFailure = (error: unknown) => {
    alertFailure(error);
    setFailure({ message: errorMessage(error), focus: true });
  };
  const [uploads] = useState<Uploads>(() => new Map());
  const [restoredFiles] = useState(() => new Map<string, File>());
  const [uploading, setUploading] = useState<string | null>(null);
  /** Counts the files chosen or removed, which change the form without changing its data. */
  const [fileChanges, setFileChanges] = useState(0);
  const paramStore = useParamStore();
  const challengeVersion = useRef(0);
  useLayoutEffect(() => {
    challengeVersion.current++;
  }, [data, fileChanges, hashKey]);

  /** The captcha's response, and the failed submissions after which it is void. */
  const captchaResponse = useRef<string | null>(null);
  const [submitFailures, setSubmitFailures] = useState(0);
  const respondCaptcha = useCallback((response: string | null) => {
    captchaResponse.current = response;
  }, []);
  /** afForm's submissionResponse: what Afform.submit returned for the submit under way. */
  const submissionResponse = useRef<SubmitResponse[] | undefined>(undefined);
  const save = useMutation({
    mutationFn: async ({ values, saved, challenge }: SubmitRequest) => {
      // deviation:form-error-own-response
      // A failed Afform.submit has no response (upstream bug: afForm's crmFormError sends the last).
      submissionResponse.current = saved;
      const response =
        saved ??
        (await withStatus(
          { error: ts("Not Saved") },
          api4<SubmitResponse>("Afform", "submit", {
            name,
            args,
            values: challenge
              ? { ...values, extra: { ...values.extra, recaptcha: await challenge() } }
              : values,
          }),
        ));
      submissionResponse.current = response;
      const token = response[0]?.token;
      if (uploads.size && (typeof token !== "string" || !token.trim()))
        throw new Error(
          ts(
            "The form was saved, but the server did not authorize the uploads. Contact the site administrator to attach the files.",
          ),
        );
      // afForm uploads the chosen files once the records exist, then finishes the submit.
      const failed = await uploadAll(name, token ?? null, uploads, setUploading);
      return { values, response, failed, retry: new Set(uploads.keys()) };
    },
    onSuccess: ({ values, response, failed }) => {
      // deviation:failed-upload-retry
      // The records exist: a failed upload leaves only the files to retry, without an announcement.
      if (failed.length) {
        const retry = ts(
          "The form is saved, except for these files. Choose them again or remove them, then save.",
        );
        setFailure({ message: [retry, ...failed].join("\n"), focus: true });
        return;
      }
      setFailure(null);
      const { redirect, message } = response[0] ?? {};
      const element = afFormElement();
      if (element) {
        const detail = {
          afform: form.meta,
          data: values,
          submissionResponse: [...response],
        };
        announceSaved(element, detail, !redirect && !message);
      }
      if (redirect) window.location.href = redirectUrl(redirect);
    },
    onError: (error, { values, saved, challenge }) => {
      if (challenge && !root.current) return;
      // Only a response Afform.submit received is used up; an upload retry sends none.
      if (submissionResponse.current) {
        setFailure(null);
        setClosed(errorMessage(error));
      } else {
        if (!saved) setSubmitFailures((count) => count + 1);
        announceFailure(error);
      }
      const element = afFormElement();
      if (element)
        window.CRM.$(element).trigger("crmFormError", {
          afform: form.meta,
          data: values,
          submissionResponse: submissionResponse.current,
          error,
        });
    },
    onSettled: (result) => {
      if (result?.failed.length || !result?.response[0]?.redirect) submitting.current = false;
    },
  });
  const hasForm = useMemo(() => isForm(form), [form]);
  const hasDraft = useMemo(
    () =>
      !!form.autosave_draft ||
      findElements(form.layout, "button").some(
        (button) => button["ng-click"] === "afform.submitDraft()",
      ),
    [form],
  );
  const snapshot = useMemo(
    () => (hasDraft ? JSON.stringify([data, fileChanges]) : ""),
    [hasDraft, data, fileChanges],
  );
  const [draftSaved, setDraftSaved] = useState(() =>
    hasDraft ? JSON.stringify([initial, 0]) : "",
  );
  // deviation:draft-pristine-label
  // Until the user changes something, what the form fills in by itself is part of the untouched form.
  const [touched, setTouched] = useState(false);
  const touch = () => {
    if (touched) return;
    setTouched(true);
    setDraftSaved(snapshot);
  };
  /** The form as a draft failed to save it; autosave waits for a further change. */
  const [draftFailed, setDraftFailed] = useState<string | null>(null);
  const draft = useMutation({
    mutationFn: async ({ values }: DraftRequest) => {
      await withStatus(
        { start: ts("Saving Draft"), success: ts("Draft Saved"), error: ts("Not Saved") },
        api4("Afform", "submitDraft", { name, args, values }),
      );
      // afForm uploads the chosen files into the saved draft, without a token.
      const failed = await uploadAll(name, null, uploads, setUploading);
      if (failed.length) throw new Error(failed.join("\n"));
    },
    onSuccess: (_, { snapshot: saved }) => {
      setDraftSaved(saved);
      setFailure((current) => (current?.draft ? null : current));
    },
    // As afForm's handleError(), a background save only alerts and leaves the focus alone.
    onError: (error, { snapshot: failed, background }) => {
      alertFailure(error);
      setFailure({ message: errorMessage(error), focus: !background, draft: true });
      setDraftFailed(failed);
    },
  });
  // Its variable is the focused button's position, taken on the click: disabled, it loses the focus.
  const reset = useMutation<Prefilled & Pick<Loaded, "args" | "params">, Error, number | null>({
    // As afForm.loadData(), a reset takes its arguments from the route as it is now.
    mutationFn: async () => {
      const names = Object.keys(entityDeclarations(form.layout));
      const fresh = routeArgs({ search, hash: `#?${hashKey}` }, names, options);
      return { ...(await prefillForm(name, form, fresh, route)), args: fresh, params: route };
    },
    onSuccess: onReset,
  });
  // deviation:reset-reloads-form
  // The form drawn anew gives the focus back to the button that reset it.
  useEffect(() => {
    if (focusButton === null) return;
    host.current?.querySelectorAll<HTMLElement>("[data-afreact-reset]")[focusButton]?.focus();
  }, [focusButton]);
  // deviation:prefill-without-overlay
  // Form controls wait until the server identifies the records they edit.
  const prefill = useMutation({
    mutationFn: () => api4<PrefillItem>("Afform", "prefill", { name, args, fillMode: "form" }),
    onSuccess: (records) => {
      const currentRoute = routeNow.current;
      const filled = prefilledData(form, latest.current, records, currentRoute);
      setData(filled);
      setEdits((count) => count + 1);
      setDraftSaved(JSON.stringify([filled, 0]));
      setPrefilled(true);
    },
    onError: (error) => {
      setClosed(errorMessage(error));
      setPrefilled(true);
    },
  });
  const { mutate: loadPrefill } = prefill;
  useEffect(() => {
    if (!props.prefilled) loadPrefill();
  }, [props.prefilled, loadPrefill]);
  const saved = save.data?.failed.length ? undefined : save.data?.response[0];
  const retry = save.data?.failed.length ? save.data : undefined;
  const uploadsState = useMemo<UploadsState>(
    () => ({
      pending: uploads,
      restored: restoredFiles,
      retry: retry?.retry ?? null,
      changed: () => {
        setFileChanges((count) => count + 1);
        setTouched(true);
      },
    }),
    [uploads, restoredFiles, retry],
  );
  const offsets = useMemo(() => joinOffsets(form.layout), [form]);
  const entities = useMemo(() => entityDeclarations(form.layout), [form]);
  // A redirect keeps the form busy until the browser leaves the page.
  const busy = save.isPending || !!saved?.redirect;
  // afCore's watch on $location.search() binds routeParams anew whenever the route changes.
  const pageHash = useSyncExternalStore(paramStore.subscribe, () =>
    paramStore === pageStore ? window.location.hash : null,
  );
  const expressions = useMemo(
    () => formExpressions(form.strings, pageHash === null ? route : pageRoute(pageHash)),
    [form.strings, pageHash, route],
  );
  const displays = useMemo(() => countDisplays(form.layout), [form]);
  const [itemKeys] = useState(() => new Map<string, number[]>());
  const [autofilled] = useState(() => new Map<string, Filled>());
  const [autofillRuns] = useState(() => new Map<string, AutofillRun>());
  const conditional = useConditionalChanges(host, data, ts);
  const [labels, setLabels] = useState<string[]>([]);
  // deviation:draft-pristine-label
  const changed = touched && snapshot !== draftSaved;
  const draftStatus: DraftStatus = draft.isPending
    ? "saving"
    : changed
      ? "unsaved"
      : draft.isSuccess
        ? "saved"
        : "pristine";
  const showSubmitButton = !args.sid;
  const island = useRef<IslandForm>(null);
  // What holds the submit beyond the form itself, such as a checkout template still loading.
  const [holds, setHolds] = useState<ReadonlyMap<string, string>>(new Map());
  const hold = useCallback((key: string, reason: string | null) => {
    setHolds((current) => {
      if ((current.get(key) ?? null) === reason) return current;
      const next = new Map(current);
      if (reason === null) next.delete(key);
      else next.set(key, reason);
      return next;
    });
  }, []);
  // An array, as the compiler memoises a Map iterator that the first read already consumed.
  const held = Array.from(holds.values())[0];
  // deviation:draft-save-holds-submit
  // A submit waits for a running draft save, whose files and late answer would cross it.
  const submitDisabled =
    busy || closed !== null || reset.isPending || !prefilled || draft.isPending || !!held;
  const state: FormState = {
    data,
    update: setData,
    edit: (change) => {
      touch();
      setData(change);
      setEdits((count) => count + 1);
    },
    edits,
    // deviation:closed-form-locked
    disabled: !prefilled || busy || closed !== null || reset.isPending || !!retry,
    submitDisabled,
    joinOffsets: offsets,
    routeParams: route,
    entities,
    formName: name,
    showSubmitButton,
    prefilled,
    expressions,
    itemKeys,
    autofilled,
    autofillRuns,
    toggled: conditional.toggled,
    ...(hasForm && {
      reset: () => {
        const buttons = [...(host.current?.querySelectorAll("[data-afreact-reset]") ?? [])];
        const focused = buttons.findIndex((button) => button === document.activeElement);
        reset.mutate(focused < 0 ? null : focused);
      },
      draft: {
        status: draftStatus,
        save: () => {
          draft.mutate({ values: draftValues(data), snapshot, background: false });
        },
      },
      captcha: { respond: respondCaptcha, failures: submitFailures },
      island,
      hold,
    }),
    addTitle: setLabels,
  };

  // Drafts save themselves only before the form is submitted and where the server keeps them.
  const { mutate: saveDraft } = draft;
  const autosave =
    !!form.autosave_draft &&
    showSubmitButton &&
    prefilled &&
    closed === null &&
    (!!window.CRM.config?.cid || new URLSearchParams(window.location.search).has("_aff"));
  const submitted = save.isPending || save.isSuccess;
  useEffect(() => {
    if (!autosave || draftStatus !== "unsaved" || submitted || snapshot === draftFailed) {
      return undefined;
    }
    const timer = setTimeout(() => {
      saveDraft({ values: draftValues(data), snapshot, background: true });
    }, AUTOSAVE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [autosave, draftStatus, submitted, snapshot, draftFailed, data, saveDraft]);

  // afForm.disableForm() tells why the form cannot be submitted.
  useEffect(() => {
    if (closed !== null) crmAlert(closed, ts("Sorry"), "error");
  }, [closed]);

  useEffect(() => {
    // deviation:submit-error-summary
    if (failure?.focus) summary.current?.focus();
  }, [failure]);

  // deviation:field-error-text
  // Each listed field tells why it is invalid, until an edit makes it valid.
  const [errors, setErrors] = useState(NO_ERRORS);
  useEffect(() => {
    if (!failure && errors.size === 0) return;
    const next = fieldErrors(root.current);
    setErrors((was) => {
      if (was.size !== next.size) return next;
      for (const [key, value] of next) if (was.get(key) !== value) return next;
      return was;
    });
  }, [data, failure, fileChanges, errors.size]);

  // deviation:title-labels-cleared
  const title = titleWithLabels(form.title ?? "", labels) || "CiviCRM";
  const shownTitle = useRef((form.title ?? "") || "CiviCRM");
  useEffect(() => {
    if (!pageTitle || !host.current || shownTitle.current === title) return;
    replacePageTitle(host.current, shownTitle.current, title);
    shownTitle.current = title;
  }, [pageTitle, title]);

  /** Lists and marks the invalid fields and points at the first; their message, or null. */
  function check(): string | null {
    const controls = controlsOf(root.current);
    const invalid = controls.filter(isInvalid);
    const invalidSet = new Set(invalid);
    // Only the listed fields take the error colours, not those added or shown later.
    for (const control of controls) control.toggleAttribute(LISTED, invalidSet.has(control));
    const [first] = invalid;
    if (!first) {
      setFailure(null);
      return null;
    }
    const message = invalidMessage(first);
    // deviation:invalid-fields-listed
    setFailure({ message, focus: false, fields: invalidFields(invalid) });
    pointAt(first);
    return message;
  }

  const submitting = useRef(false);

  function submit() {
    if (submitDisabled || submitting.current) return;
    const message = check();
    if (message !== null) {
      // As afForm: on CiviCRM screens a notification too, elsewhere only the browser's own.
      if (document.getElementById("crm-notification-container"))
        crmAlert(message, ts("Form Error"));
      return;
    }
    submitting.current = true;
    setEdits((count) => count + 1);
    const response = captchaResponse.current;
    // deviation:captcha-response-both-keys
    // core's recaptcha extension validates extra.recaptcha2, formprotection extra.recaptcha.
    const captcha = response === null ? {} : { recaptcha2: response, recaptcha: response };
    const version = challengeVersion.current;
    save.mutate({
      values: submission(data, captcha),
      saved: retry?.response,
      challenge: scoreChallenge(
        findElements(form.layout, "crm-recaptcha3"),
        () =>
          !!root.current &&
          challengeVersion.current === version &&
          paramStore.params().toString() === hashKey,
      ),
    });
  }

  // Read after every render, also a flushSync(); both hold where the submit button is disabled.
  useLayoutEffect(() => {
    island.current = {
      // deviation:checkout-submit-once
      submit: () => {
        if (!submitDisabled) submit();
      },
      // deviation:prefill-without-overlay
      valid: () => !submitDisabled && !controlsOf(root.current).some(isInvalid),
    };
  });

  // postProcess() leaves for a redirect before it would show a message.
  if (saved?.message && !saved.redirect) {
    // The admin's HTML, with submitted values escaped by the server (Civi/Afreact/ConfirmationMessage.php).
    // deviation:confirmation-takes-focus
    // It takes the focus of the submit button it replaces.
    return (
      <div
        className="afform-confirmation"
        role="status"
        tabIndex={-1}
        ref={focus}
        dangerouslySetInnerHTML={{ __html: saved.message }}
      />
    );
  }
  const lines = failure?.message.split("\n") ?? [];
  const saveLine =
    draftStatus === "saving"
      ? ts("Saving Draft")
      : save.isSuccess && !retry
        ? ts("Saved")
        : draftStatus === "saved"
          ? ts("Draft Saved")
          : "";
  const status = uploading
    ? ts("Uploading %1", { 1: uploading })
    : !prefilled
      ? ts("Loading…")
      : busy
        ? ts("Saving…")
        : (held ?? saveLine);
  // afCore marks every form element afform-directive; theme rules anchor dropdowns and toolbars on it.
  return (
    <div className="afreact-form afform-directive" aria-busy={busy || !prefilled} ref={host}>
      {closed !== null && (
        <div className="alert alert-danger" role="alert">
          {closed}
        </div>
      )}
      {failure && (
        <div className="alert alert-danger" role="alert" tabIndex={-1} ref={summary}>
          {failure.fields ? (
            <>
              <p>{failure.message}</p>
              {/* list-inline drops the bullets, and with them Safari's list role. */}
              <ul className="list-inline" role="list">
                {failure.fields.map(({ name: label, control }, index) => (
                  <li key={index}>
                    <button
                      type="button"
                      className="btn btn-link alert-link"
                      onClick={() => {
                        // A field gone since (a removed item) lists the form afresh.
                        if (control.isConnected) pointAt(control);
                        else check();
                      }}
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : /* Afform.submit joins its validation messages with line breaks. */
          lines.length > 1 ? (
            <ul>
              {lines.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : (
            failure.message
          )}
        </div>
      )}
      <FormExpressionsContext.Provider value={expressions}>
        <FormContext.Provider value={state}>
          <SimilarContactChecks />
          <DisplayCountContext.Provider value={displays}>
            {hasForm ? (
              // A form around af-form as on core's Afform page, so Enter submits and af-form theme rules apply.
              <form
                ref={root}
                className={failure?.fields ? "afreact-checked" : undefined}
                noValidate
                aria-label={form.title ?? undefined}
                onSubmit={(event) => {
                  event.preventDefault();
                  // deviation:case-summary-own-form
                  // Placed in a page's own <form> (the case summary), the submit must not reach it.
                  event.stopPropagation();
                  submit();
                }}
              >
                <UploadsContext.Provider value={uploadsState}>
                  <FieldErrorsContext.Provider value={errors}>
                    {createElement(
                      "af-form",
                      closed === null ? null : { className: "disabled" },
                      <Nodes nodes={form.layout} />,
                    )}
                  </FieldErrorsContext.Provider>
                </UploadsContext.Provider>
              </form>
            ) : (
              <Nodes nodes={form.layout} />
            )}
          </DisplayCountContext.Provider>
        </FormContext.Provider>
      </FormExpressionsContext.Provider>
      <p aria-live="polite" className="sr-only">
        {conditional.announcement}
      </p>
      {/* Below the form, the status comes and goes without moving it. */}
      {/* deviation:form-status-below */}
      <p role="status" className="afreact-status">
        {/* Without a confirmation message Angular keeps the filled form and shows a "Saved" status. */}
        {status}
      </p>
    </div>
  );
}
