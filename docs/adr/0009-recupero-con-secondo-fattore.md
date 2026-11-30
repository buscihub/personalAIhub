# ADR-0009: Recupero della password con il secondo fattore

- **Data:** 2026-11-28
- **Stato:** Accettata
- **Task collegato:** 0.5

## Contesto

Il link di recupero nell'email (`/auth/confirm`, flusso `token_hash`, task 0.4) apre una sessione `aal1`: prova
solo il possesso della casella email. Con un fattore TOTP verificato, Supabase Auth rifiuta il cambio password
da una sessione `aal1` (`updateUser` risponde `insufficient_aal`): serve `aal2`. Bisogna quindi decidere se il
reset passa dal secondo fattore o lo aggira.

## Decisione

Il reset password richiede il secondo fattore: link nell'email → `/auth/confirm` (sessione `aal1`) →
`/mfa/verify` (codice TOTP, sessione `aal2`) → `/reset-password/new`, pagina e server action protette da
`requireAal2()` come ogni altra pagina.

## Alternative considerate

- **Reset con il solo link email** — scartata: chi controlla la casella email (o legge un link inoltrato)
  cambierebbe la password senza il telefono, e il secondo fattore non proteggerebbe più l'account proprio nel
  caso in cui serve; per farlo si dovrebbe anche aggirare il controllo di Supabase con la chiave `service_role`
  lato server, contro la regola 3.
- **Codici di recupero o fattore di riserva** — già scartati da ADR-0002.

## Conseguenze

- Senza il telefono (o i codici sincronizzati di Google Authenticator) la password non si reimposta dall'app:
  vale la procedura di recupero di §3.4 (rimozione del fattore dalla dashboard di Supabase, poi nuovo fattore),
  coerente con ADR-0002.
- `/reset-password/new` non è più una pagina "di sola sessione": una sessione `aal1` con fattore verificato
  viene mandata a `/mfa/verify` con `next=/reset-password/new`, e dopo il codice torna lì.
- Un account senza fattore verificato (solo prima dell'iscrizione) viene mandato a `/mfa/enroll`: il cambio
  password arriva dopo aver registrato il fattore.
- Il messaggio `insufficient_aal` del modulo resta solo come difesa nel caso in cui Supabase lo restituisca
  comunque (sessione scaduta tra verifica e invio).

## Note

- **2026-11-30:** il link non usa più il flusso `token_hash` citato nel contesto, ma il link standard con scambio
  del codice PKCE ([ADR-0010](0010-reset-con-link-standard-pkce.md)). La decisione di questo ADR non cambia.
