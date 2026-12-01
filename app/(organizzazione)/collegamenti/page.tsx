import type { Metadata } from "next";
import { Suspense } from "react";
import { ExternalLink } from "@/components/ui/external-link";
import { rowClass } from "@/components/ui/row-link";
import { notionLinks } from "@/lib/core/notion-links";
import { LINKS_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";

export const metadata: Metadata = { title: "Collegamenti · Hub personale" };

export default function LinksPage() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Collegamenti</h1>
      <p className="text-muted">Quello che per ora resta su Notion.</p>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <Links />
      </Suspense>
    </>
  );
}

async function Links() {
  await requireAal2(LINKS_PATH);

  return (
    <ul
      aria-label="Pagine su Notion"
      className="overflow-hidden rounded-card border border-border bg-surface"
    >
      {notionLinks().map(({ label, url }) => (
        <li key={label} className={`${rowClass} pl-3`}>
          {url ? (
            <ExternalLink
              href={url}
              className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-1 py-2 hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            >
              <span className="font-medium">{label}</span>
              <span className="text-sm text-accent">
                Apri <span aria-hidden="true">↗</span>
                <span className="sr-only">in una nuova scheda</span>
              </span>
            </ExternalLink>
          ) : (
            <p className="flex min-h-14 flex-1 items-center justify-between gap-3 px-1 py-2">
              <span className="font-medium">{label}</span>{" "}
              <span className="text-sm text-muted">Non configurato</span>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
