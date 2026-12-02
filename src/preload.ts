/** Fires a dynamic import once on hover/focus intent; resets on error so clicks can retry. */
export function preloader(load: () => Promise<unknown>): () => void {
  let started = false;
  return () => {
    if (started) return;
    started = true;
    void load().catch(() => {
      started = false;
    });
  };
}
