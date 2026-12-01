import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hub personale",
  description:
    "Inbox, task, note e calendario, con un assistente che propone e non decide.",
};

// The page reaches the edges of the iPhone screen, under the notch and the home indicator: the
// bars need it to see through. Whoever touches an edge adds the safe area (app/globals.css).
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it" className="h-full antialiased">
      <body className="min-h-full bg-background pr-safe-right pl-safe-left font-sans text-foreground">
        {children}
      </body>
    </html>
  );
}
