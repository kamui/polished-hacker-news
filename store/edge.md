# Microsoft Edge Add-ons listing

Upload `dist/polished-hacker-news-chrome.zip` (`bun run zip:chrome`), or the release's
`polished-hacker-news-<version>-chrome.zip`: the same zip as the Chrome Web Store, whose listing
is in [chrome.md](chrome.md).

| File | Where it goes |
| --- | --- |
| `screenshot-*.png` | Screenshots, 1280×800. |
| `logo-300.png` | "Extension Store logo". |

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

## Category

Productivity

## Language

English

## Privacy answers

**Personal information.** No: the extension makes no network requests and collects nothing.
Settings and the list of opened stories stay in the browser's extension storage.

**Privacy policy URL.** https://github.com/kamui/polished-hacker-news#privacy

If Partner Center asks why the extension needs `storage` or access to news.ycombinator.com,
reuse the answers under "Privacy answers" in [chrome.md](chrome.md).

## Notes for certification

No account or setup is needed. Open https://news.ycombinator.com and the restyle applies. The two-slider button at the right of the header opens the settings; "Show the original design" there turns the restyle off. Voting and replying need a Hacker News account but are the site's own features, unchanged by the extension.
