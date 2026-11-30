/**
 * Layout check in Firefox. Serves live Hacker News pages through scripts/preview.ts with the
 * Firefox build's CSS and JS, then checks thread indentation, sideways overflow, collapsing,
 * and that fonts and icon masks resolve, at desktop width and at phone width with touch.
 * The phone pass stands in for Firefox for Android, which Playwright can't drive.
 *
 *   bun run check:firefox                    Playwright's Firefox
 *   bun run check:firefox --attr-fallback    forces the typed-attr() fallback (build.ts)
 *   FIREFOX_PATH=/path/to/firefox bun run check:firefox
 *                                            a stock Firefox, such as an ESR, over WebDriver BiDi
 *
 * Pages are fetched signed out, and every request that isn't a GET is aborted, as in
 * check-live.ts. Exit codes match check-live.ts: 0 all good, or Hacker News could not be
 * reached (reported as a warning); 1 a check failed.
 */
import { type Subprocess, spawn } from "bun";
import { type Browser, type BrowserContext, type Locator, type Page, firefox } from "playwright-core";

const forceFallback = process.argv.includes("--attr-fallback");
const failures: string[] = [];
const passes: string[] = [];

class Unreachable extends Error {}

function check(name: string, ok: boolean, detail = ""): void {
  (ok ? passes : failures).push(detail ? `${name} (${detail})` : name);
}

function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  probe.stop(true);
  return port;
}

/** Starts the preview on the Firefox build and resolves once both the server and the build are up. */
async function startPreview(port: number): Promise<Subprocess<"ignore", "pipe", "inherit">> {
  const args = ["bun", "run", `${import.meta.dir}/preview.ts`, "--browser", "firefox", ...(forceFallback ? ["--attr-fallback"] : [])];
  const preview = spawn(args, { env: { ...process.env, PORT: String(port), HN_COOKIE: "" }, stdout: "pipe", stderr: "inherit" });
  // Bun leaves spawned processes running when the script exits, even on an error.
  process.on("exit", () => preview.kill());
  const seen = { built: false, running: false };
  const decoder = new TextDecoder();
  const reader = preview.stdout.getReader();
  const deadline = Date.now() + 60_000;
  while (!(seen.built && seen.running)) {
    if (Date.now() > deadline) throw new Error("The preview did not start within a minute");
    const { done, value } = await reader.read();
    if (done) throw new Error("The preview exited before it started");
    const text = decoder.decode(value);
    seen.built ||= text.includes("Built ");
    seen.running ||= text.includes("Preview running");
  }
  reader.releaseLock();
  return preview;
}

/** HN rate-limits rapid page loads, which reach the preview as a 502; a load is retried after a growing pause. */
async function open(page: Page, base: string, path: string): Promise<void> {
  let problem = "";
  for (const pause of [0, 30_000, 90_000]) {
    await page.waitForTimeout(pause);
    const response = await page.goto(base + path, { waitUntil: "load", timeout: 45_000 }).catch(() => null);
    if (response?.ok()) {
      await page.evaluate(() => document.fonts.ready);
      return;
    }
    problem = `${path}: HTTP ${response?.status() ?? "no response"}`;
  }
  throw new Unreachable(problem);
}

interface Pass {
  name: string;
  phone: boolean;
  /** Taps with touch events. Playwright 1.65 implements tap() only on its own Firefox build, not over WebDriver BiDi. */
  touch: boolean;
}

const press = (pass: Pass, target: Locator, options?: { position: { x: number; y: number } }) =>
  pass.touch ? target.tap(options) : target.click(options);

async function frontPage(page: Page, base: string, pass: Pass): Promise<{ story?: string; author?: string }> {
  await open(page, base, "news");
  const info = await page.evaluate(() => {
    const arrow = document.querySelector<HTMLElement>('tr.athing.submission a[id^="up_"] .votearrow');
    const mask = arrow ? getComputedStyle(arrow).maskImage : "";
    return {
      applied: document.documentElement.classList.contains("phn"),
      stories: document.querySelectorAll("tr.athing.submission").length,
      overflow: document.documentElement.scrollWidth > innerWidth,
      mask: mask.match(/url\("?([^")]+)"?\)/)?.[1] ?? mask,
      fonts: [...document.fonts].filter((face) => face.status === "loaded").map((face) => face.family),
      typedAttr: CSS.supports("x: attr(x type(*))"),
      story: [...document.querySelectorAll<HTMLAnchorElement>('.subline > a[href^="item?id="]')]
        .map((a) => ({ href: a.getAttribute("href") ?? "", n: Number(a.textContent?.replace(/\u00a0/g, " ").match(/(\d+) comment/)?.[1] ?? 0) }))
        .filter((c) => c.n >= 20)
        .sort((a, b) => a.n - b.n)[0]?.href,
      author: document.querySelector('.subline > a[href^="user?id="]')?.getAttribute("href") ?? undefined,
    };
  });
  const iconLoads = info.mask.startsWith("http") ? await page.evaluate((url) => fetch(url).then((r) => r.ok, () => false), info.mask) : false;
  console.log(`${pass.name}: typed attr() ${info.typedAttr ? "supported" : "missing"}${forceFallback ? ", fallback forced" : ""}`);
  check(`${pass.name}: extension applied to the page`, info.applied);
  check(`${pass.name}: front page lists stories`, info.stories >= 25, `${info.stories} found`);
  check(`${pass.name}: no sideways overflow on lists`, !info.overflow);
  check(`${pass.name}: bundled fonts load`, info.fonts.some((family) => /Inter/.test(family)), info.fonts.join(", "));
  check(`${pass.name}: icon masks resolve to the extension's files`, iconLoads && /\/ui\/up\.svg$/.test(info.mask), info.mask);
  return { story: info.story, author: info.author };
}

async function storyPage(page: Page, base: string, pass: Pass, path: string): Promise<void> {
  await open(page, base, path);
  const info = await page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>("tr.athing.comtr")];
    const root = getComputedStyle(document.documentElement);
    const step = Number.parseFloat(root.getPropertyValue("--phn-step"));
    const deepStep = Number.parseFloat(root.getPropertyValue("--phn-deep-step"));
    // Same rule as check-live.ts: levels from 4 down step by --phn-deep-step, and 32 is the
    // deepest level the typed-attr() fallback spells out.
    const expectedWidth = (depth: number) => Math.min(depth, 4) * step + Math.max(Math.min(depth, 32) - 4, 0) * deepStep;
    const misdrawn = rows.filter((row) => {
      const cell = row.querySelector<HTMLElement>("td.ind");
      if (!cell || row.getClientRects().length === 0) return false;
      return Math.abs(cell.getBoundingClientRect().width - expectedWidth(Number(cell.getAttribute("indent")))) >= 1;
    });
    const nested = rows.find((row) => Number(row.querySelector("td.ind")?.getAttribute("indent")) >= 1);
    const indent = nested?.querySelector<HTMLElement>("td.ind");
    return {
      rows: rows.length,
      step,
      deepStep,
      nestedIndent: indent ? indent.getBoundingClientRect().width / Number(indent.getAttribute("indent")) : 0,
      misdrawn: misdrawn.length,
      deepest: Math.max(0, ...rows.map((row) => Number(row.querySelector("td.ind")?.getAttribute("indent")) || 0)),
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  check(`${pass.name}: comments found`, info.rows >= 5, `${info.rows} found`);
  check(`${pass.name}: replies indent by one rail step per level`, Math.abs(info.nestedIndent - info.step) < 1, `${info.nestedIndent}px vs ${info.step}px`);
  check(`${pass.name}: every comment's indent matches its depth`, info.misdrawn === 0, `${info.misdrawn} off, deepest ${info.deepest}`);
  if (pass.phone) check(`${pass.name}: deep replies step 8px`, info.deepStep === 8, `${info.deepStep}px`);
  check(`${pass.name}: no sideways overflow on threads`, !info.overflow);

  // The whole gutter collapses a comment; aim at its middle, level with the author.
  const first = page.locator("tr.athing.comtr").first();
  const toggle = first.locator("a.togg");
  const position = { x: info.step / 2, y: 20 };
  const hiddenBefore = await page.locator("tr.comtr.noshow").count();
  await press(pass, toggle, { position });
  check(`${pass.name}: collapsing a comment works`, await first.evaluate((row) => row.classList.contains("coll")));
  await press(pass, toggle, { position });
  check(
    `${pass.name}: expanding it again works`,
    (await first.evaluate((row) => !row.classList.contains("coll"))) && (await page.locator("tr.comtr.noshow").count()) === hiddenBefore,
  );

  await press(pass, page.locator(".phn-settings-btn"));
  const panel = await page.evaluate(() => {
    const box = document.querySelector(".phn-panel:not(.phn-search):not([hidden])")?.getBoundingClientRect();
    return box ? { left: box.left, right: box.right, width: document.documentElement.clientWidth } : undefined;
  });
  check(`${pass.name}: settings panel opens within the viewport`, !!panel && panel.left >= 0 && panel.right <= panel.width, JSON.stringify(panel));
  await page.keyboard.press("Escape");
}

async function otherPages(page: Page, base: string, pass: Pass, author: string | undefined): Promise<void> {
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  if (author) {
    await open(page, base, author);
    check(`${pass.name}: user page styled without sideways overflow`, (await page.locator("html.phn").count()) === 1 && (await noOverflow()));
  }
  await open(page, base, "login");
  check(`${pass.name}: login form shown without sideways overflow`, (await page.locator('body > form input[name="acct"]').count()) >= 1 && (await noOverflow()));
}

async function run(context: BrowserContext, base: string, pass: Pass): Promise<void> {
  // Nothing here may change anything on Hacker News: only GETs leave the browser.
  await context.route("**/*", (route) => (route.request().method() === "GET" ? route.continue() : route.abort()));
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  try {
    const { story, author } = await frontPage(page, base, pass);
    if (story) await storyPage(page, base, pass, story);
    else check(`${pass.name}: found a story with comments to open`, false);
    await otherPages(page, base, pass, author);
    check(`${pass.name}: no script errors on the page`, pageErrors.length === 0, pageErrors.join("; ").slice(0, 200));
  } finally {
    await context.close();
  }
}

const port = freePort();
const preview = await startPreview(port);
const executablePath = process.env.FIREFOX_PATH;
let browser: Browser | undefined;
let unreachable: string | undefined;
try {
  browser = await firefox.launch(executablePath ? { channel: "moz-firefox", executablePath } : {});
  const base = `http://localhost:${port}/`;
  await run(await browser.newContext({ viewport: { width: 1360, height: 900 } }), base, { name: "desktop", phone: false, touch: false });
  if (executablePath) console.log("phone: tapping with clicks, since Playwright can't send touch events over WebDriver BiDi");
  const phone = { name: "phone", phone: true, touch: !executablePath };
  await run(await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), base, phone);
} catch (error) {
  if (!(error instanceof Unreachable)) throw error;
  unreachable = error.message;
} finally {
  await browser?.close();
  preview.kill();
}

console.log(`${passes.length} checks passed in Firefox ${browser?.version()}${forceFallback ? " with the typed attr() fallback forced" : ""}`);
for (const failure of failures) console.log(`FAILED: ${failure}`);
if (unreachable) console.log(`::warning::Hacker News could not be reached, so the Firefox check is incomplete: ${unreachable}`);
process.exit(failures.length > 0 ? 1 : 0);
