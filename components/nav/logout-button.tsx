"use client";

import { logout } from "@/app/auth/actions";
import { FormMessage } from "@/components/forms/form-message";
import { runAction } from "@/components/forms/run-action";
import { useFormAction } from "@/components/forms/use-form-action";
import { clearDraft } from "@/lib/modules/organizzazione/inbox/draft";

// Logout through the server action. The draft of the Inbox goes away with the session, and not
// before: if the request does not arrive one is still signed in, and the text must still be there.
// A client function, not the action itself: before the page is hydrated React keeps the submit and
// runs this later, while the browser's own POST would leave the draft behind.
export function LogoutButton() {
  const { state, pending, formProps } = useFormAction(logoutAndForgetDraft);
  return (
    <form
      {...formProps}
      className="flex items-center gap-2 md:flex-col-reverse md:items-end"
    >
      <FormMessage message={state?.error} tone="error" />
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-full px-3 text-sm font-medium text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Esci
      </button>
    </form>
  );
}

async function logoutAndForgetDraft() {
  try {
    await runAction(logout());
  } catch (redirect) {
    // logout() ends with a redirect to the login, the only exception runAction lets through: the
    // session is closed.
    clearDraft();
    throw redirect;
  }
  return { error: "Uscita non riuscita." };
}
