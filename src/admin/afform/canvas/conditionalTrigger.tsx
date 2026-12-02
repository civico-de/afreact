import { lazy, Suspense } from "react";
import { ROW_CONDITIONS } from "../../../afform/rowConditions";
import { useEditor, type EditorApi } from "../context";
import { textAttribute } from "../model";
import type { ShallowElement } from "../tree";
import { MenuAction, type NodeOps } from "./common";

export type Rule = "af-if" | "af-required" | "af-disabled";
const RULES: Rule[] = ["af-if", "af-required", "af-disabled"];

const hasRules = (node: ShallowElement) =>
  RULES.some((rule) => !!textAttribute(node, rule) || !!textAttribute(node, ROW_CONDITIONS[rule]));

const LazyConditionalDialog = lazy(() =>
  import("./Conditional").then((m) => ({ default: m.ConditionalDialog })),
);

/** afGuiConditionalMenu: the entry opening the conditional rules of an element. */
export function ConditionalMenuItem({
  ops,
  readOnlyField,
}: {
  ops: NodeOps;
  readOnlyField: boolean;
}) {
  const editor = useEditor();
  const has = hasRules(ops.node);
  return (
    <MenuAction
      onClick={() => {
        openConditionalDialog(editor, ops, readOnlyField);
      }}
    >
      <i className={`crm-i fa-code-fork${has ? "" : " disabled"}`} role="img" aria-hidden="true" />{" "}
      {has ? <strong>{ts("Edit Conditional Rules")}</strong> : ts("Add Conditional Rules")}
    </MenuAction>
  );
}

/** The conditional rules dialog, opened at `rule` where the element has it. */
export function openConditionalDialog(
  editor: EditorApi,
  ops: NodeOps,
  readOnlyField: boolean,
  rule?: Rule,
) {
  editor.openDialog((close) => (
    <Suspense fallback={null}>
      <LazyConditionalDialog ops={ops} readOnlyField={readOnlyField} rule={rule} close={close} />
    </Suspense>
  ));
}
