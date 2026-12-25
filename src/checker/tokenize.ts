/**
 * Splits text into word tokens with their offsets and decides which ones the spell check should see.
 *
 * Code, URLs, e-mail addresses, tags and model special tokens are masked first, so their pieces are not taken for words. A token
 * is a run of letters and digits, optionally joined by hyphens or apostrophes ("Kossuth-díj",
 * "19-cel"). Its kind says what the spell check does with it:
 *
 * - word: checked;
 * - name: capitalised but not at the start of a sentence, so probably a proper name; not checked,
 *   but listed, so a reviewer can see what was skipped;
 * - acronym: two or more letters, all capitals; not checked;
 * - number: contains a digit; left to the number-suffix rule.
 */

export type TokenKind = "word" | "name" | "acronym" | "number";

export type Token = {
  text: string;
  start: number;
  end: number;
  kind: TokenKind;
  /** Capitalised at the start of a sentence or a line; checked as a word, but may still be a name. */
  sentenceStart: boolean;
};

const MASKS = [
  /```[\s\S]*?```/g, // fenced code
  /`[^`\n]*`/g, // inline code
  /\bhttps?:\/\/[^\s<>()]+/g, // URLs
  /\bwww\.[^\s<>()]+/g,
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, // e-mail addresses
  /<\/?\|?[\p{L}_][\p{L}\p{N}_=\-]*\|?>/gu, // tags and special tokens: <audio|>, <|im_end|>, <tool_call>
];

const TOKEN = /[\p{L}\p{N}]+(?:[-‐'’][\p{L}\p{N}]+)*/gu;
const SENTENCE_END = new Set([".", "!", "?", "…"]);
// Characters that may stand between a sentence end and the next word: spaces, quotes, brackets,
// list and heading markers.
const OPENERS = /[\s„“"'‘’«»(\[*_#>\-–—•]/u;

/** Replaces code, URLs and e-mail addresses with spaces, keeping every offset. */
export function mask(text: string): string {
  let masked = text;
  for (const pattern of MASKS) {
    masked = masked.replace(pattern, (match) => " ".repeat(match.length));
  }
  return masked;
}

function isSentenceStart(text: string, start: number): boolean {
  let i = start - 1;
  while (i >= 0) {
    const char = text[i] as string;
    if (char === "\n") return true;
    if (SENTENCE_END.has(char)) return true;
    if (!OPENERS.test(char)) return false;
    i -= 1;
  }
  return true;
}

function kindOf(word: string, sentenceStart: boolean): TokenKind {
  if (/\p{N}/u.test(word)) return "number";
  const letters = word.replace(/[^\p{L}]/gu, "");
  if (letters.length >= 2 && letters === letters.toLocaleUpperCase("hu") && letters !== letters.toLocaleLowerCase("hu")) {
    return "acronym";
  }
  const first = word[0] as string;
  const capitalised = first !== first.toLocaleLowerCase("hu");
  if (capitalised && !sentenceStart) return "name";
  return "word";
}

export function tokenize(text: string): Token[] {
  const masked = mask(text);
  const tokens: Token[] = [];
  for (const match of masked.matchAll(TOKEN)) {
    const start = match.index;
    const word = match[0];
    const sentenceStart = isSentenceStart(masked, start);
    const kind = kindOf(word, sentenceStart);
    const first = word[0] as string;
    tokens.push({
      text: word,
      start,
      end: start + word.length,
      kind,
      sentenceStart: kind === "word" && sentenceStart && first !== first.toLocaleLowerCase("hu"),
    });
  }
  return tokens;
}
