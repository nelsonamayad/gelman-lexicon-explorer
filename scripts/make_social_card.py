"""Draw the site-wide preview card, assets/social-card.png (1200 x 630).

    python scripts/make_social_card.py

Pages without their own card (the home page, tours, themes, About and so on)
use this image when they are shared on social media. The logo is read from the
file that _brand.yml names, so the card always shows the site's current logo;
rerun this after changing the logo or the wording below. Needs Google Chrome
(set CHROME if it isn't found). Entry pages have their own cards, made by
scripts/make_cards.py.
"""

import os
import re
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_pages import find_chrome  # noqa: E402
from make_cards import chrome_run  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "social-card.png")
BACKGROUND = "#1d4e89"  # the logo's own background, so its rounded square blends in

CARD = """<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  html, body {{ margin: 0; width: 1200px; height: 630px; overflow: hidden; }}
  body {{ background: {bg}; color: #ffffff; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
         box-sizing: border-box; padding: 92px 90px 0; }}
  .kicker {{ display: flex; align-items: center; gap: 30px; }}
  .kicker svg {{ width: 104px; height: 104px; margin: -22px 0 -22px -14px; flex: none; }}
  .kicker span {{ font-size: 28px; letter-spacing: 0.06em; color: #9ecae1; text-transform: uppercase; }}
  h1 {{ font-family: Georgia, "Times New Roman", serif; font-weight: 700; font-size: 68px; line-height: 1.12;
        margin: 54px 0 34px; }}
  .lead {{ font-size: 33px; line-height: 1.45; max-width: 920px; }}
  .foot {{ font-size: 22px; color: #9ecae1; margin-top: 46px; }}
</style></head>
<body>
  <div class="kicker">{logo}<span>Handy Statistical Lexicon</span></div>
  <h1>Andrew Gelman Statistical<br>Lexicon Explorer</h1>
  <div class="lead">All 155 entries, each explained with an interactive simulation that runs in your browser.</div>
  <div class="foot">An independent study aid · gelman-lexicon-explorer.netlify.app</div>
</body></html>
"""


def brand_logo():
    brand = open(os.path.join(ROOT, "_brand.yml"), encoding="utf-8").read()
    m = re.search(r"^\s*path:\s*(\S+\.svg)\s*$", brand, re.M)
    if not m:
        sys.exit("_brand.yml names no SVG logo")
    svg = open(os.path.join(ROOT, m.group(1)), encoding="utf-8").read()
    # Decorative here: the card's text names the site. Drop the SVG's own
    # accessible name and keep the drawing.
    svg = re.sub(r"<title[^>]*>.*?</title>|<desc[^>]*>.*?</desc>", "", svg, flags=re.S)
    return m.group(1), svg


def main():
    path, svg = brand_logo()
    page = CARD.format(bg=BACKGROUND, logo=svg)
    tmp = tempfile.mkdtemp(prefix="social-card-")
    try:
        src = os.path.join(tmp, "card.html")
        open(src, "w", encoding="utf-8").write(page)
        if os.path.exists(OUT):
            os.remove(OUT)
        chrome_run(find_chrome(), ["--virtual-time-budget=3000", "--window-size=1200,630",
                                   f"--screenshot={OUT}", "file:///" + src.replace(os.sep, "/")])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if not os.path.exists(OUT):
        sys.exit("screenshot failed")
    print(f"wrote {os.path.relpath(OUT, ROOT)} with the logo from {path}")


if __name__ == "__main__":
    main()
