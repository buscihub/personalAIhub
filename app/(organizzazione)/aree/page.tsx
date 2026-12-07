import type { Metadata } from "next";
import { Suspense } from "react";
import { rowClass } from "@/components/ui/row-link";
import { suggestColor } from "@/lib/core/area-suggestions";
import { listAreas } from "@/lib/core/areas";
import { AREAS_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { ActiveAreas } from "./active-areas";
import { AreaLink } from "./area-link";
import { NewAreaForm } from "./new-area-form";
import { RestoreForm } from "./restore-form";

export const metadata: Metadata = { title: "Aree · Hub personale" };

// Static shell with the title; session and data in the hole (ADR-0008).
export default function AreasPage() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Aree</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <Areas />
      </Suspense>
    </>
  );
}

async function Areas() {
  await requireAal2(AREAS_PATH);
  const areas = await listAreas();
  const active = areas.filter(({ archived }) => !archived);
  const archived = areas.filter(({ archived }) => archived);

  return (
    <>
      <NewAreaForm suggestedColor={suggestColor(areas)} />
      {active.length > 0 ? (
        <ActiveAreas areas={active} />
      ) : (
        <p className="text-muted">Nessuna area attiva.</p>
      )}
      {archived.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted">Archiviate</h2>
          <p className="text-sm text-muted">
            Restano sui task e sulle note che le hanno già, ma non si possono
            scegliere.
          </p>
          <ul
            aria-label="Aree archiviate"
            className="overflow-hidden rounded-card border border-border bg-surface"
          >
            {archived.map((area) => (
              <li key={area.id} className={`${rowClass} flex-wrap pl-3`}>
                <AreaLink area={area} />
                <RestoreForm area={area} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
