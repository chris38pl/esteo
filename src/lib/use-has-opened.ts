import { useState } from "react";

/**
 * True from the first render in which `open` is true, and from then on.
 *
 * Mount a lazily loaded dialog (`next/dynamic`) only once it has been opened, so its code is
 * fetched on first use instead of with the page, and keep it mounted afterwards so the close
 * animation still runs.
 */
export function useHasOpened(open: boolean): boolean {
  const [hasOpened, setHasOpened] = useState(open);
  if (open && !hasOpened) {
    setHasOpened(true);
  }
  return hasOpened || open;
}
