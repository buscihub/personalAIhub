import { AREA_COLORS, isAreaColor, type AreaColor } from "./area-colors";

// What the app proposes for a new area: an emoji from its name, a color from the other areas. Pure,
// no AI, and only proposals: whoever uses them never replaces a choice of the user.

export const FALLBACK_EMOJI = "📁";

// Whole words, without accents and in lower case. Whole, because the beginning is not enough: "auto"
// is also in "automazione". The names of the seven starting areas give their own emoji.
const KEYWORDS: readonly (readonly [emoji: string, words: string])[] = [
  ["📚", "studio studi studiare universita scuola esame esami corso corsi"],
  ["🏋️", "palestra sport allenamento allenamenti fitness workout"],
  ["💡", "progetto progetti idea idee"],
  ["👨🏻‍💻", "lavoro lavori ufficio azienda carriera job work"],
  [
    "🧾",
    "faccenda faccende commissioni burocrazia documenti pratiche bollette",
  ],
  ["❤️", "vita personale amore relazione relazioni"],
  ["🎮", "tempo libero svago gioco giochi videogiochi gaming"],
  ["🏠", "casa appartamento affitto mutuo"],
  ["👪", "famiglia figli genitori parenti"],
  ["🫂", "amici amicizie"],
  ["🩺", "salute medico medici visite dottore"],
  ["🧘", "benessere meditazione yoga mindfulness"],
  ["💶", "soldi finanza finanze risparmi investimenti budget denaro tasse"],
  ["🛒", "spesa acquisti shopping"],
  ["🍳", "cucina ricette cibo alimentazione dieta nutrizione"],
  ["✈️", "viaggio viaggi vacanza vacanze ferie"],
  ["🚗", "auto automobile macchina patente"],
  ["🏍️", "moto scooter"],
  ["🚲", "bici bicicletta ciclismo"],
  ["🏃", "corsa running maratona"],
  ["⚽", "calcio calcetto"],
  ["🎵", "musica chitarra pianoforte canto concerti"],
  ["🎬", "film cinema serie"],
  ["📖", "lettura letture libro libri"],
  ["📷", "foto fotografia"],
  ["🎨", "arte disegno pittura design"],
  ["✍️", "scrittura blog diario"],
  ["💻", "programmazione codice coding informatica software tecnologia"],
  ["🗣️", "lingua lingue inglese spagnolo francese tedesco"],
  ["🌱", "giardino giardinaggio orto piante"],
  ["🐾", "animali animale cane gatto"],
  ["🤝", "volontariato associazione"],
  ["🎁", "regalo regali compleanni"],
];

const EMOJI_BY_WORD = new Map(
  KEYWORDS.flatMap(([emoji, words]) =>
    words.split(" ").map((word) => [word, emoji] as const),
  ),
);

// The first word of the name that says something decides.
export function suggestEmoji(name: string): string {
  const words = name
    // "è" becomes "e" and an accent of its own, which goes.
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u);
  for (const word of words) {
    const emoji = EMOJI_BY_WORD.get(word);
    if (emoji) return emoji;
  }
  return FALLBACK_EMOJI;
}

// The first color of the palette no active area has; when they all are taken, the least used (the
// first of them). One rule for both: the fewest uses, and zero is the fewest.
export function suggestColor(
  areas: readonly { color: string | null; archived: boolean }[],
): AreaColor {
  const uses = new Map<AreaColor, number>();
  for (const { color, archived } of areas)
    if (!archived && isAreaColor(color))
      uses.set(color, (uses.get(color) ?? 0) + 1);

  return AREA_COLORS.reduce((best, color) =>
    (uses.get(color) ?? 0) < (uses.get(best) ?? 0) ? color : best,
  );
}
