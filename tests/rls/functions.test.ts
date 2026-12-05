import { describe, expect, it } from "vitest";
import { localSql } from "@/tests/helpers/local-sql";

// Design doc §3.4: who can execute the functions of the schema. Postgres gives execute on a new
// function to everyone, and has_function_privilege also counts what a role inherits from public:
// without the revokes in the migrations these tests fail.

// Task 1.1: the trigger functions are not part of the API.
const TRIGGERS = [
  "set_updated_at()",
  "set_task_completed_at()",
  // Task 1.9.
  "protect_sorted_inbox_item()",
  // Task 1.12.
  "clear_task_skip_reason()",
  // Task 1.13.
  "clear_note_abandon_reason()",
];
// Tasks 1.4 and 1.9 (ADR-0011): the sorting of the Inbox and its undo, for a signed-in user only.
const SORTING = [
  "sort_inbox_item_to_task(uuid, text, text, public.task_priority, date, uuid)",
  "sort_inbox_item_to_note(uuid, text, text, text, uuid)",
  "return_task_to_inbox(uuid)",
  "return_note_to_inbox(uuid)",
];

const canExecute = (role: string, signature: string) =>
  localSql(
    `select has_function_privilege('${role}', 'public.${signature}', 'execute');`,
  )[0] === "t";

describe.each(TRIGGERS)("%s", (signature) => {
  it.each(["anon", "authenticated", "service_role"])(
    "cannot be executed by %s",
    (role) => {
      expect(canExecute(role, signature)).toBe(false);
    },
  );
});

describe.each(SORTING)("%s", (signature) => {
  it.each([
    ["anon", false],
    ["authenticated", true],
    ["service_role", false],
  ])("can be executed by %s: %s", (role, expected) => {
    expect(canExecute(role, signature)).toBe(expected);
  });
});

describe("every function", () => {
  // A new one must be added to the lists above, with the privileges it is meant to have.
  it("is in one of the lists", () => {
    const names = (signatures: string[]) =>
      signatures.map((signature) => signature.split("(")[0]);
    expect(
      localSql(
        `select proname from pg_proc where pronamespace = 'public'::regnamespace
         order by 1;`,
      ),
    ).toEqual(names([...TRIGGERS, ...SORTING]).sort());
  });

  it("runs as its caller, with an empty search_path", () => {
    expect(
      localSql(
        `select distinct prosecdef || ' ' || array_to_string(proconfig, ',')
         from pg_proc where pronamespace = 'public'::regnamespace;`,
      ),
    ).toEqual(['false search_path=""']);
  });
});
