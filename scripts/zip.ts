/**
 * Builds dist/<browser>/ and packs it into the zip the browser's store accepts, without needing
 * a system zip tool, writing it to dist/. `bun run zip` packs every browser's build;
 * `bun run zip:chrome`, `zip:firefox` and `zip:safari` pack one.
 *
 * The zip depends only on the files in it, so the same build always gives the same bytes:
 * entries go in path order, and every entry has the same timestamp.
 */
import { readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { zipSync } from "fflate";
import { BROWSERS, type Browser, browserArg, distDir } from "../build";

const root = join(import.meta.dir, "..");

/**
 * Zip entries store a local date and time with no zone, so this is built from local parts:
 * it encodes as 1980-01-01 00:00, the earliest time a zip can hold, in every time zone.
 */
const ENTRY_TIME = new Date(1980, 0, 1);

/** Reads dist/<browser>/ into a map of zip paths to contents. */
export async function distFiles(browser: Browser): Promise<Map<string, Uint8Array>> {
  const dist = distDir(browser);
  const files = new Map<string, Uint8Array>();
  for (const entry of await readdir(dist, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(relative(dist, path).split(sep).join("/"), new Uint8Array(await Bun.file(path).arrayBuffer()));
  }
  return files;
}

/** Packs files into a zip whose bytes depend only on the paths and contents, not their order or the clock. */
export function zipFiles(files: Map<string, Uint8Array>): Uint8Array {
  const sorted: Record<string, Uint8Array> = {};
  for (const path of [...files.keys()].sort()) sorted[path] = files.get(path)!;
  return zipSync(sorted, { level: 9, mtime: ENTRY_TIME });
}

/** Writes dist/<browser>/ to `out` and returns how many files went in. */
export async function zipDist(out: string, browser: Browser = "chrome"): Promise<number> {
  const files = await distFiles(browser);
  await Bun.write(out, zipFiles(files));
  return files.size;
}

if (import.meta.main) {
  const only = browserArg(process.argv);
  const build = Bun.spawn([process.execPath, "run", join(root, "build.ts"), ...(only ? ["--browser", only] : [])], { stdout: "inherit", stderr: "inherit" });
  if ((await build.exited) !== 0) process.exit(1);
  const { name } = await Bun.file(join(root, "package.json")).json();
  for (const browser of only ? [only] : BROWSERS) {
    const out = join(root, "dist", browser === "chrome" ? `${name}.zip` : `${name}-${browser}.zip`);
    console.log(`Wrote ${out} (${await zipDist(out, browser)} files)`);
  }
}
