# ADR-0014: Tipo e stato delle note separati

- **Data:** 2026-12-02
- **Stato:** Accettata; lo stato `archived` delle note è sostituito da ADR-0016
- **Task collegato:** 1.11

## Contesto

Lo stato delle note (`idea`, `in_progress`, `archived`) mescolava due cose: "Idea" dice che cos'è la nota, "In corso"
dice a che punto è. Le note sono le ex "Note & Risorse" di Notion: idee, ma anche link, articoli e appunti, per i quali
né "Idea" né "In corso" dicono qualcosa. L'autore ha scelto di separare le due informazioni (02/12/2026).

## Decisione

Due colonne: **`kind`** (`idea`, `resource`, `note`: Idea, Risorsa, Appunto; predefinito `note`) e **`status`** ridotto a
`active` e `archived` (Attiva, Archiviata; predefinito `active`). Migrazione nuova, perché quella delle note è già
applicata nel cloud: l'enum `note_status` viene sostituito (`idea` e `in_progress` → `active`), `kind` si aggiunge con
`idea` per le righe esistenti (nate tutte come "Idea") senza riscrivere `updated_at`, poi il predefinito passa a `note`.

Una nota nuova nasce sempre attiva; dalla pagina Note si sceglie il tipo, dallo smistamento dell'Inbox vale il
predefinito (Appunto). Il tipo si cambia nel modulo di modifica, lo stato con i pulsanti della pagina della nota.

## Alternative considerate

- **Solo etichette nuove sugli stessi tre stati** — nessuna migrazione, ma il problema resta: un link salvato non è
  "da sviluppare" né "in lavorazione".
- **Un percorso unico: Da rivedere → Di riferimento → Archiviata** — una migrazione più piccola (rinomina dei valori),
  ma non permette di filtrare per tipo e rimette insieme tipo e stato.
- **Tipo come testo libero o etichette** — più flessibile, ma senza un elenco chiuso filtri e import diventano incerti.
- **`alter type … add value` / `rename value` sull'enum esistente** — Postgres non toglie valori da un enum: servirebbe
  comunque un tipo nuovo.

## Conseguenze

- Filtro per tipo nella lista delle note (`?tipo=`); il filtro per stato resta (attive, archiviate, tutte).
- Le funzioni dell'Inbox non cambiano: inseriscono la nota senza tipo né stato (valgono i predefiniti) e "Riporta in
  Inbox" confronta ancora con `archived`.
- La corrispondenza con le proprietà di "Note & Risorse" di Notion si decide con l'import (fase 4, D13).
- Serve un `supabase db push` per la nuova migrazione, insieme a `delete_areas`.
