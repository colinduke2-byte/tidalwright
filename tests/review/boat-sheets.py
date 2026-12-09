# Contact sheets of the boat review shots (docs/BOATS-REVIEW.md):  python3 tests/review/boat-sheets.py [dir, default p8shots/boatreview]
# Reads <dir>/<id>-<view>.png (tests/review/boat-shots.mjs, boat-view.mjs) and writes <dir>/sheets/<id>-outside.jpg (helm, bow, side,
# stern, top, dusk, under, full: those that exist), <id>-inside.jpg (seat, cab-fwd, cab-aft, cab-night) and all-<view>.jpg (one view
# of all twelve boats side by side).
import os, sys
from PIL import Image, ImageDraw
D = sys.argv[1] if len(sys.argv) > 1 else 'p8shots/boatreview'
OUT = os.path.join(D, 'sheets'); os.makedirs(OUT, exist_ok=True)
IDS = ['dinghy', 'sloop', 'skiff', 'cutter', 'lugger', 'smack', 'schooner', 'catamaran', 'yacht', 'classic', 'junk', 'ketch']
W, H = 640, 360
def sheet(cells, cols, path):
    cells = [(n, p) for n, p in cells if os.path.exists(p)]
    if not cells: return
    rows = (len(cells) + cols - 1) // cols
    im = Image.new('RGB', (cols * W, rows * H), (20, 24, 30)); d = ImageDraw.Draw(im)
    for i, (name, p) in enumerate(cells):
        t = Image.open(p).convert('RGB').resize((W, H), Image.LANCZOS); x, y = (i % cols) * W, (i // cols) * H
        im.paste(t, (x, y)); d.rectangle([x, y, x + 8 + 7 * len(name), y + 16], fill=(0, 0, 0)); d.text((x + 4, y + 2), name, fill=(255, 255, 255))
    im.save(path, quality=82); print(path)
for b in IDS:
    sheet([(f'{b} {v}', f'{D}/{b}-{v}.png') for v in ['helm', 'bow', 'side', 'stern', 'top', 'dusk', 'under', 'full']], 3, f'{OUT}/{b}-outside.jpg')
    sheet([(f'{b} {v}', f'{D}/{b}-{v}.png') for v in ['seat', 'cab-fwd', 'cab-aft', 'cab-night']], 2, f'{OUT}/{b}-inside.jpg')
for v in ['side', 'bow', 'stern', 'top', 'seat', 'under', 'full', 'dusk', 'helm', 'cab-fwd', 'cab-aft', 'cab-night']:
    sheet([(f'{b} {v}', f'{D}/{b}-{v}.png') for b in IDS], 4, f'{OUT}/all-{v}.jpg')
