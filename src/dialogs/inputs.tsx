import { useLayoutEffect, useRef, type ComponentProps } from "react";

/** Angular expressions return undefined for a missing object or property. */
export function readKey(object: object | null | undefined, key: PropertyKey): unknown {
  return object && Object.hasOwn(object, key) ? Reflect.get(object, key) : undefined;
}

interface TextProps extends ComponentProps<"input"> {
  modelValue: string;
  updateModel: (value: string) => void;
}

/** ngModel trims text for the controller and preserves the user's spaces and cursor in the input. */
export function TextInput({ modelValue, updateModel, ...attributes }: TextProps) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (input.current && input.current.value.trim() !== modelValue)
      input.current.value = modelValue;
  }, [modelValue]);
  // Keep the compiled accessible name on the input. deviation:mailing-template-name-label
  return (
    <input
      {...attributes}
      ref={input}
      defaultValue={modelValue}
      onChange={(event) => {
        updateModel(event.currentTarget.value.trim());
      }}
    />
  );
}
