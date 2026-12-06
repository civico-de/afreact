import type { ReactNode } from "react";

export interface DialogScope {
  $apply(update: () => void): void;
  $watch(watch: () => void): () => void;
  $on(name: "$destroy", dispose: () => void): void;
}
export interface Dialog {
  source: string;
  dependencies?: Record<string, string>;
  wrapper: string;
  view(
    scope: DialogScope,
    act: (update: () => void) => void,
    once: (key: number, value: () => unknown) => unknown,
  ): ReactNode;
}
export const dialogs: Readonly<Record<string, Dialog>>;
