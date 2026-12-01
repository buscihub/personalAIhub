import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { listAreas, selectableAreas } from "@/lib/core/areas";
import { INBOX_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { itemPath, pendingItemOrNotFound } from "../pending-item";
import { SortToTaskForm } from "../sort-forms";

export const metadata: Metadata = { title: "Smista come task · Hub personale" };

export default function SortToTaskPage({
  params,
}: PageProps<"/inbox/[id]/task">) {
  return (
    <>
      <Link href={INBOX_PATH} className={textActionClass}>
        ← Inbox
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Smista come task</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <SortToTask params={params} />
      </Suspense>
    </>
  );
}

async function SortToTask({
  params,
}: Pick<PageProps<"/inbox/[id]/task">, "params">) {
  const { id } = await params;
  await requireAal2(itemPath(id, "/task"));
  const [item, areas] = await Promise.all([
    pendingItemOrNotFound(id),
    listAreas(),
  ]);
  return <SortToTaskForm item={item} areas={selectableAreas(areas)} />;
}
