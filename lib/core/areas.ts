import type { Tables } from "@/lib/db/database.types";
import {
  FOREIGN_KEY_VIOLATION,
  UNIQUE_VIOLATION,
  databaseFailure,
} from "@/lib/db/errors";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import { moveArea as move, type Direction } from "./area-order";
import type { AreaInput } from "./area-schema";

// Repository of the areas (rule 2): the only code that touches the `areas` table. They belong to
// the core because every module uses them (rule 8): the modules keep the id of an area and get its
// name from here. No filter by user: RLS gives each session its own rows (§3.4). An area is
// archived; it is deleted only if no task and no note uses it (ADR-0013).

export type Area = Pick<
  Tables<"areas">,
  "id" | "name" | "emoji" | "color" | "archived"
>;
// updated_at: the key of its form.
export type AreaDetail = Area & Pick<Tables<"areas">, "updated_at">;

const COLUMNS = "id, name, emoji, color, archived";
const DETAIL_COLUMNS = "id, name, emoji, color, archived, updated_at";

// All of them: the active ones in the user's order, then the archived ones. The archived ones too,
// because an old task still shows its area: whoever offers a choice leaves them out
// (selectableAreas).
export async function listAreas(): Promise<Area[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .select(COLUMNS)
    .order("archived")
    .order("sort_order")
    .order("name");
  if (error) throw databaseFailure("areas.list", error);
  return data;
}

export async function getArea(id: string): Promise<AreaDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw databaseFailure("areas.get", error);
  return data;
}

// The areas one can choose: the active ones, plus the current one even if archived (otherwise
// the form of an old task would lose its area on the first save).
export function selectableAreas(
  areas: Area[],
  currentId: string | null = null,
): Area[] {
  return areas.filter(({ id, archived }) => !archived || id === currentId);
}

// Why a module cannot give an area to something of its own. unknown_area: it does not exist, or it
// belongs to someone else (the composite foreign key says so). archived_area: it can be kept by
// what already has it, not chosen; nothing in the database says so, the repositories ask here.
export type AreaRefusal = "unknown_area" | "archived_area";

// False also for an area that does not exist: the foreign key is the one that refuses it.
export async function isArchivedArea(id: string | null): Promise<boolean> {
  if (id === null) return false;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .select("id")
    .eq("id", id)
    .eq("archived", true);
  if (error) throw databaseFailure("areas.isArchived", error);
  return data.length > 0;
}

export type AreaName = Pick<Area, "id" | "name">;

type NameTaken = {
  ok: false;
  reason: "name_taken";
  // The archived area with that name, to be proposed instead. Null if it is an active one.
  archived: AreaName | null;
};

// Last of the list. Two reads at once could give two areas the same number: the name then decides
// which comes first, and the first move sets it right.
export async function createArea(
  area: AreaInput,
): Promise<{ ok: true; area: AreaDetail } | NameTaken> {
  const supabase = await createSupabaseServerClient();
  const { data: last, error: lastError } = await supabase
    .from("areas")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastError) throw databaseFailure("areas.last", lastError);

  const { data, error } = await supabase
    .from("areas")
    .insert({ ...area, sort_order: (last?.sort_order ?? 0) + 1 })
    .select(DETAIL_COLUMNS)
    .single();
  if (error?.code === UNIQUE_VIOLATION) return nameTaken(area.name);
  if (error) throw databaseFailure("areas.create", error);
  return { ok: true, area: data };
}

export async function updateArea(
  id: string,
  changes: AreaInput,
): Promise<
  | { ok: true; area: AreaDetail }
  | { ok: false; reason: "not_found" }
  | NameTaken
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .update(changes)
    .eq("id", id)
    .select(DETAIL_COLUMNS)
    .maybeSingle();
  if (error?.code === UNIQUE_VIOLATION) return nameTaken(changes.name);
  if (error) throw databaseFailure("areas.update", error);
  return data ? { ok: true, area: data } : { ok: false, reason: "not_found" };
}

async function nameTaken(name: string): Promise<NameTaken> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .select("id, name")
    .eq("name", name)
    .eq("archived", true)
    .maybeSingle();
  if (error) throw databaseFailure("areas.nameTaken", error);
  return { ok: false, reason: "name_taken", archived: data };
}

// Archive and restore: only the flag changes, so a restored area is as it was, with its place in
// the order. False if there is no such area.
export async function setAreaArchived(
  id: string,
  archived: boolean,
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .update({ archived })
    .eq("id", id)
    .select("id");
  if (error) throw databaseFailure("areas.setArchived", error);
  return data.length > 0;
}

// Where the area is now, from 1. Null if it is not among the active ones.
export type AreaPosition = { name: string; position: number; total: number };

export async function moveArea(
  id: string,
  direction: Direction,
): Promise<AreaPosition | null> {
  const supabase = await createSupabaseServerClient();
  const { data: areas, error } = await supabase
    .from("areas")
    .select("id, name, sort_order")
    .eq("archived", false)
    .order("sort_order")
    .order("name");
  if (error) throw databaseFailure("areas.order", error);

  const moved = move(areas, id, direction);
  if (!moved) return null;

  // The number and nothing else, row by row: the name, the emoji, the color and the archive may have
  // been changed by another tab since the read above, and must not be undone. Not one statement
  // (PostgREST has none that gives each row its own value without sending the other columns): if
  // the second write fails the two areas have the same number. The list is still whole, the name
  // decides which comes first, and the next move sets it right.
  for (const area of moved.changes) {
    const { error: writeError } = await supabase
      .from("areas")
      .update({ sort_order: area.sort_order })
      .eq("id", area.id);
    if (writeError) throw databaseFailure("areas.move", writeError);
  }
  return {
    name: areas.find((area) => area.id === id)!.name,
    position: moved.order.findIndex((area) => area.id === id) + 1,
    total: areas.length,
  };
}

export type AreaDeletion =
  { ok: true } | { ok: false; reason: "not_found" | "in_use" };

// The database decides, not a count read before: the foreign keys of tasks and notes refuse the
// delete of an area in use (23503), also of one that got a task a moment ago. Saying by what is up
// to the caller, through the repositories of the modules (the core does not read them, §3.2).
export async function deleteArea(id: string): Promise<AreaDeletion> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .delete()
    .eq("id", id)
    .select("id");
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "in_use" };
  if (error) throw databaseFailure("areas.delete", error);
  return data.length > 0 ? { ok: true } : { ok: false, reason: "not_found" };
}
