"use server";

import { redirect } from "next/navigation";
import { signOut } from "@/lib/core/auth";
import { LOGIN_PATH } from "@/lib/core/routes";

// No requireUser() here: logging out without a session is harmless and ends on /login anyway.
export async function logout(): Promise<void> {
  await signOut();
  redirect(LOGIN_PATH);
}
