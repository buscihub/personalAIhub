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
//
// `onError`: it did not work, and the message is there.
export function LogoutButton({ onError }: { onError: () => void }) {
  // Only an error comes back: a logout that works ends with a redirect.
  const { state, pending, formProps } = useFormAction(
    logoutAndForgetDraft,
    onError,
  );
  return (
    <form {...formProps}>
      {/* aria-disabled, not disabled: a disabled button loses the focus, and after an error the
          keyboard would start again from the top. useFormAction ignores the second submit. */}
      <button
        type="submit"
        aria-disabled={pending}
        className="flex min-h-11 w-full items-center rounded-full px-4 text-sm font-medium hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-disabled:opacity-60"
      >
        Esci
      </button>
      <div className="px-4 not-empty:pt-1 not-empty:pb-2">
        <FormMessage message={state?.error} tone="error" />
      </div>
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
