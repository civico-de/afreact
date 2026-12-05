import { useContext, useRef } from "react";
import { AfreactForm } from "../../afform/AfreactForm";
import { layoutProblems } from "../../afform/support";
import { LIST_MENU_SETTINGS_NOTE } from "../../afform/AdminListMenu";
import { ClassicContext } from "../classic";
import { usePageHeading } from "../pageHeading";

/** afAdminList.html: FormBuilder's listing, itself the Afform afAdminFormList. */
export function FormList() {
  const classic = useContext(ClassicContext);
  const root = useRef<HTMLDivElement>(null);
  usePageHeading(root, ts("FormBuilder"));
  return (
    <div className="afadmin-list" ref={root}>
      <AfreactForm
        name="afAdminFormList"
        classicFallback={{
          url: `${classic}${window.location.hash}`,
          supports: (layout) =>
            layoutProblems(layout).every((note) => note === LIST_MENU_SETTINGS_NOTE),
        }}
      />
    </div>
  );
}
