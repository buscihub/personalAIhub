"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { buttonClass, inputClass, labelClass } from "@/components/forms/styles";
import { setNewPassword, type NewPasswordState } from "../actions";

const initialState: NewPasswordState = { error: null };

export function NewPasswordForm() {
  const [state, formAction, pending] = useActionState(
    setNewPassword,
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className={labelClass}>
        Nuova password
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          className={inputClass}
        />
      </label>
      <label className={labelClass}>
        Ripeti la password
        <input
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          className={inputClass}
        />
      </label>
      <FormMessage message={state.error} tone="error" />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Salvataggio…" : "Salva la password"}
      </button>
    </form>
  );
}
