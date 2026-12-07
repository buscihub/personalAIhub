"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Suspense,
  useEffect,
  useId,
  useRef,
  type FocusEvent,
  type RefObject,
} from "react";
import { LogoutButton } from "./logout-button";
import { MORE_PAGES, isActiveSection } from "./sections";

// "Altro" (ADR-0012): the pages that are not in the bar, and the way out.
//
// A button that opens a panel of plain links, not role="menu": that is for the commands of an
// application and changes how the keyboard works; with links Tab is what one expects.
// The panel is a native popover. The browser keeps the state and announces it on the button
// (expanded, collapsed), closes it with Esc or a tap outside, gives the focus back, and opens it
// before the JavaScript loads. It is drawn in the top layer: above the bottom bar, and with its
// own glass (inside another glass it would only blur that one).
export function MoreMenu() {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  // With Tab, or a screen reader, the focus can walk out of the open panel: it must not stay there
  // covering what has the focus. No target: the focus went nowhere (a tap, another window).
  function closeOnLeave({ currentTarget, relatedTarget }: FocusEvent) {
    if (relatedTarget && !currentTarget.contains(relatedTarget))
      panelRef.current?.hidePopover();
  }

  return (
    <div onBlur={closeOnLeave}>
      <button
        type="button"
        popoverTarget={id}
        className="flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-medium text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Altro
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-3.5 fill-none stroke-current stroke-2"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {/* Under the button: at the right edge of a phone, in the sidebar from md up. The position
          is written here because it is in the top layer, outside of the bar. No display class:
          it would show the panel when it is closed. */}
      <div
        ref={panelRef}
        id={id}
        popover="auto"
        className="inset-auto top-[calc(var(--spacing-safe-top)+3.5rem)] right-[calc(var(--spacing-safe-right)+0.5rem)] w-52 rounded-card border glass p-1 text-foreground md:top-[calc(var(--spacing-safe-top)+4rem)] md:right-auto md:left-[calc(var(--spacing-safe-left)+0.5rem)]"
      >
        <nav aria-label="Altro">
          <Suspense fallback={<MoreList pathname={null} />}>
            <MoreLinks panelRef={panelRef} />
          </Suspense>
        </nav>
        {/* The answer can come when the panel has been closed: the error must be seen. */}
        <LogoutButton onError={() => panelRef.current?.togglePopover(true)} />
      </div>
    </div>
  );
}

// usePathname suspends in the static shell of a route with a parameter, as in NavLinks.
function MoreLinks({
  panelRef,
}: {
  panelRef: RefObject<HTMLDivElement | null>;
}) {
  const pathname = usePathname();

  // Another page ("back" too), or the navigation itself gone with the logout: React may keep it
  // hidden (<Activity>), and the panel must not be open on return.
  useEffect(() => {
    const panel = panelRef.current;
    return () => panel?.hidePopover();
  }, [panelRef, pathname]);

  return (
    <MoreList
      pathname={pathname}
      // Right away, and for the page one is already on.
      onSelect={() => panelRef.current?.hidePopover()}
    />
  );
}

function MoreList({
  pathname,
  onSelect,
}: {
  pathname: string | null;
  onSelect?: () => void;
}) {
  return (
    <ul>
      {MORE_PAGES.map(({ href, label }) => {
        const active = pathname !== null && isActiveSection(href, pathname);
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onSelect}
              aria-current={active ? "page" : undefined}
              className="flex min-h-11 items-center rounded-full px-4 text-sm font-medium hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-[current=page]:bg-accent-soft aria-[current=page]:font-bold aria-[current=page]:text-accent"
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
