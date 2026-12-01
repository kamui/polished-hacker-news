/**
 * Writes everything a release needs to release/: the Chrome, Firefox and Safari zips named for
 * the version, the store images, and notes.md taken from that version's CHANGELOG section. Run
 * after the version bump is committed. It builds each zip itself, and refuses to package with
 * a Bun other than the one package.json pins, mismatched versions, a version the changelog
 * doesn't describe, a comparison link that doesn't end at the version's tag, uncommitted
 * changes, or a Firefox build that comes out differently a second time.
 */
import { copyFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { type Browser, SAFARI_MIN_VERSION } from "../build";
import { distFiles, zipFiles } from "./zip";

const root = join(import.meta.dir, "..");
const out = join(root, "release");
const storeImages = ["store-icon-128.png", "promo-small-440x280.png"];

function fail(message: string): never {
  console.error(`package: ${message}`);
  process.exit(1);
}

async function run(...cmd: string[]): Promise<string> {
  const proc = Bun.spawn(cmd, { cwd: root, stdout: "pipe", stderr: "inherit" });
  const text = await new Response(proc.stdout).text();
  if ((await proc.exited) !== 0) fail(`${cmd.join(" ")} failed`);
  return text.trim();
}

const { name, version, packageManager } = await Bun.file(join(root, "package.json")).json();
// addons.mozilla.org rebuilds the Firefox zip with the pinned Bun, and another Bun's bundler can
// write different code.
const pinnedBun = String(packageManager).replace(/^bun@/, "");
if (Bun.version !== pinnedBun) fail(`package.json pins Bun ${pinnedBun} in packageManager, but this is Bun ${Bun.version}`);
const manifest = await Bun.file(join(root, "src/manifest.json")).json();
if (manifest.version !== version) fail(`package.json is ${version} but src/manifest.json is ${manifest.version}`);

const changelog = await Bun.file(join(root, "CHANGELOG.md")).text();
const section = changelog.split(/^## /m).find((part) => part.startsWith(`${version} (`));
if (!section) fail(`CHANGELOG.md has no "## ${version} (date)" section`);
const body = section.split("\n").slice(1);
const compare = body.find((line) => line.startsWith("[Changes since"));
if (compare && !compare.endsWith(`...v${version})`)) fail(`CHANGELOG.md's ${version} comparison link must end at v${version}: ${compare}`);
const changes = body
  .filter((line) => !line.startsWith("[Release](") && line !== compare)
  .join("\n")
  .trim();

if (await run("git", "status", "--porcelain")) fail("commit or stash your changes first, so the zip matches a commit");
const commit = await run("git", "rev-parse", "--short", "HEAD");

/** Builds dist/<browser>/ from scratch and reads back what it wrote. */
async function build(browser: Browser): Promise<Map<string, Uint8Array>> {
  await run(process.execPath, "run", "build.ts", "--browser", browser);
  return distFiles(browser);
}

const chrome = await build("chrome");
const safari = await build("safari");
const firefox = await build("firefox");
// Firefox's reviewers must be able to rebuild the zip byte for byte, so a build that varies
// from one run to the next can't be released.
const rebuilt = await build("firefox");
const paths = new Set([...firefox.keys(), ...rebuilt.keys()]);
const differing = [...paths].filter((path) => !Bun.deepEquals(firefox.get(path), rebuilt.get(path))).sort();
if (differing.length) fail(`building Firefox twice gave different files: ${differing.join(", ")}`);

await rm(out, { recursive: true, force: true });
await mkdir(out);

const zips: [string, Map<string, Uint8Array>][] = [
  [`${name}-${version}.zip`, chrome],
  [`${name}-${version}-firefox.zip`, firefox],
  [`${name}-${version}-safari.zip`, safari],
];
for (const [file, files] of zips) {
  const zip = zipFiles(files);
  const packed = unzipSync(zip, { filter: (entry) => entry.name === "manifest.json" });
  const packedVersion = JSON.parse(new TextDecoder().decode(packed["manifest.json"])).version;
  if (packedVersion !== version) fail(`${file}'s manifest says ${packedVersion}, expected ${version}`);
  await Bun.write(join(out, file), zip);
}

for (const image of storeImages) await copyFile(join(root, "store", image), join(out, image));

await Bun.write(
  join(out, "notes.md"),
  `${changes}
${compare ? `\n${compare}\n` : ""}
${storeImages.map((image) => `\`${image}\``).join(" and ")} are the images for the store listing; they are not needed to use the extension.

**Install.** Get it from the [Chrome Web Store](https://chromewebstore.google.com/detail/polished-hacker-news/cnpddmnegjilglmonidfbjflhfhahepg). To load this version by hand instead, download \`${name}-${version}.zip\`, unzip it, open \`chrome://extensions\` (or \`edge://extensions\`), turn on Developer mode, choose **Load unpacked** and select the unzipped folder.

**Firefox.** \`${name}-${version}-firefox.zip\` is for Firefox 140 or later. To try it, open \`about:debugging#/runtime/this-firefox\`, choose **Load Temporary Add-on** and select the zip. Firefox removes it when it restarts, since only add-ons signed by addons.mozilla.org stay installed. [BUILDING.md](https://github.com/kamui/polished-hacker-news/blob/v${version}/BUILDING.md) explains how to rebuild it from this release's source code.

**Safari.** \`${name}-${version}-safari.zip\` is for Safari ${SAFARI_MIN_VERSION} or later. Safari installs extensions from apps, and this zip is what App Store Connect's Safari Web Extension Packager turns into the Mac and iPhone apps.
`,
);

console.log(`Packaged ${version} from ${commit} in release/:`);
for (const [file, files] of zips) console.log(`  ${file} (${files.size} files)`);
for (const file of [...storeImages, "notes.md"]) console.log(`  ${file}`);
