import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { test } from "./coverage";
import { api, API_PAGE, coreVersion } from "./harness";

interface Draft {
  msg_template_id: number | string;
  body_html: string;
  body_text: string;
  subject: string;
}
interface PickerScope {
  mailing: Draft;
  loadTemplate: (mailing: Draft, id: number) => PromiseLike<unknown>;
}
declare const angular: { element: (node: Element) => { scope: () => PickerScope } };
declare const CRM: {
  api3: (entity: string, action: string, params: Record<string, unknown>) => PromiseLike<unknown>;
};

test("CiviMail searches and loads a template by keyboard, retains the latest choice, and opens Save As", async ({
  page,
}) => {
  await page.goto(API_PAGE);
  test.skip(
    (await coreVersion(page)) !== "6.20.4",
    "This compiled template targets the 6.20.4 block.",
  );
  const [config] = await api<{ value: boolean }>(page, "Setting", "get", {
    select: ["afreact_production"],
  });
  expect(config).toBeDefined();
  // Keep digits out of the titles so searching by ID cannot match a title.
  const id = randomUUID().replace(/\d/g, (digit) => "ghijklmnop".charAt(Number(digit)));
  const names = [`afreact-picker-${id}-alpha`, `afreact-picker-${id}-beta`];
  const templates: number[] = [];
  let draft = 0;
  try {
    await api(page, "Setting", "set", { values: { afreact_production: true } });
    for (const [index, title] of names.entries()) {
      const [created] = await api<{ id: number }>(page, "MessageTemplate", "create", {
        values: {
          msg_title: title,
          msg_subject: "Picker subject " + String(index),
          msg_text: "Fixture text " + String(index),
          msg_html: "<p>Fixture HTML " + String(index) + "</p>",
          is_active: true,
        },
      });
      if (!created) throw Error("No synthetic template was created.");
      templates.push(created.id);
    }
    await page.goto("/civicrm/a/#/mailing/new/traditional");
    await page.waitForURL(/#\/mailing\/\d+$/);
    draft = Number(page.url().split("/").pop());
    const row = page.locator("[afreact-mailing-picker]").first();
    const picker = row.getByRole("combobox", { name: "Template" });
    await expect(picker).toBeVisible();
    await row.evaluate((node, ids) => {
      // ck-allow-api3 -- Restrict CiviMail's getlist to the two fixtures, including an empty search on focus.
      const api3 = CRM.api3;
      CRM.api3 = function (entity, action, params) {
        if (entity === "MessageTemplate" && action === "getlist") {
          const filters =
            typeof params.params === "object" && params.params !== null ? params.params : {};
          params = {
            ...params,
            params: { ...filters, id: "id" in filters ? filters.id : { IN: ids } },
          };
        }
        return api3.call(CRM, entity, action, params);
      };
      const scope = angular.element(node).scope();
      const load = scope.loadTemplate;
      scope.loadTemplate = async function (mailing, chosen) {
        const response = await load.call(scope, mailing, chosen);
        if (chosen === ids[0]) {
          await new Promise<void>((done) => {
            node.addEventListener(
              "afreact-release-template",
              () => {
                done();
              },
              { once: true },
            );
            node.setAttribute("data-fixture-waiting", "1");
          });
        }
        return response;
      };
    }, templates);
    const select = async (label: string, input = label) => {
      await picker.fill(input);
      await expect(row.getByRole("option", { name: label })).toBeVisible();
      await picker.press("Enter");
    };
    await select(names[0]!, String(templates[0]));
    await expect(row).toHaveAttribute("data-fixture-waiting", "1");
    const save = row.getByRole("button", { name: "Save As" });
    await expect(save).toBeDisabled();
    await select(names[1]!);
    await expect(picker).toHaveValue(names[1]!);
    await row.dispatchEvent("afreact-release-template");
    await expect
      .poll(() =>
        row.evaluate((node, selected) => {
          const m = angular.element(node).scope().mailing;
          return (
            Number(m.msg_template_id) === selected &&
            m.subject === "Picker subject 1" &&
            m.body_text === "Fixture text 1" &&
            m.body_html === "<p>Fixture HTML 1</p>"
          );
        }, templates[1]),
      )
      .toBe(true);
    await expect(row.getByRole("alert")).toHaveCount(0);
    await row.hover();
    await save.click();
    const dialog = page.locator('[afreact-dialog="~/crmMailing/SaveMsgTemplateDialogCtrl.html"]');
    await expect(dialog.locator("#saveopt-mode-update")).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await row.evaluate((node) => {
      node.removeAttribute("data-fixture-waiting");
    });
    await select(names[0]!);
    await expect(row).toHaveAttribute("data-fixture-waiting", "1");
    const subject = page.locator('input[name="subject"]:visible').first();
    await subject.fill("Typed while the template was loading");
    await row.dispatchEvent("afreact-release-template");
    await expect(row.getByRole("alert")).toContainText("Your edits were kept");
    await expect(subject).toHaveValue("Typed while the template was loading");
    await expect(picker).toHaveValue(names[1]!);
    await expect(save).toBeEnabled();
  } finally {
    if (draft) await api(page, "Mailing", "delete", { where: [["id", "=", draft]] });
    if (templates.length)
      await api(page, "MessageTemplate", "delete", { where: [["id", "IN", templates]] });
    if (config) await api(page, "Setting", "set", { values: { afreact_production: config.value } });
  }
});
