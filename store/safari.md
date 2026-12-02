# App Store listing (Safari)

Give the release's `polished-hacker-news-<version>-safari.zip` to App Store Connect's Safari Web
Extension Packager, which builds the Mac and iOS apps, then submit them for App Store review.

## Name

Polished Hacker News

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

After installing, turn on Polished Hacker News in Safari's settings, then allow it on news.ycombinator.com: Safari asks before an extension can run on a site. Your settings stay on each device, since Safari doesn't sync extension storage.

Open source under the MIT licence: https://github.com/kamui/polished-hacker-news

Polished Hacker News is an independent project. It is not affiliated with Y Combinator or Hacker News.

## Language

English

## Privacy policy URL

https://github.com/kamui/polished-hacker-news#privacy

## Notes for App Review

No account or setup is needed. Open https://news.ycombinator.com and the restyle applies. The two-slider button at the right of the header opens the settings; "Show the original design" there turns the restyle off. Voting and replying need a Hacker News account but are the site's own features, unchanged by the extension.
