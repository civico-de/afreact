import { onButtonKey } from "./keys";

/** Core's clear link, with the role and keys that make it reachable from the keyboard. */
// deviation:clear-link-button
export function ClearButton({
  onClear,
  hidden = false,
}: {
  onClear: () => void;
  hidden?: boolean;
}) {
  return (
    <a
      role="button"
      tabIndex={hidden ? -1 : 0}
      aria-hidden={hidden || undefined}
      className="crm-hover-button"
      title={ts("Clear")}
      aria-label={ts("Clear")}
      // Date.html keeps the space of an unset date's clear link.
      style={hidden ? { visibility: "hidden" } : undefined}
      onClick={onClear}
      onKeyDown={onButtonKey(onClear)}
    >
      <i className="crm-i fa-times" aria-hidden="true" />
    </a>
  );
}
