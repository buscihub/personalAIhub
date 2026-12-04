import { z } from "zod";
import { AREA_COLORS } from "./area-colors";
import { DIRECTIONS } from "./area-order";
import { choiceError, idSchema, optional } from "./form-schema";

// What comes from the forms of the areas becomes a typed value here or is refused.

const emojiError = { error: "Scegli una sola emoji, oppure lascia vuoto." };

// One character as one sees it: "👨🏻‍💻" is four of Unicode's. Not the emoji class of regular
// expressions, which refuses what some keyboards write without the variation selector ("❤").
function isOneEmoji(text: string): boolean {
  const characters = [...new Intl.Segmenter("it").segment(text)];
  return (
    characters.length === 1 &&
    /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(text)
  );
}

export const areaSchema = z.object({
  name: z
    .string({ error: "Scrivi un nome." })
    .trim()
    .min(1, { error: "Scrivi un nome." }),
  emoji: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    optional(z.string(emojiError).refine(isOneEmoji, emojiError)),
  ),
  color: optional(z.enum(AREA_COLORS, choiceError)),
});

export type AreaInput = z.infer<typeof areaSchema>;

export const areaMoveSchema = z.object({
  id: idSchema,
  direction: z.enum(DIRECTIONS),
});
