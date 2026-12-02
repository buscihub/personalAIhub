import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Design doc §3.2: the modules use the core, never the other way round. Task 1.10 put a delete in
// the areas of the core; what uses an area is counted by the caller, from the modules.

const CORE = "lib/core";
const MODULES = resolve("lib/modules");

// Every module specifier of a source: static imports and exports, import() and require().
const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/g;

function specifiers(source: string): string[] {
  return [...source.matchAll(SPECIFIER)].map(([, specifier]) => specifier);
}

// Where a specifier points, as a path from the project root; null for a package.
function target(file: string, specifier: string): string | null {
  if (specifier.startsWith("@/")) return resolve(specifier.slice(2));
  if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
  return null;
}

const files = readdirSync(CORE, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.tsx?$/.test(path))
  .map((path) => join(CORE, path));

describe("lib/core", () => {
  it("has sources to look at", () => {
    expect(files).toContain(join(CORE, "areas.ts"));
  });

  it("finds an import of a module, whatever its form (the check itself)", () => {
    const file = join(CORE, "x.ts");
    const source = `import { a } from "@/lib/modules/organizzazione/tasks/repository";
      export * from "../modules/notes/repository";
      const b = await import("../modules/inbox/draft");`;
    expect(
      specifiers(source).map((s) => relative(MODULES, target(file, s)!)),
    ).toEqual([
      "organizzazione/tasks/repository",
      "notes/repository",
      "inbox/draft",
    ]);
  });

  it.each(files)("%s imports nothing from lib/modules", (file) => {
    const fromModules = specifiers(readFileSync(file, "utf8")).filter(
      (specifier) => {
        const path = target(file, specifier);
        return path !== null && !relative(MODULES, path).startsWith("..");
      },
    );
    expect(fromModules).toEqual([]);
  });
});
