#!/usr/bin/env python3
"""Rebuild the social share image (assets/og.png) from the brand name.

    python3 scripts/og.py            # uses the default name below
    python3 scripts/og.py NewName    # one-off with another name

Keep NAME in sync with scripts/brand.mjs. Needs Pillow with Raqm for the Arabic lines.
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = sys.argv[1] if len(sys.argv) > 1 else 'Gamaris'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '..', 'assets', 'og.png')

W, H = 1200, 630
BG = (5, 8, 13)
GREEN = (46, 230, 168)
WHITE = (242, 247, 245)
MUTED = (162, 179, 175)
FONTS = os.path.join(HERE, 'fonts')

img = Image.new('RGB', (W, H), BG)

# soft green glow behind the wordmark
glow = Image.new('L', (W, H), 0)
ImageDraw.Draw(glow).ellipse([60, -200, 1140, 280], fill=95)
glow = glow.filter(ImageFilter.GaussianBlur(120))
img = Image.composite(Image.new('RGB', (W, H), GREEN), img, glow.point(lambda v: int(v * 0.40)))
d = ImageDraw.Draw(img)

# wordmark + cube mark
word = ImageFont.truetype(os.path.join(FONTS, 'Poppins-ExtraBold.ttf'), 148)
cube = Image.open(os.path.join(HERE, 'cube.png')).convert('RGBA').resize((104, 104), Image.LANCZOS)
tw = d.textlength(NAME, font=word)
gap, logo_w = 34, 104
x = (W - (tw + gap + logo_w)) / 2
d.text((x, 196), NAME, font=word, fill=WHITE, anchor='lm')
img.paste(cube, (int(x + tw + gap), int(196 - logo_w / 2)), cube)

# underline
bar_w, bar_h, bar_y = 330, 8, 306
bar = Image.new('RGB', (bar_w, bar_h), GREEN)
bd = ImageDraw.Draw(bar)
for i in range(bar_w):
    t = i / (bar_w - 1)
    bd.line([(i, 0), (i, bar_h)], fill=(int(46 - 14 * t), int(230 - 90 * t), int(168 - 50 * t)))
mask = Image.new('L', (bar_w, bar_h), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, bar_w - 1, bar_h - 1], radius=bar_h // 2, fill=255)
img.paste(bar, (int((W - bar_w) / 2), bar_y), mask)


def arabic(text, size, color, y, weight='Bold'):
    f = ImageFont.truetype(os.path.join(FONTS, 'Cairo.ttf'), size)
    f.set_variation_by_name(weight)
    d.text((W / 2, y), text, font=f, fill=color, anchor='mm', direction='rtl', language='ar')


arabic('ألعاب للكمبيوتر مجانًا من المتاجر الرسمية', 52, WHITE, 378)
arabic('روابط رسمية، وصف عربي لكل لعبة، ومتطلبات التشغيل', 33, MUTED, 446, 'Regular')

# store chips
latin = ImageFont.truetype(os.path.join(FONTS, 'Poppins-Medium.ttf'), 27)
ar_chip = ImageFont.truetype(os.path.join(FONTS, 'Cairo.ttf'), 28)
ar_chip.set_variation_by_name('SemiBold')
chips = [('EA', latin, False), ('itch.io', latin, False), ('GOG', latin, False),
         ('Steam', latin, False), ('أكثر من ٤٬٥٠٠ لعبة مجانية', ar_chip, True)]
h, pad, gapc, cy = 56, 28, 16, 512
widths = []
for label, f, _ in chips:
    w = d.textlength(label, font=f, direction='rtl', language='ar') if f is ar_chip else d.textlength(label, font=f)
    widths.append(int(w) + pad * 2)
cx = (W - (sum(widths) + gapc * (len(chips) - 1))) / 2
for (label, f, hi), cw in zip(chips, widths):
    box = Image.new('RGBA', (cw, h), (0, 0, 0, 0))
    bx = ImageDraw.Draw(box)
    bx.rounded_rectangle([0, 0, cw - 1, h - 1], radius=h // 2,
                         fill=(13, 42, 34, 255) if hi else (14, 21, 28, 255),
                         outline=GREEN if hi else (36, 51, 60), width=2)
    if f is ar_chip:
        bx.text((cw / 2, h / 2), label, font=f, fill=GREEN, anchor='mm', direction='rtl', language='ar')
    else:
        bx.text((cw / 2, h / 2), label, font=f, fill=(214, 228, 224), anchor='mm')
    img.paste(box, (int(cx), cy), box)
    cx += cw + gapc

img.save(OUT, optimize=True)
print(OUT, img.size)
