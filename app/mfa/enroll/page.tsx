import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "@/app/auth/actions";
import { FormMessage } from "@/components/forms/form-message";
import { authPageClass, textActionClass } from "@/components/forms/styles";
import { getFactorStatus, startTotpEnrollment } from "@/lib/core/auth";
import {
  MFA_VERIFY_PATH,
  afterMfaPath,
  mfaPathWithNext,
} from "@/lib/core/routes";
import { requireUser } from "@/lib/core/session";
import { confirmEnrollment } from "../actions";
import { CodeForm } from "../code-form";
import { UNAVAILABLE_MESSAGE } from "../messages";

export const metadata: Metadata = {
  title: "Attiva la verifica in due passaggi · Hub personale",
};

// First (and only) TOTP enrollment, reachable only with zero verified factors (ADR-0002).
// The static shell holds only fixed text: the QR code and the secret are personal, so they are
// created and rendered in the dynamic hole inside <Suspense>, at request time and never cached
// (ADR-0008).
export default function MfaEnrollPage({
  searchParams,
}: PageProps<"/mfa/enroll">) {
  return (
    <main className={authPageClass}>
      <h1 className="text-3xl font-bold tracking-tight">
        Attiva la verifica in due passaggi
      </h1>
      <p className="text-sm text-muted">
        Inquadra il codice QR con Google Authenticator (o inserisci la chiave a
        mano), poi scrivi il codice a 6 cifre che compare nell&apos;app.
      </p>
      <Suspense fallback={<p className="text-sm text-muted">Preparazione…</p>}>
        <EnrollStep searchParams={searchParams} />
      </Suspense>
      <form action={logout}>
        <button type="submit" className={textActionClass}>
          Esci
        </button>
      </form>
    </main>
  );
}

async function EnrollStep({
  searchParams,
}: Pick<PageProps<"/mfa/enroll">, "searchParams">) {
  const { next } = await searchParams;
  const target = afterMfaPath(typeof next === "string" ? next : null);

  const user = await requireUser();
  // aal2 means a verified factor already exists: nothing to enroll.
  if (user.aal === "aal2") redirect(target);

  const factors = await getFactorStatus();
  if (!factors)
    return <FormMessage message={UNAVAILABLE_MESSAGE} tone="error" />;
  // A factor is already registered: no new enrollment, only its code (ADR-0002).
  if (factors.hasVerifiedFactor) {
    redirect(mfaPathWithNext(MFA_VERIFY_PATH, target));
  }

  const enrollment = await startTotpEnrollment(factors.unverifiedIds);
  if (!enrollment) {
    return <FormMessage message={UNAVAILABLE_MESSAGE} tone="error" />;
  }
  return (
    <div className="flex flex-col gap-4">
      {/* A data: URL generated per request: nothing for next/image to optimise or cache. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={enrollment.qrCode}
        alt="Codice QR per Google Authenticator"
        width={192}
        height={192}
        className="self-center rounded-md bg-qr p-2"
      />
      <p className="text-sm text-muted">
        Chiave:{" "}
        <code data-testid="totp-secret" className="break-all text-foreground">
          {enrollment.secret}
        </code>
      </p>
      <CodeForm
        action={confirmEnrollment}
        hidden={{ factorId: enrollment.factorId, next: target }}
        submitLabel="Attiva"
      />
    </div>
  );
}
