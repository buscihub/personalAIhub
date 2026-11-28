import { NextRequest } from "next/server";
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

const { GET } = await import("@/app/auth/confirm/route");
const { INVALID_LINK_PATH } = await import("@/lib/core/routes");

function confirm(query: string) {
  return GET(new NextRequest(`http://localhost:3000/auth/confirm?${query}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.verifyOtp.mockResolvedValue({ data: {}, error: null });
});

describe("/auth/confirm", () => {
  it("rejects a link without token_hash", async () => {
    expect(await redirectTarget(() => confirm("type=recovery"))).toBe(
      INVALID_LINK_PATH,
    );
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("rejects any type other than recovery", async () => {
    expect(
      await redirectTarget(() => confirm("token_hash=abc&type=signup")),
    ).toBe(INVALID_LINK_PATH);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("rejects a token_hash that Supabase does not verify", async () => {
    auth.verifyOtp.mockResolvedValue({
      data: {},
      error: new Error("expired"),
    });
    expect(
      await redirectTarget(() => confirm("token_hash=abc&type=recovery")),
    ).toBe(INVALID_LINK_PATH);
  });

  it("verifies the token and goes to the internal next path", async () => {
    const target = await redirectTarget(() =>
      confirm("token_hash=abc&type=recovery&next=/reset-password/new"),
    );
    expect(target).toBe("/reset-password/new");
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      token_hash: "abc",
      type: "recovery",
    });
  });

  it("ignores an external next (no open redirect)", async () => {
    const target = await redirectTarget(() =>
      confirm(
        `token_hash=abc&type=recovery&next=${encodeURIComponent("//evil.example")}`,
      ),
    );
    expect(target).toBe("/reset-password/new");
  });

  it.each(["/.//evil.example", "/a/..//evil.example", "/%2e//evil.example"])(
    "ignores a next that normalises to //host: %s",
    async (next) => {
      const target = await redirectTarget(() =>
        confirm(
          `token_hash=abc&type=recovery&next=${encodeURIComponent(next)}`,
        ),
      );
      expect(target).toBe("/reset-password/new");
    },
  );
});
