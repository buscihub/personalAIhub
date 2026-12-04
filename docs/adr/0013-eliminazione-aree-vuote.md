# ADR-0013: Eliminazione delle aree solo se vuote

- **Data:** 2026-12-02
- **Stato:** Accettata
- **Task collegato:** 1.10

## Contesto

Nella fase 1 le aree si potevano solo archiviare: nessuna policy e nessun permesso di delete, nemmeno per
`service_role`. Usando l'app l'autore vuole anche eliminarle, per esempio un'area creata per sbaglio. Task e note
puntano alle aree con una chiave esterna composta `(area_id, user_id)`, `no action`. Le migrazioni della fase 1 sono
già applicate nel cloud.

## Decisione

Un'area si **elimina solo se nessun task e nessuna nota la usa**; altrimenti l'app dice quanti la usano e propone di
archiviarla. Una migrazione nuova concede `delete` su `areas` ad `authenticated` e `service_role` e aggiunge la policy
di proprietà per la delete; la policy restrittiva `aal2` copre già ogni operazione. Il divieto per un'area usata lo dà
la chiave esterna esistente: Postgres rifiuta la cancellazione (23503) anche se il conteggio dell'app arriva tardi.
L'archiviazione resta.

## Alternative considerate

- **Task e note diventano "Senza area"** (`on delete set null (area_id)`) — un tocco solo, ma si perde in silenzio a
  quale area appartenevano.
- **Spostare tutto in un'altra area prima di eliminare** — più ordinato, più lavoro da costruire; si può aggiungere poi.
- **Eliminare anche task e note** — perdita di dati.
- **Solo archiviazione** (scelta della fase 1) — non permette di togliere un'area creata per sbaglio.

## Conseguenze

- Il controllo vale per chiunque scriva, anche per script e `service_role`: non dipende dall'app.
- Le voci dell'Inbox non puntano alle aree, quindi non bloccano. Gli eventi (fase 3) avranno una chiave esterna
  `no action` come task e note e bloccheranno allo stesso modo.
- Rilanciare `supabase/default_areas.sql` ricrea un'area iniziale eliminata, come già succede per una rinominata.
- Un'area eliminata non si recupera: l'app chiede conferma.
