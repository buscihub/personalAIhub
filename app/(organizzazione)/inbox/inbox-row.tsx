import type { ReactNode } from "react";

// An item in a list: its text, then what can be done with it.
export function InboxRow({
  children,
  actions,
}: {
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <li className="flex flex-col border-t border-border px-3 pt-1 pb-2 first:border-t-0">
      {children}
      <div className="flex flex-wrap items-center gap-x-5 px-1">{actions}</div>
    </li>
  );
}

// One tap: a form with the id of the item. It works before the JavaScript loads.
export function ItemButton({
  id,
  label,
  itemText,
  action,
  className,
}: {
  id: string;
  label: string;
  itemText: string;
  action: (formData: FormData) => Promise<void>;
  className: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        aria-label={`${label}: ${itemText}`}
        className={className}
      >
        {label}
      </button>
    </form>
  );
}
