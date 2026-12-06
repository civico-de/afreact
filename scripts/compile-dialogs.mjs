import { scriptListHash } from "./compiler/module-scripts.mjs";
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
    module: "crmMailing",
    extension: "civi_mail",
    dir: "ext/civi_mail/",
    id: "previewComponentDialog",
    partial: "EditRecipOptionsDialogCtrl.html",
    scripts: ["ang/crmMailing/EditRecipCtrl.js", "ang/crmMailing/EditRecipOptionsDialogCtrl.js"],
    names: ["model", "ts", "hs"],
    // DialogField implements the transclusion and label placement in these core layouts.
    dependencies: {
      "crmUi/field.html": "80c2f131a2345a55ce703a23728e8ee183220304cae56557fd16586863baed06",
      "crmUi/field-cb.html": "39d555ea4ec4a61ef5c384560021fe8285c182d56ef30c9161eaf32022324f72",
    },
  },
  ...[
    ["recipDialog", "PreviewRecipCtrl.html", "EditRecipCtrl.js", "PreviewRecipCtrl.js"],
    [
      "previewComponentDialog",
      "PreviewComponentDialogCtrl.html",
      "PreviewComponentCtrl.js",
      "PreviewComponentDialogCtrl.js",
    ],
    ...["full", "html", "text"].map((mode) => [
      "previewDialog",
      "PreviewMgr/" + mode + ".html",
      "services.js",
      "PreviewMailingDialogCtrl.js",
    ]),
  ].map(([id, partial, caller, controller]) => ({
    module: "crmMailing",
    extension: "civi_mail",
    dir: "ext/civi_mail/",
    id,
    partial,
    scripts: [caller, controller].map((name) => "ang/crmMailing/" + name),
    names: ["model", "ts"],
  })),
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
      path +
      '"' +
      (controller ? ' ng-controller="' + controller + '"' : "") +
      "></div>";
    const dependencies = Object.fromEntries(
      Object.entries(d.dependencies ?? {}).map(([file, expected]) => {
        const partial = readFileSync(resolve(core, "ang", file), "utf8");
        if (createHash("sha256").update(partial).digest("hex") !== expected)
          throw Error("Unsupported core field layout: " + file);
        return ["~/" + file, partial];
      }),
    );
    registrations.push(
      "  " +
        JSON.stringify(path) +
        ": { source: " +
        JSON.stringify(source) +
        (d.dependencies ? ", dependencies: " + JSON.stringify(dependencies) : "") +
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
    registry[path] = {
      module: d.module,
      extension: d.extension,
      id: d.id,
      scriptListHash: scriptListHash(resolve(core, d.dir), d.module),
      scripts,
    };
  }
  const views =
    "// Generated from CiviCRM templates by scripts/compile-dialogs.mjs.\n" +
    'import {createElement as h} from "react";\n' +
    'import {classNames} from "../../scripts/compiler/runtime.js";\n' +
    'import {DialogField, repeatedOptions} from "./fields";\n' +
    'import {ModelSelect} from "../kit/ModelSelect";\n' +
    'import {readKey, TextInput} from "./inputs";\n' +
    'import {angularEqual} from "../angular/equality";\n' +
    'import {PreviewFrame, PreviewTabs, repeatKey} from "./preview";\n' +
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
