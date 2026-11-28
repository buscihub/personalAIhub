import { AuthApiError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  UNVERIFIED_TOTP,
  VERIFIED_TOTP,
  claimsAnswer,
  factorsAnswer,
  fakeRedirect,
  fakeSupabaseAuth,
  redirectTarget,
} from "@/tests/helpers/next-mocks";

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(fakeRedirect) }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

const { confirmEnrollment, verifyMfa } = await import("@/app/mfa/actions");
const { ENROLL_REPLACED_MESSAGE } = await import("@/app/mfa/messages");

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const wrongCode = {
  data: null,
  error: new AuthApiError(
    "Invalid TOTP code entered",
    422,
    "mfa_verification_failed",
  ),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
  auth.mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
});

describe("verifyMfa", () => {
  beforeEach(() => {
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
  });

  it("needs a user", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(
      await redirectTarget(() =>
        verifyMfa({ error: null }, form({ code: "123456" })),
      ),
    ).toBe("/login");
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("verifies the user's own factor (never one from the form) and follows next", async () => {
    const target = await redirectTarget(() =>
      verifyMfa(
        { error: null },
        form({
          code: "123 456",
          next: "/reset-password/new",
          factorId: "someone-elses-factor",
        }),
      ),
    );
    expect(target).toBe("/reset-password/new");
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: VERIFIED_TOTP.id,
      code: "123456",
    });
  });

  it("rejects a wrong code with a message", async () => {
    auth.mfa.challengeAndVerify.mockResolvedValue(wrongCode);
    const state = await verifyMfa({ error: null }, form({ code: "000000" }));
    expect(state.error).toMatch(/Codice non valido/);
  });

  it("does not call Supabase for something that is not a 6-digit code", async () => {
    const state = await verifyMfa({ error: null }, form({ code: "12ab" }));
    expect(state.error).toMatch(/Codice non valido/);
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it.each([
    ["//evil.example", "/"],
    ["https://evil.example", "/"],
    ["/mfa/enroll", "/"],
    ["/login", "/"],
  ])("ignores next=%s after the code", async (next, expected) => {
    expect(
      await redirectTarget(() =>
        verifyMfa({ error: null }, form({ code: "123456", next })),
      ),
    ).toBe(expected);
  });

  it("sends a user without a verified factor to the enrollment", async () => {
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    expect(
      await redirectTarget(() =>
        verifyMfa({ error: null }, form({ code: "123456" })),
      ),
    ).toBe("/mfa/enroll");
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("explains a service failure instead of blaming the code", async () => {
    auth.mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: new AuthApiError("boom", 500, "unexpected_failure"),
    });
    const state = await verifyMfa({ error: null }, form({ code: "123456" }));
    expect(state.error).toMatch(/Servizio non disponibile/);
  });

  it("lets an aal2 session go on without a new code", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
    expect(
      await redirectTarget(() =>
        verifyMfa({ error: null }, form({ code: "", next: "/inbox" })),
      ),
    ).toBe("/inbox");
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });
});

describe("confirmEnrollment", () => {
  it("activates the user's unverified factor", async () => {
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    const target = await redirectTarget(() =>
      confirmEnrollment(
        { error: null },
        form({ code: "123456", factorId: UNVERIFIED_TOTP.id }),
      ),
    );
    expect(target).toBe("/");
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: UNVERIFIED_TOTP.id,
      code: "123456",
    });
  });

  it("refuses a new enrollment when a factor is already verified", async () => {
    auth.mfa.listFactors.mockResolvedValue(
      factorsAnswer([VERIFIED_TOTP, UNVERIFIED_TOTP]),
    );
    expect(
      await redirectTarget(() =>
        confirmEnrollment(
          { error: null },
          form({ code: "123456", factorId: UNVERIFIED_TOTP.id }),
        ),
      ),
    ).toBe("/mfa/verify");
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("refuses a factor id that is not one of the user's pending factors", async () => {
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    const state = await confirmEnrollment(
      { error: null },
      form({ code: "123456", factorId: "another-factor" }),
    );
    expect(state.error).toMatch(/ricarica la pagina/);
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("explains that the QR code was replaced when the form is from an older page", async () => {
    // A reload or a second tab started a new enrollment: the pending factor is now another one.
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    const state = await confirmEnrollment(
      { error: null },
      form({ code: "123456", factorId: "factor-of-the-older-page" }),
    );
    expect(state.error).toBe(ENROLL_REPLACED_MESSAGE);
    expect(state.error).toMatch(/sostituito da uno più recente/);
    expect(state.error).toMatch(/codice QR più recente/);
    expect(state.error).not.toMatch(/scadut/);
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("gives the same explanation when the factor disappears during the verification", async () => {
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    auth.mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: new AuthApiError("Factor not found", 404, "mfa_factor_not_found"),
    });
    const state = await confirmEnrollment(
      { error: null },
      form({ code: "123456", factorId: UNVERIFIED_TOTP.id }),
    );
    expect(state.error).toBe(ENROLL_REPLACED_MESSAGE);
  });

  it("rejects a wrong code", async () => {
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    auth.mfa.challengeAndVerify.mockResolvedValue(wrongCode);
    const state = await confirmEnrollment(
      { error: null },
      form({ code: "000000", factorId: UNVERIFIED_TOTP.id }),
    );
    expect(state.error).toMatch(/Codice non valido/);
  });
});
