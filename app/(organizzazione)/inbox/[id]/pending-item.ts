import { notFound } from "next/navigation";
import { idSchema } from "@/lib/core/form-schema";
import { INBOX_PATH } from "@/lib/core/routes";
import { getPendingItem } from "@/lib/modules/organizzazione/inbox/repository";

// The address of a page of an item, for the return from the second factor: only a well-formed id
// comes back in the URL.
export function itemPath(id: string, page: "" | "/task" | "/nota"): string {
  return idSchema.safeParse(id).success
    ? `${INBOX_PATH}/${id}${page}`
    : INBOX_PATH;
}

// The item, after the session check of the page; or "not found".
export async function pendingItemOrNotFound(id: string) {
  const itemId = idSchema.safeParse(id);
  const item = itemId.success ? await getPendingItem(itemId.data) : null;
  if (!item) notFound();
  return item;
}
