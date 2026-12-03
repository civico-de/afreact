import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { apiError, mockApi, renderWithQuery } from "../test/render";
import { AfreactSupport, checkedOptions, shownAt, takenOver } from "./AfreactSupport";
import { listedForms } from "./listed";

const forms = [
  {
    name: "afformPlaced",
    title: "Placed",
    "type:label": "Submission Form",
    server_route: "civicrm/placed",
    placement: ["contact_summary_tab"],
    "placement:label": ["Contact Summary Tab"],
  },
  {
    name: "afsearchGaps",
    title: null,
    "type:label": "Search Form",
    server_route: null,
    placement: null,
    "placement:label": null,
  },
  {
    name: "afformBroken",
    title: "Broken",
    "type:label": "Submission Form",
    server_route: null,
    placement: [],
    "placement:label": [],
  },
];
const layouts: Record<string, unknown[]> = {
  afformPlaced: [{ "#tag": "div", "#children": [{ "#text": "fine" }] }],
  afsearchGaps: [
    { "#tag": "crm-search-display-map" },
    { "#tag": "crm-search-display-map" },
    {
      "#tag": "crm-search-display-table",
      "search-name": "Contacts",
      "display-name": "Mine",
      filters: "{contact_id: options.contact_id}",
      settings: { columns: [] },
    },
  ],
};

function renderReport(listed: string[], held?: Promise<void>) {
  const calls = mockApi({
    "Afform.get": () => forms,
    "Afreact.getForm": async ({ name }) => {
      if (name === "afformPlaced") await held;
      const layout = layouts[String(name)];
      if (!layout) throw apiError("Form broke");
      return [{ name, title: null, type: "form", layout }];
    },
  });
  renderWithQuery(<AfreactSupport listed={listed} settings="/civicrm/admin/setting/afreact" />);
  return calls;
}

const row = (name: string) => screen.getByRole("row", { name: new RegExp(name) });

describe("AfreactSupport", () => {
  it("lists every form but blocks with what React cannot show, from one check per form", async () => {
    const calls = renderReport(["afformPlaced"]);
    expect(
      await screen.findByText(
        "Checked 3 forms: 1 with parts not yet in React, 0 needing Angular code, 2 shown nowhere by core, 1 not loaded.",
      ),
    ).toHaveAttribute("role", "status");
    expect(calls[0]?.params.where).toEqual([["type", "!=", "block"]]);
    expect(calls.filter(({ call }) => call === "Afreact.getForm")).toHaveLength(3);

    const placed = within(row("afformPlaced")).getAllByRole("cell");
    expect(placed.map((cell) => cell.textContent)).toEqual([
      "Submission Form",
      "civicrm/placed, Contact Summary Tab",
      "React",
      "Nothing",
      "React · Angular",
    ]);
    expect(within(row("afformPlaced")).getByRole("link", { name: "Angular" })).toHaveAttribute(
      "href",
      "/civicrm/afreact/render",
    );
    const gaps = within(row("afsearchGaps"));
    expect(gaps.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "<crm-search-display-map>",
      "display filters from options outside a placement",
    ]);
    expect(gaps.getByText("Not yet in React")).toBeInTheDocument();
    // deviation:display-filters-outside-placement
    expect(
      gaps.getByText("Shown as meant only where placed, which gives it its arguments"),
    ).toBeInTheDocument();
    expect(within(row("afsearchGaps")).getAllByRole("cell")[1]).toHaveTextContent("Nowhere");
    expect(within(row("afformBroken")).getByText("Form broke")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose the forms React renders" })).toHaveAttribute(
      "href",
      "/civicrm/admin/setting/afreact",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("saves every form without problems; a listed form missing or failed to load keeps its state", async () => {
    const user = userEvent.setup();
    const calls = mockApi({
      "Afform.get": () => forms,
      "Afreact.getForm": ({ name }) => {
        const layout = layouts[String(name)];
        if (!layout) throw apiError("Form broke");
        return [{ name, title: null, type: "form", layout }];
      },
      "Setting.set": () => [],
    });
    renderWithQuery(
      <AfreactSupport
        listed={["afsearchGaps", "afformBroken", "afformGone"]}
        settings="/settings"
      />,
    );
    const button = await screen.findByRole("button", {
      name: "Render every supported form with React",
    });
    expect(
      screen.getByText("Lists 1 more forms and drops 1 with parts React cannot show."),
    ).toHaveAttribute("role", "status");
    expect(within(row("afformPlaced")).getAllByRole("cell")[2]).toHaveTextContent("Angular");
    await user.click(button);
    const outcome = await screen.findByText("The settings list every supported form.");
    expect(calls.find(({ call }) => call === "Setting.set")?.params).toEqual({
      values: { afreact_forms: ["afformPlaced", "afformBroken", "afformGone"] },
    });
    expect(within(row("afformPlaced")).getAllByRole("cell")[2]).toHaveTextContent("React");
    expect(button).toBeDisabled();
    expect(outcome).toHaveFocus();
  });

  // ADR 0012
  it("says which forms only React shows as meant, without keeping React from them", async () => {
    const own = JSON.stringify([["[Individual1.0.Phone.@.phone_type_id]", "=", 2]]);
    const field = (name: string, required: boolean) => ({
      "#tag": "af-field",
      name,
      defn: {
        name,
        label: name,
        input_type: "Text",
        data_type: "String",
        required,
      },
    });
    const calls = mockApi({
      "Afform.get": () => [forms[0]],
      "Afreact.getForm": ({ name }) => [
        {
          name,
          title: null,
          type: "form",
          layout: [
            {
              "#tag": "fieldset",
              "af-fieldset": "Individual1",
              "#children": [
                {
                  "#tag": "div",
                  "af-join": "Phone",
                  "af-repeat": "Add",
                  "#children": [
                    {
                      "#tag": "div",
                      "afreact-if": own,
                      "#children": [field("phone", true)],
                    },
                    { ...field("phone_ext", false), "afreact-required": own },
                  ],
                },
              ],
            },
          ],
        },
      ],
      "Setting.set": () => [],
    });
    renderWithQuery(<AfreactSupport listed={[]} settings="/settings" />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Render every supported form with React",
      }),
    );
    expect(calls.find(({ call }) => call === "Setting.set")?.params).toEqual({
      values: { afreact_forms: ["afformPlaced"] },
    });
    const placed = within(row("afformPlaced"));
    expect(placed.getByText("Shown as meant only by React")).toBeInTheDocument();
    expect(placed.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Uses afreact-if, afreact-required or afreact-disabled, which only React reads",
      "phone is required by core, also where afreact-if hides it",
    ]);
  });

  it("reports a failed save and keeps the listed state", async () => {
    const user = userEvent.setup();
    mockApi({
      "Afform.get": () => forms,
      "Afreact.getForm": ({ name }) => {
        const layout = layouts[String(name)] ?? [];
        return [{ name, title: null, type: "form", layout }];
      },
      "Setting.set": () => {
        throw apiError("No write");
      },
    });
    renderWithQuery(<AfreactSupport listed={[]} settings="/settings" />);
    await user.click(
      await screen.findByRole("button", {
        name: "Render every supported form with React",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("No write");
    expect(
      screen.getByText("Lists 2 more forms and drops 0 with parts React cannot show."),
    ).toHaveFocus();
    expect(within(row("afformPlaced")).getAllByRole("cell")[2]).toHaveTextContent("Angular");
  });

  it("shows progress while forms are checked", async () => {
    let release = () => {};
    renderReport(
      [],
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    expect(await screen.findByRole("table")).toHaveAttribute("aria-busy", "true");
    expect(await screen.findByRole("progressbar", { name: "Checking forms" })).toHaveAttribute(
      "value",
      "2",
    );
    expect(within(row("afformPlaced")).getByText("Checking…")).toBeInTheDocument();
    release();
    await screen.findByText(/^Checked 3 forms/);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "false");
  });

  it("names listed forms that no longer exist", async () => {
    renderReport(["afformPlaced", "afformGone"]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Listed in the settings but not found: afformGone",
    );
  });

  it("names the tasks of a display that React cannot run, from the server's task list", async () => {
    const table = (display: string, settings: Record<string, unknown>) => ({
      "#tag": "crm-search-display-table",
      "search-name": "Contacts",
      "display-name": display,
      settings: { columns: [], ...settings },
    });
    const layout = [
      { "#tag": "div", "#children": [table("All", { actions: true })] },
      table("Plain", {}),
      table("Linked", {
        columns: [{ type: "links", links: [{ task: "enable" }] }],
      }),
    ];
    const tasks = [
      {
        name: "enable",
        title: "Enable",
        number: "> 0",
        apiBatch: { action: "update" },
      },
      {
        name: "download",
        title: "Download",
        number: ">= 0",
        uiDialog: { templateUrl: "~/x.html" },
      },
    ];
    const calls = mockApi({
      "Afform.get": () => [forms[1]],
      "Afreact.getForm": ({ name }) => [{ name, title: null, type: "search", layout }],
      "SearchDisplay.getSearchTasks": () =>
        Object.assign(tasks, {
          editable: {
            entityInfo: {
              name: "Contact",
              title: "C",
              title_plural: "Cs",
              primary_key: ["id"],
            },
          },
        }),
    });
    renderWithQuery(<AfreactSupport listed={[]} settings="/s" />);
    await screen.findByText(/^Checked 1 forms: 0 with parts not yet in React, 1 needing Angular/);
    expect(
      within(row("afsearchGaps")).getByText(
        "Uses Angular code, which only the Angular application runs",
      ),
    ).toBeInTheDocument();
    expect(within(row("afsearchGaps")).getByRole("listitem")).toHaveTextContent(
      "task download (Angular dialog ~/x.html)",
    );
    expect(
      calls
        .filter(({ call }) => call === "SearchDisplay.getSearchTasks")
        .map(({ params }) => params),
    ).toEqual([
      { savedSearch: "Contacts", display: "All" },
      { savedSearch: "Contacts", display: "Linked" },
    ]);
  });

  it("reports a failed form list", async () => {
    mockApi({
      "Afform.get": () => {
        throw apiError("No access");
      },
    });
    renderWithQuery(<AfreactSupport listed={[]} settings="/s" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No access");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("toggles production mode via Setting.set and updates rendered-by status", async () => {
    const user = userEvent.setup();
    const calls = mockApi({
      "Afform.get": () => forms,
      "Afreact.getForm": ({ name }) => {
        const layout = layouts[String(name)];
        if (!layout) throw apiError("Form broke");
        return [{ name, title: null, type: "form", layout }];
      },
      "Setting.set": () => [],
    });
    renderWithQuery(<AfreactSupport listed={[]} settings="/s" />);
    await screen.findByText(/Checked 3 forms/);
    expect(within(row("afformPlaced")).getAllByRole("cell")[2]).toHaveTextContent("Angular");

    const toggle = screen.getByRole("checkbox", {
      name: "Render all supported forms and builders with React automatically",
    });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    expect(calls.find(({ call }) => call === "Setting.set")?.params).toEqual({
      values: { afreact_production: true },
    });
    expect(toggle).toBeChecked();
    expect(within(row("afformPlaced")).getAllByRole("cell")[2]).toHaveTextContent("React");
    expect(
      screen.queryByRole("button", { name: "Render every supported form with React" }),
    ).toBeNull();
  });
});

describe("shownAt", () => {
  it("lists the page route before the placements", () => {
    const [placed] = forms;
    if (!placed) throw new Error("fixture");
    expect(shownAt(placed)).toEqual(["civicrm/placed", "Contact Summary Tab"]);
    expect(shownAt({ ...placed, server_route: null, "placement:label": null })).toEqual([]);
  });
});

describe("checkedOptions and takenOver", () => {
  const [placed] = forms;
  if (!placed) throw new Error("fixture");
  const dashlet = {
    ...placed,
    server_route: null,
    placement: ["dashboard_dashlet"],
  };

  it("checks a form core shows somewhere with options, one shown nowhere without", () => {
    expect(checkedOptions({ ...placed, server_route: null })).toEqual({});
    expect(checkedOptions(placed)).toEqual({});
    expect(checkedOptions(dashlet)).toEqual({});
    expect(checkedOptions({ ...placed, server_route: null, placement: [] })).toBeUndefined();
  });

  it("takes over a form's page, inline placements and dashlet", () => {
    expect(takenOver(placed)).toBe(true);
    expect(takenOver({ ...placed, server_route: null })).toBe(true);
    expect(takenOver(dashlet)).toBe(true);
    expect(takenOver({ ...placed, server_route: null, placement: [] })).toBe(false);
  });
});

describe("listedForms", () => {
  it("reads the setting's JSON list and rejects anything else", () => {
    expect(listedForms('["a","b"]')).toEqual(["a", "b"]);
    expect(() => listedForms('{"a":1}')).toThrow("JSON list of form names");
    expect(() => listedForms("[1]")).toThrow("JSON list of form names");
  });
});
