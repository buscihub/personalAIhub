import Link from "next/link";
import { areaColorClass } from "@/lib/core/area-colors";
import type { Area } from "@/lib/core/areas";
import { AREAS_PATH } from "@/lib/core/routes";

// An area in the lists of this page: the whole name, which the badge would cut.
export function AreaLink({ area }: { area: Area }) {
  return (
    <Link
      href={`${AREAS_PATH}/${area.id}`}
      className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
    >
      <span
        aria-hidden="true"
        className={`flex size-9 shrink-0 items-center justify-center rounded-full ${areaColorClass(area.color)}`}
      >
        {area.emoji}
      </span>
      <span className="min-w-0 wrap-anywhere">{area.name}</span>
    </Link>
  );
}
