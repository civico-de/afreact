import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { ModelSelect } from "../kit/ModelSelect";
import type { SearchContext } from "../afform/fields/autocomplete";

type Id = string | number;

interface Mailing {
  msg_template_id?: Id | null;
  subject?: string;
  body_html?: string;
  body_text?: string;
}
interface PickerScope {
  mailing?: Mailing;
  crmMailingBlockTemplates?: { id?: string; name?: string };
  ts: (value: string) => string;
  checkPerm: (permission: string) => boolean;
  loadTemplate: (mailing: Mailing, id: number) => PromiseLike<unknown>;
  saveTemplate: (mailing: Mailing) => PromiseLike<unknown>;
  $watch: (watch: () => void) => () => void;
  $on: (name: "$destroy", dispose: () => void) => void;
  $evalAsync: (update: () => void) => void;
}
interface Binding {
  model: { $setViewValue: (value: Id | null | undefined) => void };
  fieldId: (key: string) => string;
  permission: string;
  title: string;
  icon: string;
  buttonClass: string;
  getList: (params: object) => PromiseLike<{
    values: { id: Id; label: string }[];
    more_results: boolean;
  }>;
}

const fields = ["subject", "body_html", "body_text"] as const;

interface Request {
  owner: Mailing;
  selected: Mailing["msg_template_id"];
  save: boolean;
}

/** The controller loads into a snapshot, then publishes only the current result to the owning draft. */
// deviation:mailing-template-load-lifetime
export function pickerActions(scope: PickerScope, binding: Binding, repaint: () => void) {
  let pending: Request | undefined;
  let notice: { request: Request; message: string } | undefined;
  let alive = true;
  const belongs = (request: Request) =>
    alive && scope.mailing === request.owner && scope.mailing.msg_template_id === request.selected;
  return {
    destroy() {
      alive = false;
    },
    get busy() {
      return pending && belongs(pending) ? (pending.save ? "save" : "load") : undefined;
    },
    get notice() {
      return notice && belongs(notice.request) ? notice.message : undefined;
    },
    async run(id?: string) {
      const owner = scope.mailing;
      const save = id === undefined;
      if (!alive || !owner || (save && !scope.checkPerm(binding.permission))) return;
      if (pending && belongs(pending) && (pending.save || save)) return;
      const before = { ...owner };
      const target = { ...before };
      const request = { owner, selected: owner.msg_template_id, save };
      pending = request;
      notice = undefined;
      repaint();
      const settle = (commit: () => void) => {
        if (!alive || pending !== request) return;
        pending = undefined;
        if (belongs(request)) commit();
        repaint();
      };
      try {
        if (id === undefined) await scope.saveTemplate(target);
        else await scope.loadTemplate(target, Number(id));
      } catch (reason) {
        settle(() => {
          if (reason) notice = { request, message: errorMessage(reason) };
        });
        return;
      }
      scope.$evalAsync(() => {
        settle(() => {
          if (!save) {
            if (fields.some((key) => owner[key] !== before[key])) {
              notice = {
                request,
                message: ts(
                  "Your draft changed while the template was loading. Your edits were kept. Select the template again to apply it.",
                ),
              };
              return;
            }
            for (const key of fields) owner[key] = target[key];
          }
          owner.msg_template_id = target.msg_template_id;
          binding.model.$setViewValue(target.msg_template_id);
        });
      });
    },
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string" && error) return error;
  if (
    error &&
    typeof error === "object" &&
    "error_message" in error &&
    typeof error.error_message === "string"
  )
    return error.error_message;
  return ts("The message template could not be loaded.");
}

interface PickerProps {
  id: string | undefined;
  name: string | undefined;
  value: string;
  binding: Binding;
  actions: ReturnType<typeof pickerActions>;
  saveLabel?: string;
  ready: boolean;
  busy: "load" | "save" | undefined;
  actionNotice?: string;
  label: string;
}

function TemplatePicker({
  id,
  name,
  value,
  binding,
  actions,
  saveLabel,
  label,
  ready,
  busy,
  actionNotice,
}: PickerProps) {
  const [selection, setSelection] = useState<{ value: string; label?: string; error?: string }>();
  useEffect(() => {
    if (!value) return undefined;
    let active = true;
    async function resolve() {
      try {
        const { values } = await binding.getList({
          params: { id: value },
          label_field: "msg_title",
        });
        const match = values.find((row) => String(row.id) === value);
        if (active)
          setSelection(
            match
              ? { value, label: match.label }
              : { value, error: ts("The selected message template is unavailable.") },
          );
      } catch (reason) {
        if (active) setSelection({ value, error: errorMessage(reason) });
      }
    }
    void resolve();
    return () => {
      active = false;
    };
  }, [value, binding]);
  const current = selection?.value === value ? selection : undefined;
  const notice = actionNotice ?? current?.error;
  const choose = (next?: string) => {
    void actions.run(next);
  };
  const lookup = async (input: string, context: SearchContext) => {
    const page = Number(context.searchField ?? 0) + 1;
    const result = await binding.getList({
      input,
      page_num: page,
      label_field: "msg_title",
      search_field: "msg_title",
      params: { is_active: 1, workflow_name: { "IS NULL": 1 } },
    });
    return {
      items: result.values,
      more: result.more_results,
      context: { ...context, searchField: String(page) },
    };
  };
  return (
    <>
      <ModelSelect
        id={id}
        name={name}
        value={value}
        choices={current?.label ? [{ value, label: current.label }] : []}
        disabled={!ready || busy === "save"}
        resolving={(!!value && !current) || busy === "load"}
        onChange={choose}
        load={lookup}
        label={label}
        placeholder={label}
      />
      {saveLabel && (
        <button
          type="button"
          className={binding.buttonClass}
          disabled={!ready || !!busy}
          title={saveLabel}
          aria-label={saveLabel}
          onClick={() => {
            choose();
          }}
        >
          <i className={"crm-i " + binding.icon} aria-hidden="true" />
        </button>
      )}
      {notice && <span role="alert">{notice}</span>}
    </>
  );
}

export function mountPicker(scope: PickerScope, element: HTMLElement, binding: Binding) {
  const root = createRoot(element);
  const actions = pickerActions(scope, binding, paint);
  function paint() {
    const options = scope.crmMailingBlockTemplates;
    root.render(
      <TemplatePicker
        id={options?.id ? binding.fieldId(options.id) : undefined}
        name={options?.name}
        value={String(scope.mailing?.msg_template_id ?? "")}
        binding={binding}
        actions={actions}
        busy={actions.busy}
        ready={!!scope.mailing}
        actionNotice={actions.notice}
        label={scope.ts("Mailing Templates")}
        saveLabel={scope.checkPerm(binding.permission) ? scope.ts(binding.title) : undefined}
      />,
    );
  }
  const unwatch = scope.$watch(paint);
  scope.$on("$destroy", () => {
    actions.destroy();
    unwatch();
    root.unmount();
  });
}
