# Contact sheet: python3 tests/showcase/sheet.py out.jpg cols tileWidth img1 img2 ...   (labels are the file names)
import sys, os
from PIL import Image, ImageDraw
out, cols, tw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); files = sys.argv[4:]
ims = []
for f in files:
    try: im = Image.open(f).convert('RGB')
    except Exception as e: print('skip', f, e); continue
    th = round(im.height * tw / im.width); ims.append((os.path.basename(f).rsplit('.', 1)[0], im.resize((tw, th), Image.LANCZOS)))
th = max(i.height for _, i in ims); rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tw, rows * (th + 18)), (20, 24, 28)); d = ImageDraw.Draw(sheet)
for k, (name, im) in enumerate(ims):
    x, y = (k % cols) * tw, (k // cols) * (th + 18); sheet.paste(im, (x, y + 18)); d.text((x + 4, y + 3), name, fill=(235, 235, 225))
sheet.save(out, quality=82); print(out, sheet.size)
