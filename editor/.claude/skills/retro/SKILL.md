---
name: retro
description: Benefic M38, retro archive footage. Takes a narration script (one line per line), finds real old films for every line on archive.org (Prelinger Archives first, public domain only), shows a labelled frame sheet (1A 1B 1C / 2A …), waits for the user's picks, then cuts only the seconds needed into a rough cut (9:16 by default, no original sound, small subtitles), clean clips and a shot list with licences. Use when the user says "retro", "retro B-roll", "old film footage", "archive footage", "Internet Archive", "Prelinger", "make a retro launch video", "find public domain footage of X", or picks labels like "1A, 2B, 3C. Cut it."
---

# Retro archive footage (M38)

From Artem Novitckii's "Claude + Internet Archive" guide, rebuilt as a Benefic command. archive.org needs no key; the
engine sends a generic User-Agent, at most 3 requests at once, with retries. Projects live in `retro/<name>/`.

## The steps (stop at step 4)
```
benefic retro <name> --script script.txt     1. lines.json, one narration line per line
  → Claude writes lines[].looks              2. 2-3 REAL things a camera could have filmed 1920-1970 per line
benefic retro <name> --search                3. films per line → candidates.md (one different film per line, public domain)
benefic retro <name> --survey                   frames from each film → survey/line-N.jpg (archive thumbnails, fast;
                                                --seek = 36 evenly spaced frames, slower; --line N --film <id> = swap a film)
  → Claude writes lines[].shots: [s, s, s]      3 DIFFERENT shots per line that fit it
benefic retro <name> --frames                4. sharp frames → sheet.jpg + picks.md → show the user, STOP for picks
benefic retro <name> --cut --pick 1A,2B,…    5. the rough cut (background: minutes)
     [--format 16:9] [--crop 3C=0.3] [--to-library]
benefic retro <name>                            status
```

## Judgement Claude makes
- **Looks:** objects, hands, machines, streets, maps. "A hand on a telephone dial" finds better shots than "communication".
- **Films:** read candidates.md. Prefer a film whose description or shotlist names the thing itself. Change `film` in
  lines.json if the automatic choice is only loosely related (for example an oil film for a highways line).
- **Shots (survey sheet):** never title cards, logos, black, damaged, or mid-dissolve frames. Choose 3 that differ:
  wide / close / people.
- **Frames sheet:** check every sharp frame is the shot you chose before showing it. Show the user the sheet image and
  the picks.md table (film, year, time, link, licence), then wait. Never cut before the user picks.
- **After the cut:** look at `check.jpg` (1 frame a second) for wrong shots, bars and black. Read "How each clip was
  made" in shotlist.md:
  - A clip that was slowed down or held means the shot was short. Offer another frame from the same row.
  - Crop "centre" on a 9:16 clip may miss the subject. Re-cut with `--crop <label>=<0..1>` (the subject's x across the
    film frame).

## Rules
- **Licences:** only Public Domain / CC0 (and Attribution, credited) reach the cut. "No licence listed", NonCommercial
  and NoDerivatives are skipped. `--allow-unlicensed` exists only for private tests.
- archive.org does not guarantee what uploaders write. Say so once, and tell the user to check each film page
  before posting.
- Real people and brands appear in these films: never make it look as if they endorse anything.
- The credit line goes in the description: "Archival footage supplied by Internet Archive (at archive.org)".
- No original sound: public-domain film can carry someone else's music. The rough cut has a silent track. The user
  adds voice and music.
- 9:16 1080x1920 unless the user says otherwise. Subtitles sit above Instagram's bottom 420 px.
- Clips run at least 3 s and about 2 words a second, at 24 fps. Every clip contains the picked frame and stays inside
  one shot (cuts and slow dissolves are detected).
- `--to-library` copies the clean clips plus licence sidecars into `assets/archive/` and adds that folder to the B-roll
  library (`benefic broll index` afterwards), so later edits can use them.

## Follow-ups the user may ask for
- **"Write the script":** a 30-second script in the style of a 1950s industrial film.
  - 6-8 lines, 60-70 words.
  - Every line is filmable before 1970.
  - Start decades before the product, and name the product only in the last line.
  - No hype and no invented facts. Give 3 versions, then save the chosen one as script.txt.
- **"Swap line 3":** `--survey --line 3 --film <other id>` (or other shots from the same film), then `--frames`, pick,
  then `--cut` again.
- **"Make it 16:9":** `--cut --format 16:9` with the same picks.
