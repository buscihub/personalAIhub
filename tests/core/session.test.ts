import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeRedirect,
  fakeSupabaseAuth,
  redirectTarget,
} from "@/tests/helpers/next-mocks";

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(fakeRedirect) }));
// connection() needs a real request scope; here it only has to resolve.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

const { getSession, requireUser } = await import("@/lib/core/session");
const { connection } = await import("next/server");

const validClaims = {
  sub: "11111111-1111-1111-1111-111111111111",
  email: "me@example.com",
  aal: "aal1",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("requireUser", () => {
  it("redirects to /login without a session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(() => requireUser())).toBe("/login");
  });

  it("redirects to /login when the JWT does not verify", async () => {
    auth.getClaims.mockResolvedValue({
      data: null,
      error: new Error("invalid JWT"),
    });
    expect(await redirectTarget(() => requireUser())).toBe("/login");
  });

  it("returns the user of a valid session", async () => {
    auth.getClaims.mockResolvedValue({
      data: { claims: validClaims },
      error: null,
    });
    await expect(requireUser()).resolves.toEqual({
      id: validClaims.sub,
      email: "me@example.com",
      aal: "aal1",
    });
  });
});

describe("getSession", () => {
  it("reports aal2 only when the verified claims say so", async () => {
    auth.getClaims.mockResolvedValue({
      data: { claims: { ...validClaims, aal: "aal2" } },
      error: null,
    });
    expect((await getSession())?.aal).toBe("aal2");

    auth.getClaims.mockResolvedValue({
      data: { claims: { ...validClaims, aal: "something-else" } },
      error: null,
    });
    expect((await getSession())?.aal).toBe("aal1");
  });

  it("waits for the request before reading the session (never prerendered)", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    await getSession();
    expect(connection).toHaveBeenCalledOnce();
    expect(vi.mocked(connection).mock.invocationCallOrder[0]).toBeLessThan(
      auth.getClaims.mock.invocationCallOrder[0],
    );
  });

  it("returns null without a session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    await expect(getSession()).resolves.toBeNull();
  });
});
