import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { LinkContent } from "./LinkContent";
import type { Link } from "./types";

export interface MenuProps {
  /** Classes of the wrapping `.btn-group`; Bootstrap's `open` is added while the menu shows. */
  groupClass?: string;
  /** Row menus mark their group as core does. */
  groupRole?: "group";
  buttonClass: string;
  /** Button content before the caret. */
  label: ReactNode;
  /** False for a menu button that is an icon alone, as afform_admin's gear. */
  caret?: boolean;
  /** Screen-reader text after the caret. */
  srLabel?: string;
  links: Link[];
  alignRight: boolean;
  itemClass?: (link: Link) => string | undefined;
  /** The accessible name of an item, where its text alone is not enough. */
  itemLabel?: (link: Link) => string | undefined;
  /** Items that stay in the menu, focusable, but do nothing. */
  isDisabled?: (link: Link) => boolean;
  onLinkClick?: (link: Link, event: MouseEvent<HTMLAnchorElement>) => void;
  /** Called on pointer/focus intent over an item, e.g. to preload a lazy dialog chunk. */
  onItemHover?: (link: Link) => void;
  /** Called as the menu opens, before it shows. */
  onOpen?: () => void;
  disabled?: boolean;
  buttonTitle?: string;
  /** Controls in the same `.btn-group` before the menu button. */
  prefix?: ReactNode;
  /**
   * List items before the links, as a filter input. With a header the popup is a list of plain
   * links (disclosure), as a menu may hold no input; its input belongs to the arrow keys' cycle.
   */
  header?: ReactNode;
}

/**
 * A Bootstrap dropdown as the menu button pattern: a native popover (light dismiss, top layer),
 * opened by click, Enter, Space or the arrow keys, closed by Escape with focus back on the button.
 * Handled keys stop at the menu, so Bootstrap's own dropdown keys on an open group stay out.
 */
export function Menu({
  groupClass = "btn-group",
  groupRole,
  buttonClass,
  label,
  caret = true,
  srLabel,
  links,
  alignRight,
  itemClass,
  itemLabel,
  isDisabled,
  onLinkClick,
  onItemHover,
  onOpen,
  disabled,
  buttonTitle,
  prefix,
  header,
}: MenuProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const focusOnOpen = useRef<"first" | "last">("first");
  const [open, setOpen] = useState(false);

  const plain = header !== undefined;
  const input = () => menu.current?.querySelector<HTMLInputElement>("li > input") ?? null;
  const items = () => {
    const found = [
      ...(menu.current?.querySelectorAll<HTMLElement>(plain ? "li > a[href]" : "[role=menuitem]") ??
        []),
    ];
    const filter = input();
    return filter ? [filter, ...found] : found;
  };

  useEffect(() => {
    const list = menu.current;
    const onToggle = (event: Event) => {
      setOpen(event instanceof ToggleEvent && event.newState === "open");
    };
    list?.addEventListener("toggle", onToggle);
    return () => {
      list?.removeEventListener("toggle", onToggle);
    };
  }, []);

  // The theme shows the menu only inside an open btn-group, so focus moves once that renders.
  useLayoutEffect(() => {
    if (!open) return;
    const all = items();
    (focusOnOpen.current === "last" ? all.at(-1) : all[0])?.focus();
    focusOnOpen.current = "first";
  }, [open]);

  // A list that loads after opening takes the focus once its first control shows.
  useLayoutEffect(() => {
    if (open && plain && document.activeElement === button.current) items()[0]?.focus();
  }, [open, plain, links]);

  useFollowButton(open, alignRight, menu, button, links.length);

  const openWith = (focus: "first" | "last") => {
    focusOnOpen.current = focus;
    if (open) {
      (focus === "last" ? items().at(-1) : items()[0])?.focus();
      return;
    }
    onOpen?.();
    menu.current?.showPopover();
  };

  const onButtonKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    openWith(event.key === "ArrowUp" ? "last" : "first");
  };

  const close = () => {
    menu.current?.hidePopover();
    button.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent) => {
    const all = items();
    const current = all.findIndex((item) => item === document.activeElement);
    // In the filter input, keys edit the text; the arrows move on to the links.
    const typing = event.target === input();
    if (typing && !["ArrowDown", "ArrowUp", "Escape", "Tab"].includes(event.key)) return;
    const move = (index: number) => {
      event.preventDefault();
      event.stopPropagation();
      all[(index + all.length) % all.length]?.focus();
    };
    if (event.key === "ArrowDown") move(current + 1);
    else if (event.key === "ArrowUp") move((current === -1 ? all.length : current) - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(all.length - 1);
    else if ((event.key === "Enter" || event.key === " ") && !all[current]?.hasAttribute("href")) {
      // Items without a link (bulk actions) activate like buttons.
      event.preventDefault();
      event.stopPropagation();
      all[current]?.click();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab" && !plain) menu.current?.hidePopover();
  };

  return (
    <div className={open ? `${groupClass} open` : groupClass} role={groupRole}>
      {prefix}
      <button
        ref={button}
        type="button"
        className={buttonClass}
        aria-haspopup={plain ? undefined : "true"}
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        disabled={disabled}
        title={buttonTitle}
        onClick={onOpen}
        onKeyDown={onButtonKeyDown}
      >
        {label}
        {caret && <span className="caret" />}
        {srLabel && <span className="sr-only">{srLabel}</span>}
      </button>
      <ul
        ref={menu}
        id={id}
        popover="auto"
        role={plain ? undefined : "menu"}
        className={`dropdown-menu afreact-menu${alignRight ? " dropdown-menu-right" : ""}`}
        onKeyDown={onMenuKeyDown}
        onBlur={(event) => {
          // A disclosure closes once the focus leaves it by Tab.
          const next = event.relatedTarget;
          if (plain && next instanceof Node && !menu.current?.contains(next))
            menu.current?.hidePopover();
        }}
      >
        {header}
        {links.map((link, index) =>
          link.heading !== undefined ? (
            <li key={index} role="presentation" className="dropdown-header">
              {link.heading}
            </li>
          ) : link.separator ? (
            plain ? (
              <li key={index} className="divider" aria-hidden="true" />
            ) : (
              <li key={index} role="separator" className="divider" />
            )
          ) : (
            <li key={index} role={plain ? undefined : "none"} className={itemClass?.(link)}>
              <a
                role={plain ? undefined : "menuitem"}
                tabIndex={plain ? undefined : -1}
                href={link.url}
                target={link.target}
                title={link.title}
                aria-label={itemLabel?.(link)}
                aria-disabled={isDisabled?.(link) ? true : undefined}
                onPointerEnter={
                  onItemHover
                    ? () => {
                        onItemHover(link);
                      }
                    : undefined
                }
                onFocus={
                  onItemHover
                    ? () => {
                        onItemHover(link);
                      }
                    : undefined
                }
                onClick={(event) => {
                  if (isDisabled?.(link)) {
                    event.preventDefault();
                    return;
                  }
                  onLinkClick?.(link, event);
                  menu.current?.hidePopover();
                }}
              >
                <LinkContent link={link} />
              </a>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

/** The top layer ignores the btn-group's position, so an open popover follows its button by hand. */
export function useFollowButton(
  open: boolean,
  alignRight: boolean,
  menu: RefObject<HTMLElement | null>,
  button: RefObject<HTMLElement | null>,
  itemCount?: number,
): void {
  useLayoutEffect(() => {
    const list = menu.current;
    const anchor = button.current;
    const following = open && list && anchor ? window : null;
    let frame = 0;
    const place = () => {
      if (list && anchor) placeMenu(list, anchor, alignRight);
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    if (following) place();
    following?.addEventListener("scroll", schedule, { capture: true, passive: true });
    following?.addEventListener("resize", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      following?.removeEventListener("scroll", schedule, true);
      following?.removeEventListener("resize", schedule);
    };
  }, [open, alignRight, menu, button, itemCount]);
}

function placeMenu(list: HTMLElement, anchor: HTMLElement, alignRight: boolean) {
  const box = anchor.getBoundingClientRect();
  const docHeight = document.documentElement.clientHeight;
  const height =
    window.innerHeight > 0 && docHeight > 0
      ? Math.min(window.innerHeight, docHeight)
      : docHeight || window.innerHeight;
  const width = document.documentElement.clientWidth;
  // deviation:actions-menu-in-viewport
  // A long menu scrolls within the viewport; one that fits better above its button goes there.
  const below = height - box.bottom - 8;
  const above = box.top - 8;
  const flip = list.scrollHeight > below && above > below;
  // Keep the preferred edge when there is room, otherwise slide the menu inside the viewport.
  const menuWidth = list.offsetWidth;
  const right =
    alignRight ||
    (width > 0 &&
      menuWidth > 0 &&
      box.left + menuWidth > width - 8 &&
      box.right > width - box.left);
  list.style.top = flip ? "auto" : `${String(box.bottom)}px`;
  list.style.bottom = flip ? `${String(height - box.top)}px` : "auto";
  list.style.maxHeight = `${String(Math.max(flip ? above : below, 0))}px`;
  const edge = right ? width - box.right : box.left;
  const inset = width && menuWidth ? Math.max(8, Math.min(edge, width - menuWidth - 8)) : edge;
  list.style.left = right ? "auto" : `${String(inset)}px`;
  list.style.right = right ? `${String(inset)}px` : "auto";
}
