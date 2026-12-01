import { metadata } from "../../test/searchMetadata";
import { actionableEntities, enabledJoins } from "./actionable";
import type { SearchInfo } from "./expr";

const search = (params: Partial<SearchInfo["api_params"]>, entity = "Contact"): SearchInfo => ({
  api_entity: entity,
  api_params: { version: 4, select: ["id"], ...params },
});

describe("actionableEntities", () => {
  it("lists the search's entity, its explicit joins and the targets of its FK fields", () => {
    const contact = search({
      select: ["id", "Contact_Email_contact_id_01.email"],
      join: [["Email AS Contact_Email_contact_id_01", "LEFT"]],
    });
    expect(actionableEntities(metadata, contact)).toEqual([
      { join: "", entity: "Contact", label: "Contacts" },
      { join: "Contact_Email_contact_id_01", entity: "Email", label: "Contact Emails" },
    ]);
    expect(actionableEntities(metadata, search({ select: ["id", "contact_id"] }, "Email"))).toEqual(
      [
        { join: "", entity: "Email", label: "Emails" },
        { join: "contact_id", entity: "Contact", label: "Contact ID" },
      ],
    );
  });

  it("leaves out excluded joins, what grouping aggregates and an ungrouped aggregate", () => {
    const excluded = search({ join: [["Email AS Contact_Email_contact_id_01", "EXCLUDE"]] });
    expect(actionableEntities(metadata, excluded).map((e) => e.join)).toEqual([""]);
    const grouped = search(
      { select: ["contact_id", "COUNT(id) AS n"], groupBy: ["contact_id"] },
      "Email",
    );
    expect(actionableEntities(metadata, grouped)).toEqual([
      { join: "contact_id", entity: "Contact", label: "Contact ID" },
    ]);
    expect(actionableEntities(metadata, search({ select: ["COUNT(id) AS n"] }))).toEqual([]);
  });
});

describe("enabledJoins", () => {
  const entities = [
    { join: "", entity: "Email", label: "Emails" },
    { join: "contact_id", entity: "Contact", label: "Contact ID" },
  ];

  it("keeps the saved joins that still exist, else the search's entity or the first", () => {
    expect(enabledJoins(entities, ["contact_id", "gone"])).toEqual(["contact_id"]);
    expect(enabledJoins(entities, [])).toEqual([]);
    expect(enabledJoins(entities, ["gone"])).toEqual([""]);
    expect(enabledJoins(entities, undefined)).toEqual([""]);
    expect(enabledJoins(entities.slice(1), undefined)).toEqual(["contact_id"]);
    expect(enabledJoins([], undefined)).toEqual([]);
  });
});
