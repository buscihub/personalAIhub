"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_SECTIONS, isActiveSection } from "./sections";

// The section links. A Client Component only because the active link depends on the current
// URL (usePathname). On a static route the pathname is known while prerendering; on one with a
// parameter (/task/[id]) it is not, and usePathname suspends: AppNav wraps this in <Suspense> with
// the same links, none of them active, so they are in every static shell (ADR-0008).
export function NavLinks() {
  return <SectionList pathname={usePathname()} />;
}

// Phone: a row of six cells (floating glass bar); each is as wide as its word plus a share of the
// room left, so the long names fit (a little smaller below 360 px). From md (tablet) up: a
// vertical list.
export function SectionList({ pathname }: { pathname: string | null }) {
  return (
    <ul className="pointer-events-auto flex h-nav-bar items-center rounded-full p-1 max-md:border max-md:glass md:h-auto md:flex-col md:items-stretch md:gap-1 md:p-0">
      {NAV_SECTIONS.map(({ href, label }) => {
        const active = pathname !== null && isActiveSection(href, pathname);
        return (
          <li key={href} className="flex-auto">
            <Link
              href={href}
              // Screen readers announce "current page"; the same attribute drives the style,
              // so what is seen and what is announced cannot disagree. Not by colour alone: the
              // current section is also bolder.
              aria-current={active ? "page" : undefined}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-xs font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-[current=page]:bg-accent-soft aria-[current=page]:font-bold aria-[current=page]:text-accent max-[22.5rem]:text-[0.6875rem] md:justify-start md:px-4 md:text-sm"
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
