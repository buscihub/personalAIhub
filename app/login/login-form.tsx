"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { buttonClass, inputClass, labelClass } from "@/components/forms/styles";
import { login, type LoginState } from "./actions";

const initialState: LoginState = { error: null };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState);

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
      <label className={labelClass}>
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </label>
      <FormMessage message={state.error} tone="error" />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Accesso…" : "Accedi"}
      </button>
    </form>
  );
}
