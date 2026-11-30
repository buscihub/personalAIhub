"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { buttonClass, inputClass, labelClass } from "@/components/forms/styles";
import { requestReset, type ResetRequestState } from "./actions";

const initialState: ResetRequestState = { sent: false };

export function RequestResetForm() {
  const [state, formAction, pending] = useActionState(
    requestReset,
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className={labelClass}>
        Email
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          className={inputClass}
        />
      </label>
      <FormMessage message={state.error ?? null} tone="error" />
      <FormMessage
        message={
          state.sent
            ? "Se l'indirizzo è registrato, riceverai un'email con il link per scegliere una nuova password. Aprilo in questo stesso browser."
            : null
        }
        tone="info"
      />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Invio…" : "Invia il link"}
      </button>
    </form>
  );
}
