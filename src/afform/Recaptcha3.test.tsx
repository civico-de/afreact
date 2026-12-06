import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { apiError, mockApi, renderWithQuery } from "../test/render";
import { AfreactForm } from "./AfreactForm";
import { layoutProblems } from "./support";
import type { LayoutNode } from "./types";
import { memoryStore } from "../url/hash";

const submitButton = {
  "#tag": "button",
  "ng-click": "afform.submit()",
  "#children": [{ "#text": "Submit" }],
};
const widget = (key = "fixture-key") => ({ "#tag": "crm-recaptcha3", recaptchakey: key });
const form = (...content: LayoutNode[]) => [
  { "#tag": "af-form", ctrl: "afform", "#children": [...content, submitButton] },
];
const script = () => document.querySelector<HTMLScriptElement>('script[src*="recaptcha/api.js"]');

function fixture(
  layout: LayoutNode[] = form(widget()),
  submit: () => unknown = () => [{}],
  store = memoryStore(""),
) {
  const calls = mockApi({
    "Afreact.getForm": () => [{ name: "test", title: "Test", type: "form", layout, strings: [] }],
    "Afform.prefill": () => [],
    "Afform.submit": submit,
    "Afform.submitDraft": () => [{}],
  });
  const result = renderWithQuery(
    <AfreactForm name="test" location={{ search: "", hash: "" }} />,
    store,
  );
  return {
    ...result,
    calls,
    submissions: () => calls.filter(({ call }) => call === "Afform.submit"),
  };
}

function google(execute: () => Promise<string>, loadedKey?: string) {
  if (loadedKey) {
    const tag = document.createElement("script");
    tag.src = "https://www.google.com/recaptcha/api.js?render=" + encodeURIComponent(loadedKey);
    document.head.append(tag);
    fireEvent.load(tag);
  }
  window.grecaptcha = {
    ready: (fn) => {
      fn();
    },
    render: vi.fn(),
    reset: vi.fn<() => void>(),
    execute,
  };
}

afterEach(() => {
  delete window.grecaptcha;
  for (const tag of document.querySelectorAll('script[src*="recaptcha/api.js"]')) tag.remove();
});

it("reports v3 only inside forms with a configured site key", () => {
  expect(layoutProblems(form(widget()))).toEqual([]);
  expect(layoutProblems([widget()])).toEqual(["crm-recaptcha3 outside af-form"]);
  expect(layoutProblems(form(widget("foo")))).toEqual([
    "ReCaptcha v3 without a site key, which the formprotection extension adds",
  ]);
});

it("loads v3 only on submit, supplies a fresh token for a retry and respects a server denial", async () => {
  // deviation:recaptcha3-submit-token
  const deny = vi
    .fn()
    .mockImplementationOnce(() => {
      throw apiError("Permission denied");
    })
    .mockReturnValue([{}]);
  const view = fixture(form(widget()), deny);
  const submit = await screen.findByRole("button", { name: "Submit" });
  expect(script()).toBeNull();
  await userEvent.click(submit);
  await waitFor(() => {
    expect(script()?.src).toBe("https://www.google.com/recaptcha/api.js?render=fixture-key");
  });
  expect(view.submissions()).toHaveLength(0);
  const execute = vi
    .fn<() => Promise<string>>()
    .mockResolvedValueOnce("token-one")
    .mockResolvedValueOnce("token-two");
  google(execute);
  fireEvent.load(script()!);
  expect(await screen.findByText("Permission denied")).toBeVisible();
  expect(execute).toHaveBeenCalledWith("fixture-key", { action: "validate_captcha" });
  await userEvent.click(submit);
  await waitFor(() => {
    expect(view.submissions()).toHaveLength(2);
  });
  expect(view.submissions().map(({ params }) => params.values)).toEqual([
    { extra: { fields: {}, recaptcha: "token-one" } },
    { extra: { fields: {}, recaptcha: "token-two" } },
  ]);
});

it("does not submit after a script or token failure, nor if the form closes during execution", async () => {
  const view = fixture(form(widget("retry-key")));
  const submit = await screen.findByRole("button", { name: "Submit" });
  await userEvent.click(submit);
  await waitFor(() => {
    expect(script()).not.toBeNull();
  });
  fireEvent.error(script()!);
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(view.submissions()).toEqual([]);
  let finish!: (value: string) => void;
  const token = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const execute = vi.fn<() => Promise<string>>().mockResolvedValueOnce("").mockReturnValue(token);
  google(execute, "retry-key");
  await userEvent.click(submit);
  expect(await screen.findByText("Could not verify reCAPTCHA. Please try again.")).toBeVisible();
  expect(view.submissions()).toEqual([]);
  await userEvent.click(submit);
  await waitFor(() => {
    expect(execute).toHaveBeenCalledTimes(2);
  });
  view.unmount();
  await act(async () => {
    finish("expired-owner");
    await token;
  });
  expect(view.submissions()).toEqual([]);
});

it("does not contact Google or submit when FormProtection supplies a placeholder key", async () => {
  const view = fixture(form(widget("foo")));
  const submit = await screen.findByRole("button", { name: "Submit" });
  await userEvent.click(submit);
  expect(script()).toBeNull();
  expect(view.submissions()).toEqual([]);
});

it("waits for a valid final submit, including when a condition hides the widget", async () => {
  const view = fixture(
    form(
      { "#tag": "af-entity", type: "Contact", name: "Individual1" },
      {
        "#tag": "fieldset",
        "af-fieldset": "Individual1",
        "#children": [
          {
            "#tag": "af-field",
            name: "first_name",
            defn: {
              name: "first_name",
              label: "First Name",
              input_type: "Text",
              data_type: "String",
              required: true,
            },
          },
        ],
      },
      {
        "#tag": "div",
        "af-if":
          "(" + JSON.stringify([["Individual1[0][fields][first_name]", "=", '"show"']]) + ")",
        "#children": [
          { "#tag": "span", "#children": [{ "#text": "Conditional section" }] },
          widget(),
        ],
      },
      {
        "#tag": "button",
        "ng-click": "afform.submitDraft()",
        "#children": [{ "#text": "Save Draft" }],
      },
    ),
  );
  const execute = vi.fn<() => Promise<string>>().mockResolvedValue("valid");
  google(execute, "fixture-key");
  const submit = await screen.findByRole("button", { name: "Submit" });
  await userEvent.click(submit);
  expect(screen.getByRole("alert")).toHaveTextContent("Please fill all required fields.");
  await userEvent.type(screen.getByRole("textbox", { name: "First Name" }), "demo");
  await userEvent.click(screen.getByRole("button", { name: "Save Draft" }));
  expect(await screen.findByRole("button", { name: "Draft Saved" })).toBeDisabled();
  expect(
    view.calls.find(({ call }) => call === "Afform.submitDraft")?.params.values,
  ).not.toHaveProperty("extra.recaptcha");
  expect(execute).not.toHaveBeenCalled();
  expect(view.submissions()).toHaveLength(0);
  expect(screen.queryByText("Conditional section")).toBeNull();
  await userEvent.click(submit);
  await waitFor(() => {
    expect(view.submissions()).toHaveLength(1);
  });
  expect(execute).toHaveBeenCalledTimes(1);
  expect(view.submissions()[0]?.params.values).toMatchObject({ extra: { recaptcha: "valid" } });
});

it.each(["hash", "field"])(
  "cancels the pending challenge if the %s changed before verification",
  async (change) => {
    const store = memoryStore("");
    const key = "stale-" + change;
    const view = fixture(
      form(widget(key), {
        "#tag": "af-field",
        defn: { name: "note", label: "Fixture note", input_type: "Text", data_type: "String" },
      }),
      undefined,
      store,
    );
    let resolve!: (value: string) => void;
    const token = new Promise<string>((done) => {
      resolve = done;
    });
    const execute = vi.fn<() => Promise<string>>().mockReturnValue(token);
    google(execute, key);
    const button = await screen.findByRole("button", { name: "Submit" });
    await userEvent.click(button);
    await waitFor(() => {
      expect(execute).toHaveBeenCalledTimes(1);
    });
    if (change === "hash")
      act(() => {
        store.write(new URLSearchParams("topic=other"));
      });
    else {
      const field = screen.getByRole("textbox", { name: "Fixture note" });
      expect(field).toBeDisabled();
      // A widget can finish a pending field change after the form has disabled its inputs.
      fireEvent.change(field, { target: { value: "changed" } });
      expect(field).toHaveValue("changed");
    }
    await act(async () => {
      resolve("old");
      await token;
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The form changed during reCAPTCHA verification",
    );
    expect(view.submissions()).toHaveLength(0);
  },
);

it.each(["explicit", "other-key"])(
  "registers the v3 site key when the page SDK was loaded with %s",
  async (registered) => {
    const key = "needed-" + registered;
    const view = fixture(form(widget(key)));
    const old = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("Unregistered key"));
    google(old, registered);
    const submit = await screen.findByRole("button", { name: "Submit" });
    await userEvent.click(submit);
    const registeredScript = () =>
      document.querySelector<HTMLScriptElement>('script[src$="render=' + key + '"]');
    await waitFor(() => {
      expect(registeredScript()).not.toBeNull();
    });
    expect(old).not.toHaveBeenCalled();
    const execute = vi.fn<() => Promise<string>>().mockResolvedValue("new");
    google(execute);
    fireEvent.load(registeredScript()!);
    await waitFor(() => {
      expect(view.submissions()).toHaveLength(1);
    });
    expect(execute).toHaveBeenCalledWith(key, { action: "validate_captcha" });
  },
);

it("waits for the existing matching script to finish when an earlier SDK is already ready", async () => {
  const key = "pending-key";
  const view = fixture(form(widget(key)));
  const old = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("Unregistered key"));
  google(old, "explicit");
  const pending = document.createElement("script");
  pending.src =
    "https://www.google.com/recaptcha/api.js?render=pending-key&onload=existing&render=explicit";
  document.head.append(pending);
  await userEvent.click(await screen.findByRole("button", { name: "Submit" }));
  expect(old).not.toHaveBeenCalled();
  expect(view.submissions()).toHaveLength(0);
  expect(document.querySelectorAll('script[src*="render=pending-key"]')).toHaveLength(1);
  const current = vi.fn<() => Promise<string>>().mockResolvedValue("ready");
  google(current);
  fireEvent.load(pending);
  await waitFor(() => {
    expect(view.submissions()).toHaveLength(1);
  });
  expect(current).toHaveBeenCalledWith(key, { action: "validate_captcha" });
});

it("requests a score only at the final submit of a multipage form", async () => {
  const key = "multipage-key";
  const view = fixture([
    {
      "#tag": "af-form",
      ctrl: "afform",
      "#children": [
        {
          "#tag": "af-tabset",
          "page-nav-buttons": "true",
          "page-nav-submit-text": "Finish",
          "#children": [
            { "#tag": "af-tab", title: "First", "#children": [] },
            { "#tag": "af-tab", title: "Second", "#children": [widget(key)] },
          ],
        },
      ],
    },
  ]);
  const execute = vi.fn<() => Promise<string>>().mockResolvedValue("final");
  google(execute, key);
  await userEvent.click(await screen.findByRole("button", { name: "Next" }));
  expect(execute).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Finish" }));
  await waitFor(() => {
    expect(view.submissions()).toHaveLength(1);
  });
  expect(execute).toHaveBeenCalledOnce();
});
