import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { HOME_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { APP_TIME_ZONE, startOfRomeDay, today } from "@/lib/core/time";

export const metadata: Metadata = { title: "Oggi · Hub personale" };

// "Oggi" (phase 1.5 fills it). For now: the day in Rome and who is signed in.
export default function OggiPage() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Oggi</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <TodayPanel />
      </Suspense>
    </>
  );
}

// Long Italian form of a day, e.g. "sabato 28 novembre 2026". The day itself comes from
// today(); this only writes it in words, at the Rome midnight that starts it.
const longDay = new Intl.DateTimeFormat("it-IT", {
  timeZone: APP_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

async function TodayPanel() {
  // Request time only: the clock and the session are read on each request, never while
  // prerendering the shell (ADR-0008). requireAal2() calls connection() too; it is repeated
  // here because today() needs it whatever the session check does.
  await connection();
  const user = await requireAal2(HOME_PATH);
  const day = longDay.format(startOfRomeDay(today()));
  return (
    <div className="flex flex-col gap-2">
      <p>
        È <time dateTime={today()}>{day}</time>.
      </p>
      <p className="text-muted">
        In arrivo: scadenze, ritardi e Inbox di oggi.
      </p>
      <p className="text-sm text-muted">Accesso come {user.email}.</p>
    </div>
  );
}
