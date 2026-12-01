import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "@/app/auth/actions";
import { FormMessage } from "@/components/forms/form-message";
import { authPageClass, textActionClass } from "@/components/forms/styles";
import { getFactorStatus } from "@/lib/core/auth";
import {
  MFA_ENROLL_PATH,
  afterMfaPath,
  mfaPathWithNext,
} from "@/lib/core/routes";
import { requireUser } from "@/lib/core/session";
import { verifyMfa } from "../actions";
import { CodeForm } from "../code-form";
import { UNAVAILABLE_MESSAGE } from "../messages";

export const metadata: Metadata = { title: "Verifica · Hub personale" };

// Second step of the login (and of the password recovery, ADR-0009). Static shell; the session
// and the factors are read in the dynamic hole inside <Suspense> (ADR-0008).
export default function MfaVerifyPage({
  searchParams,
}: PageProps<"/mfa/verify">) {
  return (
    <main className={authPageClass}>
      <h1 className="text-3xl font-bold tracking-tight">
        Verifica in due passaggi
      </h1>
      <p className="text-sm text-muted">
        Inserisci il codice che Google Authenticator mostra per Hub personale.
      </p>
      <Suspense fallback={<p className="text-sm text-muted">Verifica…</p>}>
        <VerifyStep searchParams={searchParams} />
      </Suspense>
      <form action={logout}>
        <button type="submit" className={textActionClass}>
          Esci
        </button>
      </form>
    </main>
  );
}

async function VerifyStep({
  searchParams,
}: Pick<PageProps<"/mfa/verify">, "searchParams">) {
  const { next } = await searchParams;
  const target = afterMfaPath(typeof next === "string" ? next : null);

  const user = await requireUser();
  if (user.aal === "aal2") redirect(target);

  const factors = await getFactorStatus();
  if (!factors)
    return <FormMessage message={UNAVAILABLE_MESSAGE} tone="error" />;
  if (!factors.hasVerifiedFactor) {
    redirect(mfaPathWithNext(MFA_ENROLL_PATH, target));
  }
  return (
    <CodeForm
      action={verifyMfa}
      hidden={{ next: target }}
      submitLabel="Verifica"
    />
  );
}
