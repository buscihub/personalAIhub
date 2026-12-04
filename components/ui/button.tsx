import Link from "next/link";
import type { ComponentProps } from "react";

const VARIANTS = {
  primary:
    "border-transparent bg-accent text-on-accent not-disabled:hover:brightness-110",
  secondary: "border-border text-accent not-disabled:hover:bg-accent-soft",
  // Only for what cannot be undone. Red text, not a red block: the accent stays the only fill.
  danger: "border-border text-danger not-disabled:hover:border-danger",
};

export type ButtonVariant = keyof typeof VARIANTS;

// The look of a button, also for a link that stands next to one. (not-disabled:, unlike enabled:,
// matches a link too.)
function buttonClass(variant: ButtonVariant, className: string) {
  return `min-h-11 rounded-full border px-5 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60 ${VARIANTS[variant]} ${className}`;
}

// type="button" by default: the HTML default ("submit") sends the form when nobody meant to.
export function Button({
  variant = "primary",
  type = "button",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={buttonClass(variant, className)}
      {...props}
    />
  );
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return (
    <Link
      className={buttonClass(
        variant,
        `inline-flex items-center justify-center ${className}`,
      )}
      {...props}
    />
  );
}
