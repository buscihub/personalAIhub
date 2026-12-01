import { Suspense, type ReactNode } from "react";
import { AppNav } from "@/components/nav/app-nav";
import { requireAal2 } from "@/lib/core/session";

// Layout of the Organizzazione module (§3.2): Oggi, Inbox, Task, Note, Calendario, Revisioni.
// Static shell (prerendered, the same for everyone, ADR-0008): skip link, navigation and the
// frame of the content. The session check is the dynamic hole inside <Suspense>, and the pages
// render inside it: on a full page load nothing of a page is streamed before requireAal2()
// has passed. It is not the only check: each page checks again (see PlaceholderPage), because
// client-side navigation does not re-render this layout.
export default function OrganizzazioneLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh md:flex">
      <a
        href="#contenuto"
        className="sr-only focus:not-sr-only focus:fixed focus:top-[calc(var(--spacing-safe-top)+0.5rem)] focus:left-2 focus:z-20 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:outline-2 focus:outline-focus"
      >
        Vai al contenuto
      </a>
      <AppNav />
      {/* pb-nav-clear on phones: the floating bar plus the safe area, so it never covers the
          content. */}
      <main
        id="contenuto"
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 pt-6 pb-nav-clear md:px-8 md:pt-10 md:pb-10"
      >
        <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
          <SignedIn>{children}</SignedIn>
        </Suspense>
      </main>
    </div>
  );
}

// Lets the pages through only with the second factor verified (aal2). Without a path to come
// back to (a layout does not know the URL) it uses the home page; proxy.ts has already sent an
// aal1 session to /mfa/verify with the real path.
async function SignedIn({ children }: { children: ReactNode }) {
  await requireAal2();
  return children;
}
