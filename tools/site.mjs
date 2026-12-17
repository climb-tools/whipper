// Puts together what is published: the page as index.html, and its icons as files beside it.
// The icons are the mark of the top bar, which build.py has already put into the page for the browser tab.
//   node tools/site.mjs [out-dir]     needs out/whipper.html (web/build.py) and a Chromium (CHROME, or chromium)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] || path.join(here, '../out/site'));
mkdirSync(out, { recursive: true });
const html = readFileSync(path.join(here, '../out/whipper.html'), 'utf8');
const link = html.match(/<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,([^"]+)">/);
if (!link) throw new Error('the page has no icon: build it with web/build.py first');
const svg = decodeURIComponent(link[1]);
writeFileSync(path.join(out, 'favicon.svg'), svg);

// The same drawing as pictures, for browsers and phones that take no SVG. A phone rounds the corners itself, so its
// picture is filled to the edge with the colour of the mark's own square.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'whipper-icons-'));
const ground = (svg.match(/<rect[^>]*fill="(#[0-9a-fA-F]{3,8})"/) || [])[1] || '#ffffff';
const page = (name, bg) => { const f = path.join(tmp, name + '.html'); writeFileSync(f, `<!doctype html><style>html,body{margin:0;height:100%;background:${bg}}svg{display:block;width:100%;height:100%}</style>${svg}`); return f; };
function picture(name, size, from) {
  const file = path.join(out, name);
  execFileSync(process.env.CHROME || 'chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--user-data-dir=${path.join(tmp, 'profile')}`, `--window-size=${size},${size}`, '--default-background-color=00000000', `--screenshot=${file}`, 'file://' + from], { stdio: 'ignore' });
  const png = readFileSync(file), w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  if (png.toString('latin1', 1, 4) !== 'PNG' || w !== size || h !== size) throw new Error(`${name} came out ${w} x ${h}, not ${size} x ${size}`);
}
picture('favicon-32.png', 32, page('small', 'transparent'));
picture('apple-touch-icon.png', 180, page('phone', ground));

const links = '<link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png"><link rel="icon" type="image/svg+xml" href="favicon.svg"><link rel="apple-touch-icon" href="apple-touch-icon.png">';
writeFileSync(path.join(out, 'index.html'), html.replace(link[0], links));
console.log('site in ' + out + ': index.html, favicon.svg, favicon-32.png, apple-touch-icon.png');
