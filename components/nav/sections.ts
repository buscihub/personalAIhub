import { AREAS_PATH, HOME_PATH, LINKS_PATH } from "@/lib/core/routes";

// The sections of the Organizzazione module (§1.2, §3.2), in navigation order.
export type NavSection = { href: string; label: string };

export const NAV_SECTIONS: readonly NavSection[] = [
  { href: HOME_PATH, label: "Oggi" },
  { href: "/inbox", label: "Inbox" },
  { href: "/task", label: "Task" },
  { href: "/note", label: "Note" },
  { href: "/calendario", label: "Calendario" },
  { href: "/revisioni", label: "Revisioni" },
];

// The pages of the menu "Altro" (ADR-0012): the bar has no room for a seventh cell.
export const MORE_PAGES: readonly NavSection[] = [
  { href: LINKS_PATH, label: "Collegamenti" },
  { href: AREAS_PATH, label: "Aree" },
];

// A section is active on its own page and on the pages below it (/task/123 keeps "Task" lit).
// The home page matches only itself, otherwise every path would light "Oggi" too. The check
// is on whole segments: /tasks is not under /task.
export function isActiveSection(href: string, pathname: string): boolean {
  if (href === HOME_PATH) return pathname === HOME_PATH;
  return pathname === href || pathname.startsWith(`${href}/`);
}
