import { useEffect, useRef } from "react";
import { api4 } from "../api/civi";
import type { EntityDeclaration } from "./model";
import type { EntityItem } from "./types";

/** Civi\Afform\DuplicateContactCheck::getSettings() (6.21 and later). */
export interface SimilarContactSettings {
  checkSimilarContacts: boolean;
  checkSimilarMinLength?: number;
  /** Fields of each dedupe rule by the name ContactDupeCheck gives it. */
  dedupeRuleFields?: Record<string, string[]>;
}

export interface SimilarCheck {
  contactType: string;
  values: Record<string, string>;
}

export interface SimilarContact {
  id: number;
  display_name: string;
  "email_primary.email"?: string | null;
}

/**
 * afFieldset's duplicateCheckValues(): the rule's fields this item holds, or null where the check
 * does not apply. A loaded record is skipped, as core's comment intends. `deviation:similar-check-skips-loaded`
 */
export function similarCheck(
  settings: SimilarContactSettings | undefined,
  entity: EntityDeclaration | undefined,
  item: EntityItem | undefined,
): SimilarCheck | null {
  if (!settings?.checkSimilarContacts || !entity?.dupeCheckRule) return null;
  const fields = item?.fields ?? {};
  if (fields.id) return null;
  const email = item?.joins?.Email?.[0]?.email;
  const values: Record<string, string> = {};
  for (const name of settings.dedupeRuleFields?.[entity.dupeCheckRule] ?? []) {
    const value = name === "email" ? email : fields[name];
    if (typeof value === "string" && value) values[name] = value;
  }
  const preset = entity.data.contact_type;
  const contactType =
    entity.type === "Contact" && typeof preset === "string" ? preset : entity.type;
  return { contactType: contactType === "Contact" ? "" : contactType, values };
}

/** afDuplicateContacts' "begins with" lookup; empty when no value is long enough. */
export function similarWhere(check: SimilarCheck, minLength: number): unknown[][] {
  const where: unknown[][] = Object.entries(check.values)
    .filter(([, value]) => value.length >= minLength)
    .map(([name, value]) => [name === "email" ? "email_primary.email" : name, "LIKE", `${value}%`]);
  if (where.length && check.contactType) where.push(["contact_type", "=", check.contactType]);
  return where;
}

function escaped(text: string): string {
  const element = document.createElement("div");
  element.textContent = text;
  return element.innerHTML;
}

/** The notification afDuplicateContacts.html renders, as escaped HTML. */
export function similarMessage(contacts: SimilarContact[]): string {
  const items = contacts.map((contact) => {
    const url = window.CRM.url("civicrm/contact/view", { reset: 1, cid: contact.id });
    const email = contact["email_primary.email"];
    return `<li><a href="${escaped(url)}">${escaped(contact.display_name)}</a>${email ? ` ${escaped(email)}` : ""}</li>`;
  });
  const intro = ts(
    "If the contact you were trying to add is listed below, click their name to view or edit their record",
  );
  return `<em>${escaped(intro)}:</em><ul class="matching-contacts-actions">${items.join("")}</ul>`;
}

function close(message: unknown): void {
  if (typeof message === "object" && message !== null && "close" in message) {
    const { close: closing } = message;
    if (typeof closing === "function") closing.call(message);
  }
}

/** Warns about existing contacts like the one an entity fieldset holds, half a second after typing. */
export function useSimilarContacts(
  settings: SimilarContactSettings | undefined,
  entity: EntityDeclaration | undefined,
  item: EntityItem | undefined,
): void {
  const message = useRef<unknown>(null);
  const check = similarCheck(settings, entity, item);
  const key = check && JSON.stringify(check);
  useEffect(() => {
    if (!check || !settings) {
      // A record loaded since the last lookup leaves no warning about other values behind.
      close(message.current);
      message.current = null;
      return undefined;
    }
    let current = true;
    const timer = window.setTimeout(() => {
      const where = similarWhere(check, settings.checkSimilarMinLength ?? 3);
      if (!where.length) {
        close(message.current);
        message.current = null;
        return;
      }
      void api4<SimilarContact>("Contact", "get", {
        select: ["display_name", "email_primary.email"],
        where,
        orderBy: { sort_name: "ASC" },
        limit: 10,
      })
        .then((contacts) => {
          if (!current) return;
          close(message.current);
          message.current = null;
          if (!contacts.length) return;
          const title =
            contacts.length === 1 ? ts("Similar Contact Found") : ts("Similar Contacts Found");
          message.current = window.CRM.alert(similarMessage([...contacts]), title, "alert", {
            expires: false,
          });
        })
        .catch(() => undefined);
    }, 500);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [key]);
  useEffect(
    () => () => {
      close(message.current);
    },
    [],
  );
}
