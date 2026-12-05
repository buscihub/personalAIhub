import { RowLink, rowClass, type RowLinkProps } from "./row-link";

// The row does not know what day it is: "late" comes from whoever asked today() (rule 6).
export type TaskRowProps = RowLinkProps & {
  id: string;
  done: boolean;
  // Server action behind the check. It receives `id` and `done`, the state to set (not "toggle":
  // a double tap or a resubmission ends in the same state). Without it, no check: an empty space of
  // the same size keeps the titles aligned with the other rows.
  onCheck?: (formData: FormData) => void | Promise<void>;
};

// A task in a list: check, then title, details and area (they open the task). Plain data only, so it
// works the same in every list. The check is a form: it works before the JavaScript loads.
export function TaskRow({ id, done, onCheck, ...link }: TaskRowProps) {
  return (
    <li className={rowClass}>
      {onCheck ? (
        <form action={onCheck} className="shrink-0">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="done" value={String(!done)} />
          <button
            type="submit"
            aria-label={`${done ? "Riapri" : "Completa"}: ${link.title}`}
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
      ) : (
        <span aria-hidden="true" className="size-11 shrink-0" />
      )}
      <RowLink {...link} done={done} />
    </li>
  );
}
