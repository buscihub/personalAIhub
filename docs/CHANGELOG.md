# Changelog — Hub personale

Diario di cosa è stato fatto, in ordine cronologico (più recente in cima). **Non spiega il perché** delle scelte
tecniche — quello sta negli ADR (`docs/adr/`) — registra **cosa è cambiato e quando**.

Una voce per task chiuso: data, task, cosa è cambiato.

---

## 2026-12-07 — 1.13 correzione: cambio di tipo fuori da `note_kind`

- `supabase/migrations/20261202181737_note_kind.sql` risultava già applicata nel cloud (`supabase migration list --remote`): è tornata identica alla versione applicata. Il cambio del tipo `note_status` (archiviate → abbandonate) e la ridefinizione di `return_note_to_inbox` sono passati in `supabase/migrations/20261205101626_note_abandoned.sql`, prima di `abandon_reason`. ADR-0016 e §3.3, §5.1, §6 del design doc corretti. Conversione verificata a mano partendo dallo stato del cloud, non con un test automatico.

## 2026-12-05 — 1.13 Note abbandonate

- Migrazioni: `supabase/migrations/20261205101626_note_abandoned.sql`: `note_status` diventa `active` / `abandoned` (le archiviate diventano abbandonate, senza motivo; le altre attive); `return_note_to_inbox` lavora solo su note attive; colonna `notes.abandon_reason` con vincolo (motivo solo su note abbandonate, non vuoto), trigger `notes_clear_abandon_reason` (tornando attiva, la nota perde il motivo). `lib/db/database.types.ts` aggiornato. ADR-0016 (note senza archivio); spuntato 1.13 in §5.1 del design doc. La conversione delle note esistenti è stata verificata a mano, non con un test automatico.
- Repository (`lib/modules/organizzazione/notes/repository.ts`): `setNoteStatus(id, target)` scrive solo se la nota è ancora nello stato di partenza (attiva per abbandonare, abbandonata per riattivare), con esito `not_allowed` o `not_found`; `updateNote` scrive lo stato "Abbandonata" solo su una nota già abbandonata, mai per scelta dal modulo di modifica. La lista predefinita mostra solo note attive. `notes/schema.ts`: `noteAbandonSchema` (id e motivo facoltativo). `lib/core/form-schema.ts`: `reasonSchema`, condiviso con `taskSkipSchema` in `tasks/schema.ts`.
- Azioni (`app/(organizzazione)/note/actions.ts`): `abandonNoteAction` (con motivo, l'errore compare nella conferma) e `activateNoteAction`; messaggi in `note/messages.ts`.
- Pagina della nota (`app/(organizzazione)/note/[id]/page.tsx`): "Attiva" e "Abbandonata" (la seconda con conferma e campo motivo facoltativo); per una nota abbandonata il motivo è mostrato, o si legge "senza motivo"; "Riporta in Inbox" solo per note attive; "Elimina" con conferma. Filtro in `note-filters.tsx`: Attive / Abbandonate / Tutte.
- Test: aggiornati `tests/app/note-actions.test.ts`, `tests/db/notes-repository.test.ts`, `tests/db/areas-repository.test.ts`, `tests/db/inbox-repository.test.ts`, `tests/e2e/back-to-inbox.spec.ts`, `tests/e2e/notes.spec.ts`, `tests/modules/notes-schema.test.ts`, `tests/rls/areas.test.ts`, `tests/rls/functions.test.ts`, `tests/rls/inbox-items.test.ts`, `tests/rls/notes.test.ts`, `tests/rls/tasks.test.ts`.

## 2026-12-05 — 1.12 Task saltati

- Migrazioni in due file: `supabase/migrations/20261204132918_task_skipped_value.sql` (valore `skipped` nell'enum `task_status`) e `supabase/migrations/20261204132920_task_skipped.sql` (colonna `tasks.skip_reason` con vincolo, trigger `tasks_clear_skip_reason`, `return_task_to_inbox` solo per task `todo` e `in_progress`). `lib/db/database.types.ts` aggiornato. ADR-0015 con la regola "saltato e completato si escludono"; spuntato 1.12 in §5.1 del design doc.
- Repository (`lib/modules/organizzazione/tasks/repository.ts`): `skipTask` (solo da task aperti, con motivo facoltativo) e `resumeTask` (solo da saltato, torna "Da fare"); `setTaskDone` non completa un saltato; `updateTask` rifiuta Completato su un saltato e Saltato su un task non saltato (esito `not_allowed`); la lista senza filtro di stato mostra solo task aperti. `schema.ts`: `taskSkipSchema`; `values.ts`: `isOpenTask`, etichetta "Saltato"; `details.ts`: un saltato non è mai in ritardo e nei dettagli compare "saltato".
- Pagina del task (`app/(organizzazione)/task/[id]/page.tsx`): pulsante "Salta" con conferma e campo motivo; per un task saltato, riquadro con il motivo e pulsante "Riprendi"; "Riporta in Inbox" solo per task aperti. Modulo di modifica: Saltato offerto solo a un task già saltato, Completato non offerto. Azioni `skipTaskAction` e `resumeTaskAction` in `task/actions.ts`, messaggi in `task/messages.ts`. `components/ui/confirm-dialog.tsx` accetta campi extra (`children`) e `variant`; `components/ui/task-row.tsx` non mostra la casella ai task saltati. Filtro per stato con l'opzione Saltato; il predefinito si chiama "Da fare e in corso". La vista Oggi non mostra i saltati, perché usa la lista senza filtro di stato.
- Test: estesi `tests/app/task-actions.test.ts`, `tests/components/ui.test.ts`, `tests/db/tasks-repository.test.ts`, `tests/e2e/tasks.spec.ts`, `tests/modules/tasks-details.test.ts`, `tests/modules/tasks-schema.test.ts`, `tests/rls/tasks.test.ts`, `tests/rls/inbox-items.test.ts`, `tests/rls/functions.test.ts`; adattato `tests/app/today-page.test.ts`.
- Nella stessa modifica, senza spuntare 1.13: documenti per il task 1.13 (ADR-0016 note senza archivio, §3.3, riga 1.13 di §5.1, §6 del design doc).

## 2026-12-02 — 1.11 Tipo delle note separato dallo stato

- Nuova migrazione `supabase/migrations/20261202181737_note_kind.sql`: enum `note_kind` (idea, resource, note) e colonna `notes.kind` (predefinito `note`); `note_status` ridotto ad `active` e `archived`. Le note esistenti diventano Idea attive (o archiviate), senza cambiare `updated_at`. Non ancora applicata nel cloud. `lib/db/database.types.ts` rigenerato.
- ADR-0014; §3.3 e §5.1 del design doc aggiornati.
- Note (`lib/modules/organizzazione/notes/`, `app/(organizzazione)/note/`): tipo scelto alla creazione e nel modulo di modifica (Idea, Risorsa, Appunto); una nota nuova nasce attiva; pulsanti Attiva / Archiviata nella pagina della nota, con il tipo accanto; filtro per tipo (`?tipo=`) nella lista, che mostra il tipo di ogni nota. Lo smistamento dall'Inbox usa i predefiniti.
- Test: estesi `tests/app/note-actions.test.ts`, `tests/db/notes-repository.test.ts`, `tests/modules/notes-schema.test.ts`, `tests/rls/notes.test.ts`, `tests/e2e/notes.spec.ts`; adattati `tests/db/areas-repository.test.ts`, `tests/rls/inbox-items.test.ts`, `tests/rls/tasks.test.ts`. Migrazione provata anche su righe create con lo schema precedente. Verificati: `npm run check` 978 test, `test:db` 673, build, E2E 106. Non verificati Safari, Firefox, iPhone.

## 2026-12-02 — Correzione di fine fase 1: stato di note e task

- Creazione: le pagine Note e Task fanno scegliere lo stato iniziale (note: Idea o In corso; task: Da fare o In corso; non archiviata né completato). Nuovi `createNoteSchema` e `createTaskSchema` in `lib/modules/organizzazione/{notes,tasks}/schema.ts`; lo smistamento dall'Inbox resta sul predefinito.
- Pagina della nota (`app/(organizzazione)/note/[id]/page.tsx`): pulsanti Idea / In corso / Archiviata al posto del testo dello stato e del pulsante "Archivia". `archiveNote` e `archiveNoteAction` diventano `setNoteStatus` e `setNoteStatusAction`. Nessuna modifica al database.
- Test: estesi `tests/app/note-actions.test.ts`, `tests/app/task-actions.test.ts`, `tests/db/notes-repository.test.ts`, `tests/db/tasks-repository.test.ts`, `tests/modules/notes-schema.test.ts`, `tests/modules/tasks-schema.test.ts`, `tests/e2e/notes.spec.ts`, `tests/e2e/tasks.spec.ts`; adattati `tests/e2e/areas.spec.ts`, `tests/e2e/back-to-inbox.spec.ts`. Verificati: `npm run check` 973 test, `test:db` 669, build, E2E 106. Non verificati Safari, Firefox, iPhone.

## 2026-12-02 — 1.10 Eliminazione delle aree vuote

- Nuova migrazione `supabase/migrations/20261202102742_delete_areas.sql`: grant `delete` e policy `areas_delete_own`. Il rifiuto di un'area usata viene dalla chiave esterna esistente. Non ancora applicata nel cloud.
- `lib/core/areas.ts`: `deleteArea`. I repository di task e note (`lib/modules/organizzazione/tasks/repository.ts`, `notes/repository.ts`) espongono i conteggi per area, chiamati dall'action in `app/(organizzazione)/aree/actions.ts` (messaggi in `messages.ts`).
- `app/(organizzazione)/aree/[id]/page.tsx`: pulsante "Elimina" con conferma; se l'area è usata, l'app dice quanti task e note la usano.
- Test: nuovo `tests/core/core-boundary.test.ts` (confine core → moduli); estesi `tests/app/area-actions.test.ts`, `tests/db/areas-repository.test.ts`, `tests/db/notes-repository.test.ts`, `tests/db/tasks-repository.test.ts`, `tests/rls/areas.test.ts`, `tests/e2e/areas.spec.ts`. Verificati: `npm run check` 954 test, `test:db` 666, build, E2E 105. Non verificati Safari, Firefox, iPhone.

## 2026-12-02 — 1.9 Riporta in Inbox

- `supabase/migrations/20261201143756_inbox_items.sql` (migrazione Inbox non ancora applicata nel cloud, quindi modificata sul posto): trigger che protegge le voci smistate, funzioni `return_task_to_inbox` e `return_note_to_inbox`, nuovo indice. `lib/db/database.types.ts` rigenerato.
- `lib/modules/organizzazione/inbox/repository.ts` e `app/(organizzazione)/inbox/` (`actions.ts`, `messages.ts`): azione di ritorno in Inbox con i relativi messaggi.
- Pagine `task/[id]` e `note/[id]`: pulsante "Riporta in Inbox" con conferma (`components/ui/confirm-dialog.tsx` adattato), non mostrato per task completati e note archiviate.
- ADR-0011 aggiornato con i limiti aggiunti dal coordinatore.
- Test: nuovo `tests/e2e/back-to-inbox.spec.ts`; estesi `tests/app/inbox-actions.test.ts`, `tests/db/inbox-repository.test.ts`, `tests/rls/functions.test.ts`, `tests/rls/inbox-items.test.ts`. Verificati: `npm run check` 927 test, `test:db` 647, build, E2E 103. Non verificati Safari, Firefox, iPhone.

## 2026-12-01 — Correzioni di fine fase 1

- Il testo scritto prima dell'idratazione non viene più perso nelle textarea: corretti `components/ui/field.tsx` (Field) e `components/forms/edit-form.tsx` (`autoComplete` off in EditForm). Era il difetto segnalato nella voce 1.7.
- `supabase/migrations/20261201143756_inbox_items.sql`: la policy di delete su `inbox_items` vale solo per le voci scartate (migrazione Inbox non ancora applicata nel cloud, quindi modificata sul posto).
- Cattura Inbox (`captureItem` in `lib/modules/organizzazione/inbox/repository.ts`): i ritentativi non sovrascrivono la voce già creata; l'id è derivato (§3.3).
- Test: nuovo `tests/e2e/early-typing.spec.ts`; estesi `tests/components/ui.test.ts`, `tests/db/inbox-repository.test.ts`, `tests/rls/inbox-items.test.ts`, `tests/e2e/inbox.spec.ts`, `tests/e2e/helpers/pages.ts`. Verificati: `npm run check` 909 test, `test:db` 305, build, E2E 94. Non verificati Safari, Firefox, iPhone.

## 2026-12-01 — 1.7 Gestione aree

- `app/(organizzazione)/aree/`: pagina protetta e azioni per creare, modificare, riordinare, archiviare e ripristinare le aree; voce Aree aggiunta al menu "Altro" (`components/nav/sections.ts`, `lib/core/routes.ts`).
- `lib/core/area-suggestions.ts`: emoji suggerita dal nome (parole chiave) e colore non usato da altre aree attive; `area-schema.ts` (validazione), `area-order.ts` (riordino), `area-colors.ts` e `areas.ts` adattati.
- Riordino: scrive solo `sort_order`, con un update per riga.
- I repository di task, note e Inbox rifiutano un'area archiviata (il controllo è nel codice, non nel database); `components/forms/` adattati.
- Stabilizzato con `waitForHydration` l'E2E instabile `tests/e2e/notes.spec.ts`.
- Test: `tests/core/area-order.test.ts`, `area-schema.test.ts`, `area-suggestions.test.ts`, `tests/app/area-actions.test.ts`, `tests/db/areas-repository.test.ts`, `tests/e2e/areas.spec.ts`; estesi i test di task, note, Inbox e navigazione. Nessuna migrazione, dipendenza o ADR. Verificati: `npm run check` 907 test, `test:db` 288, build, E2E 75. Difetto noto, non corretto: il testo scritto in una textarea già piena prima dell'idratazione si perde (modifica nota, note del task, voce Inbox). Non verificati Safari/WebKit e iPhone reale.

## 2026-12-01 — 1.6 Pagina Collegamenti e menu "Altro"

- `app/(organizzazione)/collegamenti/`: pagina protetta con i link alle pagine Notion di Allenamento e Programmi alimentari; legge `NOTION_TRAINING_URL` e `NOTION_NUTRITION_URL` (private, solo server; senza valore la pagina mostra "Non configurato"). Validazione degli indirizzi in `lib/core/notion-links.ts`.
- `components/nav/more-menu.tsx`: menu "Altro" con Collegamenti ed Esci (Aree arriva con 1.7); `app-nav.tsx`, `sections.ts`, `logout-button.tsx` e `lib/core/routes.ts` adattati; variabili aggiunte a `.env.example` e README.
- Corretto l'E2E instabile `tests/e2e/today.spec.ts` (nato in 1.5): il passo poteva premere il pulsante di Oggi invece di quello dell'elenco dei task.
- Test: `tests/core/notion-links.test.ts`, `tests/app/links-page.test.ts`, `tests/e2e/more-menu.spec.ts`; estesi `tests/core/nav-sections.test.ts`, `tests/app/design-tokens.test.ts` e gli E2E di auth, inbox, navigazione. Nessuna migrazione. Verificati: `npm run check` 755 test, build, E2E 64. Provato solo con indirizzi finti; non verificati l'apertura delle pagine Notion vere, Safari/WebKit e iPhone reale. `test:db` non rilanciato (nessuna migrazione né repository toccati).

## 2026-12-01 — 1.5 Vista Oggi

- `app/(organizzazione)/page.tsx`: la pagina Oggi mostra tre riquadri (in ritardo, in scadenza oggi, in Inbox) e gli elenchi "In ritardo" e delle scadenze di oggi; legge i task con scadenza fino a oggi e il conteggio dell'Inbox.
- `lib/modules/organizzazione/tasks/`: `listTasks` accetta `dueBy` (scadenza fino a un giorno incluso); `details.ts` espone `isLate` e `taskDetails` può omettere il giorno. `lib/modules/organizzazione/inbox/repository.ts`: `countPendingItems`; `lib/db/errors.ts`: `databaseFailure` accetta anche un errore nullo.
- `app/(organizzazione)/task/task-list.tsx`: elenco dei task condiviso, ora usato anche da `task/page.tsx`.
- Test: `tests/app/today-page.test.ts`, `tests/e2e/today.spec.ts`; estesi `tests/db/inbox-repository.test.ts`, `tests/db/tasks-repository.test.ts`, `tests/modules/tasks-details.test.ts`, `tests/e2e/navigation.spec.ts`. Nessuna migrazione. Verificati: `npm run check` 721 test, `test:db` 243, build, E2E 56. Non verificati Safari/WebKit e iPhone reale.

## 2026-12-01 — 1.4 Migrazione `inbox_items`, smistamento e pagine Inbox

- Migrazione `supabase/migrations/20261201143756_inbox_items.sql` con le due funzioni di smistamento, verso task e verso nota (ADR-0011, Proposta; solo in locale: `db push` a fine fase); tipi aggiornati in `lib/db/database.types.ts`, `lib/db/errors.ts` e `lib/core/routes.ts` estesi.
- `lib/modules/organizzazione/inbox/` (repository, schema, valori, bozza di cattura in `localStorage`).
- Pagine in `app/(organizzazione)/inbox/`: elenco con campo di cattura, smistamento dall'elenco (`[id]/task`, `[id]/nota`), correzione del testo (`[id]`), Scarta e vista `scartate/` (ripristina, elimina), con `actions.ts` e `messages.ts`; form di modifica condiviso adattato; l'uscita cancella la bozza (`components/nav/logout-button.tsx`).
- Test: `tests/rls/inbox-items.test.ts`, `tests/db/inbox-repository.test.ts`, `tests/modules/inbox-schema.test.ts`, `tests/modules/inbox-draft.test.ts`, `tests/app/inbox-actions.test.ts`, `tests/e2e/inbox.spec.ts`. Verificati: `npm run check` 706 test, `test:db` 240, build, E2E 52. Non verificati Safari/WebKit e iPhone reale.

## 2026-12-01 — 1.3 Migrazione, repository e pagine `notes`

- Migrazione `supabase/migrations/20261201141632_notes.sql` (solo in locale: `db push` a fine fase); tipi aggiornati in `lib/db/database.types.ts`.
- `lib/modules/organizzazione/notes/` (repository, schema, valori); `lib/core/filters.ts` e `lib/core/form-schema.ts` condivisi con i task.
- Pagine note in `app/(organizzazione)/note/` (elenco con filtri, dettaglio `[id]`, creazione, modifica, elimina) con `actions.ts` e `messages.ts`; Markdown reso da `components/ui/markdown.tsx`, link esterni in `external-link.tsx`.
- Form condivisi in `components/forms/` (`create-form`, `edit-form`, `filter-panel`, `area-fields`, `form-state`); pagine task adattate.
- Nuove dipendenze `react-markdown` e `remark-gfm`.
- Test: `tests/rls/notes.test.ts`, `tests/db/notes-repository.test.ts`, `tests/modules/notes-schema.test.ts`, `tests/app/note-actions.test.ts`, `tests/components/markdown.test.ts`, `tests/e2e/notes.spec.ts`. Verificati: `npm run check` 606 test, `test:db` 133, build, E2E 30. Non verificati Safari/WebKit e iPhone reale.

## 2026-12-01 — 1.2 Moduli task: test `requireAal2()`, repository e pagine

- Nuova dipendenza `zod`. `lib/modules/` (repository dei task), `lib/db/errors.ts`, `lib/core/areas.ts`.
- Pagine task in `app/(organizzazione)/task/` (elenco con filtri per area, anche "Senza area", priorità e stato;
  dettaglio `[id]`; form di creazione e modifica; completa ed elimina) con `actions.ts`, `messages.ts` e `error.tsx`;
  in `components/forms/` `run-action.ts`, `use-form-action.ts`, `messages.ts`.
- Chiusi i rilievi di 1.8 su `ConfirmDialog` e sulla riga task (`components/ui/`).
- Test: `tests/app/require-aal2-coverage.test.ts` (impone `requireAal2()` a pagine, server action e route handler),
  `task-actions`, `run-action`, `tests/db/tasks-repository.test.ts`, `tests/modules/`, `tests/e2e/tasks.spec.ts`.
  Verificati: `npm run check` 482 test, `test:db` 77, build, E2E 22. Nessuna migrazione.
- Non verificati Safari/WebKit e iPhone reale.

## 2026-12-01 — 1.8 Design: direzione visiva, token e componenti base

- Direzione visiva in [ADR-0012](adr/0012-direzione-visiva.md); token in `app/globals.css` (vetro all'88% nel tema
  chiaro e all'85% nello scuro, per reggere il contrasto); restyling di layout, navigazione, login, MFA e reset password.
- `lib/core/area-colors.ts`: tavolozza dei colori delle aree. Migrazione `20261201133521_area_colors.sql` (solo dati) e
  `supabase/default_areas.sql` assegnano i colori alle 7 aree iniziali.
- Componenti base in `components/ui/`: `area-badge`, `button`, `confirm-dialog`, `field`, `task-row`.
- Test: `tests/core/area-colors.test.ts`, `tests/app/design-tokens.test.ts` (contrasto, con `tests/helpers/contrast.ts`),
  `tests/components/ui.test.ts`; aggiornati `tests/rls/areas.test.ts` e `tests/e2e/navigation.spec.ts`. Verificati:
  `npm run check` 379 test, `test:db` 55, build, E2E 10.
- Menu "Altro" rimandato al 1.6. Non verificati Safari/WebKit e iPhone reale. Migrazione applicata solo in locale
  (`supabase db push` a fine fase).

## 2026-12-01 — 1.1 Migrazione `areas` e `tasks`, RLS e test

- `supabase/migrations/20261201130639_areas_tasks.sql`: enum `task_status` e `task_priority`; tabelle `areas` e `tasks`
  (chiave esterna composta `(area_id, user_id)` verso `areas`); indici; trigger per `updated_at` e `completed_at`;
  permessi ridotti (nessun delete su `areas`).
- RLS: una policy di proprietà per operazione e una policy restrittiva `aal2` per tabella, nella forma
  `((select auth.jwt()) ->> 'aal')` (§3.4, aggiornata con l'ok dell'autore per togliere l'avviso `auth_rls_initplan`).
- Le 7 aree iniziali sono create dalla migrazione per gli utenti esistenti; `supabase/default_areas.sql` ripete lo
  stesso inserimento per gli utenti nati dopo. `lib/db/database.types.ts` rigenerato.
- Test: `tests/rls/` (`areas`, `tasks`, `functions`) con helper in `tests/helpers/` (`local-sql.ts`, `users.ts`,
  `totp.ts` spostato dagli E2E). Verificati: `npm run check` 199 test, `test:db` 51 (43 in `tests/rls`), build, E2E 9.
- La migrazione è applicata solo in locale: il `supabase db push` è previsto a fine fase.

## 2026-12-01 — Revisione della specifica per la fase 1

- §3.3: `priority` in inglese (`high`, `medium`, `low`); area, priorità e scadenza facoltative; aree iniziali create
  dalla migrazione; esito `discarded` e smistamento in un'unica transazione per `inbox_items`.
- §5.1: nuovi task 1.7 (gestione aree) e 1.8 (design, dopo 1.1); precisati 1.2, 1.4 e 1.6; eccezione temporanea alla
  regola 7 fino al 2.3.
- §3.1: `zod`, `react-markdown` e `remark-gfm`, da installare nei task che li usano.

## 2026-11-30 — Chiusura fase 0 · Fondamenta

- PR #2 unita in `main` (9172039); deploy Vercel in produzione riuscito (`personal-a-ihub.vercel.app`).
- Controllato senza sessione: pagine protette e `/mfa/*` portano a `/login`, nessuna pagina di registrazione,
  `/auth/confirm` senza codice rifiutato.
- Riferito dall'autore: login in produzione funzionante, prove di accesso con TOTP e di sola password provate
  dall'autore; registrazione disattivata nel cloud, fattore verified. Il blocco della sola password è confermato
  in anteprima.
- Test prima del merge: `npm run check` 199, `test:db` 8, `test:e2e` 9, build riuscita.
- `docs/DESIGN_DOC.md`: fase corrente 1 · Nucleo SPACE; §3.4 precisa che le policy `aal2` arrivano con la prima
  migrazione della fase 1.
- Aperti: reset password NON verificato in produzione (riuscito in anteprima; in produzione l'email non è
  arrivata, possibile limite di invii, causa non accertata); il campo email si svuota dopo l'invio.
- Altri rilievi medi: nessun test impone `requireAal2()` alle pagine future; `lib/core/origin.ts` ammette un solo
  dominio di produzione e `localhost` ovunque fuori da Vercel; errore di `signOut` ignorato in
  `exchangeRecoveryCode`.

## 2026-11-28 — 0.6 Orario di Roma, layout e navigazione

- `lib/core/time.ts`: fuso `Europe/Rome` (`APP_TIME_ZONE`), `today()`, `toRomeDate()`, `startOfRomeDay()` con `Intl`;
  test in `tests/core/time.test.ts` anche sui cambi d'ora.
- Gruppo di rotte `app/(organizzazione)/`: `layout.tsx` chiama `requireAal2()` e ogni pagina lo richiama da sé
  (Oggi in `page.tsx`; le altre cinque tramite `components/layout/placeholder-page.tsx`).
- Navigazione mobile-first in `components/nav/` (`app-nav.tsx`, `nav-links.tsx`, `sections.ts`, `logout-button.tsx`):
  barra in basso su telefono, laterale da `md`; logout nella navigazione. Sei pagine segnaposto: Oggi, Inbox, Task,
  Note, Calendario, Revisioni.
- `app/globals.css`: token CSS strutturali (`border`, `accent-soft`, `focus`) con colori neutri di partenza.
  `devIndicators` spostati in alto a sinistra in `next.config.ts` (solo sviluppo).
- `/mfa/enroll`: messaggio "QR sostituito" in `app/mfa/messages.ts`.
- Test: `tests/core/nav-sections.test.ts`; E2E `tests/e2e/navigation.spec.ts` su telefono e desktop.
- Correzione del 2026-11-30 (reset password, [ADR-0010](adr/0010-reset-con-link-standard-pkce.md)): link standard di
  Supabase con PKCE, scambio del codice in `app/auth/confirm` (accetta solo `redirectType` `recovery`); nuovo
  `lib/core/origin.ts` per l'indirizzo dell'app; rimosso `supabase/templates/recovery.html`; in
  `supabase/config.toml` redirect locali su `localhost:3000` e `3100` (E2E). Test aggiornati in `tests/app/`,
  `tests/db/auth.test.ts`, `tests/e2e/auth.spec.ts`; nuovo `tests/core/origin.test.ts`.
- Verificato il 30/11 sull'anteprima, commit 8e345b7: push e build riusciti; accesso provato con un utente di prova.
- Verificato il 30/11 sull'anteprima, dopo il push di 0cb3e5e (build riuscita): utente vero unico, TOTP verificato,
  sessione ancora attiva dopo il riavvio, `/` e `/inbox` bloccati con la sola password, Node 26.x; reset password con
  email vera e codice TOTP riusciti; registrazione disattivata nel cloud.
- Produzione: verifiche e punti aperti nella voce di chiusura della fase 0.

## 2026-11-28 — 0.5 Secondo fattore TOTP obbligatorio

- Registrazione e verifica del fattore in `app/mfa/enroll` e `app/mfa/verify` (server action in `app/mfa/actions.ts`);
  QR e segreto compaiono solo nella parte dinamica della pagina ([ADR-0008](adr/0008-cache-components.md)).
- `requireAal2()` in `lib/core/session.ts` su pagine, server action e route protette: `aal` dai claims verificati di
  `getClaims()`, fattori da `listFactors()`, mai dal cookie.
- `proxy.ts` manda le sessioni `aal1` a `/mfa/verify`; il login porta al secondo passo.
- Il reset password passa dal codice TOTP ([ADR-0009](adr/0009-recupero-con-secondo-fattore.md)).
- Test: `tests/app/mfa-actions.test.ts`, `tests/app/require-aal2-endpoints.test.ts`, `tests/core/auth-mfa.test.ts`;
  E2E Playwright in `tests/e2e/` su Supabase locale con codice generato da otpauth (`npm run test:e2e`, fuori da
  `npm run check`).

## 2026-11-28 — 0.4 Login, sessione e protezione delle pagine

- Login con email e password tramite server action (`app/login/`); nessuna pagina di registrazione e registrazione
  pubblica disattivata in `supabase/config.toml`.
- Reset password in due passi (`app/reset-password/`, `app/auth/confirm`): il link nell'email porta un `token_hash`
  verificato dall'app; modello email in `supabase/templates/recovery.html`. Il modello valeva solo in locale: nel
  cloud non era attivo (sostituito dal link standard, [ADR-0010](adr/0010-reset-con-link-standard-pkce.md)).
- Sessione persistente su ogni dispositivo, rinnovata da `proxy.ts`; client Supabase in `lib/db/supabase/`
  (browser, server, proxy, env).
- `requireUser()` in `lib/core/session.ts` legge l'utente con `getClaims()`; `lib/core/routes.ts` accetta solo
  percorsi interni come destinazione dopo il login (protezione contro open redirect).
- Cache Components e Partial Prefetching attivi in `next.config.ts` ([ADR-0008](adr/0008-cache-components.md)).
- Log di autenticazione senza dati personali (niente email né token).
- Test: `tests/app/` (login, reset, conferma, proxy), `tests/core/` (percorsi, sessione), `tests/db/auth.test.ts`
  sullo stack locale.

## 2026-11-28 — 0.3 Supabase: cloud, CLI, ambiente locale e tipi

- Progetto Supabase cloud creato (Free, eu-central-1). CLI Supabase 3.4.0 con configurazione ancora in
  `supabase/config.toml` (la 3.x genera `config.jsonc`: migrazione quando la CLI smetterà di leggere il TOML).
- Stack locale con porte 563xx (al posto delle 543xx di default) per convivere con altri stack Supabase locali.
  PostgREST locale v16.6 contro v17.1 del cloud (l'immagine v17.1 non è pubblicata).
- Dipendenze `@supabase/supabase-js` e `@supabase/ssr`; `.env.example` con URL, chiave pubblicabile e `SUPABASE_SECRET_KEY`.
- Script `db:types` (genera `lib/db/database.types.ts` dallo stack locale) e `test:db` (`vitest.db.config.ts`:
  legge le chiavi da `supabase status -o json` e rifiuta URL non locali).
- `test:db` separato da `npm run check` e solo su stack locale; test di connessione in `tests/db/connection.test.ts`.

## 2026-11-27 — 0.2 Scaffold Next.js e strumenti

- Scaffold Next.js 16.4.6 (App Router) con TypeScript e Tailwind CSS v4: `package.json` (`hub-personale`, `type: module`,
  `engines` node >=26 <27), `.nvmrc` 26, `app/layout.tsx` (lang `it`, titolo "Hub personale"), `app/page.tsx`
  segnaposto, `app/globals.css` con token `@theme` provvisori e variante scura (ADR-0007).
- `next.config.ts`: Tailwind tramite `@tailwindcss/turbopack`; `cacheComponents` e `partialPrefetching` del template
  lasciati spenti, da decidere nel task 0.4. §4: `check` include anche la formattazione.
- Strumenti: `eslint.config.mjs` (next core-web-vitals + typescript + eslint-config-prettier), `.prettierrc.json` con
  `prettier-plugin-tailwindcss`, `.prettierignore`, `vitest.config.ts` (ambiente node).
- Script `lint`, `typecheck`, `format`, `format:check`, `test`, `test:watch` e `check` (lint, typecheck, format:check, test).
- Test: `tests/config.test.ts` verifica che `.nvmrc` ed `engines` siano allineati.
- `.env.example` ridotto ad `ANTHROPIC_API_KEY` e `ANTHROPIC_MODEL`; `.gitignore` senza la riga `.env*` duplicata;
  aggiunto `README.md`.

## 2026-11-27 — Revisione della specifica

- Autenticazione: secondo fattore obbligatorio e registrazione pubblica chiusa (ADR-0002 aggiornata, §3.4,
  D16 risolta, nuova domanda D23). Fase 0: nuovo task 0.5 (secondo fattore); il vecchio 0.5 diventa 0.6.
- Nuovo sviluppo futuro F.2: comunicazione vocale con l'assistente (§3.5, domanda D24).
- Risolte le domande della fase 0 (D15–D21, D23). Nuovi ADR-0005 (ripartenza da zero) e ADR-0006
  (TypeScript); ADR-0002 aggiornata con TOTP unico, `aal2` nell'app e in una policy RLS restrittiva, procedura
  di recupero e limite noto. §3.1 (Supabase Free eu-central-1, Node 26 LTS, Vercel), §3.4 (ruoli `aal1`/`aal2`,
  test RLS sulla sessione `aal1`), §4, task 0.2–0.6 e criterio di uscita della fase 0 aggiornati.
- Svuotato il vecchio `.env.local` di PersonalOS (D21).

## 2026-11-26 — 0.1 Adozione del metodo officina

- Rimossi dal working tree i sorgenti del vecchio PersonalOS (restano nella storia git fino a `42f73dc`, solo
  come riferimento): si riparte da zero in TypeScript.
- `.gitignore`: la documentazione resta in locale, tranne README, `docs/DESIGN_DOC.md`, `docs/CHANGELOG.md` e
  `docs/adr/` (D14).
- `docs/DESIGN_DOC.md` scritto dalle bozze del 26/11/2026: contesto, 10 regole non negoziabili, architettura
  (stack, moduli, modello dati, sicurezza, assistente), qualità, tabella di marcia con le fasi 0–8, ADR,
  domande aperte. Fase 0 rinumerata: il vecchio task "scrivere gli ADR" è confluito in 0.1.
- ADR 0001–0004 (Supabase fonte unica, login email + password, calendari opzione C, import via API di Notion)
  e modello `docs/adr/TEMPLATE.md`.
- `.claude/officina.json` e `scripts/check-task-docs.mjs`.
