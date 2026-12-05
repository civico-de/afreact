import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { dialogs, type DialogScope } from "./views.gen.js";

/** Only an unchanged template in the current Angular injector may use its compiled view. */
export function wrapper(path: string, template: unknown): string | undefined {
  const dialog = Object.hasOwn(dialogs, path) ? dialogs[path] : undefined;
  return dialog && template === dialog.source ? dialog.wrapper : undefined;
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
