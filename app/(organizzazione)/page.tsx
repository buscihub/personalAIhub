import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listAreas } from "@/lib/core/areas";
import { HOME_PATH, INBOX_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { APP_TIME_ZONE, startOfRomeDay, today } from "@/lib/core/time";
import { countPendingItems } from "@/lib/modules/organizzazione/inbox/repository";
import { isLate } from "@/lib/modules/organizzazione/tasks/details";
import { listTasks } from "@/lib/modules/organizzazione/tasks/repository";
import { TaskList } from "./task/task-list";

export const metadata: Metadata = { title: "Oggi · Hub personale" };

// Static shell with the title; clock, session and data in the hole (ADR-0008).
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
  // Asked once: a request across midnight must not mix two days.
  const day = today();

  // One read for both lists: a task cannot be in neither, or in both.
  const [tasks, areas, inboxCount] = await Promise.all([
    listTasks({ dueBy: day }),
    listAreas(),
    countPendingItems(),
  ]);
  const late = tasks.filter((task) => isLate(task, day));
  const dueToday = tasks.filter((task) => !isLate(task, day));

  return (
    <>
      <p className="text-sm text-muted first-letter:uppercase">
        <time dateTime={day}>{longDay.format(startOfRomeDay(day))}</time>
      </p>
      <ul aria-label="Riepilogo" className="grid grid-cols-3 gap-2">
        <li className={tileClass}>
          <TileContent count={late.length} label="in ritardo" alert />
        </li>
        <li className={tileClass}>
          <TileContent count={dueToday.length} label="oggi" />
        </li>
        <li>
          <Link
            href={INBOX_PATH}
            className={`${tileClass} block h-full hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus`}
          >
            <TileContent count={inboxCount} label="in Inbox" />
          </Link>
        </li>
      </ul>

      {late.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-danger">In ritardo</h2>
          <TaskList
            label="Task in ritardo"
            tasks={late}
            areas={areas}
            today={day}
          />
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-muted">Scadenze di oggi</h2>
        {dueToday.length > 0 ? (
          <TaskList
            label="Task in scadenza oggi"
            tasks={dueToday}
            areas={areas}
            today={day}
            dueDate={false}
          />
        ) : (
          <p className="text-muted">Nessuna scadenza oggi.</p>
        )}
      </section>
      <p className="text-sm text-muted">Accesso come {user.email}.</p>
    </>
  );
}

const tileClass = "rounded-card border border-border bg-surface p-3";

// `alert`: red when there is something. The words say it too.
function TileContent({
  count,
  label,
  alert = false,
}: {
  count: number;
  label: string;
  alert?: boolean;
}) {
  return (
    <>
      <strong
        className={`block text-3xl ${alert && count > 0 ? "text-danger" : ""}`}
      >
        {count}
      </strong>{" "}
      <span className="text-sm text-muted">{label}</span>
    </>
  );
}
