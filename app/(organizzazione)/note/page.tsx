import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export const metadata: Metadata = { title: "Note · Hub personale" };

export default function NotePage() {
  return (
    <PlaceholderPage
      title="Note"
      path="/note"
      description="le note in Markdown."
    />
  );
}
