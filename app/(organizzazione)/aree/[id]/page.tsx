import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { AreaBadge } from "@/components/ui/area-badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { getArea } from "@/lib/core/areas";
import { idSchema } from "@/lib/core/form-schema";
import { AREAS_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { deleteAreaAction } from "../actions";
import { ArchiveForm, RestoreForm } from "../restore-form";
import { EditAreaForm } from "./edit-area-form";

export const metadata: Metadata = { title: "Modifica area · Hub personale" };

export default function EditAreaPage({ params }: PageProps<"/aree/[id]">) {
  return (
    <>
      <Link href={AREAS_PATH} className={textActionClass}>
        ← Tutte le aree
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Modifica area</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <EditArea params={params} />
      </Suspense>
    </>
  );
}

async function EditArea({ params }: Pick<PageProps<"/aree/[id]">, "params">) {
  const { id } = await params;
  // Only a well-formed id comes back in the URL after the second factor.
  const areaId = idSchema.safeParse(id);
  await requireAal2(
    areaId.success ? `${AREAS_PATH}/${areaId.data}` : AREAS_PATH,
  );
  if (!areaId.success) notFound();

  const area = await getArea(areaId.data);
  if (!area) notFound();

  return (
    <>
      <p className="flex flex-wrap items-center gap-2">
        <AreaBadge {...area} />
        {area.archived && (
          <span className="text-sm text-muted">Archiviata</span>
        )}
      </p>
      <EditAreaForm area={area} />
      <div className="mt-4 flex flex-col items-start gap-3 border-t border-border pt-6">
        <p className="text-sm text-muted">
          {area.archived
            ? "Ripristinata, si può scegliere di nuovo."
            : "Archiviata, resta sui task e sulle note che l'hanno già, ma non si può più scegliere."}
        </p>
        {area.archived ? (
          <RestoreForm area={area} />
        ) : (
          <ArchiveForm area={area} />
        )}
      </div>
      {/* Archived ones too. The database refuses an area in use; the dialog then says by what. */}
      <div className="mt-4 flex flex-col items-start gap-3 border-t border-border pt-6">
        <p className="text-sm text-muted">
          Si elimina solo se nessun task e nessuna nota la usa.
        </p>
        <ConfirmDialog
          triggerLabel="Elimina"
          title="Eliminare l'area?"
          description={`«${area.name}» sparisce per sempre: non si può annullare.`}
          confirmLabel="Elimina l'area"
          fields={{ id: area.id }}
          action={deleteAreaAction}
        />
      </div>
    </>
  );
}
