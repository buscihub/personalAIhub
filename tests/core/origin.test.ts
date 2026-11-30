import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRedirectUrl } from "@/lib/core/origin";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resetRedirectUrl on Vercel", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "app.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "app-git-feat-team.vercel.app");
    vi.stubEnv("VERCEL_URL", "app-abc123-team.vercel.app");
  });

  it.each([
    "https://app.vercel.app",
    "https://app-git-feat-team.vercel.app",
    "https://app-abc123-team.vercel.app",
  ])("comes back to %s", (origin) => {
    expect(resetRedirectUrl(origin)).toBe(`${origin}/auth/confirm`);
  });

  it.each([
    null,
    "",
    "null",
    "http://app.vercel.app",
    "https://app.vercel.app:8443",
    "https://app.vercel.app.evil.example",
    "https://app.vercel.app@evil.example",
    "https://evil-app.vercel.app",
    "https://app-evil-team.vercel.app",
    "http://localhost:3000",
    "https://",
  ])("refuses %s", (origin) => {
    expect(resetRedirectUrl(origin)).toBeNull();
  });

  it("allows nothing when the system variables are not exposed", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_BRANCH_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    expect(resetRedirectUrl("https://")).toBeNull();
    expect(resetRedirectUrl("https://app.vercel.app")).toBeNull();
  });
});

describe("resetRedirectUrl outside Vercel", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "");
  });

  it("comes back to localhost on the same port", () => {
    expect(resetRedirectUrl("http://localhost:3100")).toBe(
      "http://localhost:3100/auth/confirm",
    );
  });

  it.each([
    "http://localhost.evil.example:3000",
    "http://localhost:3000@evil.example",
    "http://localhost:3000/x",
    "https://evil.example",
  ])("refuses %s", (origin) => {
    expect(resetRedirectUrl(origin)).toBeNull();
  });
});
