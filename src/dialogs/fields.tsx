import { useId, type ReactNode } from "react";

/** Field help from the controller's crmUiHelp service keeps its file, id and translated title. */
interface FieldHelp {
  clone(options: object, defaults: { title: string }): FieldHelp;
  get(key: "title"): string;
  open(): void;
}

export function DialogField({
  field,
  checkbox,
  control,
}: {
  field: { title: string; help?: FieldHelp };
  checkbox?: boolean;
  control: (id: string, labelId: string) => ReactNode;
}) {
  const id = useId(),
    labelId = id + "-label";
  const help = field.help?.clone({}, { title: field.title });
  const helpLabel = help?.get("title") ? ts("%1 Help", { 1: help.get("title") }) : ts("Help");
  const link = help && (
    <a
      className="helpicon"
      href="#"
      aria-label={helpLabel}
      title={helpLabel}
      onClick={(event) => {
        event.preventDefault();
        help.open();
      }}
    />
  );
  const label = (
    <label id={labelId} htmlFor={id}>
      {field.title}
    </label>
  );
  return (
    <div className="crm-section">
      {checkbox ? (
        <>
          <label id={labelId} htmlFor={id}>
            <span>{control(id, labelId)}</span> <span>{field.title}</span>
          </label>{" "}
          {link}
        </>
      ) : (
        <>
          <div className="label">
            {label} {link}
          </div>
          <div className="content">{control(id, labelId)}</div>
        </>
      )}
      <div className="clear" />
    </div>
  );
}

/** ngRepeat enumerates own, non-internal properties when metadata supplies an option map. */
export function repeatedOptions(
  collection: Record<string, unknown> | unknown[] | null | undefined,
): unknown[] {
  if (!collection) return [];
  return Array.isArray(collection)
    ? collection
    : Object.keys(collection)
        .filter((key) => !key.startsWith("$"))
        .map((key) => collection[key]);
}
