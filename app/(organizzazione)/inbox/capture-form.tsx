"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { FormMessage } from "@/components/forms/form-message";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  clearDraft,
  draftText,
  readDraft,
  saveDraft,
  settleDraft,
  subscribeToDraft,
} from "@/lib/modules/organizzazione/inbox/draft";
import {
  storedText,
  type InboxItem,
} from "@/lib/modules/organizzazione/inbox/values";
import { captureAction, type CaptureState } from "./actions";

// The capture field. What it shows *is* the draft: every key is in the browser's storage before
// anything else happens, and only a save confirmed by the server empties it.
export function CaptureForm({ pendingItems }: { pendingItems: InboxItem[] }) {
  // The server renders it empty: it does not know the draft.
  const text = useSyncExternalStore(subscribeToDraft, draftText, () => "");
  const { state, pending, formProps } = useFormAction(capture);
  const { error, textError, saved } = (state ?? {}) as CaptureState;

  // Text typed before this code arrived is only in the page: it joins the draft, if there is one,
  // instead of being replaced by it. Once: when a hidden page is shown again its field still has
  // the text it had, and that one may have been saved or thrown away since.
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const adopted = useRef(false);
  useLayoutEffect(() => {
    if (adopted.current) return;
    adopted.current = true;
    const typed = fieldRef.current?.value ?? "";
    const draft = draftText();
    if (typed !== "" && typed !== draft)
      saveDraft(draft === "" ? typed : `${draft}\n${typed}`);
  }, []);

  // The answer to a save got lost, but the list has the item with this very text: saved. Otherwise
  // the text would be in both places, and sending it again after correcting the item in the list
  // would add the old text as a second item.
  useEffect(() => {
    const draft = readDraft();
    if (!draft) return;
    const item = pendingItems.find(({ id }) => id === draft.id);
    if (item?.text === storedText(draft.text)) clearDraft();
  }, [pendingItems]);

  return (
    <form {...formProps} aria-label="Cattura" className="flex flex-col gap-3">
      <Field
        as="textarea"
        ref={fieldRef}
        label="Scrivi quello che hai in mente"
        name="text"
        rows={3}
        required
        autoComplete="off"
        value={text}
        onChange={(event) => saveDraft(event.currentTarget.value)}
        error={textError}
      />
      <FormMessage message={error} tone="error" />
      <FormMessage message={saved ? "Salvata." : null} tone="info" />
      <Button type="submit" disabled={pending} className="self-end">
        {pending ? "Salvo…" : "Salva"}
      </Button>
    </form>
  );
}

// The draft, not what the form has: for a submit that came before this code they may differ (see
// above), and the draft is the one with everything.
async function capture(formData: FormData): Promise<CaptureState> {
  const draft = readDraft() ?? saveDraft(String(formData.get("text") ?? ""));
  if (draft) {
    formData.set("id", draft.id);
    formData.set("text", draft.text);
  }
  const result = await captureAction(formData);
  if (draft && result.saved) settleDraft(draft);
  return result;
}
