# Builds the single-page publish copy (tidewright-sea.html) from index.html:
# drops the doctype/head/body wrappers, uses three.js from the CDN and respects safe areas.
import re, sys
s = open('index.html').read()
s = re.sub(r'<!doctype html>\s*<html[^>]*>\s*<head>\s*<meta charset="utf-8">\s*<meta name="viewport"[^>]*>\s*', '', s, flags=re.I)
s = s.replace('<title>Tidewright Sea Demo</title>', '<title>Tidewright Sea Demo</title>\n<meta name="claude:viewport-fit-sides" content="cover">', 1)
s = s.replace('html, body { margin: 0; height: 100%; background', 'html, body { margin: 0; height: 100%; color-scheme: dark; background', 1)
for sel in ('.hud', '.stats', '.hint', '.tool', '.touch'):
    def fix(m):
        r = m.group(0)
        r = re.sub(r'\bleft: (\d+)px', r'left: calc(\1px + env(safe-area-inset-left, 0px))', r, count=1)
        r = re.sub(r'\bright: (\d+)px', r'right: calc(\1px + env(safe-area-inset-right, 0px))', r, count=1)
        r = re.sub(r'\bbottom: (\d+)px', r'bottom: calc(\1px + env(safe-area-inset-bottom, 0px))', r, count=1)
        return r
    s = re.sub(r'(?m)^  ' + re.escape(sel) + r' \{[^}]*\}', fix, s, count=1)
s = s.replace('"three": "./vendor/three.module.js"', '"three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"')
s = s.replace('</head>\n<body>\n', '').replace('</body>\n</html>\n', '').replace('</body>\n</html>', '')
assert 'vendor/three' not in s and '<head>' not in s and '<body>' not in s
open('tidewright-sea.html', 'w').write(s)
print('ok', len(s))
