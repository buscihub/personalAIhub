"use client";

import { FormMessage } from "@/components/forms/form-message";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import type { AreaName } from "@/lib/core/areas";
import {
  archiveAreaAction,
  restoreAreaAction,
  type AreaFormState,
} from "./actions";

// Archive and restore: one tap, without asking. Each is the undo of the other.

export function RestoreForm({
  area,
  onRestored,
}: {
  area: AreaName;
  onRestored?: () => void;
}) {
  const { state, pending, formProps } = useFormAction(
    restoreAreaAction,
    ({ error }) => {
      if (!error) onRestored?.();
    },
  );
  return (
    <form {...formProps} className="flex flex-col items-start gap-2">
      <input type="hidden" name="id" value={area.id} />
      <Button
        type="submit"
        variant="secondary"
        disabled={pending}
        aria-label={`Ripristina: ${area.name}`}
      >
        Ripristina
      </Button>
      <FormMessage message={state?.error} tone="error" />
    </form>
  );
}

export function ArchiveForm({ area }: { area: AreaName }) {
  const { state, pending, formProps } = useFormAction(archiveAreaAction);
  return (
    <form {...formProps} className="flex flex-col items-start gap-2">
      <input type="hidden" name="id" value={area.id} />
      <Button type="submit" variant="secondary" disabled={pending}>
        Archivia
      </Button>
      <FormMessage message={state?.error} tone="error" />
    </form>
  );
}

// Under a form that was refused because its name is the one of an archived area. A form of its own,
// so outside of that one; its answer takes the place of the refusal.
export function RestoreProposal({
  state,
  setState,
}: {
  state: AreaFormState | null;
  setState: (state: AreaFormState) => void;
}) {
  const { archived, restored } = state ?? {};
  if (archived)
    return (
      <div className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface p-4">
        <p role="status" className="wrap-anywhere">
          «{archived.name}» è tra le aree archiviate: puoi ripristinarla.
        </p>
        <RestoreForm
          area={archived}
          onRestored={() => setState({ restored: archived })}
        />
      </div>
    );
  return (
    <FormMessage
      message={restored && `Ripristinata: ${restored.name}.`}
      tone="info"
    />
  );
}
