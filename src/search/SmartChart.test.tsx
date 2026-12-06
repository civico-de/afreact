import { screen } from "@testing-library/react";
import { renderWithQuery } from "../test/render";
import { layoutProblems, taskDisplays } from "../afform/support";
import { SmartChart } from "./SmartChart";
import { SMART_CHART_TAG } from "./types";

const chart = {
  "#tag": SMART_CHART_TAG,
  "search-name": "Report",
  "display-name": "Chart",
  "api-entity": "OptionValue",
  settings: { columns: [], chart: { type: "bar" }, actions: ["show_table"] },
};
const input = {
  search: "Report",
  display: "Chart",
  formName: "afsearchReport",
  entity: "OptionValue",
  settings: chart.settings,
  readFormFilters: () => ({}),
  ownFilters: {},
};

afterEach(() => {
  delete window.CRM.vars;
});

it("reports an unavailable provider without querying a table in its place", () => {
  window.CRM.vars = {};
  expect(layoutProblems([chart])).toEqual(["Smart Chart is unavailable."]);
  renderWithQuery(<SmartChart {...input} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Smart Chart is unavailable.");
});

it("shows a provider asset error both on the form and in its support report", () => {
  window.CRM.vars = { afreact: { smartChart: { error: "Could not resolve chart assets." } } };
  expect(layoutProblems([chart])).toEqual(["Could not resolve chart assets."]);
  renderWithQuery(<SmartChart {...input} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Could not resolve chart assets.");
});

it("leaves chart settings and actions to the provider and reports missing display metadata", () => {
  window.CRM.vars = {
    afreact: {
      smartChart: {
        bundle: { scripts: [], styles: [] },
        angular: {
          scripts: [],
          styles: [],
          settings: { angular: { modules: [], requires: {}, bundleUrl: "/charts" } },
        },
      },
    },
  };
  expect(layoutProblems([chart])).toEqual([]);
  expect(taskDisplays([chart])).toEqual([]);
  expect(layoutProblems([{ ...chart, settings: undefined }])).toEqual([
    "Smart Chart display settings are unavailable.",
  ]);
  renderWithQuery(<SmartChart {...input} entity={undefined} />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Smart Chart display settings are unavailable.",
  );
});
