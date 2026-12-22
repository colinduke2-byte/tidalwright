"""Contact sheets for checking a folder of reference pictures by eye.
    python3 tests/ref/sheet.py <folder> <out prefix> [name prefix] [--cols 3] [--rows 5]"""
import argparse, pathlib
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('folder'); ap.add_argument('out'); ap.add_argument('prefix', nargs='?', default='')
ap.add_argument('--cols', type=int, default=3); ap.add_argument('--rows', type=int, default=5)
a = ap.parse_args()
files = sorted(p for p in pathlib.Path(a.folder).glob('*.jpg') if p.stem.startswith(a.prefix))
W, H, L = 480, 270, 16
per = a.cols * a.rows
for n in range(0, len(files), per):
    part = files[n:n + per]
    sheet = Image.new('RGB', (W * a.cols, (H + L) * ((len(part) + a.cols - 1) // a.cols)), 'black')
    d = ImageDraw.Draw(sheet)
    for k, f in enumerate(part):
        x, y = k % a.cols * W, k // a.cols * (H + L)
        d.text((x + 4, y + 2), f.stem, fill='white')
        sheet.paste(Image.open(f).convert('RGB').resize((W, H)), (x, y + L))
    out = f'{a.out}-{n // per + 1}.jpg'
    sheet.save(out, quality=85); print(out, len(part))
