#!/usr/bin/env python3
"""Put the page together: one self-contained out/whipper.html that opens from disk.

Fonts and the WebAssembly model are embedded, so the file needs no server and
no network. Run tools/build-wasm.sh first to produce out/whipper.wasm."""
import base64, glob, os, re, sys, urllib.parse
R = os.path.dirname(os.path.abspath(__file__))
OUTDIR = os.path.join(os.path.dirname(R), 'out')
# build.py [source folder] [output name in out/]: a draft is a copy of src/ in its own folder, built to its own page
SRC = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else R + '/src'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'whipper.html'
def b64(p): return base64.b64encode(open(os.path.join(R, p), 'rb').read()).decode()
js = '\n'.join(open(p).read() for p in sorted(glob.glob(SRC + '/*.js'))).replace('/*__WASM__*/', b64(os.path.join(OUTDIR, 'whipper.wasm')))
css = open(SRC + '/app.css').read()
fonts = ("@font-face{font-family:Gabarito;src:url(data:font/woff2;base64,%s) format('woff2');font-weight:400 900;font-display:block}"
         "@font-face{font-family:Figtree;src:url(data:font/woff2;base64,%s) format('woff2');font-weight:300 900;font-display:block}"
         ) % (b64('fonts/gabarito-latin-wght-normal.woff2'), b64('fonts/figtree-latin-wght-normal.woff2'))
body = open(SRC + '/body.html').read()
# the browser tab's icon is the mark of the top bar, the first drawing in the page
logo = re.search(r'<svg[^>]*>.*?</svg>', body, re.S).group(0).replace(' aria-hidden="true"', '').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ', 1)
icon = '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,' + urllib.parse.quote(logo) + '">'
html = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        '<title>' + ('Whipper' if OUT == 'whipper.html' else OUT[:-5]) + '</title>' + icon + '<style>' + fonts + css + '</style></head><body>' + body
        + '<script>(()=>{' + js + '})();</script></body></html>')
os.makedirs(OUTDIR, exist_ok=True)
open(os.path.join(OUTDIR, OUT), 'w').write(html)
print('out/' + OUT, len(html) // 1024, 'KB')
