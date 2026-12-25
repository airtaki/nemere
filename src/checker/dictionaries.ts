/**
 * Fetches the pinned Hunspell dictionaries and verifies every file against its git blob hash.
 *
 * The files come from the LibreOffice dictionaries repository at a fixed commit. A file is kept only
 * if its git blob hash matches the one pinned in dictionaries.json, so the result does not depend on
 * trusting the first download. Each dictionary gets a source.json with the commit, the licence and
 * the sha256 of its files. Run again to re-verify; verified dictionaries are skipped.
 *
 *   node src/checker/dictionaries.ts
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";

type PinnedFile = { path: string; gitBlob: string; size: number };
type PinnedDictionary = { id: string; name: string; license: string; files: PinnedFile[] };
type Manifest = { source: string; commit: string; dictionaries: PinnedDictionary[] };

export const DICTIONARIES_DIR = join(homedir(), "data", "nemere", "tools", "hunspell");

const manifest: Manifest = JSON.parse(
  await readFile(new URL("./dictionaries.json", import.meta.url), "utf8"),
);

/** The path Hunspell's -d option takes for a dictionary id, without the .aff/.dic suffix. */
export function dictionaryPath(id: string): string {
  return join(DICTIONARIES_DIR, id, id);
}

function gitBlobHash(data: Buffer): string {
  return createHash("sha1").update(`blob ${data.length}\0`).update(data).digest("hex");
}

function sha256(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

async function isVerified(dictionary: PinnedDictionary): Promise<boolean> {
  try {
    const source = JSON.parse(await readFile(join(DICTIONARIES_DIR, dictionary.id, "source.json"), "utf8"));
    if (source.commit !== manifest.commit) return false;
    for (const file of dictionary.files) {
      const data = await readFile(join(DICTIONARIES_DIR, dictionary.id, basename(file.path)));
      if (gitBlobHash(data) !== file.gitBlob) return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchDictionary(dictionary: PinnedDictionary): Promise<void> {
  const target = join(DICTIONARIES_DIR, dictionary.id);
  await mkdir(target, { recursive: true });
  const files: Record<string, { gitBlob: string; sha256: string; size: number }> = {};
  for (const file of dictionary.files) {
    const url = `https://raw.githubusercontent.com/LibreOffice/dictionaries/${manifest.commit}/${file.path}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    const blob = gitBlobHash(data);
    if (blob !== file.gitBlob || data.length !== file.size) {
      throw new Error(`${file.path}: git blob ${blob} (${data.length} bytes), expected ${file.gitBlob} (${file.size})`);
    }
    const name = basename(file.path);
    await writeFile(join(target, `${name}.part`), data);
    await rename(join(target, `${name}.part`), join(target, name));
    files[name] = { gitBlob: blob, sha256: sha256(data), size: data.length };
  }
  const source = {
    id: dictionary.id,
    name: dictionary.name,
    license: dictionary.license,
    repository: manifest.source,
    commit: manifest.commit,
    files,
    fetched: new Date().toISOString(),
  };
  await writeFile(join(target, "source.json"), `${JSON.stringify(source, null, 2)}\n`);
}

async function main(): Promise<void> {
  for (const dictionary of manifest.dictionaries) {
    if (await isVerified(dictionary)) {
      console.log(`${dictionary.id}: already verified`);
      continue;
    }
    await fetchDictionary(dictionary);
    console.log(`${dictionary.id}: fetched and verified`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
