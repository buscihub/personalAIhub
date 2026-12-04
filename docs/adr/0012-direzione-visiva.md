# ADR-0012: Direzione visiva "Vetro notturno"

- **Data:** 2026-12-01
- **Stato:** Accettata
- **Task collegato:** 1.8

## Contesto

La fase 0 ha lasciato token e colori provvisori (ADR-0007). Prima delle pagine vere serve una direzione unica, con i
riferimenti scelti dall'autore: Revolut, cyberpunk e il liquid glass di iOS, come ispirazione e senza copiare marchi o
schermate. L'app si usa soprattutto da iPhone, in chiaro e in scuro, e le liste devono restare leggibili.

## Decisione

Si adotta la direzione **A, "Vetro notturno"**, scelta su mockup locali (Oggi, Inbox, dettaglio task; chiaro e scuro):

- **Colori:** blu profondo in scuro, grigio-azzurro chiaro in chiaro; un solo accento ciano, usato per azioni, voce
  attiva e fuoco. Forme tonde.
- **Vetro** solo sui livelli sopra il contenuto (barre, finestre, pulsanti flottanti); liste e schede su superfici piene.
  Sul web è un'approssimazione (`backdrop-filter`, bordi luminosi): ripiego opaco senza `backdrop-filter` e con
  `prefers-reduced-transparency`; si rispettano `prefers-reduced-motion` e le safe area dell'iPhone.
- **Tavolozza delle aree:** 12 nomi (`blue`, `green`, `amber`, `indigo`, `slate`, `rose`, `violet`, `teal`, `cyan`,
  `lime`, `orange`, `red`), ognuno con sfondo e testo in chiaro e in scuro. I primi sette, in quest'ordine, sono i
  colori di Studio, Palestra/Sport, Progetti, Lavoro, Faccende, Vita personale e Tempo libero.
- **Navigazione:** la barra in basso resta a sei voci; Collegamenti, Aree ed Esci vanno in un menu "Altro" in alto, che
  nasce con la sua prima pagina (1.6). Fino ad allora in alto resta "Esci".
- **shadcn/ui** non si adotta in fase 1: per la finestra di conferma basta `<dialog>` nativo.

## Alternative considerate

- **B, "Terminale"** (giallo acido, titoli monospaziati, angoli tagliati): più carattere, ma lontana da iOS; i titoli
  lunghi vanno a capo.
- **C, "Quieta"** (viola tenue, una scheda per riga): molto leggibile, ma poco cyberpunk e con liste più lunghe.
- **shadcn/ui ora:** porterebbe molto codice non scritto da me per un solo componente delicato.
- **Vetro anche sulle liste:** contrasto non garantito e scorrimento più pesante.

## Conseguenze

- I componenti usano i token di `app/globals.css`, mai colori grezzi: la direzione si cambia in un punto.
- Contrasto minimo 4,5:1 per i testi, provato da test sui token; sul vetro si prova il caso peggiore.
  Per reggerlo l'opacità del vetro è 88% in chiaro e 85% in scuro (nel mockup 72%): l'effetto è più sobrio.
- Il vetro vero di iOS (rifrazione) non è disponibile in Safari. L'aspetto su un iPhone reale resta da verificare
  dall'autore.
- shadcn/ui si rivaluta quando servirà un componente complesso (probabilmente la cattura, fase 2).
