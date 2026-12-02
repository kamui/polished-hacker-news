# Store listing

Copy for the Chrome Web Store, Microsoft Edge Add-ons and addons.mozilla.org dashboards. Chrome
and Edge take the same `dist/polished-hacker-news-chrome.zip` (`bun run zip:chrome`) and the 1280×800
screenshots in this folder. addons.mozilla.org's own answers are in the last section.

| File | Where it goes |
| --- | --- |
| `store-icon-128.png` | Chrome's "Store icon". The same image is the 128px icon inside the zip. |
| `promo-small-440x280.png` | Chrome's "Small promo tile". 24-bit PNG, no alpha. |
| `logo-300.png` | Edge's "Extension Store logo". |

## Name

Polished Hacker News

## Short description

A calm, readable Hacker News: dark themes, clear comment threads, and markers for what you've read and what's new.

## Description

Polished Hacker News restyles news.ycombinator.com for reading. It keeps the site's own pages, voting and collapsing, and changes how they look.

• Themes: Light, Classic, Slate, Dark and true Black, with an option to follow your system's light or dark setting.
• Type: Inter or Source Serif 4, with live sliders for text size, line spacing and page width.
• Comment threads: every comment has a rail down to its last reply. Click a rail to collapse the thread; point at it to light the thread up. There is no limit on nesting depth.
• Votes you can see: anything you upvoted keeps a filled orange arrow. Click it to undo.
• Read and new: stories you have opened are dimmed, with a count of comments added since your last visit. On a story, comments posted since you last loaded it are tagged "new", and the n key steps through them.
• Search from the header, open links in a new tab, keep the header in view, an "OP" tag on the submitter's comments.
• One click back to the original design.

Fast by design: almost everything is CSS, and the page is not rebuilt, so long threads stay quick and other Hacker News extensions keep working.

Private: no network requests, no analytics, no account. The only permission is storage, used for your settings and for the list of stories you have opened, which stays on your device.

Open source under the MIT licence: https://github.com/kamui/polished-hacker-news

Polished Hacker News is an independent project. It is not affiliated with Y Combinator or Hacker News.

### Safari

For the App Store, add this paragraph after the one beginning "Private":

After installing, turn on Polished Hacker News in Safari's settings, then allow it on news.ycombinator.com: Safari asks before an extension can run on a site. Your settings stay on each device, since Safari doesn't sync extension storage.

## Category

Chrome: Tools (or Productivity → Tools). Edge: Productivity.

## Language

English

## Privacy answers

**Single purpose.** Changes the appearance of news.ycombinator.com and adds reading aids there: themes, typography, threaded comment rails, and markers for read stories and new comments.

**Why `storage`.** Saves the user's display settings (theme, font, sizes, toggles) with `chrome.storage.sync`, and keeps a local list of the Hacker News stories they opened (story id, comment count, newest comment id, time of visit) with `chrome.storage.local`, to dim read stories and mark new comments. Nothing leaves the browser.

**Why it runs on news.ycombinator.com (host permission / content scripts).** The extension's stylesheet and scripts are injected only on `https://news.ycombinator.com/*`, the one site it restyles. It reads the page's markup to style it and to detect new comments. It runs nowhere else.

**Remote code.** No. All code is in the package.

**Data collection.** None. The extension makes no network requests. Tick no data categories, and certify that data is not sold, not used for unrelated purposes, and not used for creditworthiness.

**Privacy policy URL.** https://github.com/kamui/polished-hacker-news#privacy

## Notes for reviewers (Edge "Notes for certification")

No account or setup is needed. Open https://news.ycombinator.com and the restyle applies. The two-slider button at the right of the header opens the settings; "Show the original design" there turns the restyle off. Voting and replying need a Hacker News account but are the site's own features, unchanged by the extension.

## addons.mozilla.org

Upload the release's `polished-hacker-news-<version>-firefox.zip`, not a local build, so that
the source code below rebuilds it exactly. Name, summary (the short description above, under
the 250-character limit) and description are the same as for Chrome.

**Platforms.** Firefox and Firefox for Android.

**Source code.** Answer yes: Bun bundles the scripts. Upload the release's **Source code
(zip)**. Its `BUILDING.md` gives the build steps.

**Add-on URL.** `polished-hacker-news`.

**This add-on is experimental / requires payment.** Leave both unticked.

**Categories.** Appearance, and Feeds, News & Blogging. Social & Communication is a possible
third, for the comment threads.

**Support website.** https://github.com/kamui/polished-hacker-news/issues

**Licence.** MIT.

**Privacy policy.** Not required, since the add-on collects and sends nothing; the manifest
declares no data collection (`data_collection_permissions` is `none`). If you add one anyway,
paste this:

> Polished Hacker News makes no network requests and collects nothing. It runs only on
> news.ycombinator.com. Display settings are saved with the browser's extension storage, which
> Firefox Sync carries between your devices if you have it turned on. The ids of stories you
> have opened, with the comment count and newest comment id at your last visit, are stored on
> your device and dropped after 120 days without a visit.

**Notes to reviewer.**

> No account or setup is needed. Open https://news.ycombinator.com and the restyle applies. The
> two-slider button at the right of the header opens the settings; "Show the original design"
> there turns the restyle off. Voting and replying need a Hacker News account but are the
> site's own features, unchanged by the extension.
>
> To rebuild the submitted zip, follow BUILDING.md in the source code with Bun 1.4.5: `bun
> install --frozen-lockfile`, then `bun run build:firefox` writes `dist/firefox/`, the files in
> the zip. Nothing is minified. The bundled fonts (Inter, Source Serif 4) and icons (Lucide)
> come from npm packages listed in bun.lock; THIRD_PARTY_NOTICES.md gives their licences.
