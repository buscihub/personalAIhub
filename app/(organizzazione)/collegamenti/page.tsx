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
              <span className="text-sm text-muted">
                Non configurato ({diagnose(label)})
              </span>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

// TEMPORARY (Vercel debugging, 02/12/2026): says why a variable is not used, never its value.
// Remove once the cause is found.
const VARIABLES: Record<string, string> = {
  Allenamento: "NOTION_TRAINING_URL",
  "Programmi alimentari": "NOTION_NUTRITION_URL",
};

function diagnose(label: string): string {
  const name = VARIABLES[label] ?? "?";
  const value = process.env[name];
  if (value === undefined) return `${name}: assente`;
  if (value === "") return `${name}: vuota`;
  const notes: string[] = [`${value.length} caratteri`];
  if (value.trim() !== value) notes.push("spazi ai bordi");
  if (/^["'`]/.test(value.trim())) notes.push("inizia con virgolette");
  if (value.includes("=") && !value.includes("://")) notes.push("contiene =");
  const url = URL.parse(value);
  notes.push(url ? `protocollo ${url.protocol}` : "non è un indirizzo");
  return `${name}: ${notes.join(", ")}`;
}
