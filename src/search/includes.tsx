import { createContext, useContext, type ReactNode } from "react";
import { EntityTags } from "../admin/widgets/EntityTags";
import { Unsupported } from "../afform/Unsupported";

type Data = Record<string, unknown>;

const texts = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

/** ~/afAdmin/afListPlacementColumn.html: a form's page route and the places it shows. */
function PlacementColumn({ data }: { data: Data }) {
  const route = typeof data.server_route === "string" ? data.server_route : "";
  const icons = texts(data["placement:icon"]);
  return (
    <ul className="list-unstyled">
      {route && (
        <li>
          <a
            href={window.CRM.url(route, undefined, data.is_public ? "front" : "back")}
            target="_blank"
          >
            <i className="crm-i fa-external-link" role="img" aria-hidden="true" /> {route}
          </a>
        </li>
      )}
      {texts(data["placement:label"]).map((label, index) => (
        <li key={index}>
          <i className={`crm-i ${text(icons[index]) || "fa-cog"}`} role="img" aria-hidden="true" />{" "}
          {text(label)}
        </li>
      ))}
    </ul>
  );
}

const isId = (id: unknown): id is number =>
  typeof id === "number" && Number.isSafeInteger(id) && id > 0;

export const MessageTagsSaved = createContext<((id: number, tagIds: number[]) => void) | null>(
  null,
);

/** The message_admin include reads the message template id and grouped tag ids from the row. */
function MessageTags({ data }: { data: Data }) {
  const saved = useContext(MessageTagsSaved);
  const id = data.id;
  const tags = data.tag_ids === null ? [] : data.tag_ids;
  if (!saved || !isId(id) || !Array.isArray(tags) || !tags.every(isId))
    return <Unsupported what="message template tag column requires id and tag_ids" />;
  return (
    <EntityTags
      key={id}
      size="xs"
      entityTable="civicrm_msg_template"
      entityId={id}
      tagIds={tags}
      onChange={(next) => {
        saved(id, next);
      }}
    />
  );
}

/** Core's own include templates of search display columns, each rendered from the row's values. */
export const INCLUDES: Record<string, (data: Data) => ReactNode> = {
  "~/crmMsgadm/tagsColumn.html": (data) => <MessageTags data={data} />,
  "~/afAdmin/afListPlacementColumn.html": (data) => <PlacementColumn data={data} />,
};
