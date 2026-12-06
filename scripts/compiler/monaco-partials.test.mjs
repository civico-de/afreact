import { expect, it } from "vitest";
import { monacoPartials } from "./monaco-partials.mjs";

const preview = monacoPartials.find((p) => p.path.endsWith("/Preview.html"));
const editor =
  '<div ng-model="$ctrl.preview.html" ng-disabled="true" crm-monaco="$ctrl.monacoOptions({language: \'html\', crmHeightPct: 0.5})"></div>';
it("replaces only the recognized active editor and leaves surrounding bytes intact", () => {
  const leading = "<!-- " + editor + " -->\n<section data-extra='a'>";
  const compiled = preview.compile(leading + editor + "</section>");
  expect(compiled).toBe(
    leading +
      '<div ng-model="$ctrl.preview.html" ng-disabled="true" afreact-msgadm-monaco="{language: \'html\', crmHeightPct: 0.5}" afreact-editor-label="HTML preview"></div></section>',
  );
});
it("rejects unknown message bindings, directives, child content, and duplicate or missing hosts", () => {
  for (const html of [
    editor.replace("preview.html", "other"),
    editor.replace("true", "false"),
    editor.replace("<div ", "<div new-directive "),
    editor.replace("</div>", "New content</div>"),
    "<!-- " + editor + " -->",
    editor + editor,
  ]) {
    expect(() => preview.compile(html)).toThrow(/(Unsupported|Missing) message editor/);
  }
});
