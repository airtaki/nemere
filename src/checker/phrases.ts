/**
 * Known wrong forms, calques and chatbot set phrases, from the list in phrases.json.
 *
 * The list is data, so it can be read and extended without touching code. Each entry is a pattern
 * with a rule, a severity, a note saying why it is wrong and, where there is one, a better form.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { finding, unicodePattern, type Finding, type Rule, type Severity } from "./finding.ts";

type PhraseEntry = {
  id: string;
  rule: Rule;
  severity: Severity;
  pattern: string;
  note: string;
  suggestion?: string;
};

type Phrase = PhraseEntry & { regex: RegExp };

const PHRASE_RULES = new Set<Rule>(["bad-form", "calque", "template"]);

export function loadPhrases(path = join(import.meta.dirname, "phrases.json")): Phrase[] {
  const { phrases } = JSON.parse(readFileSync(path, "utf8")) as { phrases: PhraseEntry[] };
  const ids = new Set<string>();
  return phrases.map((entry) => {
    if (ids.has(entry.id)) throw new Error(`duplicate phrase id: ${entry.id}`);
    ids.add(entry.id);
    if (!PHRASE_RULES.has(entry.rule)) throw new Error(`phrase ${entry.id}: unknown rule ${entry.rule}`);
    return { ...entry, regex: unicodePattern(entry.pattern) };
  });
}

const PHRASES = loadPhrases();

export function checkPhrases(text: string, phrases: Phrase[] = PHRASES): Finding[] {
  const findings: Finding[] = [];
  for (const phrase of phrases) {
    for (const match of text.matchAll(phrase.regex)) {
      if (match[0] === "") continue;
      // A pattern may start with "^\s*"; the finding starts at the first visible character.
      const lead = /^\s*/.exec(match[0])?.[0].length ?? 0;
      findings.push(
        finding(text, match.index + lead, match.index + match[0].length, phrase.rule, phrase.severity, phrase.note, phrase.suggestion),
      );
    }
  }
  return findings;
}
