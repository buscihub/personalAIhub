import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Runs SQL as the database owner inside the LOCAL Postgres container, so it can never reach the
// cloud project. Returns the rows as printed by psql (unaligned, tuples only).
export function localSql(sql: string): string[] {
  const projectId = /^project_id = "([^"]+)"/m.exec(
    readFileSync("supabase/config.toml", "utf8"),
  )?.[1];
  if (!projectId) throw new Error("no project_id in supabase/config.toml");
  const output = execFileSync(
    "docker",
    [
      ...["exec", "-i", `supabase_db_${projectId}`],
      ...["psql", "-U", "postgres", "-d", "postgres"],
      ...["-v", "ON_ERROR_STOP=1", "-qtA"],
    ],
    { encoding: "utf8", input: sql },
  );
  return output.split("\n").filter((line) => line !== "");
}
