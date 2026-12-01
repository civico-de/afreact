/**
 * Live form rules on both renderers with the same steps: ts() and crmUrl() in text and links,
 * af-if (which drops the values it hid and restores the default on re-show), af-required,
 * af-disabled and a token default.
 */
import { expect, type Page } from "@playwright/test";
import { test } from "./coverage";
import { coreHas } from "../../src/admin/version";
import { api, API_PAGE, AUTH, coreVersion, type Renderer } from "./harness";

const render = (renderer: Renderer, suffix = "") =>
  `/civicrm/afreact/render?name=afformAfreactDemoRules&renderer=${renderer}${suffix}`;

const input = (page: Page, name: string) =>
  page.locator(`.afreact-render af-field[name="${name}"] input`);

/** AngularJS on the Angular page. */
declare const angular: {
  getTestability: (element: Element) => { whenStable: (callback: () => void) => void };
};

/** afField sets a shown field's default in a $timeout; Angular's testability waits for it. */
async function settled(page: Page, renderer: Renderer) {
  if (renderer === "angular")
    await input(page, "job_title").evaluate(
      (element) =>
        new Promise<void>((resolve) => {
          angular.getTestability(element).whenStable(resolve);
        }),
    );
}

interface Observed {
  text: string;
  href: string | null;
  jobTitleShown: boolean[];
  lastNameRequired: boolean[];
  nickName: string[];
  middleNameDisabled: boolean[];
  jobTitleAfterHide: string;
  button: string;
}

async function observe(page: Page, renderer: Renderer): Promise<Observed> {
  await page.goto(render(renderer));
  const first = input(page, "first_name");
  await expect(first).toBeVisible();
  // The token default is calculated once the prefill has landed.
  await expect(input(page, "nick_name")).toHaveValue("Dear ");
  const help = page.locator(".afreact-render p.help");
  const shown = () => input(page, "job_title").isVisible();
  const required = () =>
    input(page, "last_name").evaluate((el) => el instanceof HTMLInputElement && el.required);
  const nick = () => input(page, "nick_name").inputValue();
  const disabled = () => input(page, "middle_name").isDisabled();
  const observed: Observed = {
    text: (await help.innerText()).trim(),
    href: await help.locator("a").getAttribute("href"),
    jobTitleShown: [await shown()],
    lastNameRequired: [await required()],
    nickName: [await nick()],
    middleNameDisabled: [await disabled()],
    jobTitleAfterHide: "",
    button: (await page.locator(".afreact-render button.af-button").innerText()).trim(),
  };
  await first.pressSequentially("ada");
  await expect(input(page, "job_title")).toBeVisible();
  observed.jobTitleShown.push(await shown());
  observed.lastNameRequired.push(await required());
  // The token default follows the typed name a render later.
  await expect(input(page, "nick_name")).toHaveValue(/ada$/);
  observed.nickName.push(await nick());
  await input(page, "job_title").fill("Engineer");
  await first.fill("");
  await expect(input(page, "job_title")).toBeHidden();
  observed.jobTitleShown.push(await shown());
  await first.pressSequentially("lock");
  await expect(input(page, "job_title")).toBeVisible();
  await settled(page, renderer);
  observed.jobTitleAfterHide = await input(page, "job_title").inputValue();
  observed.middleNameDisabled.push(await disabled());
  return observed;
}

test("both renderers apply the form's live rules alike", async ({ page }) => {
  const react = await observe(page, "react");
  const byAngular = await observe(page, "angular");
  expect(react).toEqual(byAngular);
  expect(react).toMatchObject({
    text: "Learn more... Address Settings",
    jobTitleShown: [false, true, false],
    lastNameRequired: [false, true],
    nickName: ["Dear ", "Dear ada"],
    middleNameDisabled: [false, true],
    jobTitleAfterHide: "Staff",
    button: "Save",
  });
  expect(react.href).toContain("civicrm/admin/setting/preferences/address");
});

const RUN = Date.now().toString(36);
const contacts: number[] = [];

test.afterAll(async ({ browser }) => {
  if (!contacts.length) return;
  const context = await browser.newContext({ storageState: AUTH });
  const page = await context.newPage();
  await page.goto(API_PAGE);
  await api(page, "Contact", "delete", { where: [["id", "IN", contacts]], useTrash: false });
  await context.close();
});

/**
 * Before 6.21 core recalculates a token default once the prefill or a typed change touches the
 * fields it refers to, which rewrites the stored value (upstream-bugs.md, "A token default
 * overwrites the loaded value"). React keeps the loaded value, as core does from 6.21 on.
 */
// deviation:token-default-keeps-loaded
test("a loaded record keeps its stored value over the token default", async ({ page }) => {
  const keeps = coreHas(await coreVersion(page), { "6.21": "6.21.alpha1" });
  const [contact] = await api<{ id: number }>(page, "Individual", "create", {
    values: {
      first_name: "Ada",
      last_name: `Rules${RUN}`,
      nick_name: "Stored",
      source: "Afreact demo",
    },
  });
  contacts.push(contact!.id);
  const loaded: Record<Renderer, string> = { react: "", angular: "" };
  const changed: Record<Renderer, string> = { react: "", angular: "" };
  for (const renderer of ["angular", "react"] as const) {
    await page.goto(render(renderer, `#?Individual1=${String(contact!.id)}`));
    await expect(input(page, "first_name")).toHaveValue("Ada");
    await settled(page, renderer);
    loaded[renderer] = await input(page, "nick_name").inputValue();
    await input(page, "first_name").fill("Grace");
    await settled(page, renderer);
    changed[renderer] = await input(page, "nick_name").inputValue();
  }
  expect(loaded).toEqual({ react: "Stored", angular: keeps ? "Stored" : "Dear Ada" });
  expect(changed).toEqual({ react: "Stored", angular: keeps ? "Stored" : "Dear Grace" });
});
