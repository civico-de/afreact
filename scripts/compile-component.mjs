import process from "node:process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "@babel/parser";
import { compileTemplate } from "./compiler/template.mjs";

const sha = (data) => createHash("sha256").update(data).digest("hex");
const builtins = new Set(["crmApi4", "$q", "$element", "$timeout"]);
const customTag = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;

// A scope adapter can implement only the service calls that the compiled source actually uses.
function checkAdapterCalls(fn, dependencies, prelude) {
  if (fn.params.length !== dependencies.length || fn.params.some((p) => p.type !== "Identifier"))
    throw Error("Unsupported injection parameters");
  const parameters = new Map(fn.params.map((p, i) => [p.name, dependencies[i]]));
  function inspect(node, parent, grandparent, checkingParameters) {
    if (!node || typeof node !== "object") return;
    if (
      (node.type === "Identifier" && node.name === "angular") ||
      (node.type === "MemberExpression" && node.computed && node.property?.value === "angular")
    )
      throw Error("AngularJS runtime access in a compiled definition");
    if (
      checkingParameters &&
      node.type === "Identifier" &&
      builtins.has(parameters.get(node.name))
    ) {
      const service = parameters.get(node.name);
      const directCall = parent?.type === "CallExpression" && parent.callee === node;
      const member = parent?.type === "MemberExpression" && parent.object === node;
      const supported =
        (service === "$q" &&
          member &&
          !parent.computed &&
          parent.property.name === "when" &&
          grandparent?.callee === parent &&
          grandparent.arguments.length === 1) ||
        (service === "$element" && member && parent.computed && parent.property.value === 0) ||
        (service === "$timeout" &&
          directCall &&
          parent.arguments.length >= 1 &&
          parent.arguments.length <= 2 &&
          grandparent?.type === "ExpressionStatement") ||
        (service === "crmApi4" &&
          directCall &&
          parent.arguments.length >= 2 &&
          parent.arguments.length <= 3);
      if (!supported)
        throw Error("Unsupported use of " + service + " at line " + node.loc.start.line);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value))
        value.forEach((child) => inspect(child, node, parent, checkingParameters));
      else if (value?.type) inspect(value, node, parent, checkingParameters);
    }
  }
  prelude.forEach((node) => inspect(node, null, null, false));
  inspect(fn.body, null, null, true);
}

function replaceFile(file, content) {
  const temp = join(dirname(file), "." + basename(file) + "." + randomUUID());
  try {
    writeFileSync(temp, content, { flag: "wx" });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function registration(source, moduleName, component, template) {
  const script = parse(source).program.body;
  const call = script[0]?.expression;
  const wrapper = call?.callee;
  if (
    script.length !== 1 ||
    call?.type !== "CallExpression" ||
    wrapper?.type !== "FunctionExpression" ||
    wrapper.params.map((p) => p.name).join() !== "angular,CRM" ||
    call.arguments.map((p) => p.name).join() !== "angular,CRM"
  )
    throw Error("Unsupported AngularJS module wrapper");
  const body = wrapper.body.body;
  const node = body.at(-1)?.expression;
  const moduleCall = node?.callee?.object;
  if (
    node?.type !== "CallExpression" ||
    moduleCall?.type !== "CallExpression" ||
    moduleCall.callee.object?.name !== "angular" ||
    moduleCall.callee.property.name !== "module" ||
    moduleCall.arguments[0]?.value !== moduleName ||
    node.arguments.length !== 2 ||
    body.slice(0, -1).some((n) => !["FunctionDeclaration", "VariableDeclaration"].includes(n.type))
  )
    throw Error("Unsupported AngularJS registration");
  if (moduleCall.arguments.length > 1) {
    const deps = moduleCall.arguments[1];
    if (
      moduleCall.arguments.length !== 2 ||
      deps.type !== "CallExpression" ||
      deps.callee.object?.name !== "CRM" ||
      deps.callee.property.name !== "angRequires" ||
      deps.arguments.length !== 1 ||
      deps.arguments[0]?.value !== moduleName
    )
      throw Error("Unsupported module dependency declaration");
  }
  const kind = node.callee.property.name,
    name = node.arguments[0].value;
  let decl = node.arguments[1];
  if (kind === "component" && decl.type === "ObjectExpression" && name === component) {
    const props = Object.fromEntries(decl.properties.map((p) => [p.key?.name, p.value]));
    if (
      Object.keys(props).sort().join() !== "controller,templateUrl" ||
      props.templateUrl?.value !== template
    )
      throw Error("Unsupported component options: " + name);
    decl = props.controller;
  } else if (kind !== "factory" || !/^[a-zA-Z_$][\w$]*$/.test(name))
    throw Error("Unsupported registration: " + name);
  if (
    decl.type !== "ArrayExpression" ||
    decl.elements.at(-1)?.type !== "FunctionExpression" ||
    !decl.elements.slice(0, -1).every((d) => d?.type === "StringLiteral")
  )
    throw Error("Expected an explicitly injected function: " + name);
  const dependencies = decl.elements.slice(0, -1).map((d) => d.value);
  checkAdapterCalls(decl.elements.at(-1), dependencies, body.slice(0, -1));
  const prelude = body
    .slice(0, -1)
    .map((n) => source.slice(n.start, n.end))
    .join("\n");
  return {
    kind,
    name,
    dependencies,
    code: "function () {\n" + prelude + "\nreturn " + source.slice(decl.start, decl.end) + ";\n}",
  };
}

export function buildComponent(root, manifestPath, check = false) {
  const base = realpathSync(root);
  function local(file) {
    if (
      typeof file !== "string" ||
      file.includes("\\") ||
      file.split("/").some((part) => !part || part === ".." || part === ".")
    )
      throw Error("Invalid extension resource path: " + file);
    const path = resolve(base, file);
    const resolved = existsSync(path)
      ? realpathSync(path)
      : join(realpathSync(dirname(path)), basename(path));
    const rel = relative(base, resolved);
    if (!rel || rel === ".." || rel.startsWith(".." + sep))
      throw Error("Resource outside extension: " + file);
    return path;
  }
  const manifestFile = local(manifestPath);
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  const { tag, element, entry, scripts, template } = manifest;
  const match = /^~\/([A-Za-z][A-Za-z0-9_]*)\/(.+\.html)$/.exec(template);
  if (
    !match ||
    !customTag.test(tag) ||
    !customTag.test(element) ||
    tag === element ||
    !entry.endsWith(".js") ||
    !Array.isArray(scripts) ||
    !scripts.length ||
    scripts.includes(entry) ||
    new Set(scripts).size !== scripts.length
  )
    throw Error("Invalid compiled component manifest");
  const component = tag.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
  const html = readFileSync(local("ang/" + match[1] + "/" + match[2]), "utf8");
  const files = {},
    all = [];
  for (const file of scripts) {
    const source = readFileSync(local(file), "utf8");
    files[file] = sha(source);
    all.push(registration(source, match[1], component, template));
  }
  const controllers = all.filter((r) => r.kind === "component");
  const services = all.filter((r) => r.kind === "factory");
  if (
    controllers.length !== 1 ||
    new Set(services.map((r) => r.name)).size !== services.length ||
    services.some((r) => builtins.has(r.name))
  )
    throw Error("Expected one component and unique services");
  function checkDependencies(owner, parents) {
    if (parents.includes(owner)) throw Error("Circular service dependency: " + owner.name);
    for (const dep of owner.dependencies) {
      if (builtins.has(dep)) continue;
      const service = services.find((r) => r.name === dep);
      if (!service) throw Error("Unsupported injected service: " + dep);
      checkDependencies(service, [...parents, owner]);
    }
  }
  all.forEach((r) => checkDependencies(r, []));
  const banner = "// Generated by afreact/scripts/compile-component.mjs for " + tag + ".";
  const module = [
    banner,
    'import {createElement as h} from "afreact/react.js";',
    'import {createRoot} from "afreact/react-dom-client.js";',
    'import {flushSync} from "afreact/react-dom.js";',
    'import {api4} from "afreact/kit.js";',
    "const factories = {" +
      services.map((r) => JSON.stringify(r.name) + ": " + r.code).join(",\n") +
      "};",
    "const createController = " + controllers[0].code + ";",
    compileTemplate(html),
    readFileSync(resolve(import.meta.dirname, "compiler/runtime.js"), "utf8"),
    "registerComponent(" +
      JSON.stringify(element) +
      ", {createRoot, flushSync, api4, factories, createController, view});\n",
  ].join("\n\n");
  parse(module, { sourceType: "module" });
  files[entry] = sha(module);
  const updated = JSON.stringify({ ...manifest, files, templateHash: sha(html) }, null, 2) + "\n";
  const output = local(entry);
  if (
    lstatSync(output, { throwIfNoEntry: false })?.isSymbolicLink() ||
    lstatSync(manifestFile).isSymbolicLink()
  )
    throw Error("Refusing to replace a symlink");
  if (existsSync(output) && !readFileSync(output, "utf8").startsWith(banner + "\n"))
    throw Error("Refusing to overwrite an existing source file: " + entry);
  if (check) {
    if (
      !existsSync(output) ||
      readFileSync(output, "utf8") !== module ||
      readFileSync(manifestFile, "utf8") !== updated
    )
      throw Error("Stale compiled component: " + tag);
  } else {
    replaceFile(output, module);
    replaceFile(manifestFile, updated);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag !== undefined && flag !== "--check") || file.startsWith(sep))
    throw Error(
      "From the extension root: node compile-component.mjs <relative-manifest.json> [--check]",
    );
  buildComponent(process.cwd(), file, flag === "--check");
}
