import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { globSync } from "node:fs";

// The JS patterns in each 6.20 Angular module declaration, before site hooks and change sets.
const patterns = {
  crmMailing: ["ang/crmMailing.js", "ang/crmMailing/*.js"],
  crmMsgadm: ["ang/crmMsgadm.js", "ang/crmMsgadm/*.js", "ang/crmMsgadm/*/*.js"],
  crmMonaco: ["ang/crmMonaco.js", "bower_components/monaco-editor/min/vs/loader.js"],
  exportui: ["ang/exportui/*.js", "ang/exportui/*/*.js"],
};

export function scriptListHash(root, module) {
  // Core sorts paths after expanding the module's globs. Explicit vendor paths also exist in packaged installs.
  const paths = patterns[module].flatMap((pattern) =>
    pattern.includes("*") ? globSync(pattern, { cwd: root }) : [pattern],
  );
  const ordered = [...new Set(paths)].sort((left, right) =>
    Buffer.compare(Buffer.from(left), Buffer.from(right)),
  );
  return createHash("sha256").update(ordered.join("\n")).digest("hex");
}
