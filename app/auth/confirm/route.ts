import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { verifyRecoveryToken } from "@/lib/core/auth";
import {
  AFTER_RECOVERY_PATH,
  INVALID_LINK_PATH,
  safeNextPath,
} from "@/lib/core/routes";

// Target of the recovery email link:
// /auth/confirm?token_hash=…&type=recovery&next=/reset-password/new
// Only the recovery type is accepted (sign-up is closed, no other email links exist), and
// `next` must be an internal path (no open redirect).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  if (!tokenHash || type !== "recovery") redirect(INVALID_LINK_PATH);

  const verified = await verifyRecoveryToken(tokenHash);
  if (!verified) redirect(INVALID_LINK_PATH);

  redirect(safeNextPath(searchParams.get("next"), AFTER_RECOVERY_PATH));
}
