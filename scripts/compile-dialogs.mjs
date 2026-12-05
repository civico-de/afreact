import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compileDialogTemplate } from "./compiler/template.mjs";

const definitions = [
  {
    module: "crmMailing",
    extension: "civi_mail",
    dir: "ext/civi_mail/",
    id: "saveTemplateDialog",
    partial: "SaveMsgTemplateDialogCtrl.html",
    scripts: [
      "ang/crmMailing/MsgTemplateCtrl.js",
      "ang/crmMailing/SaveMsgTemplateDialogCtrl.js",
      "ang/crmMailing/services.js",
    ],
    names: ["model", "ts", "saveOpt", "selected"],
    // The parent label names the radio. The adjacent name input uses the same translated prompt.
    labels: { "saveOpt.newTitle": ":: ts('Save as:')" },
  },
  {
    module: "exportui",
    extension: "civicrm",
    dir: "",
    id: "exportSaveMapping",
    partial: "exportSaveMapping.html",
    scripts: ["ang/exportui/exportui.js"],
    names: ["model"],
  },
];

export function buildDialogs(core) {
  const registrations = [];
  const registry = {};
  for (const d of definitions) {
    const relative = d.module + "/" + d.partial;
    const path = "~/" + relative;
    const source = readFileSync(resolve(core, d.dir + "ang/" + relative), "utf8");
    const { controller, code } = compileDialogTemplate(source, d.names, d.labels);
    const wrapper =
      '<div afreact-dialog="' +
      d.id +
      '"' +
      (controller ? ' ng-controller="' + controller + '"' : "") +
      "></div>";
    registrations.push(
      "  " +
        JSON.stringify(d.id) +
        ": { source: " +
        JSON.stringify(source) +
        ", wrapper: " +
        JSON.stringify(wrapper) +
        ", view: " +
        code +
        " }",
    );
    const scripts = Object.fromEntries(
      d.scripts.map((file) => [
        file,
        createHash("sha256")
          .update(readFileSync(resolve(core, d.dir + file)))
          .digest("hex"),
      ]),
    );
    registry[d.id] = { module: d.module, extension: d.extension, template: path, scripts };
  }
  const views =
    "// Generated from CiviCRM templates by scripts/compile-dialogs.mjs.\n" +
    'import {createElement as h} from "react";\n' +
    'import {classNames} from "../../scripts/compiler/runtime.js";\n' +
    'import {readKey, TextInput} from "./inputs";\n' +
    "export const dialogs = {\n" +
    registrations.join(",\n") +
    "\n};\n";
  return [
    ["../src/dialogs/views.gen.js", views],
    ["../resources/dialogs.json", JSON.stringify(registry, null, 2) + "\n"],
  ];
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const core = process.argv[2];
  if (!core) throw Error("Usage: node scripts/compile-dialogs.mjs CORE_DIRECTORY [--check]");
  const check = process.argv.includes("--check");
  for (const [file, contents] of buildDialogs(core)) {
    const path = new URL(file, import.meta.url);
    if (check) {
      if (readFileSync(path, "utf8") !== contents)
        throw Error("Stale compiled dialog file: " + file);
    } else writeFileSync(path, contents);
  }
}
