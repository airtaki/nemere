/**
 * The spell check: non-existent words found by Hunspell with the Magyar Ispell dictionary.
 *
 * Every text is tokenised, the checkable words of all texts are asked of Hunspell in one call, and
 * each text gets its findings with offsets. The rate is per thousand tokens, counting every token, so
 * texts of different lengths compare.
 */
import { hunspellRejects } from "./hunspell.ts";
import { tokenize, type Token } from "./tokenize.ts";

export type SpellingFinding = { word: string; start: number; end: number; sentenceStart: boolean };

export type SpellingReport = {
  tokens: number;
  checked: number;
  rejected: SpellingFinding[];
  perThousand: number;
  skippedNames: string[];
};

export async function checkSpelling(
  texts: string[],
  dictionary: string,
): Promise<{ reports: SpellingReport[]; hunspell: string }> {
  const tokenised: Token[][] = texts.map(tokenize);
  const words = tokenised.flatMap((tokens) => tokens.filter((t) => t.kind === "word").map((t) => t.text));
  const { rejected, version } = await hunspellRejects(words, dictionary);
  const reports = tokenised.map((tokens) => {
    const checked = tokens.filter((t) => t.kind === "word");
    const findings = checked
      .filter((t) => rejected.has(t.text))
      .map((t) => ({ word: t.text, start: t.start, end: t.end, sentenceStart: t.sentenceStart }));
    return {
      tokens: tokens.length,
      checked: checked.length,
      rejected: findings,
      perThousand: tokens.length === 0 ? 0 : Math.round((findings.length / tokens.length) * 10000) / 10,
      skippedNames: [...new Set(tokens.filter((t) => t.kind === "name").map((t) => t.text))],
    };
  });
  return { reports, hunspell: version };
}
