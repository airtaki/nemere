/**
 * Word-level rules on the Hunspell answers: non-existent words, foreign words and foreign names with a
 * Hungarian suffix glued on.
 *
 * - nonword: the Hungarian dictionary rejects the word and the English one does too ("Látogatanék");
 * - foreign: the Hungarian dictionary rejects it but the English one accepts it ("cozy");
 * - foreign-suffix: a capitalised word inside a sentence that the Hungarian dictionary rejects, but
 *   which is an English word plus a Hungarian suffix ("Libraryba"). This is a warning: the form may be
 *   right, but the harmony, the hyphen or the choice of a foreign name needs a reader's eye.
 *
 * Names with a hyphen are left alone: the hyphen is often the correct way to attach a suffix
 * ("Shakespeare-rel").
 */
import { finding, type Finding } from "./finding.ts";
import type { Token } from "./tokenize.ts";

export type Lexicon = {
  /** Words the Hungarian dictionary rejects. */
  huRejects: Set<string>;
  /** Of the words asked, those the English dictionary accepts. */
  enAccepts: Set<string>;
  /** Rejected words the Hungarian dictionary accepts with a full stop: abbreviations such as "kb.". */
  withStop: Set<string>;
};

// Longest first, so "ban" is tried before "n".
const SUFFIXES = [
  "ként", "ban", "ben", "ból", "ből", "ról", "ről", "tól", "től", "nak", "nek", "nál", "nél", "hoz", "hez",
  "höz", "val", "vel", "ért", "ba", "be", "ra", "re", "ig", "on", "en", "ön", "ot", "et", "at", "öt", "t", "n",
  "s", "i",
];

/** English stems a capitalised word could be, after taking a Hungarian suffix off. */
export function suffixStems(word: string): string[] {
  if (word.includes("-") || word.includes("‐")) return [];
  return SUFFIXES.filter((s) => word.endsWith(s) && word.length - s.length >= 3).map((s) => word.slice(0, -s.length));
}

/** Rejected words followed by a full stop, to ask again with the stop: "kb" is rejected, "kb." is not. */
export function stopQuestions(text: string, tokens: Token[], huRejects: Set<string>): string[] {
  return tokens.filter((t) => huRejects.has(t.text) && text[t.end] === ".").map((t) => `${t.text}.`);
}

/** The words to ask the English dictionary about, given the Hungarian rejections. */
export function englishQuestions(tokens: Token[], huRejects: Set<string>): string[] {
  const words: string[] = [];
  for (const token of tokens) {
    if (!huRejects.has(token.text)) continue;
    if (token.kind === "word") words.push(token.text);
    if (token.kind === "name") words.push(token.text, ...suffixStems(token.text));
  }
  return words;
}

export function checkWords(text: string, tokens: Token[], lexicon: Lexicon): Finding[] {
  const findings: Finding[] = [];
  for (const token of tokens) {
    if (!lexicon.huRejects.has(token.text)) continue;
    if (text[token.end] === "." && lexicon.withStop.has(token.text)) continue;
    if (token.kind === "word") {
      const foreign = lexicon.enAccepts.has(token.text);
      findings.push(
        finding(
          text,
          token.start,
          token.end,
          foreign ? "foreign" : "nonword",
          "error",
          foreign ? "Angol szó a magyar mondatban." : "Nem létező szó: a magyar és az angol szótár sem ismeri.",
        ),
      );
    } else if (token.kind === "name" && !lexicon.enAccepts.has(token.text)) {
      const stem = suffixStems(token.text).find((s) => lexicon.enAccepts.has(s));
      if (stem !== undefined) {
        findings.push(
          finding(
            text,
            token.start,
            token.end,
            "foreign-suffix",
            "warning",
            `Idegen név („${stem}”) magyar toldalékkal: ellenőrizni kell a hangrendet és a kötőjelet, vagy van-e magyar neve.`,
          ),
        );
      }
    }
  }
  return findings;
}
