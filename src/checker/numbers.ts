/**
 * Suffixes on numbers written with digits: "19-cel", "3-mal", "december 24-én".
 *
 * A suffix after a number follows the last word of the number as it is spoken: 19 is "tizenkilenc",
 * so "19-cel" (kilenccel), 20 is "húsz", so "20-szal" (hússzal), 2026 ends in "hat", so "2026-ban".
 * The rule knows the suffix families whose form depends on that word (instrumental, accusative,
 * superessive, the two- and three-form cases, "-szor", the "-s" adjective, and the ordinal forms of
 * dates). A suffix outside these families, such as "-ig" or "-kor", is never judged, and neither is a
 * decimal number, because how it is read aloud varies.
 */
import { finding, type Finding } from "./finding.ts";

type Forms = {
  word: string;
  instr: string; // -val/-vel, with the consonant assimilated
  acc: string;
  sup: string;
  adj: string;
  hoz: string;
  szor: string;
  back: boolean; // back vowels: -ban, -nak, -ra
  ordinalBack: boolean; // the ordinal, as part of a larger number: harmadik (back), negyedik (front)
};

const f = (
  word: string,
  instr: string,
  acc: string,
  sup: string,
  adj: string,
  hoz: string,
  szor: string,
  back: boolean,
  ordinalBack: boolean,
): Forms => ({ word, instr, acc, sup, adj, hoz, szor, back, ordinalBack });

const UNITS: Forms[] = [
  f("nulla", "val", "t", "n", "s", "hoz", "szor", true, true),
  f("egy", "gyel", "et", "en", "es", "hez", "szer", false, false),
  f("kettő", "vel", "t", "n", "es", "höz", "szer", false, false),
  f("három", "mal", "at", "on", "as", "hoz", "szor", true, true),
  f("négy", "gyel", "et", "en", "es", "hez", "szer", false, false),
  f("öt", "tel", "öt", "ön", "ös", "höz", "ször", false, false),
  f("hat", "tal", "ot", "on", "os", "hoz", "szor", true, true),
  f("hét", "tel", "et", "en", "es", "hez", "szer", false, false),
  f("nyolc", "cal", "at", "on", "as", "hoz", "szor", true, true),
  f("kilenc", "cel", "et", "en", "es", "hez", "szer", false, false),
];

const TENS: Forms[] = [
  f("tíz", "zel", "et", "en", "es", "hez", "szer", false, false),
  f("húsz", "szal", "at", "on", "as", "hoz", "szor", true, true),
  f("harminc", "cal", "at", "on", "as", "hoz", "szor", true, true),
  f("negyven", "nel", "et", "en", "es", "hez", "szer", false, false),
  f("ötven", "nel", "et", "en", "es", "hez", "szer", false, false),
  f("hatvan", "nal", "at", "on", "as", "hoz", "szor", true, true),
  f("hetven", "nel", "et", "en", "es", "hez", "szer", false, false),
  f("nyolcvan", "nal", "at", "on", "as", "hoz", "szor", true, true),
  f("kilencven", "nel", "et", "en", "es", "hez", "szer", false, false),
];

const HUNDRED = f("száz", "zal", "at", "on", "as", "hoz", "szor", true, true);
const THOUSAND = f("ezer", "rel", "et", "en", "es", "hez", "szer", false, false);
const MILLION = f("millió", "val", "t", "n", "s", "hoz", "szor", true, true);
const BILLION = f("milliárd", "dal", "ot", "on", "os", "hoz", "szor", true, true);

/** The last word of the number as it is spoken. */
export function lastWord(n: number): Forms {
  if (n === 0) return UNITS[0] as Forms;
  if (n % 10 !== 0) return UNITS[n % 10] as Forms;
  if (n % 100 !== 0) return TENS[(n % 100) / 10 - 1] as Forms;
  if (n % 1000 !== 0) return HUNDRED;
  if (Math.floor(n / 1000) % 1000 !== 0) return THOUSAND;
  if (Math.floor(n / 1e6) % 1000 !== 0) return MILLION;
  return BILLION;
}

/** Ordinal date forms: 1-jén (elsején), 2-án (másodikán), 24-én (huszonnegyedikén), 30-án. */
function ordinal(n: number, back: string, front: string): string {
  if (n === 1) return `j${front}`;
  if (n === 2) return back;
  return lastWord(n).ordinalBack ? back : front;
}

type Family = { members: Set<string>; expected: (forms: Forms, n: number) => string };

const ASSIMILATED = ["", "v", "gy", "m", "t", "c", "z", "sz", "n", "r", "d"];
const pair = (back: string, front: string): Family => ({
  members: new Set([back, front]),
  expected: (forms) => (forms.back ? back : front),
});
const dates = (back: string, front: string): Family => ({
  members: new Set([back, front, `j${front}`]),
  expected: (_forms, n) => ordinal(n, back, front),
});

const FAMILIES: Family[] = [
  { members: new Set(ASSIMILATED.flatMap((c) => [`${c}al`, `${c}el`])), expected: (forms) => forms.instr },
  {
    // the translative: the instrumental's consonant with -á/-é ("hárommá", "3-má")
    members: new Set(ASSIMILATED.slice(1).flatMap((c) => [`${c}á`, `${c}é`])),
    expected: (forms) => forms.instr.slice(0, -2) + (forms.back ? "á" : "é"),
  },
  { members: new Set(["at", "et", "ot", "öt", "t"]), expected: (forms) => forms.acc },
  { members: new Set(["on", "en", "ön", "n"]), expected: (forms) => forms.sup },
  { members: new Set(["as", "es", "os", "ös", "s"]), expected: (forms) => forms.adj },
  { members: new Set(["hoz", "hez", "höz"]), expected: (forms) => forms.hoz },
  { members: new Set(["szor", "szer", "ször"]), expected: (forms) => forms.szor },
  pair("ban", "ben"),
  pair("ba", "be"),
  pair("nak", "nek"),
  pair("ból", "ből"),
  pair("ra", "re"),
  pair("ról", "ről"),
  pair("tól", "től"),
  pair("nál", "nél"),
  dates("án", "én"),
  dates("áig", "éig"),
  dates("ától", "étől"),
  dates("ára", "ére"),
  dates("ai", "ei"),
];

// A whole number, with optional thousands separators (space, no-break space or dot), then a hyphen
// and a suffix. A digit, letter, comma or dot right before it means a decimal or part of a code.
const NUMBER_SUFFIX = /(?<![\p{L}\p{N},.])(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)-(\p{L}+)/gu;

/** The suffix the number should take, or undefined if the suffix is not one this rule judges. */
export function expectedSuffix(n: number, suffix: string): string | undefined {
  const lower = suffix.toLocaleLowerCase("hu");
  const family = FAMILIES.find((fam) => fam.members.has(lower));
  return family?.expected(lastWord(n), n);
}

export function checkNumberSuffixes(text: string): Finding[] {
  const findings: Finding[] = [];
  for (const match of text.matchAll(NUMBER_SUFFIX)) {
    const digits = (match[1] as string).replace(/\D/g, "");
    const suffix = match[2] as string;
    const n = Number(digits);
    if (!Number.isSafeInteger(n)) continue;
    const expected = expectedSuffix(n, suffix);
    if (expected === undefined || expected === suffix.toLocaleLowerCase("hu")) continue;
    const start = match.index;
    const end = start + match[0].length;
    findings.push(
      finding(
        text,
        start,
        end,
        "number-suffix",
        "error",
        `A szám kiolvasva „…${lastWord(n).word}”, ehhez „-${expected}” illik.`,
        `${match[1]}-${expected}`,
      ),
    );
  }
  return findings;
}
