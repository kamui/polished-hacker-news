import { describe, expect, test } from "bun:test";
import { FALLBACK_MAX_DEPTH, attrFallback, browserArg, manifestFor } from "../build";

const base = await Bun.file(new URL("../src/manifest.json", import.meta.url)).json();

describe("manifestFor", () => {
  test("ships src/manifest.json to Chrome as written", () => {
    expect(manifestFor("chrome", base)).toEqual(base);
  });

  test("gives Firefox its add-on id and version floors, and drops Chrome's", () => {
    const firefox = manifestFor("firefox", base);
    expect(firefox).not.toHaveProperty("minimum_chrome_version");
    expect(firefox.browser_specific_settings).toEqual({
      gecko: {
        id: "polished-hacker-news@jackchu.com",
        strict_min_version: "140.0",
        data_collection_permissions: { required: ["none"] },
      },
      gecko_android: { strict_min_version: "142.0" },
    });
    expect(firefox.content_scripts).toEqual(base.content_scripts);
  });

  test("keeps the add-on id to the characters Firefox accepts", () => {
    const { id } = (manifestFor("firefox", base).browser_specific_settings as { gecko: { id: string } }).gecko;
    expect(id).toMatch(/^[a-z0-9-._]*@[a-z0-9-._]+$/i);
  });

  test("gives Safari its version floor and none of Chrome's or Firefox's keys", () => {
    const safari = manifestFor("safari", base);
    expect(safari).not.toHaveProperty("minimum_chrome_version");
    expect(safari.browser_specific_settings).toEqual({ safari: { strict_min_version: "18.2" } });
    expect(safari.content_scripts).toEqual(base.content_scripts);
  });
});

describe("browserArg", () => {
  test("is undefined without --browser, which means every browser", () => {
    expect(browserArg(["bun", "build.ts", "--watch"])).toBeUndefined();
  });

  test("reads both --browser forms", () => {
    expect(browserArg(["bun", "build.ts", "--browser", "firefox"])).toBe("firefox");
    expect(browserArg(["bun", "build.ts", "--browser=safari", "--watch"])).toBe("safari");
  });

  test("refuses a browser it can't build", () => {
    expect(() => browserArg(["bun", "build.ts", "--browser", "edge"])).toThrow(/chrome, firefox, safari/);
    expect(() => browserArg(["bun", "build.ts", "--browser"])).toThrow();
  });
});

describe("attrFallback", () => {
  const depthRules = (css: string) => [...css.matchAll(/td\.ind\[indent="(\d+)"\] \{ --phn-depth: (\d+); \}/g)];

  test("applies only where typed attr() is missing, unless forced", () => {
    expect(attrFallback()).toStartWith("@supports not (x: attr(x type(*))) {");
    expect(attrFallback(true)).not.toContain("@supports");
  });

  test("spells out every depth up to the cap, each to its own value", () => {
    const rules = depthRules(attrFallback());
    expect(rules.map((rule) => Number(rule[1]))).toEqual(Array.from({ length: FALLBACK_MAX_DEPTH + 1 }, (_, depth) => depth));
    expect(rules.every((rule) => rule[1] === rule[2])).toBe(true);
  });

  test("puts deeper replies at the cap and rows without a depth at zero, before the exact rules", () => {
    const css = attrFallback();
    const capped = css.indexOf(`td.ind[indent] { --phn-depth: ${FALLBACK_MAX_DEPTH}; }`);
    expect(css.indexOf("td.ind { --phn-depth: 0; }")).toBeGreaterThan(-1);
    expect(capped).toBeGreaterThan(css.indexOf("td.ind { --phn-depth: 0; }"));
    expect(capped).toBeLessThan(css.indexOf('td.ind[indent="0"]'));
  });
});

describe("Bun pin", () => {
  test("BUILDING.md names no version but the Bun that package.json pins", async () => {
    const { packageManager } = await Bun.file(new URL("../package.json", import.meta.url)).json();
    expect(packageManager).toMatch(/^bun@\d+\.\d+\.\d+$/);
    const building = await Bun.file(new URL("../BUILDING.md", import.meta.url)).text();
    const named = building.match(/\d+\.\d+\.\d+/g) ?? [];
    expect(named.length).toBeGreaterThan(0);
    expect(new Set(named)).toEqual(new Set([packageManager.slice("bun@".length)]));
  });
});
