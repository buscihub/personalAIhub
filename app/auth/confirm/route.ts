import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { exchangeRecoveryCode } from "@/lib/core/auth";
import { AFTER_RECOVERY_PATH, INVALID_LINK_PATH } from "@/lib/core/routes";

// Where Supabase's recovery link lands (ADR-0010): ?code=… after a valid link, otherwise
// ?error=…&error_code=…. The destination is fixed (nothing in the query can change it) and
// still asks for the TOTP code (ADR-0009).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");

  if (!code || searchParams.has("error") || searchParams.has("error_code")) {
    redirect(INVALID_LINK_PATH);
  }

  const recovered = await exchangeRecoveryCode(code);
  redirect(recovered ? AFTER_RECOVERY_PATH : INVALID_LINK_PATH);
}
