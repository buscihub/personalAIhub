import { NotFoundMessage } from "@/components/layout/not-found-message";
import { AREAS_PATH } from "@/lib/core/routes";

export default function AreaNotFound() {
  return (
    <NotFoundMessage
      title="Area non trovata"
      description="L'indirizzo non è quello di un'area."
      listPath={AREAS_PATH}
      listLabel="Tutte le aree"
    />
  );
}
