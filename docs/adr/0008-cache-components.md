# ADR-0008: Cache Components e Partial Prefetching attivi da subito

- **Data:** 2026-11-28
- **Stato:** Accettata
- **Task collegato:** 0.4

## Contesto

Next.js 16 offre due opzioni che cambiano il modo di scrivere le pagine: `cacheComponents` (ogni lettura di
dati a richiesta, come cookie, header o sessione, deve stare dentro un `<Suspense>` oppure in un `"use cache"`,
altrimenti `next build` fallisce) e `partialPrefetching` (i link prefetchano solo il guscio statico di ogni
pagina). Nella prossima versione maggiore saranno sempre attive e le opzioni spariranno. L'app legge la sessione
di Supabase dai cookie su quasi ogni pagina, e contiene dati personali: una cache sbagliata può mostrare i dati
di una sessione a un'altra.

## Decisione

`cacheComponents: true` e `partialPrefetching: true` in `next.config.ts` dalla fase 0, con queste regole:

1. il guscio statico (layout, navigazione, testi fissi) si prerenderizza e **non contiene nulla di personale**;
2. ogni lettura della sessione (`requireUser()`, `requireAal2()`) avviene in un componente dentro
   un `<Suspense>`, oppure in un route handler o in una server action (già dinamici), mai al livello più alto
   di un layout;
3. **nessun `"use cache"` su dati che dipendono dall'utente** (rischio di servire i dati di una sessione a
   un'altra); `"use cache"` solo per dati non personali;
4. anche le pagine pubbliche che leggono la richiesta (per esempio `searchParams` nella pagina di login)
   mettono quella lettura dentro un `<Suspense>`.

## Alternative considerate

- **Lasciarle spente fino alla fase 1 o oltre** — meno regole da imparare adesso, ma una migrazione più
  costosa dopo, quando le pagine saranno tante; e con la prossima versione maggiore diventano obbligatorie.
- **Solo `cacheComponents`, senza `partialPrefetching`** — con `cacheComponents` attivo e l'opzione non
  impostata Next avvisa a ogni avvio; il prefetch parziale è il comportamento che diventerà predefinito.
- **`export const instant = false` sulle pagine con sessione** — toglie gli avvisi ma rinuncia proprio al
  guscio statico che è il motivo della scelta.

## Conseguenze

- Ogni pagina protetta è fatta di guscio statico + "buco" dinamico in `<Suspense>`; un errore di struttura si
  vede solo con `npm run build`, per questo il build va lanciato nei task che toccano `app/`, `components/` o `lib/`
  (non è in `npm run check`).
- La protezione non si appoggia mai alla cache: il controllo della sessione si ripete a ogni richiesta, in
  pagine, route handler e server action.
- Caching di dati per utente (per esempio con `"use cache: private"` o con l'id utente come chiave) è
  rimandato: se servirà, si decide con un nuovo ADR.
- Ogni pagina protetta chiama `requireAal2()` da sé; il layout è solo la prima barriera (in Next 16 il layout non
  blocca il render della pagina e non si riesegue nelle navigazioni client).
