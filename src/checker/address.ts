/**
 * How the answer addresses the user: informally (tegezés) or formally (magázás).
 *
 * Nemere addresses the user informally (DECISIONS.md), so with the default setting a formal form is an
 * error. The informal side is read from Hunspell's morphology: a word counts as informal only when
 * every analysis of it is second person ("látod", "neked", "kérlek", "napod"), so an ambiguous word
 * such as "vagy" (you are / or) is never taken for one. The formal side:
 *
 * - sure: "Ön" and its forms, "tessék" with an infinitive ("tessék helyet foglalni");
 * - likely, a warning: a question or exclamation that starts with a third-person imperative or
 *   conditional ("Kérjen bármit!", "Szeretne még valamit?") and has no informal word in it. Narration
 *   can look the same ("Kezdődjön a játék!"), so a reader decides.
 */
import type { Analysis } from "./hunspell.ts";
import { finding, unicodePattern, type Finding } from "./finding.ts";
import type { Token } from "./tokenize.ts";

export type Address = "tegez" | "magáz";

const FORMAL_SURE = [
  /(?<![\p{L}\p{N}])Ön(?:nek|t|nel|nél|től|ről|re|höz|ön|ért|é|ök|öket|öknek|ökkel|öktől|ökről|ökre|ökhöz|ökön|ökért|öké)?(?![\p{L}\p{N}])/gu,
  unicodePattern(String.raw`\btessék (?:\p{L}+ )?\p{L}+ni\b`),
  unicodePattern(String.raw`\bkegyed\p{L}*`),
];

const SECOND_PERSON = /(?:^|_)(?:SG|PL)_2(?:_|$)|OBJ_2/;
const FORMAL_VERB = /^(?:SUBJ\/IMPER|PRES_COND)_\w*SG_3$/;

function every(analyses: Analysis[] | undefined, test: (inflections: string[]) => boolean): boolean {
  return analyses !== undefined && analyses.length > 0 && analyses.every((a) => test(a["is"] ?? []));
}

export function isInformal(analyses: Analysis[] | undefined): boolean {
  return every(analyses, (is) => is.some((i) => SECOND_PERSON.test(i)));
}

export function isFormalVerb(analyses: Analysis[] | undefined): boolean {
  return every(analyses, (is) => is.some((i) => FORMAL_VERB.test(i)));
}

type Sentence = { start: number; end: number; mark: string };

function sentences(text: string): Sentence[] {
  const result: Sentence[] = [];
  let start = 0;
  for (const match of text.matchAll(/[.!?…]+|\n+/g)) {
    const end = match.index + match[0].length;
    result.push({ start, end, mark: match[0].includes("?") ? "?" : match[0].includes("!") ? "!" : "." });
    start = end;
  }
  if (start < text.length) result.push({ start, end: text.length, mark: "." });
  return result;
}

export function checkAddress(
  text: string,
  tokens: Token[],
  analyses: Map<string, Analysis[]>,
  address: Address = "tegez",
): Finding[] {
  const findings: Finding[] = [];
  const informal = tokens.filter((t) => t.kind === "word" && isInformal(analyses.get(t.text)));

  if (address === "magáz") {
    for (const t of informal) {
      findings.push(finding(text, t.start, t.end, "address", "error", "Tegező alak; a beállítás szerint magázni kell."));
    }
    return findings;
  }

  for (const regex of FORMAL_SURE) {
    for (const match of text.matchAll(regex)) {
      findings.push(
        finding(text, match.index, match.index + match[0].length, "address", "error", "Magázó alak; Nemere tegezi a felhasználót."),
      );
    }
  }
  for (const sentence of sentences(text)) {
    if (sentence.mark === ".") continue;
    const inside = tokens.filter((t) => t.start >= sentence.start && t.end <= sentence.end);
    const first = inside[0];
    if (first === undefined || first.kind !== "word") continue;
    if (inside.some((t) => informal.includes(t))) continue;
    if (!isFormalVerb(analyses.get(first.text))) continue;
    findings.push(
      finding(
        text,
        first.start,
        first.end,
        "address",
        "warning",
        "Harmadik személyű felszólítás vagy kérdés: magázásnak hangzik, ha a felhasználóhoz szól.",
      ),
    );
  }
  return findings;
}
