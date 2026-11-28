import { NextRequest } from "next/server";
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

// §4: an aal1 session is sent to the code verification by route handlers and server actions
// too. Phase 0 has no protected route handler yet, so a sample one is defined here, written
// the way every protected handler must be; the sample action mirrors the real ones.

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(fakeRedirect) }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

const { requireAal2 } = await import("@/lib/core/session");

// Stands for what the endpoint would do (read or write data) once the check has passed.
const work = vi.fn<(input?: unknown) => Promise<string>>(async () => "done");

async function sampleRouteHandler(request: NextRequest) {
  const user = await requireAal2(request.nextUrl.pathname);
  return Response.json({ id: user.id, result: await work() });
}

async function sampleServerAction(formData: FormData) {
  await requireAal2();
  return work(formData);
}

const get = () =>
  sampleRouteHandler(new NextRequest("http://localhost:3000/api/sample"));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("protected route handler", () => {
  it("sends aal1 with a factor to /mfa/verify and does no work", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(get)).toBe("/mfa/verify?next=%2Fapi%2Fsample");
    expect(work).not.toHaveBeenCalled();
  });

  it("sends aal1 without a factor to /mfa/enroll", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    expect(await redirectTarget(get)).toBe("/mfa/enroll?next=%2Fapi%2Fsample");
    expect(work).not.toHaveBeenCalled();
  });

  it("answers aal2", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
    const response = await get();
    expect(response.status).toBe(200);
    expect(work).toHaveBeenCalledOnce();
  });
});

describe("protected server action", () => {
  it("refuses aal1 before doing any work", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(() => sampleServerAction(new FormData()))).toBe(
      "/mfa/verify",
    );
    expect(work).not.toHaveBeenCalled();
  });

  it("refuses an anonymous call", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(() => sampleServerAction(new FormData()))).toBe(
      "/login",
    );
    expect(work).not.toHaveBeenCalled();
  });

  it("runs for aal2", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
    await expect(sampleServerAction(new FormData())).resolves.toBe("done");
  });
});
