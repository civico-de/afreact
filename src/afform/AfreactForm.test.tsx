import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { events, jquerySelection } from "../test/jquery";
import { apiError, mockApi, renderWithQuery } from "../test/render";
import { debugEntries } from "../debug/debug";
import { AfreactForm, formExpressions, redirectUrl } from "./AfreactForm";
import { pageStore, type ParamStore } from "../url/hash";
import type { FieldDefn, LayoutNode } from "./types";

const field = (
  name: string,
  defn: Partial<FieldDefn>,
  extra: Record<string, unknown> = {},
): LayoutNode => ({
  "#tag": "af-field",
  name,
  defn: { name, label: name, input_type: "Text", data_type: "String", ...defn },
  ...extra,
});

const contactForm: LayoutNode[] = [
  {
    "#tag": "af-form",
    ctrl: "afform",
    "#children": [
      { "#tag": "af-entity", type: "Contact", name: "Individual1" },
      {
        "#tag": "fieldset",
        "af-fieldset": "Individual1",
        "af-title": "Person",
        "#children": [
          field("first_name", { label: "First Name", required: true }),
          field("gender_id", {
            label: "Gender",
            input_type: "Select",
            data_type: "Integer",
            options: [
              { id: 1, label: "Female" },
              { id: 2, label: "Male" },
            ],
          }),
          {
            "#tag": "div",
            "af-join": "Email",
            "af-repeat": "Add email",
            min: "1",
            max: "2",
            "#children": [
              {
                "#tag": "afblock-contact-email",
                "#children": [
                  field("email", {
                    label: "Email",
                    input_type: "Email",
                    required: true,
                  }),
                  field("is_primary", {
                    label: "Primary",
                    input_type: "CheckBox",
                    data_type: "Boolean",
                  }),
                ],
              },
            ],
          },
        ],
      },
      {
        "#tag": "button",
        class: "af-button btn btn-primary",
        "crm-icon": "fa-check",
        "ng-click": "afform.submit()",
        "#children": [{ "#text": "Save" }],
      },
    ],
  },
];

const meta = {
  name: "afformTest",
  title: "Test form",
  redirect: null,
  autosave_draft: false,
  confirmation_type: "show_confirmation_message",
  confirmation_message: null,
};

const prefill = [
  {
    name: "Individual1",
    values: [
      {
        fields: { id: 5, first_name: "Ada", gender_id: 2 },
        joins: { Email: [{ email: "ada@example.org", is_primary: true }] },
      },
    ],
  },
];

function renderForm(
  submit: (params: Record<string, unknown>) => unknown,
  search = "?Individual1=5",
  container?: HTMLElement,
) {
  const calls = mockApi({
    "Afreact.getForm": () => [
      {
        name: "afformTest",
        title: "Test form",
        type: "form",
        meta,
        layout: contactForm,
        strings: [],
      },
    ],
    "Afform.prefill": () => (search ? prefill : []),
    "Afform.submit": submit,
  });
  renderWithQuery(
    <AfreactForm name="afformTest" location={{ search, hash: "" }} />,
    undefined,
    true,
    container,
  );
  return calls;
}

const fieldsForm = (fields: LayoutNode[]): LayoutNode[] => [
  {
    "#tag": "af-form",
    ctrl: "afform",
    "#children": [
      { "#tag": "af-entity", type: "Contact", name: "Individual1" },
      { "#tag": "fieldset", "af-fieldset": "Individual1", "#children": fields },
      {
        "#tag": "button",
        "ng-click": "afform.submit()",
        "#children": [{ "#text": "Save" }],
      },
    ],
  },
];
function renderFields(fields: LayoutNode[], values: Record<string, unknown>, store?: ParamStore) {
  const calls = mockApi({
    "Afreact.getForm": () => [
      {
        name: "afformTest",
        title: "Test",
        type: "form",
        layout: fieldsForm(fields),
        strings: [],
      },
    ],
    "Afform.prefill": () => [{ name: "Individual1", values: [{ fields: values }] }],
    "Afform.submit": () => [{}],
  });
  renderWithQuery(<AfreactForm name="afformTest" location={{ search: "", hash: "" }} />, store);
  return calls;
}
const save = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Save" }));
};

describe("AfreactForm", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("prefills from the route arguments and submits the edited record", async () => {
    const calls = renderForm(() => [{ message: "<p>Contact saved.</p>" }]);
    const form = await screen.findByRole("form", { name: "Test form" });
    expect(within(form).getByRole("group", { name: "Person" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "First Name" })).toHaveValue("Ada");
    expect(screen.getByRole("combobox", { name: "Gender" })).toHaveValue("2");
    expect(screen.getByRole("radio", { name: "Primary" })).toBeChecked();

    await userEvent.clear(screen.getByRole("textbox", { name: "First Name" }));
    await userEvent.type(screen.getByRole("textbox", { name: "First Name" }), "Adele");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Contact saved.")).toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(calls.map(({ call }) => call)).toEqual([
      "Afreact.getForm",
      "Afform.prefill",
      "Afform.submit",
    ]);
    expect(calls[1]?.params).toEqual({
      name: "afformTest",
      args: { Individual1: ["5"] },
      fillMode: "form",
    });
    expect(calls[2]?.params).toEqual({
      name: "afformTest",
      args: { Individual1: ["5"] },
      values: {
        Individual1: [
          {
            fields: { id: 5, first_name: "Adele", gender_id: 2 },
            joins: { Email: [{ email: "ada@example.org", is_primary: true }] },
          },
        ],
        extra: { fields: {} },
      },
    });
  });

  it("blocks an incomplete submission", async () => {
    const calls = renderForm(() => [{}], "");
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please fill all required fields.");
    expect(screen.getByRole("textbox", { name: "First Name" })).toHaveFocus();
    expect(calls.map(({ call }) => call)).not.toContain("Afform.submit");
  });

  // deviation:invalid-fields-listed
  it("lists the invalid fields above the form, each a button that focuses it", async () => {
    const calls = renderFields(
      [
        field("first_name", { label: "First Name", required: true }),
        field("last_name", { label: "Last Name" }),
        field("gender_id", {
          label: "Gender",
          input_type: "Radio",
          data_type: "Integer",
          required: true,
          options: [
            { id: 1, label: "Female" },
            { id: 2, label: "Male" },
          ],
        }),
        field("email", { label: "Email", input_type: "Email" }),
      ],
      {},
    );
    const email = await screen.findByRole("textbox", { name: "Email" });
    await userEvent.type(email, "not an address");
    await save();
    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Please fill all required fields.")).toBeInTheDocument();
    expect(
      within(alert)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["First Name", "Gender", "Email"]);
    expect(screen.getByRole("textbox", { name: "First Name" })).toHaveFocus();
    expect(screen.getByRole("form", { name: "Test" })).toHaveClass("afreact-checked");

    await userEvent.click(within(alert).getByRole("button", { name: "Gender" }));
    expect(screen.getByRole("radio", { name: "Female" })).toHaveFocus();
    await userEvent.click(within(alert).getByRole("button", { name: "Email" }));
    expect(email).toHaveFocus();
    expect(calls.map(({ call }) => call)).not.toContain("Afform.submit");

    await userEvent.type(screen.getByRole("textbox", { name: "First Name" }), "Ada");
    await userEvent.click(screen.getByRole("radio", { name: "Female" }));
    await userEvent.clear(email);
    await save();
    await waitFor(() => {
      expect(calls.map(({ call }) => call)).toContain("Afform.submit");
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Test" })).not.toHaveClass("afreact-checked");
  });

  // deviation:field-error-text
  it("tells under each listed field why it is invalid, until an edit makes it valid", async () => {
    renderFields(
      [
        field("first_name", { label: "First Name", required: true }),
        field("last_name", { label: "Last Name", required: true }),
        field("email", {
          label: "Email",
          input_type: "Email",
          help_post: "Work address",
        }),
        field("nick_name", { label: "Nick Name", required: true }),
      ],
      { nick_name: "Al" },
    );
    const email = await screen.findByRole("textbox", { name: "Email" });
    await userEvent.type(email, "not an address");
    await save();
    const first = screen.getByRole("textbox", { name: "First Name" });
    expect(first).toHaveAccessibleDescription("This field is required.");
    expect(email).toHaveAccessibleDescription("Please enter a valid email address. Work address");
    expect(screen.getByRole("textbox", { name: "Nick Name" })).not.toHaveAccessibleDescription();

    await userEvent.type(first, "Ada");
    await waitFor(() => {
      expect(first).not.toHaveAccessibleDescription();
    });
    expect(screen.queryAllByText("This field is required.")).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Last Name" })).toHaveAccessibleDescription(
      "This field is required.",
    );
    // Emptied again, a listed field tells so again, as its marking.
    await userEvent.clear(first);
    await waitFor(() => {
      expect(first).toHaveAccessibleDescription("This field is required.");
    });
  });

  // deviation:field-error-text
  it("marks each listed field and radio group invalid for assistive technology", async () => {
    renderFields(
      [
        field("first_name", { label: "First Name", required: true }),
        field("last_name", { label: "Last Name" }),
        field("gender_id", {
          label: "Gender",
          input_type: "Radio",
          required: true,
          options: [
            { id: 1, label: "F" },
            { id: 2, label: "M" },
          ],
        }),
      ],
      {},
    );
    const first = await screen.findByRole("textbox", { name: "First Name" });
    await waitFor(() => {
      expect(first).toBeEnabled();
    });
    await save();
    expect(first).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("radiogroup", { name: "Gender" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByRole("textbox", { name: "Last Name" })).not.toHaveAttribute("aria-invalid");
    await userEvent.type(first, "Ada");
    await waitFor(() => {
      expect(first).not.toHaveAttribute("aria-invalid");
    });
  });

  it("marks every box of a listed checkbox group and a listed switch invalid", async () => {
    renderFields(
      [
        field("tags", {
          label: "Tags",
          input_type: "CheckBox",
          required: true,
          options: [
            { id: "a", label: "A" },
            { id: "b", label: "B" },
          ],
        }),
        field("do_not_email", {
          label: "No Email",
          input_type: "Toggle",
          data_type: "Boolean",
          required: true,
        }),
      ],
      {},
    );
    const boxes = await screen.findAllByRole("checkbox");
    await save();
    for (const box of boxes) expect(box).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("switch")).toHaveAttribute("aria-invalid", "true");
  });

  // deviation:invalid-fields-listed
  it("marks only the listed fields, numbers repeated names and lists afresh for a field gone", async () => {
    const calls = renderFields(
      [
        field("first_name", { label: "First Name" }),
        field("tags", {
          label: "Tags",
          input_type: "CheckBox",
          required: true,
          options: [
            { id: "a", label: "A" },
            { id: "b", label: "B" },
          ],
        }),
        {
          "#tag": "div",
          "af-join": "Email",
          "af-repeat": "Add email",
          min: "2",
          "#children": [
            field("email", {
              label: "Email",
              input_type: "Email",
              required: true,
            }),
          ],
        },
        {
          "#tag": "div",
          "af-if": `(${JSON.stringify([["Individual1[0][fields][first_name]", "!=", '"x"']])})`,
          "#children": [field("job_title", { label: "Job Title", required: true })],
        },
        {
          "#tag": "details",
          class: "af-container",
          "#children": [field("nick_name", { label: "Nick Name", required: true })],
        },
        {
          "#tag": "div",
          "af-if": `(${JSON.stringify([["Individual1[0][fields][first_name]", "=", '"y"']])})`,
          "#children": [field("middle_name", { label: "Middle Name", required: true })],
        },
      ],
      {},
    );
    await save();
    const alert = screen.getByRole("alert");
    expect(
      within(alert)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Tags", "Email (1)", "Email (2)", "Job Title", "Nick Name"]);
    for (const box of screen.getAllByRole("checkbox"))
      expect(box).toHaveAttribute("data-afreact-listed");
    const first = screen.getByRole("textbox", { name: "First Name" });
    expect(first).not.toHaveAttribute("data-afreact-listed");

    // A field shown after the blocked submit stays unmarked.
    await userEvent.type(first, "y");
    expect(screen.getByRole("textbox", { name: "Middle Name" })).not.toHaveAttribute(
      "data-afreact-listed",
    );

    // A collapsed section opens for its field.
    const nick = screen.getByRole("textbox", { name: "Nick Name" });
    const details = nick.closest("details");
    if (details) details.open = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Nick Name" }));
    expect(details).toHaveAttribute("open");
    expect(nick).toHaveFocus();

    // Job Title has gone with its af-if: its entry lists the form afresh.
    await userEvent.clear(first);
    await userEvent.type(first, "x");
    expect(screen.queryByRole("textbox", { name: "Job Title" })).not.toBeInTheDocument();
    await userEvent.click(within(alert).getByRole("button", { name: "Job Title" }));
    expect(
      within(screen.getByRole("alert"))
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Tags", "Email (1)", "Email (2)", "Nick Name"]);
    expect(calls.map(({ call }) => call)).not.toContain("Afform.submit");
  });

  describe("a value shorter than its minlength", () => {
    // deviation:minlength-message-without-marker
    it("blocks the submission and names the field, without its required marker", async () => {
      const calls = renderFields(
        [
          field("first_name", {
            label: "First Name",
            required: true,
            input_attrs: { minlength: 3 },
          }),
          field("note", {
            label: "Note",
            input_type: "TextArea",
            input_attrs: { minlength: 5 },
          }),
        ],
        { first_name: "Al", note: "Hi" },
      );
      await save();
      expect(
        within(screen.getByRole("alert")).getByText(/^First Name must be at least 3 characters\.$/),
      ).toBeInTheDocument();
      const name = screen.getByRole("textbox", { name: "First Name" });
      expect(name).toHaveAttribute("minlength", "3");
      expect(name).toHaveFocus();
      expect(screen.getByRole("textbox", { name: "Note" })).toHaveAttribute("minlength", "5");
      expect(calls.map(({ call }) => call)).not.toContain("Afform.submit");

      await userEvent.type(name, "an");
      await save();
      expect(screen.getByRole("alert")).toHaveTextContent("Note must be at least 5 characters.");
      await userEvent.type(screen.getByRole("textbox", { name: "Note" }), " there");
      await save();
      await waitFor(() => {
        expect(calls.map(({ call }) => call)).toContain("Afform.submit");
      });
    });

    it("measures the trimmed text, as ng-minlength does", async () => {
      const calls = renderFields(
        [
          field("first_name", {
            label: "First Name",
            input_attrs: { minlength: 3 },
          }),
        ],
        { first_name: "Ada" },
      );
      const name = await screen.findByRole("textbox", { name: "First Name" });
      await userEvent.clear(name);
      await userEvent.type(name, "ab ");
      await save();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "First Name must be at least 3 characters.",
      );
      expect(calls.map(({ call }) => call)).not.toContain("Afform.submit");
    });

    it("lets an empty value through and leaves minlength off other input types", async () => {
      const calls = renderFields(
        [
          field("first_name", {
            label: "First Name",
            input_attrs: { minlength: 3 },
          }),
          field("email", {
            label: "Email",
            input_type: "Email",
            input_attrs: { minlength: 30 },
          }),
        ],
        { email: "ada@example.org" },
      );
      expect(await screen.findByRole("textbox", { name: "Email" })).not.toHaveAttribute(
        "minlength",
      );
      await save();
      await waitFor(() => {
        expect(calls.map(({ call }) => call)).toContain("Afform.submit");
      });
    });

    it("words the message without a label when the field has none", async () => {
      renderFields([field("nick_name", { label: false, input_attrs: { minlength: 4 } })], {
        nick_name: "Al",
      });
      await save();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "One or more fields must have at least 4 characters.",
      );
    });
  });

  // deviation:route-change-sets-changed-fields
  it("sets the fields whose route value changed after load, and no others", async () => {
    const go = (hash: string) => {
      act(() => {
        window.history.replaceState(null, "", `${window.location.pathname}${hash}`);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
    };
    renderFields(
      [field("first_name", { label: "First Name" }), field("last_name", { label: "Last Name" })],
      {},
      pageStore,
    );
    const first = await screen.findByRole("textbox", { name: "First Name" });
    const last = screen.getByRole("textbox", { name: "Last Name" });
    await userEvent.type(last, "Lee");
    go("#?first_name=Ann");
    await waitFor(() => {
      expect(first).toHaveValue("Ann");
    });
    expect(last).toHaveValue("Lee");
    await userEvent.type(first, "e");
    go("#?first_name=Ann&last_name=Ray");
    await waitFor(() => {
      expect(last).toHaveValue("Ray");
    });
    expect(first).toHaveValue("Anne");
  });

  it("reports an invalid value apart from a missing one", async () => {
    renderForm(() => [{}]);
    const email = await screen.findByRole("textbox", { name: "Email" });
    await userEvent.clear(email);
    await userEvent.type(email, "not an address");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please check all answers are valid.");
  });

  it("blocks a required field holding only spaces, as ngModel trims it to empty", async () => {
    const calls = renderForm(() => [{}]);
    const first = await screen.findByRole("textbox", { name: "First Name" });
    await waitFor(() => expect(first).toHaveValue("Ada"));
    await userEvent.clear(first);
    await userEvent.type(first, "   ");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please fill all required fields.");
    expect(first).toHaveFocus();
    expect(calls.map(({ call }) => call)).not.toContain("Afform.submit");
  });

  it("submits with Enter in a text field", async () => {
    const calls = renderForm(() => [{}]);
    await userEvent.type(await screen.findByRole("textbox", { name: "First Name" }), "{Enter}");
    await waitFor(() => {
      expect(calls.map(({ call }) => call)).toContain("Afform.submit");
    });
  });

  // deviation:case-summary-own-form
  it("submits from inside a page's own form, as in the case summary, not that form", async () => {
    const outer = document.body.appendChild(document.createElement("form"));
    const outerSubmit = vi.fn((event: Event) => {
      event.preventDefault();
    });
    outer.addEventListener("submit", outerSubmit);
    const host = outer.appendChild(document.createElement("div"));
    const calls = renderForm(() => [{}], "?Individual1=5", host);
    const submits = () => calls.filter(({ call }) => call === "Afform.submit");
    const form = await within(outer).findByRole("form", { name: "Test form" });
    await userEvent.type(within(form).getByRole("textbox", { name: "First Name" }), "{Enter}");
    await waitFor(() => {
      expect(submits()).toHaveLength(1);
    });
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(submits()).toHaveLength(2);
    });
    expect(outerSubmit).not.toHaveBeenCalled();
    outer.remove();
  });

  it("keeps the form with a Saved status when there is no confirmation message", async () => {
    renderForm(() => [{}]);
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Saved")).toHaveAttribute("role", "status"));
    expect(screen.getByRole("form")).toBeInTheDocument();
  });

  it("announces the save as afForm does and closes the popup it sits in", async () => {
    const dialog = vi.fn(() => popup);
    const trigger = vi.fn(() => popup);
    const popup = jquerySelection({
      length: 1,
      data: () => "",
      trigger,
      dialog,
    });
    vi.mocked(window.CRM.$).mockReturnValue(popup);
    renderForm(() => [{ saved: true }]);
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(dialog).toHaveBeenCalledWith("close");
    });
    expect(trigger).toHaveBeenCalledWith(
      "crmFormSuccess",
      expect.objectContaining({
        afform: meta,
        submissionResponse: [{ saved: true }],
      }),
    );
  });

  it("triggers crmFormError and crmFormSuccess on af-form, whose ancestors and page hear them", async () => {
    vi.mocked(window.CRM.$).mockImplementation((target) => events(target));
    let attempts = 0;
    renderForm(() => {
      attempts += 1;
      if (attempts === 1) throw apiError("Validation failed");
      return [{ saved: true }];
    });
    const button = await screen.findByRole("button", { name: "Save" });
    const afForm = button.closest("af-form");
    const wrapper = afForm?.parentElement;
    if (!afForm || !wrapper) throw new Error("The form has no af-form element.");
    const heard: string[] = [];
    const listening = new AbortController();
    const listen = (where: string, target: EventTarget) => {
      for (const name of ["crmFormError", "crmFormSuccess"]) {
        const hear = (event: Event) => {
          heard.push(`${where}: ${event.type}${event.target === afForm ? " from af-form" : ""}`);
        };
        target.addEventListener(name, hear, { signal: listening.signal });
      }
    };
    listen("af-form", afForm);
    listen("ancestor", wrapper);
    listen("document", document);
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Validation failed");
    await userEvent.click(button);
    await waitFor(() => {
      expect(heard).toHaveLength(6);
    });
    expect(heard).toEqual([
      "af-form: crmFormError from af-form",
      "ancestor: crmFormError from af-form",
      "document: crmFormError from af-form",
      "af-form: crmFormSuccess from af-form",
      "ancestor: crmFormSuccess from af-form",
      "document: crmFormSuccess from af-form",
    ]);
    listening.abort();
  });

  // deviation:form-error-own-response
  it("sends crmFormError without the response of an earlier submit", async () => {
    const trigger = vi.fn(() => selection);
    const selection = jquerySelection({ trigger });
    vi.mocked(window.CRM.$).mockReturnValue(selection);
    let attempts = 0;
    renderForm(() => {
      attempts += 1;
      if (attempts === 2) throw apiError("Validation failed");
      return [{ saved: true }];
    });
    const button = await screen.findByRole("button", { name: "Save" });
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByText("Saved")).toHaveAttribute("role", "status"));
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Validation failed");
    expect(trigger).toHaveBeenCalledWith(
      "crmFormSuccess",
      expect.objectContaining({ submissionResponse: [{ saved: true }] }),
    );
    expect(trigger).toHaveBeenLastCalledWith(
      "crmFormError",
      expect.objectContaining({ submissionResponse: undefined }),
    );
  });

  it("keeps the popup open for a confirmation message", async () => {
    const dialog = vi.fn(() => popup);
    const popup = jquerySelection({ length: 1, data: () => "", dialog });
    vi.mocked(window.CRM.$).mockReturnValue(popup);
    renderForm(() => [{ message: "Thanks" }]);
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByText("Thanks")).toBeInTheDocument();
    expect(dialog).not.toHaveBeenCalled();
  });

  it("shows a server error and lets the user retry", async () => {
    renderForm(() => {
      throw apiError("Validation failed");
    });
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Validation failed");
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("follows a redirect and stays busy, without a message beside it", async () => {
    renderForm(() => [{ redirect: "#done", message: "<p>Thanks</p>" }]);
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(window.location.hash).toBe("#done");
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText("Saving…")).toBeInTheDocument();
    expect(screen.queryByText("Thanks")).not.toBeInTheDocument();
  });

  // deviation:repeat-primary-radio-name
  it("adds and removes email records within min and max and moves the primary flag", async () => {
    renderForm(() => [{}], "");
    await screen.findByRole("form");
    expect(screen.queryByRole("button", { name: /^Remove item/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add email" }));
    expect(screen.getAllByRole("textbox", { name: "Email" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Add email" })).not.toBeInTheDocument();

    const [first, second] = screen.getAllByRole("radio", { name: "Primary" });
    expect(first).toBeChecked();
    await userEvent.click(second!);
    expect(first).not.toBeChecked();
    expect(second).toBeChecked();

    // Core's remove button: an icon button with a trash can.
    const remove = screen.getAllByRole("button", { name: /^Remove item/ })[0]!;
    expect(remove).toHaveClass("af-repeat-remove-btn", "crm-icon-button");
    expect(remove.querySelector(".crm-i")).toHaveClass("fa-trash");
    await userEvent.click(remove);
    expect(screen.getAllByRole("textbox", { name: "Email" })).toHaveLength(1);

    // The primary record went; afField's watcher makes the first one primary again.
    expect(screen.getByRole("radio", { name: "Primary" })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Add email" }));
    const [kept, added] = screen.getAllByRole("radio", { name: "Primary" });
    await userEvent.click(added!);
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(kept).toBeChecked();
    expect(added).not.toBeChecked();
  });

  // deviation:repeat-remove-undo
  it("offers to undo a removed item in its place until the next edit", async () => {
    renderForm(() => [{}], "");
    await screen.findByRole("form");
    await userEvent.click(screen.getByRole("button", { name: "Add email" }));
    const [first, second] = screen.getAllByRole("textbox", { name: "Email" });
    await userEvent.type(first!, "a@example.org");
    await userEvent.type(second!, "b@example.org");

    // The primary record goes, so the flag moves to the one left; Undo moves it back.
    await userEvent.click(screen.getAllByRole("button", { name: /^Remove item/ })[0]!);
    const undo = screen.getByRole("button", { name: "Undo" });
    expect(undo).toHaveFocus();
    expect(undo).toHaveAccessibleDescription("Removed.");
    expect(screen.getAllByRole("textbox", { name: "Email" })).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Email" })).toHaveValue("b@example.org");
    expect(screen.getByRole("radio", { name: "Primary" })).toBeChecked();

    await userEvent.click(undo);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    const [restored, kept] = screen.getAllByRole("textbox", { name: "Email" });
    expect(restored).toHaveValue("a@example.org");
    expect(kept).toHaveValue("b@example.org");
    const [primary, other] = screen.getAllByRole("radio", { name: "Primary" });
    expect(primary).toBeChecked();
    expect(other).not.toBeChecked();
    expect(screen.getAllByRole("button", { name: /^Remove item/ })[0]).toHaveFocus();

    await userEvent.click(screen.getAllByRole("button", { name: /^Remove item/ })[1]!);
    expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus();
    await userEvent.type(screen.getByRole("textbox", { name: "Email" }), "x");
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("reports a form that cannot be loaded", async () => {
    mockApi({
      "Afreact.getForm": () =>
        Promise.reject(apiError('Form "x" does not exist or you may not open it.')),
    });
    renderWithQuery(<AfreactForm name="x" location={{ search: "", hash: "" }} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("does not exist");
  });

  it("links the debug panel to the form under Angular with the arguments React loaded it with", () => {
    vi.mocked(window.CRM.checkPerm).mockImplementation((perm) => perm === "view debug output");
    window.localStorage.setItem("afreact-debug", "1");
    const url = vi.spyOn(window.CRM, "url").mockImplementation((path, query) => {
      if (typeof query !== "string") throw new Error("The link passes its query as a string.");
      return `/${path}?${query}`;
    });
    mockApi({ "Afreact.getForm": () => [] });
    const location = {
      search: "?q=civicrm/x&id=5&tag=1&tag=2&_aff=token&renderer=react",
      hash: "#?Individual1=7",
    };
    const { unmount } = renderWithQuery(<AfreactForm name="afformTest" location={location} />);
    const links = () => debugEntries().flatMap((entry) => entry.links);
    expect(links()).toEqual([
      {
        label: "Open with Angular",
        href: "/civicrm/afreact/render?id=5&tag=1&tag=2&name=afformTest&renderer=angular&options=%7B%7D#?Individual1=7",
      },
    ]);
    unmount();
    renderWithQuery(
      <AfreactForm
        name="afformTest"
        location={{ search: "", hash: "" }}
        options={{ contact_id: 3 }}
      />,
    );
    expect(links()[0]?.label).toBe('Open with Angular, options {"contact_id":3}');
    window.localStorage.clear();
    url.mockRestore();
  });

  it("names a missing block before opening an editable form", async () => {
    const name = "afformProbe";
    const layout: LayoutNode[] = [
      {
        "#tag": "af-form",
        "#children": [
          {
            "#tag": "afblock-registered",
            "#children": [{ "#tag": "afblock-unavailable" }],
          },
          {
            "#tag": "button",
            "ng-click": "afform.submit()",
            "#children": [{ "#text": "Save" }],
          },
        ],
      },
    ];
    const calls = mockApi({
      "Afreact.getForm": () => [
        {
          name,
          type: "form",
          title: "Probe",
          layout,
          strings: [],
          meta: {},
          autosave_draft: true,
        },
      ],
    });
    renderWithQuery(<AfreactForm name={name} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Missing Afform block: afblock-unavailable",
    );
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(calls.map(({ call }) => call)).toEqual(["Afreact.getForm"]);
  });

  it("renders a layout the page embedded without calling getForm", async () => {
    const layout: LayoutNode[] = [{ "#tag": "p", "#children": [{ "#text": "a&nbsp;b" }] }];
    const form = {
      name: "afsearchTest",
      title: "Search",
      type: "search",
      meta: { name: "afsearchTest", title: "Search" },
      layout,
      strings: [] as [],
    };
    window.CRM.vars = { afreact: { layouts: { afsearchTest: form } } };
    try {
      const calls = mockApi({});
      renderWithQuery(
        <AfreactForm name="afsearchTest" source="page" location={{ search: "", hash: "" }} />,
      );
      // The default normaliser would turn the non-breaking space into a plain one.
      const text = await screen.findByText("a\u00a0b", {
        normalizer: (value) => value,
      });
      expect(text).toBeInTheDocument();
      expect(calls).toEqual([]);
    } finally {
      delete window.CRM.vars;
    }
  });

  it("renders a search page without prefill and flags what it cannot render", async () => {
    const layout: LayoutNode[] = [
      { "#comment": "note" },
      {
        "#tag": "div",
        "af-if": "x",
        "#children": [{ "#text": "never shown" }],
      },
      { "#text": "{{ total }}" },
      { "#tag": "crm-search-display-map", "#children": [] },
      { "#tag": "crm-search-display-table", settings: { limit: 5 } },
      {
        "#tag": "div",
        "af-fieldset": "",
        class: "af-container",
        "#children": [
          field("first_name", {}, { "af-required": "x" }),
          { "#tag": "af-field", name: "last_name" },
        ],
      },
    ];
    const calls = mockApi({
      "Afreact.getForm": () => [
        {
          name: "afsearchTest",
          title: "Search",
          type: "search",
          layout,
          strings: [],
        },
      ],
    });
    renderWithQuery(<AfreactForm name="afsearchTest" location={{ search: "", hash: "" }} />);
    const notes = await screen.findAllByRole("note");
    expect(
      notes.map((note) => note.textContent?.replace("Not supported by the React renderer: ", "")),
    ).toEqual([
      'af-if="x"',
      "Angular expression {{ total }}",
      "<crm-search-display-map>",
      "search display settings without columns",
      'af-required="x" on first_name',
      "field last_name without metadata",
    ]);
    expect(screen.queryByText("never shown")).not.toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(calls.map(({ call }) => call)).toEqual(["Afreact.getForm"]);
  });

  it("puts a field's class on its wrapper and flags attributes afField ignores", async () => {
    const layout: LayoutNode[] = [
      { "#tag": "af-entity", type: "Contact", name: "Individual1" },
      {
        "#tag": "div",
        "af-fieldset": "Individual1",
        "#children": [field("nick_name", { label: "Nick" }, { class: "wide", placeholder: "x" })],
      },
    ];
    mockApi({
      "Afreact.getForm": () => [
        {
          name: "afformTest",
          title: "Attrs",
          type: "form",
          layout,
          strings: [],
        },
      ],
      "Afform.prefill": () => [],
    });
    renderWithQuery(<AfreactForm name="afformTest" location={{ search: "", hash: "" }} />);
    const input = await screen.findByRole("textbox", { name: "Nick" });
    const element = input.closest("af-field");
    expect(element).toHaveAttribute("name", "nick_name");
    expect(element).toHaveClass("af-field-type-text", "wide");
    expect(screen.getByRole("note")).toHaveTextContent("placeholder on nick_name");
  });

  it("makes a record-selecting field read-only when the entity forbids that action", async () => {
    const idField = field("id", {
      label: "Existing",
      input_type: "Number",
      data_type: "Integer",
      input_attrs: { autofill: "update" },
    });
    const layout = (update: boolean): LayoutNode[] => [
      {
        "#tag": "af-entity",
        type: "Contact",
        name: "Individual1",
        actions: { create: true, update },
      },
      { "#tag": "div", "af-fieldset": "Individual1", "#children": [idField] },
    ];
    for (const update of [false, true]) {
      mockApi({
        "Afreact.getForm": () => [
          {
            name: "afformTest",
            title: "Ids",
            type: "form",
            layout: layout(update),
            strings: [],
          },
        ],
        "Afform.prefill": () => [],
      });
      const { unmount } = renderWithQuery(
        <AfreactForm name="afformTest" location={{ search: "", hash: "" }} />,
      );
      const input = await screen.findByRole("spinbutton", { name: "Existing" });
      if (update) expect(input).toBeEnabled();
      else expect(input).toBeDisabled();
      unmount();
    }
  });

  // deviation:repeat-button-names
  it("repeats a fieldset, embeds a search display and flags a join outside a fieldset", async () => {
    const layout: LayoutNode[] = [
      {
        "#tag": "af-form",
        "#children": [
          {
            "#tag": "div",
            "af-fieldset": "Activity1",
            "af-repeat": "",
            "af-copy": "Copy",
            "add-icon": "fa-user-plus",
            min: "1",
            "#children": [field("details", { label: "Details", input_type: "TextArea" })],
          },
          { "#tag": "div", "af-join": "Email", "#children": [] },
          {
            "#tag": "crm-search-display-table",
            "search-name": "S",
            "display-name": "D",
            settings: {
              columns: [{ type: "field", key: "id", label: "ID" }],
              limit: 0,
              pager: false,
            },
          },
        ],
      },
    ];
    const calls = mockApi({
      "Afreact.getForm": () => [
        {
          name: "afformTest",
          title: "Mixed",
          type: "form",
          layout,
          strings: [],
        },
      ],
      "Afform.prefill": () => [],
      "SearchDisplay.run": () => [{ key: 1, columns: [{ val: 1 }] }],
    });
    renderWithQuery(<AfreactForm name="afformTest" location={{ search: "", hash: "" }} />);
    await userEvent.type(await screen.findByRole("textbox", { name: "Details" }), "x");
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    const add = screen.getByRole("button", { name: "Add" });
    expect(add.querySelector(".crm-i")).toHaveClass("fa-user-plus");
    // As afRepeat.html, an empty af-repeat shows only the icon; both buttons keep a name.
    const visibleText = (button: HTMLElement) =>
      [...button.childNodes]
        .filter((node) => !(node instanceof HTMLElement && node.classList.contains("sr-only")))
        .map((node) => node.textContent)
        .join("")
        .trim();
    expect(visibleText(add)).toBe("");
    // afRepeat.html's line break keeps the buttons apart.
    expect(add.nextSibling?.textContent).toBe(" ");
    expect(add.nextElementSibling).toBe(screen.getByRole("button", { name: "Copy" }));
    expect(visibleText(screen.getAllByRole("button", { name: /^Remove item/ })[0]!)).toBe("");
    // deviation:repeat-remove-named
    expect(
      screen.getAllByRole("button", { name: /^Remove item/ }).map((b) => b.textContent),
    ).toEqual(["Remove item 1", "Remove item 2"]);
    await userEvent.click(add);
    expect(
      screen
        .getAllByRole("textbox", { name: "Details" })
        .map((box) => box instanceof HTMLTextAreaElement && box.value),
    ).toEqual(["x", "x", ""]);
    expect(screen.getByRole("note")).toHaveTextContent('af-join="Email" outside a fieldset');
    expect(await screen.findByRole("cell", { name: "1" })).toBeInTheDocument();
    expect(calls.find(({ call }) => call === "SearchDisplay.run")?.params).toMatchObject({
      savedSearch: "S",
      display: "D",
      afform: "afformTest",
    });
  });

  // Route filters are covered with the search fieldset.
  it("flags a total-count binding, which writes into the page's scope", async () => {
    const layout: LayoutNode[] = [
      {
        "#tag": "crm-search-display-table",
        "search-name": "S",
        "display-name": "D",
        "total-count": "totalCount",
        settings: {
          columns: [{ type: "field", key: "id", label: "ID" }],
          pager: false,
        },
      },
    ];
    mockApi({
      "Afreact.getForm": () => [
        {
          name: "afsearchTest",
          title: "Search",
          type: "search",
          layout,
          strings: [],
        },
      ],
      "SearchDisplay.run": () => [{ key: 1, columns: [{ val: 1 }] }],
    });
    renderWithQuery(<AfreactForm name="afsearchTest" location={{ search: "", hash: "" }} />);
    expect(await screen.findByRole("note")).toHaveTextContent('total-count="totalCount"');
    expect(await screen.findByRole("cell", { name: "1" })).toBeInTheDocument();
  });

  it("renders line breaks and rules the layout lists with an empty child list", async () => {
    const layout: LayoutNode[] = [
      {
        "#tag": "p",
        "#children": [{ "#text": "a" }, { "#tag": "br", "#children": [] }],
      },
      { "#tag": "hr", class: "wide", "#children": [] },
    ];
    mockApi({
      "Afreact.getForm": () => [
        {
          name: "afsearchTest",
          title: "Search",
          type: "search",
          layout,
          strings: [],
        },
      ],
    });
    const { container } = renderWithQuery(
      <AfreactForm name="afsearchTest" location={{ search: "", hash: "" }} />,
    );
    expect(await screen.findByRole("separator")).toHaveClass("wide");
    expect(container.querySelector("p br")).not.toBeNull();
  });
});

describe("redirectUrl", () => {
  it("keeps every path on this site, as afForm's postProcess prefixes protocol and host", () => {
    const origin = `${window.location.protocol}//${window.location.host}`;
    expect(redirectUrl("//elsewhere.example/x")).toBe(`${origin}//elsewhere.example/x`);
    expect(redirectUrl("/thanks")).toBe(`${origin}/thanks`);
    expect(redirectUrl("https://example.org/done")).toBe("https://example.org/done");
    expect(redirectUrl("civicrm/done")).toBe(window.CRM.url("civicrm/done"));
  });
});

describe("formExpressions", () => {
  it("translates with the form's strings first and never returns an inherited property", () => {
    const { translate } = formExpressions({ Save: "Speichern" }, {});
    expect(translate("Save")).toBe("Speichern");
    expect(translate("constructor")).toBe("constructor");
    expect(formExpressions([], {}).translate("toString")).toBe("toString");
  });
});
