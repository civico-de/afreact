import { screen, waitFor } from "@testing-library/react";
import { mockApi, renderWithQuery } from "../test/render";
import { AfreactForm } from "./AfreactForm";
import { layoutProblems, nodeKind } from "./support";
import type { ElementNode } from "./types";

const asset = {
  element: "example-compiled-feed",
  moduleUrl: "/ext/example/feed.js",
};
const feed = { "#tag": "example-feed" };

function openForm(node: ElementNode) {
  mockApi({
    "Afreact.getForm": () => [{ name: "example", type: "search", layout: [node], strings: [] }],
    "Afform.prefill": () => [],
  });
  return renderWithQuery(<AfreactForm name="example" location={{ search: "", hash: "" }} />);
}

afterEach(() => {
  delete window.CRM.vars;
  vi.unstubAllGlobals();
});

it("uses the provider only for its registered empty element", () => {
  expect(nodeKind(feed)).toBe("unknown");
  window.CRM.vars = {
    afreact: {
      compiledElements: { "example-feed": asset, "af-form": asset, div: asset },
    },
  };
  expect(nodeKind({ ...feed, "#children": [] })).toBe("compiled");
  expect(layoutProblems([feed])).toEqual([]);
  expect(nodeKind({ "#tag": "af-form" })).toBe("form");
  expect(nodeKind({ "#tag": "div" })).toBe("element");
  expect(nodeKind({ ...feed, filter: "all" })).toBe("unknown");
  expect(nodeKind({ ...feed, "#children": [{ "#tag": "button" }] })).toBe("unknown");
  expect(nodeKind({ "#tag": "other-feed" })).toBe("unknown");
});

it("loads a compiled element once for two instances inside a native form", async () => {
  window.CRM.vars = {
    afreact: { compiledElements: { "example-feed": asset } },
  };
  const load = vi.fn(() => {
    customElements.define(
      asset.element,
      class extends HTMLElement {
        connectedCallback() {
          this.textContent = "Visible feed";
        }
      },
    );
  });
  vi.stubGlobal("importShim", load);
  openForm({ "#tag": "div", "#children": [feed, feed] });
  expect(await screen.findAllByText("Visible feed")).toHaveLength(2);
  expect(load).toHaveBeenCalledTimes(1);
});

it("shows a module error inside the form without changing renderer", async () => {
  window.CRM.vars = {
    afreact: { compiledElements: { "example-feed": asset } },
  };
  vi.stubGlobal("importShim", () => Promise.reject(new Error("Missing feed bundle")));
  const form = openForm(feed);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Missing feed bundle"));
  expect(form.container.querySelector(asset.element)).toBeNull();
});

it("reports an imported module that does not define the advertised element", async () => {
  const absent = { element: "example-missing-feed", moduleUrl: "/ext/example/missing.js" };
  window.CRM.vars = {
    afreact: { compiledElements: { "example-feed": absent } },
  };
  openForm(feed);
  const selector = 'script[type="module"][src$="/ext/example/missing.js"]';
  await waitFor(() => expect(document.head.querySelector(selector)).toBeInTheDocument());
  const script = document.head.querySelector(selector);
  script?.dispatchEvent(new Event("load"));
  script?.remove();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No extension defines the element example-missing-feed.",
  );
});
