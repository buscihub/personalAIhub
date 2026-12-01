import Link from "next/link";
import { AreaBadge, type AreaBadgeProps } from "./area-badge";

export type TaskRowProps = {
  id: string;
  title: string;
  href: string;
  done: boolean;
  // Second line, already written ("ieri, priorità alta"). The row does not know what day it is:
  // "late" comes from whoever asked today() (rule 6).
  details?: string | null;
  late?: boolean;
  area?: AreaBadgeProps | null;
  // Server action behind the check. It receives `id` and `done`, the state to set (not "toggle":
  // a double tap or a resubmission ends in the same state).
  onCheck: (formData: FormData) => void | Promise<void>;
};

// A task in a list: check, then title, details and area (they open the task). Plain data only, so it
// works the same in every list. The check is a form: it works before the JavaScript loads.
// Rows go inside a <ul>; focus rings are drawn inside the row, where a rounded list cannot cut
// them.
export function TaskRow({
  id,
  title,
  href,
  done,
  details,
  late = false,
  area,
  onCheck,
}: TaskRowProps) {
  return (
    <li className="flex min-h-14 items-center gap-1 border-t border-border pr-3 first:border-t-0">
      <form action={onCheck} className="shrink-0">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="done" value={String(!done)} />
        <button
          type="submit"
          aria-label={`${done ? "Riapri" : "Completa"}: ${title}`}
          className="flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
        >
          <span
            className={`flex size-5.5 items-center justify-center rounded-full border-2 ${done ? "border-accent bg-accent text-on-accent" : "border-muted"}`}
          >
            {done && (
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-3.5 fill-none stroke-current stroke-[2.5]"
              >
                <path d="m3 8.5 3.5 3.5L13 4.5" />
              </svg>
            )}
          </span>
        </button>
      </form>
      <Link
        href={href}
        className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1 rounded-lg px-1 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
      >
        {/* The title has the whole width, the rest goes below it: next to a badge it would be
            left with a third of a phone. Three lines at most (screen readers get all of it, the
            task page too). */}
        <span
          className={`line-clamp-3 wrap-break-word ${done ? "text-muted line-through" : ""}`}
        >
          {title}
        </span>
        {(details || area) && (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {details && (
              <span
                className={`text-sm ${late ? "text-danger" : "text-muted"}`}
              >
                {/* Red is not enough on its own: the state is also said. */}
                {late && <span className="sr-only">In ritardo: </span>}
                {details}
              </span>
            )}
            {area && <AreaBadge {...area} />}
          </span>
        )}
      </Link>
    </li>
  );
}
