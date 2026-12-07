"use client";

import { FormMessage } from "@/components/forms/form-message";
import { UNEXPECTED_ERROR_MESSAGE } from "@/components/forms/messages";
import { Button } from "@/components/ui/button";

// In place of a page that failed: the database did not answer, or the check of a row could not be
// sent. No detail of the error on screen; the navigation stays.
export default function OrganizzazioneError({ retry }: { retry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <FormMessage message={UNEXPECTED_ERROR_MESSAGE} tone="error" />
      <Button variant="secondary" onClick={() => retry()}>
        Riprova
      </Button>
    </div>
  );
}
