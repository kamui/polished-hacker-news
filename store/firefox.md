# addons.mozilla.org listing

Upload the release's `polished-hacker-news-<version>-firefox.zip`, not a local build, so that
the source code below rebuilds it exactly.

## Name

Polished Hacker News

## Summary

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

## Other answers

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
