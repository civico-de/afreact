import { act } from "react";
import { fireEvent, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { mount } from "./main";
import type { DialogScope } from "./views.gen.js";

function fixture<T extends object>(id: string, values: T) {
  let watch: (() => void) | undefined, destroy: (() => void) | undefined;
  const scope: DialogScope & T = Object.assign(
    {
      $watch(callback: () => void) {
        watch = callback;
        return () => {
          watch = undefined;
        };
      },
      $apply(update: () => void) {
        update();
        watch?.();
      },
      $on(_event: "$destroy", dispose: () => void) {
        destroy = dispose;
      },
    },
    values,
  );
  const element = document.createElement("div");
  act(() => {
    mount(id, scope, element);
  });
  return {
    scope,
    ui: within(element),
    destroy: () => {
      act(() => {
        destroy?.();
      });
      expect(element.childNodes).toHaveLength(0);
      expect(watch).toBeUndefined();
    },
  };
}

it("binds CiviMail's delayed selection, radio modes, and trimmed title while retaining typed spaces", () => {
  const values: {
    selected: null | { msg_title: string };
    saveOpt: { mode: string; newTitle: string };
    ts: (s: string, p?: Record<number, string>) => string;
  } = {
    selected: null,
    saveOpt: { mode: "add", newTitle: "" },
    ts: (s, p) => s.replace("%1", p?.[1] ?? ""),
  };
  const f = fixture("saveTemplateDialog", values);
  expect(f.ui.queryByRole("radio", { name: /Update/ })).toBeNull();
  act(() => {
    f.scope.$apply(() => {
      f.scope.selected = { msg_title: "Fixture" };
      f.scope.saveOpt.mode = "update";
    });
  });
  const update = f.ui.getByRole("radio", { name: 'Update "Fixture"' });
  expect(update).toBeChecked();
  const text = f.ui.getByRole("textbox", { name: "Save as:" });
  fireEvent.change(text, { target: { value: "  Draft  " } });
  expect(text).toHaveValue("  Draft  ");
  expect(f.scope.saveOpt).toEqual({ mode: "add", newTitle: "Draft" });
  fireEvent.click(update);
  expect(f.scope.saveOpt.mode).toBe("update");
  act(() => {
    f.scope.$apply(() => {
      f.scope.saveOpt.newTitle = "Another";
    });
  });
  expect(text).toHaveValue("Another");
  f.destroy();
});

it("keeps the export model's duplicate and pending-save checks in charge of the form", () => {
  const model = {
    ts: (s: string) => s,
    mapping_id: "7",
    mapping_names: { 7: "Stored" },
    new_name: "Stored",
    description: "",
    overwrite: "1",
    saving: false,
    nameIsUnique() {
      return this.overwrite === "1" || this.new_name !== "Stored";
    },
    saveMapping() {
      this.saving = true;
    },
  };
  const save = vi.spyOn(model, "saveMapping");
  const f = fixture("exportSaveMapping", { model });
  const submit = f.ui.getByRole("button", { name: "Save Fields" });
  expect(submit).toBeEnabled();
  fireEvent.click(f.ui.getByRole("radio", { name: "Save new mapping" }));
  expect(submit).toBeDisabled();
  fireEvent.change(f.ui.getByLabelText(/Name this field/), { target: { value: "New" } });
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledOnce();
  expect(submit).toBeDisabled();
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledOnce();
  f.destroy();
});
