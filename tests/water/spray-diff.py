# python3 tests/water/spray-diff.py <label>: pixels that differ between the with-spray and no-spray frames from spray-far.mjs
import sys
from PIL import Image, ImageChops
label = sys.argv[1] if len(sys.argv) > 1 else 'now'
for d in (25, 60, 120, 250):
    a = Image.open(f'p4shots/spray/{label}-{d}m.png').convert('RGB'); b = Image.open(f'p4shots/spray/{label}-{d}m-nospray.png').convert('RGB')
    diff = ImageChops.difference(a, b).convert('L'); px = list(diff.getdata())
    print(d, 'm: pixels changed (>8 of 255):', sum(1 for v in px if v > 8), ' summed difference:', sum(px))
