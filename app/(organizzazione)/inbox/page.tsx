import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { RowLink } from "@/components/ui/row-link";
import { DISCARDED_PATH, INBOX_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { listPendingItems } from "@/lib/modules/organizzazione/inbox/repository";
import { discardItemAction } from "./actions";
import { CaptureForm } from "./capture-form";
import { InboxRow, ItemButton } from "./inbox-row";

export const metadata: Metadata = { title: "Inbox · Hub personale" };

// Static shell with the title; session and data in the hole (ADR-0008).
export default function InboxPage() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Inbox</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <Inbox />
      </Suspense>
    </>
  );
}

async function Inbox() {
  await requireAal2(INBOX_PATH);
  const items = await listPendingItems();

  return (
    <>
      <CaptureForm pendingItems={items} />
      {items.length === 0 ? (
        <p className="text-muted">Niente da smistare.</p>
      ) : (
        <>
          <h2 className="text-sm font-semibold text-muted">
            Da smistare, {items.length}
          </h2>
          <ul
            aria-label="Voci da smistare"
            className="overflow-hidden rounded-card border border-border bg-surface"
          >
            {items.map(({ id, text }) => (
              <InboxRow
                key={id}
                actions={
                  <>
                    <SortLink id={id} to="task" label="Task" itemText={text} />
                    <SortLink id={id} to="nota" label="Nota" itemText={text} />
                    <ItemButton
                      id={id}
                      label="Scarta"
                      itemText={text}
                      action={discardItemAction}
                      className={`${textActionClass} text-muted!`}
                    />
                  </>
                }
              >
                <RowLink title={text} href={`${INBOX_PATH}/${id}`} />
              </InboxRow>
            ))}
          </ul>
        </>
      )}
      <Link href={DISCARDED_PATH} className={textActionClass}>
        Scartate
      </Link>
    </>
  );
}

function SortLink({
  id,
  to,
  label,
  itemText,
}: {
  id: string;
  to: "task" | "nota";
  label: string;
  itemText: string;
}) {
  return (
    <Link
      href={`${INBOX_PATH}/${id}/${to}`}
      aria-label={`${label}: ${itemText}`}
      className={textActionClass}
    >
      {label}
    </Link>
  );
}
