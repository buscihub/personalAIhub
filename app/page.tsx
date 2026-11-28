import { Suspense } from "react";
import { logout } from "@/app/auth/actions";
import { requireAal2 } from "@/lib/core/session";

// Protected placeholder (aal2). The shell (title) is static and holds nothing personal; the session
// check and the user's data are the dynamic hole inside <Suspense> (ADR-0008).
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4">
      <h1 className="text-2xl font-semibold">Hub personale</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <SignedInPanel />
      </Suspense>
    </main>
  );
}

async function SignedInPanel() {
  const user = await requireAal2();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">In costruzione. Accesso come {user.email}.</p>
      <form action={logout}>
        <button type="submit" className="text-sm text-accent">
          Esci
        </button>
      </form>
    </div>
  );
}
