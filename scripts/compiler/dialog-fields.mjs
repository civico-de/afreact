import { parseExpression } from "@babel/parser";

const attrsOf = (node) =>
  Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
const childrenOf = (node) =>
  node.childNodes.filter(
    (n) => n.nodeName !== "#comment" && !(n.nodeName === "#text" && !n.value.trim()),
  );

function accepts(attrs, keys) {
  return Object.keys(attrs).every((key) => keys.includes(key));
}

/** Compile the form/id scope only when each field's single control owns its model and label. */
export function renderField(
  node,
  scope,
  dialog,
  { expression, interpolate, modelPath, validLocal },
) {
  const attrs = attrsOf(node);
  const fields = parseExpression(attrs["crm-ui-field"]);
  if (
    node.tagName !== "div" ||
    !accepts(attrs, ["crm-ui-field", "crm-layout"]) ||
    fields.type !== "ObjectExpression" ||
    fields.properties.some(
      (p) =>
        p.type !== "ObjectProperty" ||
        p.computed ||
        p.key.type !== "Identifier" ||
        !["name", "title", "help"].includes(p.key.name),
    )
  )
    throw Error("Unsupported crm-ui-field");
  const settings = Object.fromEntries(fields.properties.map((p) => [p.key.name, p.value]));
  const checkbox = attrs["crm-layout"] === "checkbox";
  const controls = childrenOf(node);
  let ancestor = node.parentNode;
  while (ancestor?.tagName && !Object.hasOwn(attrsOf(ancestor), "crm-ui-id-scope"))
    ancestor = ancestor.parentNode;
  const form = ancestor && attrsOf(ancestor)["ng-form"];
  if (!form || !settings.title || controls.length !== 1 || (attrs["crm-layout"] && !checkbox))
    throw Error("Unsupported field layout or id scope");
  const control = controls[0],
    controlAttrs = attrsOf(control);
  const value = modelPath(controlAttrs["ng-model"] ?? "", dialog);
  const expr = (text) => expression(text, scope, dialog);
  let body;
  if (checkbox) {
    if (
      control.tagName !== "input" ||
      controlAttrs.type !== "checkbox" ||
      !accepts(controlAttrs, ["type", "ng-model"]) ||
      settings.name
    )
      throw Error("Unsupported field checkbox");
    body =
      'id => h("input", {id, type:"checkbox", checked: ' +
      value +
      " === true, onChange: event => {const checked = event.currentTarget.checked; act(() => {" +
      value +
      " = checked})}})";
  } else {
    if (
      control.tagName !== "select" ||
      !accepts(controlAttrs, ["crm-ui-id", "crm-ui-select", "name", "ng-model"]) ||
      !Object.hasOwn(controlAttrs, "crm-ui-select") ||
      !/^[a-zA-Z_]\w*$/.test(controlAttrs.name ?? "") ||
      controlAttrs["crm-ui-id"] !== form + "." + controlAttrs.name ||
      settings.name?.type !== "StringLiteral" ||
      settings.name.value !== controlAttrs["crm-ui-id"]
    )
      throw Error("Unsupported field selection");
    const config = controlAttrs["crm-ui-select"].trim();
    if (config && !/^\{\s*dropdownAutoWidth\s*:\s*true\s*\}$/.test(config))
      throw Error("Unsupported crm-ui-select options");
    const choices = childrenOf(control).map((option) => {
      const optionAttrs = attrsOf(option),
        contents = option.childNodes;
      if (
        option.tagName !== "option" ||
        !accepts(optionAttrs, ["value", "ng-repeat"]) ||
        !Object.hasOwn(optionAttrs, "value") ||
        contents.length !== 1 ||
        contents[0].nodeName !== "#text"
      )
        throw Error("Unsupported select option");
      const choice = (locals) =>
        "{value: " +
        interpolate(optionAttrs.value, locals, dialog) +
        ", label: " +
        interpolate(contents[0].value, locals, dialog) +
        "}";
      if (!Object.hasOwn(optionAttrs, "ng-repeat")) return choice(scope);
      const match = /^(\w+) in (.+)$/.exec(optionAttrs["ng-repeat"]);
      if (!match || !validLocal(match[1], scope) || dialog.names.has(match[1]))
        throw Error("Unsupported option collection");
      return (
        "...repeatedOptions(" +
        expr(match[2]) +
        ").map(" +
        match[1] +
        " => (" +
        choice(new Set([...scope, match[1]])) +
        "))"
      );
    });
    if (!choices.length) throw Error("Missing field choices");
    body =
      "(id, labelId) => h(ModelSelect, {id, labelledBy: labelId, name: " +
      JSON.stringify(controlAttrs.name) +
      ", dropdownAutoWidth: " +
      Boolean(config) +
      ", value: String(" +
      value +
      ' ?? ""), choices: [' +
      choices.join(", ") +
      "], onChange: next => act(() => {" +
      value +
      " = next})})";
  }
  return (
    "h(DialogField, {field: " +
    expr(attrs["crm-ui-field"]) +
    ", checkbox: " +
    checkbox +
    ", control: " +
    body +
    "})"
  );
}
