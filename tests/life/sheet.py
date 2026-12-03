import sys, os
from PIL import Image, ImageDraw, ImageFont
out, title, rest = sys.argv[1], sys.argv[2], sys.argv[3:]
pairs = list(zip(rest[0::2], rest[1::2]))
W, H = 512, 288
sheet = Image.new('RGB', (W * len(pairs), H + 28), (8, 30, 46))
d = ImageDraw.Draw(sheet)
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 15)
except Exception: font = ImageFont.load_default()
for i, (f, label) in enumerate(pairs):
    im = Image.open(f).convert('RGB').crop((0, 90, 1280, 630)).resize((W, H))
    sheet.paste(im, (i * W, 28))
    d.text((i * W + 8, 6), f'{title}: {label}', fill=(234, 247, 255), font=font)
    os.remove(f)
sheet.save(out)
