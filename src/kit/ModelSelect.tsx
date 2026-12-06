import { useId } from "react";
import { Combobox, type ComboboxProps } from "../afform/fields/Combobox";

export interface ModelChoice {
  value: string;
  label: string;
}

interface ModelProps {
  id?: string;
  name?: string;
  value: string;
  choices: readonly ModelChoice[];
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  dropdownAutoWidth?: boolean;
  disabled?: boolean;
  labelledBy?: string;
  label?: string;
  placeholder?: string;
  className?: string;
  load?: ComboboxProps["load"];
  resolving?: boolean;
}

/** A controlled, searchable single-value model over CiviCRM's local or remote choices. */
export function ModelSelect(props: ModelProps) {
  const generated = useId();
  const empty = props.choices[0]?.value === "" ? props.choices[0] : undefined;
  const choices = empty ? props.choices.slice(1) : props.choices;
  const options = choices.map(({ value, label }) => ({ id: value, label }));
  const selected = options.filter((item) => item.id === props.value);
  const local = (query: string) => {
    const term = query.trim().toLowerCase();
    return options.filter((item) => item.label.toLowerCase().includes(term));
  };
  return (
    <>
      {props.name && <input type="hidden" name={props.name} value={props.value} />}
      <Combobox
        {...(props.load ? { load: props.load } : { filter: local })}
        id={props.id ?? generated}
        label={props.label}
        labelledBy={props.labelledBy}
        placeholder={props.placeholder ?? (!props.value ? empty?.label : undefined)}
        className={props.className}
        describedBy={undefined}
        dropdownAutoWidth={props.dropdownAutoWidth}
        disabled={!!props.disabled}
        selected={selected}
        required={false}
        multiple={false}
        minLength={0}
        resolving={!!props.resolving}
        itemText={(item) => item.label}
        onSelect={(item) => {
          props.onChange(String(item.id));
        }}
        onRemove={() => {
          props.onChange("");
        }}
      />
      {(props.allowEmpty ?? !!empty) && selected.length > 0 && !props.disabled && (
        <button
          type="button"
          className="btn btn-link"
          onClick={() => {
            props.onChange("");
          }}
        >
          {ts("Clear")}
        </button>
      )}
    </>
  );
}
