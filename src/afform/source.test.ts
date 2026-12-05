import { createQueryClient } from "../api/query";
import type { BundleVars } from "./bundle";
import { layoutSource, loadDefinition } from "./source";
import { isElement } from "./types";

const bundle: BundleVars = {
  url: "/bundle.json",
  forms: {
    afformA: { module: "afformA", title: "A", type: "form", autosave_draft: false, meta: {} },
  },
  blocks: {},
  attributeTypes: { "*": { "*": "text" } },
};

afterEach(() => {
  delete window.CRM.vars;
  vi.unstubAllGlobals();
});

describe("layoutSource", () => {
  it("defaults to auto and rejects unknown sources", () => {
    expect(layoutSource(null)).toBe("auto");
    expect(layoutSource("auto")).toBe("auto");
    expect(layoutSource("api")).toBe("api");
    expect(layoutSource("page")).toBe("page");
    expect(layoutSource("bundle")).toBe("bundle");
    expect(() => layoutSource("file")).toThrow('Unknown layout source "file"');
  });
});

describe("auto source resolution", () => {
  it("prefers page, then bundle, then falls back to api", async () => {
    const meta = { name: "afformA" };
    const form = { name: "afformA", title: "A", type: "form", meta, layout: [], strings: [] as [] };
    window.CRM.vars = { afreact: { layouts: { afformA: form }, bundle } };
    await expect(loadDefinition("afformA", "auto", createQueryClient())).resolves.toBe(form);
    expect(window.CRM.api4).not.toHaveBeenCalled();

    window.CRM.vars = { afreact: { bundle } };
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ afformA: { partials: { "~/afformA/afformA.aff.html": "<p>b</p>" } } }),
        ),
      );
    vi.stubGlobal("fetch", fetch);
    const fromBundle = await loadDefinition("afformA", "auto", createQueryClient());
    expect(fromBundle.layout).toEqual([{ "#tag": "p", "#children": [{ "#text": "b" }] }]);
    expect(fetch).toHaveBeenCalledTimes(1);

    delete window.CRM.vars;
    vi.mocked(window.CRM.api4).mockResolvedValueOnce([form]);
    await expect(loadDefinition("afformA", "auto", createQueryClient())).resolves.toBe(form);
    expect(window.CRM.api4).toHaveBeenCalledWith("Afreact", "getForm", { name: "afformA" });
  });
});

describe("loadDefinition", () => {
  it("reads layouts the page embedded and reports the ones it left out", async () => {
    const meta = { name: "afformA" };
    const form = { name: "afformA", title: "A", type: "form", meta, layout: [], strings: [] as [] };
    window.CRM.vars = { afreact: { layouts: { afformA: form } } };
    await expect(loadDefinition("afformA", "page", createQueryClient())).resolves.toBe(form);
    await expect(loadDefinition("afformB", "page", createQueryClient())).rejects.toThrow(
      'Form "afformB" does not exist or you may not open it.',
    );
    expect(window.CRM.api4).not.toHaveBeenCalled();
  });

  it("keeps a missing partial error local to the form that failed to preload", async () => {
    window.CRM.vars = {
      afreact: {
        layouts: {
          afformA: { error: "No layout for Afform module afblockA." },
        },
      },
    };
    await expect(loadDefinition("afformA", "auto", createQueryClient())).rejects.toThrow(
      "No layout for Afform module afblockA.",
    );
  });

  it("fails when the page provides nothing for the source", async () => {
    await expect(loadDefinition("afformA", "bundle", createQueryClient())).rejects.toThrow(
      'The page provides no layouts for source="bundle"',
    );
  });

  it("loads the module file once for every form on the page", async () => {
    window.CRM.vars = { afreact: { bundle } };
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ afformA: { partials: { "~/afformA/afformA.aff.html": "<p>x</p>" } } }),
        ),
      );
    vi.stubGlobal("fetch", fetch);
    const client = createQueryClient();
    const [first, second] = await Promise.all([
      loadDefinition("afformA", "bundle", client),
      loadDefinition("afformA", "bundle", client),
    ]);
    expect(first.layout).toEqual([{ "#tag": "p", "#children": [{ "#text": "x" }] }]);
    expect(second).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  // deviation:form-display-named
  it("names embedded displays as the server does for the other sources", async () => {
    window.CRM.vars = { afreact: { bundle } };
    const html =
      '<div><crm-search-display-table search-name="S" display-name="D" settings="{}"></crm-search-display-table>' +
      '<crm-search-display-list search-name="S" settings="{}"></crm-search-display-list></div>';
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ afformA: { partials: { "~/afformA/afformA.aff.html": html } } }),
          ),
        ),
    );
    vi.mocked(window.CRM.api4).mockImplementation((_entity: string, action: string) =>
      Promise.resolve([{ label: action === "get" ? "Contacts" : "Default list" }]),
    );
    const { layout } = await loadDefinition("afformA", "bundle", createQueryClient());
    const [root] = layout;
    const [table, list] = root && isElement(root) ? (root["#children"] ?? []) : [];
    expect(table && isElement(table) && table["display-label"]).toBe("Contacts");
    expect(list && isElement(list) && list["display-label"]).toBe("Default list");
    expect(window.CRM.api4).toHaveBeenCalledWith("SearchDisplay", "get", {
      select: ["label"],
      where: [
        ["name", "=", "D"],
        ["saved_search_id.name", "=", "S"],
      ],
    });
    expect(window.CRM.api4).toHaveBeenCalledWith("SearchDisplay", "getDefault", {
      savedSearch: "S",
      select: ["label"],
    });
  });

  it("loads no module file for forms the user may not open", async () => {
    window.CRM.vars = { afreact: { bundle: { ...bundle, url: null, forms: {} } } };
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(loadDefinition("afformA", "bundle", createQueryClient())).rejects.toThrow(
      'Form "afformA" does not exist or you may not open it.',
    );
    window.CRM.vars = { afreact: { bundle } };
    await expect(loadDefinition("afformB", "bundle", createQueryClient())).rejects.toThrow(
      'Form "afformB" does not exist or you may not open it.',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a failed module file request", async () => {
    window.CRM.vars = { afreact: { bundle } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 403 })));
    await expect(loadDefinition("afformA", "bundle", createQueryClient())).rejects.toThrow(
      "Loading /bundle.json failed: 403",
    );
  });

  it("rejects a module file of the wrong shape", async () => {
    window.CRM.vars = { afreact: { bundle } };
    const file = JSON.stringify({ afformA: { partials: "<af-form></af-form>" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(file)));
    await expect(loadDefinition("afformA", "bundle", createQueryClient())).rejects.toThrow(
      "/bundle.json is no Angular module file.",
    );
  });
});
