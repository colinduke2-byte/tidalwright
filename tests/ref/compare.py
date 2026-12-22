"""Side by side sheets of two folders of reference pictures (before on the left, after on the right).
    python3 tests/ref/compare.py <before> <after> <out prefix> [name prefix,...] [--rows 5] [--changed 1.5]
Writes <out prefix>-1.jpg, -2.jpg, ... Each row is one view, labelled with its name and the mean pixel difference
(0 to 255). --changed N keeps only the views that differ by more than N. A view missing on one side shows as blank."""
import argparse, pathlib
from PIL import Image, ImageChops, ImageDraw, ImageStat

ap = argparse.ArgumentParser()
ap.add_argument('before'); ap.add_argument('after'); ap.add_argument('out'); ap.add_argument('prefix', nargs='?', default='')
ap.add_argument('--rows', type=int, default=5); ap.add_argument('--changed', type=float)
a = ap.parse_args()
W, H, L = 640, 360, 18
prefixes = a.prefix.split(',')
folders = [pathlib.Path(a.before), pathlib.Path(a.after)]
for f in folders:
    if not f.is_dir():
        ap.error(f'{f} is not a folder')
names = sorted({p.name for f in folders for p in f.glob('*.jpg') if p.name.startswith(tuple(prefixes))})

def load(path):
    return Image.open(path).convert('RGB').resize((W, H)) if path.exists() else None

rows = []
for n in names:
    x, y = (load(f / n) for f in folders)
    diff = sum(ImageStat.Stat(ImageChops.difference(x, y)).mean) / 3 if x and y else None
    if a.changed is None or diff is None or diff > a.changed:
        rows.append((n, x, y, diff))
if not rows:
    print('nothing to show')
for k in range(0, len(rows), a.rows):
    part = rows[k:k + a.rows]
    sheet = Image.new('RGB', (W * 2 + 8, (H + L) * len(part)), 'black')
    d = ImageDraw.Draw(sheet)
    for i, (n, x, y, diff) in enumerate(part):
        top = i * (H + L)
        label = 'missing on one side' if diff is None else f'difference {diff:.1f}'
        d.text((4, top + 3), f'{n[:-4]}   before', fill='white')
        d.text((W + 12, top + 3), f'after   {label}', fill='white')
        if x: sheet.paste(x, (0, top + L))
        if y: sheet.paste(y, (W + 8, top + L))
    out = f'{a.out}-{k // a.rows + 1}.jpg'
    sheet.save(out, quality=85)
    print(out, len(part))
