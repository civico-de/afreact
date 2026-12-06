import { beforeAll, beforeEach, afterEach, expect, it, vi } from "vitest";
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { buildDialogs } from "../compile-dialogs.mjs";
import { compileDialogTemplate } from "./template.mjs";
import { dialogs } from "../../src/dialogs/views.gen.js";
import { wrapper } from "../../src/dialogs/main";

const path = "~/exportui/exportSaveMapping.html";
const id = "exportSaveMapping";
const source = dialogs[path].source;
const calls = {};

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

beforeAll(async () => {
  const definition = {
    factory(name, factory) {
      calls[name] = factory;
      return this;
    },
    config(deps) {
      deps.at(-1)({
        decorator: (name, service) => {
          calls[name] = service.at(-1);
        },
      });
      return this;
    },
    directive(name, deps) {
      calls[name] = deps.at(-1);
      return this;
    },
  };

  vi.stubGlobal("angular", { module: () => definition });
  try {
    await import("../../js/angular-dialogs.js");
  } finally {
    vi.unstubAllGlobals();
  }
});
beforeEach(() => {
  vi.stubGlobal("CRM", { afreactDialogs: { templates: { [path]: id } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("regenerates all shipped views from their full source templates", () => {
  const dir = mkdtempSync(join(tmpdir(), "afreact-dialogs-"));
  try {
    const registry = JSON.parse(readFileSync("resources/dialogs.json", "utf8"));
    for (const [key, spec] of Object.entries(registry)) {
      for (const [file, contents] of Object.entries(dialogs[key].dependencies ?? {})) {
        const fixture = join(dir, "ang", file.slice(2));
        mkdirSync(dirname(fixture), { recursive: true });
        writeFileSync(fixture, contents);
      }
      const prefix = spec.extension === "civicrm" ? "" : "ext/" + spec.extension;
      for (const file of Object.keys(spec.scripts)) {
        const fixtureFile = join(dir, prefix, file);
        mkdirSync(dirname(fixtureFile), { recursive: true });
        writeFileSync(fixtureFile, "// fixture");
      }
      const fixtureFile = join(dir, prefix, "ang", key.slice(2));
      mkdirSync(dirname(fixtureFile), { recursive: true });
      writeFileSync(fixtureFile, dialogs[key].source);
    }
    const [[, generated], [, digests]] = buildDialogs(dir);
    expect(generated).toBe(readFileSync("src/dialogs/views.gen.js", "utf8"));
    expect(Object.keys(JSON.parse(digests))).toEqual(Object.keys(registry));
    writeFileSync(join(dir, "ang/crmUi/field-cb.html"), "<div>Custom field layout</div>");
    expect(() => buildDialogs(dir)).toThrow("Unsupported core field layout: crmUi/field-cb.html");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function integration({
  sourceTemplate = source,
  load = () => Promise.resolve({ wrapper, mount: vi.fn() }),
} = {}) {
  const close = deferred();
  const templates = new Map([[path, sourceTemplate]]);
  const coreOpen = vi.fn(() => close.promise);
  const original = { open: coreOpen };
  const $q = {
    all: (values) => Promise.all(values),
    when: (v) => Promise.resolve(v),
    reject: () => Promise.reject(),
  };
  const service = calls.dialogService(
    original,
    { get: (k) => templates.get(k), put: (k, v) => templates.set(k, v) },
    $q,
    { load },
  );
  return { service, calls, close, coreOpen, templates };
}

it("compiles all registered templates and rejects changed fragments and unknown directives", () => {
  for (const [dialogId, declaration] of Object.entries(dialogs)) {
    const { controller } = compileDialogTemplate(declaration.source, [
      "ts",
      "model",
      "hs",
      "saveOpt",
      "selected",
    ]);
    expect(wrapper(dialogId, declaration.source, declaration.dependencies)).toEqual(
      declaration.wrapper,
    );
    if (controller) expect(declaration.wrapper).toContain('ng-controller="' + controller + '"');
    expect(wrapper(dialogId, declaration.source + " ")).toBeUndefined();
  }
  expect(wrapper("constructor", "anything")).toBeUndefined();
  expect(() => compileDialogTemplate('<input ng-model="model.constructor">', ["model"])).toThrow();
  expect(() => compileDialogTemplate('<div ng-switch="model.x"></div>', ["model"])).toThrow();
});

it("uses the settled effective partial and reuses a single pending or open dialog for its caller", async () => {
  const loading = deferred();
  const i = integration({
    sourceTemplate: Promise.resolve({ data: source }),
    load: () => loading.promise,
  });
  const model = {},
    options = {};
  const result = i.service.open(id, path, model, options);
  expect(i.service.open(id, path, model, options)).toBe(result);
  await expect(i.service.open(id, path, {}, options)).rejects.toBeUndefined();
  expect(i.coreOpen).not.toHaveBeenCalled();
  loading.resolve({ wrapper, mount: vi.fn() });
  await vi.waitFor(() => expect(i.coreOpen).toHaveBeenCalledOnce());
  expect(i.coreOpen).toHaveBeenCalledWith(
    id,
    "afreact-dialog:" + path,
    model,
    expect.objectContaining({ close: expect.any(Function) }),
  );
  expect(i.templates.get("afreact-dialog:" + path)).toEqual(dialogs[path].wrapper);
  expect(i.service.open(id, path, model, options)).toBe(result);
  i.close.resolve("saved");
  await expect(result).resolves.toBe("saved");
  await i.service.open(id, path, {}, options);
  expect(i.coreOpen).toHaveBeenCalledTimes(2);
});

it.each([
  ["a changed partial", { sourceTemplate: source + "<b>Changed</b>" }],
  ["a missing export", { load: () => Promise.resolve({ wrapper }) }],
  ["an unreadable module", { load: () => Promise.reject(Error("unavailable")) }],
  [
    "a broken factory",
    {
      load: () => {
        throw Error("factory");
      },
    },
  ],
  [
    "a failed check",
    {
      load: () =>
        Promise.resolve({
          mount: vi.fn(),
          wrapper: () => {
            throw Error("wrapper");
          },
        }),
    },
  ],
])("opens the original template before any user action for %s", async (_reason, overrides) => {
  const i = integration(overrides),
    model = {},
    options = {};
  const done = i.service.open(id, path, model, options);
  await vi.waitFor(() =>
    expect(i.coreOpen).toHaveBeenCalledWith(
      id,
      path,
      model,
      expect.objectContaining({ close: expect.any(Function) }),
    ),
  );
  i.close.reject(Error("cancelled"));
  await expect(done).rejects.toThrow("cancelled");
  expect(i.coreOpen).toHaveBeenCalledOnce();
});

it("does not intercept unrelated service calls or restart a closed dialog after a failure", async () => {
  const i = integration();
  const other = i.service.open("other", path, {}, {});
  expect(other).toBe(i.close.promise);
  i.close.reject(Error("cancelled"));
  await expect(other).rejects.toThrow("cancelled");
  const done = i.service.open(id, path, {}, {});
  await expect(done).rejects.toThrow("cancelled");
  expect(i.coreOpen.mock.calls.map((args) => args[1])).toEqual([path, "afreact-dialog:" + path]);
  const mount = vi.fn(),
    scope = {},
    host = {},
    directive = i.calls.afreactDialog({ current: { mount } });
  directive.link(scope, [host], { afreactDialog: id });
  expect(mount).toHaveBeenCalledWith(id, scope, host);
});

it("distinguishes mailing content types sharing a core dialog id", async () => {
  const mailId = "previewDialog",
    html = "~/crmMailing/PreviewMgr/html.html",
    text = "~/crmMailing/PreviewMgr/text.html";
  CRM.afreactDialogs.templates = { [html]: mailId, [text]: mailId };
  const i = integration(),
    model = {};
  i.templates.set(text, dialogs[text].source);
  i.templates.set(html, dialogs[html].source);
  const nextClose = deferred(),
    onFirstClose = vi.fn();
  i.coreOpen
    .mockImplementationOnce(() => i.close.promise)
    .mockImplementationOnce(() => nextClose.promise);
  const showing = i.service.open(mailId, html, model, { close: onFirstClose });
  await expect(i.service.open(mailId, text, model, {})).rejects.toBeUndefined();
  await expect(i.service.open(mailId, "~/other/custom.html", model, {})).rejects.toBeUndefined();
  await vi.waitFor(() => expect(i.coreOpen).toHaveBeenCalledOnce());
  const coreClose = i.coreOpen.mock.calls[0][3].close;
  coreClose("event", "ui");
  expect(onFirstClose).toHaveBeenCalledWith("event", "ui");
  const second = i.service.open(mailId, text, model, {});
  await vi.waitFor(() => expect(i.coreOpen).toHaveBeenCalledTimes(2));
  i.close.resolve();
  await showing;
  expect(i.service.open(mailId, text, model, {})).toBe(second);
  nextClose.resolve();
  await second;
  expect(i.coreOpen.mock.calls.map((args) => args[1])).toEqual([
    "afreact-dialog:" + html,
    "afreact-dialog:" + text,
  ]);
});

it.each([
  '<div><iframe src="https://example.org"></iframe></div>',
  '<div><iframe crm-ui-iframe="model.body" onload="callback()"></iframe></div>',
  "<div crm-ui-tab-set><p>Unknown child</p></div>",
  '<div crm-ui-tab-set><div crm-ui-tab id="a" crm-title="model.x" ng-hide="true"></div></div>',
  '<div><span ng-repeat="row in model.rows">{{ ::row.id }}</span></div>',
  '<div>{{ model["constructor"] }}</div>',
])("rejects unsupported dialog markup %s", (markup) => {
  expect(() => compileDialogTemplate(markup, ["model"])).toThrow();
});

it("delegates complex dialogs and component-owned bodies back to core", () => {
  const registry = JSON.parse(readFileSync("resources/dialogs.json", "utf8"));
  CRM.afreactDialogs.templates = Object.fromEntries(
    Object.entries(registry).map(([key, spec]) => [key, spec.id]),
  );
  const i = integration();
  const examples = [
    ["selectWinnerDialog", "~/crmMailingAB/WinnerDialogCtrl.html"],
    ["fullscreenDashlet", "~/crmDashboard/FullscreenDialog.html"],
    ["inspectExampleDlg", "~/crmMsgadm/InspectExample.html"],
    ["expandedEditDlg", "~/crmMsgadm/ExpandedEdit.html"],
    ["previewMsgDlg", "~/crmMsgadm/Preview.html"],
    ["saveBlockDialog", "~/afGuiEditor/saveBlock.html"],
    ["afformGuiConditionalDialog", "~/afGuiEditor/afGuiConditionalDialog.html"],
    ["crmSearchAdminExport", "~/crmSearchAdmin/searchListing/export.html"],
    ["crmSearchAdminImport", "~/crmSearchAdmin/searchListing/import.html"],
    ["crmSearchTask", "~/crmSearchTasks/crmSearchTaskApiBatch.html"],
  ];
  for (const [dialogId, template] of examples) {
    expect(i.service.open(dialogId, template, {}, {})).toBe(i.close.promise);
  }
  expect(i.coreOpen.mock.calls.map((args) => args.slice(0, 2))).toEqual(examples);
  i.close.resolve();
});

it("requires the effective default and checkbox field layouts for advanced recipient options", async () => {
  const module = await import("../../src/dialogs/main"),
    optionsPath = "~/crmMailing/EditRecipOptionsDialogCtrl.html";
  const declaration = dialogs[optionsPath],
    layouts = declaration.dependencies;
  expect(module.dependencies(optionsPath)).toEqual(["~/crmUi/field.html", "~/crmUi/field-cb.html"]);
  for (const changed of [true, false]) {
    const i = integration({ load: () => Promise.resolve({ ...module, mount: vi.fn() }) });
    CRM.afreactDialogs.templates = { [optionsPath]: "previewComponentDialog" };
    i.templates.set(optionsPath, declaration.source);
    for (const [key, body] of Object.entries(layouts))
      i.templates.set(
        key,
        Promise.resolve({ data: changed && key.endsWith("-cb.html") ? body + " override" : body }),
      );
    const promise = i.service.open("previewComponentDialog", optionsPath, {}, {});
    await vi.waitFor(() => expect(i.coreOpen).toHaveBeenCalledOnce());
    expect(i.coreOpen.mock.calls[0][1]).toBe(
      changed ? optionsPath : "afreact-dialog:" + optionsPath,
    );
    i.close.resolve();
    await promise;
  }
});

it.each([
  ['crm-layout="checkbox"', 'crm-layout="other"'],
  [
    'ng-model="model.mailing.dedupe_email"',
    'ng-model="model.mailing.dedupe_email" ng-true-value="1"',
  ],
  ["dropdownAutoWidth : true", "tags: true"],
  ['ng-form="editRecipOptionsForm"', 'ng-form="another"'],
  [
    "name: 'editRecipOptionsForm.location_type_id'",
    "required: true, name: 'editRecipOptionsForm.location_type_id'",
  ],
  [
    "locType in model.fields.location_type_id.options",
    "locType in model.fields.location_type_id.options | filter:term",
  ],
  ['crm-ui-id="editRecipOptionsForm.location_type_id"', 'crm-ui-id="unrelated"'],
])("rejects form contracts outside the supported field bindings: %s", (needle, replacement) => {
  const markup = dialogs["~/crmMailing/EditRecipOptionsDialogCtrl.html"].source;
  expect(markup).toContain(needle);
  expect(() =>
    compileDialogTemplate(markup.replace(needle, replacement), ["model", "hs", "ts"]),
  ).toThrow();
});

it("replaces a matching message editor body requested directly by dialogService", async () => {
  const key = "~/crmMsgadm/ExpandedEdit.html";
  const dialog = "expandedEditDlg";
  const originalBody = "<section>Original editor</section>";
  const replacement = "<section>Compiled editor</section>";
  vi.stubGlobal("CRM", { afreactPartials: { dialogs: { [key]: dialog } } });
  const compiledPartial = vi.fn((requestPath, value) =>
    requestPath === key && value === originalBody ? replacement : undefined,
  );
  for (const [html, expected] of [
    [originalBody, "afreact-dialog:" + key],
    ["Site editor", key],
  ]) {
    const i = integration({ load: async () => ({ wrapper, mount: vi.fn(), compiledPartial }) });
    i.templates.set(key, html);
    const result = i.service.open(dialog, key, {}, {});
    await vi.waitFor(() => expect(i.coreOpen).toHaveBeenCalledOnce());
    expect(i.coreOpen.mock.calls[0][1]).toBe(expected);
    if (html === originalBody) expect(i.templates.get(expected)).toBe(replacement);
    i.close.resolve(true);
    await result;
  }
});
