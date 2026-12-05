import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { test } from "./coverage";
import { api, API_PAGE, AUTH, coreVersion, setSetting } from "./harness";

let original: unknown;
let enabled = false;

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage({ storageState: AUTH });
  try {
    test.skip(
      (await coreVersion(page)) !== "6.20.4",
      "These compiled dialog inputs ship in 6.20.4.",
    );
  } finally {
    await page.close();
  }
  original = await setSetting(browser, "afreact_production", true);
  enabled = true;
});

test.afterAll(async ({ browser }) => {
  if (enabled) await setSetting(browser, "afreact_production", original);
});

test("CiviMail saves a draft's template and offers to update it on the next open", async ({
  page,
}) => {
  const title = "afreact-dialog-" + randomUUID();
  await page.goto("/civicrm/a/#/mailing/new/traditional");
  await page.waitForURL(/#\/mailing\/\d+$/);
  const draft = Number(page.url().split("/").pop());
  try {
    const row = page.locator(".crm-mailing-templates-row").first();
    const choose = row.locator('a[ng-click="saveTemplate(mailing)"]');
    await row.hover();
    await choose.click();
    const dialog = page.locator('[afreact-dialog="saveTemplateDialog"]');
    await expect(dialog.locator("#saveopt-mode-add")).toBeChecked();
    // deviation:mailing-template-name-label
    await dialog.getByRole("textbox", { name: "Save as:" }).fill("  " + title + "  ");
    const buttons = page.locator(".ui-dialog-buttonset button");
    await buttons.filter({ hasText: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    const matches = await api(page, "MessageTemplate", "get", {
      select: ["id"],
      where: [["msg_title", "=", title]],
    });
    expect(matches).toHaveLength(1);
    await row.hover();
    await choose.click();
    await expect(dialog.locator("#saveopt-mode-update")).toBeChecked();
    await buttons.filter({ hasText: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await api(page, "Mailing", "delete", { where: [["id", "=", draft]] });
    await api(page, "MessageTemplate", "delete", { where: [["msg_title", "=", title]] });
  }
});

test("the export wizard saves and reopens its selected field mapping", async ({ page }) => {
  const title = "afreact-export-" + randomUUID();
  await page.goto(API_PAGE);
  const [fixture] = await api<{ id: number }>(page, "Individual", "create", {
    values: { first_name: "Fixture", last_name: title },
  });
  if (!fixture) throw Error("No synthetic export contact");
  try {
    const tasks = await api<{ name: string; crmPopup?: { data: string } }>(
      page,
      "SearchDisplay",
      "getSearchTasks",
      {
        savedSearch: { api_entity: "Contact" },
        display: { type: "table", settings: { actions: true } },
      },
    );
    const data = tasks.find((t) => t.name === "export")?.crmPopup?.data;
    const key = /qfKey: '([^']+)'/.exec(data ?? "")?.[1];
    if (!key) throw Error("No standalone export action for Contact");
    await page.goto(
      "/civicrm/export/standalone?" +
        new URLSearchParams({
          reset: "1",
          entity: "Contact",
          id: String(fixture.id),
          qfKey: key,
        }).toString(),
    );
    await page.locator('input[name="exportOption"][value="2"]').check();
    await page
      .getByRole("button", { name: /Continue/ })
      .last()
      .click();
    await page.locator("crm-export-ui tfoot .select2-container").click();
    const fields = page.locator("#select2-drop .select2-result-selectable .select2-result-label");
    await page.locator("#select2-drop .select2-input").fill("Contact ID");
    await fields
      .filter({ hasText: /^Contact ID$/ })
      .first()
      .click();
    const choose = page.locator("crm-export-ui").getByRole("button", { name: "Save Fields" });
    await choose.click();
    const dialog = page.locator('[afreact-dialog="exportSaveMapping"]');
    const name = dialog.locator("#export_save_mapping_name");
    const save = dialog.getByRole("button", { name: "Save Fields" });
    await expect(save).toBeDisabled();
    await name.fill(title);
    await save.click();
    await expect(dialog).toHaveCount(0);
    expect(
      await api(page, "Mapping", "get", { select: ["id"], where: [["name", "=", title]] }),
    ).toHaveLength(1);
    await choose.click();
    await expect(name).toHaveValue(title);
    await dialog.locator('input[type="radio"][value="0"]').check();
    await expect(save).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  } finally {
    await api(page, "Mapping", "delete", { where: [["name", "=", title]] });
    await api(page, "Contact", "delete", { where: [["id", "=", fixture.id]], useTrash: false });
  }
});
