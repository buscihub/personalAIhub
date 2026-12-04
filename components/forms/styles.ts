// Shared classes. Fields and buttons are components (components/ui/).

// The auth pages (login, second factor, password reset).
export const authPageClass =
  "mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4 pt-[calc(var(--spacing-safe-top)+2rem)] pb-[calc(var(--spacing-nav-gap)+1.25rem)]";
// A quiet action: a link, or a button that looks like one. Still 44 px high for the finger.
export const textActionClass =
  "inline-flex min-h-11 items-center self-start rounded-lg text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
// The line that opens a <details>: same target, with the browser's own triangle.
export const summaryClass =
  "min-h-11 cursor-pointer content-center rounded-lg text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
