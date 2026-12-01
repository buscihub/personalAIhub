import type { Tables } from "@/lib/db/database.types";
import { databaseFailure } from "@/lib/db/errors";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";

// Repository of the areas (rule 2). They belong to the core because every module uses them
// (rule 8): the modules keep the id of an area and get its name from here.

export type Area = Pick<
  Tables<"areas">,
  "id" | "name" | "emoji" | "color" | "archived"
>;

// All of them, in the user's order. The archived ones too: an old task still shows its area, so
// whoever offers a choice leaves them out (selectableAreas).
export async function listAreas(): Promise<Area[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("areas")
    .select("id, name, emoji, color, archived")
    .order("sort_order")
    .order("name");
  if (error) throw databaseFailure("areas.list", error);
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
