"""Card images: one size for every card, and framed copies of out-of-date ones.

OTTO, 2026-12-01. Two jobs, both safe to rerun:

1. SAME SIZE (`normalize`). The RDL, UN and PD images are a 480x700 picture with
   the card inside a clear margin (box 20,30 to 467,673); drones and projectiles
   700x514 (box 15,22 to 678,492); pilots 436x700 (box 17,26 to 416,674). The GoF
   images fill the whole picture, so side by side a GoF card drew about 9%
   bigger. A picture whose card touches every edge is redrawn, in place, at the
   standard size of its shape with the card fitted into the standard box. Cards
   that already have a margin are left alone (some keep their own small
   differences, e.g. 474x700).

2. OUTDATED FRAME (`frame`). Where a later parts list changed something printed
   on a card (data/changelog.json; the same rule as app/src/data.ts
   outdatedImageSince), the app shows a copy with a red border and an OUTDATED
   band across the top, drawn on the card itself so the copy is exactly the
   card's size. Written to assets/cards/en-outdated/<id>.webp and served by
   data.ts cardImageUrl everywhere a card image shows.

  python tools/outdated_images.py            # normalize, then write the frames
  python tools/outdated_images.py --check    # list what is missing or extra

Rerun after a new parts list or after adding card images. Temporary, until we
draw our own card faces from the current data. Needs Pillow and a bold sans
font (Arial Bold on Windows, Liberation or DejaVu Sans Bold on Linux; or --font).
"""
import argparse, json, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'cards', 'en')
OUT = os.path.join(ROOT, 'assets', 'cards', 'en-outdated')
RED = (214, 54, 64, 255)
FONTS = [
    'C:/Windows/Fonts/arialbd.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
]
# (canvas w, h), (box left, top, right, bottom): the standard of each shape.
PART = ((480, 700), (20, 30, 467, 673))
WIDE = ((700, 514), (15, 22, 678, 492))
PILOT = ((436, 700), (17, 26, 416, 674))


def flagged_ids():
    log = json.load(open(os.path.join(ROOT, 'data', 'changelog.json'), encoding='utf-8'))
    return sorted(cid for cid, rows in log.get('cards', {}).items()
                  if any(r.get('field') != 'score' and r.get('kind') != 'added' for r in rows))


def card_box(im):
    """Where the card is in the picture: the bounding box of its opaque pixels."""
    a = im.getchannel('A').point(lambda v: 255 if v > 40 else 0)
    return a.getbbox() or (0, 0, im.width, im.height)


def fills_picture(im):
    l, t, r, b = card_box(im)
    return l <= 1 and t <= 1 and r >= im.width - 1 and b >= im.height - 1


def standard_for(im):
    w, h = im.size
    if w > h:
        return WIDE
    return PILOT if w / h < 0.6 else PART


def normalize(path):
    im = Image.open(path).convert('RGBA')
    if not fills_picture(im):
        return False  # already has a margin
    w, h = im.size
    (cw, ch), (bl, bt, br, bb) = standard_for(im)
    bw, bh = br - bl, bb - bt
    s = min(bw / w, bh / h)
    nw, nh = round(w * s), round(h * s)
    card = im.resize((nw, nh), Image.LANCZOS)
    out = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
    out.paste(card, (bl + (bw - nw) // 2, bt + (bh - nh) // 2))
    out.save(path, 'WEBP', quality=90, method=6)
    return True


def fit(draw, text, font_path, max_w, max_h):
    size = max(5, int(max_h * 1.4))
    while size > 4:
        f = ImageFont.truetype(font_path, size)
        l, t, r, b = draw.textbbox((0, 0), text, font=f)
        if r - l <= max_w and b - t <= max_h:
            return f, (l, t, r, b)
        size -= 1
    f = ImageFont.truetype(font_path, 4)
    return f, draw.textbbox((0, 0), text, font=f)


def frame(src_path, dst_path, font_path):
    im = Image.open(src_path).convert('RGBA')
    l, t, r, b = card_box(im)
    w, h = r - l, b - t
    short = min(w, h)
    border = max(3, round(short * 0.035))
    band = round(short * 0.18)
    radius = round(short * 0.035)
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # Band and border drawn ON the card, inside its own outline, so the framed
    # copy is exactly the size of the card: nothing grows beside its neighbours.
    d.rounded_rectangle([l, t, r - 1, b - 1], radius=radius, outline=RED, width=border)
    d.rounded_rectangle([l, t, r - 1, t + band], radius=radius, fill=RED, corners=(True, True, False, False))
    f, bb = fit(d, 'OUTDATED', font_path, w - border * 4, band * 0.68)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    d.text((l + (w - tw) / 2 - bb[0], t + (band - th) / 2 - bb[1]), 'OUTDATED', font=f, fill='white')
    out = Image.alpha_composite(im, layer)
    # Round the corners of cards printed square (GoF), so every frame matches.
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([l, t, r - 1, b - 1], radius=radius, fill=255)
    out.putalpha(ImageChops.multiply(out.getchannel('A'), mask))
    out.save(dst_path, 'WEBP', quality=88, method=6)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--font')
    a = ap.parse_args()
    have = sorted(f[:-5] for f in os.listdir(SRC) if f.endswith('.webp'))
    want = [i for i in flagged_ids() if i in set(have)]
    os.makedirs(OUT, exist_ok=True)
    done = {f[:-5] for f in os.listdir(OUT) if f.endswith('.webp')}
    if a.check:
        full = [i for i in have if fills_picture(Image.open(os.path.join(SRC, i + '.webp')).convert('RGBA'))]
        missing, extra = sorted(set(want) - done), sorted(done - set(want))
        print(f'{len(want)} outdated images; missing {missing or "none"}; extra {extra or "none"}; not yet same size {full or "none"}')
        sys.exit(1 if missing or extra or full else 0)
    font = a.font or next((p for p in FONTS if os.path.exists(p)), None)
    if not font:
        sys.exit('No bold font found: pass --font path/to/bold.ttf')
    resized = [i for i in have if normalize(os.path.join(SRC, i + '.webp'))]
    print(f'resized to the standard card size: {len(resized)} {resized}')
    for i in want:
        frame(os.path.join(SRC, i + '.webp'), os.path.join(OUT, i + '.webp'), font)
    for i in sorted(done - set(want)):
        print(f'no longer outdated, delete by hand: {os.path.join(OUT, i + ".webp")}')
    print(f'wrote {len(want)} framed images to {OUT}')


if __name__ == '__main__':
    main()
