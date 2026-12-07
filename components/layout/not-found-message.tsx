import Link from "next/link";
import { textActionClass } from "@/components/forms/styles";

// Same answer for something that was deleted, never existed or belongs to someone else.
export function NotFoundMessage({
  title,
  description,
  listPath,
  listLabel,
}: {
  title: string;
  description: string;
  listPath: string;
  listLabel: string;
}) {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="text-muted">{description}</p>
      <Link href={listPath} className={textActionClass}>
        ← {listLabel}
      </Link>
    </>
  );
}
