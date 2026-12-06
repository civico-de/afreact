import { act } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { mountPicker, pickerActions } from "./picker";
import { ModelSelect } from "../kit/ModelSelect";

type Scope = Parameters<typeof pickerActions>[0];
type Mailing = NonNullable<Scope["mailing"]>;

function delayed<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

function harness() {
  const update = vi.fn<(value: number | string | null | undefined) => void>();
  const original = {
    msg_template_id: "1",
    subject: "Draft",
    body_text: "Plain",
    body_html: "<p>Body</p>",
  };
  const lookup = new Map<number, ReturnType<typeof delayed<void>>>();
  let renderModel: (() => void) | undefined, destroy: (() => void) | undefined;
  const scope: Scope = {
    mailing: original,
    ts: (s) => s,
    checkPerm: vi.fn(() => true),
    $evalAsync: (action) => {
      action();
    },
    $watch: (watch) => {
      renderModel = watch;
      watch();
      return () => {
        renderModel = undefined;
      };
    },
    $on: (_name, dispose) => {
      destroy = dispose;
    },
    loadTemplate: async (mailing, id) => {
      const current = delayed<void>();
      lookup.set(id, current);
      await current.promise;
      mailing.msg_template_id = id;
      mailing.subject = String(id);
      mailing.body_text = "Text " + String(id);
      mailing.body_html = "<p>" + String(id) + "</p>";
    },
    saveTemplate: vi.fn((mailing: Mailing) => {
      mailing.msg_template_id = "4";
      return Promise.resolve();
    }),
    crmMailingBlockTemplates: { id: "field", name: "templates" },
  };
  const binding: Parameters<typeof pickerActions>[1] = {
    model: { $setViewValue: update },
    fieldId: (key) => key,
    permission: "edit message templates",
    title: "Save As",
    icon: "fa-floppy-o",
    buttonClass: "crm-hover-button",
    getList: vi.fn(() =>
      Promise.resolve({ values: [{ id: "1", label: "One" }], more_results: false }),
    ),
  };
  return {
    scope,
    binding,
    lookup,
    original,
    update,
    renderModel: () => renderModel?.(),
    destroy: () => destroy?.(),
  };
}

// deviation:mailing-template-load-lifetime
it("applies subject and both bodies only for the last selected template", async () => {
  const f = harness();
  const actions = pickerActions(f.scope, f.binding, vi.fn<() => void>());
  const old = actions.run("2");
  const latest = actions.run("3");
  f.lookup.get(3)?.resolve();
  await latest;
  f.lookup.get(2)?.resolve();
  await old;
  expect(f.original).toEqual({
    msg_template_id: 3,
    subject: "3",
    body_text: "Text 3",
    body_html: "<p>3</p>",
  });
  expect(f.update.mock.calls).toEqual([[3]]);
});

it.each(["unmount", "switch mailing", "external selection", "edit subject"])(
  "preserves the draft when the user chooses to %s before the controller resolves",
  async (change) => {
    const f = harness();
    const actions = pickerActions(f.scope, f.binding, vi.fn<() => void>());
    const pending = actions.run("2");
    if (change === "unmount") actions.destroy();
    if (change === "switch mailing") f.scope.mailing = {};
    if (change === "external selection") f.original.msg_template_id = "5";
    if (change === "edit subject") f.original.subject = "Typed while loading";
    const baseline = { ...f.original };
    f.lookup.get(2)?.resolve();
    await pending;
    expect(actions.notice).toBe(
      change === "edit subject"
        ? "Your draft changed while the template was loading. Your edits were kept. Select the template again to apply it."
        : undefined,
    );
    expect(f.original).toEqual(baseline);
    expect(f.update).not.toHaveBeenCalled();
  },
);

it("uses the existing save controller only with permission", async () => {
  const f = harness();
  const actions = pickerActions(f.scope, f.binding, vi.fn<() => void>());
  vi.mocked(f.scope.checkPerm).mockReturnValue(false);
  await actions.run();
  expect(f.scope.saveTemplate).not.toHaveBeenCalled();
  vi.mocked(f.scope.checkPerm).mockReturnValue(true);
  await actions.run();
  expect(f.scope.saveTemplate).toHaveBeenCalledTimes(1);
  expect(f.original.msg_template_id).toBe("4");
  expect(f.original.body_text).toBe("Plain");
});

it("resolves the selected label and unmounts a picker when Angular destroys the owning scope", async () => {
  const f = harness();
  const host = document.body.appendChild(document.createElement("div"));
  const label = document.createElement("label");
  host.before(label);
  label.htmlFor = "field";
  label.textContent = "Template";
  act(() => {
    mountPicker(f.scope, host, f.binding);
  });
  expect(await within(host).findByDisplayValue("One")).toBe(
    within(host).getByRole("combobox", { name: "Template" }),
  );
  expect(within(host).getByRole("button", { name: "Save As" })).toBeVisible();
  expect(f.update).not.toHaveBeenCalled();
  vi.mocked(f.scope.checkPerm).mockReturnValue(false);
  act(f.renderModel);
  expect(within(host).queryByRole("button")).toBeNull();
  act(f.destroy);
  expect(host).toBeEmptyDOMElement();
  host.remove();
  label.remove();
});

it("updates the selected label from the owning model and ignores an earlier lookup", async () => {
  const f = harness();
  const early = delayed<{ values: { id: string; label: string }[]; more_results: boolean }>();
  vi.mocked(f.binding.getList)
    .mockReturnValueOnce(early.promise)
    .mockResolvedValueOnce({ values: [{ id: "2", label: "Latest" }], more_results: false });
  const host = document.body.appendChild(document.createElement("div"));
  act(() => {
    mountPicker(f.scope, host, f.binding);
  });
  expect(within(host).getByRole("combobox")).toHaveAttribute("aria-busy", "true");
  f.original.msg_template_id = "2";
  act(f.renderModel);
  expect(await within(host).findByDisplayValue("Latest")).toBeEnabled();
  await act(async () => {
    early.resolve({ values: [{ id: "1", label: "Earlier" }], more_results: false });
    await early.promise;
  });
  expect(within(host).getByRole("combobox")).toHaveValue("Latest");
  expect(f.update).not.toHaveBeenCalled();
  act(f.destroy);
  host.remove();
});

it("reports an unavailable or failed selected-template lookup and keeps the picker usable", async () => {
  const f = harness();
  const host = document.body.appendChild(document.createElement("div"));
  vi.mocked(f.binding.getList)
    .mockResolvedValueOnce({ values: [], more_results: false })
    .mockRejectedValueOnce({ error_message: "Fixture failure" });
  act(() => {
    mountPicker(f.scope, host, f.binding);
  });
  expect(await within(host).findByRole("alert")).toHaveTextContent(
    "The selected message template is unavailable.",
  );
  f.original.msg_template_id = "2";
  act(f.renderModel);
  expect(await within(host).findByText("Fixture failure")).toHaveAttribute("role", "alert");
  expect(within(host).getByRole("combobox")).toBeEnabled();
  act(f.destroy);
  host.remove();
});

it("keeps the original model and restores the empty choice with a keyboard-accessible Clear", async () => {
  const user = userEvent.setup();
  const change = vi.fn<(value: string) => void>();
  const choices = [
    { value: "", label: "Automatic" },
    { value: "second", label: "Second" },
  ];
  const select = (value: string) => (
    <>
      <label id="select-label">Option</label>
      <ModelSelect
        value={value}
        labelledBy="select-label"
        name="choice"
        choices={choices}
        onChange={change}
        dropdownAutoWidth
      />
    </>
  );
  const view = render(select("missing"));
  const input = screen.getByRole("combobox", { name: "Option" });
  expect(input).toHaveValue("");
  expect(view.container.querySelector("input[type=hidden]")).toHaveValue("missing");
  expect(change).not.toHaveBeenCalled();
  await user.click(input);
  expect(screen.queryByRole("option", { name: "Automatic" })).toBeNull();
  await user.click(screen.getByRole("option", { name: "Second" }));
  expect(change.mock.calls).toEqual([["second"]]);
  view.rerender(select("second"));
  const clear = screen.getByRole("button", { name: "Clear" });
  clear.focus();
  await user.keyboard("{Enter}");
  expect(change.mock.calls).toEqual([["second"], [""]]);
  view.rerender(select(""));
  expect(input).toHaveAttribute("placeholder", "Automatic");
  expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
});

it("cannot accept the previous remote result with Enter while a different search is pending", async () => {
  const user = userEvent.setup();
  const select = vi.fn<(value: string) => void>();
  const load = vi.fn(
    (
      term: string,
      context: {
        searchField: string | null;
        searchFields: string[];
        previousIds: (string | number)[];
      },
    ) =>
      Promise.resolve({
        items: term === "old" ? [{ id: "1", label: "Old result" }] : [],
        more: false,
        context,
      }),
  );
  render(
    <>
      <label htmlFor="remote">Message template</label>
      <ModelSelect id="remote" value="" choices={[]} onChange={select} load={load} />
    </>,
  );
  const input = screen.getByRole("combobox", { name: "Message template" });
  await user.type(input, "old");
  expect(await screen.findByRole("option", { name: "Old result" })).toBeVisible();
  await user.keyboard("{ArrowDown}");
  await user.type(input, "x");
  expect(screen.queryByRole("option", { name: "Old result" })).toBeNull();
  await user.keyboard("{Enter}");
  expect(select).not.toHaveBeenCalled();
});

it("keeps a quick Save As from opening with the previous template, even before Angular publishes the choice", async () => {
  const f = harness();
  let publish: (() => void) | undefined;
  f.scope.$evalAsync = (commit) => {
    publish = commit;
  };
  const actions = pickerActions(f.scope, f.binding, vi.fn<() => void>());
  const load = actions.run("2");
  await actions.run();
  expect(f.scope.saveTemplate).not.toHaveBeenCalled();
  f.lookup.get(2)?.resolve();
  await load;
  await actions.run();
  expect(f.scope.saveTemplate).not.toHaveBeenCalled();
  publish?.();
  await actions.run();
  expect(vi.mocked(f.scope.saveTemplate).mock.calls[0]?.[0].subject).toBe("2");
});
