"""Goita tile images in the style of the game UI. Run: python3 presentation/tiles.py"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from matplotlib import font_manager

HERE = os.path.dirname(os.path.abspath(__file__))
SPRITES = os.path.join(HERE, '..', 'public', 'sprites')
OUT = os.path.join(HERE, 'tiles')
POINTS = {'150': 50, '151': 50, '6': 40, '149': 40, '26': 30, '25': 30, '77': 20, '19': 20, '16': 10}
W, H, PAD, R = 300, 372, 28, 40
FONT = ImageFont.truetype(font_manager.findfont('Liberation Sans:bold'), 46)


def tile(n):
    king = POINTS[n] == 50
    fill, edge, inner = ('#E2D3F1', '#9D7FC6', '#F1E8FA') if king else ('#F4D995', '#C79A48', '#FBEBBF')
    im = Image.new('RGBA', (W + 2 * PAD, H + 2 * PAD), (0, 0, 0, 0))
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((PAD, PAD + 10, PAD + W, PAD + H + 10), R, fill=(90, 60, 20, 90))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(10)))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((PAD, PAD, PAD + W, PAD + H), R, fill=fill, outline=edge, width=8)
    d.rounded_rectangle((PAD + 18, PAD + 18, PAD + W - 18, PAD + H - 18), R - 16, outline=inner, width=5)
    sp = Image.open(os.path.join(SPRITES, n + '.png')).convert('RGBA')
    sp = sp.crop(sp.getbbox()); sp.thumbnail((236, 236), Image.LANCZOS)
    im.alpha_composite(sp, (PAD + (W - sp.width) // 2, PAD + 34 + (236 - sp.height) // 2))
    txt = str(POINTS[n]); tw = d.textlength(txt, font=FONT)
    bx1, by1 = PAD + W - 26, PAD + H - 24; bx0, by0 = bx1 - tw - 32, by1 - 64
    d.rounded_rectangle((bx0, by0, bx1, by1), 20, fill='#5A4433')
    d.text(((bx0 + bx1) / 2, (by0 + by1) / 2), txt, font=FONT, fill='white', anchor='mm')
    im.save(os.path.join(OUT, n + '.png'))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for n in POINTS:
        tile(n)
