"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { requestReset, type ResetRequestState } from "./actions";

const initialState: ResetRequestState = { sent: false };

export function RequestResetForm() {
  const [state, formAction, pending] = useActionState(
    requestReset,
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
      />
      <FormMessage message={state.error ?? null} tone="error" />
      <FormMessage
        message={
          state.sent
            ? "Se l'indirizzo è registrato, riceverai un'email con il link per scegliere una nuova password. Aprilo in questo stesso browser."
            : null
        }
        tone="info"
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Invio…" : "Invia il link"}
      </Button>
    </form>
  );
}
