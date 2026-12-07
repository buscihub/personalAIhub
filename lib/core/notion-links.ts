// The pages that stay on Notion until parts 2 and 3 (§1.5), in the order they are shown. The
// addresses are private: server-only variables, read while answering a request whose session has
// passed requireAal2(), and never while prerendering (ADR-0008).
export type NotionLink = { label: string; url: string | null };

// null: not configured. A variable that is missing and one that is not an address look the same
// on the page, and the value is never shown or logged.
export function notionLinks(): NotionLink[] {
  return [
    { label: "Allenamento", url: httpsUrl(process.env.NOTION_TRAINING_URL) },
    {
      label: "Programmi alimentari",
      url: httpsUrl(process.env.NOTION_NUTRITION_URL),
    },
  ];
}

// Only https. What comes back is the parsed address, not the text: what was checked is what is
// opened.
export function httpsUrl(value: string | undefined): string | null {
  const url = value ? URL.parse(value) : null;
  return url?.protocol === "https:" ? url.href : null;
}
