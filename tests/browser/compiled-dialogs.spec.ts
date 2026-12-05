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
    const dialog = page.locator('[afreact-dialog="~/crmMailing/SaveMsgTemplateDialogCtrl.html"]');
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
    const dialog = page.locator('[afreact-dialog="~/exportui/exportSaveMapping.html"]');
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

interface PreviewScope {
  mailing: { id: number };
  recipients: number;
  outdated: boolean;
  $parent?: PreviewScope;
  previewMailing?: (draft: object, mode: string) => void;
  previewComponent: (title: string, id: string) => void;
  $apply: (fn: () => void) => void;
}
interface PreviewServices {
  crmMailingCache: { put: (key: string, value: unknown) => void };
  crmMailingMgr: { getPreviewContent: () => Promise<unknown> };
  $q: { when: (value: unknown) => Promise<unknown> };
}
declare const angular: {
  element: (el: Element) => {
    scope: () => PreviewScope;
    injector: () => { get: <K extends keyof PreviewServices>(name: K) => PreviewServices[K] };
  };
};
declare const CRM: {
  crmMailing: { headerfooterList: unknown[] };
  afreactDialogs: { templates: Record<string, string> };
};

test("the mailing editor opens the recipient, component and three body previews", async ({
  page,
}) => {
  await page.goto("/civicrm/a/#/mailing/new/traditional");
  await page.waitForURL(/#\/mailing\/\d+$/);
  const draft = Number(page.url().split("/").pop());
  try {
    const row = page.locator(".crm-mailing-recipients-row").first();
    const recipient = row.locator('a[ng-click="previewRecipients()"]');
    await expect(recipient).toHaveText(/No Recipients|~1 recipients/);
    // Supply only synthetic preview data to the installed controllers. The real mail and recipient APIs stay idle.
    await row.evaluate((element) => {
      const host = angular.element(element),
        scope = host.scope(),
        injector = host.injector();
      const model = {
        id: "-1",
        subject: "Fixture subject",
        name: "Fixture component",
        body_html:
          '<h1>Fixture HTML</h1><a href="/afreact-mail-preview-link" target="_blank">Fixture link</a><script>document.documentElement.dataset.previewScript="ran"</script>',
        body_text: "Fixture text",
      };
      CRM.crmMailing.headerfooterList.push(model);
      injector.get("crmMailingMgr").getPreviewContent = () => injector.get("$q").when(model);
      injector
        .get("crmMailingCache")
        .put("mailing-" + scope.mailing.id + "-recipient-list", [
          { "api.contact.getvalue": "Fixture row", "api.email.getvalue": "fixture@example.org" },
        ]);
      scope.$apply(() => {
        scope.recipients = 1;
        scope.outdated = false;
      });
    });
    await row.hover();
    await recipient.click();
    const sample = page.locator('[afreact-dialog="~/crmMailing/PreviewRecipCtrl.html"]');
    await expect(sample.getByRole("cell", { name: "fixture@example.org" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sample).toHaveCount(0);

    const editor = page.locator('[ng-click="saveTemplate(mailing)"]').first();
    await page
      .context()
      .route("**/afreact-mail-preview-link", (route) =>
        route.fulfill({ contentType: "text/html", body: "<title>Preview destination</title>" }),
      );
    for (const variant of ["html", "text", "full", "classicHtml"]) {
      const mode = variant === "classicHtml" ? "html" : variant;
      // Core's combined mode is available through the controller, while its combined button is commented out.
      await editor.evaluate(
        (element, { format, classic }) => {
          if (classic) delete CRM.afreactDialogs.templates["~/crmMailing/PreviewMgr/html.html"];
          let scope: PreviewScope | undefined = angular.element(element).scope();
          while (scope && !scope.previewMailing) scope = scope.$parent;
          if (!scope?.previewMailing) throw Error("No mailing editor controller");
          const editorScope = scope;
          editorScope.$apply(() => {
            editorScope.previewMailing?.(editorScope.mailing, format);
          });
        },
        { format: mode, classic: variant === "classicHtml" },
      );
      const dialog =
        variant === "classicHtml"
          ? page.locator(
              '.ui-dialog:visible [ng-controller="PreviewMailingDialogCtrl"]:not([afreact-dialog])',
            )
          : page.locator('[afreact-dialog="~/crmMailing/PreviewMgr/' + mode + '.html"]');
      await expect(dialog).toBeVisible();
      if (mode === "full") {
        await expect(dialog.getByRole("tab", { name: "HTML" })).toHaveAttribute(
          "aria-selected",
          "true",
        );
        await expect(dialog.locator("iframe")).toHaveAttribute("srcdoc", /Fixture HTML/);
      }
      if (mode !== "text")
        await expect(
          dialog.frameLocator("iframe").getByRole("heading", { name: "Fixture HTML" }),
        ).toBeVisible();
      // deviation:mailing-preview-document
      if (mode === "html") {
        const documentRoot = dialog.frameLocator("iframe").locator("html");
        if (variant === "classicHtml")
          await expect(documentRoot).toHaveAttribute("data-preview-script", "ran");
        else await expect(documentRoot).not.toHaveAttribute("data-preview-script", "ran");
        const [destination] = await Promise.all([
          page.waitForEvent("popup"),
          dialog.frameLocator("iframe").getByRole("link", { name: "Fixture link" }).click(),
        ]);
        try {
          await expect(destination).toHaveTitle("Preview destination");
        } finally {
          await destination.close();
        }
      }
      if (mode === "full") await dialog.getByRole("tab", { name: "Plain Text" }).click();
      if (mode !== "html") await expect(dialog.getByText("Fixture text")).toBeVisible();
      await dialog.locator("..").getByRole("button", { name: /Close/ }).click();
      await expect(dialog).toHaveCount(0);
    }
    const component = page.locator('[ng-controller="PreviewComponentCtrl"]').first();
    await component.evaluate((element) => {
      const scope = angular.element(element).scope();
      scope.$apply(() => {
        scope.previewComponent("Fixture", "-1");
      });
    });
    const details = page.locator('[afreact-dialog="~/crmMailing/PreviewComponentDialogCtrl.html"]');
    await expect(details.getByText("Fixture component")).toBeVisible();
    await details.getByRole("tab", { name: "Plain Text" }).click();
    await expect(details.getByText("Fixture text")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(details).toHaveCount(0);
  } finally {
    await api(page, "Mailing", "delete", { where: [["id", "=", draft]] });
  }
});
