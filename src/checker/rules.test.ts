import assert from "node:assert/strict";
import { test } from "node:test";
import { unicodePattern } from "./finding.ts";
import { checkNumberSuffixes, expectedSuffix, lastWord } from "./numbers.ts";
import { checkPhrases, loadPhrases } from "./phrases.ts";
import { checkPunctuation } from "./punctuation.ts";
import { checkSpeech } from "./speech.ts";

test("the last spoken word of a number", () => {
  const cases: [number, string][] = [
    [0, "nulla"], [1, "egy"], [19, "kilenc"], [20, "húsz"], [40, "negyven"], [100, "száz"],
    [1800, "száz"], [2000, "ezer"], [2026, "hat"], [1_000_000, "millió"], [3_000_000_000, "milliárd"],
  ];
  for (const [n, word] of cases) assert.equal(lastWord(n).word, word, String(n));
});

test("number suffixes follow the spoken form", () => {
  const right = [
    "19-cel", "15-tel", "3-mal", "10-zel", "20-szal", "100-zal", "1000-rel", "2-vel", "1-gyel", "4-gyel", "8-cal",
    "40-nel", "60-nal", "3-at", "5-öt", "6-ot", "2-t", "10-et", "3-on", "5-ön", "2-n", "10-en", "5-ös", "6-os",
    "3-as", "2-es", "5-höz", "2-höz", "3-hoz", "4-hez", "5-ször", "3-szor", "2-szer", "2026-ban", "1990-ben",
    "1800-as", "1-jén", "2-án", "3-án", "11-én", "12-én", "20-án", "24-én", "30-án", "24-éig", "1-jétől",
    "3-má", "10-zé", "14:30-ra", "10 000-rel",
  ];
  for (const form of right) assert.deepEqual(checkNumberSuffixes(`Ez ${form} van.`), [], form);

  const wrong: [string, string][] = [
    ["3-al", "3-mal"], ["19-el", "19-cel"], ["20-zal", "20-szal"], ["2026-ben", "2026-ban"], ["1-én", "1-jén"],
    ["24-án", "24-én"], ["6-at", "6-ot"], ["5-szer", "5-ször"], ["5-hez", "5-höz"], ["10 000-el", "10 000-rel"],
  ];
  for (const [form, fix] of wrong) {
    const findings = checkNumberSuffixes(`Ez ${form} van.`);
    assert.equal(findings.length, 1, form);
    assert.equal(findings[0]?.suggestion, fix);
    assert.equal(findings[0]?.text, form);
  }
});

test("suffixes outside the families and decimals are not judged", () => {
  assert.equal(expectedSuffix(5, "ig"), undefined);
  assert.equal(expectedSuffix(5, "kor"), undefined);
  assert.deepEqual(checkNumberSuffixes("2,5-el több, 14:30-kor, 5-ig, 2026.12.24-én"), []);
});

test("a missing comma before a conjunction", () => {
  const found = checkPunctuation("Tudom hogy jössz. Az ami jó. Jobb mint tegnap. Azt hiszem amit akarsz.");
  assert.deepEqual(
    found.map((f) => f.text),
    ["Tudom hogy", "Az ami", "Jobb mint", "hiszem amit"],
  );
  assert.equal(found[0]?.suggestion, "Tudom, hogy");
  assert.deepEqual(
    checkPunctuation("Tudom, hogy jössz, és hogy mit akarsz. Több mint száz ember jött, főleg ha süt a nap. Na hogy vagy? Elterjed, így amikor felnézünk, kéket látunk."),
    [],
  );
  assert.deepEqual(checkPunctuation("Tudom\nhogy jössz."), []);
});

test("the phrase list loads, and every pattern compiles", () => {
  const phrases = loadPhrases();
  assert.ok(phrases.length >= 20);
});

test("known calques and chatbot phrases are found", () => {
  const text = "Természetesen! Ez egy nagyszerű kérdés. Hogyan vagy? Remélem, ez segít. Segítek téged.";
  const ids = checkPhrases(text).map((f) => `${f.rule}:${f.text}`);
  assert.deepEqual(ids.sort(), [
    "bad-form:Segítek téged",
    "calque:Hogyan vagy",
    "template:Remélem, ez segít",
    "template:Természetesen!",
    "template:nagyszerű kérdés",
  ]);
  assert.deepEqual(checkPhrases("Hogy vagy? Holnap esni fog, vigyél esernyőt."), []);
});

test("the Unicode word boundary does not split accented words", () => {
  assert.equal("kérdés".match(unicodePattern(String.raw`\bkérdés\b`))?.[0], "kérdés");
  assert.equal("kérdések".match(unicodePattern(String.raw`\bkérdés\b`)), null);
});

test("speech: layout, signs, emoji, addresses and leaked tokens", () => {
  const text = "# Cím\n- **Fontos:** 19 °C (kb. 66%) 😀 https://example.com <end_of_turn>";
  const found = checkSpeech(text).map((f) => `${f.rule}:${f.text}`);
  assert.deepEqual(found, [
    "markdown:#",
    "markdown:-",
    "markdown:**Fontos:**",
    "symbol:°C",
    "symbol:(",
    "abbreviation:kb.",
    "symbol:%",
    "symbol:)",
    "emoji:😀",
    "url:https://example.com",
    "special-token:<end_of_turn>",
  ]);
});

test("speech: digits, times, dates and dialogue dashes are fine", () => {
  assert.deepEqual(checkSpeech("Holnap 19 fok lesz, 14:30-kor indulunk, december 24-én.\n– Jó – mondta."), []);
});
