"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_SECTIONS, isActiveSection } from "./sections";

// The section links. A Client Component only because the active link depends on the current
// URL (usePathname). All the routes are static, so the pathname is known while prerendering:
// the links are part of the static shell, with no <Suspense> needed (ADR-0008).
// Phone: a row of six equal cells (bottom bar). From md (tablet) up: a vertical list.
export function NavLinks() {
  const pathname = usePathname();
  return (
    <ul className="grid grid-cols-6 md:flex md:flex-col md:gap-1">
      {NAV_SECTIONS.map(({ href, label }) => {
        const active = isActiveSection(href, pathname);
        return (
          <li key={href}>
            <Link
              href={href}
              // Screen readers announce "current page"; the same attribute drives the style,
              // so what is seen and what is announced cannot disagree. Not by colour alone: a
              // line on top in the bottom bar, a filled background in the sidebar.
              aria-current={active ? "page" : undefined}
              className="flex min-h-12 items-center justify-center border-t-2 border-transparent px-1 text-xs font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-[current=page]:border-accent aria-[current=page]:text-accent md:justify-start md:rounded-md md:border-t-0 md:px-3 md:text-sm md:aria-[current=page]:bg-accent-soft"
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
