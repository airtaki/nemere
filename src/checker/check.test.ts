import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { checkTexts } from "./check.ts";
import { dictionaryPath } from "./dictionaries.ts";

const ready = existsSync(`${dictionaryPath("hu_HU")}.dic`) && existsSync(`${dictionaryPath("en_US")}.dic`);
const skip = !ready && "run npm run dictionaries first";

const rules = (findings: { rule: string; severity: string; text: string }[]) =>
  findings.map((f) => `${f.severity} ${f.rule}:${f.text}`);

test("words: non-existent, foreign and suffixed foreign names", { skip }, async () => {
  const { reports } = await checkTexts([
    "Látogatanék egy cozy helyet, például a National Galleryben, kb. két órára.",
  ]);
  assert.deepEqual(rules(reports[0]!.findings), [
    "error nonword:Látogatanék",
    "error foreign:cozy",
    "warning foreign-suffix:Galleryben",
    "warning abbreviation:kb.",
  ]);
});

test("address: Nemere uses the informal form", { skip }, async () => {
  const { reports } = await checkTexts([
    "Legyen szép napod! Kérlek, mondd meg, hogy vagy.",
    "Szeretne még valamit? Önnek is jó napot, tessék helyet foglalni.",
  ]);
  assert.deepEqual(rules(reports[0]!.findings), []);
  assert.deepEqual(rules(reports[1]!.findings), [
    "warning address:Szeretne",
    "error address:Önnek",
    "error address:tessék helyet foglalni",
  ]);
});

test("address: with the formal setting the informal forms are errors", { skip }, async () => {
  const { reports } = await checkTexts(["Látod, ez neked szól, vagy nem?"], { address: "magáz" });
  assert.deepEqual(rules(reports[0]!.findings), ["error address:Látod", "error address:neked"]);
});

test("counts and rate", { skip }, async () => {
  const { reports, hunspell } = await checkTexts(["Tudom hogy 3-al több. Remélem, ez segít."]);
  const report = reports[0]!;
  assert.match(hunspell, /^Hunspell \d/);
  assert.equal(report.errors, 2);
  assert.equal(report.warnings, 1);
  assert.equal(report.errorsPerThousand, Math.round((2 / report.tokens) * 10000) / 10);
  assert.deepEqual(report.byRule, {
    punctuation: { errors: 1, warnings: 0 },
    "number-suffix": { errors: 1, warnings: 0 },
    template: { errors: 0, warnings: 1 },
  });
});
