import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Simulated Supabase: getClaims() may "refresh" the session by calling the cookie adapter's
// setAll() (as @supabase/ssr does), then answers with or without claims.
type CookieToSet = {
  name: string;
  value: string;
  options: Record<string, unknown>;
};
type CookieAdapter = {
  getAll: () => { name: string; value: string }[];
  setAll: (cookies: CookieToSet[], headers: Record<string, string>) => void;
};

const supabase = {
  hasSession: false,
  aal: "aal2" as "aal1" | "aal2",
  refresh: null as null | {
    cookies: CookieToSet[];
    headers: Record<string, string>;
  },
};

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    { cookies }: { cookies: CookieAdapter },
  ) => ({
    auth: {
      getClaims: vi.fn(async () => {
        if (supabase.refresh) {
          cookies.setAll(supabase.refresh.cookies, supabase.refresh.headers);
        }
        return supabase.hasSession
          ? { data: { claims: { sub: "u1", aal: supabase.aal } }, error: null }
          : { data: null, error: null };
      }),
    },
  }),
}));
vi.mock("@/lib/db/supabase/env", () => ({
  supabasePublicEnv: () => ({
    url: "http://127.0.0.1:54321",
    publishableKey: "test-publishable-key",
  }),
}));

const { proxy } = await import("@/proxy");

const NO_STORE = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Expires: "0",
  Pragma: "no-cache",
};

function request(path: string) {
  return new NextRequest(`http://localhost:3000${path}`);
}

function location(response: Response) {
  const value = response.headers.get("location");
  return value ? new URL(value).pathname + new URL(value).search : null;
}

beforeEach(() => {
  supabase.hasSession = false;
  supabase.aal = "aal2";
  supabase.refresh = null;
});

describe("proxy without a session", () => {
  it("redirects a protected page to /login, dropping the query", async () => {
    const response = await proxy(request("/inbox?view=all"));
    expect(response.status).toBe(307);
    expect(location(response)).toBe("/login");
  });

  it("protects /reset-password/new as well", async () => {
    const response = await proxy(request("/reset-password/new"));
    expect(location(response)).toBe("/login");
  });

  it("keeps the cookies and the Cache-Control written while refreshing", async () => {
    // An expired session that cannot be refreshed: @supabase/ssr clears the auth cookie.
    supabase.refresh = {
      cookies: [
        {
          name: "sb-127-auth-token",
          value: "",
          options: { path: "/", maxAge: 0 },
        },
      ],
      headers: NO_STORE,
    };
    const response = await proxy(request("/"));

    expect(location(response)).toBe("/login");
    const cookie = response.cookies.get("sb-127-auth-token");
    expect(cookie?.value).toBe("");
    expect(cookie?.maxAge).toBe(0);
    expect(response.headers.get("Cache-Control")).toBe(
      NO_STORE["Cache-Control"],
    );
  });

  it.each(["/login", "/reset-password", "/auth/confirm"])(
    "lets the public path %s through",
    async (path) => {
      const response = await proxy(request(path));
      expect(response.headers.get("location")).toBeNull();
      // NextResponse.next() marks the request as continuing to the route.
      expect(response.headers.get("x-middleware-next")).toBe("1");
    },
  );
});

describe("proxy with an aal1 session (password only)", () => {
  beforeEach(() => {
    supabase.hasSession = true;
    supabase.aal = "aal1";
  });

  it.each([
    ["/", "/mfa/verify"],
    ["/inbox?view=all", "/mfa/verify?next=%2Finbox"],
    ["/reset-password/new", "/mfa/verify?next=%2Freset-password%2Fnew"],
  ])("sends %s to the code verification", async (path, expected) => {
    const response = await proxy(request(path));
    expect(response.status).toBe(307);
    expect(location(response)).toBe(expected);
  });

  it.each(["/mfa/verify", "/mfa/enroll", "/reset-password", "/auth/confirm"])(
    "lets %s through",
    async (path) => {
      const response = await proxy(request(path));
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-middleware-next")).toBe("1");
    },
  );

  it("keeps refreshed cookies on the redirect to /mfa/verify", async () => {
    supabase.refresh = {
      cookies: [
        {
          name: "sb-127-auth-token",
          value: "refreshed",
          options: { path: "/" },
        },
      ],
      headers: NO_STORE,
    };
    const response = await proxy(request("/inbox"));
    expect(location(response)).toBe("/mfa/verify?next=%2Finbox");
    expect(response.cookies.get("sb-127-auth-token")?.value).toBe("refreshed");
  });
});

describe("proxy with an aal2 session", () => {
  beforeEach(() => {
    supabase.hasSession = true;
  });

  it("sends /login to the home page", async () => {
    const response = await proxy(request("/login"));
    expect(response.status).toBe(307);
    expect(location(response)).toBe("/");
  });

  it("lets protected pages through with the refreshed cookies", async () => {
    supabase.refresh = {
      cookies: [
        {
          name: "sb-127-auth-token",
          value: "refreshed",
          options: { path: "/" },
        },
      ],
      headers: NO_STORE,
    };
    const response = await proxy(request("/inbox"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.cookies.get("sb-127-auth-token")?.value).toBe("refreshed");
    expect(response.headers.get("Cache-Control")).toBe(
      NO_STORE["Cache-Control"],
    );
  });

  it("keeps refreshed cookies on the /login → / redirect", async () => {
    supabase.refresh = {
      cookies: [
        {
          name: "sb-127-auth-token",
          value: "refreshed",
          options: { path: "/" },
        },
      ],
      headers: NO_STORE,
    };
    const response = await proxy(request("/login"));
    expect(location(response)).toBe("/");
    expect(response.cookies.get("sb-127-auth-token")?.value).toBe("refreshed");
    expect(response.headers.get("Cache-Control")).toBe(
      NO_STORE["Cache-Control"],
    );
  });
});
