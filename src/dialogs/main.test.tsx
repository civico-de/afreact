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
  const element = document.body.appendChild(document.createElement("div"));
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
      element.remove();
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
  const f = fixture("~/crmMailing/SaveMsgTemplateDialogCtrl.html", values);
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
  const f = fixture("~/exportui/exportSaveMapping.html", { model });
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

const preview = {
  subject: "Fixture subject",
  name: "Fixture component",
  body_text: "Plain <b>text</b>",
  body_html: "<h1>Preview</h1><script>window.active=true</script>",
};
const ts = (text: string, vars?: Record<string, number>) =>
  text.replace("%1", String(vars?.[1] ?? ""));

it.each(["PreviewComponentDialogCtrl.html", "PreviewMgr/full.html"])(
  "binds content and navigates preview tabs with the keyboard for %s",
  (path) => {
    const f = fixture("~/crmMailing/" + path, { model: { ...preview }, ts });
    const html = f.ui.getByRole("tab", { name: "HTML" });
    html.focus();
    expect(html).toHaveAttribute("aria-selected", "true");
    const frame = f.ui.getByTitle("HTML");
    expect(frame).toHaveAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
    expect(frame).toHaveAttribute("srcdoc", preview.body_html);
    fireEvent.keyDown(html, { key: "ArrowRight" });
    const text = f.ui.getByRole("tab", { name: "Plain Text" });
    expect(text).toHaveFocus();
    expect(f.ui.getByRole("tabpanel", { name: "Plain Text" })).toHaveTextContent(preview.body_text);
    expect(frame).not.toBeVisible();
    if (path === "PreviewComponentDialogCtrl.html") {
      expect(f.ui.getByText(preview.name)).toBeVisible();
      expect(f.ui.getByText(preview.subject)).toBeVisible();
    }
    f.destroy();
  },
);

it("renders each single-format preview without showing a tab bar", () => {
  const html = fixture("~/crmMailing/PreviewMgr/html.html", { model: preview, ts });
  expect(html.ui.queryByRole("tablist")).toBeNull();
  expect(html.ui.getByTitle("HTML")).toHaveAttribute("srcdoc", preview.body_html);
  html.destroy();
  const text = fixture("~/crmMailing/PreviewMgr/text.html", { model: preview, ts });
  expect(text.ui.queryByRole("tablist")).toBeNull();
  expect(text.ui.getByText(preview.body_text)).toBeVisible();
  text.destroy();
});

it("preserves empty, populated and truncated recipient samples across digests", () => {
  const sample: Record<string, string>[] = [];
  const f = fixture("~/crmMailing/PreviewRecipCtrl.html", {
    ts,
    model: { count: 0, sampleLimit: 2, sample },
  });
  expect(f.ui.getByText("No recipients")).toBeVisible();
  expect(f.ui.queryByRole("table")).toBeNull();
  const row = {
    "api.contact.getvalue": "Fixture <i>One</i>",
    "api.email.getvalue": "fixture@example.org",
  };
  act(() => {
    f.scope.$apply(() => {
      f.scope.model.sample = [row];
      f.scope.model.count = 1;
    });
  });
  expect(f.ui.getByRole("cell", { name: row["api.contact.getvalue"] })).toBeVisible();
  expect(f.ui.getByText("No recipients")).not.toBeVisible();
  expect(f.ui.getByText(/Below is a sample/)).not.toBeVisible();
  const first = f.ui.getByRole("row", { name: /Fixture/ });
  act(() => {
    f.scope.$apply(() => {
      f.scope.model.sample = [{ ...row, "api.contact.getvalue": "Second" }, row];
      f.scope.model.count = 10;
    });
  });
  expect(f.ui.getByText(/Below is a sample of the first 2/)).toBeVisible();
  expect(f.ui.getByRole("row", { name: /Fixture <i>/ })).toBe(first);
  f.destroy();
});

it("binds recipient settings to the mailing, names each control, and opens the controller's contextual help", async () => {
  const show = vi.fn(),
    clone = vi.fn((_options: object, { title }: { title: string }) => ({
      get: () => title,
      open: show,
    }));
  const hs = vi.fn(() => ({ clone }));
  const options = {
    location_type_id: {
      options: { "1": { key: 1, value: "Home" }, "2": { key: 2, value: "Work" } },
    },
    email_selection_method: {
      options: [
        { key: "automatic", value: "Automatic selection" },
        { key: "only", value: "Only this location" },
      ],
    },
  };
  const mailing = {
    dedupe_email: false,
    location_type_id: null as string | null,
    email_selection_method: "automatic",
  };
  const f = fixture("~/crmMailing/EditRecipOptionsDialogCtrl.html", {
    model: { mailing, fields: options },
    hs,
    ts: (label: string) => label,
  });
  const toggle = f.ui.getByRole("checkbox", { name: "Dedupe by email" });
  fireEvent.click(toggle);
  expect(mailing.dedupe_email).toBe(true);
  expect(hs).toHaveBeenCalledWith("dedupe_email");
  fireEvent.click(f.ui.getByRole("link", { name: "Dedupe by email Help" }));
  expect(show).toHaveBeenCalledOnce();
  expect(clone).toHaveBeenCalledWith({}, { title: "Dedupe by email" });
  const location = f.ui.getByRole("combobox", { name: "Location Type" });
  expect(location).toHaveAttribute("placeholder", "Automatic");
  expect(mailing.location_type_id).toBeNull();
  fireEvent.click(location);
  fireEvent.click(await f.ui.findByRole("option", { name: "Work" }));
  expect(mailing.location_type_id).toBe("2");
  fireEvent.click(f.ui.getByRole("button", { name: "Clear" }));
  expect(mailing.location_type_id).toBe("");
  expect(location).toHaveAttribute("placeholder", "Automatic");
  const method = f.ui.getByRole("combobox", { name: "Selection Method" });
  fireEvent.click(method);
  fireEvent.click(await f.ui.findByRole("option", { name: "Only this location" }));
  expect(mailing.email_selection_method).toBe("only");
  act(() => {
    f.scope.$apply(() => {
      mailing.location_type_id = "missing";
    });
  });
  expect(location).toHaveValue("");
  expect(mailing.location_type_id).toBe("missing");
  f.destroy();
});
