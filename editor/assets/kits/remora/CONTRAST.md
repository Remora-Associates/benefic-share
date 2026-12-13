# Remora: the contrast system

Contrast is the engine of a hook in the Short Form Academy (brain `hooks.md` §1–§2, `editing.md` §8–§9). The course uses the word in two senses, and this kit covers both:

- **A. Message contrast:** the distance between what the viewer believes and what you show them. The bigger the distance on a topic they care about, the deeper the hook.
- **B. Visual contrast:** colour, brightness and motion that stop the thumb, and text that reads at a glance. 85% of viewers watch on mute, so the title text and the visual carry the hook.

Machine-readable copy: `kit.json` → `contrast`. The email version is in `EMAIL SYSTEMS\clients\remora-associates\brand-kit.md` → Contrast. Ratios were measured with Benefic's `contrast()` (WCAG), on 2026-12-03.

---

## A. Message contrast: Remora's belief gaps

These are the beliefs most DTC founders hold (the baseline), set against Matthew's position (the snapback). They come from `about-me.md` and `positioning.md` Q4.
- Every hook should use one of them, stated ("most brands think X, but Y") or implied (only Y, said so it surprises).
- Run the **100-people test** before using one: would nearly all 100 founders believe the left column? If it's 50/50, the contrast is weak; pick another.

| Baseline (what they believe) | Snapback (Remora's position) | Fits |
|---|---|---|
| Good email marketers know what works | Most email agencies guess. Test it instead | Brand line, Guess Less |
| A discount is the fastest way to sell | Discounts train customers to wait for the next sale | Campaign reels, Hot Takes |
| Open rate tells you an email worked | Judge on orders, not opens | Testing, subject lines |
| The flow's attributed revenue is what it earned | Some would have bought anyway; a holdout shows what it added | Win-back, attribution |
| Growth comes from new customers | The second sale is the cheap one; retention is where the money is | Post-purchase, retention |
| Personalise by guessing from behaviour | Ask at signup; zero-party data beats inference | Quiz, signup, welcome |
| Best practice is safe | Best practice is someone else's test result | Hot Takes |
| Send more emails to make more money | More sends lower response per send (Collier warned of this in 1931) | Frequency, fatigue |

**Contrast words** for the scroll-stop line: *but, however, yet, the truth is, but here's the thing*. Use about 3 re-hooks with "But" in a 45–60 s script (brain `scripts.md` §3).

**Series names carry it too:** *Guess Less* (guess vs know). *Old Books, New Inbox* (1931 vs your inbox).

---

## B. Visual contrast

### B1. Colour pairs (WCAG, measured)
| Text on background | Ratio | Use |
|---|---|---|
| ink `#F5F0F6` on paper `#0D070E` | 17.72 | Captions, body, title text on dark |
| paper `#0D070E` on ink `#F5F0F6` | 17.72 | **Title-text block** (the course's readability "cheat code") |
| muted `#AD9FB1` on paper | 7.94 | The "belief" side of a versus, small labels |
| accent `#C571D8` on paper | 6.38 | The "reality" side of a versus, emphasis words, numbers |
| on-glow `#FAF7FB` on glow `#6D2F75` | 8.54 | Button, second title-block style |
| ink on core purple `#581D5B` | 10.72 | Text on a purple block or ribbon |
| core purple `#581D5B` on white | 12.06 | Light header, wordmark |
| accent on core purple | 3.86 | Large text only (≥ 48 px in a 1080 frame) |
| **core purple `#581D5B` on paper** | **1.65** | **Never as text, numbers or thin lines.** Use it only as a fill, a ribbon or a glow behind ink text |
| paper `#0D070E` on accent `#C571D8` | 6.38 | Text on an accent pill |
| **ink `#F5F0F6` on accent `#C571D8`** | **2.78** | **Never: light text on an accent pill.** Use paper text instead |

**Action for the video kit:** `kit.json` `design.colors.accent2` is `#581D5B`, and the brand interview set it as the colour "for numbers and small highlights". On the dark ground that reads at 1.65:1.
- Until Matthew decides, the rule is: numbers and small highlights use **accent `#C571D8`**, and accent2 is a fill only.
- If he agrees, swap `accent2` to a fill-only role (or to `#C571D8`) with `benefic kit remora`.

### B2. Title text, the hook's first frame
- **Default style:** a solid **ink block with paper text** (17.72), 3–5 words, eye level, above the platform UI. It's a light block on the dark Remora ground, so it is the brightest thing in the frame: brightness contrast with the feed.
- **Alternative style:** a **glow block** (`#6D2F75`) with on-glow text (8.54), for a calmer series look.
- Never put purple text on the dark ground.

### B3. The versus device: message contrast made visible
Whenever a script states a contrast (baseline vs snapback, before vs after, A vs B):
- **Belief / old way:** muted `#AD9FB1`, regular weight, with a strike-through drawn on as the "But" lands.
- **Reality / new way:** accent `#C571D8`, bold, slightly bigger, landing on the beat after the strike.
- **Split comparisons:** the belief half is desaturated about 60% and dimmed, and the reality half is full colour with a thin accent outline. The eye goes to the reality side.
- Example: ~~Open rate~~ → **Orders**. ~~Attributed revenue~~ → **Holdout gap**. ~~Guess~~ → **Ask**.

### B4. Hook stun
- One accent pop per frame. This matches the email rule: one bright action colour per screen.
- The first frame differs from the feed in brightness or colour: the light title block, a bright screen recording, or a stock clip lit warmer than the dark ground. Never a dark frame with dark text.
- Pick the hook visual with the biggest visual change in the first 1–2 s: the grid that collapses, the cat that cuts to a dashboard (brain `editing.md` §5, §9).

### B5. Captions and grade
- **Captions:** ink with a black stroke (`#000000`). Benefic's caption contrast check adds a scrim where the footage is bright (M23).
- **Grade:** a slight S-curve with a little more contrast and exposure, and no glowing skin (brain `editing.md` §3).

---

## Where it is used
- **RUBRIC Scripts:**
  - Every hook's contrast comes from table A, or says why not.
  - The `[SHOW: text "..."]` title text follows B2.
  - A stated contrast gets a `versus` on its storyboard shot.
- **Retention storyboards:** `"kit": "remora"` in a plan draws the title block and the versus in these colours (`tools/retention-board.mjs`).
- **Benefic:** title text, versus graphics and caption colours follow B1–B5 when the job uses the `remora` kit.
- **Email:** the same table A for subject lines and hero headlines, and B1/B3 in the email blocks.
