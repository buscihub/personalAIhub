import { AuthApiError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  UNVERIFIED_TOTP,
  VERIFIED_TOTP,
  factorsAnswer,
  fakeSupabaseAuth,
} from "@/tests/helpers/next-mocks";

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));

const { getFactorStatus, startTotpEnrollment } =
  await import("@/lib/core/auth");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getFactorStatus", () => {
  it("separates verified TOTP factors from leftovers of an interrupted enrollment", async () => {
    auth.mfa.listFactors.mockResolvedValue(
      factorsAnswer([VERIFIED_TOTP, UNVERIFIED_TOTP]),
    );
    await expect(getFactorStatus()).resolves.toEqual({
      verifiedTotpIds: [VERIFIED_TOTP.id],
      hasVerifiedFactor: true,
      unverifiedIds: [UNVERIFIED_TOTP.id],
    });
  });

  it("returns null when the Auth server cannot tell", async () => {
    auth.mfa.listFactors.mockResolvedValue({
      data: null,
      error: new AuthApiError("boom", 500, "unexpected_failure"),
    });
    await expect(getFactorStatus()).resolves.toBeNull();
  });
});

describe("startTotpEnrollment", () => {
  const enrolled = {
    data: {
      id: "new-factor",
      type: "totp",
      totp: {
        qr_code: "data:image/svg+xml;utf-8,<svg/>",
        secret: "SECRET",
        uri: "otpauth://x",
      },
    },
    error: null,
  };

  it("removes the pending factors before creating the new one", async () => {
    auth.mfa.unenroll.mockResolvedValue({ data: {}, error: null });
    auth.mfa.enroll.mockResolvedValue(enrolled);

    await expect(startTotpEnrollment(["old-1", "old-2"])).resolves.toEqual({
      factorId: "new-factor",
      qrCode: "data:image/svg+xml;utf-8,<svg/>",
      secret: "SECRET",
    });
    expect(auth.mfa.unenroll.mock.calls).toEqual([
      [{ factorId: "old-1" }],
      [{ factorId: "old-2" }],
    ]);
    expect(auth.mfa.unenroll.mock.invocationCallOrder[1]).toBeLessThan(
      auth.mfa.enroll.mock.invocationCallOrder[0],
    );
    expect(auth.mfa.enroll).toHaveBeenCalledWith(
      expect.objectContaining({ factorType: "totp" }),
    );
  });

  it("does not enroll when a leftover cannot be removed", async () => {
    auth.mfa.unenroll.mockResolvedValue({
      data: null,
      error: new AuthApiError("nope", 403, "insufficient_aal"),
    });
    await expect(startTotpEnrollment(["old-1"])).resolves.toBeNull();
    expect(auth.mfa.enroll).not.toHaveBeenCalled();
  });
});
