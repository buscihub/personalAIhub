import { describe, expect, it } from "vitest";
import {
  afterMfaPath,
  isMfaPath,
  isPublicPath,
  mfaPathWithNext,
  safeNextPath,
} from "@/lib/core/routes";

describe("isPublicPath", () => {
  it("lets through only login, reset request and the email link", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/reset-password")).toBe(true);
    expect(isPublicPath("/auth/confirm")).toBe(true);
  });

  it("protects everything else, the new-password page included", () => {
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/reset-password/new")).toBe(false);
    expect(isPublicPath("/login/extra")).toBe(false);
    expect(isPublicPath("/inbox")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps internal paths with their query", () => {
    expect(safeNextPath("/reset-password/new")).toBe("/reset-password/new");
    expect(safeNextPath("/inbox?view=all")).toBe("/inbox?view=all");
  });

  it("falls back when next is missing", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined, "/x")).toBe("/x");
    expect(safeNextPath("")).toBe("/");
  });

  it.each([
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "evil.example",
    "/\tevil",
  ])("rejects %s (open redirect)", (next) => {
    expect(safeNextPath(next, "/fallback")).toBe("/fallback");
  });

  // Inputs that look internal but become "//host" (protocol-relative) once the URL parser
  // resolves dot segments, or once a proxy decodes %2F / %5C.
  it.each([
    "/.//evil.example",
    "/./evil.example/..//evil.example",
    "/a/..//evil.example",
    "/a/b/../..//evil.example",
    "/%2e//evil.example",
    "/%2E//evil.example",
    "/%2e%2e//evil.example",
    "/a/%2e%2e//evil.example",
    "/%2f/evil.example",
    "/%2F%2Fevil.example",
    "/a/%2e%2e%2f%2fevil.example",
    "/%5cevil.example",
    "/%5C%5Cevil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/%09/evil.example",
    "/%0a/evil.example",
    "/%",
    "/%zz",
  ])("rejects %s (normalises to an external or unsafe path)", (next) => {
    expect(safeNextPath(next, "/fallback")).toBe("/fallback");
  });

  it("still accepts harmless dot segments that stay internal", () => {
    expect(safeNextPath("/a/../reset-password/new")).toBe(
      "/reset-password/new",
    );
    expect(safeNextPath("/./inbox")).toBe("/inbox");
  });
});

describe("isMfaPath", () => {
  it("matches only the two second-factor pages, exactly", () => {
    expect(isMfaPath("/mfa/verify")).toBe(true);
    expect(isMfaPath("/mfa/enroll")).toBe(true);
    expect(isMfaPath("/mfa")).toBe(false);
    expect(isMfaPath("/mfa/verify/extra")).toBe(false);
    expect(isMfaPath("/mfa/other")).toBe(false);
  });

  it("does not make them public", () => {
    expect(isPublicPath("/mfa/verify")).toBe(false);
    expect(isPublicPath("/mfa/enroll")).toBe(false);
  });
});

describe("afterMfaPath", () => {
  it("keeps an internal destination", () => {
    expect(afterMfaPath("/reset-password/new")).toBe("/reset-password/new");
    expect(afterMfaPath("/inbox?view=all")).toBe("/inbox?view=all");
  });

  it.each([
    null,
    "",
    "//evil.example",
    "/mfa/verify",
    "/mfa/enroll?x=1",
    "/login",
  ])("goes home instead of %s", (next) => {
    expect(afterMfaPath(next)).toBe("/");
  });
});

describe("mfaPathWithNext", () => {
  it("encodes the destination in the query", () => {
    expect(mfaPathWithNext("/mfa/verify", "/reset-password/new")).toBe(
      "/mfa/verify?next=%2Freset-password%2Fnew",
    );
  });

  it("leaves the default destination out", () => {
    expect(mfaPathWithNext("/mfa/enroll", "/")).toBe("/mfa/enroll");
    expect(mfaPathWithNext("/mfa/verify", "https://evil.example")).toBe(
      "/mfa/verify",
    );
  });
});
