import { Suspense } from "react";
import { LogoutButton } from "./logout-button";
import { NavLinks, SectionList } from "./nav-links";

// Navigation of the Organizzazione module, mobile-first (ADR-0007, ADR-0012):
// - phone: two glass layers above the content. App name and "Esci" in a bar that stays at the
//   top, the sections in a floating bar at the bottom, where the thumb reaches them;
// - from md (tablet) up: one solid sidebar, with name and "Esci" on top and the sections below.
// It is part of the static shell (ADR-0008): nothing personal here, the same for everyone.
//
// The glass is on the inner boxes, never on <aside>: backdrop-filter makes an element the
// containing block of its fixed descendants, and the bottom bar would stick to the top one.
export function AppNav() {
  return (
    <aside className="sticky top-0 z-10 md:h-dvh md:w-56 md:shrink-0 md:border-r md:border-border md:bg-surface">
      <div className="pt-safe-top max-md:border-b max-md:glass">
        <div className="flex items-center justify-between py-1 pr-2 pl-4 md:py-4">
          <span className="font-semibold">Hub personale</span>
          <LogoutButton />
        </div>
      </div>
      {/* Transparent, from edge to edge: only the bar inside is glass and takes the taps. */}
      <nav
        aria-label="Sezioni"
        className="pointer-events-none fixed inset-x-0 bottom-0 px-3 pb-nav-gap max-[22.5rem]:px-1 md:pointer-events-auto md:static md:pb-0"
      >
        <Suspense fallback={<SectionList pathname={null} />}>
          <NavLinks />
        </Suspense>
      </nav>
    </aside>
  );
}
