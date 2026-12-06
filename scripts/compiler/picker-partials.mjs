import { parseFragment } from "parse5";
import { parseExpression } from "@babel/parser";

const dir = "ang/crmMailing/";
const path = "~/crmMailing/BlockTemplates.html";

function elements(node) {
  return node.childNodes.filter((child) => child.nodeName !== "#text" || child.value.trim());
}

function attributes(node, tag, keys) {
  if (node?.tagName !== tag || !node.attrs) throw Error("Expected picker " + tag);
  const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
  if (Object.keys(attrs).sort().join(" ") !== keys.split(" ").sort().join(" "))
    throw Error("Unsupported attributes on picker " + tag);
  return attrs;
}

/** Fixed controller calls and plain property bindings owned by the CiviMail block and directive. */
function compile(source) {
  const [row, ...extra] = elements(
    parseFragment(source, {
      onParseError(error) {
        throw Error("Invalid picker markup: " + error.code);
      },
    }),
  );
  const root = attributes(row, "div", "ng-controller class");
  const [select, save, ...other] = elements(row);
  const input = attributes(select, "input", "type crm-mailing-templates ng-model crm-ui-id name");
  const link = attributes(save, "a", "crm-icon ng-if ng-click class title");
  if (
    extra.length ||
    other.length ||
    elements(save).length ||
    input.type !== "hidden" ||
    input["crm-mailing-templates"] !== "" ||
    root["ng-controller"] !== "MsgTemplateCtrl"
  )
    throw Error("Unsupported mailing template block");
  const binding = parseExpression(input["ng-model"]);
  if (
    binding.type !== "MemberExpression" ||
    binding.computed ||
    binding.object.name !== "mailing" ||
    binding.property.name !== "msg_template_id" ||
    input["crm-ui-id"] !== "{{crmMailingBlockTemplates.id}}" ||
    input.name !== "{{crmMailingBlockTemplates.name}}"
  )
    throw Error("Unsupported mailing model binding");
  const permission = parseExpression(link["ng-if"]);
  const action = parseExpression(link["ng-click"]);
  const translated = /^\{\{::\s*(.*?)\s*\}\}$/.exec(link.title);
  const title = parseExpression(translated?.[1] ?? "");
  if (
    !call(permission, "checkPerm", "StringLiteral") ||
    !call(action, "saveTemplate", "Identifier") ||
    action.arguments[0].name !== "mailing" ||
    !call(title, "ts", "StringLiteral")
  )
    throw Error("Unsupported picker action");
  if (
    [
      root.class,
      link.class,
      link["crm-icon"],
      permission.arguments[0].value,
      title.arguments[0].value,
    ].some((value) => value.includes("{{"))
  )
    throw Error("Unsupported interpolation in picker metadata");
  const values = {
    class: root.class,
    "ng-controller": root["ng-controller"],
    "afreact-mailing-picker": "",
    name: input.name,
    "ng-model": input["ng-model"],
    "picker-permission": permission.arguments[0].value,
    "picker-title": title.arguments[0].value,
    "picker-icon": link["crm-icon"],
    "picker-button-class": link.class,
  };
  return (
    "<div " +
    Object.entries(values)
      .map(
        ([key, value]) =>
          key +
          '="' +
          value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;") +
          '"',
      )
      .join(" ") +
    "></div>"
  );
}

function call(node, name, argumentType) {
  return (
    node.type === "CallExpression" &&
    node.callee.type === "Identifier" &&
    node.callee.name === name &&
    node.arguments.length === 1 &&
    node.arguments[0].type === argumentType
  );
}

export const pickerPartials = [
  {
    extension: "civi_mail",
    module: "crmMailing",
    path,
    file: "ext/civi_mail/" + dir + "BlockTemplates.html",
    scripts: ["BlockTemplates.js", "MsgTemplateCtrl.js", "Templates.js", "services.js"].map(
      (file) => dir + file,
    ),
    compile,
  },
];
