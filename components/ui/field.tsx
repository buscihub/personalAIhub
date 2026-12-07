"use client";

import { useId, useSyncExternalStore, type ComponentProps } from "react";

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
  const Tag = (as === "textarea" ? Textarea : as) as "input";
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

// When React takes over a <textarea> the server sent, it writes its text in it once more, over what
// was typed before this code arrived (an <input> is left as it is). So while it does, the text it
// is given is the one in the page: it is read by every attempt, also one React throws away and
// starts again, and no attempt changes it. Then `defaultValue` is the real one again, for a form
// that is reset. A controlled textarea (`value`) has its text from its own owner.
//
// autoComplete: on "back" or a reload a browser puts in the fields what they had when the page was
// left. That is not typed, it may be older than what is saved, and from here it looks the same.
function Textarea(props: ComponentProps<"textarea">) {
  const { id, value, defaultValue } = props;
  const text = useSyncExternalStore(
    subscribeToNothing,
    () => defaultValue,
    // On the server, and in the browser only for what the server sent.
    () => {
      if (typeof document === "undefined" || value !== undefined)
        return defaultValue;
      const sent = document.getElementById(id ?? "");
      return sent instanceof HTMLTextAreaElement ? sent.value : defaultValue;
    },
  );
  return <textarea autoComplete="off" {...props} defaultValue={text} />;
}

const subscribeToNothing = () => () => {};
