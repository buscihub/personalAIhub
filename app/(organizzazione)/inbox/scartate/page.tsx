import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DISCARDED_PATH, INBOX_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { listDiscardedItems } from "@/lib/modules/organizzazione/inbox/repository";
import { deleteItemAction, restoreItemAction } from "../actions";
import { InboxRow, ItemButton } from "../inbox-row";

export const metadata: Metadata = { title: "Scartate · Hub personale" };

export default function DiscardedPage() {
  return (
    <>
      <Link href={INBOX_PATH} className={textActionClass}>
        ← Inbox
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Scartate</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <Discarded />
      </Suspense>
    </>
  );
}

async function Discarded() {
  await requireAal2(DISCARDED_PATH);
  const items = await listDiscardedItems();

  if (items.length === 0)
    return <p className="text-muted">Nessuna voce scartata.</p>;
  return (
    <ul
      aria-label="Voci scartate"
      className="overflow-hidden rounded-card border border-border bg-surface"
    >
      {items.map(({ id, text }) => (
        <InboxRow
          key={id}
          actions={
            <>
              <ItemButton
                id={id}
                label="Ripristina"
                itemText={text}
                action={restoreItemAction}
                className={textActionClass}
              />
              <ConfirmDialog
                triggerLabel="Elimina"
                title="Eliminare la voce?"
                description={`«${text}» sparisce per sempre: non si può annullare.`}
                confirmLabel="Elimina la voce"
                fields={{ id }}
                action={deleteItemAction}
              />
            </>
          }
        >
          {/* All of it: here one decides whether it goes for good. */}
          <p className="px-1 py-2 wrap-break-word whitespace-pre-line">
            {text}
          </p>
        </InboxRow>
      ))}
    </ul>
  );
}
