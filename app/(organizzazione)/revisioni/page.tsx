import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export const metadata: Metadata = { title: "Revisioni · Hub personale" };

export default function RevisioniPage() {
  return (
    <PlaceholderPage
      title="Revisioni"
      path="/revisioni"
      description="le revisioni guidate del mercoledì e della domenica."
    />
  );
}
