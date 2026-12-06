import { expect } from "@playwright/test";
import { test } from "./coverage";
import { isRecord, quietApi } from "./harness";

test("Smart Chart shares a React form's filters with a native SearchKit table", async ({
  page,
}) => {
  test.slow();
  const installed = await quietApi(page, "Extension", "get", {
    select: ["id"],
    where: [
      ["key", "=", "smartchart"],
      ["status", "=", "installed"],
    ],
  });
  test.skip(!installed.length, "Requires the optional Smart Chart extension.");
  const suffix = Date.now().toString(36);
  const search = "Afreact_Chart_Options_" + suffix;
  const form = "afsearchAfreactOptions" + suffix;
  const group = "afreact_options_" + suffix;
  const path = "civicrm/afreact-options-" + suffix;
  const columns = [
    { type: "field", key: "name", label: "Option" },
    { type: "field", key: "amount", label: "Count" },
  ];
  try {
    await quietApi(page, "OptionGroup", "create", { values: { name: group, title: group } });
    await quietApi(page, "OptionValue", "save", {
      records: ["Alpha", "Beta"].map((name, i) => ({
        name,
        label: name,
        value: i + 1,
        "option_group_id.name": group,
      })),
    });
    await quietApi(page, "SavedSearch", "create", {
      values: {
        name: search,
        label: search,
        api_entity: "OptionValue",
        api_params: {
          version: 4,
          select: ["name", "COUNT(id) AS amount"],
          groupBy: ["name"],
          where: [["option_group_id.name", "=", group]],
        },
      },
    });
    await quietApi(page, "SearchDisplay", "save", {
      records: [
        {
          name: "Chart",
          label: "Chart",
          "saved_search_id.name": search,
          type: "smart-chart",
          settings: {
            schemaVersion: 1,
            sourceFingerprint: null,
            chart: { type: "bar", suggestedBy: null },
            encoding: {
              x: {
                keyField: "name",
                labelField: "name",
                label: "Option",
                semanticType: "categorical",
              },
              y: [
                {
                  field: "amount",
                  label: "Count",
                  aggregate: "COUNT",
                  unitFamily: "count",
                  dataType: "Integer",
                },
              ],
              series: null,
              tooltip: [],
            },
            presentation: { legend: "auto", renderer: "auto", height: 300 },
            interaction: [],
            limit: 5000,
            sort: [["name", "ASC"]],
            pager: false,
            columns,
          },
        },
        {
          name: "Table",
          label: "Table",
          "saved_search_id.name": search,
          type: "table",
          settings: { columns, limit: 10 },
        },
      ],
    });
    const [automatic] = await quietApi<{ settings: object }>(page, "SearchDisplay", "get", {
      select: ["settings"],
      where: [
        ["saved_search_id.name", "=", search],
        ["name", "=", "Chart"],
      ],
    });
    if (!automatic) throw new Error("Missing synthetic chart display");
    await quietApi(page, "SearchDisplay", "create", {
      values: {
        name: "Manual",
        label: "Manual",
        type: "smart-chart",
        "saved_search_id.name": search,
        settings: { ...automatic.settings, button: "Run chart" },
      },
    });
    await quietApi(page, "Afform", "create", {
      values: {
        name: form,
        title: form,
        type: "search",
        server_route: path,
        permission: ["administer CiviCRM"],
        layout:
          '<div af-fieldset=""><af-field name="name"></af-field>' +
          `<crm-search-display-table search-name="${search}" display-name="Table"></crm-search-display-table>` +
          `<crm-search-display-smart-chart search-name="${search}" display-name="Chart"></crm-search-display-smart-chart>` +
          `<crm-search-display-smart-chart search-name="${search}" display-name="Manual"></crm-search-display-smart-chart></div>`,
      },
    });
    const requestedForms = new Set<unknown>();
    page.on("request", (request) => {
      if (!new URL(request.url()).pathname.includes("/civicrm/ajax/api4")) return;
      const calls: unknown = JSON.parse(
        new URLSearchParams(request.postData() ?? "").get("calls") ?? "{}",
      );
      if (!isRecord(calls)) return;
      for (const call of Object.values(calls)) {
        if (!Array.isArray(call) || call[0] !== "SearchDisplay" || call[1] !== "run") continue;
        const params: unknown = call[2];
        if (
          isRecord(params) &&
          params.savedSearch === search &&
          ["Manual", "Chart"].includes(String(params.display))
        ) {
          requestedForms.add(params.afform);
        }
      }
    });
    const [production] = await quietApi<{ value: boolean }>(page, "Setting", "get", {
      select: ["afreact_production"],
    });
    if (!production) throw new Error("Cannot read the production mode setting.");
    await page.goto(
      production.value ? "/" + path : `/civicrm/afreact/render?name=${form}&renderer=react`,
    );
    const react = page.locator(`afreact-form[name="${form}"]`);
    const chart = react
      .locator("crm-search-display-smart-chart")
      .first()
      .locator(".crm-smartchart");
    const manual = react
      .locator("crm-search-display-smart-chart")
      .nth(1)
      .locator(".crm-smartchart");
    const table = react.locator(".crm-search-display-table");
    await expect(table.getByText("Alpha", { exact: true })).toBeVisible();
    await expect(chart).toHaveClass(/crm-smartchart--ready/, { timeout: 20000 });
    await chart.getByRole("button", { name: "Show data table" }).click();
    const rows = chart.locator(".crm-smartchart__table tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText("Beta");
    const input = react.locator('af-field[name="name"] input');
    const run = react.getByRole("button", { name: "Run chart" });
    await expect(run).toBeVisible();
    await expect(manual).not.toHaveClass(/crm-smartchart--ready/);
    await input.fill("Alpha");
    await run.click();
    await expect(manual).toHaveClass(/crm-smartchart--ready/);
    await manual.getByRole("button", { name: "Show data table" }).click();
    await expect(manual.locator("tbody tr")).toHaveCount(1);
    await expect(manual.locator("tbody tr")).toContainText("Alpha");
    await expect(table.getByText("Beta", { exact: true })).toHaveCount(0);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Alpha");
    await input.fill("NoMatchingOption");
    await expect(chart).toHaveClass(/crm-smartchart--empty/);
    await expect(manual.locator("tbody tr")).toContainText("Alpha");
    await run.click();
    await expect(manual).toHaveClass(/crm-smartchart--empty/);
    await page.route(/\/civicrm\/ajax\/api4(?:[/?]|$)/, async (route) => {
      const request = route.request();
      const calls = new URLSearchParams(request.postData() ?? "").get("calls") ?? "";
      if (calls.includes('"Chart"') && calls.includes('"SearchDisplay"')) {
        await route.fulfill({ status: 503, body: "Synthetic search failure" });
      } else {
        await route.continue();
      }
    });
    await input.fill("");
    await expect(chart.getByRole("alert")).toBeVisible();
    await expect(table.getByText("Beta", { exact: true })).toBeVisible();
    await page.unrouteAll();
    await input.fill("Beta");
    await expect(chart).toHaveClass(/crm-smartchart--ready/);
    const disposed = await react.evaluate((host) => {
      const canvas = host.querySelector("[data-smartchart-canvas]");
      if (!canvas?.getAttribute("_echarts_instance_"))
        throw new Error("Smart Chart has no ECharts instance");
      host.remove();
      // ECharts.dispose() clears the instance id on the original canvas.
      return canvas.getAttribute("_echarts_instance_") === "";
    });
    expect(disposed).toBe(true);
    expect([...requestedForms]).toEqual([form]);
  } finally {
    await quietApi(page, "Afform", "revert", { where: [["name", "=", form]] });
    await quietApi(page, "SavedSearch", "delete", { where: [["name", "=", search]] });
    await quietApi(page, "OptionGroup", "delete", { where: [["name", "=", group]] });
  }
});
