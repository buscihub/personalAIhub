import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { INBOX_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { ItemTextForm } from "./item-text-form";
import { itemPath, pendingItemOrNotFound } from "./pending-item";

// Fixed title: the text is personal, and the metadata would need its own session check.
export const metadata: Metadata = { title: "Modifica voce · Hub personale" };

// Only the text. Sorting starts from the list: from here it would ignore a correction not saved yet.
export default function ItemPage({ params }: PageProps<"/inbox/[id]">) {
  return (
    <>
      <Link href={INBOX_PATH} className={textActionClass}>
        ← Inbox
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Modifica voce</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <Item params={params} />
      </Suspense>
    </>
  );
}

async function Item({ params }: Pick<PageProps<"/inbox/[id]">, "params">) {
  const { id } = await params;
  await requireAal2(itemPath(id, ""));
  const item = await pendingItemOrNotFound(id);
  return <ItemTextForm item={item} />;
}
