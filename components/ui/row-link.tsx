import Link from "next/link";
import { AreaBadge, type AreaBadgeProps } from "./area-badge";

export type RowLinkProps = {
  title: string;
  href: string;
  // Second line, already written ("ieri, priorità alta").
  details?: string | null;
  area?: AreaBadgeProps | null;
  done?: boolean;
  late?: boolean;
};

// A row of a list inside its <ul>: thin lines between the rows.
export const rowClass =
  "flex min-h-14 items-center gap-1 border-t border-border pr-3 first:border-t-0";

// What opens the item of a row: title, details and area. The focus ring is drawn inside the row,
// where a rounded list cannot cut it.
export function RowLink({
  title,
  href,
  details,
  area,
  done = false,
  late = false,
}: RowLinkProps) {
  return (
    <Link
      href={href}
      className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1 rounded-lg px-1 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
    >
      {/* The title has the whole width, the rest goes below it: next to a badge it would be
          left with a third of a phone. Three lines at most (screen readers get all of it, the
          page of the item too). */}
      <span
        className={`line-clamp-3 wrap-break-word ${done ? "text-muted line-through" : ""}`}
      >
        {title}
      </span>
      {(details || area) && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {details && (
            <span className={`text-sm ${late ? "text-danger" : "text-muted"}`}>
              {/* Red is not enough on its own: the state is also said. */}
              {late && <span className="sr-only">In ritardo: </span>}
              {details}
            </span>
          )}
          {area && <AreaBadge {...area} />}
        </span>
      )}
    </Link>
  );
}
