import { beforeAll, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { compiledPartial } from "../../src/partials/compiled";

const views = JSON.parse(readFileSync("src/partials/views.gen.json", "utf8"));
let decorate;
beforeAll(async () => {
  const definition = {
    factory() {
      return this;
    },
    config(entries) {
      entries.at(-1)({
        decorator(name, args) {
          expect(name).toBe("$templateRequest");
          decorate = args.at(-1);
        },
      });
      return this;
    },
  };
  vi.stubGlobal("angular", { module: () => definition });
  try {
    await import("../../js/angular-partials.js");
  } finally {
    vi.unstubAllGlobals();
  }
});

const path = "~/crmMailing/BlockTemplates.html";

it("substitutes the matching template once it resolves and honors later site overrides", async () => {
  vi.stubGlobal("CRM", { afreactPartials: { templates: [path] } });
  try {
    let finish;
    const load = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const request = Object.assign(
      vi.fn(() => Promise.resolve(views[path].source)),
      { totalPendingRequests: 0 },
    );
    const template = decorate(request, { load });
    const first = template(path);
    await Promise.resolve();
    expect(template.totalPendingRequests).toBe(1);
    finish({ compiledPartial });
    expect(await first).toBe(views[path].replacement);
    expect(template.totalPendingRequests).toBe(0);
    load.mockResolvedValue({ compiledPartial });
    request.mockResolvedValue("A site-specific template");
    expect(await template(path)).toBe("A site-specific template");
    const untouched = Promise.resolve("Core template");
    request.mockReturnValue(untouched);
    expect(template("~/other/a.html", true)).toBe(untouched);
    expect(request).toHaveBeenLastCalledWith("~/other/a.html", true);
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("preserves core request errors and renders the original if the compiled module cannot load", async () => {
  vi.stubGlobal("CRM", { afreactPartials: { templates: [path] } });
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const load = vi.fn().mockRejectedValue(new Error("Module unavailable"));
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error("Missing partial"))
      .mockResolvedValue(views[path].source);
    const template = decorate(request, { load });
    await expect(template(path)).rejects.toThrow("Missing partial");
    expect(load).not.toHaveBeenCalled();
    expect(await template(path)).toBe(views[path].source);
    expect(report).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
    report.mockRestore();
  }
});

it("leaves unregistered paths and changed markup alone", () => {
  for (const [key, { source, replacement }] of Object.entries(views)) {
    expect(compiledPartial(key, source)).toBe(replacement);
    expect(compiledPartial(key, source + "<!-- site -->")).toBeUndefined();
  }
  expect(compiledPartial("constructor", "anything")).toBeUndefined();
});
