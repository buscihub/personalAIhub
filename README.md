# Hub personale

Web app personale (un solo utente) che sostituisce Notion per organizzare la giornata con il metodo SPACE:
Inbox, task, note, calendario e revisioni, con un assistente IA che **propone e non decide**.

Next.js (App Router) · TypeScript · Tailwind CSS v4 · Supabase · Vercel.
La specifica completa è in [`docs/DESIGN_DOC.md`](docs/DESIGN_DOC.md), le decisioni motivate in
[`docs/adr/`](docs/adr/), la cronologia in [`docs/CHANGELOG.md`](docs/CHANGELOG.md).

URL di produzione: **https://personal-a-ihub.vercel.app** (Vercel collegato al repo GitHub, con
un'anteprima per ogni branch). L'app è online in produzione dal 30/11; il login con secondo fattore (password e codice di
Google Authenticator) funziona. Il reset password è riuscito in anteprima ma non è ancora verificato in produzione.
Si entra solo con l'account esistente: non c'è registrazione.

## Requisiti

- Node 26 (versione in `.nvmrc`)
- Docker (attivo) e Supabase CLI, per il database locale

## Avvio in locale

1. `npm install`
2. Avvia Docker, poi lo stack Supabase locale: `supabase start` (la prima volta scarica le immagini).
3. `supabase status -o env` mostra i valori dello stack locale.
4. Copia `.env.example` in `.env.local` e compila `NEXT_PUBLIC_SUPABASE_URL` (API_URL),
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (PUBLISHABLE_KEY) e `SUPABASE_SECRET_KEY` (SECRET_KEY) con i valori
   dello stack **locale**. `.env.local` non va mai su Git; i valori del progetto cloud stanno solo nelle
   variabili d'ambiente di Vercel. Facoltative: `NOTION_TRAINING_URL` e `NOTION_NUTRITION_URL`, gli indirizzi
   `https` delle pagine Notion aperte da "Collegamenti" (menu "Altro"); senza, la pagina dice "Non configurato".
   Sono private: le legge solo il server, quindi niente prefisso `NEXT_PUBLIC_`.
5. `npm run dev` e apri http://localhost:3000.
6. L'unico utente si crea dalla dashboard di Supabase (Studio locale, indirizzo in `supabase status`): nell'app
   non c'è registrazione. Al primo accesso l'app chiede di registrare il secondo fattore in Google
   Authenticator. Le email di reset password in locale si leggono in Mailpit (indirizzo in `supabase status`).
   Il link di reset va aperto nello stesso browser da cui è stato chiesto. Nel cloud le email partono solo verso
   gli indirizzi del team Supabase (piano Free, senza SMTP proprio) e con un limite basso di invii l'ora:
   vedi [ADR-0010](docs/adr/0010-reset-con-link-standard-pkce.md).
7. Crea le 7 aree iniziali per l'utente appena creato (vedi sotto).

Per fermare lo stack: `supabase stop`.

### Aree iniziali in locale

La migrazione crea le 7 aree solo per gli utenti che esistono quando viene applicata. In locale l'utente nasce dopo,
quindi, creato l'utente:

```sh
supabase db query --file supabase/default_areas.sql
```

Il comando si può ripetere: le aree con un nome già presente non cambiano (una rinominata torna invece col nome
originale). Lo script assegna anche il colore di ogni area ([ADR-0012](docs/adr/0012-direzione-visiva.md)); la
migrazione `area_colors` lo imposta sulle aree esistenti che ne sono prive. `supabase db reset` riapplica le
migrazioni e cancella tutti i dati locali: dopo, ricrea l'utente e rilancia il comando.

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm install` | installa le dipendenze |
| `npm run dev` | avvia l'app in locale su http://localhost:3000 |
| `npm run build` | build di produzione |
| `npm run check` | lint, typecheck, formattazione e test: deve essere verde a ogni modifica |
| `npm run test:db` | test sul database locale (richiede `supabase start`; non fa parte di `check`) |
| `npm run test:e2e` | test Playwright di login, secondo fattore, navigazione, task, note, Inbox, Oggi, menu "Altro", Collegamenti, Aree e ritorno in Inbox contro lo stack locale (richiede `supabase start` e, una volta, `npx playwright install chromium`; non fa parte di `check`) |
| `npm run db:types` | rigenera `lib/db/database.types.ts` dallo stack locale |
| `npm run format` | formatta il codice con Prettier |

## Stato

Fase 0 · Fondamenta chiusa: progetto, database, login con secondo fattore (TOTP), reset via email, navigazione e
pagine segnaposto (Oggi, Inbox, Task, Note, Calendario, Revisioni). In produzione dal 30/11. Da verificare: reset
password in produzione. Prossima: fase 1 · Nucleo SPACE.
