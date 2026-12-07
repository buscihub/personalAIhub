import { areaColorClass } from "@/lib/core/area-colors";

export type AreaBadgeProps = {
  name: string;
  emoji: string | null;
  // As it comes from the database: an unknown name or null gets the neutral look.
  color: string | null;
};

// The label of an area. The name is always written: the color alone never carries the meaning.
export function AreaBadge({ name, emoji, color }: AreaBadgeProps) {
  return (
    <span
      className={`inline-block max-w-36 truncate rounded-full px-2.5 py-0.5 text-xs font-semibold ${areaColorClass(color)}`}
    >
      {emoji && <span aria-hidden="true">{emoji} </span>}
      {name}
    </span>
  );
}
