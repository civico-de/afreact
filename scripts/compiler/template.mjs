import { parseExpression } from "@babel/parser";
import { parseFragment } from "parse5";
import { renderField } from "./dialog-fields.mjs";

const identifiers = /^[a-zA-Z_$][\w$]*$/;
const reserved = new Set(["__proto__", "constructor", "prototype"]);
const elements = new Set([
  "section",
  "div",
  "label",
  "select",
  "button",
  "ol",
  "li",
  "span",
  "i",
  "p",
  "a",
  "time",
]);
function validLocal(name, scope) {
  if (
    !identifiers.test(name) ||
    scope.has(name) ||
    reserved.has(name) ||
    ["h", "$index", "$event", "classNames", "String", "event"].includes(name)
  )
    return false;
  try {
    parseExpression("(" + name + ") => 0", { sourceType: "module" });
    return true;
  } catch {
    return false;
  }
}

const ordinary = new Set(["role", "type", "tabindex", "aria-hidden"]);
const attrNames = { tabindex: "tabIndex", datetime: "dateTime" };

function expression(source, scope, dialog) {
  if (dialog && source.trimStart().startsWith("::")) {
    if (scope.size) throw Error("Unsupported one-time binding in a repeated scope");
    const binding = dialog.bindings++;
    return (
      "once(" + binding + ", () => " + expression(source.trimStart().slice(2), scope, dialog) + ")"
    );
  }
  function emit(node) {
    switch (node.type) {
      case "Identifier":
        if (scope.has(node.name)) return node.name;
        if (dialog?.names.has(node.name)) return "scope." + node.name;
        break;
      case "BooleanLiteral":
      case "NumericLiteral":
      case "StringLiteral":
        return JSON.stringify(node.value);
      case "MemberExpression":
        if (
          dialog &&
          node.computed &&
          (node.property.type === "MemberExpression" ||
            (node.property.type === "StringLiteral" && !reserved.has(node.property.value)))
        )
          return "readKey(" + emit(node.object) + ", " + emit(node.property) + ")";
        if (!node.computed && !reserved.has(node.property.name))
          return emit(node.object) + "?." + node.property.name;
        break;
      case "CallExpression":
        if (
          node.callee.type === "MemberExpression" ||
          (dialog && node.callee.type === "Identifier" && dialog.names.has(node.callee.name))
        )
          return emit(node.callee) + "?.(" + node.arguments.map(emit).join(", ") + ")";
        break;
      case "UnaryExpression":
        if (node.operator === "!") return "!(" + emit(node.argument) + ")";
        break;
      case "ConditionalExpression":
        return (
          "(" + emit(node.test) + " ? " + emit(node.consequent) + " : " + emit(node.alternate) + ")"
        );
      case "LogicalExpression":
      case "BinaryExpression":
        if (dialog && node.operator === "==")
          return "angularEqual(" + emit(node.left) + ", " + emit(node.right) + ")";
        if (
          ["&&", "||", "===", "!=="].includes(node.operator) ||
          (dialog && ["<", ">"].includes(node.operator))
        )
          return "(" + emit(node.left) + " " + node.operator + " " + emit(node.right) + ")";
        break;
      case "ArrayExpression":
        return "[" + node.elements.map(emit).join(", ") + "]";
      case "ObjectExpression":
        return (
          "{" +
          node.properties
            .map((p) => {
              if (p.type !== "ObjectProperty" || p.computed)
                throw Error("Unsupported object entry: " + source);
              const key = String(p.key.value ?? p.key.name);
              if (reserved.has(key)) throw Error("Unsupported property: " + key);
              return JSON.stringify(key) + ": " + emit(p.value);
            })
            .join(", ") +
          "}"
        );
    }
    throw Error("Unsupported expression: " + source);
  }
  return emit(parseExpression(source));
}

function interpolate(text, scope, dialog) {
  const values = [];
  let end = 0;
  for (const match of text.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
    if (match.index > end) values.push(JSON.stringify(text.slice(end, match.index)));
    values.push("String(" + expression(match[1], scope, dialog) + ' ?? "")');
    end = match.index + match[0].length;
  }
  if (end < text.length) values.push(JSON.stringify(text.slice(end)));
  return values.length ? "(" + values.join(" + ") + ")" : '""';
}

function modelPath(text, dialog) {
  const keys = text.split(".");
  if (!dialog.names.has(keys[0]) || keys.some((k) => !identifiers.test(k) || reserved.has(k)))
    throw Error("Unsupported dialog model: " + text);
  return "scope." + keys.join(".");
}

function action(text, scope, dialog) {
  const node = parseExpression(text);
  if (node.type !== "AssignmentExpression") return expression(text, scope, dialog);
  if (node.operator !== "=") throw Error("Unsupported dialog action: " + text);
  return (
    modelPath(text.slice(node.left.start, node.left.end), dialog) +
    " = " +
    expression(text.slice(node.right.start, node.right.end), scope, dialog)
  );
}

function render(node, scope, key, dialog) {
  if (node.nodeName === "#text") return interpolate(node.value, scope, dialog);
  if (
    !elements.has(node.tagName) &&
    !(
      dialog &&
      [
        "input",
        "form",
        "em",
        "pre",
        "table",
        "thead",
        "tbody",
        "tr",
        "th",
        "td",
        "iframe",
      ].includes(node.tagName)
    )
  )
    throw Error("Unsupported template element: " + node.nodeName);
  const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]));
  const expr = (text) => expression(text, scope, dialog);
  if (dialog && Object.hasOwn(attrs, "crm-ui-field"))
    return renderField(node, scope, dialog, { expression, interpolate, modelPath, validLocal });
  const fieldGroup =
    dialog &&
    node.tagName === "div" &&
    attrs["crm-ui-id-scope"] === "" &&
    identifiers.test(attrs["ng-form"] ?? "") &&
    !reserved.has(attrs["ng-form"]);
  if (dialog && node.tagName === "iframe") {
    if (!attrs["crm-ui-iframe"] || Object.keys(attrs).length !== 1 || node.childNodes.length)
      throw Error("Unsupported preview iframe");
    return "h(PreviewFrame, {html: " + expr(attrs["crm-ui-iframe"]) + ", title: scope.ts('HTML')})";
  }
  if (dialog && Object.hasOwn(attrs, "crm-ui-tab-set")) {
    if (node.tagName !== "div" || Object.keys(attrs).length !== 1 || attrs["crm-ui-tab-set"])
      throw Error("Unsupported tab set");
    const keys = new Set();
    const tabs = meaningfulNodes(node.childNodes).map((tab) => {
      const props = Object.fromEntries((tab.attrs ?? []).map((a) => [a.name, a.value]));
      if (
        tab.tagName !== "div" ||
        Object.keys(props).length !== 3 ||
        props["crm-ui-tab"] !== "" ||
        !props["crm-title"] ||
        !/^[a-z][\w-]*$/.test(props.id ?? "") ||
        keys.has(props.id)
      )
        throw Error("Unsupported preview tab");
      keys.add(props.id);
      const content = meaningfulNodes(tab.childNodes).map((child) =>
        render(child, scope, undefined, dialog),
      );
      return (
        "{key: " +
        JSON.stringify(props.id) +
        ", label: " +
        expr(props["crm-title"]) +
        ', content: h("div", null, ' +
        content.join(", ") +
        ")}"
      );
    });
    if (!tabs.length) throw Error("Expected preview tabs");
    return "h(PreviewTabs, {tabs: [" + tabs.join(", ") + "]})";
  }
  if (Object.hasOwn(attrs, "ng-repeat") && key === undefined) {
    const match = /^(\w+) in (.+?)(?: track by (.+))?$/.exec(attrs["ng-repeat"]);
    if (
      !match ||
      (!dialog && !match[3]) ||
      !validLocal(match[1], scope) ||
      (dialog &&
        (dialog.names.has(match[1]) ||
          ["scope", "once", "act", "readKey", "repeatKey", "angularEqual"].includes(match[1])))
    )
      throw Error("Unsupported ng-repeat: " + attrs["ng-repeat"]);
    const [, item, collection, track] = match;
    const nested = new Set([...scope, item, "$index"]);
    const itemKey = track ? expression(track, nested, dialog) : "repeatKey(" + item + ")";
    const child = render(node, nested, itemKey, dialog);
    const args = !dialog || /\$index\b/.test(child) ? item + ", $index" : item;
    return "(" + expr(collection) + " ?? []).map((" + args + ") => " + child + ")";
  }
  const props = {};
  if (key !== undefined) props.key = key;
  for (const [name, value] of Object.entries(attrs)) {
    if (
      ["ng-repeat", "ng-if", "ng-bind", "ng-options", "ng-model", "ng-model-options"].includes(name)
    )
      continue;
    if (fieldGroup && ["crm-ui-id-scope", "ng-form"].includes(name)) continue;
    if (dialog && name === "ng-controller" && node === dialog.root && value === dialog.controller)
      continue;
    if (dialog && name === "ng-change" && node.tagName === "input" && attrs["ng-model"]) continue;
    if (dialog && name === "ng-disabled") props.disabled = expr(value);
    else if (dialog && name === "ng-hide") props.hidden = expr(value);
    else if (dialog && name === "ng-click")
      props.onClick = "() => act(() => " + action(value, scope, dialog) + ")";
    else if (dialog && ["for", "id", "name", "value"].includes(name))
      props[name === "for" ? "htmlFor" : name] = interpolate(value, scope, dialog);
    else if (/^ng-attr-(aria-[a-z-]+|datetime)$/.test(name)) {
      const attr = name.slice(8);
      props[attrNames[attr] ?? attr] = interpolate(value, scope, dialog);
    } else if (name === "ng-click")
      props.onClick = "$event => " + expression(value, new Set([...scope, "$event"]));
    else if (name === "ng-href") props.href = interpolate(value, scope, dialog);
    else if (name === "ng-show") props.hidden = "!(" + expr(value) + ")";
    else if (name === "ng-class")
      props.className =
        "classNames([" + interpolate(attrs.class ?? "", scope, dialog) + ", " + expr(value) + "])";
    else if (name === "class") {
      if (!Object.hasOwn(attrs, "ng-class")) props.className = interpolate(value, scope, dialog);
    } else if (ordinary.has(name))
      props[attrNames[name] ?? name] = interpolate(value, scope, dialog);
    else throw Error("Unsupported template attribute: " + name);
  }
  let children;
  let type = JSON.stringify(node.tagName);
  if (dialog && node.tagName === "form") props.onSubmit = "event => event.preventDefault()";
  if (
    dialog &&
    node.tagName === "input" &&
    attrs["ng-model"] &&
    !attrs["ng-options"] &&
    !attrs["ng-model-options"]
  ) {
    const path = modelPath(attrs["ng-model"], dialog);
    const change = attrs["ng-change"] ? "; " + action(attrs["ng-change"], scope, dialog) : "";
    if (attrs.type === "radio" && Object.hasOwn(attrs, "value")) {
      props.checked = "(" + path + " === " + JSON.stringify(attrs.value) + ")";
      props.onChange =
        "event => {const value = event.currentTarget.value; act(() => {" +
        path +
        " = value" +
        change +
        "})}";
    } else if (!attrs.type || attrs.type === "text") {
      type = "TextInput";
      if (Object.hasOwn(dialog.labels, attrs["ng-model"]))
        props["aria-label"] = expr(dialog.labels[attrs["ng-model"]]);
      props.modelValue = path + ' ?? ""';
      props.updateModel = "value => act(() => {" + path + " = value" + change + "})";
    } else throw Error("Unsupported dialog input: " + attrs.type);
    children = [];
  } else if (["ng-options", "ng-model", "ng-model-options"].some((k) => Object.hasOwn(attrs, k))) {
    const match = /^(.+) as (.+) for (\w+) in (.+)$/.exec(attrs["ng-options"] ?? "");
    if (
      node.tagName !== "select" ||
      !match ||
      attrs["ng-model-options"] !== "{getterSetter: true}" ||
      node.childNodes.length
    )
      throw Error("Unsupported select binding");
    const [, value, label, name, collection] = match;
    if (!validLocal(name, scope)) throw Error("Unsupported select option variable");
    const nested = new Set([...scope, name]);
    const v = expression(value, nested),
      model = expr(attrs["ng-model"]);
    props.value = model + "()";
    props.onChange =
      "event => {const " +
      name +
      " = (" +
      expr(collection) +
      ")[event.currentTarget.selectedIndex]; " +
      model +
      "(" +
      v +
      ");}";
    children = [
      "(" +
        expr(collection) +
        ").map(" +
        name +
        ' => h("option", {key: ' +
        v +
        ", value: " +
        v +
        "}, " +
        expression(label, nested) +
        "))",
    ];
  } else {
    if (Object.hasOwn(attrs, "ng-bind") && node.childNodes.length)
      throw Error("ng-bind with children");
    children = Object.hasOwn(attrs, "ng-bind")
      ? [expr(attrs["ng-bind"])]
      : node.childNodes
          .filter(
            (n) =>
              n.nodeName !== "#comment" &&
              !(
                ["table", "thead", "tbody", "tr"].includes(node.tagName) &&
                n.nodeName === "#text" &&
                !n.value.trim()
              ),
          )
          .map((n) => render(n, scope, undefined, dialog));
  }
  const pairs = Object.entries(props).map(([k, v]) => JSON.stringify(k) + ": " + v);
  const element = "h(" + [type, "{" + pairs.join(", ") + "}", ...children].join(", ") + ")";
  return Object.hasOwn(attrs, "ng-if")
    ? "(" + expr(attrs["ng-if"]) + " ? " + element + " : null)"
    : element;
}

function meaningfulNodes(nodes) {
  return nodes.filter(
    (n) => n.nodeName !== "#comment" && !(n.nodeName === "#text" && !n.value.trim()),
  );
}

function templateRoot(source) {
  const fragment = parseFragment(source, {
    onParseError: (e) => {
      throw Error("Invalid template at " + e.startLine + ":" + e.startCol + ": " + e.code);
    },
  });
  const roots = meaningfulNodes(fragment.childNodes);
  if (roots.length !== 1) throw Error("Expected one component root");
  return roots[0];
}

export function compileTemplate(source) {
  return (
    "function view($ctrl) {\n  return " + render(templateRoot(source), new Set(["$ctrl"])) + ";\n}"
  );
}

export function compileDialogTemplate(source, names, labels = {}) {
  const root = templateRoot(source);
  const controller = root.attrs.find((a) => a.name === "ng-controller")?.value;
  if (controller && !identifiers.test(controller)) throw Error("Unsupported dialog controller");
  const dialog = { root, controller, bindings: 0, labels, names: new Set(names) };
  const code = render(root, new Set(), undefined, dialog);
  return {
    controller,
    code:
      "function view(scope" +
      (code.includes("act(") ? ", act" : dialog.bindings ? ", _act" : "") +
      (dialog.bindings ? ", once" : "") +
      ") {\n  return " +
      code +
      ";\n}",
  };
}
