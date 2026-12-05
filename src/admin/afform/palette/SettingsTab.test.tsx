import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { mockApi, renderWithQuery } from "../../../test/render";
import { EditorContext, formEntities, type EditorApi } from "../context";
import type { AfformDefinition, EditorMeta } from "../meta";
import { META } from "../testMeta";
import { SettingsTab, settingsProblems } from "./SettingsTab";

let latest: AfformDefinition | undefined;
let replace: (afform: AfformDefinition) => void = () => undefined;
let hide: () => void = () => undefined;

function Harness({ initial, meta = META }: { initial: AfformDefinition; meta?: EditorMeta }) {
  const [afform, setAfform] = useState(initial);
  const [shown, setShown] = useState(true);
  latest = afform;
  replace = setAfform;
  hide = () => {
    setShown(false);
  };
  const api: EditorApi = {
    meta,
    afform,
    entities: formEntities(afform, meta),
    change: (update) => {
      setAfform(update);
    },
    selected: null,
    select: () => undefined,
    addMeta: () => undefined,
    removeEntity: () => undefined,
    saveBlocked: null,
    openDialog: () => undefined,
  };
  return <EditorContext value={api}>{shown && <SettingsTab />}</EditorContext>;
}

describe("SettingsTab", () => {
  beforeEach(() => {
    latest = undefined;
    mockApi({ "Navigation.get": () => [] });
  });

  it("checks the post-submit page by the pattern browsers apply", () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "form",
          title: "Probe",
          layout: [],
          submit_enabled: true,
          confirmation_type: "redirect_to_url",
          redirect: "nonsense",
        }}
      />,
    );
    const redirect = screen.getByTitle(/^Post-Submit Page must be/);
    if (!(redirect instanceof HTMLInputElement))
      throw new Error("The post-submit page is no input.");
    expect(redirect.validity.patternMismatch).toBe(true);
  });

  it("checks a post-submit page and a route by the trimmed text the form takes", async () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "form",
          title: "Probe",
          layout: [],
          submit_enabled: true,
          confirmation_type: "redirect_to_url",
        }}
      />,
    );
    const redirect = screen.getByTitle(/^Post-Submit Page must be/);
    await userEvent.type(redirect, " /thanks ");
    await userEvent.tab();
    expect(latest?.redirect).toBe("/thanks");
    expect(redirect).not.toHaveAttribute("aria-invalid");
    const route = screen.getByTitle('Path must begin with "civicrm/"');
    await userEvent.click(route);
    await userEvent.keyboard("probe ");
    await userEvent.tab();
    expect(latest?.server_route).toBe("civicrm/probe");
    expect(route).not.toHaveAttribute("aria-invalid");
  });

  // deviation:menu-item-title-label
  it("labels the menu item's title apart from the form's", () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "form",
          title: "Probe",
          layout: [],
          server_route: "civicrm/probe",
          navigation: { label: "Probe menu", parent: null, weight: 0 },
        }}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Menu item title" })).toHaveValue("Probe menu");
    // Only the form's own title answers to its name, not the menu item's placeholder.
    expect(screen.getAllByRole("textbox", { name: /^title/i })).toHaveLength(1);
  });

  // deviation:route-paste-replaces-offer
  it("takes a whole path pasted into the offered start of a page route", async () => {
    renderWithQuery(<Harness initial={{ type: "form", title: "Probe", layout: [] }} />);
    const route = screen.getByTitle('Path must begin with "civicrm/"');
    await userEvent.click(route);
    expect(route).toHaveValue("civicrm/");
    await userEvent.paste("civicrm/probe-page");
    expect(route).toHaveValue("civicrm/probe-page");
    await userEvent.clear(route);
    await userEvent.tab();
    await userEvent.click(route);
    await userEvent.keyboard("probe");
    expect(route).toHaveValue("civicrm/probe");
  });

  it("keeps a route typed just before the settings give way to another tab", async () => {
    renderWithQuery(<Harness initial={{ type: "form", title: "Probe", layout: [] }} />);
    const route = screen.getByTitle('Path must begin with "civicrm/"');
    await userEvent.click(route);
    await userEvent.keyboard("probe");
    expect(latest?.server_route).toBeUndefined();
    act(() => {
      hide();
    });
    expect(latest?.server_route).toBe("civicrm/probe");
  });

  // deviation:navigation-weight-negative
  it("takes a negative menu order, as core's own forms store one, and lets it be typed", async () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "form",
          title: "Probe",
          layout: [],
          server_route: "civicrm/probe",
          navigation: { label: "Probe menu", parent: null, weight: -1 },
        }}
      />,
    );
    const order = screen.getByRole("spinbutton", { name: "Order" });
    expect(order).toHaveValue(-1);
    expect(order).toBeValid();
    await userEvent.clear(order);
    expect(order).toHaveValue(null);
    expect(latest?.navigation?.weight).toBe(-1);
    await userEvent.type(order, "-3");
    expect(order).toHaveValue(-3);
    expect(latest?.navigation?.weight).toBe(-3);
  });

  it("shows the order an undo brings back while the order input keeps focus", async () => {
    const initial: AfformDefinition = {
      type: "form",
      title: "Probe",
      layout: [],
      server_route: "civicrm/probe",
      navigation: { label: "Probe menu", parent: null, weight: 2 },
    };
    renderWithQuery(<Harness initial={initial} />);
    const order = screen.getByRole("spinbutton", { name: "Order" });
    await userEvent.type(order, "5");
    expect(order).toHaveValue(25);
    act(() => {
      replace(initial);
    });
    expect(order).toHaveFocus();
    expect(order).toHaveValue(2);
  });

  it("keeps a fraction typed as the order on show and does not store it", async () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "form",
          title: "Probe",
          layout: [],
          server_route: "civicrm/probe",
          navigation: { label: "Probe menu", parent: null, weight: 2 },
        }}
      />,
    );
    const order = screen.getByRole("spinbutton", { name: "Order" });
    await userEvent.clear(order);
    await userEvent.type(order, "1.5");
    expect(order).toHaveValue(1.5);
    // The "1" typed on the way is stored; the fraction is not.
    expect(latest?.navigation?.weight).toBe(1);
  });

  // deviation:submit-limit-invalid-blocks-save
  it("marks a submission limit below 1 or not whole and keeps it from being saved", async () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "form",
          title: "Probe",
          layout: [],
          submit_enabled: true,
          create_submission: true,
        }}
      />,
    );
    const total = screen.getByRole("spinbutton", { name: "Max Submissions (total)" });
    const perUser = screen.getByRole("spinbutton", { name: "Max Submissions (per user)" });
    await userEvent.type(total, "0");
    expect(total).toHaveAttribute("aria-invalid", "true");
    expect(latest && settingsProblems(latest)).toHaveLength(1);
    await userEvent.clear(total);
    await userEvent.type(perUser, "1.5");
    expect(total).not.toHaveAttribute("aria-invalid");
    expect(perUser).toHaveAttribute("aria-invalid", "true");
    expect(latest && settingsProblems(latest)).toHaveLength(1);
    await userEvent.clear(perUser);
    await userEvent.type(perUser, "3");
    expect(perUser).not.toHaveAttribute("aria-invalid");
    expect(latest && settingsProblems(latest)).toEqual([]);
  });

  it("takes a submission limit a form file holds as a numeric string", () => {
    const stored: AfformDefinition = { type: "form", title: "Probe", layout: [] };
    Reflect.set(stored, "submit_limit", "5");
    expect(settingsProblems(stored)).toEqual([]);
    Reflect.set(stored, "submit_limit", "0");
    expect(settingsProblems(stored)).toHaveLength(1);
  });

  it("warns of placement filters stored as a list and replaces them once a filter is chosen", async () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "search",
          title: "Probe",
          layout: [],
          placement: ["contact_summary_tab"],
          placement_filters: ["Individual"],
        }}
      />,
    );
    expect(screen.getByText(/stored placement filters are a list/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("combobox", { name: "Contact Type" }));
    await userEvent.click(await screen.findByRole("option", { name: "Individual" }));
    expect(latest?.placement_filters).toEqual({ contact_type: ["Individual"] });
    expect(screen.queryByText(/stored placement filters are a list/)).not.toBeInTheDocument();
  });

  // deviation:placement-rows-with-filter
  it("shows a filter row only for a placement entity with a filter", () => {
    renderWithQuery(
      <Harness
        initial={{
          type: "search",
          title: "Probe",
          layout: [],
          placement: ["contact_summary_tab", "event_manage_tab"],
        }}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Contact Type" })).toBeInTheDocument();
    expect(screen.queryAllByRole("combobox", { name: "" })).toEqual([]);
  });

  // deviation:locale-setting-label
  it("labels the locale with the locale field's title", () => {
    const meta: EditorMeta = {
      ...META,
      admin: {
        ...META.admin,
        afform_fields: {
          ...META.admin.afform_fields,
          locale: { name: "locale", title: "Language" },
        },
        locales: [{ id: "de_DE", text: "German" }],
      },
    };
    renderWithQuery(<Harness meta={meta} initial={{ type: "form", title: "Probe", layout: [] }} />);
    expect(screen.getByRole("combobox", { name: /^Language/ })).toBeInTheDocument();
  });
});

describe("SettingsTab tags", () => {
  it("waits for the initial shared tag list before creating a tag", async () => {
    let finish!: (
      value: { id: number; name: string; label: string; is_selectable: boolean }[],
    ) => void;
    const pending = new Promise<Parameters<typeof finish>[0]>((done) => {
      finish = done;
    });
    const tags = (id: number, name: string) => ({ id, name, label: name, is_selectable: true });
    const calls = mockApi({
      "Navigation.get": () => [],
      "Tag.get": () => pending,
      "Tag.create": () => [tags(2, "Fresh")],
    });
    renderWithQuery(<Harness initial={{ type: "form", title: "Probe", layout: [] }} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Tags" }));
    await user.type(screen.getByRole("searchbox", { name: "Add tag..." }), "Fresh");
    await user.click(screen.getByRole("button", { name: "Create Tag: Fresh" }));
    expect(calls.filter(({ call }) => call === "Tag.create")).toHaveLength(0);
    await act(async () => {
      finish([tags(1, "Old")]);
      await pending;
    });
    expect(await screen.findByRole("checkbox", { name: "Fresh" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Old" })).not.toBeChecked();
    expect(calls.filter(({ call }) => call === "Tag.get")).toHaveLength(1);
    expect(latest?.tags).toEqual(["Fresh"]);
  });

  it("keeps a failed tag lookup recoverable and does not create before the list loads", async () => {
    let reject!: (reason: Error) => void;
    const initial = new Promise<never[]>((_resolve, fail) => {
      reject = fail;
    });
    let requests = 0;
    const calls = mockApi({
      "Navigation.get": () => [],
      "Tag.get": () =>
        ++requests === 1 ? initial : [{ id: 1, name: "Old", label: "Old", is_selectable: true }],
    });
    renderWithQuery(<Harness initial={{ type: "form", title: "Probe", layout: [] }} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Tags" }));
    await user.type(screen.getByRole("searchbox", { name: "Add tag..." }), "Fresh");
    await user.click(screen.getByRole("button", { name: "Create Tag: Fresh" }));
    reject(new Error("Lookup unavailable"));
    await user.click(await screen.findByRole("button", { name: "Retry" }));
    await user.clear(screen.getByRole("searchbox", { name: "Add tag..." }));
    expect(await screen.findByRole("checkbox", { name: "Old" })).not.toBeChecked();
    expect(calls.some(({ call }) => call === "Tag.create")).toBe(false);
  });

  it("adds a tag created here and keeps a stored name that has no tag record", async () => {
    mockApi({
      "Navigation.get": () => [],
      "Tag.get": () => [{ id: 1, name: "Old", label: "Old", color: null, is_selectable: true }],
      "Tag.create": () => [
        { id: 2, name: "Fresh", label: "Fresh", color: null, is_selectable: true },
      ],
    });
    renderWithQuery(
      <Harness initial={{ type: "form", title: "Probe", layout: [], tags: ["Hand_written"] }} />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Tags" }));
    await user.type(screen.getByRole("searchbox", { name: "Add tag..." }), "Fresh");
    await user.click(screen.getByRole("button", { name: "Create Tag: Fresh" }));
    expect(latest?.tags).toEqual(["Fresh", "Hand_written"]);
    await user.click(await screen.findByRole("checkbox", { name: /Old/ }));
    expect(latest?.tags).toEqual(["Fresh", "Hand_written", "Old"]);
    await user.click(screen.getByRole("checkbox", { name: /Fresh/ }));
    expect(latest?.tags).toEqual(["Hand_written", "Old"]);
  });
});
