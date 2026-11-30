# Building Polished Hacker News

These steps rebuild the Firefox add-on from its source code, for addons.mozilla.org reviewers
and anyone checking a release. A release's `polished-hacker-news-<version>-firefox.zip` is
built by these steps from the tagged commit, and following them on that commit's source gives
the same files.

## Requirements

- A Unix shell. The steps are checked in a clean Ubuntu 24.04 container.
- [Bun](https://bun.sh) 1.4.5, the version `packageManager` in `package.json` names. Another
  version's bundler can write different code. Node.js and npm are needed only to install it;
  without them, `curl -fsSL https://bun.sh/install | bash -s bun-v1.4.5` installs it too.
- An internet connection, to download the dependencies `bun.lock` lists from the npm registry.

## Build

From the root of the source code (the folder with `package.json`):

```sh
npm install -g bun@1.4.5
bun install --frozen-lockfile
bun run build.ts --browser firefox
```

The add-on is written to `dist/firefox/`. Its files match those in the release's Firefox zip:

```sh
mkdir release-zip && cd release-zip && unzip ../polished-hacker-news-<version>-firefox.zip && cd ..
diff -r release-zip dist/firefox
```

To compare the zip itself, `bun run zip --browser firefox` builds again and packs `dist/firefox/`
into `polished-hacker-news-firefox.zip`, which is byte for byte the release's zip.

## What the build does

`build.ts` is the whole build, and it minifies nothing. It generates these files:

- `content.js` and `early.js`: Bun's bundler joins `src/content.ts` and `src/early.ts` with
  the modules they import into one readable script each, removing the TypeScript types. The
  only third-party code bundled is a few SVG icons from `lucide-static`.
- `content.css`: the stylesheets in `src/styles/` in file name order, after `@font-face` rules
  taken from the `@fontsource-variable` packages and CSS variables naming the icons in `ui/`,
  and before the rules for browsers without typed `attr()` that `attrFallback()` in `build.ts`
  writes. Its links to the add-on's own files are relative to `content.css`.
- `manifest.json`: `src/manifest.json` with the Firefox keys from `manifestFor()` in `build.ts`.
- `ui/*.svg`: icons from `lucide-static` with their licence comment and extra whitespace
  removed, and `up-fill.svg` filled in.

Everything else is copied unchanged: the fonts in `fonts/` from `@fontsource-variable/inter`
and `@fontsource-variable/source-serif-4`, the icons in `icons/` from `src/assets/icons/`, and
`LICENSE` and `THIRD_PARTY_NOTICES.md` from the root.
