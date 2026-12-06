import { expect } from "@playwright/test";
import { test } from "./coverage";
import { api, coreVersion, setSetting } from "./harness";

interface FormScope {
  $ctrl: { msgtpl: { msg_subject: string }; disabled: boolean; savedMain: { msg_html: string } };
  $apply(fn: () => void): void;
  $broadcast(event: string, value: string): void;
}
declare const angular: {
  element(el: Element): { scope(): FormScope; isolateScope(): FormScope };
};

test("the message editor synchronizes new template fields, tokens, fullscreen edits and read-only state", async ({
  page,
  browser,
}) => {
  test.skip((await coreVersion(page)) !== "6.20.4", "Compiled for 6.20.4.");
  const [setting] = await api<{ value: boolean }>(page, "Setting", "get", {
    select: ["afreact_production"],
  });
  if (!setting) throw Error("Missing renderer setting");
  const changeSetting = !Number(setting.value);
  if (changeSetting) await setSetting(browser, "afreact_production", true);
  try {
    await page.goto("/civicrm/admin/messageTemplates/edit#/edit");
    const component = page.locator("crm-msgadm-edit-content");
    const subject = component.locator('[afreact-editor-label="Message subject"]');
    const editable = subject.getByRole("textbox").first();
    await expect(editable).toBeVisible();
    await editable.focus();
    await page.keyboard.type("Draft fixture");
    const getSubject = () =>
      component.evaluate((el) => angular.element(el).isolateScope().$ctrl.msgtpl.msg_subject);
    await expect.poll(getSubject).toBe("Draft fixture");
    await subject.evaluate((el) => {
      angular.element(el).scope().$broadcast("insert:msg_subject", "{fixture}");
    });
    await expect.poll(getSubject).toBe("Draft fixture{fixture}");
    await component.evaluate((el) => {
      const scope = angular.element(el).isolateScope();
      scope.$apply(() => {
        scope.$ctrl.msgtpl.msg_subject = "Updated by form";
      });
    });
    await expect(subject.locator(".view-line").first()).toHaveText("Updated by form", {
      useInnerText: true,
    });
    await component.evaluate((el) => {
      const scope = angular.element(el).isolateScope();
      scope.$apply(() => {
        scope.$ctrl.disabled = true;
      });
    });
    await editable.focus();
    await page.keyboard.type("ignored");
    expect(await getSubject()).toBe("Updated by form");
    await component.evaluate((el) => {
      const scope = angular.element(el).isolateScope();
      scope.$apply(() => {
        scope.$ctrl.disabled = false;
      });
    });

    await component.getByTitle("Switch to raw HTML").click();
    const html = component.locator('[afreact-editor-label="HTML content"]');
    await expect(html.getByRole("textbox").first()).toBeVisible();
    await component.getByRole("button", { name: "Open large editor" }).first().click();
    const expanded = page.locator('[afreact-editor-label="Expanded message editor"]');
    const fullInput = expanded.getByRole("textbox").first();
    await expect(fullInput).toBeVisible();
    await fullInput.focus();
    await page.keyboard.insertText("<b>Template fixture</b>");
    await page
      .locator('[crm-dialog="expandedEditDlg"]')
      .getByRole("button", { name: "Close" })
      .click();
    await expect(expanded).toHaveCount(0);
    await expect(html.locator(".view-line").first()).toContainText("<b>Template fixture</b>");
    // deviation:message-expanded-readonly
    const dialog = page.locator('[crm-dialog="expandedEditDlg"]');
    const lock = (value: boolean) =>
      component.evaluate((el, disabled) => {
        const scope = angular.element(el).isolateScope();
        scope.$apply(() => {
          scope.$ctrl.disabled = disabled;
        });
      }, value);
    await component.getByTitle("Switch to rich text").click();
    await lock(true);
    await component.getByTitle("Open large editor").first().click();
    await expect(fullInput).toBeVisible();
    await expect(dialog.locator("textarea[crm-ui-richtext]")).toHaveCount(0);
    await expect(dialog.getByTitle("Switch to raw HTML")).toHaveCount(0);
    await fullInput.focus();
    await page.keyboard.type("ignored");
    await expect(expanded.locator(".view-lines")).not.toContainText("ignored");
    await lock(false);
    await expect(dialog.locator("textarea[crm-ui-richtext]")).toHaveCount(1);
    await dialog.getByTitle("Switch to raw HTML").click();
    await expect(fullInput).toBeVisible();
    await lock(true);
    await fullInput.focus();
    await page.keyboard.type("ignored");
    await expect(expanded.locator(".view-lines")).not.toContainText("ignored");
    await expect(dialog.getByTitle("Switch to rich text")).toHaveCount(0);
    await lock(false);
    await dialog.getByTitle("Switch to rich text").click();
    await expect(dialog.locator("textarea[crm-ui-richtext]")).toHaveCount(1);
    await lock(true);
    await expect(dialog.locator("textarea[crm-ui-richtext]")).toHaveCount(0);
    await expect(fullInput).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await lock(false);
    await component.evaluate((el) => {
      const scope = angular.element(el).isolateScope();
      scope.$apply(() => {
        scope.$ctrl.savedMain = { msg_html: "<b>Saved fixture</b>" };
      });
    });
    await component.getByTitle("Show diff").click();
    await expect(expanded.locator(".monaco-diff-editor")).toBeVisible();
    await page
      .locator('[crm-dialog="expandedEditDlg"]')
      .getByRole("button", { name: "Close" })
      .click();
    await component.getByTitle("Open preview").first().click();
    const preview = page.locator('[crm-dialog="previewMsgDlg"]');
    await preview
      .locator('select[ng-model="$ctrl.formatId"]')
      .selectOption({ label: "HTML (Raw)" });
    const raw = preview.locator('[afreact-editor-label="HTML preview"]');
    await expect(raw.getByRole("textbox").first()).toBeVisible();
    await expect(raw.locator(".view-line").first()).toContainText("Template fixture");
    await raw.getByRole("textbox").first().focus();
    await page.keyboard.type("ignored");
    await expect(raw.locator(".view-lines")).not.toContainText("ignored");
    await preview.getByRole("button", { name: "Close" }).click();
  } finally {
    if (changeSetting) await setSetting(browser, "afreact_production", setting.value);
  }
});
