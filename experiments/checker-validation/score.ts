/**
 * Scores the checker against the hand-marked error collection.
 *
 *   node experiments/checker-validation/score.ts results/BATCH
 *
 * Reads every model's outputs.jsonl in the batch and the batch's marks.jsonl, runs the checker on
 * every answer (the address rule only where the prompt is labelled "tegez"), and writes into the
 * batch folder:
 *
 * - checker.jsonl: the checker's findings per answer;
 * - score.md: how many marked errors the checker found, per error type and per model, and every
 *   checker finding that no marked error covers, for the developer to decide whether it is a false
 *   alarm or an error the marking missed.
 *
 * A marked error counts as found when a checker finding (error or warning) overlaps its span. A mark
 * is used only if the developer accepted it ("decision": "yes"); with --all, pending marks count too,
 * which gives the figure before the review.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkTexts } from "../../src/checker/check.ts";
import type { Finding } from "../../src/checker/finding.ts";

type Output = { id: string; category: string; address: "tegez" | "free"; prompt: string; text: string };
type Mark = {
  model: string;
  id: string;
  span: string;
  occurrence?: number; // which occurrence of span in the text, from 0; default 0
  type: string;
  correction: string;
  note?: string;
  by: string;
  decision: "pending" | "yes" | "no";
};

const { values, positionals } = parseArgs({ allowPositionals: true, options: { all: { type: "boolean", default: false } } });
const batch = resolve(positionals[0] ?? "");

const models = (await readdir(batch, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
type Answer = Output & { model: string; findings: Finding[] };
const answers: Answer[] = [];
for (const model of models) {
  const lines = (await readFile(join(batch, model, "outputs.jsonl"), "utf8")).split("\n").filter(Boolean);
  for (const line of lines) answers.push({ ...(JSON.parse(line) as Output), model, findings: [] });
}
for (const address of ["tegez", "free"] as const) {
  const group = answers.filter((a) => a.address === address);
  const { reports } = await checkTexts(group.map((a) => a.text));
  group.forEach((a, i) => {
    a.findings = (reports[i]?.findings ?? []).filter((f) => address === "tegez" || f.rule !== "address");
  });
}
await writeFile(
  join(batch, "checker.jsonl"),
  answers.map((a) => JSON.stringify({ model: a.model, id: a.id, findings: a.findings })).join("\n") + "\n",
);

const marks: Mark[] = (await readFile(join(batch, "marks.jsonl"), "utf8").catch(() => ""))
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line) as Mark);
const used = marks.filter((m) => m.decision === "yes" || (values.all && m.decision === "pending"));

type Located = Mark & { start: number; end: number; found: boolean };
const located: Located[] = [];
const problems: string[] = [];
for (const mark of used) {
  const answer = answers.find((a) => a.model === mark.model && a.id === mark.id);
  if (!answer) {
    problems.push(`no answer for ${mark.model} ${mark.id}`);
    continue;
  }
  let start = -1;
  for (let n = 0; n <= (mark.occurrence ?? 0); n += 1) start = answer.text.indexOf(mark.span, start + 1);
  if (start < 0) {
    problems.push(`span not found: ${mark.model} ${mark.id} „${mark.span}”`);
    continue;
  }
  const end = start + mark.span.length;
  const found = answer.findings.some((f) => f.start < end && f.end > start);
  located.push({ ...mark, start, end, found });
}

const pct = (a: number, b: number) => (b === 0 ? "–" : `${Math.round((a / b) * 100)}%`);
const lines: string[] = [
  `# Pontozás: ${batch.split("/").at(-1)}`,
  "",
  `Jelölések: ${marks.length}, ebből elfogadott ${marks.filter((m) => m.decision === "yes").length}, elvetett ${marks.filter((m) => m.decision === "no").length}, függő ${marks.filter((m) => m.decision === "pending").length}. ${values.all ? "A függő jelölések is számítanak (--all)." : "Csak az elfogadott jelölések számítanak."}`,
  "",
  "## Megtalált jelölt hibák, típusonként",
  "",
  "| Típus | Jelölt | Megtalált | Arány |",
  "|---|---|---|---|",
];
const types = [...new Set(located.map((m) => m.type))].sort();
for (const type of types) {
  const mine = located.filter((m) => m.type === type);
  const found = mine.filter((m) => m.found).length;
  lines.push(`| ${type} | ${mine.length} | ${found} | ${pct(found, mine.length)} |`);
}
const foundAll = located.filter((m) => m.found).length;
lines.push(`| **összesen** | ${located.length} | ${foundAll} | ${pct(foundAll, located.length)} |`, "");

lines.push("## Modellenként", "", "| Modell | Szó | Jelölt hiba | Megtalált | Ellenőrző: hiba | Ellenőrző: figyelmeztetés | Pár nélküli jelzés |", "|---|---|---|---|---|---|---|");
const unpaired: { a: Answer; f: Finding }[] = [];
for (const model of models) {
  const mine = answers.filter((a) => a.model === model);
  const words = mine.reduce((sum, a) => sum + (a.text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0), 0);
  const marked = located.filter((m) => m.model === model);
  const findings = mine.flatMap((a) => a.findings.map((f) => ({ a, f })));
  const alone = findings.filter(
    ({ a, f }) => !located.some((m) => m.model === a.model && m.id === a.id && f.start < m.end && f.end > m.start),
  );
  unpaired.push(...alone);
  lines.push(
    `| ${model} | ${words} | ${marked.length} | ${marked.filter((m) => m.found).length} | ${findings.filter(({ f }) => f.severity === "error").length} | ${findings.filter(({ f }) => f.severity === "warning").length} | ${alone.length} |`,
  );
}
lines.push("", "## Meg nem talált jelölt hibák", "");
for (const m of located.filter((x) => !x.found)) lines.push(`- ${m.model} ${m.id} ${m.type}: „${m.span}” → „${m.correction}”${m.note ? ` (${m.note})` : ""}`);
lines.push("", "## Pár nélküli jelzések", "", "Téves jelzés, vagy a jelölésből kimaradt hiba: ezt a fejlesztő dönti el.", "");
for (const { a, f } of unpaired) {
  const context = a.text.slice(Math.max(0, f.start - 40), f.end + 30).replaceAll("\n", " ⏎ ");
  lines.push(`- ${a.model} ${a.id} ${f.severity} ${f.rule}: „${f.text}” — …${context}…`);
}
if (problems.length > 0) lines.push("", "## Hibás jelölések", "", ...problems.map((p) => `- ${p}`));
await writeFile(join(batch, "score.md"), `${lines.join("\n")}\n`);
console.log(lines.slice(0, 40).join("\n"));
