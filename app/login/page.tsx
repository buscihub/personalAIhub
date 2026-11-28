import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Accedi · Hub personale" };

// Fully static: no sign-up link on purpose (registration is closed, D16).
export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">Accedi</h1>
      <LoginForm />
      <Link href="/reset-password" className="text-sm text-accent">
        Password dimenticata?
      </Link>
    </main>
  );
}
