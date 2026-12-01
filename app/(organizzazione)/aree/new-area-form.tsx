"use client";

import { useRef, useState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { useFormAction } from "@/components/forms/use-form-action";
import { AreaBadge } from "@/components/ui/area-badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { AreaColor } from "@/lib/core/area-colors";
import { suggestEmoji } from "@/lib/core/area-suggestions";
import { createAreaAction, type AreaFormState } from "./actions";
import { AreaDetailFields } from "./area-fields";
import { RestoreProposal } from "./restore-form";

// The name is enough: emoji and color are proposed. `null` is "not chosen", and shows the proposal,
// which follows the name; anything else is the user's, the empty field too, and nothing replaces it.
export function NewAreaForm({ suggestedColor }: { suggestedColor: AreaColor }) {
  // The field keeps its own text, so what is written before this code arrives stays there: this is
  // a copy, for the proposals.
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [chosenEmoji, setEmoji] = useState<string | null>(null);
  const [chosenColor, setColor] = useState<string | null>(null);
  const emoji = chosenEmoji ?? suggestEmoji(name);
  const color = chosenColor ?? suggestedColor;

  function startAgain() {
    if (nameRef.current) nameRef.current.value = "";
    setName("");
    setEmoji(null);
    setColor(null);
  }

  const { state, pending, formProps, setState } = useFormAction(
    createAreaAction,
    (result, _form, sent) => {
      if (!("saved" in result) || !result.saved) return;
      // Empty for the next one, unless it is already being written.
      if (nameRef.current?.value === sent.get("name")) startAgain();
    },
  );
  const { fieldErrors, saved } = (state ?? {}) as AreaFormState;

  return (
    <>
      <form
        {...formProps}
        aria-label="Nuova area"
        className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4"
      >
        <Field
          ref={nameRef}
          label="Nuova area"
          name="name"
          required
          autoComplete="off"
          onChange={(event) => setName(event.currentTarget.value)}
          error={fieldErrors?.name}
        />
        <AreaDetailFields
          emoji={{
            value: emoji,
            onChange: (event) => setEmoji(event.currentTarget.value),
          }}
          color={{
            value: color,
            onChange: (event) => setColor(event.currentTarget.value),
          }}
          errors={fieldErrors}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-muted">
            Anteprima{" "}
            <AreaBadge
              name={name.trim() || "Nuova area"}
              emoji={emoji}
              color={color}
            />
          </p>
          <Button type="submit" disabled={pending}>
            {pending ? "Aggiungo…" : "Aggiungi"}
          </Button>
        </div>
        <FormMessage message={state?.error} tone="error" />
        <FormMessage
          message={saved && `Aggiunta: ${saved.title}.`}
          tone="info"
        />
      </form>
      <RestoreProposal
        state={state}
        setState={(restored) => {
          startAgain();
          setState(restored);
        }}
      />
    </>
  );
}
