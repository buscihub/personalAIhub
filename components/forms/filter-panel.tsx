import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { summaryClass, textActionClass } from "./styles";

// A GET form: the filters are in the URL, so a filtered list can be reloaded, bookmarked and
// reached with "back". Closed, because on a phone the fields would push the list off the screen:
// the line that opens it says what is filtering, and the way out is next to it.
// `active` are the active filters in words; `children` the fields.
export function FilterPanel({
  listPath,
  active,
  children,
}: {
  listPath: string;
  active: string[];
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <details>
        <summary className={summaryClass}>
          {active.length > 0 ? `Filtri: ${active.join(", ")}` : "Filtri"}
        </summary>
        <Form action={listPath} className="flex flex-col gap-4 pt-2">
          <div className="grid gap-4 sm:grid-cols-3">{children}</div>
          <Button type="submit" variant="secondary" className="self-start">
            Applica
          </Button>
        </Form>
      </details>
      {active.length > 0 && (
        <Link href={listPath} className={textActionClass}>
          Togli i filtri
        </Link>
      )}
    </div>
  );
}
