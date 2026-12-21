// Drives the built page in headless Chromium over the DevTools protocol: real pointer
// presses and drags, at a desk and a phone size. Needs only Node 22+ and chromium.
//   node tests/web/uitest.mjs [out-dir]        (serve out/ on port 8081 first: web/serve.sh)
// The desk and the phone pass run at the same time, each in its own browser (debug ports PORT and PORT + 1), and each
// pass is printed whole when it is done. The test waits for what it checks, not for fixed times, but where time itself is checked.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from './cdp.mjs';
const out = process.argv[2] || fileURLToPath(new URL('../../out/uitest', import.meta.url)); mkdirSync(out, { recursive: true });
const URL_ = process.env.WHIPPER_URL || 'http://localhost:8081/whipper.html';
const PORT = +process.env.WHIPPER_PORT || 9333; // another port for a second run at the same time (it uses this one and the next)
const PASS = process.env.WHIPPER_PASS; // desk or phone: one pass, in a process of its own; none: both, side by side
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
if (!PASS) {
  const t0 = Date.now();
  const passes = await Promise.all(['desk', 'phone'].map((p, i) => new Promise((res) => {
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url), out], { env: { ...process.env, WHIPPER_PASS: p, WHIPPER_PORT: String(PORT + i) } });
    let text = ''; c.stdout.on('data', (d) => { text += d; }); c.stderr.on('data', (d) => { text += d; });
    c.on('close', (code) => res({ p, text, code }));
  })));
  const logs = [];
  for (const { p, text, code } of passes) {
    const lines = text.split('\n').filter((l) => { if (!l.startsWith('@@logs ')) return true; logs.push(...JSON.parse(l.slice(7))); return false; });
    process.stdout.write(lines.join('\n') + (lines.at(-1) === '' ? '' : '\n'));
    fails += lines.filter((l) => l.startsWith('FAIL ')).length;
    if (code !== 0 && !lines.some((l) => l.startsWith('FAIL '))) { console.log(`FAIL the ${p} pass ended with code ${code}`); fails++; }
  }
  console.log(logs.length ? 'console output:\n  ' + logs.join('\n  ') : 'no console output, no exceptions');
  check(!logs.some((l) => /EXCEPTION|^error/.test(l)), 'no script errors');
  console.log(`${passes.reduce((n, x) => n + x.text.split('\n').filter((l) => /^(ok   |FAIL )/.test(l)).length, 0) + 1} checks in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(fails ? `${fails} check(s) failed` : 'all checks passed');
  process.exit(fails ? 1 : 0);
}
const logs = [];
const { send, js, until } = await chromium({ port: PORT, profile: `/tmp/whipper-chrome${PORT === 9333 ? '' : '-' + PORT}`, onEvent: (d) => {
  if (d.method === 'Runtime.consoleAPICalled') logs.push(d.params.type + ': ' + d.params.args.map((a) => a.value ?? a.description).join(' '));
  if (d.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
} });
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${out}/${name}.png`, Buffer.from(r.result.data, 'base64')); };
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse', ...extra });
const frames = () => js(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))`);
const turned = (v) => until(`window.whipper.state().view === '${v}' && !document.getElementById('scene').style.transition`, 3000); // the picture has turned like a door, and stands open // what a press did has been drawn
const settled = async () => { let at = null, n = 0; for (let i = 0; i < 400 && n < 5; i++) { const now = await js(`new Promise((r) => requestAnimationFrame(() => r(scrollX + ',' + scrollY)))`); n = now === at ? n + 1 : 0; at = now; } }; // the page has stopped scrolling
const click = async (x, y) => { await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); await frames(); };
const centre = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })()`);
const mid = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' })`); // clear of the bar that stays at the top
// the results say what they hold once the fall has played to its end
const ended = () => until(`!document.getElementById('results').classList.contains('wait')`);
// the film skips to just before its end once every fall is in, and plays the rest itself, so that it ends as it would
const toEnd = async () => { await until(`!window.whipper.all().some((f) => f.pending)`); await js(`(() => { const S = window.whipper.state(); if (S.playing) S.s = Math.max(S.s, +document.getElementById('trk').getAttribute('aria-valuemax') - 0.05); })()`); };
// load a page and wait until it has set itself up, with the results in when it opens on them
const READY = `!window.__stale && !!window.whipper && window.whipper.booted === true && !window.whipper.all().some((f) => f.pending) && (document.getElementById('results').hidden || !document.querySelector('#results .prog'))`;
const go = async (url, ready = READY, how = 'Page.navigate') => { await js(`window.__stale = true`).catch(() => {}); await send(how, how === 'Page.navigate' ? { url } : {}); if (!await until(ready)) throw new Error('the page did not get ready: ' + url); await frames(); };
const press = async (sel) => { const c = await js(`new Promise((done) => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return done(null); e.scrollIntoView({ inline: 'center', block: 'nearest' }); requestAnimationFrame(() => { const r = e.getBoundingClientRect(); done([r.left + r.width / 2, r.top + r.height / 2]); }); })`); if (!c) throw new Error('nothing matches ' + sel); await click(c[0], c[1]); }; // pressed where it is once the scroll is over, as by a hand
const drag = async (from, to) => { await mouse('mousePressed', from[0], from[1]); for (let i = 1; i <= 8; i++) await mouse('mouseMoved', from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await mouse('mouseReleased', to[0], to[1]); await frames(); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); // always the page as built last

for (const [name, w, h, mobile] of [['desk', 1440, 1000, false], ['phone', 390, 844, true]].filter((p) => p[0] === PASS)) {
  console.log(`--- ${name} ${w}x${h}`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await go(URL_ + '#t' + name + '&catches=braced,soft,hard&bar=1'); await go(null, READY, 'Page.reload');
  check(await js(`document.querySelectorAll('#fbar .sset').length === 1 && !!document.querySelector('#fbar .sadd')`), 'the row of sets is there: one set, and a button to copy it');
  // the page hands the browser a file: catch it on the way and read it (set up again after every load)
  const hookFiles = () => js(`window.__dl = []; window.__blobs = []; (() => { const make = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__blobs.push(b); return make(b); }; document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[download]'); if (a) { window.__dl.push(a.download); e.preventDefault(); } }, true); })()`);
  const file = async (sel) => { await js(`window.__dl.length = 0, window.__blobs.length = 0, document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`); await press(sel); await until(`window.__dl.length > 0 && window.__blobs.length > 0`, 5000); return js(`(async () => { const t = window.__blobs.length ? await window.__blobs[0].text() : '', lines = t.trim().split('\\r\\n'), cut = (x) => x.match(/("([^"]|"")*"|[^,]*)(,|$)/g).length - (x.endsWith(',') ? 0 : 1); return { name: window.__dl[0], cols: cut(lines[0]), lines: lines.length, head: lines[0].split(','), row: (lines[1] || '').split(','), first: lines.slice(1).map((l) => l.split(',')[0]), even: new Set(lines.map(cut)).size === 1 }; })()`); };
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
  const before = await js(`window.whipper.falls().length`);
  await press('#fpanel [data-act="catch"][data-v="rescue"]');
  const after = await js(`window.whipper.falls().length`);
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
  await press('#setbtn'); await frames();
  const h1 = await js(`document.getElementById('stage').getBoundingClientRect().height`);
  check(await js(`getComputedStyle(document.getElementById('fbar')).display === 'none'`), 'the row of sets folds away');
  check(mobile || h1 > h0, `the picture grows into the space (${Math.round(h0)} -> ${Math.round(h1)})`);
  await shot(`${name}-2-folded`);
  await press('#setbtn'); await frames();

  // drag handles in the picture: the wall's in Wall, then the quickdraws' in Quickdraws
  const handleList = () => js(`[...document.querySelectorAll('#lHandles .hd')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.h + (e.dataset.i || ''), r.left + r.width / 2, r.top + r.height / 2]; })`);
  const handles = await handleList();
  console.log('     handles:', handles.map((x) => x[0]).join(' | '));
  check(['tilt0', 'kink1', 'climber0', 'belayer0', 'slack0'].every((k) => handles.some((h) => h[0] === k)) && !handles.some((h) => h[0].startsWith('draw')), 'in Wall the turn handle, the top, the climber, the belayer and the slack have grips, the quickdraws none');
  // the heights of the fall are numbers on the rule at the left edge; the rope's turn, the slack and the belayer's distance are numbers with a line mark; no words for them in the picture
  const rule = await js(`(() => { const d = window.whipper.derived(), f = (v) => (Math.round(v * 10) / 10).toFixed(1), got = [...document.querySelectorAll('#scene .hrule .gp')].map((g) => g.dataset.m + ' ' + g.textContent).join(' | '); return [got, ['above ' + f(window.whipper.state().geo.above), 'free ' + f(d.freeFall), 'tight ' + f(d.tightY)].join(' | ')]; })()`);
  check(rule[0] === rule[1], `the rule gives the height above the last bolt, the free fall and where the rope comes tight (${rule[0]})`);
  // the numbers add up by hand: free fall = 2 × (above the last bolt + the last quickdraw) + slack; where the rope comes tight = the climber's harness height − free fall = the Overview's "Left to the ground"
  const sums = await js(`(() => { const d = window.whipper.derived(), g = window.whipper.state().geo, v = [...document.querySelectorAll('#meas .m .v')].map((e) => parseFloat(e.textContent)); return [Math.abs(d.freeFall - (2 * (g.above + d.lens[d.lens.length - 1]) + d.slack)) < 1e-9, Math.abs(v[1] - d.freeFall) < 0.051, Math.abs(v[3] - d.tightY) < 0.051, Math.abs(d.tightY - (d.yh - d.freeFall)) < 1e-9].join(); })()`);
  check(sums === 'true,true,true,true', `the free fall is twice the height above the last bolt and the quickdraw, plus the slack, and the Overview's numbers are the rule's (${sums})`);
  const marks = () => js(`[...document.querySelectorAll('#lLive .gp')].map((g) => g.dataset.m + ' ' + g.textContent).join(' | ')`);
  const words = () => js(`[...document.querySelectorAll('#scene text')].map((t) => t.textContent).filter((t) => /above the bolt|free fall|comes tight|slack|from the wall|in the middle|rope turns|belayer/.test(t)).join(' | ')`);
  const sideMarks = await marks();
  check(/^turn \d+° \| dist \d+\.\d m \| slack \d+\.\d m$/.test(sideMarks) && await words() === '', `the turn, the belayer's distance and the slack are numbers with a mark, with no words in the picture (${sideMarks})`);
  const outB = await js(`(() => { const d = window.whipper.derived(); return [d.belayOut, window.whipper.state().geo.belayX - d.P3[0][0]].map((v) => (Math.round(v * 10) / 10).toFixed(1)).join(); })()`);
  check(sideMarks.includes('dist ' + outB.split(',')[0] + ' m') && outB.split(',')[0] === outB.split(',')[1], `the belayer's distance is level, out from the wall, from the first bolt (${outB})`);
  // the i under Scroll to zoom opens a key to the marks; a tap on the key closes it
  const infoAt = () => js(`(() => { const i = document.querySelector('#stagetop .tinfo').getBoundingClientRect(), z = document.querySelector('#stagetop .ztog').getBoundingClientRect(); return [Math.round(i.left - z.left), Math.round(i.top - z.bottom) >= 4, document.querySelector('#stagetop .tinfo').getAttribute('aria-expanded'), !!document.getElementById('infop')].join(','); })()`);
  check(await infoAt() === '0,true,false,false', `the i stands under Scroll to zoom, and its key is closed (${await infoAt()})`);
  const keyRows = () => js(`[...document.querySelectorAll('#infop > div')].map((d) => d.textContent).join(' | ')`);
  await press('#stagetop .tinfo'); await frames();
  check(await keyRows() === 'Height above the last bolt | Last quickdraw | Free fall, straight down | Where the rope comes tight: harness height above the ground | How much the rope turns at a quickdraw | Slack | Belayer from the first bolt: out from the wall', `a tap on it opens the key, one line for each mark (${await keyRows()})`);
  await press('#infop'); await frames();
  check(await infoAt() === '0,true,false,false', 'a tap on the key closes it');
  await press('#stagetop .tinfo'); await frames(); await press('[data-act="view"][data-v="front"]'); await frames();
  check(await infoAt() === '0,true,false,false' && await js(`window.whipper.state().view`) === 'side', 'a tap outside the open key only closes it: Front is not chosen');
  const geo0 = await js(`document.getElementById('meas').textContent`);
  const esc = async () => { await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await frames(); };
  await group('gear'); await slide('slack_m', 0.6); await esc();
  check(geo0 !== await js(`document.getElementById('meas').textContent`) && await js(`[...document.querySelectorAll('#dockBuild .dk .lab')].map((l) => l.textContent).join(' | ')`) === 'Wall angle | Wall height | Quickdraws | Simulation time | Speed', 'the set\'s slack changes the measurements; the dock holds the wall, then the simulation time and speed');
  for (const hd0 of handles) {
    const hd = [hd0[0], ...(await centre(`#lHandles .hd[data-h="${hd0[0].replace(/\d+$/, '')}"][data-i="${hd0[0].match(/\d+$/)[0]}"] .ring`))]; // where it is now: the drags before it moved things
    const m0 = await js(`document.getElementById('meas').textContent + document.getElementById('qd').textContent + document.getElementById('dockBuild').textContent + document.getElementById('lLive').innerHTML.length`);
    await drag([hd[1], hd[2]], [hd[1] + 18, hd[2] - 26]);
    const m1 = await js(`document.getElementById('meas').textContent + document.getElementById('qd').textContent + document.getElementById('dockBuild').textContent + document.getElementById('lLive').innerHTML.length`);
    check(m0 !== m1, `dragging handle "${hd[0]}" changes the drawing`);
  }
  await press('#stagetop [data-act="tool"][data-v="qd"]'); await frames();
  const dh = (await handleList()).filter((h) => h[0].startsWith('draw'));
  check(dh.length === 10 && !(await handleList()).some((h) => h[0].startsWith('kink')), `in Quickdraws each quickdraw has a grip (${dh.length}) and the wall none`);
  const along0 = await js(`window.whipper.state().geo.draws.join()`);
  await drag([dh[3][1], dh[3][2]], [dh[3][1] + 4, dh[3][2] - 30]);
  check(along0 !== await js(`window.whipper.state().geo.draws.join()`), 'dragging a quickdraw moves it along the wall');
  const nq = await js(`window.whipper.state().geo.draws.length`), d5 = await centre('#lHandles .hd[data-h="draw"][data-i="5"] .ring');
  await drag([d5[0], d5[1]], [d5[0] + (mobile ? 150 : 220), d5[1] + 10]);
  check(await js(`window.whipper.state().geo.draws.length`) === nq - 1, 'pulled off the wall, a quickdraw comes off');
  await press('#stagetop [data-act="tool"][data-v="wall"]'); await frames();
  await shot(`${name}-3-dragged`);
  // the rope on the rock: a roof, where the loaded rope lies on its corners; the table names the rock
  await go(URL_ + '?' + name + 'k#shape=roof&bar=1');
  const rubs = await js(`document.querySelectorAll('#lLive .rub').length`), rockRows = await js(`document.querySelectorAll('#qd tr.rk').length`);
  const derivedRock = await js(`[window.whipper.derived().rocks.length, window.whipper.derived().contacts.length]`);
  check(rubs >= 1 && rubs === derivedRock[0] && rockRows === derivedRock[1], `on a roof the loaded rope lies on the rock at its corners (${rubs} corner(s), ${rockRows} contact(s) in the table)`);
  check(/^Rope on rock · 0\.06 m$/.test(await js(`document.querySelector('#qd tr.rk td').textContent`)) && await js(`[...document.querySelectorAll('#lLive text')].some((t) => /^rope on rock 0\.06 m, turns 67°$/.test(t.textContent))`),
    `the table and the picture give the contact's length: a sharp lip, 5 cm rounding times its turn (${await js(`document.querySelector('#qd tr.rk td').textContent`)})`);
  const holdRock = await js(`parseFloat(document.querySelector('#qd tr.rk td:last-child').title.replace(/^\\D+/, ''))`);
  await group('fine');
  await pick('rock', 2);
  const holdGranite = await js(`parseFloat(document.querySelector('#qd tr.rk td:last-child').title.replace(/^\\D+/, ''))`);
  check(holdGranite > holdRock + 0.005, `granite holds the rope back harder than limestone (tension ratio ${holdRock} -> ${holdGranite})`);
  check((await js(`document.querySelector('#qd tr.rk').textContent`)).includes('granite'), 'and the table names the rock');
  await press('#fbar .sset.on');
  // a lip that hangs below both quickdraws: the rope goes round its tip
  await go(URL_ + '?' + name + 'p#shape=lip&bar=1');
  check(await js(`document.querySelectorAll('#qd tr.rk').length`) === 1 && await js(`document.querySelectorAll('#lLive .rub').length`) === 1, 'shape=lip: the rope lies on the tip of the lip');
  // a lip rounded by kinks: a longer contact that holds more than the sharp roof's
  const roundLip = '4.287,16;6.035,16;6.138,16.018;6.228,16.07;6.295,16.15;6.331,16.248;7.874,25'; // shape=roof with its lip on a 0.3 m radius (tests/web/friction-study.js, case 5)
  await go(URL_ + '?' + name + 'q#kinks=' + roundLip + '&bar=1');
  const roundRow = await js(`document.querySelector('#qd tr.rk') ? [document.querySelector('#qd tr.rk td').textContent, parseFloat(document.querySelector('#qd tr.rk td:last-child').title.replace(/^\\D+/, ''))] : null`);
  check(roundRow && parseFloat(roundRow[0].replace(/^\D+/, '')) > 0.2 && roundRow[1] > holdRock + 0.1, `a rounded lip: a longer contact that holds more than the sharp one (${roundRow && roundRow[0]}, tension ratio ${roundRow && roundRow[1]} against ${holdRock})`);
  await go(URL_ + '?' + name + 'b#catches=braced,soft,hard&bar=1'); // the example again for what follows
  // quickdraw lengths: one of them, then all of them
  const lenOf = (i) => js(`document.querySelector('#qd [data-act="qlen"][data-i="${i}"]').parentNode.querySelector('output').textContent`);
  const fallNow = () => js(`parseFloat(document.querySelectorAll('#meas .m .v')[1].textContent)`);
  const top = await js(`document.querySelectorAll('#qd [data-act="qlen"][data-d="1"]').length - 1`), ff0 = await fallNow();
  // where the table and the page's end are before a quickdraw gets its own length: the way back must not push anything
  const place = () => js(`(() => { const t = document.querySelector('#qd table').getBoundingClientRect(), r = document.querySelector('#qd .qreset'); return [Math.round(t.top + scrollY), Math.round(t.height), document.documentElement.scrollHeight, getComputedStyle(r).visibility, r.closest('th').textContent.trim()].join(' | '); })()`);
  const still = await place();
  for (let i = 0; i < 4; i++) await press(`#qd [data-act="qlen"][data-i="${top}"][data-d="1"]`);
  const moved = await place();
  check(/hidden \| Length$/.test(still) && moved === still.replace('hidden', 'visible'), `a symbol behind "Length" brings the lengths back, and nothing on the page moves when it appears (${still} -> ${moved})`);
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
  await js(`window.scrollTo(0, 0)`); await frames();
  { // a quickdraw that goes or comes leaves the climber where they are: the height above the last quickdraw follows
    const who = () => js(`(() => { const D = window.whipper.derived(), g = window.whipper.state().geo; return [g.draws.length, g.above, +(D.P[D.P.length - 1][1] + g.above).toFixed(2)]; })()`);
    const a = await who();
    await press('[data-act="qd"][data-d="-1"]'); await frames(); const b = await who();
    await press('[data-act="qd"][data-d="1"]'); await frames(); const c = await who();
    check(b[0] === a[0] - 1 && Math.abs(b[2] - a[2]) < 0.011 && b[1] > a[1] + 0.5, `with the last quickdraw gone the climber stays ${a[2]} m up and is ${b[1]} m above the last one (was ${a[1]} m)`);
    check(c[0] === a[0] && Math.abs(c[2] - a[2]) < 0.011, `and with one more quickdraw below them they are still ${c[2]} m up, ${c[1]} m above the last one`);
  }
  await shot(`${name}-3b-rock`);
  const resetAt = () => js(`(() => { const t = document.getElementById('stage').getBoundingClientRect(), r = document.querySelector('#stagetop [data-act="reset"]').getBoundingClientRect(), others = [...document.querySelectorAll('#stagetop button')].filter((b) => b.dataset.act !== 'reset' && b.offsetParent); return [Math.round(r.left - t.left), Math.round(r.top - t.top), others.every((b) => b.getBoundingClientRect().left > r.right), Math.abs((r.left - t.left) - (r.top - t.top)) <= 2].join(','); })()`);
  const resetSide = await resetAt(), kSide = await js(`window.whipper.cam().k`);
  await press('[data-act="view"][data-v="front"]'); await turned('front');
  check(await js(`window.whipper.cam().k`) === kSide, `the wall is as high in Front as in Side (${kSide.toFixed(1)} px a metre)`);
  check(resetSide === await resetAt() && /,true,true$/.test(resetSide), `Reset is the leftmost control at the top, in the corner (left inset equals top inset), at the same place in Side and Front (${resetSide})`);
  // in Front the slack is not set: no grip and no number for it; the belayer's number is how far from the middle
  const frontMarks = await marks();
  check(/^(turn \d+° \| )*dist \d+\.\d m$/.test(frontMarks) && await words() === '' && !(await js(`!!document.querySelector('#lHandles .hd[data-h="slack"]')`)) && /^above \S+ \| free \S+ \| tight \S+$/.test(await js(`[...document.querySelectorAll('#scene .hrule .gp')].map((g) => g.dataset.m + ' ' + g.textContent).join(' | ')`)), `front view: the rule as in Side, the turn and the belayer's distance with a mark, no slack (${frontMarks})`);
  await press('#stagetop .tinfo'); await frames();
  check(/ \| Belayer from the first bolt: sideways$/.test(await keyRows()) && !/Slack/.test(await keyRows()), 'front view: the key says the belayer is measured sideways from the first bolt, and has no slack');
  await press('#infop .x'); await frames();
  check(await infoAt() === '0,true,false,false', 'and its ✕ closes it');
  const fh = await js(`[...document.querySelectorAll('#lHandles .hd[data-h="draw"]')].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })`);
  check(fh.length > 0, 'front view has quickdraw handles');
  if (fh.length) { const q0 = await js(`document.getElementById('qd').textContent`); await drag(fh[1], [fh[1][0] + 40, fh[1][1]]); check(q0 !== await js(`document.getElementById('qd').textContent`), 'front view: dragging a quickdraw sideways changes the table'); }
  // the wall seen from the front is 20 m wide; a quickdraw pulled off its side comes off
  check(await js(`Math.abs(document.getElementById('facehit').getAttribute('width') / window.whipper.cam().k - 20) < 0.01`), 'front view: the wall is 20 m wide');
  const nf = fh.length, ff = await centre('#lHandles .hd[data-h="draw"][data-i="0"] .ring');
  await drag([ff[0], ff[1]], [2, ff[1]]);
  check(await js(`window.whipper.state().geo.draws.length`) === nf - 1, 'front view: pulled off the side of the wall, a quickdraw comes off');
  await shot(`${name}-4-front`);
  await press('[data-act="view"][data-v="side"]'); await turned('side');

  // run; the Side | Front switch and the zoom toggle stay where they are in the picture
  const toolsAt = () => js(`['[data-act="view"][data-v="side"]', '[data-act="zoomtog"]'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(), t = document.getElementById('stage').getBoundingClientRect(); return Math.round(r.left - t.left) + ',' + Math.round(r.top - t.top); }).join(' ')`);
  const tools0 = await toolsAt();
  await press('#barRun button'); await settled(); await until(`!window.whipper.all().some((f) => f.pending)`); await frames(); // the falls are in while the film still plays
  const tools1 = await toolsAt();
  check(tools0 === tools1, `Simulate leaves Side | Front and the zoom toggle where they were (${tools0} -> ${tools1})`);
  // while the fall plays, the results stand there without what they say
  const waiting = await js(`(() => { const el = document.getElementById('results'), t = el.innerText.replace(/\\d+ sets?|\\d+ falls?|\\d+ kg|first 2 s/g, ''); return [el.classList.contains('wait'), el.querySelectorAll('.fc').length, (t.match(/\\d/g) || []).length, el.querySelectorAll('.wi[data-warn]').length, getComputedStyle(el, '::after').animationName, el.querySelector('.fold').disabled, /^simulating/.test(el.querySelector('.rmeta').textContent)].join(' | '); })()`);
  check(/^true \| [1-9]\d* \| 0 \| 0 \| wshim \| true \| true$/.test(waiting), `while the fall plays the cards stand there shimmering, with no number and no mark (${waiting})`);
  await press('[data-act="look"][data-v="bars"]'); await frames();
  const waitB = await js(`[document.getElementById('results').classList.contains('wait'), document.querySelectorAll('#results .bw').length > 0, [...document.querySelectorAll('#results .bw')].every((b) => b.textContent === '')].join(' ')`);
  await press('[data-act="look"][data-v="table"]'); await frames();
  const waitT = await js(`[document.getElementById('results').classList.contains('wait'), document.querySelectorAll('#results .tr .n').length > 0, [...document.querySelectorAll('#results .tr .n')].every((b) => b.textContent === '')].join(' ')`);
  await press('[data-act="look"][data-v="cards"]'); await frames();
  check(waitB === 'true true true' && waitT === 'true true true', `and so do the bars and the table (${waitB}; ${waitT})`);
  await js(`window.scrollTo(0, 0)`); // the presses above have moved a phone's page a little: back to the picture, as someone watching the fall has it
  await toEnd();
  check(await ended(), 'the fall plays to its end');
  await settled();
  check(await js(`Math.round(scrollY)`) === 0, 'when the fall has played, the page stays where it is');
  check(await js(`!document.getElementById('results').hidden && document.querySelectorAll('#results .fc').length >= 1 && /\\d\\.\\d/.test(document.querySelector('#results .fb dd b').textContent) && !document.querySelector('#results .fold').disabled`), 'then the results have their numbers, one card per fall');
  // the film says it with numbers and their marks, no words: at its end the fall and the lift on the rule, and the forces their peaks
  const filmWords = `[...document.querySelectorAll('#lStatic text, #lLive text')].map((t) => t.textContent).filter((t) => !/^[\\d.]+( m| kN| km\\/h|°)?$/.test(t)).join(' | ') || 'no words'`;
  const film = await js(`(() => { const S = window.whipper.state(), f = window.whipper.all().find((r) => r.id === S.focus) || window.whipper.all()[0], s = f.sc.summary, v = (m) => parseFloat(document.querySelector('#lLive .gp[data-m="' + m + '"]')?.textContent);
    const near = (a, b) => Math.abs(a - b) < 0.051;
    return [near(v('climber'), s.peak_climber_kN), near(v('belayer'), s.peak_belayer_kN), near(v('draw'), s.peak_top_draw_kN), near(v('fall'), s.total_fall_m), s.belayer_lift_m <= 0.08 || near(v('lift'), s.belayer_lift_m), !!document.querySelector('#lLive .gp[data-m="angle"]'), ${filmWords}].join(); })()`);
  check(film === 'true,true,true,true,true,true,no words', `the film at its end: the fall and the lift on the rule, the peak forces at the climber, the belayer and the last quickdraw, the wall's angle, all numbers with marks (${film})`);
  // the i is in the film too, at the same place, and opens the key to the film's marks; Escape closes it and stays in the film
  const sy = await js(`scrollY`); await js(`window.scrollTo(0, 0)`); await settled(); // the picture clear of the sticky bar (a phone has moved down to the results)
  check(await infoAt() === '0,true,false,false', `in the film the i stands under Scroll to zoom too, its key closed (${await infoAt()})`);
  await press('#stagetop .tinfo'); await frames();
  // the key has the marks this fall can draw in this view, each as a pill with a number, and focus stays on the i
  const filmKeyRows = `(() => { const rows = [...document.querySelectorAll('#infop > div')]; return rows.map((d) => d.querySelector('span').textContent).join(' | ') + ' / ' + (rows.every((d) => d.querySelector('svg .gp')) ? 'each with its pill' : 'not each with a pill'); })()`;
  const filmRows = await js(filmKeyRows), lifted = await js(`(window.whipper.all().find((r) => r.id === window.whipper.state().focus) || window.whipper.all()[0]).sc.summary.belayer_lift_m > 0.08`);
  check(new RegExp(`^Fallen: from the start to the lowest point so far \\| ${lifted ? 'Belayer lifted off the ground: the highest so far \\| ' : ''}Force on the climber, the belayer or the last quickdraw; at the end, the peak \\| (.* \\| )?Wall angle: leaning (out \\(overhang\\)|back \\(slab\\)) \\/ each with its pill$`).test(filmRows) && await js(`document.activeElement === document.querySelector('#stagetop .tinfo')`),
    `a tap on it opens the key to the film's marks, each as a pill with a number, and the i keeps the focus (${filmRows})`);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await frames();
  check(await infoAt() === '0,true,false,false' && await js(`window.whipper.state().tab`) === 'results', 'Escape closes it, and the film stays');
  // in Front too the film has no words, no angle of the whole wall, and its key no rows for it
  await press('[data-act="view"][data-v="front"]'); await turned('front'); await frames();
  const frontWords = await js(filmWords), frontAngle = await js(`!!document.querySelector('#lLive .gp[data-m="angle"]')`);
  await press('#stagetop .tinfo'); await frames();
  const frontRows = await js(filmKeyRows);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await frames();
  check(frontWords === 'no words' && !frontAngle && /^Fallen: .* \/ each with its pill$/.test(frontRows) && !/Wall angle/.test(frontRows), `in Front the film has numbers alone too, and its key no wall angle (${frontWords}; ${frontRows})`);
  await press('[data-act="view"][data-v="side"]'); await turned('side'); await frames();
  await js(`window.scrollTo(0, ${sy})`); await settled();
  check(await js(`document.getElementById('bar').classList.contains('folded')`), 'running folds the settings away');
  await press('#setbtn'); await frames();
  check(await js(`!document.getElementById('bar').classList.contains('folded') && !!document.querySelector('#fbar .sset')`), 'and the Settings button brings the same row back on the results');
  await group('people');
  const a0 = await js(`document.querySelector('.fcs').textContent`);
  // a fall is simulated only when Simulate is pressed: a setting changed on the results goes back to the wall and waits there
  const atWall = () => js(`[document.getElementById('results').hidden, document.querySelector('#barRun button').textContent.trim(), document.getElementById('stage').dataset.mode, window.whipper.state().playing].join(' | ')`);
  const people = async () => { if (await js(`document.getElementById('bar').classList.contains('folded')`)) { await press('#setbtn'); await frames(); } await group('people'); };
  // Simulate, then take the time line to its end, which is where the results get their numbers
  const resim = async () => { await press('#barRun button'); await settled(); await until(`!window.whipper.all().some((f) => f.pending)`); await frames(); const r = await js(`(() => { const t = document.getElementById('trk'); t.scrollIntoView({ block: 'center' }); const b = t.getBoundingClientRect(); return [b.right - 2, b.top + b.height / 2]; })()`); await click(r[0], r[1]); await ended(); await frames(); };
  const solved = await js(`window.whipper.stat.falls`);
  await slide('climber_kg', 78); await frames();
  const waits = await atWall();
  check(waits === 'true | Simulate | build | false', `changing a weight on the results shows no new result and no fall: the page is back on the wall, waiting for Simulate (${waits})`);
  await sleep(300); // time for a fall to be simulated, if one were
  check(await atWall() === waits && await js(`window.whipper.stat.falls`) === solved, 'and it stays that way, with no fall simulated meanwhile');
  await resim();
  check(a0 !== await js(`document.querySelector('.fcs').textContent`), 'Simulate then gives the fall with the new weight');
  // people or rigid weights: the third number on the selected card is the pull on the climber
  const pull = async () => parseFloat(await js(`document.querySelector('.fc.on dl div:nth-child(3) dd').textContent`));
  const soft = await pull();
  await people(); await pick('body', 1); await resim();
  const rigid = await pull();
  check(rigid > soft * 1.02, `rigid weights pull harder than people (${soft} -> ${rigid} kN)`);
  await people(); await pick('body', 0); await resim();
  check(await pull() === soft, 'and people again gives the first answer back');
  // the climber swings back into the wall: every card says how fast, and that follows the catch and how they came off
  const walls = async () => js(`[...document.querySelectorAll('.fc')].map((c) => [c.querySelector('.fh span').textContent, parseFloat((c.querySelector('dl div[title="Impact speed into the wall"] dd b') || { textContent: 'NaN' }).textContent)])`);
  const by = (cards, n) => (n === 'Static' ? cards[0] : cards.find((c) => c[0].includes(n)) || [])[1]; // the first card is the static belayer
  const off = await walls();
  check(off.length >= 3 && off.every((c) => c[1] >= 0), `every card says how fast the climber meets the wall (${off.map((c) => c[1]).join(', ')} km/h)`);
  check(by(off, 'Soft') <= by(off, 'Static') && by(off, 'Static') <= by(off, 'Hard') && by(off, 'Soft') < by(off, 'Hard'), `a softer catch brings them in slower, a harder one faster (${off.map((c) => c[1]).join(', ')} km/h)`);
  let pushShown = false;
  const pushTo = async (v) => { await people(); await pick('push', [0, 0.5, 1.5].indexOf(v)); if (v === 1.5) pushShown = await js(`/Jumps off/.test(document.querySelector('#fpanel [data-k="push"][aria-checked="true"]').textContent) && document.querySelectorAll('#fpanel [data-k="push"][aria-checked="true"]').length === 1`); await resim(); return walls(); };
  const jumped = await pushTo(1.5);
  check(by(jumped, 'Static') > by(off, 'Static') * 1.3, `jumping off brings them back harder (${by(off, 'Static')} -> ${by(jumped, 'Static')} km/h)`);
  // the mark on the card: the wall's warning is amber from 10 km/h into the wall, red from 15 km/h, by the speed as shown;
  // the mark has the worst warning's colour; a warning is written nowhere but at its mark
  const lvl = await js(`(() => { const m = document.querySelector('#results .fc.on .wi[data-warn]'); return m ? (m.classList.contains('red') ? 'red' : 'amber') : 'none'; })()`), boxed = await js(`document.querySelectorAll('#results .al').length`);
  const [wv, wlvl, worst] = await js(`(() => { const s = window.whipper.all().find((f) => f.id === document.querySelector('#results .fc.on').dataset.v).sc.summary, w = s.alerts.find((a) => /into the wall|meets the rock/.test(a.text)); return [s.climber_wall_hit ? s.climber_wall_hit.speed_m_s : 0, w ? w.level : 'none', s.warning_level || 'none']; })()`);
  const wallWant = Math.round(wv * 3.6) >= 15 ? 'red' : Math.round(wv * 3.6) >= 10 ? 'amber' : 'none';
  check(wlvl === wallWant && lvl === worst && boxed === 0, `and a hard meeting with the wall marks the fall, amber or red by its speed (${(wv * 3.6).toFixed(1)} km/h: ${wlvl}, the mark ${lvl}, ${boxed} line(s) above the results)`);
  check(pushShown, 'and the settings show the one way the climber comes off');
  const slipped = await pushTo(0);
  check(by(slipped, 'Static') < by(off, 'Static'), `slipping brings them back more gently (${by(slipped, 'Static')} km/h)`);
  const again = await pushTo(0.5);
  check(by(again, 'Static') === by(off, 'Static') && !(await js(`/swings into the wall/.test(document.querySelector('#results .fc').querySelector('.wi[data-warn]')?.getAttribute('aria-label') || '')`)), 'and the usual way gives the first answer back, without the warning');
  await people(); await mid('#fpanel [data-act="pick"][data-k="body"][data-i="0"]'); // leave the page where the next checks expect it: on the results, the settings open
  // the caught rope is drawn piece by piece, each in the colour of its tension
  const pieces = await js(`[...document.querySelectorAll('#lLive path[stroke^="rgb("]')].map((p) => p.getAttribute('stroke'))`);
  const draws = await js(`document.querySelectorAll('#lLive circle[fill="#dfe5ff"]').length`);
  const onRock = await js(`document.querySelectorAll('#lLive .rub').length`);
  check(draws > 0 && pieces.length === draws + onRock + 1, `the caught rope is drawn in one piece more than it has quickdraws and places on the rock (${pieces.length} for ${draws} and ${onRock})`);
  const kN = await js(`(() => { const t = [...document.querySelectorAll('#lLive text')]; return t.some((x) => x.textContent === 'Rope tension') ? 'a scale' : t.filter((x) => /kN$/.test(x.textContent)).map((x) => x.closest('.gp')?.dataset.m || 'on the rope').sort().join(' '); })()`);
  check(kN === 'belayer climber draw', `with no scale for its colours and no tension written on its pieces: three forces, at the climber, the belayer and the last quickdraw (${kN})`);
  await shot(`${name}-5-results-open`);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await frames();
  // speed: 1× unless the switch says otherwise; it changes only how fast the film plays
  const thumb = () => js(`parseFloat(document.getElementById('thumb').style.left)`);
  // each timed second starts at the beginning of the fall, so that it cannot run into the end
  const rewind = async () => { const r = await js(`(() => { const t = document.getElementById('trk'); t.scrollIntoView({ block: 'center' }); const b = t.getBoundingClientRect(); return [b.left, b.top + b.height / 2]; })()`); await click(r[0] + 2, r[1]); };
  const run1s = async () => { if (await js(`document.querySelector('.playb').getAttribute('aria-label')`) === 'Pause') { await press('.playb'); } await rewind(); await press('.playb'); const t0 = await thumb(); await sleep(1000); const t1 = await thumb(); await press('.playb'); return t1 - t0; };
  const speeds = await js(`[...document.querySelectorAll('#dockWatch [data-act="speed"]')].map((b) => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join(' ')`);
  check(speeds === '2× 1×* 0.5× 0.25×' && !(await js(`!!document.getElementById('spd')`)), `the speed is a switch, 1× by default (${speeds})`);
  const fast = await run1s();
  const fallsBefore = await js(`window.whipper.stat.falls`);
  await press('#dockWatch [data-act="speed"][data-v="0.25"]');
  check(await js(`window.whipper.state().speed`) === 0.25 && await js(`document.querySelector('#dockWatch [data-act="speed"][data-v="0.25"]').getAttribute('aria-checked')`) === 'true', 'a press on 0.25× sets it');
  const slow = await run1s();
  check(await js(`window.whipper.state().tab`) === 'results' && await js(`window.whipper.stat.falls`) === fallsBefore && await js(`window.whipper.state().speed`) === 0.25, 'and the results stay, nothing is simulated again, and it keeps its place when the fall starts and stops');
  check(fast > 0 && slow / fast > 0.25 * 0.5 && slow / fast < 0.25 * 1.8, `a second of watching covers ${(slow / fast).toFixed(2)} times as much of the fall as at 1×`);
  await press('#dockWatch [data-act="speed"][data-v="1"]');
  await press('.fold'); await frames();
  check(await js(`document.querySelectorAll('.strip > svg').length >= 3`), 'the fold opens the charts');
  // every number is a file to download, not a table on the page
  check(await js(`document.querySelectorAll('.card.data [data-act="csv"]').length === 2`), 'every number is offered as two files');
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
  check(tb.name === 'whipper-climber-kN.csv' && tb.even && tb.cols === falls.lines && tb.lines >= 352 && Math.abs(tmax[0] - pk) < 0.03, `the climber's is whipper-climber-kN.csv: ${tb.cols - 1} falls side by side, ${tb.lines - 1} moments (a fall is followed to its end), and its largest value is the peak (${tmax[0]} against ${pk} kN)`);
  const qd = await file('.card h4 [data-v="draws"]');
  check(qd.name === 'whipper-quickdraw-peaks-kN.csv' && qd.even && qd.lines === await js(`window.whipper.state().geo.draws.length`) + 1 && qd.cols === falls.lines, 'the quickdraws\' is one line per quickdraw');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'still no sideways scroll');
  await shot(`${name}-6-detailed`);
  // a 16 m wall with a heavier belayer, where only the soft catch pulls the belayer into the first quickdraw
  await go(URL_ + '?' + name + '#tab=results&s=1.2&wall=16&draws=3.5,5.5,7.5,9.5,11.5,13.5&climber=75&belayer=85&catches=braced,soft,hard&bar=1');
  // every fall with a warning carries a mark, amber or red; pressing the mark opens the warning there and does not select the fall
  const marked = await js(`[...document.querySelectorAll('#results .fc')].findIndex((c) => !c.classList.contains('on') && c.querySelector('.wi[data-warn]'))`);
  check(marked > 0, 'a fall that is not selected has a warning mark on its card');
  const mlevel = await js(`document.querySelector('#results .fc:nth-child(${marked + 1}) .wi').classList.contains('red') ? 'red' : 'amber'`);
  const tipNow = () => js(`(() => { const t = document.getElementById('tip'); return t.classList.contains('on') && t.classList.contains('warnt') ? t.textContent : ''; })()`);
  const onBefore = await js(`document.querySelector('#results .fc.on').dataset.v`);
  await press(`#results .fc:nth-child(${marked + 1}) .wi`); await frames();
  const tipText = await tipNow();
  check(/belayer|climber|rope/.test(tipText) && /\.$/.test(tipText) && await js(`document.querySelector('#results .fc.on').dataset.v`) === onBefore, `pressing the mark shows that fall's warning beside it, without selecting the fall (${mlevel}: ${tipText.slice(0, 70)}...)`);
  check(await js(`(() => { const t = document.getElementById('tip').getBoundingClientRect(); return t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight; })()`), 'and the whole of it is on the screen');
  await press('#results .rhead'); await frames();
  check(await tipNow() === '', 'a press anywhere else closes it');
  await press(`#results .fc:nth-child(${marked + 1}) .fh span`); await frames();
  check(await js(`document.querySelector('#results .fc.on .wi[data-warn]') !== null`) && await js(`document.querySelectorAll('#results .al').length`) === 0, `selecting that fall keeps its mark and writes no line above the results (${mlevel})`);
  await press('[data-act="look"][data-v="bars"]'); await frames();
  const marksB = await js(`document.querySelectorAll('#results .wi[data-warn]').length`);
  await press('[data-act="look"][data-v="table"]'); await frames();
  check(marksB > 0 && await js(`document.querySelectorAll('#results .wi[data-warn]').length`) > 0, 'the bars and the table carry the same marks');
  await press('[data-act="look"][data-v="cards"]'); await frames();
  // a fall that reaches the ground is red, and written out
  await go(URL_ + '?' + name + 'g#tab=results&s=1.2&draws=3&above=7&bar=1');
  check(await js(`document.querySelectorAll('#results .al').length === 0 && document.querySelector('#results .fc.on .wi').classList.contains('red')`), 'a fall that reaches the ground has a red mark, and no line above the results either');
  await press('#results .fc.on .wi'); await frames();
  check(/hits the ground/.test(await tipNow()), 'its mark says that the climber hits the ground');
  await press('#results .rhead'); await frames();
  // the soft catch touches down on the ground below 10 km/h: no warning, nothing red, and its wall impact speed is "–" wherever it stands
  await go(URL_ + '?' + name + 'g2#tab=results&draws=4&above=0.4&catches=braced,soft&detailed&bar=1');
  const touchDown = async () => js(`(() => { const f = window.whipper.all().find((x) => x.kind === 'soft'), s = f.sc.summary, at = (q) => document.querySelector('#results ' + q.replace('ID', f.id));
    const bar = [...document.querySelectorAll('#results .mb')].find((b) => /into the wall/.test(b.querySelector('h3').textContent)), wallBar = bar && bar.querySelector('[data-v="' + f.id + '"] .bw');
    const card = at('.fc[data-v="ID"]'), rows = card ? [...card.querySelectorAll('dl > div')] : [], hit = rows.find((d) => /hits it/.test(d.textContent)), wall = rows.find((d) => d.title === 'Impact speed into the wall'), tr = at('.tr[data-v="ID"]'), rw = at('tr.rw[data-v="ID"]');
    return { id: f.id, kmh: Math.round(s.ground_hit ? s.ground_hit.speed_m_s * 3.6 : NaN), level: s.warning_level || 'none', mark: !!document.querySelector('#results [data-warn="' + f.id + '"]'), red: document.querySelectorAll('#results .bad').length,
      card: card ? (hit ? (hit.className || 'plain') : 'no hits it') + ' ' + (wall ? wall.querySelector('dd b').textContent : 'no wall') : '', table: tr ? tr.querySelectorAll('.n')[4].textContent : '', bars: wallBar ? wallBar.textContent : '', side: rw ? rw.children[5].textContent : '' }; })()`);
  const tdCards = await touchDown();
  const look = async (v) => { await mid(`[data-act="look"][data-v="${v}"]`); await press(`[data-act="look"][data-v="${v}"]`); await frames(); };
  await look('table'); const tdTable = await touchDown();
  await look('bars'); const tdBars = await touchDown();
  await look('cards');
  await hookFiles(); await file('.card.data [data-act="csv"][data-v="falls"]');
  const tdFile = await js(`(async () => { const cells = (x) => x.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '')), l = (await window.__blobs[0].text()).trim().split('\\r\\n').map(cells), soft = l.find((r) => r[l[0].indexOf('catch')] === 'soft');
    return [soft[l[0].indexOf('into_wall_km_h')], soft[l[0].indexOf('ground_fall_m_s')]]; })()`);
  check(tdCards.kmh < 10 && tdCards.level === 'none' && !tdCards.mark && tdCards.red + tdTable.red + tdBars.red === 0 && tdCards.card === 'plain –' && tdTable.table === '–' && tdBars.bars === '–' && tdCards.side === '–' && tdFile[0] === '' && +tdFile[1] > 0,
    `a touch-down at ${tdCards.kmh} km/h: no warning, nothing red, the wall impact speed "–" on the card (${tdCards.card}), in the table (${tdTable.table}), the bars (${tdBars.bars}), side by side (${tdCards.side}) and blank in the file (${JSON.stringify(tdFile)})`);
  await go(URL_ + '?' + name + '#tab=results&s=1.2&wall=16&draws=3.5,5.5,7.5,9.5,11.5,13.5&climber=75&belayer=85&catches=braced,soft,hard&bar=1');
  // one main button: on the results it goes back to the wall, on the wall it simulates; nothing else does either
  const mainBtn = () => js(`[document.querySelector('#barRun button').textContent.trim(), document.querySelectorAll('[data-act="run"]').length, document.querySelectorAll('[data-act="tab"]').length, document.getElementById('results').hidden].join(' | ')`);
  check(await mainBtn() === 'Edit the wall | 0 | 1 | false', `on the results the one button is Edit the wall (${await mainBtn()})`);
  await press('#barRun button'); await settled();
  check(await mainBtn() === 'Simulate | 1 | 0 | true', `it goes to the wall, where the one button is Simulate (${await mainBtn()})`);
  await press('#stagetop .tinfo'); await frames();
  check(/^Height above the last bolt \| /.test(await keyRows()), 'there the i opens the key to the wall again');
  await press('#infop .x'); await frames();
  await press('#barRun button'); await settled();
  check(await mainBtn() === 'Edit the wall | 0 | 1 | false' && await js(`document.getElementById('results').classList.contains('wait')`), 'and Simulate shows the results again, waiting for the fall once more');
  await toEnd();
  check(await ended(), 'until it has played');
  await settled(); await js(`window.scrollTo(0, 0)`); await settled();
  await press('#results .fc:nth-child(1) .fh'); await frames();
  // the page's footer: the caveat and three links, each showing its section below them
  check(await js(`[...document.querySelectorAll('.plinks button')].map((b) => b.textContent).join(' | ') === 'How it works | Concepts | Assumptions' && [...document.querySelectorAll('.psec')].every((x) => x.hidden)`), 'the footer links to how it works, the concepts and the assumptions, all folded away');
  const about = async (v) => { await js(`document.querySelector('.plinks [data-v="${v}"]').click()`); await settled(); return js(`[...document.querySelectorAll('.psec')].filter((x) => !x.hidden).map((x) => x.id).join(' ') + ' ' + (document.getElementById('${v}').getBoundingClientRect().top < innerHeight)`); };
  check(await about('how') === 'how true' && await js(`/not for deciding what is safe/.test(document.getElementById('how').textContent)`), 'How it works says what is simulated and not to rely on it');
  check(await about('assumptions') === 'assumptions true' && await js(`document.querySelectorAll('#assumptions tbody tr').length`) >= 10, 'Assumptions is a table, shown in place of the section before');
  check(await about('concepts') === 'concepts true' && await js(`document.querySelectorAll('#concepts dt').length`) >= 8, 'Concepts is a list of terms');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'and nothing sticks out sideways there');
  await shot(`${name}-6b-footer`);
  await js(`document.querySelector('.plinks [data-v="concepts"]').click()`); await frames();
  check(await js(`[...document.querySelectorAll('.psec')].every((x) => x.hidden)`), 'the same link hides it again');
  await js(`window.scrollTo(0, 0)`); await frames();
  // settings sets: one wall, up to six sets on it; a set holds one value for everything but the catch
  await go(URL_ + '?' + name + 'c');
  check(await js(`document.getElementById('bar').classList.contains('folded') && document.getElementById('fpanel').hidden && document.querySelector('[data-act="bar"]').getAttribute('aria-expanded') === 'false'`), 'the page opens with the settings closed');
  await press('[data-act="bar"]'); await frames();
  check(await js(`!document.getElementById('bar').classList.contains('folded')`), 'the Settings button shows the row of sets');
  await go(URL_ + '?' + name + 's#bar=1');
  const sets = () => js(`[...document.querySelectorAll('#fbar .sset')].map((b) => b.getAttribute('aria-label'))`);
  const runN = () => js(`window.whipper.falls().length`);
  const catches = () => js(`[...document.querySelectorAll('#fpanel [data-act="catch"][aria-pressed="true"]')].map((b) => b.dataset.v).join(' ')`);
  const toggle = async (v) => { await mid(`#fpanel [data-act="catch"][data-v="${v}"]`); await press(`#fpanel [data-act="catch"][data-v="${v}"]`); };
  let ss = await sets();
  check(ss.length === 1 && ss[0] === 'Set A: Cobra · 70 kg belayer' && await runN() === 2, `the page starts with one set, run with two catches (${ss[0]})`);
  await press('#fbar .sset[data-v="0"]');
  check(await catches() === 'braced soft' && !(await js(`!!document.querySelector('#fpanel .sdrop')`)) && await js(`window.whipper.state().sets[0].climber_kg === 70 && window.whipper.state().sets[0].belayer_kg === 70`), 'it has the static belayer and the soft catch, and as the only set it cannot be removed');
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
  await press('#barRun button'); await toEnd(); await ended(); await settled();
  // the results: one row per set, in it one card per fall of that set; the same panel for one set and for several
  const rowsOf = () => js(`[...document.querySelectorAll('#results .fr')].map((r) => r.querySelectorAll('.fc').length).join(' ')`);
  check(await rowsOf() === '3 2' && await js(`document.querySelectorAll('#results .fl[data-act="show"]').length`) === 2, `the results are a row of cards per set: three falls for A, two for B (${await rowsOf()})`);
  // the catches of the set on the wall, read by stepping round them with the arrow in the picture (it ends where it began; a click by script, since the results may have the picture scrolled under the bar)
  const onWall = async () => { const names = []; for (let i = 0; i < 6; i++) { const n = await js(`document.querySelector('#stagetop .cstep span')?.textContent || ''`); if (!n || names.includes(n)) break; names.push(n); await js(`document.querySelector('#stagetop .cstep [data-act="stepf"][data-d="1"]').click()`); await frames(); } const order = ['Static catch', 'Soft catch', 'Hard catch', 'Rescue catch', 'Anchored catch']; return names.sort((a, b) => order.indexOf(a) - order.indexOf(b)).join(', '); }; // the round starts at the catch that is shown, which a set keeps from the one before
  const cardNames = () => js(`[...document.querySelector('#results .fl[aria-pressed="true"]').parentElement.querySelectorAll('.fc .fh')].map((h) => h.title.split(': ').pop()).join(', ')`);
  const shown = () => js(`document.querySelector('#results .fl[aria-pressed="true"]').dataset.v`);
  check(await shown() === '1' && await onWall() === 'Soft catch, Rescue catch' && await cardNames() === 'Soft catch, Rescue catch', 'the set that was open is on the wall, with its own catches');
  await mid('#results .fl[data-v="0"]'); await press('#results .fl[data-v="0"]'); await frames();
  check(await shown() === '0' && await onWall() === 'Static catch, Soft catch, Hard catch' && await cardNames() === 'Static catch, Soft catch, Hard catch' && /Cobra/.test(await js(`document.querySelector('#stagetop .sstep').textContent`)), 'pressing set A in the results changes the wall');
  if (mobile) { // on a phone the set and the catch are in the top row, left of Side | Front, the catch under the set, as wide as it
    const st = await js(`(() => { const s = [...document.querySelectorAll('#stagetop .sstep')].map((e) => e.getBoundingClientRect()), v = document.querySelector('#stagetop .tools.build .viewsw:not(.toolsw)').getBoundingClientRect();
      return [s.length, Math.round(s[0].top - v.top), Math.round(s[0].height - v.height), Math.round(s[1].top - s[0].bottom), Math.round(s[0].width - s[1].width), Math.round(s[0].left - s[1].left), s[0].right <= v.left].join(); })()`);
    check(/^2,0,0,[2-9],0,0,true$/.test(st), `on a phone the set and the catch are in the top row on the left, the set level with Side | Front and as high, the catch under it, as wide (${st})`);
  }
  await mid('#results .fc[data-v$="_rescue"]'); await press('#results .fc[data-v$="_rescue"]'); await frames();
  check(await shown() === '1' && await js(`document.querySelector('#results .fc.on').dataset.v.endsWith('_rescue')`), 'pressing a card selects that fall and shows its set');
  // grouping and the three views: the same falls, sorted and drawn differently
  const seg = (act) => js(`[...document.querySelectorAll('#results [data-act="${act}"]')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' ')`);
  check(await seg('by') === 'Set* Catch Rope' && await seg('look') === 'Cards* Bars Table', `the results can be grouped by set, by catch and by what the sets differ in, and drawn three ways (${await seg('by')} | ${await seg('look')})`);
  await mid('#results [data-act="by"][data-v="catch"]'); await press('#results [data-act="by"][data-v="catch"]'); await frames();
  check(await rowsOf() === '1 2 1 1', `grouped by catch there is a row per catch, with the sets that have it (${await rowsOf()})`);
  await press('#results [data-act="by"][data-v="rope"]'); await frames();
  check(await rowsOf() === '3 2' && await js(`[...document.querySelectorAll('#results .fr')].map((r) => r.getAttribute('aria-label')).join(' | ')`) === 'Cobra | Joker', 'grouped by rope there is a row per rope');
  await press('#results [data-act="look"][data-v="bars"]'); await frames();
  check(await js(`document.querySelectorAll('#results .mb').length`) >= 4 && await js(`document.querySelector('#results .mb').querySelectorAll('.ln').length`) === 5 && await js(`document.querySelectorAll('#results .ln.on').length === document.querySelectorAll('#results .mb').length`), 'as bars: a block per number with a line per fall, the selected fall marked in each');
  await press('#results [data-act="look"][data-v="table"]'); await frames();
  check(await js(`document.querySelectorAll('#results .tc').length`) === 2 && await js(`document.querySelectorAll('#results .tr[data-act="focus"]').length`) === 5 && await js(`document.querySelectorAll('#results .tr.on').length`) === 1, 'as a table: a card per group with a row per fall');
  await press('#results .tr[data-v$="_soft"]'); await frames();
  check(await js(`document.querySelector('#results .tr.on').dataset.v.endsWith('_soft')`), 'a row selects its fall');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'no sideways scroll in any of them');
  // the pull on the climber is also given in body weights, in every view
  await press('#results [data-act="look"][data-v="cards"]'); await frames();
  const loadOf = await js(`(() => { const c = document.querySelector('#results .fc.on'); const kn = parseFloat(c.querySelector('dl div[title="Peak force on the climber"] dd b').textContent), x = parseFloat(c.querySelector('dl div[title^="Peak g-force on the climber"] dd b').textContent); const set = window.whipper.state().sets[window.whipper.falls().find((f) => f.id === c.dataset.v).set]; return [kn, x, set.climber_kg]; })()`);
  check(Math.abs(loadOf[1] - loadOf[0] * 1000 / (loadOf[2] * 9.81)) < 0.12, `a card gives the pull on the climber in body weights too (${loadOf[0]} kN on ${loadOf[2]} kg is ${loadOf[1]} ×)`);
  await press('#results [data-act="look"][data-v="cards"]'); await press('#results [data-act="by"][data-v="set"]'); await frames();
  await mid('#results .fc[data-v$="_rescue"]'); await press('#results .fc[data-v$="_rescue"]'); await frames();
  await js(`window.scrollTo(0, 0)`); await press('#stagetop .sstep [data-act="step"][data-d="1"]'); await frames();
  check(await onWall() === 'Static catch, Soft catch, Hard catch', 'the step on the wall goes on to the next set');
  await press('#stagetop .sstep [data-act="step"][data-d="1"]'); await frames();
  await mid('.fold'); await press('.fold'); await frames();
  const legend = await js(`[...document.querySelector('#results .legend').children].map((x) => x.textContent).join(', ')`);
  check(legend === 'Soft catch, Rescue catch' && /Charts and tables show set B/.test(await js(`document.querySelector('#results .fcap').textContent`)), `the charts are those of the set on the wall (${legend})`);
  await hookFiles();
  const sf = await file('.card.data [data-act="csv"][data-v="falls"]');
  const want = ['A: Cobra + 70 kg belayer - Static catch', 'A: Cobra + 70 kg belayer - Soft catch', 'A: Cobra + 70 kg belayer - Hard catch', 'B: Joker - Soft catch', 'B: Joker - Rescue catch'];
  check(sf.even && sf.first.join('|') === want.join('|'), `the file holds every fall that was run, named by set and catch (${sf.first.join(' | ')})`);
  const st = await file('.strip [data-v="chart:climber_force_kN"]');
  check(st.even && st.head.slice(1).join('|') === want.join('|'), 'and a chart\'s table has a column for each of them');
  check(await js(`document.documentElement.scrollWidth <= innerWidth`), 'no sideways scroll with the grid');
  await js(`window.scrollTo(0, 0)`); await frames();
  await shot(`${name}-7b-grid`);
  // removing sets: "Remove sets" after Copy puts a cross in the place of each caret; a press removes; an Undo chip after Copy takes all of it back
  await go(URL_ + '?' + name + 'r#sets=5&open=catch&bar=1');
  const rs = () => js(`(() => { const S = window.whipper.state(); return { n: S.sets.length, cur: S.cur, ok: S.cur >= 0 && S.cur < S.sets.length && (S.focus == null || S.focus.startsWith('r' + S.sets[S.cur].uid + '_')) && (S.facet == null || !document.getElementById('fpanel').hidden), tab: S.tab }; })()`);
  const rowCarets = () => js(`[...document.querySelectorAll('#fbar .sset')].every((b) => b.querySelector('.chev') && !b.querySelector('.sx'))`);
  const rowCrosses = () => js(`[...document.querySelectorAll('#fbar .sset')].every((b) => b.querySelector('.sx') && !b.querySelector('.chev'))`);
  const tail = () => js(`[...document.querySelectorAll('#fbar > :not(.sset)')].map((b) => b.classList.contains('sadd') ? 'copy' : b.classList.contains('sundo') ? 'undo' : b.classList.contains('done') ? 'done' : 'remove').join(' ')`);
  const undoLabel = () => js(`document.querySelector('#fbar .sundo')?.getAttribute('aria-label') || ''`);
  const order = () => js(`window.whipper.state().sets.map((s) => s.belayer_kg + s.rope).join()`);
  const ORDER5 = '70cobra,70joker,60cobra,70cobra,60joker';
  const fbarH = await js(`document.getElementById('fbar').offsetHeight`);
  const fbarH0 = await js(`(() => { const b = document.querySelector('#fbar .srm'); b.style.display = 'none'; const h = document.getElementById('fbar').offsetHeight; b.style.display = ''; return h; })()`);
  check(fbarH <= fbarH0 && await js(`document.documentElement.scrollWidth <= innerWidth`), `with five sets the row is no taller with "Remove sets" in it (${fbarH0} -> ${fbarH}px)`);
  check(await rowCarets() && await tail() === 'copy remove' && !(await js(`document.getElementById('fpanel').hidden`)), 'with two or more sets "Remove sets" is there after Copy, and every set has its caret');
  await shot(`${name}-9a-row`);
  // one removal by "Remove set C" in the panel
  const c0 = await js(`JSON.stringify(window.whipper.state().sets[2])`);
  await press('#fbar .sset[data-v="2"]'); if (await js(`document.getElementById('fpanel').hidden`)) await press('#fbar .sset[data-v="2"]');
  await mid('#fpanel .sdrop'); await press('#fpanel .sdrop'); await js(`window.scrollTo(0, 0)`); await frames();
  const fbar4 = await js(`document.getElementById('fbar').offsetHeight`);
  check((await rs()).n === 4 && (await rs()).ok && await tail() === 'copy undo remove' && await undoLabel() === 'Bring back 1 set', 'after "Remove set C" an Undo chip stands right after Copy');
  check(fbar4 <= fbarH && await js(`document.documentElement.scrollWidth <= innerWidth`), `four sets with Undo are no taller than five sets were (${fbarH} -> ${fbar4}px)`);
  await shot(`${name}-9b-undo-one`);
  await press('#fbar .sundo');
  check((await rs()).n === 5 && (await rs()).ok && await js(`JSON.stringify(window.whipper.state().sets[2])`) === c0 && await tail() === 'copy remove' && await js(`document.activeElement.matches('#fbar .sset[data-v="2"]')`), 'Undo brings set C back in its place with all it held, the keyboard on it, and goes');
  // while removing
  await press('#fbar .srm');
  check(await rowCrosses() && await js(`document.getElementById('bar').classList.contains('removing') && document.querySelector('#fbar .done').textContent === 'Done' && document.getElementById('fpanel').hidden && !document.querySelector('#fbar .sadd')`), 'removing: a cross in the place of each caret, the button reads Done, the open settings close');
  await press('#fbar .sset[data-v="2"]'); await press('#fbar .sset[data-v="0"]');
  check((await rs()).n === 3 && (await rs()).ok && await js(`document.getElementById('fpanel').hidden && document.getElementById('bar').classList.contains('removing')`) && await tail() === 'undo done' && await undoLabel() === 'Bring back 2 sets', 'a press on a set removes it without opening its settings; one Undo for both stands before Done');
  await shot(`${name}-9c-removing-two`);
  await press('#fbar .done');
  check(await rowCarets() && await tail() === 'copy undo remove' && await undoLabel() === 'Bring back 2 sets', 'after Done the carets are back and Undo stays, right after Copy');
  await shot(`${name}-9d-done`);
  await press('#fbar .sundo');
  check((await rs()).n === 5 && (await rs()).ok && await order() === ORDER5 && await js(`document.activeElement.matches('#fbar .sset[data-v="0"]')`), 'one press brings both back, in their places, the keyboard on the first of them');
  await press('#fbar .srm'); for (let i = 0; i < 4; i++) await press('#fbar .sset.rmc');
  check((await rs()).n === 1 && (await rs()).ok && await rowCarets() && !(await js(`document.getElementById('bar').classList.contains('removing') || !!document.querySelector('#fbar .srm') || !!document.querySelector('#fbar .sx')`)) && await tail() === 'copy undo' && await undoLabel() === 'Bring back 4 sets', 'removing ends by itself at one set: no cross, no "Remove sets", the caret back, Undo for all four');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`); await frames();
  check((await rs()).n === 5 && (await rs()).ok && await order() === ORDER5 && await tail() === 'copy remove', 'Ctrl+Z brings all four back, in their order');
  await js(`document.querySelector('#fbar .sset[data-v="1"]').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))`); await frames();
  check((await rs()).n === 4 && (await rs()).ok && await js(`document.activeElement.matches('#fbar .sset[data-v="1"]')`) && await tail() === 'copy undo remove', 'Delete on a focused set removes it, and the keyboard stays at that place in the row');
  await mouse('mouseMoved', 5, 600, { buttons: 0 }); await sleep(2500);
  const stillThere = await js(`(() => { const b = document.querySelector('#fbar .sundo'); return !!b && !b.classList.contains('going'); })()`);
  await sleep(1700);
  const fading = await js(`(() => { const b = document.querySelector('#fbar .sundo'); return !!b && b.classList.contains('going') && +getComputedStyle(b).opacity < 1; })()`);
  await sleep(1500);
  check(stillThere && fading && await js(`!document.querySelector('#fbar .sundo')`), `Undo stands for three and a half seconds, fades out and is gone after five (${stillThere} ${fading})`);
  await frames();
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`); await frames();
  check(await tail() === 'copy remove' && (await rs()).n === 4, 'and then it is gone, and Ctrl+Z brings nothing back');
  await js(`document.querySelector('#fbar .sset[data-v="1"]').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))`); await frames();
  await press('#fbar .sadd');
  check((await rs()).n === 4 && await tail() === 'copy remove', 'copying a set ends the Undo');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await press('#barRun button'); await toEnd(); await ended(); await settled(); await js(`window.scrollTo(0, 0)`); await settled();
  if (await js(`document.getElementById('bar').classList.contains('folded')`)) await press('#setbtn');
  const n0 = await runN();
  await press('#fbar .srm'); await press('#fbar .sset[data-v="0"]'); await frames();
  check((await rs()).tab === 'setup' && (await rs()).ok && (await rs()).n === 3 && await runN() < n0 && await js(`document.querySelector('#barRun').textContent.trim()`) === 'Simulate', 'removing a set on the results goes back to the wall, where Simulate waits');
  await press('#fbar .sundo');
  check((await rs()).tab === 'setup' && (await rs()).n === 4 && (await rs()).ok && await runN() === n0, 'Undo brings it back on the wall, where Simulate waits');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  // the wall's height: a stepper beside the angle, 10 to 100 m high, thirty quickdraws at most
  await go(URL_ + '?' + name + 'w#bar=0');
  const dock = () => js(`[...document.querySelectorAll('#dockBuild .dk:not(.sim)')].map((d) => d.querySelector('.lab').textContent + ' ' + d.querySelector('output').textContent).join(' | ')`);
  const dock0 = await dock();
  const ztog = () => js(`document.querySelector('[data-act="zoomtog"]').getAttribute('aria-pressed')`);
  check(dock0 === 'Wall angle 10° | Wall height 25m | Quickdraws 10' && await js(`window.whipper.state().geo.draws[0]`) === 3.3 && await ztog() === 'false', `the wall starts 25 m high and 10° out with ten quickdraws, the first 3.3 m along it, and Scroll to zoom off (${dock0})`);
  await press('#dockBuild [data-act="wall"][data-d="1"]'); await frames();
  const dock20 = await dock();
  check(/Wall height 30m/.test(dock20) && /Quickdraws 10/.test(dock20) && Math.abs(await js(`(() => { const c = window.whipper.state().geo.ctrl; return c[c.length - 1][1]; })()`) - 30) < 1e-6, `one step up is 30 m high, the quickdraws spread over it (${dock20})`);
  for (let i = 0; i < 16; i++) await press('#dockBuild [data-act="wall"][data-d="1"]');
  for (let i = 0; i < 22; i++) await press('#dockBuild [data-act="qd"][data-d="1"]');
  await frames();
  const dock100 = await dock();
  check(/Wall height 100m/.test(dock100) && /Quickdraws 30/.test(dock100) && await js(`document.querySelector('#dockBuild [data-act="wall"][data-d="1"]').disabled && document.querySelector('#dockBuild [data-act="qd"][data-d="1"]').disabled`), `it stops at 100 m and thirty quickdraws, the steps greyed (${dock100})`);
  await press('#stagetop [data-act="tool"][data-v="qd"]'); await frames();
  check(await js(`document.querySelectorAll('#lHandles .hd[data-h="draw"]').length`) === 30 && await js(`document.documentElement.scrollWidth <= innerWidth`), 'all thirty have a grip and nothing sticks out sideways');
  // a drag on the 100 m wall with thirty quickdraws: frames drawn while the climber's grip moves
  if (!mobile) {
    const cg = await centre('#lHandles .hd[data-h="climber"] .ring');
    const fps = await js(`(async () => { let n = 0, on = true; const f = () => { n++; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); await new Promise((r) => setTimeout(r, 1000)); on = false; return n; })()`);
    await mouse('mousePressed', cg[0], cg[1]); const t0 = Date.now(); let moves = 0;
    const tick = js(`(async () => { let n = 0, on = true; const f = () => { n++; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); await new Promise((r) => setTimeout(r, 1500)); on = false; return n; })()`);
    while (Date.now() - t0 < 1400) { await mouse('mouseMoved', cg[0], cg[1] - 4 - (moves % 20)); moves++; await sleep(16); }
    const n = await tick; await mouse('mouseReleased', cg[0], cg[1] - 4); await frames();
    console.log(`     drag on 100 m with 30 quickdraws: ${(n / 1.5).toFixed(0)} frames/s while dragging (${fps} idle), ${moves} moves`);
  }
  await press('#stagetop [data-act="tool"][data-v="wall"]'); await frames();
  await press('#barRun button'); await settled();
  await toEnd(); await ended();
  const tall = await js(`[...document.querySelectorAll('#results .fc')].map((c) => c.textContent.replace(/\\s+/g, ' ')).join(' || ')`);
  const up = (tall.match(/Ground\s*([\d.]+)/) || [])[1], kn = (tall.match(/Climber\s*([\d.]+)/) || [])[1];
  check(+up > 75 && +up < 98 && +kn > 1.0 && +kn < 3 && !/NaN/.test(tall), `a fall from the top of it stops ${up} m above the ground with ${kn} kN on the climber`);
  const ruler = async () => (await js(`[...document.querySelectorAll('#scene .hscale text')].map((t) => t.textContent).filter((t) => /^\\d+( m)?$/.test(t)).map((t) => parseInt(t)).join(',')`)).split(',').map(Number);
  const whole0 = await ruler();
  check(Math.min(...whole0) <= 10 && Math.max(...whole0) >= 90 && await js(`window.whipper.cam().view`) === null, `the picture still shows the whole wall: it never closes in by itself (scale ${Math.min(...whole0)} to ${Math.max(...whole0)} m)`);
  await ended(); await settled(); await js(`window.scrollTo(0, 0)`); await settled(); // on a phone the page has moved down to the results by now: back up to the picture
  const sc0 = await centre('#stage'), k0 = await js(`window.whipper.cam().k`);
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: sc0[0], y: sc0[1], deltaX: 0, deltaY: -300 }); await frames(); await sleep(150); // time for the wheel to act, if it did
  check(await js(`window.whipper.cam().k`) === k0, 'with Scroll to zoom off the wheel leaves the picture alone');
  await press('[data-act="zoomtog"]'); await frames();
  for (let i = 0; i < 4; i++) { const kb = await js(`window.whipper.cam().k`); await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: sc0[0], y: sc0[1], deltaX: 0, deltaY: -300 }); await until(`window.whipper.cam().k !== ${kb}`, 2000); }
  const near = await ruler();
  check(await ztog() === 'true' && await js(`window.whipper.cam().k`) > k0 * 2 && Math.max(...near) - Math.min(...near) < 60, `turned on, the wheel closes in: ${Math.min(...near)} to ${Math.max(...near)} m`);
  await press('[data-act="zoomtog"]'); await until(`window.whipper.cam().k === ${k0}`, 3000); await frames();
  const whole = await ruler();
  check(Math.min(...whole) <= 10 && Math.max(...whole) >= 90 && await js(`window.whipper.cam().k`) === k0, `turned off, the whole wall is back (${Math.min(...whole)} to ${Math.max(...whole)} m)`);
  await shot(`${name}-8-tall`);
  await press('#barRun button'); await settled();
  for (let i = 0; i < 18; i++) await press('#dockBuild [data-act="wall"][data-d="-1"]');
  await frames();
  const dock8 = await dock();
  check(/Wall height 10m/.test(dock8) && await js(`document.querySelector('#dockBuild [data-act="wall"][data-d="-1"]').disabled`) && +dock8.match(/Quickdraws (\d+)/)[1] >= 2, `and down it stops at 10 m (${dock8})`);
  await press('[data-act="reset"]'); await frames();
  check(await dock() === dock0, 'Reset brings back the wall it started with');
  // the wall's shape: a press on its edge pulled aside makes a kink; a section's name picks it, and the dock steps its angle
  const fx = await js(`(() => { const r = document.getElementById('scene').getBoundingClientRect(), c = window.whipper.state().geo.ctrl, k = window.whipper.cam(); const p = [c[1][0] * 0.4, c[1][1] * 0.4]; return [r.left + k.ox + p[0] * k.k, r.top + k.gy - p[1] * k.k]; })()`);
  await drag(fx, [fx[0] - 60, fx[1]]);
  check(await js(`window.whipper.state().geo.ctrl.length`) === 3 && /^Wall angle/.test(await dock()), `pulling the wall's edge aside makes a kink: two sections (${await dock()})`);
  const sec = await js(`document.querySelectorAll('#lStatic .hd.lbl').length`);
  await press('#lStatic .hd.lbl[data-i="0"]'); await frames();
  const dsec = await dock();
  check(sec === 2 && /^Section 1 angle/.test(dsec), `each section is named on the rock; a press on a name picks it, and the dock steps its angle (${dsec})`);
  const sa0 = parseInt(dsec.match(/angle (-?\d+)/)[1]);
  await press('#dockBuild [data-act="ang"][data-d="1"]'); await frames();
  check(parseInt((await dock()).match(/angle (-?\d+)/)[1]) === sa0 + 1, 'and the step turns that section');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await frames();
  check(/^Wall angle/.test(await dock()), 'Escape goes back to the angle of the whole wall');
  await press('[data-act="reset"]'); await frames();
  // the default fall gives the numbers it gave when the engine laid the rope's way for itself (the belayer of the soft catch pushes the first carabiner up its sling, and is lifted 2.1 m, not 2.0), and since the body's spring is 8 kN/m, not 10: a tenth less in eight of the numbers
  // and since carabiner friction falls with the load to the power of a third, where it was 0.22: a tenth less on the belayer in two catches, a tenth more or less in four lengths
  await go(URL_ + '?' + name + 'n#tab=results&catches=braced,soft,hard,rescue&bar=1');
  const nums = await js(`window.whipper.all().map((f) => { const s = f.sc.summary; return [f.kind, s.peak_climber_kN, s.peak_belayer_kN, s.total_fall_m, s.lowest_height_m, s.rope_out_m, s.climber_wall_km_h].map((v, i) => (i ? v.toFixed(1) : v)).join(' '); }).join(' | ')`);
  check(nums === 'braced 2.5 1.4 7.3 15.1 22.4 9.6 | soft 2.1 1.1 8.0 14.5 22.4 8.1 | hard 2.7 1.6 7.0 15.5 22.4 10.5 | rescue 2.9 1.9 5.9 16.5 22.4 12.0', `the example gives the numbers it gave before (${nums})`);
  // a roof: every catch is simulated, and the rope lies on its corners
  await go(URL_ + '?' + name + 'o#tab=results&shape=roof&catches=braced,soft,hard,rescue&s=0&bar=1');
  const roof = await js(`[window.whipper.all().filter((f) => f.sc && !f.error).length, window.whipper.derived().rocks.length, document.querySelectorAll('#lLive .rub').length]`);
  check(roof[0] === 4 && roof[1] >= 1 && roof[2] === roof[1], `on a roof every catch is simulated, and the rope is drawn on the rock where it lies on it (${roof.join(', ')})`);
  // the anchored catch: the static belayer tied to a ground anchor, held within the sling; its card, its line in the file, its picture
  await go(URL_ + '?' + name + 'a#tab=results&catches=braced,anchored&bar=1'); await hookFiles();
  const anc = await js(`(() => { const a = window.whipper.all(), b = a.find((f) => f.kind === 'braced').sc.summary, t = a.find((f) => f.kind === 'anchored').sc.summary; return [t.belayer_travel_m, b.belayer_travel_m, t.peak_belayer_kN - b.peak_belayer_kN, t.peak_top_draw_kN - b.peak_top_draw_kN, document.querySelector('#results .fc[data-v$="_anchored"]')?.textContent || '']; })()`);
  check(anc[0] <= 0.3 + 1e-6 && anc[1] > 0.5 && anc[2] > 0 && anc[3] > 0 && /Anchored catch/.test(anc[4]), `the anchored catch can be chosen and simulated: its card is there, the belayer moves ${anc[0].toFixed(2)} m (free ${anc[1].toFixed(2)} m), the belayer and the last quickdraw take more`);
  await mid('#results .fc[data-v$="_anchored"]'); await press('#results .fc[data-v$="_anchored"]'); await frames();
  await press('.fold'); await frames();
  const af = await file('.card.data [data-act="csv"][data-v="falls"]'), col = af.head.indexOf('anchored_catch_sling_m');
  check(af.even && af.lines === 3 && af.first[1].endsWith('Anchored catch') && col > 0 && await js(`!!document.querySelector('#lLive .anchor')`), `the file has a line for it with its sling, and the picture shows the belayer tied to the ground (${af.first.join(' | ')})`);
  await shot(`${name}-anchored`);
  await group('catch');
  check(await js(`!!document.getElementById('sv_sling') && document.getElementById('sv_sling').value === '0.3'`), 'the anchored catch brings its anchor sling, 0.3 m');
  await slide('sling', 1); await esc(); await press('#barRun button'); await toEnd(); await ended();
  const a1 = await js(`window.whipper.all().find((f) => f.kind === 'anchored').sc.summary.belayer_travel_m`);
  check(await js(`window.whipper.state().sets[0].sling === 1`) && a1 > 0.3 && a1 <= 1 + 1e-6, `a longer sling lets the belayer move farther (${a1.toFixed(2)} m)`);
  // a ledge under the climber counts as ground
  await go(URL_ + '?' + name + 'l#tab=results&kinks=0,8;-2,8;-2,25&draws=3.3,5.3,7.3&above=4&bar=1');
  await press('#results .fc.on .wi'); await frames();
  check(/lands on a ledge 8\.0 m up at \d+ km\/h/.test(await tipNow()), `a ledge under the climber: the mark says they land on it (${(await tipNow()).slice(0, 60)})`);
  { // slabs, turning the wall, the first quickdraw's sling, the ground before the rope comes tight
    // a slab the climber slides down: no impact speed into the wall
    await go(URL_ + '?' + name + 's1#angle=-60&tab=results&bar=1');
    const slid = await js(`(() => { const s = window.whipper.all()[0].sc.summary; return [s.climber_on_slab, s.climber_slid_m, !!s.climber_stops, s.climber_wall_hit, document.querySelector('#results .fc.on dl > div:last-child dd').textContent]; })()`);
    check(slid[0] === true && slid[1] > 0.1 && !slid[2] && slid[3] === null && slid[4] === '–', `on a slab the climber slides down the rock and has no wall impact speed (${slid[1].toFixed(1)} m, wall ${slid[4]})`);
    // a slab so flat that friction holds the climber on the rock before the rope comes tight: said while building and on the card
    await go(URL_ + '?' + name + 's2#angle=-70&bar=1');
    const onRock = await js(`[[...document.querySelectorAll('#lLive text')].some((t) => t.textContent === 'stops on the rock'), /Slides down the rock/.test(document.getElementById('setup').textContent)]`);
    check(onRock[0] && onRock[1], `friction holds the climber on a flat slab: the picture says "stops on the rock", the Overview the slide (${onRock})`);
    await go(URL_ + '?' + name + 's3#angle=-70&tab=results&bar=1');
    const stopped = await js(`(() => { const s = window.whipper.all()[0].sc.summary, c = document.querySelector('#results .fc.on'); return [!!s.climber_stops, c.querySelector('.fnote')?.textContent || '', [...c.querySelectorAll('dl > div')].filter((d) => d.classList.contains('na')).length]; })()`);
    check(stopped[0] && /^The climber stops on the rock after \d+\.\d m\. The rope does not come tight\.$/.test(stopped[1]) && stopped[2] === 4, `and the card says where they stop, with no forces (${stopped[1]}, ${stopped[2]} numbers left out)`);
    // turning the wall keeps the height of every kink
    await go(URL_ + '?' + name + 's4#shape=roof&bar=1');
    const ctrl0 = await js(`window.whipper.state().geo.ctrl.map((p) => p.slice())`);
    for (let i = 0; i < 3; i++) { await press('#dockBuild [data-act="lean"][data-d="1"]'); await frames(); }
    const ctrl1 = await js(`window.whipper.state().geo.ctrl`), leanOf = (c) => Math.atan2(c.at(-1)[0] - c[0][0], c.at(-1)[1] - c[0][1]) * 180 / Math.PI;
    check(ctrl1.length === ctrl0.length && ctrl1.every((p, i) => p[1] === ctrl0[i][1]) && Math.round(leanOf(ctrl1)) === Math.round(leanOf(ctrl0)) + 3, `turning the wall 3° keeps the height of every kink (${ctrl1.map((p) => p[1].toFixed(2)).join(', ')} m)`);
    // a belayer pulled into a long first quickdraw pushes its carabiner up the rope until the sling is taut, and stops 0.3 m short of it
    await go(URL_ + '?' + name + 's5#len=1.2&belayx=0.9&climber=95&belayer=50&above=3&catches=braced&tab=results&bar=1');
    const sling = await js(`(() => { const D = window.whipper.derived(), f = window.whipper.all()[0], raw = f.sc.raw, b0 = D.route.draws[0]; let best = 9, cb = 0;
      raw.belayerAlong.forEach((al, j) => { const c = [raw.pointsAt[0][0][j], raw.pointsAt[0][1][j], raw.pointsAt[0][2][j]], B = [D.belay3[0] + D.hd3[0] * al, D.belay3[1] + raw.belayerUp[j], D.belay3[2] + D.hd3[2] * al], d = Math.hypot(c[0] - B[0], c[1] - B[1], c[2] - B[2]); if (d < best) { best = d; cb = Math.hypot(c[0] - b0[0], c[1] - b0[1], c[2] - b0[2]); } });
      return [!!f.sc.summary.belayer_hit, best, cb, D.route.drawLengths[0]]; })()`);
    check(sling[0] && Math.abs(sling[1] - 0.3) < 0.02 && Math.abs(sling[2] - sling[3]) < 0.01, `a belayer pulled into a ${sling[3]} m first quickdraw stops ${sling[1].toFixed(2)} m short of its carabiner, the sling taut (${sling[2].toFixed(2)} m)`);
    // a belayer behind the first bolt under an overhang is pulled out from the wall: they swing out past the bolt and back
    await go(URL_ + '?' + name + 's7#angle=40&belayx=0&catches=braced&tab=results&bar=1');
    const swing = await js(`(() => { const D = window.whipper.derived(), s = window.whipper.all()[0].sc, out = s.series.belayer_along_m.map((al) => D.belay3[0] + D.hd3[0] * al - D.P3[0][0]), far = out.indexOf(Math.max(...out));
      return [D.belayOut, out[far], Math.min(...out.slice(far))]; })()`);
    check(swing[0] < -0.3 && swing[1] > 0.5 && swing[2] < 0, `a belayer ${(-swing[0]).toFixed(1)} m behind the first bolt under a 40° overhang swings out ${swing[1].toFixed(1)} m past it and back (to ${swing[2].toFixed(1)} m)`);
    // a fall that reaches the ground before the rope comes tight is said while building
    await go(URL_ + '?' + name + 's6#draws=2&above=3&bar=1');
    const first = await js(`[window.whipper.derived().hitsGround, [...document.querySelectorAll('#lLive text')].some((t) => t.textContent === 'hits the ground first'), /Hits the ground/.test(document.getElementById('setup').textContent)]`);
    check(first.every(Boolean), `one quickdraw low down and the climber 3 m above it: "hits the ground first" in the picture and the Overview (${first})`);
  }
  // simulation time: 4 s by default; the fall is simulated exactly that long, even with a belayer still sliding far out
  await go(URL_ + '?' + name + 'f#belayx=20&bar=1');
  await press('#barRun button'); await settled(); await js(`window.scrollTo(0, 0)`);
  const len = async () => { await until(`!window.whipper.all().some((f) => f.pending)`); return js(`window.whipper.all().map((f) => (f.sc.summary.ground_hit ? 'ground ' : '') + (f.sc.series.climber_height_m.length - 1) * 0.01)`); };
  const lasts = (a, t) => a.every((x) => (/^ground/.test(x) ? parseFloat(x.slice(7)) <= t + 0.011 : Math.abs(x - t) < 0.011)) && a.some((x) => !/^ground/.test(x)); // a fall that lands ends there
  const far = await len();
  check(await js(`window.whipper.state().geo.belayX`) === 20 && await js(`document.querySelector('#dockWatch [data-act="time"] + output').textContent`) === '4s' && lasts(far, 4), `a belayer 20 m out is simulated for the 4 s simulation time (${far.join(', ')} s)`);
  await toEnd();
  check(await ended() && await js(`(() => { const S = window.whipper.state(), f = window.whipper.all()[0].sc; return S.s >= f.summary.free_fall_time_s + 4 - 0.02; })()`), 'and the fall plays to that end');
  const tn0 = await js(`window.whipper.stat.falls`);
  await press('#dockWatch [data-act="time"][data-d="1"]'); await frames();
  const secs = (a) => a.map((x) => parseFloat(String(x).replace('ground ', '')));
  const tStill = await len();
  check(await js(`[window.whipper.state().tab, window.whipper.state().time].join(' ')`) === 'results 5' && await js(`window.whipper.stat.falls`) === tn0 && tStill.join() === far.join(), `one second more is only a setting: the results and their ${tStill.join(', ')} s stay, nothing is simulated`);
  await press('.playb'); await frames();
  const re5 = await len();
  check(secs(re5).every((t) => t <= 5.011) && Math.max(...secs(re5)) > 4.011 && await js(`window.whipper.state().tab`) === 'results', `play then simulates with the new time, up to 5 s, a fall that lands ending there (${re5.join(', ')} s)`);
  await press('#barRun button'); await settled(); // Edit the wall
  await press('#dockBuild [data-act="time"][data-d="1"]'); await frames();
  check(await js(`[window.whipper.state().tab, window.whipper.state().time, document.querySelector('#dockBuild [data-act="time"] + output').textContent, !!document.querySelector('#dockBuild [data-act="speed"][data-v="1"][aria-checked="true"]')].join(' ')`) === 'setup 6 6s true', 'on the wall the same two controls sit right of Quickdraws, and a second more there is for the next Simulate');
  await press('#barRun button'); await settled(); await toEnd(); await ended();
  const more = await len();
  check(more.every((x) => parseFloat(String(x).replace('ground ', '')) <= 6.011) && Math.max(...more.map((x) => parseFloat(String(x).replace('ground ', '')))) > 4.011, `and the next simulation goes on longer, up to 6 s, a fall that lands ending there (${more.join(', ')} s)`);
  // press and hold: + repeats while held; the simulation time is only a setting, simulated with at the next play
  const holdDown = async (sel, ms) => { await js(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' })`); const c = await centre(sel); await mouse('mousePressed', c[0], c[1]); await sleep(ms); const mid_ = await js(`[window.whipper.state().time, window.whipper.stat.falls]`); await mouse('mouseReleased', c[0], c[1]); await sleep(100); return mid_; };
  await settled();
  const ho_t0 = await js(`window.whipper.state().time`), ho_n0 = await js(`window.whipper.stat.falls`);
  const ho_held = await holdDown('#dockWatch [data-act="time"][data-d="1"]', 1300);
  await sleep(300); // time for a fall to be simulated after letting go, if one were
  const ho_n1 = await js(`window.whipper.stat.falls`), ho_t1 = await js(`window.whipper.state().time`), ho_nf = await js(`window.whipper.all().length`);
  check(ho_t1 - ho_t0 >= 5 && ho_t1 - ho_held[0] <= 1 && ho_t1 >= ho_held[0] && ho_held[1] === ho_n0 && ho_n1 === ho_n0 && await js(`window.whipper.state().tab`) === 'results',
    `holding + on Simulation time steps it on (${ho_t0} -> ${ho_t1} s), shown as it goes, and nothing is simulated, held or let go`);
  await press('.playb'); await frames();
  const ho_len = await len(), ho_n2 = await js(`window.whipper.stat.falls`);
  check(ho_n2 - ho_n0 === ho_nf && await js(`window.whipper.state().simTime`) === ho_t1 && secs(ho_len).every((t) => t <= ho_t1 + 0.011), `play simulates the falls once with it, a fall that lands ending there (${ho_n2 - ho_n0} falls for ${ho_nf}; ${ho_len.join(', ')} s)`);
  await press('#barRun button'); await settled(); // Edit the wall
  const ho_h0 = await js(`window.whipper.state().geo.ctrl.at(-1)[1]`);
  await holdDown('#dockBuild [data-act="wall"][data-d="1"]', 1000);
  const ho_h1 = await js(`window.whipper.state().geo.ctrl.at(-1)[1]`), ho_h2 = await js(`window.whipper.state().geo.ctrl.at(-1)[1]`);
  check(ho_h1 - ho_h0 >= 4 && ho_h1 === ho_h2 && await js(`document.querySelector('#dockBuild [data-act="wall"] + output').textContent`) === Math.round(ho_h1) + 'm', `holding + on Wall height raises it step by step and stops when let go (${Math.round(ho_h0)} -> ${Math.round(ho_h1)} m)`);
  await go(URL_ + '?' + name + 'g#tab=results&time=60&bar=1'); await ended();
  const sixty = await len();
  check(lasts(sixty, 60) && await js(`document.querySelector('#dockWatch [data-act="time"][data-d="1"]').disabled`), `time=60 in the address: 60 s, and no more (${sixty.join(', ')} s)`);
  if (mobile) continue;
  // the fixes after the review of 17 December, at the desk only
  const key = async (k) => { const vk = { Enter: 13, ' ': 32, ArrowUp: 38, Escape: 27 }[k] || 0; await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: vk, text: k === 'Enter' ? '\r' : k === ' ' ? ' ' : undefined }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: vk }); await frames(); };
  // a press on the wall's edge just beside a kink takes that kink, from where it is
  await go(URL_ + '?' + name + 'k2#shape=lip');
  const kp = await js(`(() => { const c = window.whipper.state().geo.ctrl, k = window.whipper.cam(), r = document.getElementById('scene').getBoundingClientRect(), a = c[2], near = Math.max(0.4, 16 / k.k);
    for (let t = 0.02; t < near * 0.9; t += 0.02) for (const b of [c[1], c[3]]) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), x = r.left + k.ox + (a[0] + (b[0] - a[0]) * t / L) * k.k, y = r.top + k.gy - (a[1] + (b[1] - a[1]) * t / L) * k.k; if (document.elementFromPoint(x, y)?.id === 'facehit') return [x, y, t.toFixed(2), c.length, a[0], a[1]]; } // the edge just past the kink's grip
    return [0, 0, 'none', c.length, a[0], a[1]]; })()`);
  await mouse('mousePressed', kp[0], kp[1]); for (let i = 1; i <= 6; i++) await mouse('mouseMoved', kp[0] + i, kp[1]);
  const kq = await js(`(() => { const c = window.whipper.state().geo.ctrl; return [c.length, c[2][0], c[2][1]]; })()`);
  await mouse('mouseReleased', kp[0] + 6, kp[1]); await frames();
  const kmove = Math.hypot(kq[1] - kp[4], kq[2] - kp[5]);
  check(kp[2] !== 'none' && kq[0] === kp[3] && kmove < 0.5, `pressed on the edge ${kp[2]} m from kink 2 and moved 6 px, the kink moves ${kmove.toFixed(2)} m with the hand`);
  // the arrow keys keep the keyboard on the quickdraw they move, also when it hops over its neighbour
  await go(URL_ + '?' + name + 'k3');
  await press('#stagetop [data-act="tool"][data-v="qd"]'); await frames();
  const q1 = await js(`window.whipper.state().geo.ids[0]`), q2s = await js(`window.whipper.state().geo.draws[1]`);
  await js(`document.querySelector('#lHandles .hd[data-h="draw"][data-i="0"]').focus()`);
  const held = new Set();
  for (let i = 0; i < 22; i++) { await key('ArrowUp'); held.add(await js(`window.whipper.state().geo.ids[+document.activeElement.dataset.i]`)); }
  const hop = [[...held].join(), await js(`window.whipper.state().geo.draws[window.whipper.state().geo.ids.indexOf(${q1})]`)];
  check(hop[0] === String(q1) && hop[1] > q2s, `22 times up moves quickdraw 1 past quickdraw 2 to ${hop[1]} m, the keyboard on it all the way`);
  // an option in the address is read by its whole name: drawlen= is not len=
  await go(URL_ + '?' + name + 'k4#drawlen=0.75');
  check(await js(`(() => { const S = window.whipper.state(); return Object.keys(S.geo.ls).length === 0 && S.sets[0].draw_m === 0.75; })()`), 'drawlen=0.75 makes all quickdraws 75 cm and gives none a length of its own');
  // the time line dragged to the end and back, in one drag: the numbers come in and the hand keeps the time line
  await go(URL_ + '?' + name + 'k5');
  check(await js(`(async () => /id="setbtn"[^>]*aria-expanded="false"/.test(await (await fetch(location.href)).text()))()`), 'the page as sent says its settings row is closed, as it is');
  await press('#barRun button'); await settled();
  await until(`window.whipper.all().length > 0 && !window.whipper.all().some((f) => f.pending)`); // the falls are in (a slow machine takes longer): only then does the end of the time line bring the results
  const tk = await js(`(() => { const b = document.getElementById('trk').getBoundingClientRect(); return [b.left, b.right, b.top + b.height / 2]; })()`);
  await mouse('mousePressed', tk[0] + 10, tk[2]);
  for (let i = 1; i <= 10; i++) await mouse('mouseMoved', tk[0] + 10 + (tk[1] - tk[0]) * i / 10, tk[2]);
  await frames();
  const atEnd = await js(`[window.whipper.state().shown, document.getElementById('trk').getAttribute('aria-valuetext')]`);
  for (let i = 1; i <= 5; i++) await mouse('mouseMoved', tk[1] - (tk[1] - tk[0]) * i / 10, tk[2]);
  await frames();
  const back = await js(`(() => { const S = window.whipper.state(), t = document.getElementById('trk'); return [S.s, +t.getAttribute('aria-valuemax'), +t.getAttribute('aria-valuenow')]; })()`);
  await mouse('mouseReleased', tk[0] + (tk[1] - tk[0]) / 2, tk[2]); await frames();
  check(atEnd[0] === true && back[0] < back[1] - 0.5 && Math.abs(back[2] - back[0]) < 0.01, `dragged to the end the results come in, and dragged back the fall follows (${back[0].toFixed(2)} of ${back[1]} s; shown ${atEnd[0]}, time line ${back[2]})`);
  check(/^\d\.\d\d s after the rope comes tight$/.test(atEnd[1]), `the time line says its time to a screen reader (${atEnd[1]})`);
  // Enter on a warning mark opens the warning and selects nothing; Enter on a card selects it; Space on a side-by-side row selects its fall
  await go(URL_ + '?' + name + 'k6#tab=results&s=1.2&wall=16&draws=3.5,5.5,7.5,9.5,11.5,13.5&climber=75&belayer=85&catches=braced,soft,hard&detailed&bar=1');
  const mk = await js(`[...document.querySelectorAll('#results .fc')].find((c) => !c.classList.contains('on') && c.querySelector('.wi[data-warn]'))?.dataset.v || ''`), on0 = await js(`document.querySelector('#results .fc.on').dataset.v`);
  await js(`document.querySelector('#results .fc[data-v="${mk}"] .wi').focus()`); await key('Enter');
  const tipOpen = await tipNow(), on1 = await js(`document.querySelector('#results .fc.on').dataset.v`);
  await key('Escape');
  await js(`document.querySelector('#results .fc[data-v="${mk}"]').focus()`); await key('Enter');
  const on2 = await js(`[document.querySelector('#results .fc.on').dataset.v, document.activeElement.dataset.v, document.activeElement.classList.contains('fc')].join(' ')`);
  check(mk && tipOpen !== '' && on1 === on0 && on2 === `${mk} ${mk} true`, `Enter on a card's warning mark opens the warning and selects nothing; Enter on the card selects it and keeps the keyboard there (${on2})`);
  const row = await js(`[...document.querySelectorAll('#results tr.rw')].find((r) => !r.classList.contains('foc'))?.dataset.v || ''`);
  await js(`document.querySelector('#results tr.rw[data-v="${row}"]').focus()`); await key(' ');
  check(row && await js(`[document.querySelector('#results tr.rw.foc').dataset.v, document.activeElement.dataset.v, document.querySelector('#results tr.rw').tabIndex].join(' ')`) === `${row} ${row} 0`, 'a row of the side-by-side table takes the keyboard, and Space selects its fall');
  check(await js(`[...document.querySelectorAll('#results table.t td')].every((t) => !/-/.test(t.textContent))`), 'the side-by-side table writes its numbers as the rest of the page does');
  // the ground hit after the rope came tight is timed to a tenth of a second, as the wall hit is
  await go(URL_ + '?' + name + 'k7#tab=results&draws=3.3&above=1&catches=braced,soft,hard,rescue');
  const gt = await js(`window.whipper.all().flatMap((f) => f.sc ? f.sc.summary.alerts.map((a) => (a.text.match(/[\\d.]+ s after/) || [''])[0]) : []).filter(Boolean)`);
  check(gt.length > 0 && gt.every((t) => /^\d+\.\d s after$/.test(t)), `times in the warnings have one decimal (${gt.join(', ')})`);
  // an error while the page sets itself up is said on the page
  const inj = await send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const m = String.prototype.match; String.prototype.match = function (r) { if (String(this).includes('bootfails')) throw new Error('test: set-up fails'); return m.call(this, r); }; }` });
  await go(URL_ + '?' + name + 'k8#bootfails', `!window.__stale && /could not/.test(document.getElementById('setup').textContent)`);
  check(/could not set itself up \(test: set-up fails\)/.test(await js(`document.getElementById('setup').hidden ? '' : document.getElementById('setup').textContent`)), 'an error while the page sets itself up is written on the page');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: inj.result.identifier });
  // with reduced motion the Undo goes after five seconds too, without fading
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await go(URL_ + '?' + name + 'k9#sets=3&bar=1');
  await js(`document.querySelector('#fbar .sset[data-v="1"]').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))`); await js(`document.activeElement.blur()`);
  await mouse('mouseMoved', 5, 600, { buttons: 0 }); await sleep(4300);
  const u43 = await js(`!!document.querySelector('#fbar .sundo')`); await sleep(1300);
  check(u43 && await js(`!document.querySelector('#fbar .sundo')`), `with reduced motion Undo is still there after 4.3 s and gone after 5.6 (${u43})`);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
}
console.log('@@logs ' + JSON.stringify(logs)); // said, and checked, once for both passes
process.exit(fails ? 1 : 0);
