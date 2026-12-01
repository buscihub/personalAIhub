import type { ComponentProps } from "react";

// A link out of the app, in a new tab so that the app stays where it is. noopener: the page it
// opens gets no handle on this one; noreferrer: nor the address it was opened from.
export function ExternalLink(
  props: Omit<ComponentProps<"a">, "target" | "rel">,
) {
  return <a {...props} target="_blank" rel="noopener noreferrer" />;
}
