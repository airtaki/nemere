import assert from "node:assert/strict";
import { test } from "node:test";
import { mask, tokenize } from "./tokenize.ts";

const kinds = (text: string) => tokenize(text).map((t) => `${t.text}:${t.kind}`);

test("words, names and sentence starts", () => {
  assert.deepEqual(kinds("Holnap Szegeden esik. Péter otthon marad"), [
    "Holnap:word",
    "Szegeden:name",
    "esik:word",
    "Péter:word",
    "otthon:word",
    "marad:word",
  ]);
  const [first] = tokenize("Holnap esik");
  assert.equal(first?.sentenceStart, true);
});

test("a new line, a list marker or an opening quote starts a sentence", () => {
  assert.deepEqual(kinds("ez\nHolnap\n- Alma\n„Szia"), ["ez:word", "Holnap:word", "Alma:word", "Szia:word"]);
});

test("numbers, acronyms and hyphenated words", () => {
  assert.deepEqual(kinds("a 19-cel és az MI meg a Kossuth-díj, e-mail"), [
    "a:word",
    "19-cel:number",
    "és:word",
    "az:word",
    "MI:acronym",
    "meg:word",
    "a:word",
    "Kossuth-díj:name",
    "e-mail:word",
  ]);
});

test("code, URLs and e-mail addresses are masked with their offsets kept", () => {
  const text = "lásd https://example.com/a-b és `foo_bar` vagy x@y.hu itt";
  assert.equal(mask(text).length, text.length);
  assert.deepEqual(
    tokenize(text).map((t) => t.text),
    ["lásd", "és", "vagy", "itt"],
  );
  const last = tokenize(text).at(-1);
  assert.equal(text.slice(last?.start, last?.end), "itt");
});

test("tags and model special tokens are masked", () => {
  assert.deepEqual(
    tokenize("inkább<audio|> pihenni <|im_end|> és <tool_call>").map((t) => t.text),
    ["inkább", "pihenni", "és"],
  );
});
