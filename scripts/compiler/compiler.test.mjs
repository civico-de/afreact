import { it, expect, vi } from "vitest";
import { runInNewContext } from "node:vm";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { compileTemplate } from "./template.mjs";
import { buildComponent } from "../compile-component.mjs";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "afreact-component-"));
  const source = `(function(angular, CRM) {
    angular.module("card", CRM.angRequires("card")).component("exampleCard", {
      templateUrl: "~/card/view.html",
      controller: ["crmApi4", function(api) {
        this.content = {label: "Waiting"};
        this.entries = [];
        this.addClass = true;
        this.$onInit = () => api("Example", "get", {}).then(row => { this.content.label = row.label; });
        this.change = () => {this.entries.push("Changed");};
        this.$onDestroy = () => CRM.destroyed();
      }]
    });
  })(angular, CRM);`;
  mkdirSync(join(root, "ang/card"), { recursive: true });
  writeFileSync(join(root, "ang/card.js"), source);
  writeFileSync(
    join(root, "ang/card/view.html"),
    '<section><button class="static" ng-class="[{active: $ctrl.addClass, off: false}, $ctrl.missing()]" ng-bind="$ctrl.content.label" ng-click="$ctrl.change()"></button><span ng-repeat="entry in $ctrl.entries track by $index" ng-bind="entry"></span></section>',
  );
  const manifest = {
    tag: "example-card",
    element: "afreact-compiled-test-card",
    entry: "card.js",
    scripts: ["ang/card.js"],
    template: "~/card/view.html",
    requires: ["api4"],
  };
  writeFileSync(join(root, "card.json"), JSON.stringify(manifest));
  return { root, source };
}

it("builds from source, checks for drift and rejects an unsupported template or injection before writing", () => {
  const { root, source } = fixture();
  try {
    buildComponent(root, "card.json");
    buildComponent(root, "card.json", true);
    const artifact = readFileSync(join(root, "card.js"), "utf8");
    writeFileSync(join(root, "ang/card.js"), source + "\n");
    expect(() => buildComponent(root, "card.json", true)).toThrow("Stale compiled component");
    writeFileSync(join(root, "ang/card/view.html"), "<p ng-transclude></p>");
    expect(() => buildComponent(root, "card.json")).toThrow("Unsupported template attribute");
    writeFileSync(join(root, "ang/card.js"), source.replace('"crmApi4"', '"unknownService"'));
    expect(() => buildComponent(root, "card.json")).toThrow("Unsupported injected service");
    expect(readFileSync(join(root, "card.js"), "utf8")).toBe(artifact);
  } finally {
    rmSync(root, { recursive: true });
  }
});

it("mounts the compiled controller and template, handles input, and destroys each instance once", async () => {
  const { root } = fixture();
  try {
    buildComponent(root, "card.json");
    const code = readFileSync(join(root, "card.js"), "utf8");
    // Inject the same dependencies as CiviCRM's import map into the generated module in jsdom.
    const loaded = code.replace(/^import .+;$/gm, "").replace(/^export function /gm, "function ");
    const destroyed = vi.fn();
    const pending = [];
    const api = vi.fn(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );
    runInNewContext(loaded, {
      h: createElement,
      createRoot,
      flushSync,
      api4: api,
      CRM: { destroyed },
      HTMLElement,
      customElements,
      queueMicrotask,
      setTimeout,
      clearTimeout,
    });
    const node = document.createElement("afreact-compiled-test-card");
    await act(async () => document.body.append(node));
    expect(node.textContent).toBe("Waiting");
    expect(node.querySelector("button").className).toBe("static active");
    await act(async () => node.querySelector("button").click());
    expect(node.textContent).toBe("WaitingChanged");
    await act(async () => node.remove());
    expect(destroyed).toHaveBeenCalledTimes(1);
    await act(async () => document.body.append(node));
    await act(async () => pending[0]({ label: "Stale" }));
    expect(node.textContent).toBe("Waiting");
    await act(async () => pending[1]({ label: "Fresh" }));
    expect(node.textContent).toBe("Fresh");
    expect(api.mock.calls).toEqual([
      ["Example", "get", {}],
      ["Example", "get", {}],
    ]);
    await act(async () => node.remove());
    expect(destroyed).toHaveBeenCalledTimes(2);
  } finally {
    rmSync(root, { recursive: true });
  }
});

it("rejects unhandled directives, invalid locals and foreign expressions at build time", () => {
  expect(() => compileTemplate('<span ng-model="x"></span>')).toThrow("Unsupported select binding");
  expect(() => compileTemplate('<a href="x" onload="handler()"></a>')).toThrow(
    "Unsupported template attribute",
  );
  expect(() => compileTemplate('<i ng-if="outside.value"></i>')).toThrow("Unsupported expression");
  expect(() =>
    compileTemplate('<div ng-repeat="constructor in $ctrl.rows track by $index"></div>'),
  ).toThrow("Unsupported ng-repeat");
});

it("preserves an existing source file and rejects output through a symlink outside the extension", () => {
  const { root } = fixture();
  const outside = mkdtempSync(join(tmpdir(), "afreact-output-"));
  try {
    writeFileSync(join(root, "card.js"), "// Original module");
    expect(() => buildComponent(root, "card.json")).toThrow(
      "Refusing to overwrite an existing source",
    );
    expect(readFileSync(join(root, "card.js"), "utf8")).toBe("// Original module");
    symlinkSync(outside, join(root, "assets"));
    const manifest = JSON.parse(readFileSync(join(root, "card.json"), "utf8"));
    writeFileSync(
      join(root, "card.json"),
      JSON.stringify({ ...manifest, entry: "assets/entry.js" }),
    );
    expect(() => buildComponent(root, "card.json")).toThrow("Resource outside extension");
  } finally {
    rmSync(root, { recursive: true });
    rmSync(outside, { recursive: true });
  }
});

it.each([
  ["$q", "api.defer()"],
  ["$q", "api.when(1,onSuccess)"],
  ["$element", "api.find('button')"],
  ["$timeout", "api.cancel(timer)"],
  ["$timeout", "const promise=api(fn)"],
  ["crmApi4", "api.calls([])"],
])("rejects unsupported %s calls at compile time: %s", (service, usage) => {
  const { root, source } = fixture();
  try {
    writeFileSync(
      join(root, "ang/card.js"),
      source
        .replace('"crmApi4"', JSON.stringify(service))
        .replace(
          'api("Example", "get", {}).then(row => { this.content.label = row.label; })',
          "{" + usage + ";}",
        ),
    );
    expect(() => buildComponent(root, "card.json")).toThrow("Unsupported use of " + service);
  } finally {
    rmSync(root, { recursive: true });
  }
});

it.each(["1row", "class", "await", "h"])(
  "rejects an invalid or reserved repeat local %s before writing",
  (local) => {
    const { root } = fixture();
    try {
      writeFileSync(
        join(root, "ang/card/view.html"),
        '<i ng-repeat="' + local + ' in $ctrl.rows track by $index"></i>',
      );
      expect(() => buildComponent(root, "card.json")).toThrow("Unsupported ng-repeat");
      expect(() => readFileSync(join(root, "card.js"))).toThrow();
    } finally {
      rmSync(root, { recursive: true });
    }
  },
);

it.each(["const copy = angular.copy;", "function clone(x){return window['angular'].copy(x);}"])(
  "rejects a module prelude that needs AngularJS",
  (prelude) => {
    const { root, source } = fixture();
    try {
      writeFileSync(
        join(root, "ang/card.js"),
        source.replace('angular.module("card",', prelude + '\nangular.module("card",'),
      );
      expect(() => buildComponent(root, "card.json")).toThrow("AngularJS runtime access");
      expect(() => readFileSync(join(root, "card.js"))).toThrow();
    } finally {
      rmSync(root, { recursive: true });
    }
  },
);
