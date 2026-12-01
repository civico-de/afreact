/**
 * The similar-contact check of a form whose contact opts into a dedupe rule (core 6.21 and later)
 * on both renderers: typing a known name warns with a link to that contact. A loaded contact is
 * not checked against itself in React; Angular warns about the contact it just loaded.
 */
import { expect, type Browser, type Page } from "@playwright/test";
import { test } from "./coverage";
import { coreHas } from "../../src/coreVersion";
import { api, AUTH, coreVersion, quietApi, type Renderer } from "./harness";

const RUN = Date.now().toString(36);
const FORM = "afformAfreactSimilarProbe";
const FIRST = `Simi${RUN}`;
const LAST = `Lar${RUN}`;
const LAYOUT = `<af-form ctrl="afform">
  <af-entity type="Individual" name="Individual1" label="Individual 1" actions="{create: true, update: true}" security="RBAC" url-autofill="1" contact-dupe-check="Individual.Supervised" />
  <fieldset af-fieldset="Individual1" class="af-container" af-title="Person">
    <af-field name="first_name" />
    <af-field name="last_name" />
  </fieldset>
  <button class="af-button btn btn-primary" ng-click="afform.submit()">Save</button>
</af-form>`;
// Core publishes the check's settings and the ContactDupeCheck behavior from 6.21 (8511fd7e8f).
const SIMILAR = { "6.21": "6.21.alpha1" };
const RENDERERS: Renderer[] = ["react", "angular"];
const render = (renderer: Renderer, hash = "") =>
  `/civicrm/afreact/render?name=${FORM}&renderer=${renderer}${hash}`;

let contactId = 0;

async function adminPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: AUTH });
  return context.newPage();
}

test.beforeAll(async ({ browser }) => {
  const page = await adminPage(browser);
  test.skip(!coreHas(await coreVersion(page), SIMILAR), "core without the similar-contact check");
  const [contact] = await api<{ id: number }>(page, "Contact", "create", {
    values: { contact_type: "Individual", first_name: FIRST, last_name: LAST },
  });
  contactId = contact?.id ?? 0;
  await quietApi(page, "Afform", "create", {
    layoutFormat: "html",
    values: {
      name: FORM,
      type: "form",
      title: `Afreact similar contacts ${RUN}`,
      permission: ["access CiviCRM"],
      confirmation_type: "show_confirmation_message",
      confirmation_message: "Saved.",
      layout: LAYOUT,
    },
  });
  // The Angular module list is cached, so the page would not know the new form.
  await quietApi(page, "System", "flush", {});
  await page.context().close();
});

test.afterAll(async ({ browser }) => {
  const page = await adminPage(browser);
  await quietApi(page, "Contact", "delete", { where: [["last_name", "=", LAST]], useTrash: false });
  await quietApi(page, "Afform", "revert", { where: [["name", "=", FORM]] });
  await page.context().close();
});

const notice = (page: Page) =>
  page
    .locator("#crm-notification-container .ui-notify-message")
    .filter({ hasText: "Similar Contact" });

for (const renderer of RENDERERS) {
  test(`${renderer}: typing a known name warns with a link to the contact`, async ({ browser }) => {
    const page = await adminPage(browser);
    await page.goto(render(renderer));
    const form = page.locator(".afreact-render");
    await form.locator('af-field[name="first_name"] input').fill(FIRST);
    await form.locator('af-field[name="last_name"] input').fill(LAST);
    await expect(notice(page)).toHaveCount(1);
    await expect(notice(page)).toContainText("Similar Contact Found");
    await expect(notice(page).getByRole("link", { name: `${FIRST} ${LAST}` })).toHaveAttribute(
      "href",
      new RegExp(`cid=${contactId}\\b`),
    );
    await page.context().close();
  });
}

test("a loaded contact: React does not look it up, Angular warns about it", async ({ browser }) => {
  for (const renderer of RENDERERS) {
    const page = await adminPage(browser);
    const lookups: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api4/Contact/get")) lookups.push(request.url());
    });
    const lookup =
      renderer === "angular" &&
      page.waitForResponse((response) => response.url().includes("/api4/Contact/get"));
    await page.goto(render(renderer, `#?Individual1=${contactId}`));
    const form = page.locator(".afreact-render");
    await expect(form.locator('af-field[name="first_name"] input')).toHaveValue(FIRST);
    if (lookup) {
      await lookup;
      await expect(notice(page).getByRole("link", { name: `${FIRST} ${LAST}` })).toHaveAttribute(
        "href",
        new RegExp(`cid=${contactId}\\b`),
      );
    } else {
      // deviation:similar-check-skips-loaded
      // Twice the check's half-second pause after the values arrived.
      await page.waitForTimeout(1000);
      expect(lookups).toEqual([]);
      await expect(notice(page)).toHaveCount(0);
    }
    await page.context().close();
  }
});
