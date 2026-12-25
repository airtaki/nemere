/**
 * A finding: one place in a text that a rule objects to.
 *
 * An error is something the checker is sure about; a warning needs a reader's eye, because the same
 * form can be right in another context. Rates count errors only; warnings are listed and counted apart.
 */

export type Rule =
  | "nonword" // Hunspell rejects it in both Hungarian and English
  | "foreign" // Hungarian rejects it, English accepts it
  | "foreign-suffix" // a foreign name with a Hungarian suffix glued on: check the form
  | "number-suffix" // a suffix that does not fit the spoken form of the number
  | "punctuation" // a missing comma before a conjunction
  | "bad-form" // a known wrong form that Hunspell accepts
  | "calque" // a word-for-word translation, mostly from English
  | "template" // a chatbot set phrase
  | "address" // formal address where Nemere uses informal, or the other way round
  | "markdown" // lists, headings, emphasis, links, tables
  | "emoji"
  | "url" // web and e-mail addresses
  | "special-token" // model control tokens and tags that leaked into the text
  | "symbol" // a sign a speech engine cannot read well: °, %, (, /, &
  | "abbreviation"; // an abbreviation a speech engine may read letter by letter

export type Severity = "error" | "warning";

export type Finding = {
  rule: Rule;
  severity: Severity;
  start: number;
  end: number;
  text: string;
  message: string;
  suggestion?: string;
};

/** Builds a finding from a match in a text. */
export function finding(
  text: string,
  start: number,
  end: number,
  rule: Rule,
  severity: Severity,
  message: string,
  suggestion?: string,
): Finding {
  const result: Finding = { rule, severity, start, end, text: text.slice(start, end), message };
  if (suggestion !== undefined) result.suggestion = suggestion;
  return result;
}

/**
 * Turns a pattern written with "\b" into one with Unicode word boundaries. JavaScript's "\b" knows only
 * ASCII letters, so it would split "kérdés" at "é".
 */
export function unicodePattern(source: string, flags = "giu"): RegExp {
  const boundary = String.raw`(?:(?<![\p{L}\p{N}])(?=[\p{L}\p{N}])|(?<=[\p{L}\p{N}])(?![\p{L}\p{N}]))`;
  return new RegExp(source.replaceAll(String.raw`\b`, boundary), flags);
}
