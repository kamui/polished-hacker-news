/**
 * Builds dist/<browser>/ and packs it into the zip the browser's store accepts, without needing
 * a system zip tool. `bun run zip` packs the Chrome build, which the Chrome Web Store and Edge
 * Add-ons take; `bun run zip --browser firefox` packs Firefox's.
 */
import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { zipSync } from "fflate";
import { type Browser, browserArg, distDir } from "../build";

const root = join(import.meta.dir, "..");

/** Writes dist/<browser>/ to `out` and returns how many files went in. */
export async function zipDist(out: string, browser: Browser = "chrome"): Promise<number> {
  const dist = distDir(browser);
  const files: Record<string, Uint8Array> = {};
  for (const entry of await readdir(dist, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(dist, path)] = new Uint8Array(await Bun.file(path).arrayBuffer());
  }
  await Bun.write(out, zipSync(files, { level: 9 }));
  return Object.keys(files).length;
}

if (import.meta.main) {
  const browser = browserArg(process.argv);
  const build = Bun.spawn(["bun", "run", join(root, "build.ts"), "--browser", browser], { stdout: "inherit", stderr: "inherit" });
  if ((await build.exited) !== 0) process.exit(1);
  const { name } = await Bun.file(join(root, "package.json")).json();
  const out = join(root, browser === "chrome" ? `${name}.zip` : `${name}-${browser}.zip`);
  console.log(`Wrote ${out} (${await zipDist(out, browser)} files)`);
}
