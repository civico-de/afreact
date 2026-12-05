import { screen } from "@testing-library/react";
import { vi } from "vitest";
import { mockApi, renderWithQuery } from "../../test/render";
import { ClassicContext } from "../classic";
import { FormList } from "./FormList";

it("opens a customized listing with an unknown include in the classic FormBuilder before any search runs", async () => {
  const location = { hash: "#/?tab=block", search: "", replace: vi.fn() };
  vi.stubGlobal("location", location);
  try {
    const calls = mockApi({
      "Afreact.getForm": () => [
        {
          name: "afAdminFormList",
          type: "system",
          strings: [],
          layout: [
            {
              "#tag": "crm-search-display-table",
              "search-name": "S",
              "display-name": "D",
              settings: { columns: [{ type: "include", path: "~/site/custom.html" }] },
            },
          ],
        },
      ],
    });
    renderWithQuery(
      <ClassicContext value="/civicrm/admin/afform/classic">
        <FormList />
      </ClassicContext>,
    );
    const classic = "/civicrm/admin/afform/classic#/?tab=block";
    expect(await screen.findByRole("link", { name: "Open the classic builder." })).toHaveAttribute(
      "href",
      classic,
    );
    expect(location.replace).toHaveBeenCalledWith(classic);
    expect(calls.map((x) => x.call)).toEqual(["Afreact.getForm"]);
  } finally {
    vi.unstubAllGlobals();
  }
});
