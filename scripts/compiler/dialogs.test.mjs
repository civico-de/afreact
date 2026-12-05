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
const source = dialogs[id].source;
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
  vi.stubGlobal("CRM", { afreactDialogs: { templates: { [id]: path } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("regenerates both shipped views from their full source templates", () => {
  const dir = mkdtempSync(join(tmpdir(), "afreact-dialogs-"));
  try {
    const registry = JSON.parse(readFileSync("resources/dialogs.json", "utf8"));
    for (const [key, spec] of Object.entries(registry)) {
      const prefix = spec.extension === "civicrm" ? "" : "ext/" + spec.extension;
      for (const file of Object.keys(spec.scripts)) {
        const fixtureFile = join(dir, prefix, file);
        mkdirSync(dirname(fixtureFile), { recursive: true });
        writeFileSync(fixtureFile, "// fixture");
      }
      const fixtureFile = join(dir, prefix, "ang", spec.template.slice(2));
      mkdirSync(dirname(fixtureFile), { recursive: true });
      writeFileSync(fixtureFile, dialogs[key].source);
    }
    const [[, generated], [, digests]] = buildDialogs(dir);
    expect(generated).toBe(readFileSync("src/dialogs/views.gen.js", "utf8"));
    expect(Object.keys(JSON.parse(digests))).toEqual(Object.keys(registry));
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

it("compiles both installed templates and rejects changed fragments and unknown directives", () => {
  for (const [dialogId, declaration] of Object.entries(dialogs)) {
    const { controller } = compileDialogTemplate(declaration.source, [
      "ts",
      "model",
      "saveOpt",
      "selected",
    ]);
    expect(wrapper(dialogId, declaration.source)).toEqual(declaration.wrapper);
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
  expect(i.coreOpen).toHaveBeenCalledWith(id, "afreact-dialog:" + id, model, options);
  expect(i.templates.get("afreact-dialog:" + id)).toEqual(dialogs[id].wrapper);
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
  await vi.waitFor(() => expect(i.coreOpen).toHaveBeenCalledWith(id, path, model, options));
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
  expect(i.coreOpen.mock.calls.map((args) => args[1])).toEqual([path, "afreact-dialog:" + id]);
  const mount = vi.fn(),
    scope = {},
    host = {},
    directive = i.calls.afreactDialog({ current: { mount } });
  directive.link(scope, [host], { afreactDialog: id });
  expect(mount).toHaveBeenCalledWith(id, scope, host);
});
