import { describe, expect, it } from "vitest";
import { localSql } from "@/tests/helpers/local-sql";

// Task 1.1 (design doc §3.4): the trigger functions are not part of the API. Postgres gives
// execute on a new function to everyone, and has_function_privilege also counts what a role
// inherits from public: without the revoke in the migration these tests fail.

const ROLES = ["anon", "authenticated", "service_role"];

describe.each(["set_updated_at", "set_task_completed_at"])("%s()", (name) => {
  it.each(ROLES)("cannot be executed by %s", (role) => {
    expect(
      localSql(
        `select has_function_privilege('${role}', 'public.${name}()', 'execute');`,
      ),
    ).toEqual(["f"]);
  });
});
