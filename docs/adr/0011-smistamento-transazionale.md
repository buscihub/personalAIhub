# ADR-0011: Smistamento dell'Inbox in un'unica transazione

- **Data:** 2026-12-01
- **Stato:** Accettata
- **Task collegato:** 1.4, 1.9

## Contesto

Smistare una voce vuol dire creare un task o una nota **e** segnare la voce come smistata (§3.3). Con due chiamate
separate un errore a metà lascia un doppione o una voce persa, e due tocchi ravvicinati creano due elementi. Il client
Supabase non offre transazioni su più chiamate.

## Decisione

Lo smistamento è una **funzione Postgres per destinazione** (verso task, verso nota), `security invoker`, con
`search_path` fissato ed `execute` concesso solo ad `authenticated`. In un'unica transazione: blocca la voce
(`for update`), dà errore se non è da smistare, inserisce l'elemento, scrive data, tipo e id sulla voce.

Un vincolo nel database ammette solo tre stati della voce: da smistare, smistata, scartata. Un trigger vieta di
modificare una voce smistata, salvo riportarla a "da smistare" quando il suo task o la sua nota non esiste più. La policy
di delete riguarda solo le scartate.

**Annullamento ("Riporta in Inbox", 1.9):** una funzione per task e una per nota, `security invoker`. In un'unica
transazione: blocca l'elemento e la voce, rifiuta task completati e note archiviate, elimina l'elemento, riporta la voce a
"da smistare". Le modifiche fatte all'elemento si perdono, quindi l'app chiede conferma. Non c'è una conversione diretta
tra task e nota: si riporta in Inbox e si smista di nuovo.

`result_id` non è una chiave esterna: se l'elemento viene eliminato a mano resta come storico.

## Alternative considerate

- **Due chiamate dal repository, con compensazione in caso di errore** — la compensazione può fallire a sua volta e
  non evita la doppia chiamata concorrente.
- **Una sola funzione con parametri `jsonb`** — meno codice SQL, ma senza tipi: gli errori arrivano in esecuzione e i
  tipi generati non aiutano.
- **`security definer`** — salterebbe la RLS: servirebbe ripetere a mano proprietà e `aal2` (§3.4 lo sconsiglia).
- **Nessun annullamento** (prima versione di questa ADR) — sbagliare smistamento è comune e non c'era rimedio.
- **Permessi per colonna sullo stato** — le funzioni `invoker` non potrebbero più scriverlo.
- **Trigger sull'inserimento di task e note** — nasconde lo smistamento dentro tabelle che non lo conoscono.

## Conseguenze

- RLS e policy `aal2` valgono anche dentro le funzioni: una voce o un'area altrui danno errore.
- Due chiamate concorrenti creano un solo elemento: la seconda aspetta il lock e trova la voce già smistata.
- Le funzioni danno un solo errore (`PT409`, che diventa un 409) per voce già trattata, inesistente, altrui o vista da
  `aal1`: il chiamante non le distingue.
- Il vincolo vede solo la riga nuova; i passaggi di stato li controlla il trigger, che confronta la vecchia con la nuova.
  Resta possibile via API segnare come smistata una voce con un `result_id` inventato: limite accettato.
- Una delete vietata dalla policy non dà errore: cancella zero righe. `service_role` e l'editor SQL saltano la RLS, ma
  non il trigger.
- Da un task o una nota già eliminati non si torna in Inbox dall'app (manca una vista "Smistate").
- Il trigger riguarda le modifiche, non le cancellazioni: `service_role` e il proprietario della tabella possono ancora
  eliminare una voce smistata.
- Limiti accettati per richieste scritte a mano: due voci che indicano lo stesso elemento tornano entrambe in Inbox; un
  task ricreato con lo stesso id nell'istante della riapertura può convivere con la voce riaperta.
- Il vincolo ammette già `event` (§3.3), usato dalla fase 3.
- Una nuova destinazione (eventi, fase 3) richiede una nuova coppia di funzioni e l'aggiornamento del trigger, quindi una
  migrazione. Fino ad allora una voce smistata in `event` non si può riportare in Inbox.
- L'assistente (fase 5) userà le funzioni di smistamento dal repository, dopo la conferma; non "Riporta in Inbox", che
  elimina (§3.5).
