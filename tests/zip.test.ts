import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { unzipSync } from "fflate";
import { zipFiles } from "../scripts/zip";

const bytes = (text: string) => new TextEncoder().encode(text);
const files = () =>
  new Map([
    ["manifest.json", bytes('{"version":"1.2.3"}\n')],
    ["fonts/inter.woff2", bytes("font")],
    ["content.css", bytes("html.phn {}\n")],
  ]);

/** The DOS date and time fields of every local file header, in the order the entries appear. */
function entryTimes(zip: Uint8Array): number[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const times: number[] = [];
  for (let at = 0; view.getUint32(at, true) === 0x04034b50; ) {
    times.push(view.getUint32(at + 10, true));
    at += 30 + view.getUint16(at + 18, true) + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  }
  return times;
}

describe("zipFiles", () => {
  afterEach(() => {
    setSystemTime();
  });

  test("gives the same bytes whatever the clock says", () => {
    setSystemTime(new Date("2026-01-02T03:04:05Z"));
    const first = zipFiles(files());
    setSystemTime(new Date("2031-07-08T09:10:11Z"));
    expect(zipFiles(files())).toEqual(first);
  });

  test("gives the same bytes whatever order the files are read in", () => {
    expect(zipFiles(new Map([...files()].reverse()))).toEqual(zipFiles(files()));
  });

  test("stores entries in path order, each dated 1980-01-01 00:00", () => {
    const zip = zipFiles(files());
    expect(Object.keys(unzipSync(zip))).toEqual(["content.css", "fonts/inter.woff2", "manifest.json"]);
    // DOS dates count years from 1980: year 0, month 1, day 1, at 00:00:00.
    expect(entryTimes(zip)).toEqual([(1 << 21) | (1 << 16), (1 << 21) | (1 << 16), (1 << 21) | (1 << 16)]);
  });

  test("keeps every file's contents", () => {
    const unpacked = unzipSync(zipFiles(files()));
    for (const [path, contents] of files()) expect(unpacked[path]).toEqual(contents);
  });
});
