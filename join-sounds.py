# Joins the recordings of a publish copy into one file, sounds/all.mp3, because an artifact holds at most 512 files.
#   python3 join-sounds.py <publish copy>     never in the repository itself: the single files are removed
import json, os, re, sys
d = os.path.abspath(sys.argv[1])
if os.path.exists(os.path.join(d, '.git')): sys.exit('This is a working copy of the source. Give a publish copy.')
js = os.path.join(d, 'recordings.js'); s = open(js, encoding='utf-8').read()
files = sorted(set(re.findall(r"sounds/[\w-]+/[\w-]+\.mp3", s)) - {'sounds/all.mp3'})
files = [f for f in files if os.path.exists(os.path.join(d, f))]
at, out = {}, b''
for f in files:
    b = open(os.path.join(d, f), 'rb').read(); at[f] = [len(out), len(b)]; out += b
new, n = re.subn(r'export const JOINED\s*=\s*null;', lambda m: 'export const JOINED=' + json.dumps({'file': 'sounds/all.mp3', 'at': at}, separators=(',', ':')) + ';', s)
if n != 1 or not files: sys.exit('recordings.js is not as expected; nothing changed')
open(os.path.join(d, 'sounds/all.mp3'), 'wb').write(out); open(js, 'w', encoding='utf-8').write(new)
for f in files: os.remove(os.path.join(d, f))
print('joined', len(files), 'recordings,', len(out), 'bytes')
