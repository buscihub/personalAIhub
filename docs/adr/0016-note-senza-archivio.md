# ADR-0016: Note senza archivio

- **Data:** 2026-12-05
- **Stato:** Accettata
- **Task collegato:** 1.13

## Contesto

Con ADR-0015 le note hanno tre stati: Attiva, Abbandonata, Archiviata. Una nota che non serve più si può anche
eliminare (con conferma). Archiviata e Abbandonata dicono quasi la stessa cosa ("questa nota è chiusa"), e insieme
all'eliminazione l'archivio non aggiunge niente. L'autore ha scelto di toglierlo (05/12/2026).

## Decisione

Lo stato delle note è solo **`active`** (Attiva, predefinito) o **`abandoned`** (Abbandonata, motivo facoltativo).
`archived` sparisce. La migrazione del 1.13 (`note_abandoned`) sostituisce il tipo `note_status` con uno nuovo
(`active`, `abandoned`): le note archiviate diventano abbandonate senza motivo, le altre restano attive. La stessa
migrazione ridefinisce `return_note_to_inbox` con `n.status = 'active'`, perché la versione nel cloud confronta con
`archived`, che nel nuovo tipo non esiste, e poi aggiunge `abandon_reason` (colonna, vincolo, trigger). Un tipo creato
nella stessa transazione si usa subito: il limite di Postgres riguarda solo `add value` su un enum esistente.

Correzione (05/12/2026): la prima versione di questa decisione modificava `note_kind` (1.11), credendola non ancora
applicata nel cloud. Era già applicata: la modifica non sarebbe mai arrivata nel cloud e violava la regola 4.
`note_kind` è tornata identica alla versione nel cloud e il cambio di tipo è passato in `note_abandoned`.

Vale solo per le note: le aree mantengono archivia e ripristina (un'area con task o note non si elimina, ADR-0013).

## Alternative considerate

- **Tenere i tre stati** — due stati chiusi quasi uguali, più l'eliminazione: tre modi per togliere una nota di mezzo.
- **Archiviate → attive** — tornerebbero nella lista predefinita note che l'autore aveva già messo da parte.
- **Modificare `note_kind`** — scelta all'inizio, ma `note_kind` è già nel cloud: una migrazione applicata non si
  modifica (regola 4).
- **Togliere l'archivio anche alle aree** — un'area con elementi collegati non si può eliminare: senza archivio
  resterebbe per sempre tra le attive.

## Conseguenze

- Pagina della nota: pulsanti Attiva / Abbandonata (con conferma e motivo) ed Elimina. Filtro per stato: attive,
  abbandonate, tutte.
- Sostituisce le parti di ADR-0014 (stato `active`/`archived`) e di ADR-0015 (`add value 'abandoned'` sul tipo delle
  note) che parlano dell'archivio delle note.
- Le note archiviate da Notion: la corrispondenza si decide con l'import (fase 4, D13); il candidato ovvio è
  Abbandonata.
- Per le note serve un solo `supabase db push`: la migrazione del 1.13.
