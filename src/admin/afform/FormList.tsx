import { useRef } from "react";
import { AfreactForm } from "../../afform/AfreactForm";
import { usePageHeading } from "../pageHeading";

/** afAdminList.html: FormBuilder's listing, itself the Afform afAdminFormList. */
export function FormList() {
  const root = useRef<HTMLDivElement>(null);
  usePageHeading(root, ts("FormBuilder"));
  return (
    <div className="afadmin-list" ref={root}>
      <AfreactForm name="afAdminFormList" />
    </div>
  );
}
