/**
 * Checks Hungarian text from files or standard input.
 *
 *   npm run check -- answer.txt other.txt
 *   echo "Tudom hogy 3-al több." | npm run check
 *   npm run check -- --json --address magáz answer.txt
 *
 * Each file is one text. Every finding is printed as file:line:column, severity, rule, the text it
 * covers, the reason and, where there is one, a better form; then a line of counts per text.
 */
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { Address } from "./address.ts";
import { checkTexts } from "./check.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    json: { type: "boolean", default: false },
    address: { type: "string", default: "tegez" },
  },
});
if (values.address !== "tegez" && values.address !== "magáz") {
  console.error(`--address must be "tegez" or "magáz", not "${values.address}"`);
  process.exit(2);
}

async function stdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

const names = positionals.length > 0 ? positionals : ["-"];
const texts = await Promise.all(names.map((name) => (name === "-" ? stdin() : readFile(name, "utf8"))));
const { reports, hunspell } = await checkTexts(texts, { address: values.address as Address });

if (values.json) {
  console.log(JSON.stringify({ hunspell, texts: names.map((name, i) => ({ name, ...reports[i] })) }, null, 2));
} else {
  names.forEach((name, i) => {
    const text = texts[i] as string;
    const report = reports[i]!;
    for (const f of report.findings) {
      const before = text.slice(0, f.start).split("\n");
      const line = before.length;
      const column = (before.at(-1)?.length ?? 0) + 1;
      const better = f.suggestion ? ` → ${f.suggestion}` : "";
      console.log(`${name}:${line}:${column}  ${f.severity} ${f.rule}  „${f.text}”  ${f.message}${better}`);
    }
    console.log(
      `${name}: ${report.tokens} szó, ${report.errors} hiba (${report.errorsPerThousand} ezer szóra), ${report.warnings} figyelmeztetés`,
    );
  });
  process.exitCode = reports.some((r) => r.errors > 0) ? 1 : 0;
}
