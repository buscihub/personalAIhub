"use server";

import { refresh } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import type { FormState } from "@/components/forms/form-state";
import type { ConfirmResult } from "@/components/ui/confirm-dialog";
import {
  areaMoveSchema,
  areaSchema,
  type AreaInput,
} from "@/lib/core/area-schema";
import {
  createArea,
  deleteArea,
  moveArea,
  setAreaArchived,
  updateArea,
  type AreaName,
  type AreaPosition,
} from "@/lib/core/areas";
import { fieldErrors, idSchema } from "@/lib/core/form-schema";
import { AREAS_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { countNotesInArea } from "@/lib/modules/organizzazione/notes/repository";
import { countTasksInArea } from "@/lib/modules/organizzazione/tasks/repository";
import {
  GONE_MESSAGE,
  NAME_TAKEN_MESSAGE,
  NOT_ACTIVE_MESSAGE,
  inUseMessage,
} from "./messages";

// Each action is a public endpoint: session, then validation, then repository, then refresh()
// (see the actions of the tasks). Only an area that nothing uses can be deleted (ADR-0013).

export type AreaFormState = FormState<AreaInput> & {
  // The name is the one of this archived area: the form proposes to restore it.
  archived?: AreaName;
  // It has been restored.
  restored?: AreaName;
};

export async function createAreaAction(
  formData: FormData,
): Promise<AreaFormState> {
  await requireAal2(AREAS_PATH);

  const input = areaSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  const result = await createArea(input.data);
  if (!result.ok) return nameTaken(result.archived);
  refresh();
  return { saved: { id: result.area.id, title: result.area.name } };
}

export async function updateAreaAction(
  formData: FormData,
): Promise<AreaFormState> {
  await requireAal2(AREAS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: GONE_MESSAGE };
  const input = areaSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  const result = await updateArea(id.data, input.data);
  if (!result.ok) {
    return result.reason === "not_found"
      ? { error: GONE_MESSAGE }
      : nameTaken(result.archived);
  }
  refresh();
  return { saved: { id: result.area.id, title: result.area.name } };
}

function nameTaken(archived: AreaName | null): AreaFormState {
  return {
    fieldErrors: { name: NAME_TAKEN_MESSAGE },
    ...(archived && { archived }),
  };
}

export type MoveState = { error?: string | null; moved?: AreaPosition };

export async function moveAreaAction(formData: FormData): Promise<MoveState> {
  await requireAal2(AREAS_PATH);

  const input = areaMoveSchema.safeParse(Object.fromEntries(formData));
  const moved = input.success
    ? await moveArea(input.data.id, input.data.direction)
    : null;
  // Also when there was nothing to move: archived elsewhere, it must leave this list.
  refresh();
  return moved ? { moved } : { error: NOT_ACTIVE_MESSAGE };
}

export type ArchiveState = { error: string | null };

export async function archiveAreaAction(
  formData: FormData,
): Promise<ArchiveState> {
  await requireAal2(AREAS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success || !(await setAreaArchived(id.data, true)))
    return { error: GONE_MESSAGE };
  refresh();
  // To the list, where the area is now among the archived ones.
  redirect(AREAS_PATH, RedirectType.push);
}

export async function restoreAreaAction(
  formData: FormData,
): Promise<ArchiveState> {
  await requireAal2(AREAS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success || !(await setAreaArchived(id.data, false)))
    return { error: GONE_MESSAGE };
  refresh();
  return { error: null };
}

// Also an archived area. In use: says by what, and the area stays as it is. The count is read
// after the refusal, so it can already be different (even zero): it explains, it does not decide.
export async function deleteAreaAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(AREAS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: GONE_MESSAGE };
  const result = await deleteArea(id.data);
  if (!result.ok) {
    if (result.reason === "not_found") return { error: GONE_MESSAGE };
    const [tasks, notes] = await Promise.all([
      countTasksInArea(id.data),
      countNotesInArea(id.data),
    ]);
    return { error: inUseMessage({ tasks, notes }) };
  }
  refresh();
  // replace: "back" must not lead to the page of an area that is gone.
  redirect(AREAS_PATH, RedirectType.replace);
}
