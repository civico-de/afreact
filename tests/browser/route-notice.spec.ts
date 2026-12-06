import { expect } from "@playwright/test";
import { test } from "./coverage";
import { quietApi } from "./harness";

test("the normal form page follows the same route values and conditions as Angular", async ({
  page,
}) => {
  const name = "afformAfreactRouteNotice" + Date.now();
  const path = "/civicrm/afreact/test-route-notice-" + name;
  const [config] = await quietApi<{ value: boolean }>(page, "Setting", "get", {
    select: ["afreact_production"],
  });
  if (!config) throw new Error("Missing renderer setting.");
  const [created] = await quietApi(page, "Afform", "create", {
    layoutFormat: "html",
    values: {
      name,
      title: "Route notice",
      type: "form",
      server_route: path.slice(1),
      permission: ["access CiviCRM"],
      layout: `<af-form ctrl="afform">
        <p id="route-value">[{{ routeParams.event }}]</p>
        <p ng-if="routeParams.event">Has event</p>
        <p ng-if="routeParams.event == '1'">Loose one</p>
        <p ng-if="routeParams.event === '1'">Strict one</p>
        <p ng-if="'a,b' == routeParams.event">Loose list</p>
      </af-form>`,
    },
  });
  expect(created).toBeDefined();
  try {
    if (!config.value)
      await quietApi(page, "Setting", "set", { values: { afreact_production: true } });
    for (const url of [`/civicrm/afreact/render?name=${name}&renderer=angular`, path]) {
      await page.goto(url + "#?event");
      if (url === path) await expect(page.locator(`afreact-form[name="${name}"]`)).toHaveCount(1);
      const value = page.locator("#route-value");
      await expect(value, url === path ? "normal React page" : "Angular reference").toHaveText(
        "[true]",
      );
      await expect(page.getByText("Has event", { exact: true })).toBeVisible();
      await expect(page.getByText("Loose one", { exact: true })).toBeVisible();
      await expect(page.getByText("Strict one", { exact: true })).toHaveCount(0);
      await page.evaluate(() => {
        window.location.hash = "?event=";
      });
      await expect(value).toHaveText("[]");
      await expect(page.getByText("Has event", { exact: true })).toHaveCount(0);
      await page.evaluate(() => {
        window.location.hash = "?event=a&event=b#section";
      });
      await expect(value).toHaveText('[["a","b"]]');
      await expect(page.getByText("Loose list", { exact: true })).toBeVisible();
    }
  } finally {
    await quietApi(page, "Afform", "revert", { where: [["name", "=", name]] });
    if (!config.value)
      await quietApi(page, "Setting", "set", { values: { afreact_production: config.value } });
  }
});
