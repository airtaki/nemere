/**
 * Runs the whole checker on the load probe's raw outputs and writes a results folder.
 *
 *   node experiments/checker-rules/run.ts
 *
 * The same texts as experiments/spelling-baseline: every probe run except the first trial run, each
 * prose answer (case "chat") one text. The results folder gets run.json (inputs, versions, dictionary
 * hashes, the phrase list's hash), report.jsonl (one line per text with its findings) and summary.md
 * (per run: counts by rule, then every finding with its sentence, for a reader to mark).
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { checkTexts } from "../../src/checker/check.ts";
import { DICTIONARIES_DIR } from "../../src/checker/dictionaries.ts";
import type { Rule } from "../../src/checker/finding.ts";

const HERE = import.meta.dirname;
const PROBE = join(HERE, "..", "load-probe", "results");
const SKIP = new Set(["2026-12-24-231251-qwen3.5-4b"]); // the first trial run of the probe itself

type Text = { run: string; case: string; prompt: string; text: string };

const runs = (await readdir(PROBE)).filter((name) => !SKIP.has(name)).sort();
const texts: Text[] = [];
for (const run of runs) {
  const lines = (await readFile(join(PROBE, run, "outputs.jsonl"), "utf8")).split("\n").filter(Boolean);
  for (const line of lines) {
    const output = JSON.parse(line);
    if (output.case === "chat" && typeof output.text === "string" && output.text.trim()) {
      texts.push({ run, case: output.case, prompt: output.prompt, text: output.text });
    }
  }
}

const { reports, hunspell } = await checkTexts(texts.map((t) => t.text));

const stamp = new Date().toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "");
const out = join(HERE, "results", stamp);
await mkdir(out, { recursive: true });
const dictionaries = Object.fromEntries(
  await Promise.all(
    ["hu_HU", "en_US"].map(async (id) => {
      const source = JSON.parse(await readFile(join(DICTIONARIES_DIR, id, "source.json"), "utf8"));
      return [id, { name: source.name, commit: source.commit, files: source.files }];
    }),
  ),
);
const phrases = await readFile(join(HERE, "..", "..", "src", "checker", "phrases.json"));
await writeFile(
  join(out, "run.json"),
  `${JSON.stringify(
    {
      runs,
      texts: texts.length,
      address: "tegez",
      hunspell,
      dictionaries,
      phrases: { sha256: createHash("sha256").update(phrases).digest("hex") },
      node: process.version,
    },
    null,
    2,
  )}\n`,
);
await writeFile(join(out, "report.jsonl"), texts.map((t, i) => JSON.stringify({ ...t, ...reports[i] })).join("\n") + "\n");

const RULES: Rule[] = [
  "nonword", "foreign", "foreign-suffix", "number-suffix", "punctuation", "bad-form", "calque", "template",
  "address", "markdown", "emoji", "url", "special-token", "symbol", "abbreviation",
];
const lines = [
  `| Futás | Szó | Hiba | Ezer szóra | Figyelmeztetés | ${RULES.join(" | ")} |`,
  `|---|---|---|---|---|${RULES.map(() => "---").join("|")}|`,
];
for (const run of runs) {
  const mine = texts.map((t, i) => ({ t, r: reports[i]! })).filter(({ t }) => t.run === run);
  const tokens = mine.reduce((sum, { r }) => sum + r.tokens, 0);
  const errors = mine.reduce((sum, { r }) => sum + r.errors, 0);
  const warnings = mine.reduce((sum, { r }) => sum + r.warnings, 0);
  const rate = tokens === 0 ? 0 : Math.round((errors / tokens) * 10000) / 10;
  const cells = RULES.map((rule) => {
    const e = mine.reduce((sum, { r }) => sum + (r.byRule[rule]?.errors ?? 0), 0);
    const w = mine.reduce((sum, { r }) => sum + (r.byRule[rule]?.warnings ?? 0), 0);
    return e + w === 0 ? "" : w === 0 ? `${e}` : `${e}+${w}f`;
  });
  lines.push(`| ${run} | ${tokens} | ${errors} | ${rate} | ${warnings} | ${cells.join(" | ")} |`);
}
lines.push("", "A cellákban a hibák száma, „+Nf”: N figyelmeztetés.", "");
for (const run of runs) {
  lines.push(`## ${run}`, "");
  texts.forEach((t, i) => {
    if (t.run !== run) return;
    for (const f of reports[i]!.findings) {
      const from = Math.max(0, t.text.lastIndexOf("\n", f.start) + 1, f.start - 60);
      const to = Math.min(t.text.length, f.end + 40);
      const context = t.text.slice(from, to).replaceAll("\n", " ⏎ ");
      lines.push(`- ${f.severity} ${f.rule} „${f.text}” — …${context}…`);
    }
  });
  lines.push("");
}
await writeFile(join(out, "summary.md"), `${lines.join("\n")}\n`);
console.log(out);
