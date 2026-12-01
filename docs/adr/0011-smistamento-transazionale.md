# ADR-0011: Smistamento dell'Inbox in un'unica transazione

- **Data:** 2026-12-01
- **Stato:** Proposta (revisione dell'autore a fine fase 1, prima del `db push`)
- **Task collegato:** 1.4

## Contesto

Smistare una voce vuol dire creare un task o una nota **e** segnare la voce come smistata (§3.3). Con due chiamate
separate un errore a metà lascia un doppione o una voce persa, e due tocchi ravvicinati creano due elementi. Il client
Supabase non offre transazioni su più chiamate.

## Decisione

Lo smistamento è una **funzione Postgres per destinazione** (verso task, verso nota), `security invoker`, con
`search_path` fissato ed `execute` concesso solo ad `authenticated`. In un'unica transazione: blocca la voce
(`for update`), dà errore se non è da smistare, inserisce l'elemento, scrive data, tipo e id sulla voce.

Un vincolo nel database ammette solo tre stati della voce: da smistare, smistata, scartata. Non ci sono annullamento
né conversione tra task e nota. `result_id` non è una chiave esterna: se l'elemento viene eliminato resta come storico.

## Alternative considerate

- **Due chiamate dal repository, con compensazione in caso di errore** — la compensazione può fallire a sua volta e
  non evita la doppia chiamata concorrente.
- **Una sola funzione con parametri `jsonb`** — meno codice SQL, ma senza tipi: gli errori arrivano in esecuzione e i
  tipi generati non aiutano.
- **`security definer`** — salterebbe la RLS: servirebbe ripetere a mano proprietà e `aal2` (§3.4 lo sconsiglia).
- **Trigger sull'inserimento di task e note** — nasconde lo smistamento dentro tabelle che non lo conoscono.

## Conseguenze

- RLS e policy `aal2` valgono anche dentro le funzioni: una voce o un'area altrui danno errore.
- Due chiamate concorrenti creano un solo elemento: la seconda aspetta il lock e trova la voce già smistata.
- Le funzioni danno un solo errore (`PT409`, che diventa un 409) per voce già trattata, inesistente, altrui o vista da
  `aal1`: il chiamante non le distingue.
- Il vincolo controlla gli stati ammessi, non i passaggi tra uno stato e l'altro: «niente annullamento» e «una smistata
  non si elimina» li garantisce il repository, non il database (la policy di delete è quella di §3.4). **Da decidere
  dall'autore nella revisione:** accettarlo o portarlo nel database prima del `db push`.
- Il vincolo ammette già `event` (§3.3), usato dalla fase 3.
- Una nuova destinazione (eventi, fase 3) richiede una nuova funzione e quindi una migrazione.
- L'assistente (fase 5) userà le stesse funzioni dal repository, dopo la conferma.
