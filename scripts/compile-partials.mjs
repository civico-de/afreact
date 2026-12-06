import { scriptListHash } from "./compiler/module-scripts.mjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { pickerPartials } from "./compiler/picker-partials.mjs";
import { monacoPartials } from "./compiler/monaco-partials.mjs";

function scriptInputs(core, { extension, module, scripts, dir }) {
  const root = dir ?? (extension === "civicrm" ? "" : "ext/" + extension);
  return {
    extension,
    module,
    scriptListHash: scriptListHash(resolve(core, root), module),
    scripts: Object.fromEntries(
      scripts.map((file) => [
        file,
        createHash("sha256")
          .update(readFileSync(resolve(core, root, file)))
          .digest("hex"),
      ]),
    ),
  };
}

export function buildPartials(core) {
  const registry = {};
  const views = {};
  for (const spec of [...pickerPartials, ...monacoPartials]) {
    const source = readFileSync(resolve(core, spec.file), "utf8");
    const replacement = spec.compile(source);
    if (!replacement || replacement === source || Object.hasOwn(views, spec.path)) {
      throw Error("No unique compiled replacement for " + spec.path);
    }
    registry[spec.path] = scriptInputs(core, spec);
    if (spec.dialogId) registry[spec.path].dialogId = spec.dialogId;
    if (spec.dependencies?.length) {
      registry[spec.path].dependencies = spec.dependencies.map((input) =>
        scriptInputs(core, input),
      );
    }
    views[spec.path] = { source, replacement };
  }
  return [
    ["../resources/partials.json", JSON.stringify(registry, null, 2) + "\n"],
    ["../src/partials/views.gen.json", JSON.stringify(views, null, 2) + "\n"],
  ];
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [core, option] = process.argv.slice(2);
  if (!core || (option && option !== "--check"))
    throw Error("Usage: node scripts/compile-partials.mjs CORE_DIRECTORY [--check]");
  for (const [file, contents] of buildPartials(core)) {
    const path = new URL(file, import.meta.url);
    if (option === "--check") {
      if (readFileSync(path, "utf8") !== contents) throw Error("Stale compiled partial: " + file);
    } else writeFileSync(path, contents);
  }
}
