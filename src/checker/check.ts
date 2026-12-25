/**
 * The Hungarian checker: every rule over a batch of texts.
 *
 * Hunspell is asked once per question for the whole batch (Hungarian spelling, English spelling of the
 * rejected words, Hungarian morphology), then each text gets its findings, sorted by position, with
 * counts per rule. The rate counts errors per thousand tokens; warnings are counted apart.
 */
import { checkAddress, type Address } from "./address.ts";
import { dictionaryPath } from "./dictionaries.ts";
import type { Finding, Rule } from "./finding.ts";
import { hunspellAnalyse, hunspellRejects } from "./hunspell.ts";
import { checkNumberSuffixes } from "./numbers.ts";
import { checkPhrases } from "./phrases.ts";
import { checkPunctuation } from "./punctuation.ts";
import { checkSpeech } from "./speech.ts";
import { tokenize } from "./tokenize.ts";
import { checkWords, englishQuestions, stopQuestions } from "./words.ts";

export type CheckOptions = {
  address?: Address;
  dictionaries?: { hu: string; en: string };
};

export type RuleCount = { errors: number; warnings: number };

export type TextReport = {
  tokens: number;
  findings: Finding[];
  errors: number;
  warnings: number;
  errorsPerThousand: number;
  byRule: Partial<Record<Rule, RuleCount>>;
};

export async function checkTexts(
  texts: string[],
  options: CheckOptions = {},
): Promise<{ reports: TextReport[]; hunspell: string }> {
  const dictionaries = options.dictionaries ?? { hu: dictionaryPath("hu_HU"), en: dictionaryPath("en_US") };
  const tokenised = texts.map(tokenize);
  const all = tokenised.flat();
  const asked = all.filter((t) => t.kind === "word" || t.kind === "name").map((t) => t.text);
  const { rejected: huRejects, version } = await hunspellRejects(asked, dictionaries.hu);
  const stops = texts.flatMap((text, i) => stopQuestions(text, tokenised[i] ?? [], huRejects));
  const { rejected: stopRejects } = await hunspellRejects(stops, dictionaries.hu);
  const withStop = new Set(stops.filter((w) => !stopRejects.has(w)).map((w) => w.slice(0, -1)));
  const english = englishQuestions(all, huRejects);
  const { rejected: enRejects } = await hunspellRejects(english, dictionaries.en);
  const enAccepts = new Set(english.filter((w) => !enRejects.has(w)));
  const analyses = await hunspellAnalyse(
    all.filter((t) => t.kind === "word").map((t) => t.text),
    dictionaries.hu,
  );

  const reports = texts.map((text, i) => {
    const tokens = tokenised[i] ?? [];
    const findings = [
      ...checkWords(text, tokens, { huRejects, enAccepts, withStop }),
      ...checkNumberSuffixes(text),
      ...checkPunctuation(text),
      ...checkPhrases(text),
      ...checkAddress(text, tokens, analyses, options.address),
      ...checkSpeech(text),
    ].sort((a, b) => a.start - b.start || a.end - b.end);
    const byRule: Partial<Record<Rule, RuleCount>> = {};
    for (const f of findings) {
      const count = (byRule[f.rule] ??= { errors: 0, warnings: 0 });
      if (f.severity === "error") count.errors += 1;
      else count.warnings += 1;
    }
    const errors = findings.filter((f) => f.severity === "error").length;
    return {
      tokens: tokens.length,
      findings,
      errors,
      warnings: findings.length - errors,
      errorsPerThousand: tokens.length === 0 ? 0 : Math.round((errors / tokens.length) * 10000) / 10,
      byRule,
    };
  });
  return { reports, hunspell: version };
}
