import { NotFoundMessage } from "@/components/layout/not-found-message";
import { INBOX_PATH } from "@/lib/core/routes";

// Also for an item that exists but is not to be sorted any more.
export default function InboxItemNotFound() {
  return (
    <NotFoundMessage
      title="Voce non trovata"
      description="Forse è già stata smistata, scartata o eliminata."
      listPath={INBOX_PATH}
      listLabel="Inbox"
    />
  );
}
