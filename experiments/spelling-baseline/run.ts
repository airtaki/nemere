/**
 * Runs the spell check on the load probe's raw outputs and writes a results folder.
 *
 *   node experiments/spelling-baseline/run.ts
 *
 * Every probe run except the first trial run is read; each prose answer (case "chat") is one text. The
 * results folder gets run.json (inputs, Hunspell version, dictionary hashes), report.jsonl (one line
 * per text with its findings) and summary.md (per run: tokens, findings, rate, the rejected words).
 */
import { readFile, mkdir, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { DICTIONARIES_DIR, dictionaryPath } from "../../src/checker/dictionaries.ts";
import { checkSpelling } from "../../src/checker/spelling.ts";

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
    // Only the prose answers; the tool-call case's text is the raw call markup.
    if (output.case === "chat" && typeof output.text === "string" && output.text.trim()) {
      texts.push({ run, case: output.case, prompt: output.prompt, text: output.text });
    }
  }
}

const { reports, hunspell } = await checkSpelling(
  texts.map((t) => t.text),
  dictionaryPath("hu_HU"),
);

const stamp = new Date().toISOString().slice(0, 19).replace("T", "-").replaceAll(":", "");
const out = join(HERE, "results", stamp);
await mkdir(out, { recursive: true });
const dictionary = JSON.parse(await readFile(join(DICTIONARIES_DIR, "hu_HU", "source.json"), "utf8"));
await writeFile(
  join(out, "run.json"),
  `${JSON.stringify({ runs, texts: texts.length, hunspell, dictionary: { name: dictionary.name, commit: dictionary.commit, files: dictionary.files }, node: process.version }, null, 2)}\n`,
);
await writeFile(
  join(out, "report.jsonl"),
  texts.map((t, i) => JSON.stringify({ ...t, ...reports[i] })).join("\n") + "\n",
);

const lines = ["| Futás | Szöveg | Szó | Elutasított | Ezer szóra | Elutasított szavak |", "|---|---|---|---|---|---|"];
for (const run of runs) {
  const mine = texts.map((t, i) => ({ t, r: reports[i]! })).filter(({ t }) => t.run === run);
  const tokens = mine.reduce((sum, { r }) => sum + r.tokens, 0);
  const rejected = mine.flatMap(({ r }) => r.rejected.map((f) => (f.sentenceStart ? `${f.word}*` : f.word)));
  const rate = tokens === 0 ? 0 : Math.round((rejected.length / tokens) * 10000) / 10;
  lines.push(`| ${run} | ${mine.length} | ${tokens} | ${rejected.length} | ${rate} | ${rejected.join(", ")} |`);
}
const names = [...new Set(reports.flatMap((r) => r.skippedNames))].sort((a, b) => a.localeCompare(b, "hu"));
lines.push("", "A csillag mondat eleji, nagybetűs szót jelöl.", "", `Kihagyott, mondat belsejében nagybetűs szavak: ${names.join(", ")}`);
await writeFile(join(out, "summary.md"), `${lines.join("\n")}\n`);
console.log(`${out}\n${lines.join("\n")}`);
