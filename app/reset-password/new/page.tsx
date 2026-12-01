import type { Metadata } from "next";
import { Suspense } from "react";
import { authPageClass } from "@/components/forms/styles";
import { AFTER_RECOVERY_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { NewPasswordForm } from "./new-password-form";

export const metadata: Metadata = { title: "Nuova password · Hub personale" };

// Reached from the recovery link: /auth/confirm opens an aal1 session, /mfa/verify upgrades it
// to aal2 with the TOTP code and comes back here (ADR-0009). Static shell; the session check
// and the form are the dynamic hole inside <Suspense> (ADR-0008).
export default function NewPasswordPage() {
  return (
    <main className={authPageClass}>
      <h1 className="text-3xl font-bold tracking-tight">Nuova password</h1>
      <Suspense fallback={<p className="text-sm text-muted">Verifica…</p>}>
        <ProtectedForm />
      </Suspense>
    </main>
  );
}

async function ProtectedForm() {
  await requireAal2(AFTER_RECOVERY_PATH);
  return <NewPasswordForm />;
}
