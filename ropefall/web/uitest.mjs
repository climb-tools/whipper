// Drives the built page in headless Chromium over the DevTools protocol: real pointer
// presses and drags, at a desk and a phone size. Needs only Node 22+ and chromium.
//   node web/uitest.mjs [out-dir]        (serve web/ on port 8081 first: web/serve.sh)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const out = process.argv[2] || '/tmp/ropefall-uitest'; mkdirSync(out, { recursive: true });
const URL_ = process.env.ROPEFALL_URL || 'http://localhost:8081/whipper.html';
const PORT = +process.env.ROPEFALL_PORT || 9333; // another port for a second run at the same time
const chrome = spawn(process.env.CHROME || 'chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/ropefall-chrome${PORT === 9333 ? '' : '-' + PORT}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch (_) {}
    await sleep(200);
  }
  throw new Error('chromium did not start');
}
const ws = new WebSocket(await connect());
await new Promise((r) => { ws.onopen = r; });
let id = 0; const waiting = new Map(); const logs = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
  if (d.method === 'Runtime.consoleAPICalled') logs.push(d.params.type + ': ' + d.params.args.map((a) => a.value ?? a.description).join(' '));
  if (d.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
};
const send = (method, params = {}) => new Promise((res) => { const i = ++id; waiting.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error(expr + ' -> ' + JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse', ...extra });
const click = async (x, y) => { await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); await sleep(60); };
const centre = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })()`);
const mid = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' })`); // clear of the bar that stays at the top
// the results say what they hold once the fall has played to its end
const ended = async () => { for (let i = 0; i < 80; i++) { if (await js(`!document.getElementById('results').classList.contains('wait')`)) return true; await sleep(250); } return false; };
const press = async (sel) => { await js(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ inline: 'center', block: 'nearest' })`); const c = await centre(sel); if (!c) throw new Error('nothing matches ' + sel); await click(c[0], c[1]); };
const drag = async (from, to) => { await mouse('mousePressed', from[0], from[1]); for (let i = 1; i <= 8; i++) await mouse('mouseMoved', from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await mouse('mouseReleased', to[0], to[1]); await sleep(120); };
await send('Runtime.enable'); await send('Page.enable');

for (const [name, w, h, mobile] of [['desk', 1440, 1000, false], ['phone', 390, 844, true]]) {
  console.log(`--- ${name} ${w}x${h}`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Page.navigate', { url: URL_ + '#t' + name + '&catches=braced,soft,hard' }); await send('Page.reload'); await sleep(1500);
  await js(`localStorage.clear()`);
  check(await js(`document.querySelectorAll('#fbar .sset').length === 1 && !!document.querySelector('#fbar .sadd')`), 'the row of sets is there: one set, and a button to copy it');
  // the page hands the browser a file: catch it on the way and read it (set up again after every load)
  const hookFiles = () => js(`window.__dl = []; window.__blobs = []; (() => { const make = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__blobs.push(b); return make(b); }; document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[download]'); if (a) { window.__dl.push(a.download); e.preventDefault(); } }, true); })()`);
  const file = async (sel) => { await js(`window.__dl.length = 0, window.__blobs.length = 0, document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`); await press(sel); await sleep(250); return js(`(async () => { const t = window.__blobs.length ? await window.__blobs[0].text() : '', lines = t.trim().split('\\r\\n'), cut = (x) => x.match(/("([^"]|"")*"|[^,]*)(,|$)/g).length - (x.endsWith(',') ? 0 : 1); return { name: window.__dl[0], cols: cut(lines[0]), lines: lines.length, head: lines[0].split(','), row: (lines[1] || '').split(','), first: lines.slice(1).map((l) => l.split(',')[0]), even: new Set(lines.map(cut)).size === 1 }; })()`); };
  // a set's settings: press the set, then the group; a choice of one is a round chip, a number a slider
  const group = async (g) => { if (await js(`document.getElementById('fpanel').hidden`)) await press('#fbar .sset.on'); await press(`#fpanel [data-act="group"][data-v="${g}"]`); };
  const pick = async (k, i) => { await mid(`#fpanel [data-act="pick"][data-k="${k}"][data-i="${i}"]`); await press(`#fpanel [data-act="pick"][data-k="${k}"][data-i="${i}"]`); };
  const slide = (k, v) => js(`(() => { const s = document.getElementById('sv_${k}'); s.focus(); s.value = ${v}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const barH = await js(`document.getElementById('bar').offsetHeight`);
  check(barH < 130, `top bar is ${barH}px tall`);
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'no sideways scroll of the page');

  // open a set, select another catch, close by pressing elsewhere
  await press('#fbar .sset[data-v="0"]');
  check(await js(`!document.getElementById('fpanel').hidden`), 'pressing a set unfolds its settings');
  const before = await js(`window.ropefall.falls().length`);
  await press('#fpanel [data-act="catch"][data-v="rescue"]');
  const after = await js(`window.ropefall.falls().length`);
  check(after === before + 1 && await js(`document.querySelector('#barRun').textContent.trim()`) === 'Simulate', `selecting a catch adds a fall (${before} -> ${after}), and the button says Simulate`);
  check(await js(`!document.getElementById('fpanel').hidden`), 'the settings stay open after it');
  await shot(`${name}-1-open`);
  await press('#fpanel [data-act="catch"][data-v="rescue"]');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  check(await js(`document.getElementById('fpanel').hidden`), 'Escape folds them');

  // slider keeps focus and value across the re-render
  await group('fine');
  await slide('friction', 0.25);
  check(await js(`document.activeElement && document.activeElement.id === 'sv_friction' && document.getElementById('sv_friction').value === '0.25'`), 'a slider keeps focus and value');
  check(await js(`document.getElementById('sv_frictionOut').textContent`) === '0.25', 'and says what is set');
  await slide('friction', 0.17);
  const stage = await centre('#stage');
  const below = await js(`Math.min(innerHeight - 12, Math.max(${0} + document.getElementById('fpanel').getBoundingClientRect().bottom + 30, 0))`); // under the open group, however tall it is
  await click(stage[0], Math.max(below, stage[1] + 40));
  check(await js(`document.getElementById('fpanel').hidden`), 'a press outside folds the settings');

  // fold the whole row away and back
  const h0 = await js(`document.getElementById('stage').getBoundingClientRect().height`);
  await press('#setbtn'); await sleep(300);
  const h1 = await js(`document.getElementById('stage').getBoundingClientRect().height`);
  check(await js(`getComputedStyle(document.getElementById('fbar')).display === 'none'`), 'the row of sets folds away');
  check(mobile || h1 > h0, `the picture grows into the space (${Math.round(h0)} -> ${Math.round(h1)})`);
  await shot(`${name}-2-folded`);
  await press('#setbtn'); await sleep(300);

  // drag handles in the picture
  const handles = await js(`[...document.querySelectorAll('#lHandles .hd')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.h + (e.dataset.i || ''), r.left + r.width / 2, r.top + r.height / 2]; })`);
  console.log('     handles:', handles.map((x) => x[0]).join(' | '));
  const geo0 = await js(`document.getElementById('meas').textContent`);
  const esc = async () => { await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(200); };
  await group('gear'); await slide('slack_m', 0.6); await esc();
  check(geo0 !== await js(`document.getElementById('meas').textContent`) && !(await js(`!!document.querySelector('#dockBuild [data-act="slk"]')`)), 'the set\'s slack changes the measurements; the dock holds the wall only');
  for (const hd0 of handles) {
    const hd = [hd0[0], ...(await centre(`#lHandles .hd[data-h="${hd0[0].replace(/\d+$/, '')}"]` + (/\d+$/.test(hd0[0]) ? `[data-i="${hd0[0].match(/\d+$/)[0]}"]` : hd0[0] === 'belayer' ? ' .kpos' : '')))]; // the belayer by the knob under the floor: on a tall wall the slack's knob lies on the figure // where it is now: the drags before it moved things
    const m0 = await js(`document.getElementById('meas').textContent + document.getElementById('qd').textContent + document.getElementById('dockBuild').textContent + document.getElementById('lLive').innerHTML.length`);
    await drag([hd[1], hd[2]], [hd[1] + 18, hd[2] - 26]);
    const m1 = await js(`document.getElementById('meas').textContent + document.getElementById('qd').textContent + document.getElementById('dockBuild').textContent + document.getElementById('lLive').innerHTML.length`);
    check(m0 !== m1, `dragging handle "${hd[0]}" changes the drawing`);
  }
  await shot(`${name}-3-dragged`);
  // a quickdraw nudged across the wall's face sits on a bulge; the face is drawn through it
  const d2 = await centre('#lHandles .hd[data-h="draw"][data-i="2"]');
  const face0 = await js(`document.querySelector('#lStatic path[fill="#6c7fff"]').getAttribute('d')`);
  await drag([d2[0], d2[1]], [d2[0] + 30, d2[1] + 5]);
  const surf = await js(`document.querySelectorAll('#qd tbody tr:not(.rk)')[document.querySelectorAll('#qd tbody tr:not(.rk)').length - 3].children[2].textContent`);
  check(/m bulge$/.test(surf), `side view: pulling a quickdraw out of the wall puts it on a bulge (${surf})`);
  const face1 = await js(`document.querySelector('#lStatic path[fill="#6c7fff"]').getAttribute('d')`);
  check(face1 !== face0 && face1.length > 400, 'and the face of the wall is drawn through it');
  const d2b = await centre('#lHandles .hd[data-h="draw"][data-i="2"]');
  await drag([d2b[0], d2b[1]], [d2b[0] - 40, d2b[1] - 7]);
  const surf2 = await js(`document.querySelectorAll('#qd tbody tr:not(.rk)')[document.querySelectorAll('#qd tbody tr:not(.rk)').length - 3].children[2].textContent`);
  check(/m dimple$/.test(surf2), `pushing it in makes a dimple (${surf2})`);
  // a shallow dimple the quickdraw reaches out of; a deep one makes the rope bend over its rim: that is rock, not a carabiner
  await js(`(() => { const h = document.querySelector('#lHandles .hd[data-h="draw"][data-i="2"]'); h.focus(); for (let i = 0; i < 8; i++) h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); })()`);
  await sleep(200);
  const rubs = await js(`document.querySelectorAll('#lLive .rub').length`), rockRows = await js(`document.querySelectorAll('#qd tr.rk').length`);
  check(rubs >= 1 && rockRows === rubs, `the loaded rope lies on the rock at the rim of the dimple (${rubs} place(s), ${rockRows} in the table)`);
  const holdRock = await js(`parseFloat(document.querySelector('#qd tr.rk td:last-child').title.replace(/^\\D+/, ''))`);
  await group('fine');
  await pick('rock', 2);
  const holdGranite = await js(`parseFloat(document.querySelector('#qd tr.rk td:last-child').title.replace(/^\\D+/, ''))`);
  check(holdGranite > holdRock + 0.005, `granite holds the rope back harder than limestone (tension ratio ${holdRock} -> ${holdGranite})`);
  check((await js(`document.querySelector('#qd tr.rk').textContent`)).includes('granite'), 'and the table names the rock');
  await press('#fbar .sset.on');
  // quickdraw lengths: one of them, then all of them
  const lenOf = (i) => js(`document.querySelector('#qd [data-act="qlen"][data-i="${i}"]').parentNode.querySelector('output').textContent`);
  const fallNow = () => js(`parseFloat(document.querySelectorAll('#meas .m .v')[1].textContent)`);
  const top = await js(`document.querySelectorAll('#qd [data-act="qlen"][data-d="1"]').length - 1`), ff0 = await fallNow();
  for (let i = 0; i < 4; i++) await press(`#qd [data-act="qlen"][data-i="${top}"][data-d="1"]`);
  const ff1 = await fallNow();
  check(await lenOf(top) === '45 cm' && await lenOf(0) === '25 cm', `one quickdraw can be made longer on its own (${await lenOf(top)}, the first stays ${await lenOf(0)})`);
  check(Math.abs(ff1 - ff0 - 0.4) < 0.11, `a last quickdraw 20 cm longer lets the climber fall 40 cm further (${ff0} -> ${ff1} m)`);
  check(await js(`!!document.querySelector('#qd td.own')`), 'and it is marked as having its own length');
  await group('gear'); await slide('draw_m', 0.30); await esc();
  check(await lenOf(0) === '30 cm' && await lenOf(top) === '45 cm', `the length of all quickdraws changes the rest and leaves that one (${await lenOf(0)}, ${await lenOf(top)})`);
  await press('#qd [data-act="qsame"]');
  check(await lenOf(top) === '30 cm' && !(await js(`!!document.querySelector('#qd td.own')`)), 'one press makes them all the same again');
  await group('gear'); await slide('draw_m', 0.25); await esc();
  check(await lenOf(0) === '25 cm' && Math.abs(await fallNow() - ff0) < 0.051, 'and back to 25 cm gives the first free fall again');
  await js(`window.scrollTo(0, 0)`); await sleep(100);
  await shot(`${name}-3b-rock`);
  await press('[data-act="view"][data-v="front"]'); await sleep(600);
  const fh = await js(`[...document.querySelectorAll('#lHandles .hd[data-h="draw"]')].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })`);
  check(fh.length > 0, 'front view has quickdraw handles');
  if (fh.length) { const q0 = await js(`document.getElementById('qd').textContent`); await drag(fh[1], [fh[1][0] + 40, fh[1][1]]); check(q0 !== await js(`document.getElementById('qd').textContent`), 'front view: dragging a quickdraw sideways changes the table'); }
  // the dimple made above is where its quickdraw is, and goes sideways with it
  const bumpX = () => js(`+document.querySelector('#lStatic .bump[data-i="2"]')?.getAttribute('cx')`);
  const bx0 = await bumpX();
  check(Number.isFinite(bx0), 'front view: the dimple is drawn at its quickdraw');
  await drag(fh[2], [fh[2][0] - 50, fh[2][1]]);
  const bx1 = await bumpX();
  check(bx1 < bx0 - 20, `and moves sideways with it (${Math.round(bx0)} -> ${Math.round(bx1)} px)`);
  await shot(`${name}-4-front`);
  await press('[data-act="view"][data-v="side"]'); await sleep(600);

  // run
  await press('#barRun button'); await sleep(900);
  // while the fall plays, the results stand there without what they say
  const waiting = await js(`(() => { const el = document.getElementById('results'), t = el.innerText.replace(/\\d+ sets?|\\d+ falls?|\\d+ kg|first 2 s/g, ''); return [el.classList.contains('wait'), el.querySelectorAll('.fc').length, (t.match(/\\d/g) || []).length, el.querySelectorAll('.wi[data-warn]').length, getComputedStyle(el.querySelector('.fb dl > div'), '::after').animationName, el.querySelector('.fold').disabled, /^simulating/.test(el.querySelector('.rmeta').textContent)].join(' | '); })()`);
  check(/^true \| [1-9]\d* \| 0 \| 0 \| wshim \| true \| true$/.test(waiting), `while the fall plays the cards stand there shimmering, with no number and no mark (${waiting})`);
  await press('[data-act="look"][data-v="bars"]'); await sleep(200);
  const waitB = await js(`[document.getElementById('results').classList.contains('wait'), document.querySelectorAll('#results .bw').length > 0, [...document.querySelectorAll('#results .bw')].every((b) => b.textContent === '')].join(' ')`);
  await press('[data-act="look"][data-v="table"]'); await sleep(200);
  const waitT = await js(`[document.getElementById('results').classList.contains('wait'), document.querySelectorAll('#results .tr .n').length > 0, [...document.querySelectorAll('#results .tr .n')].every((b) => b.textContent === '')].join(' ')`);
  await press('[data-act="look"][data-v="cards"]'); await sleep(200);
  check(waitB === 'true true true' && waitT === 'true true true', `and so do the bars and the table (${waitB}; ${waitT})`);
  check(await ended(), 'the fall plays to its end');
  check(await js(`!document.getElementById('results').hidden && document.querySelectorAll('#results .fc').length >= 1 && /\\d\\.\\d/.test(document.querySelector('#results .fb dd b').textContent) && !document.querySelector('#results .fold').disabled`), 'then the results have their numbers, one card per fall');
  check(await js(`document.getElementById('bar').classList.contains('folded')`), 'running folds the settings away');
  await press('#setbtn'); await sleep(300);
  check(await js(`!document.getElementById('bar').classList.contains('folded') && !!document.querySelector('#fbar .sset')`), 'and the Settings button brings the same row back on the results');
  await group('people');
  const a0 = await js(`document.querySelector('.fcs').textContent`);
  await slide('climber_kg', 78);
  check(a0 !== await js(`document.querySelector('.fcs').textContent`), 'changing a weight on the results reruns the fall');
  // people or rigid weights: the third number on the selected card is the pull on the climber
  const pull = async () => parseFloat(await js(`document.querySelector('.fc.on dl div:nth-child(3) dd').textContent`));
  const soft = await pull();
  await pick('body', 1);
  const rigid = await pull();
  check(rigid > soft * 1.02, `rigid weights pull harder than people (${soft} -> ${rigid} kN)`);
  await pick('body', 0);
  check(await pull() === soft, 'and people again gives the first answer back');
  // the climber swings back into the wall: every card says how fast, and that follows the catch and how they came off
  const walls = async () => js(`[...document.querySelectorAll('.fc')].map((c) => [c.querySelector('.fh span').textContent, parseFloat((c.querySelector('dl div[title="Impact speed into the wall"] dd b') || { textContent: 'NaN' }).textContent)])`);
  const by = (cards, n) => (n === 'Static' ? cards[0] : cards.find((c) => c[0].includes(n)) || [])[1]; // the first card is the static belayer
  const off = await walls();
  check(off.length >= 3 && off.every((c) => c[1] >= 0), `every card says how fast the climber meets the wall (${off.map((c) => c[1]).join(', ')} km/h)`);
  check(by(off, 'Soft') <= by(off, 'Static') && by(off, 'Static') <= by(off, 'Hard') && by(off, 'Soft') < by(off, 'Hard'), `a softer catch brings them in slower, a harder one faster (${off.map((c) => c[1]).join(', ')} km/h)`);
  const pushTo = async (v) => { await pick('push', [0, 0.5, 1.5].indexOf(v)); return walls(); };
  const jumped = await pushTo(1.5);
  check(by(jumped, 'Static') > by(off, 'Static') * 1.3, `jumping off brings them back harder (${by(off, 'Static')} -> ${by(jumped, 'Static')} km/h)`);
  // the mark on the card: amber from 13 km/h into the wall, red from 20; a warning is written nowhere but at its mark
  const lvl = await js(`(() => { const m = document.querySelector('#results .fc.on .wi[data-warn]'); return m ? (m.classList.contains('red') ? 'red' : 'amber') : 'none'; })()`), boxed = await js(`document.querySelectorAll('#results .al').length`), jkmh = by(jumped, 'Static');
  check((jkmh >= 21 ? lvl === 'red' : jkmh >= 14 && jkmh <= 19 ? lvl !== 'none' : jkmh <= 11 ? lvl !== 'red' : true) && boxed === 0, `and a hard meeting with the wall marks the fall, amber or red by its speed (${jkmh} km/h, ${lvl}, ${boxed} line(s) above the results)`);
  check(await js(`/Jumps off/.test(document.querySelector('#fpanel [data-k="push"][aria-checked="true"]').textContent) && document.querySelectorAll('#fpanel [data-k="push"][aria-checked="true"]').length === 1`), 'and the settings show the one way the climber comes off');
  const slipped = await pushTo(0);
  check(by(slipped, 'Static') < by(off, 'Static'), `slipping brings them back more gently (${by(slipped, 'Static')} km/h)`);
  const again = await pushTo(0.5);
  check(by(again, 'Static') === by(off, 'Static') && !(await js(`/swings into the wall/.test((document.querySelector('#results .al') || { textContent: '' }).textContent)`)), 'and the usual way gives the first answer back, without the warning');
  await mid('#fpanel [data-act="pick"][data-k="body"][data-i="0"]'); // leave the page where the next checks expect it
  // the caught rope is drawn piece by piece, each in the colour of its tension
  const pieces = await js(`[...document.querySelectorAll('#lLive path[stroke^="rgb("]')].map((p) => p.getAttribute('stroke'))`);
  const draws = await js(`document.querySelectorAll('#lLive circle[fill="#dfe5ff"]').length`);
  const onRock = await js(`document.querySelectorAll('#lLive .rub').length`);
  check(draws > 0 && pieces.length === draws + onRock + 1, `the caught rope is drawn in one piece more than it has quickdraws and places on the rock (${pieces.length} for ${draws} and ${onRock})`);
  check(await js(`[...document.querySelectorAll('#lLive text')].some((t) => t.textContent === 'Rope tension')`), 'with the scale for its colours');
  await shot(`${name}-5-results-open`);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(200);
  // speed: real time unless the slider says otherwise
  const thumb = () => js(`parseFloat(document.getElementById('thumb').style.left)`);
  // each timed second starts at the beginning of the fall, so that it cannot run into the end
  const rewind = async () => { const r = await js(`(() => { const t = document.getElementById('trk'); t.scrollIntoView({ block: 'center' }); const b = t.getBoundingClientRect(); return [b.left, b.top + b.height / 2]; })()`); await click(r[0] + 2, r[1]); };
  const run1s = async () => { if (await js(`document.querySelector('.playb').getAttribute('aria-label')`) === 'Pause') { await press('.playb'); } await rewind(); await press('.playb'); const t0 = await thumb(); await sleep(1000); const t1 = await thumb(); await press('.playb'); return t1 - t0; };
  check(await js(`document.getElementById('spdl').textContent`) === 'Real time' && await js(`document.getElementById('spd').value`) === '1', 'the fall runs in real time by default');
  const fast = await run1s();
  await js(`document.getElementById('spd').scrollIntoView({ block: 'center' })`);
  const sl = await js(`(() => { const r = document.getElementById('spd').getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; })()`);
  await click(sl[0] + sl[2] * 0.25, sl[1]);
  const set = +(await js(`document.getElementById('spd').value`));
  check(set < 0.6 && /× speed$/.test(await js(`document.getElementById('spdl').textContent`)), `the slider slows it down (to ${set})`);
  const slow = await run1s();
  check(+(await js(`document.getElementById('spd').value`)) === set, 'and keeps its place when the fall starts and stops');
  check(fast > 0 && slow / fast > set * 0.5 && slow / fast < set * 1.8, `a second of watching covers ${(slow / fast).toFixed(2)} times as much of the fall as before`);
  await press('.fold'); await sleep(400);
  check(await js(`document.querySelectorAll('.strip > svg').length >= 3`), 'the fold opens the charts');
  // every number is a file to download, not a table on the page
  check(await js(`document.querySelectorAll('.card.data [data-act="csv"]').length === 2 && !document.querySelector('table.t.full')`), 'every number is offered as two files, and the long table is gone');
  await hookFiles();
  const cardKN = +(await js(`(() => { const c = document.querySelector('.fc dl div:nth-child(3) dd b'); return c ? parseFloat(c.textContent) : 0; })()`));
  const falls = await file('.card.data [data-act="csv"][data-v="falls"]');
  check(falls.name === 'whipper-falls.csv' && falls.even && falls.head.length > 30 && falls.lines >= 2, `the first file is whipper-falls.csv: one line per fall (${falls.lines - 1}) under ${falls.head.length} headings`);
  const pk = +falls.row[falls.head.indexOf('peak_climber_kN')];
  check(Math.abs(pk - cardKN) < 0.051, `and the pull on the climber in it is the one on the first card (${pk} against ${cardKN} kN)`);
  const over = await file('.card.data [data-act="csv"][data-v="series"]');
  check(over.name === 'whipper-over-time.csv' && over.even && over.lines > 100 * (falls.lines - 1), `the second is whipper-over-time.csv with ${over.lines - 1} lines`);
  // every chart hands out its own table: time down the side, one column per fall
  check(await js(`document.querySelectorAll('.strip .tbl').length`) === 4 && await js(`document.querySelectorAll('.card h4 .tbl').length`) === 1, 'each of the four charts over time and the quickdraw chart has a table to download');
  const tb = await file('.strip [data-v="chart:climber_force_kN"]');
  const tmax = await js(`(async () => { const l = (await window.__blobs[0].text()).trim().split('\\r\\n').slice(1).map((x) => x.split(',').slice(1).map(Number)); return l[0].map((_, i) => Math.max(...l.map((r) => r[i] || 0))); })()`);
  check(tb.name === 'whipper-climber-kN.csv' && tb.even && tb.cols === falls.lines && tb.lines === 352 && Math.abs(tmax[0] - pk) < 0.03, `the climber's is whipper-climber-kN.csv: ${tb.cols - 1} falls side by side, 351 moments, and its largest value is the peak (${tmax[0]} kN)`);
  const qd = await file('.card h4 [data-v="draws"]');
  check(qd.name === 'whipper-quickdraw-peaks-kN.csv' && qd.even && qd.lines === await js(`window.ropefall.state().geo.draws.length`) + 1 && qd.cols === falls.lines, 'the quickdraws\' is one line per quickdraw');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'still no sideways scroll');
  await shot(`${name}-6-detailed`);
  // a 16 m wall with a heavier belayer, where only the soft catch pulls the belayer into the first quickdraw
  await send('Page.navigate', { url: URL_ + '?' + name + '#tab=results&s=1.2&wall=16&draws=3.5,5.5,7.5,9.5,11.5,13.5&climber=75&belayer=85&catches=braced,soft,hard' }); await sleep(2500);
  // every fall with a warning carries a mark, amber or red; pressing the mark opens the warning there and does not select the fall
  const marked = await js(`[...document.querySelectorAll('#results .fc')].findIndex((c) => c.querySelector('.wi[data-warn]'))`);
  check(marked > 0, 'a fall that is not selected has a warning mark on its card');
  const mlevel = await js(`document.querySelector('#results .fc:nth-child(${marked + 1}) .wi').classList.contains('red') ? 'red' : 'amber'`);
  const tipNow = () => js(`(() => { const t = document.getElementById('tip'); return t.classList.contains('on') && t.classList.contains('warnt') ? t.textContent : ''; })()`);
  const onBefore = await js(`document.querySelector('#results .fc.on').dataset.v`);
  await press(`#results .fc:nth-child(${marked + 1}) .wi`); await sleep(300);
  const tipText = await tipNow();
  check(/belayer|climber|rope/.test(tipText) && /\.$/.test(tipText) && await js(`document.querySelector('#results .fc.on').dataset.v`) === onBefore, `pressing the mark shows that fall's warning beside it, without selecting the fall (${mlevel}: ${tipText.slice(0, 70)}...)`);
  check(await js(`(() => { const t = document.getElementById('tip').getBoundingClientRect(); return t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight; })()`), 'and the whole of it is on the screen');
  await press('#results .rhead'); await sleep(250);
  check(await tipNow() === '', 'a press anywhere else closes it');
  await press(`#results .fc:nth-child(${marked + 1}) .fh span`); await sleep(300);
  check(await js(`document.querySelector('#results .fc.on .wi[data-warn]') !== null`) && await js(`document.querySelectorAll('#results .al').length`) === 0, `selecting that fall keeps its mark and writes no line above the results (${mlevel})`);
  await press('[data-act="look"][data-v="bars"]'); await sleep(300);
  const marksB = await js(`document.querySelectorAll('#results .wi[data-warn]').length`);
  await press('[data-act="look"][data-v="table"]'); await sleep(300);
  check(marksB > 0 && await js(`document.querySelectorAll('#results .wi[data-warn]').length`) > 0, 'the bars and the table carry the same marks');
  await press('[data-act="look"][data-v="cards"]'); await sleep(300);
  // a fall that reaches the ground is red, and written out
  await send('Page.navigate', { url: URL_ + '?' + name + 'g#tab=results&s=1.2&draws=3&above=7' }); await sleep(2500);
  check(await js(`document.querySelectorAll('#results .al').length === 0 && document.querySelector('#results .fc.on .wi').classList.contains('red')`), 'a fall that reaches the ground has a red mark, and no line above the results either');
  await press('#results .fc.on .wi'); await sleep(300);
  check(/hits the ground/.test(await tipNow()), 'its mark says that the climber hits the ground');
  await press('#results .rhead'); await sleep(250);
  await send('Page.navigate', { url: URL_ + '?' + name + '#tab=results&s=1.2&wall=16&draws=3.5,5.5,7.5,9.5,11.5,13.5&climber=75&belayer=85&catches=braced,soft,hard' }); await sleep(2500);
  // one main button: on the results it goes back to the wall, on the wall it simulates; nothing else does either
  const mainBtn = () => js(`[document.querySelector('#barRun button').textContent.trim(), document.querySelectorAll('[data-act="run"]').length, document.querySelectorAll('[data-act="tab"]').length, document.getElementById('results').hidden].join(' | ')`);
  check(await mainBtn() === 'Edit the wall | 0 | 1 | false', `on the results the one button is Edit the wall (${await mainBtn()})`);
  await press('#barRun button'); await sleep(400);
  check(await mainBtn() === 'Simulate | 1 | 0 | true', `it goes to the wall, where the one button is Simulate (${await mainBtn()})`);
  await press('#barRun button'); await sleep(600);
  check(await mainBtn() === 'Edit the wall | 0 | 1 | false' && await js(`document.getElementById('results').classList.contains('wait')`), 'and Simulate shows the results again, waiting for the fall once more');
  check(await ended(), 'until it has played');
  await js(`window.scrollTo(0, 0)`); await sleep(2500);
  await press('#results .fc:nth-child(1) .fh'); await sleep(300);
  check(await js(`document.querySelectorAll('#results .al').length`) === 0, 'and selecting the first again hides it');
  // the page's footer: the caveat and three links, each showing its section below them
  check(await js(`!document.querySelector('.infob') && !document.getElementById('foot') && [...document.querySelectorAll('.plinks button')].map((b) => b.textContent).join(' | ') === 'How it works | Concepts | Assumptions' && [...document.querySelectorAll('.psec')].every((x) => x.hidden)`), 'the footer links to how it works, the concepts and the assumptions, all folded away');
  const about = async (v) => { await js(`document.querySelector('.plinks [data-v="${v}"]').click()`); await sleep(900); return js(`[...document.querySelectorAll('.psec')].filter((x) => !x.hidden).map((x) => x.id).join(' ') + ' ' + (document.getElementById('${v}').getBoundingClientRect().top < innerHeight)`); };
  check(await about('how') === 'how true' && await js(`/Do not rely on it/.test(document.getElementById('how').textContent)`), 'How it works says what is simulated and not to rely on it');
  check(await about('assumptions') === 'assumptions true' && await js(`document.querySelectorAll('#assumptions tbody tr').length`) >= 10, 'Assumptions is a table, shown in place of the section before');
  check(await about('concepts') === 'concepts true' && await js(`document.querySelectorAll('#concepts dt').length`) >= 8, 'Concepts is a list of terms');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'and nothing sticks out sideways there');
  await shot(`${name}-6b-footer`);
  await js(`document.querySelector('.plinks [data-v="concepts"]').click()`); await sleep(200);
  check(await js(`[...document.querySelectorAll('.psec')].every((x) => x.hidden)`), 'the same link hides it again');
  await js(`window.scrollTo(0, 0)`); await sleep(200);
  // settings sets: one wall, up to six sets on it; a set holds one value for everything but the catch
  await send('Page.navigate', { url: URL_ + '?' + name + 's' }); await sleep(2500);
  const sets = () => js(`[...document.querySelectorAll('#fbar .sset')].map((b) => b.getAttribute('aria-label'))`);
  const runN = () => js(`window.ropefall.falls().length`);
  const catches = () => js(`[...document.querySelectorAll('#fpanel [data-act="catch"][aria-pressed="true"]')].map((b) => b.dataset.v).join(' ')`);
  const toggle = async (v) => { await mid(`#fpanel [data-act="catch"][data-v="${v}"]`); await press(`#fpanel [data-act="catch"][data-v="${v}"]`); };
  let ss = await sets();
  check(ss.length === 1 && ss[0] === 'Set A: Cobra · 70 kg belayer' && await runN() === 2, `the page starts with one set, run with two catches (${ss[0]})`);
  await press('#fbar .sset[data-v="0"]');
  check(await catches() === 'braced soft' && !(await js(`!!document.querySelector('#fpanel .sdrop')`)) && await js(`window.ropefall.state().sets[0].climber_kg === 70 && window.ropefall.state().sets[0].belayer_kg === 70`), 'it has the static belayer and the soft catch, and as the only set it cannot be removed');
  await toggle('hard'); // the checks below are about three catches in A
  await press('#fbar .sadd'); ss = await sets();
  check(ss.length === 2 && ss[1] === 'Set B: Same as A' && await js(`!document.getElementById('fpanel').hidden && document.querySelector('#fbar .sset.on').dataset.v === '1'`) && await runN() === 6, `copying it makes set B, shown with its settings open (${ss[1]}): six falls`);
  await group('gear'); await pick('rope', 1); ss = await sets();
  check(ss[1] === 'Set B: Joker' && ss[0] === 'Set A: Cobra · 70 kg belayer' && await js(`document.querySelectorAll('#fpanel [data-k="rope"][aria-checked="true"]').length`) === 1, `one value changed in B names it (${ss[1]}) and leaves A alone; a setting holds one value`);
  await group('catch');
  await toggle('braced'); await toggle('hard');
  check(await catches() === 'soft' && await runN() === 4, 'catches are deselected one by one: B with the soft catch alone makes four falls');
  await toggle('soft');
  check(await catches() === 'soft' && await runN() === 4, 'but never the last one');
  check(!(await js(`!!document.getElementById('sv_reaction')`)), 'what only the rescue catch needs is not shown without it');
  await toggle('rescue'); ss = await sets();
  check(await catches() === 'soft rescue' && await runN() === 5 && await js(`!!document.getElementById('sv_reaction') && !!document.getElementById('sv_ledge')`), 'the rescue catch is one of the catches and brings its two settings');
  check(/Joker · soft & rescue$/.test(ss[1]), `the set says which catches it has when they are not A's (${ss[1]})`);
  for (let i = 0; i < 4; i++) await press('#fbar .sadd');
  check((await sets()).length === 6 && await js(`document.querySelector('#fbar .sadd').disabled`) && await runN() === 13, 'six sets at most: then there is nothing more to copy');
  const barS = await js(`document.getElementById('bar').offsetHeight`); // the open settings hang below the bar and do not count
  check(await js(`document.documentElement.scrollWidth <= innerWidth`) && barS < 210, `six sets fit without scrolling sideways (the bar is ${barS}px)`);
  await shot(`${name}-7-sets`);
  for (let i = 5; i >= 2; i--) { await press(`#fbar .sset[data-v="${i}"]`); if (await js(`document.getElementById('fpanel').hidden`)) await press(`#fbar .sset[data-v="${i}"]`); await mid('#fpanel .sdrop'); await press('#fpanel .sdrop'); }
  ss = await sets();
  check(ss.length === 2 && /^Set B: Joker/.test(ss[1]) && await runN() === 5, `removing four leaves A and B (${ss.join(' | ')})`);
  await press('#barRun button'); await ended(); await sleep(400);
  // the results: one row per set, in it one card per fall of that set; the same panel for one set and for several
  const rowsOf = () => js(`[...document.querySelectorAll('#results .fr')].map((r) => r.querySelectorAll('.fc').length).join(' ')`);
  check(await rowsOf() === '3 2' && await js(`document.querySelectorAll('#results .fl[data-act="show"]').length`) === 2, `the results are a row of cards per set: three falls for A, two for B (${await rowsOf()})`);
  const onWall = () => js(`[...document.querySelectorAll('#stagetop .slegend button')].map((b) => b.textContent).join(', ')`);
  const cardNames = () => js(`[...document.querySelector('#results .fl[aria-pressed="true"]').parentElement.querySelectorAll('.fc .fh')].map((h) => h.title.split(': ').pop()).join(', ')`);
  const shown = () => js(`document.querySelector('#results .fl[aria-pressed="true"]').dataset.v`);
  check(await shown() === '1' && await onWall() === 'Soft catch, Rescue catch' && await cardNames() === 'Soft catch, Rescue catch', 'the set that was open is on the wall, with its own catches');
  await mid('#results .fl[data-v="0"]'); await press('#results .fl[data-v="0"]'); await sleep(400);
  check(await shown() === '0' && await onWall() === 'Static belayer, Soft catch, Hard catch' && await cardNames() === 'Static belayer, Soft catch, Hard catch' && /Cobra/.test(await js(`document.querySelector('#stagetop .sstep').textContent`)), 'pressing set A in the results changes the wall');
  await mid('#results .fc[data-v$="_rescue"]'); await press('#results .fc[data-v$="_rescue"]'); await sleep(400);
  check(await shown() === '1' && await js(`document.querySelector('#results .fc.on').dataset.v.endsWith('_rescue')`), 'pressing a card selects that fall and shows its set');
  // grouping and the three views: the same falls, sorted and drawn differently
  const seg = (act) => js(`[...document.querySelectorAll('#results [data-act="${act}"]')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' ')`);
  check(await seg('by') === 'Set* Catch Rope' && await seg('look') === 'Cards* Bars Table', `the results can be grouped by set, by catch and by what the sets differ in, and drawn three ways (${await seg('by')} | ${await seg('look')})`);
  await mid('#results [data-act="by"][data-v="catch"]'); await press('#results [data-act="by"][data-v="catch"]'); await sleep(300);
  check(await rowsOf() === '1 2 1 1', `grouped by catch there is a row per catch, with the sets that have it (${await rowsOf()})`);
  await press('#results [data-act="by"][data-v="rope"]'); await sleep(300);
  check(await rowsOf() === '3 2' && await js(`[...document.querySelectorAll('#results .fr')].map((r) => r.getAttribute('aria-label')).join(' | ')`) === 'Cobra | Joker', 'grouped by rope there is a row per rope');
  await press('#results [data-act="look"][data-v="bars"]'); await sleep(300);
  check(await js(`document.querySelectorAll('#results .mb').length`) >= 4 && await js(`document.querySelector('#results .mb').querySelectorAll('.ln').length`) === 5 && await js(`document.querySelectorAll('#results .ln.on').length === document.querySelectorAll('#results .mb').length`), 'as bars: a block per number with a line per fall, the selected fall marked in each');
  await press('#results [data-act="look"][data-v="table"]'); await sleep(300);
  check(await js(`document.querySelectorAll('#results .tc').length`) === 2 && await js(`document.querySelectorAll('#results .tr[data-act="focus"]').length`) === 5 && await js(`document.querySelectorAll('#results .tr.on').length`) === 1, 'as a table: a card per group with a row per fall');
  await press('#results .tr[data-v$="_soft"]'); await sleep(300);
  check(await js(`document.querySelector('#results .tr.on').dataset.v.endsWith('_soft')`), 'a row selects its fall');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'no sideways scroll in any of them');
  // the pull on the climber is also given in body weights, in every view
  await press('#results [data-act="look"][data-v="cards"]'); await sleep(300);
  const loadOf = await js(`(() => { const c = document.querySelector('#results .fc.on'); const kn = parseFloat(c.querySelector('dl div[title="Peak force on the climber"] dd b').textContent), x = parseFloat(c.querySelector('dl div[title^="Peak g-force on the climber"] dd b').textContent); const set = window.ropefall.state().sets[window.ropefall.falls().find((f) => f.id === c.dataset.v).set]; return [kn, x, set.climber_kg]; })()`);
  check(Math.abs(loadOf[1] - loadOf[0] * 1000 / (loadOf[2] * 9.81)) < 0.12, `a card gives the pull on the climber in body weights too (${loadOf[0]} kN on ${loadOf[2]} kg is ${loadOf[1]} ×)`);
  await press('#results [data-act="look"][data-v="cards"]'); await press('#results [data-act="by"][data-v="set"]'); await sleep(300);
  await mid('#results .fc[data-v$="_rescue"]'); await press('#results .fc[data-v$="_rescue"]'); await sleep(400);
  await js(`window.scrollTo(0, 0)`); await press('#stagetop .sstep [data-act="step"][data-d="1"]'); await sleep(400);
  check(await onWall() === 'Static belayer, Soft catch, Hard catch', 'the step on the wall goes on to the next set');
  await press('#stagetop .sstep [data-act="step"][data-d="1"]'); await sleep(400);
  await mid('.fold'); await press('.fold'); await sleep(400);
  const legend = await js(`[...document.querySelector('#results .legend').children].map((x) => x.textContent).join(', ')`);
  check(legend === 'Soft catch, Rescue catch' && /Charts and tables show set B/.test(await js(`document.querySelector('#results .fcap').textContent`)), `the charts are those of the set on the wall (${legend})`);
  await hookFiles();
  const sf = await file('.card.data [data-act="csv"][data-v="falls"]');
  const want = ['A: Cobra + 70 kg belayer - Static belayer', 'A: Cobra + 70 kg belayer - Soft catch', 'A: Cobra + 70 kg belayer - Hard catch', 'B: Joker - Soft catch', 'B: Joker - Rescue catch'];
  check(sf.even && sf.first.join('|') === want.join('|'), `the file holds every fall that was run, named by set and catch (${sf.first.join(' | ')})`);
  const st = await file('.strip [data-v="chart:climber_force_kN"]');
  check(st.even && st.head.slice(1).join('|') === want.join('|'), 'and a chart\'s table has a column for each of them');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'no sideways scroll with the grid');
  await js(`window.scrollTo(0, 0)`); await sleep(100);
  await shot(`${name}-7b-grid`);
  // the wall's height: a stepper beside the angle, up to 100 m with thirty quickdraws at most
  await send('Page.navigate', { url: URL_ + '?' + name + 'w#bar=0' }); await sleep(2500);
  const dock = () => js(`[...document.querySelectorAll('#dockBuild .dk')].map((d) => d.querySelector('.lab').textContent + ' ' + d.querySelector('output').textContent).join(' | ')`);
  const dock0 = await dock();
  check(/Wall height 25m/.test(dock0) && /Quickdraws 10/.test(dock0) && await js(`window.ropefall.state().geo.draws[0]`) === 3.3 && !(await js(`!!document.querySelector('[data-act="zoom"]')`)), `the wall starts 25 m high with ten quickdraws, the first one's carabiner 3 m up, and nothing to zoom (${dock0})`);
  await press('#dockBuild [data-act="wall"][data-d="1"]'); await sleep(300);
  const dock20 = await dock();
  check(/Wall height 30m/.test(dock20) && /Quickdraws 1[23]/.test(dock20), `one step up is 30 m, bolted on up at the same spacing (${dock20})`);
  for (let i = 0; i < 14; i++) { await press('#dockBuild [data-act="wall"][data-d="1"]'); await sleep(120); }
  await sleep(400);
  const dock100 = await dock();
  check(/Wall height 100m/.test(dock100) && /Quickdraws 30/.test(dock100) && await js(`document.querySelector('#dockBuild [data-act="wall"][data-d="1"]').disabled && document.querySelector('#dockBuild [data-act="qd"][data-d="1"]').disabled`), `it stops at 100 m and thirty quickdraws (${dock100})`);
  check(await js(`document.querySelectorAll('#lHandles .hd[data-h="draw"]').length`) === 30 && await js(`document.documentElement.scrollWidth <= innerWidth`), 'all thirty have a handle and nothing sticks out sideways');
  check(await js(`document.querySelector('[data-act="zoom"]').getAttribute('aria-label')`) === 'Zoom in on the fall', 'a tall wall is shown whole while it is set up, with a button to close in');
  const tRun = Date.now(); await press('#barRun button'); await sleep(2500);
  await ended();
  const tall = await js(`[...document.querySelectorAll('#results .fc')].map((c) => c.textContent.replace(/\\s+/g, ' ')).join(' || ')`);
  const up = (tall.match(/Ground\s*([\d.]+)/) || [])[1], kn = (tall.match(/Climber\s*([\d.]+)/) || [])[1];
  check(+up > 75 && +up < 95 && +kn > 1.5 && +kn < 2.6 && !/NaN/.test(tall), `a fall from the top of it stops ${up} m above the ground with ${kn} kN on the climber`);
  check(await js(`document.querySelector('[data-act="zoom"]').getAttribute('aria-label')`) === 'Zoom in on the fall', 'and the picture still shows the whole wall: it never closes in by itself');
  const ruler = async () => (await js(`[...document.querySelectorAll('#scene .hscale text')].map((t) => t.textContent).filter((t) => /^\\d+( m)?$/.test(t)).map((t) => parseInt(t)).join(',')`)).split(',').map(Number);
  const whole0 = await ruler();
  check(Math.min(...whole0) <= 10 && Math.max(...whole0) >= 90, `its scale runs from ${Math.min(...whole0)} to ${Math.max(...whole0)} m`);
  await press('[data-act="zoom"]'); await sleep(400);
  const near = await ruler();
  check(Math.min(...near) > 60 && Math.max(...near) >= 95 && await js(`document.querySelector('[data-act="zoom"]').getAttribute('aria-label')`) === 'Show the whole wall', `the button closes in on the fall: ${Math.min(...near)} to ${Math.max(...near)} m`);
  await press('[data-act="zoom"]'); await sleep(400);
  const whole = await ruler();
  check(Math.min(...whole) <= 10 && Math.max(...whole) >= 90, `the button brings back the whole wall (${Math.min(...whole)} to ${Math.max(...whole)} m)`);
  await shot(`${name}-8-tall`);
  await press('#barRun button'); await sleep(400);
  for (let i = 0; i < 18; i++) { await press('#dockBuild [data-act="wall"][data-d="-1"]'); await sleep(120); }
  await sleep(300);
  const dock8 = await dock();
  check(/Wall height 10m/.test(dock8) && await js(`document.querySelector('#dockBuild [data-act="wall"][data-d="-1"]').disabled`) && +dock8.match(/Quickdraws (\d+)/)[1] >= 2, `and down it stops at 10 m (${dock8})`);
  await press('[data-act="reset"]'); await sleep(500);
  check(await dock() === dock0, 'Reset brings back the wall it started with');
}
console.log(logs.length ? 'console output:\n  ' + logs.join('\n  ') : 'no console output, no exceptions');
check(!logs.some((l) => /EXCEPTION|^error/.test(l)), 'no script errors');
ws.close(); chrome.kill();
console.log(fails ? `${fails} check(s) failed` : 'all checks passed');
process.exit(fails ? 1 : 0);
