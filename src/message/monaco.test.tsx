import { act, render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Monaco } from "../admin/afform/Monaco";
import { mountMonaco } from "./monaco";

it("keeps FormBuilder defaults, synchronizes message inputs and releases standalone and diff models", async () => {
  const editors: ReturnType<typeof createEditor>[] = [];
  function createModel(value: string) {
    return {
      getValue: () => value,
      setValue: (text: string) => {
        value = text;
      },
      dispose: vi.fn(),
    };
  }
  function createEditor(model: ReturnType<typeof createModel>) {
    let listener: (() => void) | undefined;
    const unlisten = vi.fn(() => {
      listener = undefined;
    });
    const instance = {
      getValue: model.getValue,
      setValue: (text: string) => {
        model.setValue(text);
        listener?.();
      },
      getSelection: () => ({ startColumn: 1 }),
      executeEdits: vi.fn((_operation: string, edits: { text: string }[]) => {
        instance.setValue(edits[0]!.text + model.getValue());
      }),
      focus: vi.fn(),
      updateOptions: vi.fn(),
      dispose: vi.fn(),
      onDidChangeModelContent: (f: () => void) => {
        listener = f;
        return { dispose: unlisten };
      },
    };
    return instance;
  }
  const create = vi.fn((_el: HTMLElement, options: Record<string, unknown>) => {
    const editor = createEditor(createModel(String(options.value)));
    editors.push(editor);
    return editor;
  });
  type Model = ReturnType<typeof createModel>;
  const models: Model[] = [];
  const createTextModel = (value: string) => {
    const model = createModel(value);
    models.push(model);
    return model;
  };
  const diff = {
    setModel: ({ modified }: { modified: Model }) => {
      editors.push(createEditor(modified));
    },
    getModifiedEditor: () => editors[editors.length - 1]!,
    updateOptions: vi.fn(),
    dispose: vi.fn(),
  };

  const createDiffEditor = vi.fn(() => diff);
  vi.stubGlobal("monaco", {
    editor: { create, createModel: createTextModel, createDiffEditor },
  });
  vi.stubGlobal(
    "require",
    Object.assign(
      (_names: string[], done: () => void) => {
        done();
      },
      {
        config: vi.fn(),
      },
    ),
  );
  window.CRM.vars = {
    ...window.CRM.vars,
    afreactAdmin: { monaco: { paths: { vs: "/monaco/vs" } } },
  };
  const change = vi.fn<(value: string) => void>();
  const builder = render(
    <Monaco value="<p>A</p>" editable={false} label="Markup" onChange={change} />,
  );
  await waitFor(() => {
    expect(create).toHaveBeenCalledTimes(1);
  });
  expect(create.mock.calls[0]?.[1]).toMatchObject({
    language: "html",
    readOnly: true,
    wordWrap: "on",
    value: "<p>A</p>",
  });
  expect(builder.container.querySelector(".crm-monaco-container")).toHaveStyle({
    height: Math.round(window.innerHeight * 0.7) + "px",
  });
  builder.unmount();
  expect(editors[0]?.dispose).toHaveBeenCalledOnce();
  const host = document.createElement("div");
  const message = mountMonaco(host, change);
  const props = {
    value: "draft",
    editable: true,
    label: "Subject",
    vs: "/monaco/vs",
    original: "",
    options: {
      language: "smarty",
      crmHeightPct: 0.15,
      wordWrap: "wordWrapColumn",
      wordWrapColumn: 100,
    },
  };
  act(() => {
    message.update(props);
    message.insert("{test}");
  });
  await waitFor(() => {
    expect(create).toHaveBeenCalledTimes(2);
  });
  const editor = editors[1]!;
  expect(create.mock.calls[1]?.[1]).toMatchObject({
    language: "smarty",
    wordWrapColumn: 100,
  });
  expect(host.querySelector(".crm-monaco-container")).toHaveStyle({
    height: Math.round(window.innerHeight * 0.15) + "px",
  });
  expect(change).toHaveBeenCalledExactlyOnceWith("{test}draft");
  expect(editor.focus).toHaveBeenCalledOnce();
  act(() => {
    message.update({ ...props, value: "server", editable: false });
  });
  expect(editor.getValue()).toEqual("server");
  expect(editor.updateOptions).toHaveBeenLastCalledWith({ readOnly: true });
  message.insert("blocked");
  expect(change).toHaveBeenCalledTimes(1);
  act(() => {
    message.update({ ...props, original: "saved", value: "modified" });
  });
  await waitFor(() => {
    expect(createDiffEditor).toHaveBeenCalledOnce();
  });
  expect(editor.dispose).toHaveBeenCalledOnce();
  const [base, modified] = models;
  if (!base || !modified) throw Error("Missing diff models");
  expect(base.getValue()).toBe("saved");
  expect(modified.getValue()).toBe("modified");
  act(() => {
    message.update({ ...props, original: "saved 2", value: "edits 2" });
  });
  expect(base.getValue()).toBe("saved 2");
  expect(modified.getValue()).toBe("edits 2");
  expect(change).toHaveBeenCalledTimes(1);
  act(() => {
    message.destroy();
  });
  expect(base.dispose).toHaveBeenCalledOnce();
  expect(modified.dispose).toHaveBeenCalledOnce();
  expect(diff.dispose).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});
