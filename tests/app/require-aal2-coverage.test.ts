import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  unprotectedEntryPoints,
  type SourceInput,
} from "@/tests/helpers/require-aal2-coverage";

// Task 1.2 (§3.4, ADR-0008): every page, route handler and server action calls requireAal2().
// A new entry point without it fails here, unless it is added to the exceptions on purpose.

// The only entry points without aal2 (§3.4). None of them reads the user's data.
const EXCEPTIONS = [
  "app/login/page.tsx",
  "app/login/actions.ts#login",
  "app/reset-password/page.tsx",
  "app/reset-password/actions.ts#requestReset",
  "app/auth/confirm/route.ts#GET",
  // The second-factor pages need a user only: they are how a session becomes aal2.
  "app/mfa/enroll/page.tsx",
  "app/mfa/verify/page.tsx",
  "app/mfa/actions.ts#verifyMfa",
  "app/mfa/actions.ts#confirmEnrollment",
  // Logging out without a session is harmless.
  "app/auth/actions.ts#logout",
];

// Shared components that make the check for the page that renders them.
const GUARDS = { PlaceholderPage: "components/layout/placeholder-page.tsx" };

const files: SourceInput[] = ["app", "components", "lib"].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.[jt]sx?$/.test(name))
    .map((name) => {
      const path = `${root}/${name.replaceAll("\\", "/")}`;
      return { path, source: readFileSync(path, "utf8") };
    }),
);

describe("the app", () => {
  // Equal, not "contains": an exception that is no longer needed has to go too.
  it("calls requireAal2() in every entry point but the exceptions", () => {
    expect(unprotectedEntryPoints(files, GUARDS).sort()).toEqual(
      [...EXCEPTIONS].sort(),
    );
  });

  it("really reads the pages and the actions", () => {
    const paths = files.map(({ path }) => path);
    expect(paths).toContain("app/(organizzazione)/page.tsx");
    expect(paths).toContain("app/reset-password/actions.ts");
  });

  it("has the check inside each shared component it trusts", () => {
    // As if it were a page: the same rule applies to it.
    for (const path of Object.values(GUARDS)) {
      const source = readFileSync(path, "utf8");
      expect(
        unprotectedEntryPoints([{ path: "app/guard/page.tsx", source }]),
      ).toEqual([]);
    }
  });
});

describe("unprotectedEntryPoints", () => {
  const IMPORT = 'import { requireAal2 } from "@/lib/core/session";\n';
  const check = (path: string, source: string) =>
    unprotectedEntryPoints([{ path, source }], GUARDS);

  it("accepts a page that checks in a component of its file", () => {
    expect(
      check(
        "app/a/page.tsx",
        `${IMPORT}export default function Page() { return <Data />; }
         async function Data() { await requireAal2("/a"); return <p />; }`,
      ),
    ).toEqual([]);
  });

  it.each([
    ["no check at all", "export default function Page() { return <p />; }"],
    [
      "the check only in a comment or a string",
      `${IMPORT}// await requireAal2();
       export default function Page() { return <p>{"requireAal2()"}</p>; }`,
    ],
    [
      "the function imported and never called",
      `${IMPORT}export default function Page() { return <p />; }`,
    ],
    [
      "a function with the same name from somewhere else",
      `import { requireAal2 } from "./mine";
       export default async function Page() { await requireAal2(); return <p />; }`,
    ],
    [
      "a weaker check",
      `import { requireUser } from "@/lib/core/session";
       export default async function Page() { await requireUser(); return <p />; }`,
    ],
    [
      "a component that only has the name of the shared one",
      `import { PlaceholderPage } from "./mine";
       export default function Page() { return <PlaceholderPage />; }`,
    ],
  ])("reports a page with %s", (_, source) => {
    expect(check("app/a/page.tsx", source)).toEqual(["app/a/page.tsx"]);
  });

  it("accepts a page that renders the shared component", () => {
    expect(
      check(
        "app/a/page.tsx",
        `import { PlaceholderPage } from "@/components/layout/placeholder-page";
         export default function Page() { return <PlaceholderPage title="A" />; }`,
      ),
    ).toEqual([]);
  });

  it("reports each server action on its own", () => {
    expect(
      check(
        "app/a/actions.ts",
        `"use server";
         ${IMPORT}
         export type State = { error: string | null };
         export async function safe() { await requireAal2(); }
         export async function forgotten() {}
         export const arrow = async () => {};
         const local = async () => {};
         export { local as renamed };
         export { other } from "./other";
         export default async function () {}`,
      ),
    ).toEqual([
      "app/a/actions.ts#forgotten",
      "app/a/actions.ts#arrow",
      "app/a/actions.ts#renamed",
      "app/a/actions.ts#other",
      "app/a/actions.ts#default",
    ]);
  });

  it("finds server actions wherever they are", () => {
    expect(
      check(
        "components/a.tsx",
        `${IMPORT}export function A() {
           async function save() { "use server"; }
           const remove = async () => { "use server"; await requireAal2(); };
           return <form action={save} />;
         }`,
      ),
    ).toEqual(["components/a.tsx#save"]);
    expect(
      check("lib/a.ts", `"use server"; export async function save() {}`),
    ).toEqual(["lib/a.ts#save"]);
  });

  it("reports the methods of a route handler, not its configuration", () => {
    expect(
      check(
        "app/api/a/route.ts",
        `${IMPORT}
         export const maxDuration = 10;
         export async function GET() { await requireAal2(); return new Response(); }
         export async function POST() { return new Response(); }
         export const DELETE = wrap(async () => new Response());`,
      ),
    ).toEqual(["app/api/a/route.ts#POST", "app/api/a/route.ts#DELETE"]);
  });

  it("leaves the other files alone", () => {
    expect(
      check("lib/a.ts", "export async function read() { return 1; }"),
    ).toEqual([]);
  });
});
