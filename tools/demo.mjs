// Records docs/demo.gif: a user builds a wall, places the quickdraws (and pulls one off the wall), the climber and the
// belayer, changes a few settings and simulates the fall, the film played to its end. Headless Chromium is driven over the DevTools protocol with real mouse presses and
// drags; a drawn cursor shows where the mouse is, with a ripple on each press. Needs Node 22+, chromium, ffmpeg, gifsicle.
//   make build; python3 -m http.server 8088 --bind 127.0.0.1 --directory out &   (or: make demo, which does both)
//   node tools/demo.mjs [gif] [mp4]       default docs/demo.gif; an mp4 too when a second path is given
// Env: WHIPPER_URL (default http://127.0.0.1:8088/whipper.html), DEMO_PORT (Chromium's debug port, default 9280),
// DEMO_PACE (pauses and moves scaled by it, default 0.5), DEMO_LOG=1 (when each step starts).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../tests/web/cdp.mjs';

const GIF = process.argv[2] || fileURLToPath(new URL('../docs/demo.gif', import.meta.url));
const MP4 = process.argv[3];
const URL_ = process.env.WHIPPER_URL || 'http://127.0.0.1:8088/whipper.html';
const PORT = +process.env.DEMO_PORT || 9280, W = 1280, H = 800, OUT_W = 960;
const work = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'whipper-demo-')), frameDir = join(work, 'f'); mkdirSync(frameDir);
const PACE = +process.env.DEMO_PACE || 0.5; // all pauses and movements scaled by this: lower is faster
const sleep = (ms) => new Promise((r) => setTimeout(r, ms * PACE));

const frames = [];
let recording = false, t0 = 0;
const B = await chromium({ port: PORT, profile: join(work, 'profile'), onEvent: (d) => {
  if (d.method !== 'Page.screencastFrame') return;
  const { data, metadata, sessionId } = d.params;
  B.send('Page.screencastFrameAck', { sessionId });
  if (recording) { const f = join(frameDir, `${String(frames.length).padStart(5, '0')}.png`); writeFileSync(f, Buffer.from(data, 'base64')); frames.push({ f, t: metadata.timestamp }); }
} });
process.on('exit', () => rmSync(work, { recursive: true, force: true })); // after cdp.mjs's handler, which kills the browser
const { send, js } = B;
const until = (expr, ms = 30000) => B.until(expr, ms, 40 * PACE);

/* ---------- the mouse, moved as a hand would ---------- */
let mx = W * 0.62, my = H * 0.55, down = false;
const ev = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !down ? 'none' : 'left', buttons: down ? 1 : 0, clickCount: 1, pointerType: 'mouse' });
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
async function moveTo(x, y, ms) {
  const dist = Math.hypot(x - mx, y - my); ms = ms ?? Math.min(900, 250 + dist * 0.9);
  const n = Math.max(2, Math.round(ms / 16)), x0 = mx, y0 = my;
  for (let i = 1; i <= n; i++) { const k = ease(i / n); mx = x0 + (x - x0) * k; my = y0 + (y - y0) * k; await ev('mouseMoved', mx, my); await sleep(ms / n); }
}
async function click(x, y, after = 450) { await moveTo(x, y); await sleep(120); down = true; await ev('mousePressed', x, y); await sleep(90); down = false; await ev('mouseReleased', x, y); await sleep(after); }
async function drag(from, to, ms = 1100, after = 600) {
  await moveTo(from[0], from[1]); await sleep(150);
  down = true; await ev('mousePressed', from[0], from[1]); await sleep(120);
  await moveTo(to[0], to[1], ms); await sleep(150);
  down = false; await ev('mouseReleased', to[0], to[1]); await sleep(after);
}
const centre = async (sel) => { const c = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); if (!c) throw new Error('nothing matches ' + sel); return c; };
const press = async (sel, after) => { const c = await centre(sel); await click(c[0], c[1], after); };
const handle = (h, i) => centre(`#lHandles .hd[data-h="${h}"][data-i="${i}"] .ring`);
// a point on the wall's edge, a share of the way up from its foot
const edgeAt = (share) => js(`(() => { const p = document.getElementById('facehit'), m = p.getScreenCTM(), L = p.getTotalLength(), a = p.getPointAtLength(0), b = p.getPointAtLength(L), lowFirst = a.y > b.y, q = p.getPointAtLength(lowFirst ? L * ${share} : L * (1 - ${share})); return [q.x * m.a + q.y * m.c + m.e, q.x * m.b + q.y * m.d + m.f]; })()`);
// a slider pulled from its value to another, as a hand pulls its knob
async function slide(k, v) {
  const s = await js(`(() => { const e = document.getElementById('sv_${k}'), r = e.getBoundingClientRect(), f = (x) => (x - e.min) / (e.max - e.min), th = 16; return [r.left + th / 2, r.width - th, r.top + r.height / 2, f(+e.value), f(${v})]; })()`);
  await drag([s[0] + s[1] * s[3], s[2]], [s[0] + s[1] * s[4], s[2]], 800, 500);
}

/* ---------- the page, with a cursor drawn into it ---------- */
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL_ });
if (!await until(`!!window.whipper && window.whipper.booted === true && !window.whipper.all().some((f) => f.pending)`)) throw new Error('the page did not get ready');
await js(`(() => {
  const st = document.createElement('style');
  st.textContent = '#dcur{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:26px;height:26px;margin:-2px 0 0 -3px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}' +
    '.drip{position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #f04a3a;background:rgba(240,74,58,.18);animation:drip .45s ease-out forwards}' +
    '@keyframes drip{from{transform:scale(.25);opacity:1}to{transform:scale(1);opacity:0}}';
  document.head.appendChild(st);
  const c = document.createElement('div'); c.id = 'dcur';
  c.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26"><path d="M3 2 L3 21 L8 16.5 L11.5 24 L15 22.5 L11.5 15 L18 15 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  document.documentElement.appendChild(c);
  const at = (e) => { c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; };
  addEventListener('pointermove', at, true);
  addEventListener('pointerdown', (e) => { at(e); const r = document.createElement('div'); r.className = 'drip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 500); }, true);
})()`);
await ev('mouseMoved', mx, my);
await sleep(300);

await send('Page.startScreencast', { format: 'png', maxWidth: W, maxHeight: H, everyNthFrame: 1 });
await sleep(200); recording = true; t0 = Date.now();
const tick = setInterval(() => ev('mouseMoved', mx, my), 1000); // a frame now and then while nothing moves, so the timeline has its pauses

if (process.env.DEMO_LOG) console.log('1', ((Date.now() - t0) / 1000).toFixed(1));
// 1. the page as it opens
await sleep(1300 / PACE);
if (process.env.DEMO_LOG) console.log('2', ((Date.now() - t0) / 1000).toFixed(1));
// 2. the wall: lean it out, make it higher, pull its edge out into a steeper section
for (let i = 0; i < 2; i++) await press('#dockBuild [data-act="wall"][data-d="1"]', 300);
await sleep(300);
for (let i = 0; i < 4; i++) await press('#dockBuild [data-act="lean"][data-d="1"]', 200);
await sleep(400);
{ const p = await edgeAt(0.5); await drag(p, [p[0] - 40, p[1] + 6], 1300, 900); }
if (process.env.DEMO_LOG) console.log('3', ((Date.now() - t0) / 1000).toFixed(1));
// 3. quickdraws: move two of them, add one
await press('#stagetop [data-act="tool"][data-v="qd"]', 700);
{ const n = await js(`window.whipper.state().geo.draws.length`); const a = await handle('draw', n - 2); await drag(a, [a[0] + 6, a[1] - 22], 900); const b = await handle('draw', n - 4); await drag(b, [b[0] + 4, b[1] - 16], 900); }
await press('#dockBuild [data-act="qd"][data-d="1"]', 900);
if (process.env.DEMO_LOG) console.log('4', ((Date.now() - t0) / 1000).toFixed(1));
// 4. front: one quickdraw off to the side; another pulled off the wall's edge comes off, and let go there it is gone;
//    then back to Side
await press('#stagetop [data-act="view"][data-v="front"]', 1300);
{ const n = await js(`window.whipper.state().geo.draws.length`); const a = await handle('draw', n - 2); await drag(a, [a[0] + 28, a[1]], 1100, 900); }
{
  const n = await js(`window.whipper.state().geo.draws.length`), a = await handle('draw', Math.floor(n / 2));
  // 1 m past where a quickdraw comes off the 20 m wide face (3_interact.js: 0.35 m, more when the wall is drawn small)
  const x = await js(`(() => { const c = window.whipper.cam(), m = document.getElementById('scene').getScreenCTM(); return (c.ox + (10 + 0.35 / Math.min(1, c.k / 40) + 1) * c.k) * m.a + m.e; })()`);
  await moveTo(a[0], a[1]); await sleep(250);
  down = true; await ev('mousePressed', a[0], a[1]); await sleep(400);
  await moveTo(x, a[1] + 10, 2400); await sleep(1500); // pulled out: the quickdraw comes off, the rope runs without it
  down = false; await ev('mouseReleased', x, a[1] + 10); await sleep(300);
  await moveTo(x + 30, a[1] + 60, 500); await sleep(1100); // let go: gone, one quickdraw fewer
  if (await js(`window.whipper.state().geo.draws.length`) !== n - 1) throw new Error('the quickdraw pulled off the wall is still there');
}
await press('#stagetop [data-act="view"][data-v="side"]', 1300);
await press('#stagetop [data-act="tool"][data-v="wall"]', 600);
if (process.env.DEMO_LOG) console.log('5', ((Date.now() - t0) / 1000).toFixed(1));
// 5. the climber higher above the last quickdraw, the belayer further from the wall
{ const a = await handle('climber', 0); await drag(a, [a[0] + 4, a[1] - 30], 1100, 800); }
{ const a = await handle('belayer', 0); await drag(a, [a[0] + 45, a[1]], 1000, 900); }
if (process.env.DEMO_LOG) console.log('6', ((Date.now() - t0) / 1000).toFixed(1));
// 6. settings: the climber's weight, the slack, and the catches
await press('#setbtn', 600);
await press('#fbar .sset.on', 700);
await press('#fpanel [data-act="group"][data-v="people"]', 600);
await slide('climber_kg', 85); await sleep(300);
await press('#fpanel [data-act="group"][data-v="gear"]', 600);
await slide('slack_m', 1.0); await sleep(300);
await press('#fpanel [data-act="group"][data-v="catch"]', 700);
if (!await js(`window.whipper.state().sets[window.whipper.state().cur].catches.includes('soft')`)) await press('#fpanel [data-act="catch"][data-v="soft"]', 700);
await press('#fpanel [data-act="catch"][data-v="hard"]', 900);
await press('#fpanel .fx', 600);
if (process.env.DEMO_LOG) console.log('7', ((Date.now() - t0) / 1000).toFixed(1));
// 7. simulate, and let the fall play to its end at 1x
await press('#barRun button', 300);
await moveTo(W * 0.75, H * 0.8, 700);
// the film has played to its end: the falls are in, the film stands at its last moment, the results are shown
const S_ = 'window.whipper.state()';
if (!await until(`${S_}.tab === 'results' && ${S_}.shown && !${S_}.playing && ${S_}.s > 0 && window.whipper.all().length > 0 && !window.whipper.all().some((f) => f.pending) && !document.getElementById('results').classList.contains('wait')`, 90000)) throw new Error('the film did not play to its end in 90 s');
if (process.env.DEMO_LOG) console.log('8', ((Date.now() - t0) / 1000).toFixed(1));
// 8. the final frame
await sleep(1800 / PACE);
clearInterval(tick); recording = false;
await send('Page.stopScreencast'); await sleep(200);
console.log(`${frames.length} frames over ${((Date.now() - t0) / 1000).toFixed(1)} s`);

/* ---------- frames to film: each frame lasts until the next, the same ones run together ---------- */
const list = [];
for (let i = 0; i < frames.length; i++) {
  const dur = i + 1 < frames.length ? frames[i + 1].t - frames[i].t : 0.1;
  list.push(`file '${frames[i].f}'\nduration ${Math.max(0.02, dur).toFixed(3)}`);
}
list.push(`file '${frames.at(-1).f}'`);
const concat = join(work, 'list.txt'); writeFileSync(concat, list.join('\n') + '\n');
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const raw = join(work, 'raw.gif');
// at most 15 frames a second, the size of a column in a README, one palette for the whole film
ff(['-f', 'concat', '-safe', '0', '-i', concat, '-vf', `fps=15,mpdecimate=hi=64*4:lo=64:frac=0.1,scale=${OUT_W}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, '-fps_mode', 'vfr', raw]);
mkdirSync(join(GIF, '..'), { recursive: true });
execFileSync('gifsicle', ['-O3', '--lossy=40', '-o', GIF, raw]);
if (MP4) ff(['-f', 'concat', '-safe', '0', '-i', concat, '-vf', 'fps=30,scale=1280:-2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart', MP4]);
console.log('wrote ' + GIF + (MP4 ? ' and ' + MP4 : ''));
await B.close();
process.exit(0);
