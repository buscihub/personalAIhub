import type { Metadata } from "next";
import Link from "next/link";
import { authPageClass, textActionClass } from "@/components/forms/styles";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Accedi · Hub personale" };

// Fully static: no sign-up link on purpose (registration is closed, D16).
export default function LoginPage() {
  return (
    <main className={authPageClass}>
      <h1 className="text-3xl font-bold tracking-tight">Accedi</h1>
      <LoginForm />
      <Link href="/reset-password" className={textActionClass}>
        Password dimenticata?
      </Link>
    </main>
  );
}
