/**
 * Talks to Hunspell through its command-line pipe mode.
 *
 * Every word goes on its own line, prefixed with "^" so Hunspell never reads it as a command. In both
 * modes used here Hunspell answers each input line with one or more result lines and an empty line, so
 * each answer can be tied to the word that was asked:
 *
 * - "-a" (spell check): a word is rejected when any of its result lines is a miss ("&" with
 *   suggestions, "#" without);
 * - "-m" (morphology): each result line is one analysis, "word  st:stem po:part is:inflection ...";
 *   an unknown word gets a line with the word alone.
 */
import { spawn } from "node:child_process";

export type HunspellResult = { rejected: Set<string>; version: string };

/** One analysis of a word: its fields, such as { st: ["lát"], po: ["vrb"], is: ["PRES_INDIC_DEF_SG_2"] }. */
export type Analysis = Record<string, string[]>;

async function pipe(
  words: Iterable<string>,
  dictionary: string,
  mode: "-a" | "-m",
): Promise<{ unique: string[]; blocks: string[][]; banner: string }> {
  const unique = [...new Set(words)].filter((word) => word !== "" && !/[\r\n]/.test(word));
  const child = spawn("hunspell", ["-i", "UTF-8", "-d", dictionary, mode], { stdio: ["pipe", "pipe", "pipe"] });
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
  child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
  const exited = new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? -1));
  });
  child.stdin.end(unique.map((word) => `^${word}\n`).join(""));
  const code = await exited;
  if (code !== 0) {
    throw new Error(`hunspell exited with ${code}: ${Buffer.concat(stderr).toString("utf8").trim()}`);
  }

  const lines = Buffer.concat(stdout).toString("utf8").split("\n");
  // Only "-a" prints a banner with the version.
  const banner = mode === "-a" ? (lines.shift() ?? "") : "";
  const blocks: string[][] = [];
  let block: string[] = [];
  for (const line of lines) {
    if (blocks.length >= unique.length) break;
    if (line === "") {
      blocks.push(block);
      block = [];
    } else {
      block.push(line);
    }
  }
  if (blocks.length !== unique.length) {
    throw new Error(`hunspell answered ${blocks.length} of ${unique.length} words`);
  }
  return { unique, blocks, banner };
}

/** The words a dictionary rejects, and the Hunspell version. */
export async function hunspellRejects(words: Iterable<string>, dictionary: string): Promise<HunspellResult> {
  const { unique, blocks, banner } = await pipe(words, dictionary, "-a");
  const rejected = new Set<string>();
  blocks.forEach((block, i) => {
    if (block.some((line) => line.startsWith("&") || line.startsWith("#"))) rejected.add(unique[i] as string);
  });
  const version = /Hunspell [\d.]+/.exec(banner)?.[0] ?? banner;
  return { rejected, version };
}

/** Every analysis of every word; an unknown word gets an empty list. */
export async function hunspellAnalyse(words: Iterable<string>, dictionary: string): Promise<Map<string, Analysis[]>> {
  const { unique, blocks } = await pipe(words, dictionary, "-m");
  const analyses = new Map<string, Analysis[]>();
  blocks.forEach((block, i) => {
    const parsed: Analysis[] = [];
    for (const line of block) {
      const fields = line.split(/\s+/).slice(1);
      if (fields.length === 0) continue; // unknown word: the word alone
      const analysis: Analysis = {};
      for (const field of fields) {
        const colon = field.indexOf(":");
        if (colon <= 0) continue;
        const key = field.slice(0, colon);
        (analysis[key] ??= []).push(field.slice(colon + 1));
      }
      parsed.push(analysis);
    }
    analyses.set(unique[i] as string, parsed);
  });
  return analyses;
}
