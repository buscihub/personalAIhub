# ADR-0010: Reset della password con il link standard di Supabase e PKCE

- **Data:** 2026-11-30
- **Stato:** Accettata
- **Task collegato:** 0.6

## Contesto

Il flusso del task 0.4 si basava su un modello email con `token_hash`. Nel progetto cloud (piano Free, SMTP
predefinito) i modelli email
[non si possono modificare](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier):
l'email reale contiene il link standard `…/auth/v1/verify?token=…&type=recovery&redirect_to=…`, che l'app non
gestiva. Il reset online quindi non funzionava.

## Decisione

Si usa il link standard di Supabase con PKCE: la richiesta di reset passa un `redirectTo` assoluto verso
`/auth/confirm` sulla stessa origine da cui parte, e `/auth/confirm` scambia il codice ricevuto con una sessione
`aal1` (`exchangeCodeForSession`), solo se il flusso è un recupero. Poi vale ADR-0009: TOTP e nuova password.

**Origine del `redirectTo`.** Si legge l'header `Origin` della server action e si usa solo se coincide esattamente
con un'origine nota: su Vercel gli indirizzi HTTPS di produzione, di branch e di deployment
(`VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_BRANCH_URL`, `VERCEL_URL`, impostati dalla piattaforma); fuori da Vercel
`http://localhost:<porta>`. Altrimenti l'email non parte. Non si usa `Host`, e l'elenco Redirect URLs di Supabase
resta la seconda barriera. Serve la stessa origine perché il cookie con il code verifier è legato all'host.

## Alternative considerate

- **SMTP esterno con modello `token_hash`** — funzionerebbe da qualunque browser e senza il limite di 2 email
  l'ora, ma aggiunge un servizio, un dominio mittente e segreti da gestire per un reset che capita di rado.
- **Origine fissa (solo produzione)** — scartata: dalle anteprime e in locale il cookie starebbe su un altro host e
  il reset non si potrebbe provare.

## Conseguenze

- Il link va aperto **nello stesso browser** da cui è stato chiesto: senza il code verifier lo scambio è rifiutato.
  Attenzione alla PWA su iOS (cookie separati da Safari) e alle app di posta con browser interno: in quei casi si
  copia il link e lo si apre nel browser della richiesta. In cambio, chi legge l'email da un altro browser non
  apre nemmeno la sessione `aal1`.
- Vale solo l'ultima richiesta: una nuova richiesta, o la chiusura della sessione in quel browser, sostituisce o
  cancella il verifier.
- Con l'SMTP predefinito le email arrivano solo agli indirizzi del team Supabase e al massimo 2 l'ora.
- Il link si consuma al primo accesso: uno scanner di posta che lo visita lo rende inutilizzabile (si vede come
  "link non valido", se ne chiede un altro).
- Su Vercel deve restare attiva l'esposizione delle variabili d'ambiente di sistema; senza, la richiesta di reset
  risponde con un errore. Anche un dominio personalizzato deve stare nell'elenco Redirect URLs.
- In locale non c'è più un modello personalizzato: test e sviluppo usano lo stesso link del cloud.
- `redirectType` (letto in `lib/core/auth.ts` per accettare solo `recovery`) non è nei tipi pubblici di auth-js: il
  suo comportamento è fissato dal test in `tests/db/auth.test.ts`, da rilanciare a ogni aggiornamento di Supabase.
