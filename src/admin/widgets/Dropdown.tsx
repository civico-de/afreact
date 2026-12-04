import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFollowButton } from "../../search/Menu";

const DropdownDismissContext = createContext<(() => void) | null>(null);

/** Closes the enclosing Dropdown popover without moving focus (e.g. before removing its owner). */
export function useDismissDropdown(): () => void {
  return useContext(DropdownDismissContext) ?? (() => {});
}

interface DropdownProps {
  buttonClass: string;
  /** The button's accessible name and tooltip. */
  title: string;
  label: ReactNode;
  alignRight?: boolean;
  groupClass?: string;
  onOpen?: () => void;
  /** The list items, rendered only while open, as core's af-gui-menu does. */
  children: (close: () => void) => ReactNode;
}

/** Closes the popover and puts the focus back on its button, found by id outside render. */
function closeMenu(id: string) {
  document.getElementById(id)?.hidePopover();
  document.getElementById(`${id}-button`)?.focus();
}

/**
 * A Bootstrap dropdown holding controls, as a disclosure: a native popover (light dismiss, top
 * layer) that Escape closes with focus back on its button.
 */
export function Dropdown({
  buttonClass,
  title,
  label,
  alignRight = false,
  groupClass = "btn-group",
  onOpen,
  children,
}: DropdownProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  useFollowButton(open, alignRight, list, button);

  useEffect(() => {
    const popover = list.current;
    const onToggle = (event: Event) => {
      setOpen(event instanceof ToggleEvent && event.newState === "open");
    };
    popover?.addEventListener("toggle", onToggle);
    return () => {
      popover?.removeEventListener("toggle", onToggle);
    };
  }, []);

  const dismiss = () => {
    document.getElementById(id)?.hidePopover();
  };
  const close = () => {
    closeMenu(id);
  };

  return (
    <div className={open ? `${groupClass} open` : groupClass}>
      <button
        ref={button}
        id={`${id}-button`}
        type="button"
        className={buttonClass}
        title={title}
        aria-label={title}
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        onClick={onOpen}
      >
        {label}
      </button>
      <ul
        ref={list}
        id={id}
        popover="auto"
        className={`dropdown-menu afreact-menu${alignRight ? " dropdown-menu-right" : ""}`}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        {open && (
          <DropdownDismissContext.Provider value={dismiss}>
            {children(close)}
          </DropdownDismissContext.Provider>
        )}
      </ul>
    </div>
  );
}
