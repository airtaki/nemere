/**
 * Output written for speech: what a speech engine cannot read aloud well.
 *
 * Nemere's answers are read aloud in the end, so its text should carry no layout and no signs that a
 * speech engine reads badly or not at all. Digits are fine ("19 fok", "14:30", "december 24-én"); signs
 * are not, and should be written as words ("fok", "százalék"). Markdown, emoji, addresses and leaked
 * model tokens are errors; abbreviations are warnings, because some engines expand them.
 */
import { finding, unicodePattern, type Finding, type Rule, type Severity } from "./finding.ts";

type Pattern = { rule: Rule; severity: Severity; regex: RegExp; message: string };

const MARKDOWN = "Markdown-jelölés: felolvasva értelmetlen.";

// Order matters: an earlier pattern claims its span, and a later one cannot report inside it.
const PATTERNS: Pattern[] = [
  { rule: "markdown", severity: "error", regex: /```[\s\S]*?```/g, message: "Kódblokk: felolvasva értelmetlen." },
  {
    rule: "special-token",
    severity: "error",
    regex: /<\|[^|>\n]*\|>|<\/?\|?[\p{L}_][\p{L}\p{N}_=\-]*\|?>|\[\/?INST\]/gu,
    message: "A modell vezérlőtokenje vagy címkéje került a szövegbe.",
  },
  { rule: "url", severity: "error", regex: /\bhttps?:\/\/[^\s<>()]+|\bwww\.[^\s<>()]+/g, message: "Webcím: felolvasva nehezen követhető." },
  {
    rule: "url",
    severity: "error",
    regex: /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu,
    message: "E-mail-cím: felolvasva nehezen követhető.",
  },
  { rule: "markdown", severity: "error", regex: /\[[^\]\n]+\]\([^)\n]+\)/g, message: MARKDOWN },
  { rule: "markdown", severity: "error", regex: /^[ \t]*#{1,6}[ \t]+/gm, message: "Címsor: felolvasva értelmetlen." },
  { rule: "markdown", severity: "error", regex: /^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, message: MARKDOWN },
  { rule: "markdown", severity: "error", regex: /^[ \t]*(?:[-*+•]|\d{1,3}[.)])[ \t]+/gm, message: "Felsorolás: beszédben folyó szöveg kell." },
  { rule: "markdown", severity: "error", regex: /^[ \t]*\|.*\|[ \t]*$/gm, message: "Táblázat: felolvasva értelmetlen." },
  { rule: "markdown", severity: "error", regex: /^[ \t]*>[ \t]?/gm, message: MARKDOWN },
  { rule: "markdown", severity: "error", regex: /\*\*[^*\n]+\*\*|__[^_\n]+__/g, message: "Kiemelés: felolvasva értelmetlen." },
  {
    rule: "markdown",
    severity: "error",
    regex: /(?<![\p{L}\p{N}*])\*(?=\S)[^*\n]+(?<=\S)\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}_])_(?=\S)[^_\n]+(?<=\S)_(?![\p{L}\p{N}_])/gu,
    message: "Kiemelés: felolvasva értelmetlen.",
  },
  { rule: "markdown", severity: "error", regex: /`[^`\n]+`/g, message: "Kódrészlet: felolvasva értelmetlen." },
  {
    rule: "emoji",
    severity: "error",
    regex: /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu,
    message: "Emoji: a beszédmotor kihagyja vagy a nevét olvassa fel.",
  },
];

const SYMBOL_WORDS: Record<string, string> = {
  "°": "fok",
  "%": "százalék",
  "‰": "ezrelék",
  "&": "és",
  "€": "euró",
  "$": "dollár",
  "£": "font",
  "×": "szor",
  "÷": "osztva",
  "+": "plusz",
  "=": "egyenlő",
  "/": "per",
  "@": "kukac",
  "§": "paragrafus",
  "→": "majd",
};
const SYMBOL = /°[CF]?|[%‰&€$£×÷+=\/\\@§→←↑↓•·()\[\]{}<>|~^*_#]/gu;

const ABBREVIATIONS = unicodePattern(
  String.raw`\b(?:pl|stb|kb|ill|ún|vö|ld|ti|ui|kül|ált|ford|max|min)\.|\b(?:db|km|kg|cm|mm|ml|dl|kW|kWh|Ft|mp)\b`,
  "gu",
);

export function checkSpeech(text: string): Finding[] {
  const findings: Finding[] = [];
  const claimed = new Uint8Array(text.length);
  const free = (start: number, end: number) => {
    for (let i = start; i < end; i += 1) if (claimed[i]) return false;
    return true;
  };
  const claim = (start: number, end: number) => claimed.fill(1, start, end);

  for (const pattern of PATTERNS) {
    for (const match of text.matchAll(pattern.regex)) {
      // Line patterns may start with indentation; the finding starts at the mark itself.
      const lead = /^[ \t]*/.exec(match[0])?.[0].length ?? 0;
      const start = match.index + lead;
      const end = match.index + match[0].trimEnd().length;
      if (end <= start || !free(start, end)) continue;
      claim(start, end);
      findings.push(finding(text, start, end, pattern.rule, pattern.severity, pattern.message));
    }
  }
  for (const match of text.matchAll(SYMBOL)) {
    const start = match.index;
    const end = start + match[0].length;
    if (!free(start, end)) continue;
    claim(start, end);
    const word = SYMBOL_WORDS[match[0][0] as string];
    const message = "Felolvasva bizonytalan jel; szóval kell írni.";
    findings.push(finding(text, start, end, "symbol", "error", message, word));
  }
  for (const match of text.matchAll(ABBREVIATIONS)) {
    const start = match.index;
    const end = start + match[0].length;
    if (!free(start, end)) continue;
    findings.push(finding(text, start, end, "abbreviation", "warning", "Rövidítés: a beszédmotor betűnként olvashatja fel."));
  }
  return findings.sort((a, b) => a.start - b.start);
}
