import { describe, expect, test } from "bun:test";
import { browserArg, manifestFor } from "../build";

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

  test("drops Chrome's version floor for Safari", () => {
    expect(manifestFor("safari", base)).not.toHaveProperty("minimum_chrome_version");
  });
});

describe("browserArg", () => {
  test("defaults to Chrome", () => {
    expect(browserArg(["bun", "build.ts", "--watch"])).toBe("chrome");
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
