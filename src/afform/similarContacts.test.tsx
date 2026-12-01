import { act, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockApi, renderWithQuery } from "../test/render";
import { AfreactForm } from "./AfreactForm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EntityDeclaration } from "./model";
import {
  similarCheck,
  similarMessage,
  similarWhere,
  useSimilarContacts,
  type SimilarContactSettings,
} from "./similarContacts";
import type { EntityItem, LayoutNode } from "./types";

const SETTINGS: SimilarContactSettings = {
  checkSimilarContacts: true,
  checkSimilarMinLength: 3,
  dedupeRuleFields: { IndividualSupervised: ["first_name", "last_name", "email"] },
};
const PERSON: EntityDeclaration = {
  type: "Individual",
  data: {},
  actions: { create: true, update: true },
  dupeCheckRule: "IndividualSupervised",
};
const ITEM: EntityItem = {
  fields: { first_name: "Ada", last_name: "Lo", phone: "123" },
  joins: { Email: [{ email: "ada@example.org" }] },
};

describe("similarCheck", () => {
  it("takes the rule's fields the item holds, the email from its first Email join", () => {
    expect(similarCheck(SETTINGS, PERSON, ITEM)).toEqual({
      contactType: "Individual",
      values: { first_name: "Ada", last_name: "Lo", email: "ada@example.org" },
    });
  });

  it("does not apply without the setting, without a rule or to a loaded record", () => {
    expect(similarCheck({ checkSimilarContacts: false }, PERSON, ITEM)).toBeNull();
    expect(similarCheck(undefined, PERSON, ITEM)).toBeNull();
    expect(similarCheck(SETTINGS, { ...PERSON, dupeCheckRule: undefined }, ITEM)).toBeNull();
    // deviation:similar-check-skips-loaded
    expect(similarCheck(SETTINGS, PERSON, { fields: { ...ITEM.fields, id: 7 } })).toBeNull();
  });

  it("reads the contact type of a Contact entity from its preset data", () => {
    const contact = { ...PERSON, type: "Contact", data: { contact_type: "Organization" } };
    expect(similarCheck(SETTINGS, contact, ITEM)?.contactType).toBe("Organization");
    expect(similarCheck(SETTINGS, { ...contact, data: {} }, ITEM)?.contactType).toBe("");
  });
});

describe("similarWhere", () => {
  it("looks up values of the minimum length as prefixes, within the contact type", () => {
    const check = {
      contactType: "Individual",
      values: { first_name: "Ada", last_name: "Lo", email: "ada@" },
    };
    expect(similarWhere(check, 3)).toEqual([
      ["first_name", "LIKE", "Ada%"],
      ["email_primary.email", "LIKE", "ada@%"],
      ["contact_type", "=", "Individual"],
    ]);
    expect(similarWhere({ contactType: "Individual", values: { last_name: "Lo" } }, 3)).toEqual([]);
  });
});

describe("similarMessage", () => {
  it("links each contact and escapes names and emails", () => {
    const html = similarMessage([
      { id: 4, display_name: "<b>Ada</b>", "email_primary.email": "a&b@example.org" },
      { id: 5, display_name: "Bea", "email_primary.email": null },
    ]);
    expect(html).toContain(
      '<a href="/civicrm/contact/view">&lt;b&gt;Ada&lt;/b&gt;</a> a&amp;b@example.org',
    );
    expect(html).toContain('<a href="/civicrm/contact/view">Bea</a></li>');
  });
});

describe("useSimilarContacts", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("looks up half a second after the last change and replaces its notification", async () => {
    const closing = vi.fn();
    vi.mocked(window.CRM.alert).mockReturnValue({ close: closing });
    vi.mocked(window.CRM.api4).mockResolvedValue([{ id: 4, display_name: "Ada Lo" }]);
    const { rerender } = renderHook(
      ({ item }: { item: EntityItem }) => {
        useSimilarContacts(SETTINGS, PERSON, item);
      },
      { initialProps: { item: { fields: { first_name: "Ad" } } } },
    );
    rerender({ item: { fields: { first_name: "Ada" } } });
    await act(() => vi.advanceTimersByTimeAsync(499));
    expect(window.CRM.api4).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(window.CRM.api4).toHaveBeenCalledOnce();
    expect(vi.mocked(window.CRM.api4).mock.calls[0]?.[2]).toMatchObject({
      where: [
        ["first_name", "LIKE", "Ada%"],
        ["contact_type", "=", "Individual"],
      ],
      limit: 10,
    });
    expect(window.CRM.alert).toHaveBeenCalledWith(
      expect.any(String),
      "Similar Contact Found",
      "alert",
      {
        expires: false,
      },
    );

    rerender({ item: { fields: { first_name: "Ad" } } });
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(closing).toHaveBeenCalledOnce();
    expect(window.CRM.api4).toHaveBeenCalledOnce();
  });

  it("closes its notification when the fieldset loads an existing contact", async () => {
    const closing = vi.fn();
    vi.mocked(window.CRM.alert).mockReturnValue({ close: closing });
    vi.mocked(window.CRM.api4).mockResolvedValue([{ id: 4, display_name: "Ada Lo" }]);
    const { rerender } = renderHook<void, { item: EntityItem }>(
      ({ item }) => {
        useSimilarContacts(SETTINGS, PERSON, item);
      },
      { initialProps: { item: { fields: { first_name: "Ada" } } } },
    );
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(window.CRM.alert).toHaveBeenCalledOnce();
    rerender({ item: { fields: { id: 4, first_name: "Ada" } } });
    expect(closing).toHaveBeenCalledOnce();
  });
});

const textField = (name: string, label: string): LayoutNode => ({
  "#tag": "af-field",
  name,
  defn: { name, label, input_type: "Text", data_type: "String" },
});

const fieldset = (entity: string, children: LayoutNode[], repeat = false): LayoutNode => ({
  "#tag": "fieldset",
  "af-fieldset": entity,
  ...(repeat && { "af-repeat": "Add", min: "2" }),
  "#children": children,
});

describe("the similar-contact check of a form", () => {
  // deviation:similar-check-every-item
  it("checks each contact once, however many fieldsets show it and in every repeated item", async () => {
    window.CRM.vars = { afreact: { similarContacts: SETTINGS } };
    const rule = { "contact-dupe-check": "IndividualSupervised" };
    const layout: LayoutNode[] = [
      {
        "#tag": "af-form",
        ctrl: "afform",
        "#children": [
          { "#tag": "af-entity", type: "Individual", name: "Person", ...rule },
          { "#tag": "af-entity", type: "Individual", name: "Guest", ...rule },
          fieldset("Person", [textField("first_name", "Person first")]),
          fieldset("Person", [textField("last_name", "Person last")]),
          fieldset("Guest", [textField("first_name", "Guest first")], true),
        ],
      },
    ];
    const calls = mockApi({
      "Afreact.getForm": () => [
        { name: "afformSimilar", title: "Similar", type: "form", meta: {}, layout, strings: [] },
      ],
      "Afform.prefill": () => [],
      "Contact.get": () => [],
    });
    renderWithQuery(<AfreactForm name="afformSimilar" location={{ search: "", hash: "" }} />);
    await userEvent.type(await screen.findByLabelText("Person first"), "Ada");
    const guests = screen.getAllByLabelText("Guest first");
    await userEvent.type(guests[1]!, "Bea");
    const lookups = () =>
      calls.filter(({ call }) => call === "Contact.get").map(({ params }) => params.where);
    await vi.waitFor(() => {
      expect(lookups()).toHaveLength(2);
    });
    expect(lookups()).toEqual(
      expect.arrayContaining([
        [
          ["first_name", "LIKE", "Ada%"],
          ["contact_type", "=", "Individual"],
        ],
        [
          ["first_name", "LIKE", "Bea%"],
          ["contact_type", "=", "Individual"],
        ],
      ]),
    );
    // A second check of one contact would follow within its half-second pause.
    await new Promise((resolve) => {
      setTimeout(resolve, 600);
    });
    expect(lookups()).toHaveLength(2);
    delete window.CRM.vars;
  });
});
