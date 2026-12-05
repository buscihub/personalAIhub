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
`archived` sparisce. La migrazione `note_kind` (1.11), non ancora applicata nel cloud, crea direttamente il tipo
`note_status` con `active` e `abandoned`; le note archiviate diventano abbandonate senza motivo, le altre attive.
La stessa migrazione ridefinisce `return_note_to_inbox` con `n.status = 'active'`, perché la versione nel cloud
confronta con `archived`, che nel nuovo tipo non esiste. Il task 1.13 aggiunge solo `abandon_reason` (colonna,
vincolo, trigger).

Vale solo per le note: le aree mantengono archivia e ripristina (un'area con task o note non si elimina, ADR-0013).

## Alternative considerate

- **Tenere i tre stati** — due stati chiusi quasi uguali, più l'eliminazione: tre modi per togliere una nota di mezzo.
- **Archiviate → attive** — tornerebbero nella lista predefinita note che l'autore aveva già messo da parte.
- **Migrazione nuova nel 1.13 che ricrea il tipo** — corretta, ma il tipo cambierebbe due volte in due file non ancora
  applicati; modificare `note_kind` è ammesso fino al `supabase db push` (regola 4).
- **Togliere l'archivio anche alle aree** — un'area con elementi collegati non si può eliminare: senza archivio
  resterebbe per sempre tra le attive.

## Conseguenze

- Pagina della nota: pulsanti Attiva / Abbandonata (con conferma e motivo) ed Elimina. Filtro per stato: attive,
  abbandonate, tutte.
- Sostituisce le parti di ADR-0014 (stato `active`/`archived`) e di ADR-0015 (`add value 'abandoned'` sul tipo delle
  note) che parlano dell'archivio delle note.
- Le note archiviate da Notion: la corrispondenza si decide con l'import (fase 4, D13); il candidato ovvio è
  Abbandonata.
- Un `supabase db push` in meno: per le note serve `note_kind` (modificata) e la migrazione del 1.13.
