---
name: blog
description: Benefic M54-M57, blog posts for remoraassociates.com from RUBRIC scripts and finished reels. Prepares the source (script, hooks, caption, references, the exported reel's transcript, its pictures), writes the article in Matthew's voice, builds it into the site's BlogPost shape with a preview in the site's look, checks it (SEO basics, every number sourced), makes the card/hero/body images, takes notes from the Studio Blog page, and opens a DRAFT pull request on the website repo. Use when the user says "blog this script", "turn this reel into a blog post", "write a blog post from <script>", "blog posts for the website", "apply my blog notes", or "open the PR for <post>".
---

# Blog (M54-M57)

Files: `blog/<slug>/` = `source.md` (read this, never the RUBRIC JSON) · `post.md` (you write) · `post.json` · `preview.html` · `check.md` · `images/` · `notes.json` · `meta.json` (state: prep → drafted → approved → pr → live).

## 1. Prep
```
benefic blog <script-id> --prep      → blog/<slug>/source.md
```
The final cut's transcript (when the reel exists) wins over the script where they differ: it is what Matthew actually said and approved.

## 2. Write post.md
Front matter, then the body:
```
---
title: ≤ 60 chars, the search-style title (shown on /blog cards + the browser tab)
articleTitle: the longer on-page H1
excerpt: one or two sentences for the card
metaDescription: 120-155 chars
keyword: the target search phrase (until OpenSEO M59 measures it: your best judgement, said so in the report)
cover: a picture name from source.md, or text (branded title card)
coverAlt: what the card picture shows
---
Intro paragraph(s)...

## Section heading
Paragraph with **strong** and [a link](/book-a-call).

- list item
- list item

![alt text that describes the picture](image:B03 "Caption")
```
Rules:
- **An article, not a transcript.** 900-1,600 words. The hook becomes the intro problem; each beat becomes an H2 section that teaches one step; keep the worked example; end with "So what I'd do is..." and a soft call to action (book a call / another post).
- **Voice:** Matthew's (`/tone`). The written register is still empty, so use the spoken principles: plain words, full connected sentences that often start with "So" or "And", context before the point (what the study/ad/situation was and why it mattered), the reader's question as "And you might be asking...", the take as "What I do is...". No punchy fragments, no colon reveals, no em dashes, no "it's not X, it's Y". Then `humanizer` and `grammar`. Spelling: settings `blog.spelling` (default en-GB, the site's own spelling).
- **Numbers:** every number must be in source.md (script, transcript or references) or sit in a paragraph that links its public source. If you need a number you don't have, write `NEEDS A SOURCE` and leave it: the check fails until Matthew supplies it. Never invent one, never round one into a different claim.
- **Names:** never name a paid course or its creator (books and public sources are fine). `[FOOTNOTE]` credits in the script say how the reel credited a source: credit it the same way.
- **Links:** ≥ 2 internal (`/book-a-call`, `/blog`, `/associates/matthew`, another `/blog/<slug>`), external sources as https links. All links open in a new tab on the site.
- **One idea per post**, like the reel. A second idea becomes a note for another post.
- **Pictures:** only names from source.md (graphic stills, storyboard stills, `frame@<sec>` from the export). 1-3 in the body, where they explain something.

## 3. Build, check, images
```
benefic blog <slug> --build          → post.json, preview.html, check.md (FAIL stops the PR)
benefic blog <slug> --video          → video/reel.mp4 (720x1280, ≤ ~10 MB) + poster.jpg from the job export; put ![The original reel](video:reel) after the line linking the Instagram reel
benefic blog <slug> --images         → images/card.jpg (1200×630), hero.jpg (1600×900), body pictures
```
Fix every FAIL in post.md and build again. Look at `preview.html` and every image yourself before calling it done.

## 4. Matthew's notes (Studio → Blog page)
He clicks a paragraph in the preview and types a note. `benefic blog <slug> --notes` lists the open ones (`block N` = the Nth block of post.json's body). Fix in post.md, `--build`, then `benefic blog <slug> --done <n> --note "what changed"`. A note about wording is a voice lesson: fold it into `/tone` (written register).

## 5. Publish = a pull request
```
benefic blog <slug> --approve        (Matthew's call)
benefic blog <slug> --pr             → DRAFT PR on Remora-Associates/remora-associates-website
```
The PR runs the site's own tests and build first and pushes nothing if they fail. **Never merge it, never push to main**: merging publishes the post (Lovable syncs main). After Matthew merges, `--approve` is history and the state becomes `live` (set it with the Studio page or by hand in meta.json).

## Not here yet (needs OpenSEO + DataForSEO: roadmap M58-M62)
Search volume / difficulty for the keyword, the top-10 SERP brief, the site audit, rank tracking. Until then `keyword` is a judgement call and `--check` says so.
