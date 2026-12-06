import { parseFragment } from "parse5";

const opts = (language, ratio) =>
  `$ctrl.monacoOptions({language: '${language}', crmHeightPct: ${ratio}})`;
const messageField = (name, language, ratio, label) => ({
  "ng-model": "$ctrl.msgtpl." + name,
  "crm-monaco": opts(language, ratio),
  "crm-monaco-insert-rx": "insert:" + name,
  "ng-disabled": "$ctrl.isDisabled()",
  ...(name === "msg_html" ? { "ng-if": "!$ctrl.isRichText('msg_html')" } : {}),
  label,
});

const hosts = {
  EditContent: [
    messageField("msg_subject", "smarty", 0.15, "Message subject"),
    messageField("msg_html", "html", 0.5, "HTML content"),
    messageField("msg_text", "smarty", 0.5, "Plain text content"),
  ],
  Preview: [
    {
      "ng-model": "$ctrl.preview.html",
      "crm-monaco": opts("html", 0.5),
      "ng-disabled": "true",
      label: "HTML preview",
    },
  ],
  ExpandedEdit: [
    {
      "ng-model": "model.record[model.field]",
      "crm-monaco": "model.monacoOptions",
      "crm-monaco-original": "model.original",
      "crm-monaco-insert-rx": "insert:expanded",
      "ng-if": "!model.isRichText()",
      label: "Expanded message editor",
    },
  ],
};

const openEditor = [
  ["HTML Content", "msg_html", "html"],
  ["Text Content", "msg_text", "smarty"],
].map(
  ([label, field, language]) =>
    `$ctrl.openFull(ts('${label}'), '${field}', {language: '${language}'})`,
);

openEditor.push("$ctrl.openFull(ts('HTML Content'), 'msg_html', {language: 'html'}, true)");

// deviation:message-expanded-readonly
const locked =
  "(model.monacoOptions.afreactIsDisabled ? model.monacoOptions.afreactIsDisabled() : model.monacoOptions.readOnly)";
const expandedControls = [
  ["button", "ng-if", "model.canToggleRichText", "model.canToggleRichText && !" + locked],
  ["input", "ng-show", "!model.isDiff", "!model.isDiff && !" + locked],
  ["div", "ng-if", "model.isRichText()", "model.isRichText() && !" + locked],
  ["div", "ng-if", "!model.isRichText()", "!model.isRichText() || " + locked],
];

function compile(source, fields, view) {
  const remaining = new Set(fields);
  const patches = [];
  const launchers = new Set(view === "EditContent" ? openEditor : []);
  const controls = new Set(view === "ExpandedEdit" ? expandedControls : []);
  function visit(node) {
    for (const control of controls) {
      const [tag, key, value, replacement] = control;
      if (node.tagName === tag && node.attrs.some((a) => a.name === key && a.value === value)) {
        const { startOffset, endOffset } = node.sourceCodeLocation.startTag.attrs[key];
        patches.push([startOffset, endOffset, `${key}="${replacement}"`]);
        controls.delete(control);
      }
    }
    const click = node.attrs?.find(({ name }) => name === "ng-click")?.value;
    if (node.tagName === "button" && launchers.delete(click)) {
      const { startOffset, endOffset } = node.sourceCodeLocation.startTag.attrs["ng-click"];
      const action = click.replace(
        "}",
        ", afreactIsDisabled: $ctrl.isDisabled, readOnly: $ctrl.isDisabled()}",
      );
      patches.push([startOffset, endOffset, `ng-click="${action}"`]);
    }
    if (node.attrs?.some(({ name }) => name === "crm-monaco")) {
      const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
      const field = [...remaining].find((spec) => spec["ng-model"] === attrs["ng-model"]);
      if (
        node.tagName !== "div" ||
        !field ||
        Object.keys(attrs).length !== Object.keys(field).length - 1 ||
        node.childNodes.some((c) => c.nodeName !== "#text" || c.value.trim()) ||
        !Object.entries(attrs).every(([key, value]) => field[key] === value)
      ) {
        throw Error("Unsupported message editor in " + (attrs["ng-model"] ?? "template"));
      }
      remaining.delete(field);
      const loc = node.sourceCodeLocation.startTag;
      let options = attrs["crm-monaco"];
      // Preview has its own controller, with the editor settings specified directly in its template.
      if (view === "Preview") options = options.slice("$ctrl.monacoOptions(".length, -1);
      const replace = (key, text) => {
        const { startOffset, endOffset } = loc.attrs[key];
        patches.push([startOffset, endOffset, text]);
      };
      replace(
        "crm-monaco",
        `afreact-msgadm-monaco="${options}" afreact-editor-label="${field.label}"` +
          (view === "ExpandedEdit" ? ` ng-disabled="${locked}"` : ""),
      );
      if (attrs["crm-monaco-insert-rx"])
        replace("crm-monaco-insert-rx", `afreact-token-event="${attrs["crm-monaco-insert-rx"]}"`);
      if (attrs["crm-monaco-original"])
        replace("crm-monaco-original", `afreact-editor-original="${attrs["crm-monaco-original"]}"`);
    }
    node.childNodes?.forEach(visit);
  }
  visit(parseFragment(source, { sourceCodeLocationInfo: true }));
  if (remaining.size || launchers.size || controls.size) throw Error("Missing message editor");
  for (const [start, end, text] of patches.sort(([a], [b]) => b - a)) {
    source = source.slice(0, start) + text + source.slice(end);
  }
  return source;
}

export const monacoPartials = Object.entries(hosts).map(([name, fields]) => ({
  extension: "message_admin",
  module: "crmMsgadm",
  path: `~/crmMsgadm/${name}.html`,
  file: `ext/message_admin/ang/crmMsgadm/${name}.html`,
  scripts: [
    "ang/crmMsgadm.js",
    "ang/crmMsgadm/Edit.js",
    "ang/crmMsgadm/EditContent.js",
    ...(name === "Preview" ? ["ang/crmMsgadm/Preview.js"] : []),
    ...(name === "ExpandedEdit" ? ["ang/crmMsgadm/GenericCtrl.js"] : []),
  ],
  dialogId: { Preview: "previewMsgDlg", ExpandedEdit: "expandedEditDlg" }[name],
  dependencies: [
    {
      extension: "civicrm",
      module: "crmMonaco",
      scripts: ["ang/crmMonaco.js"],
      dir: "",
    },
  ],
  compile: (source) => compile(source, fields, name),
}));
