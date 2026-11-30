import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export const metadata: Metadata = { title: "Inbox · Hub personale" };

export default function InboxPage() {
  return (
    <PlaceholderPage
      title="Inbox"
      path="/inbox"
      description="la cattura e lo smistamento delle voci."
    />
  );
}
