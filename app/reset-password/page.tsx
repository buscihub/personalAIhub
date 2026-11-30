import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { RequestResetForm } from "./request-form";

export const metadata: Metadata = {
  title: "Reimposta la password · Hub personale",
};

// Static shell; only the "invalid link" notice reads searchParams, so it sits in <Suspense>
// (ADR-0008, rule 4).
export default function ResetPasswordPage({
  searchParams,
}: PageProps<"/reset-password">) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">Reimposta la password</h1>
      <Suspense fallback={null}>
        <InvalidLinkNotice searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-muted">
        Apri il link dell&apos;email in questo stesso browser: da un altro
        browser o da un&apos;altra app non funziona.
      </p>
      <RequestResetForm />
      <Link href="/login" className="text-sm text-accent">
        Torna all&apos;accesso
      </Link>
    </main>
  );
}

async function InvalidLinkNotice({
  searchParams,
}: Pick<PageProps<"/reset-password">, "searchParams">) {
  const { errore } = await searchParams;
  return (
    <FormMessage
      message={
        errore === "link"
          ? "Il link non è valido o è scaduto, oppure è stato aperto in un altro browser: chiedine uno nuovo e aprilo qui."
          : null
      }
      tone="error"
    />
  );
}
