import { useId, type ComponentProps } from "react";

type Control =
  | ({ as?: "input" } & ComponentProps<"input">)
  | ({ as: "textarea" } & ComponentProps<"textarea">)
  | ({ as: "select" } & ComponentProps<"select">);

// A labelled form control: input (default), textarea or select, with the same look and the same
// accessible wiring. The text is 16px or more: below that iOS zooms the page on focus.
export function Field({
  label,
  error,
  as = "input",
  ...props
}: Control & { label: string; error?: string | null }) {
  const id = useId();
  const errorId = `${id}-error`;
  // The union above already made sure the props belong to this tag; TypeScript loses that link
  // once they are spread, so the tag is given the narrowest of the three types.
  const Tag = as as "input";
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Tag
        {...(props as ComponentProps<"input">)}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="min-h-11 w-full min-w-0 rounded-card border border-muted bg-surface px-4 py-2 text-base placeholder:text-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60 aria-invalid:border-danger"
      />
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
