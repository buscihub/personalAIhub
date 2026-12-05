"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { FormMessage } from "@/components/forms/form-message";
import { runAction } from "@/components/forms/run-action";
import { Button } from "./button";

export type ConfirmResult = { error: string | null };

// A button that asks before doing something that cannot be undone. Built on the native <dialog>
// (ADR-0012): showModal() gives the focus trap, the inert page behind, Esc and role="dialog".
// `fields` become hidden inputs of the form: the action reads them from its FormData.
// `children` are more fields of the same form, between the text and the buttons (e.g. a reason).
// `variant`: "danger" (the default) for what cannot be undone; "default" for a choice that can be
// changed later, which is asked anyway because it has something to fill in.
// On an error, returned or thrown, the dialog stays open and shows it; otherwise it closes.
export function ConfirmDialog({
  triggerLabel,
  title,
  description,
  confirmLabel,
  fields,
  action,
  children,
  variant = "danger",
}: {
  triggerLabel: string;
  title: string;
  description: string;
  confirmLabel: string;
  fields: Record<string, string>;
  action: (formData: FormData) => Promise<ConfirmResult>;
  children?: ReactNode;
  variant?: "danger" | "default";
}) {
  const danger = variant === "danger";
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);

  // Next keeps the visited pages mounted but hidden (React <Activity>): after a "back" with the
  // dialog open, the question would still be there on return. Effects are cleaned up when a page
  // is hidden, so that is where it closes.
  useEffect(() => {
    const dialog = dialogRef.current;
    return () => dialog?.close();
  }, []);

  async function submit(formData: FormData) {
    setError(null);
    const result = await runAction(action(formData));
    if (result.error) setError(result.error);
    else dialogRef.current?.close();
  }

  return (
    <>
      <Button
        ref={triggerRef}
        variant={danger ? "danger" : "secondary"}
        aria-haspopup="dialog"
        onClick={() => {
          setError(null);
          dialogRef.current?.showModal();
        }}
      >
        {triggerLabel}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        // The browser gives the focus back to what had it before; Safari does not focus a button
        // when it is clicked, so there it would be lost.
        onClose={() => triggerRef.current?.focus()}
        className="m-auto w-full max-w-[min(24rem,calc(100%-2rem))] rounded-card border glass p-5 text-foreground backdrop:bg-scrim"
      >
        <form action={submit} className="flex flex-col gap-3">
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {title}
          </h2>
          <p id={`${id}-description`} className="wrap-break-word">
            {description}
          </p>
          {children}
          <FormMessage message={error} tone="error" />
          {/* "Annulla" before the button that confirms: showModal() focuses the first control (a
              field of `children`, if any), and Enter must not delete. */}
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => dialogRef.current?.close()}
            >
              Annulla
            </Button>
            <ConfirmButton
              label={confirmLabel}
              variant={danger ? "danger" : "primary"}
            />
          </div>
        </form>
      </dialog>
    </>
  );
}

// useFormStatus reads the form above it: while the action runs a second tap does nothing.
function ConfirmButton({
  label,
  variant,
}: {
  label: string;
  variant: "danger" | "primary";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending}>
      {label}
    </Button>
  );
}
