import { LogoutButton } from "./logout-button";
import { NavLinks } from "./nav-links";

// Navigation of the Organizzazione module, mobile-first (ADR-0007):
// - phone: app name and "Esci" in a top bar, the sections in a bar fixed at the bottom, where
//   the thumb reaches them;
// - from md (tablet) up: one sidebar, with name and "Esci" on top and the sections below.
// It is part of the static shell (ADR-0008): nothing personal here, the same for everyone.
export function AppNav() {
  return (
    <aside className="border-b border-border bg-surface md:sticky md:top-0 md:h-dvh md:w-56 md:shrink-0 md:border-r md:border-b-0">
      <div className="flex items-center justify-between py-1 pr-2 pl-4 md:py-4">
        <span className="font-semibold">Hub personale</span>
        <LogoutButton />
      </div>
      <nav
        aria-label="Sezioni"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface md:static md:border-t-0 md:bg-transparent md:px-3"
      >
        <NavLinks />
      </nav>
    </aside>
  );
}
