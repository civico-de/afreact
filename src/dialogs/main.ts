import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { dialogs, type DialogScope } from "./views.gen.js";

export function dependencies(path: string): string[] {
  return Object.hasOwn(dialogs, path) ? Object.keys(dialogs[path]?.dependencies ?? {}) : [];
}

/** Check the dialog and all transcluded field layouts in the current Angular injector. */
export function wrapper(
  path: string,
  template: unknown,
  partials: Record<string, unknown> = {},
): string | undefined {
  const dialog = Object.hasOwn(dialogs, path) ? dialogs[path] : undefined;
  if (!dialog || template !== dialog.source) return undefined;
  return Object.entries(dialog.dependencies ?? {}).every(
    ([key, source]) => partials[key] === source,
  )
    ? dialog.wrapper
    : undefined;
}

export function mount(path: string, scope: DialogScope, element: HTMLElement) {
  const dialog = Object.hasOwn(dialogs, path) ? dialogs[path] : undefined;
  if (!dialog) throw Error("Unknown compiled dialog: " + path);
  const root = createRoot(element);
  const bound = new Map<number, unknown>();
  const once = (key: number, value: () => unknown) => {
    if (!bound.has(key)) {
      const current = value();
      if (current !== undefined) bound.set(key, current);
    }
    return bound.get(key);
  };
  const act = (update: () => void) => {
    scope.$apply(update);
  };
  const view = () => dialog.view(scope, act, once);
  // dialogService opens its jQuery UI window and focuses the first input just after linking.
  flushSync(() => {
    root.render(view());
  });
  const unwatch = scope.$watch(() => {
    root.render(view());
  });
  scope.$on("$destroy", () => {
    unwatch();
    root.unmount();
  });
}

export { compiledPartial } from "../partials/compiled";
export { mountPicker } from "../mailing/picker";
export { mountMonaco } from "../message/monaco";
