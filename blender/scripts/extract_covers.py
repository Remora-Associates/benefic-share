"""Render the cover page of each book file into books/<slug>/front.png (read-only on the source files).

Run: Z:\\BLENDER\\tools-venv\\Scripts\\python.exe scripts/extract_covers.py
Edit BOOKS below to add books. page = 1-based page number used as the front cover.
"""
import os

import pymupdf

SRC = r"Z:\COPYWRITING\BOOKS\REMORA KNOWLEDGE"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET_H = 2400  # px tall

# slug: (file name, page)
BOOKS = {
    "bly-copywriters-handbook": ("Bly - The copywriter's handbook.pdf", 1),
    "boron-letters": ("boron-letters.pdf", 1),
    "breakthrough-advertising": ("BREAK THROUGH ADVERTISING.pdf", 1),
    "cashvertising": ("ca$hvertising ( PDFDrive ).pdf", 1),
    "architecture-of-persuasion": ("copy-of-the-architecture-of-persuasion-awai_compress.pdf", 1),
    "great-leads": ("dokumen.pub_great-leads-the-six-easiest-ways-to-start-any-sales-message-1.pdf", 1),
    "16-word-sales-letter": ("Evaldo_Albuquerque_-_The_16-Word_Sales_Letter.pdf", 1),
    "how-to-get-a-meeting-with-anyone": ("How to get a meeting with anyone.pdf", 1),
    "magnetic-marketing": ("Magnetic Marketing_ How To Attract A Flood Of New Customers That Pay, Stay, and Refer - Magnetic Marketing_ How To Attract A Flood Of New Customers -- Ken9f2b6cac1cde70b3add80f787d3c0f68 -- Anna’s Archive.pdf", 1),
    "make-it-rain": ("Make it Rain_ The Secret to Generating Massive Paydays from -- Orzechowski, Chris -- 2019 -- Independently published -- 9781094709666 -- ebea0931ef414fb07d8622eb7be2d212 -- Anna’s Archive.pdf", 1),
    "never-split-the-difference": ("Never Split the Difference_ Negotiating as if Your Life -- Voss, Chris -- 2016 -- HarperBusiness -- 9780062407818 -- 8ffb75ad73fc05f6e2753fe406a520a8 -- Anna’s Archive.pdf", 1),
    "no-bs-powerful-presentations": ("No B_S_ guide to powerful presentations _ the ultimate no -- Mathews, Dustin & Kennedy, Dan S_ -- Lightning Source Inc_ (Tier 3), [N_p_], 2017 -- isbn13 9781599186078 -- 6ed75d6764bd94d71c959acc16cdebaf -- A.epub", 1),
    "no-bs-trust-based-marketing": ("No B_S_ Trust Based Marketing -- Zagula, Matt ; Kennedy, Dan S_ -- 2012 -- Entrepreneur Press -- cc3a07c4da9dbda74ddb4775e737bcb6 -- Anna’s Archive.epub", 1),
    "no-rules": ("No rules _ 21 giant lies about success and how to make it happen now- Anna’s Archive.pdf", 1),
    "ogilvy-on-advertising": ("Ogilvy on Advertising -- David Ogilvy -- 2020 -- Knopf Doubleday Publishing Group -- 9780804170055 -- c728aa290f54de5b6272cfd50e6091ff -- Anna’s Archive (1).pdf", 1),
    "influence": ("RobertCaldini_InfluencePsychologyofPersuasion.pdf", 2),
    "scientific-advertising": ("ScientificAdvertising.pdf", 1),
    "sell-like-crazy": ("SellLikeCrazy_2.pdf", 1),
    "start-with-no": ("Start-with-NO...The-Start with No.pdf", 1),
    "adweek-copywriting-handbook": ("The adweek copywriting handbook.pdf", 1),
    "robert-collier-letter-book": ("The Robert Collier Letter Book -- Robert Collier -- 2023 -- 331220487d141d2fbc034931cff9e963 -- Anna’s Archive.azw3", 1),
    "thinking-fast-and-slow": ("Thinking, Fast and Slow -- Daniel Kahneman -- 2013 -- Farrar, Straus and Giroux -- 9780374533557 -- d913d60f623491655065d4b67539f230 -- Anna’s Archive.pdf", 1),
}

# covers that sit inside white page margins: trim near-white borders after rendering
TRIM = {"adweek-copywriting-handbook", "breakthrough-advertising", "no-bs-powerful-presentations",
        "no-bs-trust-based-marketing"}
# formats that don't render (Kindle azw3): skipped until a cover image is supplied
SKIP = {"robert-collier-letter-book"}


def trim_white(png):
    from PIL import Image, ImageChops
    im = Image.open(png).convert("RGB")
    diff = ImageChops.difference(im, Image.new("RGB", im.size, (255, 255, 255))).convert("L")
    box = diff.point(lambda v: 255 if v > 18 else 0).getbbox()
    if box:
        im.crop(box).save(png)
        return im.crop(box).size
    return im.size


for slug, (name, page) in BOOKS.items():
    if slug in SKIP:
        print(f"SKIP {slug}: format not renderable, needs a cover image")
        continue
    path = os.path.join(SRC, name)
    try:
        doc = pymupdf.open(path)
        pg = doc[page - 1]
        zoom = TARGET_H / pg.rect.height
        pix = pg.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        out = os.path.join(ROOT, "books", slug)
        os.makedirs(out, exist_ok=True)
        png = os.path.join(out, "front.png")
        pix.save(png)
        size = trim_white(png) if slug in TRIM else (pix.width, pix.height)
        print(f"OK   {slug}: page {page}/{doc.page_count} -> {size[0]}x{size[1]}{' (trimmed)' if slug in TRIM else ''}")
    except Exception as ex:
        print(f"FAIL {slug}: {type(ex).__name__}: {ex}")
