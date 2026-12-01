/**
 * Layout check in Firefox or Safari's engine, WebKit. Serves live Hacker News pages through
 * scripts/preview.ts with that browser's build of the CSS and JS, then checks thread
 * indentation, sideways overflow, collapsing, and that fonts and icon masks resolve, at desktop
 * width and at phone width with touch. The phone pass stands in for Firefox for Android and
 * Safari on iPhone, which can't be driven from here.
 *
 *   bun run check:firefox                    Playwright's Firefox
 *   bun run check:safari                     Playwright's WebKit
 *   add --attr-fallback to either            forces the typed-attr() fallback (build.ts)
 *   FIREFOX_PATH=/path/to/firefox bun run check:firefox
 *                                            a stock Firefox, such as 140 ESR, over WebDriver BiDi
 *
 * Playwright only drives Firefox releases close to its own build (1.65 sends BiDi commands
 * that Firefox 140 rejects), so a stock Firefox is driven over WebDriver BiDi directly.
 * Playwright's WebKit is not Safari, and can't load a Safari extension, so it checks the CSS
 * and scripts through the preview; the extension itself is checked in Safari by hand.
 *
 * Pages are fetched signed out, and every request that isn't a GET is aborted, as in
 * check-live.ts. Exit codes match check-live.ts: 0 all good, or Hacker News could not be
 * reached (reported as a warning); 1 a check failed, or the browser or preview did.
 */
import { type Subprocess, spawn } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { firefox, webkit } from "playwright-core";
import { browserArg } from "../build";

const browser = browserArg(process.argv);
if (browser !== "firefox" && browser !== "safari") throw new Error("check-layout.ts checks --browser firefox or safari; check-live.ts covers Chrome");
const browserName = browser === "firefox" ? "Firefox" : "WebKit";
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
  if (port === undefined) throw new Error("Could not find a free port");
  return port;
}

/**
 * Reads a child's output until `done` returns true, then keeps draining it so the child never blocks on a full pipe.
 * Fails after a minute even if the child stays alive and silent.
 */
async function watchOutput(stream: ReadableStream<Uint8Array>, done: (text: string) => boolean, what: string): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let timer: Timer | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not start within a minute`)), 60_000);
  });
  let text = "";
  try {
    while (!done(text)) {
      const { done: ended, value } = await Promise.race([reader.read(), timeout]);
      if (ended) throw new Error(`${what} exited before it started`);
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    clearTimeout(timer);
  }
  void (async () => {
    while (!(await reader.read()).done);
  })();
}

/** Starts the preview on the browser's build and resolves once both the server and the build are up. */
async function startPreview(port: number): Promise<Subprocess<"ignore", "pipe", "inherit">> {
  const args = ["bun", "run", `${import.meta.dir}/preview.ts`, "--browser", browser, ...(forceFallback ? ["--attr-fallback"] : [])];
  const preview = spawn(args, { env: { ...process.env, PORT: String(port), HN_COOKIE: "" }, stdout: "pipe", stderr: "inherit" });
  // Bun leaves spawned processes running when the script exits, even on an error.
  process.on("exit", () => preview.kill());
  await watchOutput(preview.stdout, (text) => text.includes("Built ") && text.includes("Preview running"), "The preview");
  return preview;
}

interface Pass {
  name: string;
  phone: boolean;
  viewport: { width: number; height: number };
}

/** One browser tab, as the checks below see it, whichever way the browser is driven. */
interface Tab {
  /** Loads a URL and returns its HTTP status, or 0 when nothing came back. */
  goto(url: string): Promise<number>;
  /** Runs a function in the page; it and its argument and result must survive JSON. */
  evaluate<R, A = undefined>(fn: (arg: A) => R | Promise<R>, arg?: A): Promise<R>;
  /** Clicks the first element matching `selector`, or taps it on the phone pass, at `position` from its top left corner (its centre by default). */
  press(selector: string, position?: { x: number; y: number }): Promise<void>;
  escape(): Promise<void>;
  /** Uncaught script errors on the tab so far. */
  errors: string[];
  close(): Promise<void>;
}

interface Engine {
  version: string;
  open(pass: Pass): Promise<Tab>;
  close(): Promise<void>;
}

async function playwrightEngine(): Promise<Engine> {
  const engine = await (browser === "firefox" ? firefox : webkit).launch();
  return {
    version: engine.version(),
    async open(pass) {
      const context = await engine.newContext({ viewport: pass.viewport, hasTouch: pass.phone });
      // Nothing here may change anything on Hacker News: only GETs leave the browser.
      await context.route("**/*", (route) => (route.request().method() === "GET" ? route.continue() : route.abort()));
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(String(error)));
      return {
        errors,
        goto: async (url) => (await page.goto(url, { waitUntil: "load", timeout: 45_000 }).catch(() => null))?.status() ?? 0,
        evaluate: (fn, arg) => page.evaluate(fn as never, arg),
        async press(selector, position) {
          const target = page.locator(selector).first();
          await (pass.phone ? target.tap({ position }) : target.click({ position }));
        },
        escape: () => page.keyboard.press("Escape"),
        close: () => context.close(),
      };
    },
    close: () => engine.close(),
  };
}

/** WebDriver BiDi messages are untyped JSON. */
type Json = any;

/**
 * A stock Firefox driven over WebDriver BiDi (https://w3c.github.io/webdriver-bidi/) with the
 * commands Firefox 140 supports. Like the Playwright path, an intercept fails every request
 * that isn't a GET before it is sent; the preview it loads from also answers anything else
 * with a 405, and fetches Hacker News signed out.
 */
async function stockFirefox(executable: string): Promise<Engine> {
  const profile = await mkdtemp(join(tmpdir(), "phn-firefox-"));
  const child = spawn([executable, "--headless", "--remote-debugging-port=0", "--profile", profile], { stdout: "ignore", stderr: "pipe" });
  process.on("exit", () => child.kill());
  let endpoint = "";
  await watchOutput(child.stderr, (text) => !!(endpoint = text.match(/WebDriver BiDi listening on (ws:\/\/\S+)/)?.[1] ?? ""), "Firefox");

  const socket = new WebSocket(`${endpoint}/session`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error(`Could not connect to Firefox at ${endpoint}`));
  });
  let lastId = 0;
  const pending = new Map<number, { resolve: (result: Json) => void; reject: (error: Error) => void }>();
  const listeners = new Map<string, (params: Json) => void>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.type === "event") return listeners.get(message.method)?.(message.params);
    const call = pending.get(message.id);
    pending.delete(message.id);
    if (message.type === "error") call?.reject(new Error(`${message.error}: ${message.message}`));
    else call?.resolve(message.result);
  };
  const send = (method: string, params: Json = {}): Promise<Json> =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      pending.set(id, { resolve, reject: (error) => reject(new Error(`${method}: ${error.message}`)) });
      socket.send(JSON.stringify({ id, method, params }));
    });

  const { capabilities } = await send("session.new", { capabilities: {} });
  const errors = new Map<string, string[]>();
  listeners.set("log.entryAdded", (entry) => {
    // Firefox also logs the preview's live-reload stream closing as each page unloads; that isn't the extension's.
    if (entry.type !== "javascript" || entry.level !== "error" || entry.text.includes("/__preview/events")) return;
    errors.get(entry.source.context)?.push(entry.text);
  });
  listeners.set("network.beforeRequestSent", ({ isBlocked, request }) => {
    if (!isBlocked) return;
    const allowed = request.method === "GET";
    send(allowed ? "network.continueRequest" : "network.failRequest", { request: request.request }).catch(() => {});
  });
  await send("session.subscribe", { events: ["log.entryAdded", "network.beforeRequestSent"] });
  await send("network.addIntercept", { phases: ["beforeRequestSent"] });

  return {
    version: capabilities.browserVersion,
    async open(pass) {
      const { userContext } = await send("browser.createUserContext");
      const { context } = await send("browsingContext.create", { type: "tab", userContext });
      await send("browsingContext.setViewport", { context, viewport: pass.viewport });
      const tabErrors: string[] = [];
      errors.set(context, tabErrors);

      const evaluate = async <R, A>(fn: (arg: A) => R | Promise<R>, arg?: A): Promise<R> => {
        const response = await send("script.callFunction", {
          functionDeclaration: `async (json) => JSON.stringify(await (${fn})(JSON.parse(json)))`,
          arguments: [{ type: "string", value: JSON.stringify(arg ?? null) }],
          awaitPromise: true,
          target: { context },
        });
        if (response.type === "exception") throw new Error(`In the page: ${response.exceptionDetails.text}`);
        return response.result.type === "string" ? JSON.parse(response.result.value) : (undefined as R);
      };
      const perform = (actions: Json[]) => send("input.performActions", { context, actions });

      return {
        errors: tabErrors,
        async goto(url) {
          const loaded = await send("browsingContext.navigate", { context, url, wait: "complete" }).catch(() => null);
          if (!loaded) return 0;
          return evaluate(() => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.responseStatus ?? 0);
        },
        evaluate,
        async press(selector, position) {
          const point = await evaluate(
            ({ selector, position }) => {
              const target = document.querySelector(selector);
              if (!target) throw new Error(`Nothing matches ${selector}`);
              target.scrollIntoView({ block: "nearest" });
              const box = target.getBoundingClientRect();
              return { x: Math.round(box.left + (position?.x ?? box.width / 2)), y: Math.round(box.top + (position?.y ?? box.height / 2)) };
            },
            { selector, position },
          );
          await perform([
            {
              type: "pointer",
              id: pass.phone ? "finger" : "mouse",
              parameters: { pointerType: pass.phone ? "touch" : "mouse" },
              actions: [{ type: "pointerMove", origin: "viewport", ...point }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }],
            },
          ]);
        },
        async escape() {
          await perform([{ type: "key", id: "keyboard", actions: [{ type: "keyDown", value: "" }, { type: "keyUp", value: "" }] }]);
        },
        async close() {
          errors.delete(context);
          await send("browsingContext.close", { context });
          await send("browser.removeUserContext", { userContext });
        },
      };
    },
    async close() {
      await send("session.end").catch(() => {});
      socket.close();
      child.kill();
      await child.exited;
      await rm(profile, { recursive: true, force: true });
    },
  };
}

/**
 * HN rate-limits rapid page loads, and the preview answers any failed fetch from it with a 502;
 * such a load is retried after a growing pause. Any other failure is the browser's or the
 * preview's, so it stops the check rather than passing as Hacker News being unreachable.
 */
async function open(tab: Tab, base: string, path: string): Promise<void> {
  for (const pause of [0, 30_000, 90_000]) {
    await Bun.sleep(pause);
    const status = await tab.goto(base + path);
    if (status >= 200 && status < 300) {
      await tab.evaluate(() => document.fonts.ready.then(() => true));
      return;
    }
    if (status !== 502) throw new Error(`${path}: ${status ? `HTTP ${status} from the preview` : "the browser got no response from the preview"}`);
  }
  throw new Unreachable(`${path}: HTTP 502`);
}

async function frontPage(tab: Tab, base: string, pass: Pass): Promise<{ story?: string; author?: string }> {
  await open(tab, base, "news");
  const info = await tab.evaluate(() => {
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
        .map((a) => ({ href: a.getAttribute("href") ?? "", n: Number(a.textContent?.replace(/ /g, " ").match(/(\d+) comment/)?.[1] ?? 0) }))
        .filter((c) => c.n >= 20)
        .sort((a, b) => a.n - b.n)[0]?.href,
      author: document.querySelector('.subline > a[href^="user?id="]')?.getAttribute("href") ?? undefined,
    };
  });
  const postStopped = await tab.evaluate(() => fetch("/news", { method: "POST" }).then(() => false, () => true));
  const iconLoads = info.mask.startsWith("http") ? await tab.evaluate((url) => fetch(url).then((r) => r.ok, () => false), info.mask) : false;
  console.log(`${pass.name}: typed attr() ${info.typedAttr ? "supported" : "missing"}${forceFallback ? ", fallback forced" : ""}`);
  check(`${pass.name}: requests other than GET are stopped before they're sent`, postStopped);
  check(`${pass.name}: extension applied to the page`, info.applied);
  check(`${pass.name}: front page lists stories`, info.stories >= 25, `${info.stories} found`);
  check(`${pass.name}: no sideways overflow on lists`, !info.overflow);
  check(`${pass.name}: bundled fonts load`, info.fonts.some((family) => /Inter/.test(family)), info.fonts.join(", "));
  check(`${pass.name}: icon masks resolve to the extension's files`, iconLoads && /\/ui\/up\.svg$/.test(info.mask), info.mask);
  return { story: info.story, author: info.author };
}

async function storyPage(tab: Tab, base: string, pass: Pass, path: string): Promise<void> {
  await open(tab, base, path);
  const info = await tab.evaluate(() => {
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
  const toggle = "tr.athing.comtr a.togg";
  const position = { x: info.step / 2, y: 20 };
  const collapsed = () => tab.evaluate(() => document.querySelector("tr.athing.comtr")?.classList.contains("coll") ?? false);
  const hidden = () => tab.evaluate(() => document.querySelectorAll("tr.comtr.noshow").length);
  const hiddenBefore = await hidden();
  await tab.press(toggle, position);
  check(`${pass.name}: collapsing a comment works`, await collapsed());
  await tab.press(toggle, position);
  check(`${pass.name}: expanding it again works`, !(await collapsed()) && (await hidden()) === hiddenBefore);

  await tab.press(".phn-settings-btn");
  const panel = await tab.evaluate(() => {
    const box = document.querySelector(".phn-panel:not(.phn-search):not([hidden])")?.getBoundingClientRect();
    return box ? { left: box.left, right: box.right, width: document.documentElement.clientWidth } : undefined;
  });
  check(`${pass.name}: settings panel opens within the viewport`, !!panel && panel.left >= 0 && panel.right <= panel.width, JSON.stringify(panel));
  await tab.escape();
}

async function otherPages(tab: Tab, base: string, pass: Pass, author: string | undefined): Promise<void> {
  const styledWithoutOverflow = (selector: string) =>
    tab.evaluate((sel) => document.documentElement.classList.contains("phn") && !!document.querySelector(sel) && document.documentElement.scrollWidth <= innerWidth, selector);
  if (author) {
    await open(tab, base, author);
    check(`${pass.name}: user page styled without sideways overflow`, await styledWithoutOverflow("body"));
  }
  await open(tab, base, "login");
  check(`${pass.name}: login form shown without sideways overflow`, await styledWithoutOverflow('body > form input[name="acct"]'));
}

async function run(engine: Engine, base: string, pass: Pass): Promise<void> {
  const tab = await engine.open(pass);
  try {
    const { story, author } = await frontPage(tab, base, pass);
    if (story) await storyPage(tab, base, pass, story);
    else check(`${pass.name}: found a story with comments to open`, false);
    await otherPages(tab, base, pass, author);
    check(`${pass.name}: no script errors on the page`, tab.errors.length === 0, tab.errors.join("; ").slice(0, 200));
  } finally {
    await tab.close();
  }
}

const port = freePort();
const preview = await startPreview(port);
const executable = browser === "firefox" ? process.env.FIREFOX_PATH : undefined;
let engine: Engine | undefined;
let unreachable: string | undefined;
try {
  engine = executable ? await stockFirefox(executable) : await playwrightEngine();
  const base = `http://localhost:${port}/`;
  await run(engine, base, { name: "desktop", phone: false, viewport: { width: 1360, height: 900 } });
  await run(engine, base, { name: "phone", phone: true, viewport: { width: 390, height: 844 } });
} catch (error) {
  if (!(error instanceof Unreachable)) throw error;
  unreachable = error.message;
} finally {
  await engine?.close();
  preview.kill();
}

console.log(`${passes.length} checks passed in ${browserName} ${engine?.version}${forceFallback ? " with the typed attr() fallback forced" : ""}`);
for (const failure of failures) console.log(`FAILED: ${failure}`);
if (unreachable) console.log(`::warning::Hacker News could not be reached, so the ${browserName} check is incomplete: ${unreachable}`);
process.exit(failures.length > 0 ? 1 : 0);
