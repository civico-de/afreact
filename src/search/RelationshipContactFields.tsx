import { EntityRefInput } from "./EntityRefInput";
import { fieldEditableInfo, type RelationshipType } from "./searchTasks";
import type { Row } from "./types";

const NO_ROW: Row = { key: "", columns: [] };

/** The contact on the chosen relationship/role type, as crm-autocomplete on the type's contact type. */
const contactInfo = (type: RelationshipType) => ({
  ...fieldEditableInfo("Relationship", {
    name: "contact_id",
    label: ts("Contact"),
    input_type: "EntityRef",
    data_type: "Integer",
    fk_entity: type.contact_type,
  }),
  nullable: false,
});

interface RelationshipContactFieldsProps {
  idPrefix: string;
  typeLabel: string;
  types: RelationshipType[];
  type: string;
  chosen: RelationshipType | undefined;
  typeDisabled: boolean;
  contactId: number | null;
  onTypeChange: (next: string) => void;
  onContactChange: (next: number | null) => void;
}

/** Shared relationship/role type select + contact EntityRef pair used by RelationshipDialog and CaseRoleDialog. */
export function RelationshipContactFields({
  idPrefix,
  typeLabel,
  types,
  type,
  chosen,
  typeDisabled,
  contactId,
  onTypeChange,
  onContactChange,
}: RelationshipContactFieldsProps) {
  return (
    <>
      <div className="form-inline">
        <label htmlFor={`${idPrefix}-type`}>
          {typeLabel} <i className="crm-marker">*</i>
        </label>{" "}
        <select
          id={`${idPrefix}-type`}
          className="form-control"
          required
          disabled={typeDisabled}
          value={type}
          onChange={(event) => {
            onTypeChange(event.target.value);
          }}
        >
          <option value="">{ts("- select -")}</option>
          {types.map((item) => (
            <option key={item.id} value={item.id} title={item.description ?? undefined}>
              {item.text}
            </option>
          ))}
        </select>
      </div>
      <div className="form-inline">
        <label id={`${idPrefix}-contact-label`} htmlFor={`${idPrefix}-contact`}>
          {ts("Contact")} <i className="crm-marker">*</i>
        </label>{" "}
        {chosen ? (
          <EntityRefInput
            key={chosen.id}
            kind="entityref"
            multiple={false}
            info={contactInfo(chosen)}
            row={NO_ROW}
            value={contactId}
            nullable={false}
            labelId={`${idPrefix}-contact-label`}
            common={{
              id: `${idPrefix}-contact`,
              required: true,
              "aria-invalid": undefined,
              "aria-describedby": undefined,
            }}
            params={{ filters: { contact_sub_type: chosen.contact_sub_type ?? null } }}
            onChange={(next) => {
              onContactChange(typeof next === "number" ? next : null);
            }}
          />
        ) : (
          <input id={`${idPrefix}-contact`} className="form-control" disabled />
        )}
      </div>
    </>
  );
}
