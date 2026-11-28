import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export const metadata: Metadata = { title: "Calendario · Hub personale" };

export default function CalendarioPage() {
  return (
    <PlaceholderPage
      title="Calendario"
      path="/calendario"
      description="l'agenda del giorno e della settimana."
    />
  );
}
