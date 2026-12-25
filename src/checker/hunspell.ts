/**
 * Asks Hunspell, through its command-line pipe mode, which words a dictionary rejects.
 *
 * Every word goes on its own line, prefixed with "^" so Hunspell never reads it as a command. Pipe
 * mode answers each input line with one result line per word it found there and an empty line, so
 * each answer can be tied to the word that was asked. A word is rejected when any of its result lines
 * is a miss ("&" with suggestions, "#" without).
 */
import { spawn } from "node:child_process";

export type HunspellResult = { rejected: Set<string>; version: string };

export async function hunspellRejects(words: Iterable<string>, dictionary: string): Promise<HunspellResult> {
  const unique = [...new Set(words)].filter((word) => !/[\r\n]/.test(word));
  const child = spawn("hunspell", ["-i", "UTF-8", "-d", dictionary, "-a"], { stdio: ["pipe", "pipe", "pipe"] });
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
  const banner = lines.shift() ?? "";
  const version = /Hunspell [\d.]+/.exec(banner)?.[0] ?? banner;
  const rejected = new Set<string>();
  let index = 0;
  let missed = false;
  for (const line of lines) {
    if (index >= unique.length) break;
    if (line === "") {
      if (missed) rejected.add(unique[index] as string);
      index += 1;
      missed = false;
    } else if (line.startsWith("&") || line.startsWith("#")) {
      missed = true;
    }
  }
  if (index !== unique.length) {
    throw new Error(`hunspell answered ${index} of ${unique.length} words`);
  }
  return { rejected, version };
}
