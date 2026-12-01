"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_SECTIONS, isActiveSection } from "./sections";

// The section links. A Client Component only because the active link depends on the current
// URL (usePathname). All the routes are static, so the pathname is known while prerendering:
// the links are part of the static shell, with no <Suspense> needed (ADR-0008).
// Phone: a row of six cells (floating glass bar); each is as wide as its word plus a share of the
// room left, so the long names fit (a little smaller below 360 px). From md (tablet) up: a
// vertical list.
export function NavLinks() {
  const pathname = usePathname();
  return (
    <ul className="pointer-events-auto flex h-nav-bar items-center rounded-full p-1 max-md:border max-md:glass md:h-auto md:flex-col md:items-stretch md:gap-1 md:p-0">
      {NAV_SECTIONS.map(({ href, label }) => {
        const active = isActiveSection(href, pathname);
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
