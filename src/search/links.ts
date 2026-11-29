import { useEffect, useEffectEvent, useRef, type MouseEvent } from "react";
import { onButtonKey } from "../keys";
import type { Link, RunPage } from "./types";

/** onClickLink() of searchDisplayTasksTrait: a task link runs its task instead of navigating. */
export function onLinkClick(link: Link, event: MouseEvent<HTMLAnchorElement>) {
  if (link.task) event.preventDefault();
}

const clickOnKey = onButtonKey((event) => {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.click();
});

/** A task link has no href, so it takes focus and Enter or Space as a button. */
export function taskLinkProps(link: Link) {
  return link.task ? { role: "button", tabIndex: 0, onKeyDown: clickOnKey } : {};
}

const SUCCESS = "crmPopupFormSuccess crmFormSuccess";

/**
 * searchDisplayBaseTrait refreshes a display when a popup form of it, or of the form around
 * it, succeeds. CRM.popup announces that with jQuery events on the link, which bubble up here.
 */
export function useFormSuccess(element: HTMLElement | null, refresh: () => void) {
  const onSuccess = useEffectEvent(refresh);
  useEffect(() => {
    const target = element ? window.CRM.$(element.closest("form") ?? element) : null;
    const handler = () => {
      onSuccess();
    };
    target?.on(SUCCESS, handler);
    return () => {
      target?.off(SUCCESS, handler);
    };
  }, [element]);
}

/** A toolbar link marked autoOpen opens its form when the display's first run finds nothing. */
export function useAutoOpen(page: RunPage | undefined, refresh: () => void) {
  const onSuccess = useEffectEvent(refresh);
  const checked = useRef(false);
  useEffect(() => {
    if (!page || checked.current) return;
    checked.current = true;
    if (page.rows.length) return;
    for (const link of page.toolbar) {
      if (link.autoOpen && link.url)
        window.CRM.loadForm(link.url).on("crmFormSuccess", () => {
          onSuccess();
        });
    }
  }, [page]);
}
