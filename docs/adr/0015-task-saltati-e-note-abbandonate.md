# ADR-0015: Task saltati e note abbandonate

- **Data:** 2026-12-04
- **Stato:** Accettata; per le note, l'archivio è tolto da ADR-0016
- **Task collegato:** 1.12, 1.13

## Contesto

Un task si chiude solo completandolo, una nota solo archiviandola. Ma alcuni task si decide di non farli, e alcune
idee o risorse, dopo averle valutate, non si portano avanti. Oggi restano aperti, oppure si segnano come fatti o
archiviati, e così non si distinguono più da ciò che è stato fatto davvero. L'autore vuole uno stato in più per
ciascuno, con un motivo facoltativo (04/12/2026).

## Decisione

Un valore in più nei due enum e una colonna per il motivo:

- **Task:** `task_status` riceve `skipped` (Saltato), dopo `done`. Colonna `tasks.skip_reason` (text, nullable).
- **Note:** `note_status` riceve `abandoned` (Abbandonata), tra `active` e `archived`, per tutti i tipi.
  Colonna `notes.abandon_reason` (text, nullable).

Il motivo, se c'è, non è vuoto (vincolo `check`). Un trigger lo cancella quando lo stato cambia, come già fa
`completed_at` per i task: chi riapre un task o una nota non si porta dietro un motivo vecchio. `completed_at` resta
solo per `done`: un task saltato non è completato.

Saltato e Abbandonata sono stati chiusi: spariscono dalle liste predefinite (che mostrano solo task aperti e note
attive) e dalla vista Oggi, e si ritrovano col filtro per stato. Si salta e si abbandona da un pulsante nella pagina
del task o della nota, con una conferma che chiede il motivo, facoltativo. "Riporta in Inbox" vale solo per task aperti
e note attive.

Saltare e completare si escludono a vicenda (autore, 05/12/2026): un task saltato non si completa, né dalla casella
né dal modulo di modifica. Per completarlo va prima ripreso ("Riprendi", che lo riporta a Da fare).

Una migrazione per task: `alter type … add value` aggiunge il valore senza riscrivere la tabella (togliere un valore,
come in ADR-0014, chiederebbe un tipo nuovo, aggiungerlo no). Le funzioni `return_task_to_inbox` e
`return_note_to_inbox` vanno ridefinite perché oggi escludono solo `done` e `archived`.

## Alternative considerate

- **Usare Completato e Archiviata** — nessuna migrazione, ma non si distingue più ciò che è stato fatto da ciò che è
  stato lasciato, ed è proprio quello che serve alle revisioni.
- **Eliminare il task o la nota** — si perde la traccia della decisione e del motivo.
- **Colonna booleana `skipped` accanto allo stato** — due colonne per una sola informazione, con combinazioni senza
  senso (completato e saltato insieme).
- **Una sola colonna `closing_reason` per qualunque chiusura** — anche per Completato e Archiviata, che un motivo non
  lo chiedono; un nome per tabella dice di più.
- **Abbandonata solo per le Idee** — servirebbe un vincolo tra tipo e stato, ma anche una Risorsa letta può rivelarsi
  inutile.

## Conseguenze

- I filtri per stato di task e note mostrano il nuovo valore (le etichette sono un `Record`: senza l'etichetta il
  codice non compila). Il predefinito della lista task passa da "tutto tranne `done`" a "solo `todo` e
  `in_progress`", quello delle note da "tutto tranne `archived`" ad "`active`".
- Non c'è una data di quando si è saltato o abbandonato: per ora basta `updated_at`. Se le revisioni (fase 5) ne
  avranno bisogno, si aggiunge allora.
- La corrispondenza con gli stati di Notion si decide con l'import (fase 4, D13).
- Servono due `supabase db push`, insieme alle migrazioni ancora non applicate nel cloud.
