import { cp, mkdir, readdir, rm, watch } from "node:fs/promises";
import { join } from "node:path";

export const BROWSERS = ["chrome", "firefox", "safari"] as const;
export type Browser = (typeof BROWSERS)[number];

const root = import.meta.dir;

/** Where `bun run build:<browser>` writes the unpacked extension. */
export const distDir = (browser: Browser): string => join(root, "dist", browser);

/**
 * Chrome resolves relative URLs in content-script CSS against the page, so stylesheets name
 * extension files by this absolute prefix. Firefox and Safari resolve them against the
 * stylesheet, and Firefox rejects the chrome-extension: scheme, so their builds drop the
 * prefix and leave the URLs relative to content.css.
 */
export const CHROME_EXT_URL = "chrome-extension://__MSG_@@extension_id__/";

const FIREFOX_ID = "polished-hacker-news@jackchu.com";

/**
 * The oldest Safari the extension supports: `scrollbar-width` arrived in 18.2. Every Safari
 * before 27.3 lacks typed attr() and takes attrFallback() below.
 */
export const SAFARI_MIN_VERSION = "18.2";

/** src/manifest.json is written for Chrome; the other browsers get their own keys on top. */
export function manifestFor(browser: Browser, base: Record<string, unknown>): Record<string, unknown> {
  if (browser === "chrome") return base;
  const { minimum_chrome_version: _, ...rest } = base;
  if (browser === "safari") return { ...rest, browser_specific_settings: { safari: { strict_min_version: SAFARI_MIN_VERSION } } };
  return {
    ...rest,
    browser_specific_settings: {
      gecko: { id: FIREFOX_ID, strict_min_version: "140.0", data_collection_permissions: { required: ["none"] } },
      gecko_android: { strict_min_version: "142.0" },
    },
  };
}

/** The browser named by `--browser`, or undefined when there is none. */
export function browserArg(argv: string[]): Browser | undefined {
  const at = argv.findIndex((arg) => arg === "--browser" || arg.startsWith("--browser="));
  if (at === -1) return undefined;
  const value = argv[at]!.includes("=") ? argv[at]!.slice("--browser=".length) : argv[at + 1];
  if (!BROWSERS.includes(value as Browser)) throw new Error(`--browser must be one of ${BROWSERS.join(", ")}, not ${value}`);
  return value as Browser;
}

/** Comment depths the typed-attr() fallback spells out; deeper replies render at this depth. */
export const FALLBACK_MAX_DEPTH = 32;

/**
 * HN's username colours that the typed-attr() fallback knows by value. Natively the hue is read
 * from the font's color attribute (20-base.css), so any colour works; without typed attr() only
 * these keep their signal, and others take the surrounding text colour.
 */
const USERNAME_COLOURS = ["#3c963c"];

/**
 * Browsers without typed attr() (Firefox before 155, Safari before 27.3) keep the attr()
 * declarations in 50-comments.css and 20-base.css as unresolvable values, which would leave
 * threads flat. This block sets the same values from attribute selectors instead, so the page
 * still lays out in one pass. `force` drops the @supports guard so Chromium can test it.
 */
export function attrFallback(force = false): string {
  const depths = Array.from({ length: FALLBACK_MAX_DEPTH + 1 }, (_, depth) => depth);
  const rules = [
    "& tr.comtr td.ind { --phn-depth: 0; }",
    `& tr.comtr td.ind[indent] { --phn-depth: ${FALLBACK_MAX_DEPTH}; }`,
    ...depths.map((depth) => `& tr.comtr td.ind[indent="${depth}"] { --phn-depth: ${depth}; }`),
    ...USERNAME_COLOURS.map(
      (colour) => `& a[href^="user?id="] font[color="${colour}" i] { color: oklch(from ${colour} var(--phn-signal-l) var(--phn-signal-c) h); }`,
    ),
  ].map((rule) => `    ${rule}`);
  const body = `  html.phn {\n${rules.join("\n")}\n  }`;
  return force ? `/* typed attr() fallback, forced */\n${body.replace(/^  /gm, "")}` : `@supports not (x: attr(x type(*))) {\n${body}\n}`;
}

const fontPackages = ["@fontsource-variable/inter", "@fontsource-variable/source-serif-4"];
/** The "opsz" files carry both the weight and optical-size axes, which font-optical-sizing needs. */
const fontSheets = ["opsz.css", "opsz-italic.css"];
const fontSubsets = /-(latin|latin-ext)-opsz-/;

/** Icons used from CSS, as mask images. Lucide, ISC licence. */
const cssIcons: Record<string, { file: string; filled?: boolean }> = {
  up: { file: "triangle" },
  "up-fill": { file: "triangle", filled: true },
  reply: { file: "message-circle" },
  logout: { file: "log-out" },
  clear: { file: "x" },
  more: { file: "ellipsis" },
};

async function fontFaces(out: string): Promise<string> {
  await mkdir(join(out, "fonts"), { recursive: true });
  const faces: string[] = [];
  for (const pkg of fontPackages) {
    const dir = join(root, "node_modules", pkg);
    for (const sheet of fontSheets) {
      const css = await Bun.file(join(dir, sheet)).text();
      for (const face of css.match(/@font-face\s*{[^}]*}/g) ?? []) {
        const file = face.match(/url\(\.\/files\/([^)]+\.woff2)\)/)?.[1];
        if (!file || !fontSubsets.test(file)) continue;
        await cp(join(dir, "files", file), join(out, "fonts", file));
        faces.push(face.replace(/url\(\.\/files\//, `url(${CHROME_EXT_URL}fonts/`));
      }
    }
  }
  return faces.join("\n");
}

/** HN's Content-Security-Policy allows no data: images, so the mask icons are files in the package. */
async function iconVariables(out: string): Promise<string> {
  await mkdir(join(out, "ui"), { recursive: true });
  const lines = await Promise.all(
    Object.entries(cssIcons).map(async ([name, { file, filled }]) => {
      const path = join(root, "node_modules/lucide-static/icons", `${file}.svg`);
      let svg = (await Bun.file(path).text()).replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ").trim();
      if (filled) svg = svg.replace('fill="none"', 'fill="black"');
      await Bun.write(join(out, "ui", `${name}.svg`), svg);
      return `  --phn-i-${name}: url("${CHROME_EXT_URL}ui/${name}.svg");`;
    }),
  );
  return `html.phn {\n${lines.join("\n")}\n}`;
}

async function styles(out: string, browser: Browser, forceAttrFallback: boolean): Promise<void> {
  const dir = join(root, "src/styles");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".css")).sort();
  const sheets = await Promise.all(files.map((f) => Bun.file(join(dir, f)).text()));
  const css = [await fontFaces(out), await iconVariables(out), ...sheets, attrFallback(forceAttrFallback)].join("\n\n");
  await Bun.write(join(out, "content.css"), browser === "chrome" ? css : css.replaceAll(CHROME_EXT_URL, ""));
}

async function scripts(out: string): Promise<void> {
  const result = await Bun.build({
    entrypoints: [join(root, "src/early.ts"), join(root, "src/content.ts")],
    outdir: out,
    target: "browser",
    format: "iife",
    minify: false,
  });
  if (!result.success) throw new AggregateError(result.logs, "Script build failed");
}

async function build(browser: Browser, forceAttrFallback: boolean): Promise<void> {
  const out = distDir(browser);
  await mkdir(out, { recursive: true });
  const source = await Bun.file(join(root, "src/manifest.json")).text();
  const manifest = browser === "chrome" ? source : `${JSON.stringify(manifestFor(browser, JSON.parse(source)), null, 2)}\n`;
  await Promise.all([
    styles(out, browser, forceAttrFallback),
    scripts(out),
    Bun.write(join(out, "manifest.json"), manifest),
    cp(join(root, "src/assets/icons"), join(out, "icons"), { recursive: true }),
    cp(join(root, "LICENSE"), join(out, "LICENSE")),
    cp(join(root, "THIRD_PARTY_NOTICES.md"), join(out, "THIRD_PARTY_NOTICES.md")),
  ]);
  console.log(`Built ${out}`);
}

if (import.meta.main) {
  /** `--browser <name>` builds that browser only; without it, every browser is built. */
  const only = browserArg(process.argv);
  const browsers = only ? [only] : BROWSERS;
  /** --attr-fallback applies the typed-attr() fallback unconditionally, to check it in Chromium. */
  const forceAttrFallback = process.argv.includes("--attr-fallback");
  const buildAll = () => Promise.all(browsers.map((browser) => build(browser, forceAttrFallback)));
  await Promise.all(browsers.map((browser) => rm(distDir(browser), { recursive: true, force: true })));
  await buildAll();
  if (process.argv.includes("--watch")) {
    for await (const _ of watch(join(root, "src"), { recursive: true })) {
      await buildAll().catch((error) => console.error(error));
    }
  }
}
