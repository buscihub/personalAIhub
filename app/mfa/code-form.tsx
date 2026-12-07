"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { MfaFormState } from "./actions";

const initialState: MfaFormState = { error: null };

// Six-digit code form shared by verification and enrollment; `hidden` carries the values the
// action needs (where to go next and, for enrollment, the new factor's id).
export function CodeForm({
  action,
  hidden,
  submitLabel,
}: {
  action: (state: MfaFormState, formData: FormData) => Promise<MfaFormState>;
  hidden: Record<string, string>;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Field
        label="Codice a 6 cifre"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        required
        autoFocus
      />
      <FormMessage message={state.error} tone="error" />
      <Button type="submit" disabled={pending}>
        {pending ? "Verifica…" : submitLabel}
      </Button>
    </form>
  );
}
