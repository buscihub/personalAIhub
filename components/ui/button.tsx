import type { ComponentProps } from "react";

const VARIANTS = {
  primary:
    "border-transparent bg-accent text-on-accent enabled:hover:brightness-110",
  secondary: "border-border text-accent enabled:hover:bg-accent-soft",
  // Only for what cannot be undone. Red text, not a red block: the accent stays the only fill.
  danger: "border-border text-danger enabled:hover:border-danger",
};

export type ButtonVariant = keyof typeof VARIANTS;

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
      className={`min-h-11 rounded-full border px-5 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
