"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { setNewPassword, type NewPasswordState } from "../actions";

const initialState: NewPasswordState = { error: null };

export function NewPasswordForm() {
  const [state, formAction, pending] = useActionState(
    setNewPassword,
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field
        label="Nuova password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        required
      />
      <Field
        label="Ripeti la password"
        name="confirm"
        type="password"
        autoComplete="new-password"
        minLength={12}
        required
      />
      <FormMessage message={state.error} tone="error" />
      <Button type="submit" disabled={pending}>
        {pending ? "Salvataggio…" : "Salva la password"}
      </Button>
    </form>
  );
}
