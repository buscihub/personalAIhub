import { Suspense } from "react";
import { requireAal2 } from "@/lib/core/session";

// Placeholder of a section that a later phase will build ("in arrivo").
// The page checks the session itself, with its own path as return address, even though the
// layout already does: a layout is not re-rendered on client-side navigation, and it does not
// decide whether a page renders or appears in the RSC payload (Next 16 docs, "Layouts and auth
// checks"). Each page therefore guards its own content, inside <Suspense> (ADR-0008).
export function PlaceholderPage({
  title,
  path,
  description,
}: {
  title: string;
  path: string;
  description: string;
}) {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <ComingSoon path={path} description={description} />
      </Suspense>
    </>
  );
}

async function ComingSoon({
  path,
  description,
}: {
  path: string;
  description: string;
}) {
  await requireAal2(path);
  return <p className="text-muted">In arrivo: {description}</p>;
}
