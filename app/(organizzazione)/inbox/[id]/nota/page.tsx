import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { listAreas, selectableAreas } from "@/lib/core/areas";
import { INBOX_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { itemPath, pendingItemOrNotFound } from "../pending-item";
import { SortToNoteForm } from "../sort-forms";

export const metadata: Metadata = { title: "Smista come nota · Hub personale" };

export default function SortToNotePage({
  params,
}: PageProps<"/inbox/[id]/nota">) {
  return (
    <>
      <Link href={INBOX_PATH} className={textActionClass}>
        ← Inbox
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Smista come nota</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <SortToNote params={params} />
      </Suspense>
    </>
  );
}

async function SortToNote({
  params,
}: Pick<PageProps<"/inbox/[id]/nota">, "params">) {
  const { id } = await params;
  await requireAal2(itemPath(id, "/nota"));
  const [item, areas] = await Promise.all([
    pendingItemOrNotFound(id),
    listAreas(),
  ]);
  return <SortToNoteForm item={item} areas={selectableAreas(areas)} />;
}
