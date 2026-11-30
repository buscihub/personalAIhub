import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export const metadata: Metadata = { title: "Task · Hub personale" };

export default function TaskPage() {
  return (
    <PlaceholderPage
      title="Task"
      path="/task"
      description="i task con area, priorità e scadenza."
    />
  );
}
