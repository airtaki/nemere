/**
 * A missing comma before a conjunction or a relative word: "Tudom hogy", "az ami", "jobb mint".
 *
 * Hungarian sets these off with a comma: "Tudom, hogy", "az, ami", "jobb, mint". No comma is needed
 * when another conjunction or a connective stands right before them ("és hogy", "főleg ha", "így amikor"), and "több
 * mint" and "kevesebb mint" before a quantity take none either. Only words joined by plain spaces are
 * judged; a line break or any punctuation in between is left alone.
 */
import { finding, type Finding } from "./finding.ts";

const CONJUNCTION =
  /(?<=[\p{L}\p{N}])[ \t]+(hogy|mert|de|hanem|ahol|ahogy|ahogyan|ahová|ahova|ahonnan|amerre|amíg|amennyi\p{L}*|amely\p{L}*|ami\p{L}*|aki\p{L}*)(?![\p{L}\p{N}])/gu;
const COMPARATIVE_MINT = /(?<=\p{L}(?:bb|bban|bben))[ \t]+(mint)(?![\p{L}\p{N}])/gu;

// Words after which the conjunction needs no comma of its own.
const NO_COMMA_AFTER = new Set([
  "és", "s", "vagy", "meg", "de", "mint", "ha", "hanem", "sem", "se", "is", "pedig", "illetve",
  "valamint", "azaz", "vagyis", "hiszen", "ugyanis", "mert", "hogy", "akár", "mind", "csak", "még",
  "éppen", "épp", "hát", "na", "főleg", "különösen", "kivált", "kivéve", "csupán", "pusztán", "legalábbis", "nem",
  // connectives that open the main clause: "elterjed, így amikor felnézünk, …"
  "így", "ezért", "emiatt", "tehát", "aztán", "majd", "viszont", "azonban", "ugyanakkor", "különben",
  "egyébként", "ráadásul", "sőt", "továbbá",
]);
const QUANTITY = new Set(["több", "kevesebb"]);

function previousWord(text: string, end: number): string {
  return (/[\p{L}\p{N}]+$/u.exec(text.slice(0, end))?.[0] ?? "").toLocaleLowerCase("hu");
}

export function checkPunctuation(text: string): Finding[] {
  const findings: Finding[] = [];
  const add = (match: RegExpMatchArray, skip: Set<string>) => {
    const before = previousWord(text, match.index as number);
    if (skip.has(before)) return;
    const word = match[1] as string;
    const start = (match.index as number) - before.length;
    const end = (match.index as number) + match[0].length;
    findings.push(
      finding(text, start, end, "punctuation", "error", `A „${word}” elé vessző kell.`, `${text.slice(start, match.index)}, ${word}`),
    );
  };
  for (const match of text.matchAll(CONJUNCTION)) add(match, NO_COMMA_AFTER);
  for (const match of text.matchAll(COMPARATIVE_MINT)) add(match, QUANTITY);
  return findings.sort((a, b) => a.start - b.start);
}
