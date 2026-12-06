import { describe, expect, it } from "vitest";
import { pickerPartials } from "./picker-partials.mjs";

const source = `<div ng-controller="MsgTemplateCtrl" class="fixture">
<input crm-mailing-templates type="hidden" name="{{crmMailingBlockTemplates.name}}"
  ng-model="mailing.msg_template_id" crm-ui-id="{{crmMailingBlockTemplates.id}}">
<a title="{{:: ts('Save As') }}" ng-if="checkPerm('edit message templates')" ng-click="saveTemplate(mailing)" class="save" crm-icon="fa-floppy-o"></a></div>`;
const compile = pickerPartials[0].compile;

describe("the CiviMail template block", () => {
  it("compiles the form and command bindings from the template", () => {
    expect(compile(source)).toContain('name="{{crmMailingBlockTemplates.name}}"');
    expect(compile(source)).toContain('picker-permission="edit message templates"');
    expect(compile(source.replace("Save As", "Save a Copy"))).toContain(
      'picker-title="Save a Copy"',
    );
  });
  it.each([
    ['ng-model="mailing.msg_template_id"', 'ng-model="other.id"'],
    ['ng-click="saveTemplate(mailing)"', 'ng-click="saveTemplate(other)"'],
    ["crm-mailing-templates ", 'ng-change="update()" crm-mailing-templates '],
    ["</a>", "Click</a>"],
    ['class="fixture"', 'class="{{changed()}}"'],
    ['class="fixture"', 'class="fixture" class="extra"'],
  ])("rejects an unsupported replacement of %s", (old, next) => {
    expect(() => compile(source.replace(old, next))).toThrow();
  });
});
