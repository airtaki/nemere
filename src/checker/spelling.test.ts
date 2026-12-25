import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { dictionaryPath } from "./dictionaries.ts";
import { checkSpelling } from "./spelling.ts";

const dictionary = dictionaryPath("hu_HU");
const ready = existsSync(`${dictionary}.dic`);

test("Hunspell rejects invented words and keeps real ones", { skip: !ready && "run npm run dictionaries first" }, async () => {
  const { reports, hunspell } = await checkSpelling(
    ["Látogatanék egy ívűzött színkerekken.", "Holnap Szegeden esni fog, vigyél esernyőt!"],
    dictionary,
  );
  assert.match(hunspell, /^Hunspell \d/);
  assert.deepEqual(
    reports[0]?.rejected.map((f) => f.word),
    ["Látogatanék", "ívűzött", "színkerekken"],
  );
  assert.equal(reports[0]?.rejected[0]?.sentenceStart, true);
  assert.deepEqual(reports[1]?.rejected, []);
  assert.deepEqual(reports[1]?.skippedNames, ["Szegeden"]);
});

test("the same word in many texts is asked once and found in each", { skip: !ready && "run npm run dictionaries first" }, async () => {
  const { reports } = await checkSpelling(["relaxnárok", "a relaxnárok itt", ""], dictionary);
  assert.equal(reports[0]?.rejected.length, 1);
  assert.equal(reports[1]?.rejected[0]?.start, 2);
  assert.equal(reports[2]?.tokens, 0);
  assert.equal(reports[2]?.perThousand, 0);
});
