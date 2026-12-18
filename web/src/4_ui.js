function resetAll() {
  resetGeo(); fixGeo(S.geo); cam.view = null; cam.recenter = true;
  UID = 0; S.sets = [newSet()]; S.cur = 0; S.focus = null; S.facet = null; removing = false; undoSteps = [];
  S.s = -0.4; S.playing = false; S.time = S.simTime = TIME_DEF;
  refreshAll();
}

/* ---------- removing sets ----------
   "Remove sets" at the end of the row turns every set's caret into a cross: a press on a set removes it, and the button
   reads Done. Escape, Done or one set left ends it. Every removal, there or by "Remove set C" in the panel or by Delete
   on a set, brings an Undo chip into the row right after Copy (before Done while removing): one press, or Ctrl+Z, brings
   back every set removed since it appeared, where they were and with everything they held. It fades away by itself
   5 s after the last removal or after Done, waits while the pointer or the keyboard is on it, and goes at once when a
   set is copied or a setting changed. */
let removing = false, undoSteps = []; // undoSteps: per removal, the sets taken out and where they stood, and what was shown before
let undoT = 0;
const UNDO_MS = 5000, UNDO_FADE = 1500; // the Undo is there for five seconds in all, and fades out over the last one and a half
const undoCount = () => undoSteps.reduce((a, u) => a + u.out.length, 0);
const undoHeld = (b) => b && (b.matches(':hover') || b === document.activeElement);
function undoLater() { clearTimeout(undoT); if (undoSteps.length) undoT = setTimeout(undoFade, UNDO_MS - UNDO_FADE); }
function undoFade() { // the chip fades, then the row closes up behind it; never while the pointer or the keyboard is on it
  const b = $('#fbar .sundo');
  if (!undoSteps.length) return;
  if (undoHeld(b)) { undoT = setTimeout(undoFade, 1500); return; }
  if (!b) { endUndo(); return; }
  if (!reduced) b.classList.add('going'); // with reduced motion it stands still and goes at the same time
  undoT = setTimeout(() => { if (undoHeld(b)) { b.classList.remove('going'); undoLater(); } else endUndo(); }, UNDO_FADE);
}
function endUndo() { clearTimeout(undoT); if (!undoSteps.length) return; undoSteps = []; renderBar(); }
function dropSets(idx) {
  idx = [...new Set(idx)].filter((i) => S.sets[i]).sort((a, b) => a - b);
  if (!idx.length || S.sets.length - idx.length < 1) return false;
  const shown = curSet().uid, first = idx[0];
  undoSteps.push({ out: idx.map((i) => ({ at: i, set: S.sets[i] })), shown });
  const focus = S.focus;
  for (let k = idx.length - 1; k >= 0; k--) removeSet(idx[k]);
  if (S.cur !== S.sets.findIndex((x) => x.uid === shown)) showSet(S.cur); // the shown set went: the one in its place is shown, with a catch selected
  else S.focus = focus; // it stayed, and so does its selected fall
  if (S.sets.length < 2) removing = false;
  setChanged(); undoLater();
  return Math.min(first, S.sets.length - 1);
}
function undoDrop() {
  if (!undoSteps.length) return;
  const shown = undoSteps[0].shown, back = [];
  for (const u of undoSteps.reverse()) for (const o of u.out) { S.sets.splice(Math.min(o.at, S.sets.length), 0, o.set); back.push(o.set.uid); }
  undoSteps = []; clearTimeout(undoT);
  const i = S.sets.findIndex((x) => x.uid === shown);
  showSet(i < 0 ? 0 : i); S.facet = null;
  setChanged();
  focusChip(Math.min(...back.map((u) => S.sets.findIndex((x) => x.uid === u)))); // the keyboard goes to the first set brought back
}
// the chip waits while the pointer or the keyboard is on it, and has its full time again when they leave
const onUndo = (e) => !!(e.target.closest && e.target.closest('#fbar .sundo'));
$('#fbar').addEventListener('pointerover', (e) => { if (onUndo(e)) { e.target.closest('.sundo').classList.remove('going'); clearTimeout(undoT); } });
$('#fbar').addEventListener('pointerout', (e) => { if (onUndo(e)) undoLater(); });
$('#fbar').addEventListener('focusout', (e) => { if (onUndo(e)) undoLater(); });
function focusChip(i) { const c = $(`#fbar .sset[data-v="${i}"]`); if (c) c.focus({ preventScroll: true }); }

/* ---------- set-up panel ---------- */
/* The Overview's numbers before simulating. The free fall is the straight-down one (derive): twice the height above the
   last bolt and the last quickdraw's length, plus the slack. Heights above the ground are the harness's. When friction
   holds the climber on the rock before the rope comes tight, there is no free fall and no fall factor: they slide and stop. */
function measHTML(D) {
  const card = (v, unit, l, f, cls) => `<div class="m${cls ? ' ' + cls : ''}"><div class="v">${v}${unit ? `<small>${unit}</small>` : ''}</div><div class="l">${l}</div><div class="f">${f}</div></div>`;
  const out = card(f1(D.ropeOut), 'm', 'Rope paid out', 'belayer to climber, with slack');
  if (D.restY != null) return out + card(f1(D.yh - D.restY), 'm', 'Slides down the rock', 'then friction holds the climber; the rope does not come tight') +
    card(f1(D.restY), 'm', 'Left to the ground', 'harness height where the climber stops');
  const hit = D.hitsGround, len = D.lens[D.lens.length - 1];
  return out + card(f1(D.freeFall), 'm', 'Free fall', `straight down: twice the ${fl(S.geo.above)} m above the last bolt and the ${cm(len)} quickdraw, plus ${f1(D.slack)} m slack`) +
    card(f2(D.ff), '', 'Fall factor', 'free fall ÷ rope paid out') +
    (hit ? card(f1(HARNESS_M), 'm', 'Hits the ground', 'harness height as the climber lands, before the rope comes tight', 'bad') : card(f1(D.tightY), 'm', 'Left to the ground', 'harness height when the rope comes tight'));
}
const sideText = (z) => (Math.abs(z) < 0.05 ? 'in line' : f1(Math.abs(z)) + ' m ' + (z > 0 ? 'right' : 'left'));
function qdHTML(D) {
  const n = D.P.length, own = lens0().some((l) => l != null), rock = rockById(curSet().rock);
  const lenStepper = (i, v, what) => `<span class="step in"><button data-act="qlen" data-i="${i}" data-d="-1" aria-label="Shorter, ${what}">${IC.minus}</button><output>${cm(v)}</output><button data-act="qlen" data-i="${i}" data-d="1" aria-label="Longer, ${what}">${IC.plus}</button></span>`;
  const place = (i) => sideText(sideOf(i));
  const rockRow = (c) => `<tr class="rk"><td><span class="dotr"></span>Rope on rock${c.len >= 0.05 ? ' · ' + rockLen(c.len) : ''}</td><td colspan="3">${esc(rock.name.toLowerCase())}, friction ${f2(c.mu)}</td><td>${Math.round(c.turn)}°</td><td title="tension ratio ${c.hold.toFixed(3)}">${Math.round((1 - 1 / c.hold) * 100)} %</td></tr>`;
  // the way back from quickdraws of their own length is a small symbol behind "Length": it has its place whether it shows or not, so nothing on the page moves when it comes and goes
  let h = `<div class="qdw"><table class="qd"><thead><tr><th>Quickdraw</th><th>Along the wall</th><th>Off the line</th><th>Length<button class="qreset" data-act="qsame" title="Make all ${cm(D.L)} again" aria-label="Make all quickdraws ${cm(D.L)} again"${own ? '' : ' disabled'}>${IC.reset}</button></th><th>Rope turns</th><th>Friction loss</th></tr></thead><tbody>`;
  for (let i = n - 1; i >= 0; i--) h += D.contacts.filter((c) => c.after === i).reverse().map(rockRow).join('') + `<tr><td><span class="dotq"></span>${i === n - 1 ? 'Last' : i === 0 ? 'First' : 'No. ' + (i + 1)}</td><td>${f1(S.geo.draws[i])} m</td><td>${place(i)}</td><td class="${lenOf(i) != null ? 'own' : ''}">${lenStepper(i, D.lens[i], 'quickdraw ' + (i + 1))}</td><td>${Math.round(D.turns[i])}°${i === n - 1 ? ' <span class="note">in the fall</span>' : ''}</td><td>${Math.round((1 - 1 / D.holds[i]) * 100)} %</td></tr>`;
  return h + `</tbody></table></div>`;
}
/* ---------- the sets: one row of them under the top bar, the same on every screen ----------
   Each set is a chip with its letter and what makes it different. Pressing one puts that set on the wall and unfolds its
   settings right below, a group at a time. The plus copies the shown set. The whole row folds away. */
/* Every setting is one row of a list: its name on the left, its control on the right, a short note under the control.
   A choice of a few is a segmented control, a number a slider with its value. The same rows on every tab. */
function ctlHTML(f, lab) {
  const v = curSet()[f.k];
  if (f.opts) return `<div class="seg sm lseg" role="radiogroup" aria-label="${esc(lab)}">${f.opts.map((o, i) => `<button role="radio" data-act="pick" data-k="${f.k}" data-i="${i}" aria-checked="${o.v === v}" title="${esc(o.t + ': ' + o.note)}">${esc(o.s || o.t)}</button>`).join('')}</div>`;
  return `<div class="lline"><input type="range" id="sv_${f.k}" data-k="${f.k}" min="${f.num.min}" max="${f.num.max}" step="${f.num.step}" value="${v}"><output id="sv_${f.k}Out">${esc(f.fmt(v))}</output></div>`;
}
function fieldHTML(f, sub) {
  const v = curSet()[f.k], lab = sub ? f.sub : f.label, o = f.opts && f.opts.find((x) => x.v === v);
  const note = [o && (o.t !== (o.s || o.t) ? o.t + ', ' : '') + o.note.charAt(0).toLowerCase() + o.note.slice(1), f.help].filter(Boolean).join('. ');
  const nt = note ? note.charAt(0).toUpperCase() + note.slice(1) : '';
  return `<div class="lrow"><div class="llab">${f.opts ? `<b>${esc(lab)}</b>` : `<label for="sv_${f.k}">${esc(lab)}</label>`}</div><div class="lctl">${ctlHTML(f, lab)}${nt ? `<p class="lnote">${esc(nt)}</p>` : ''}</div></div>`;
}
/* The catches are a list too, one row each with its tick. A ticked catch that has dials of its own shows them right
   under its row, indented and marked in its colour; nothing about a catch appears anywhere else. */
function catchesHTML() {
  const set = curSet();
  return `<div class="llist" role="group" aria-label="Catches">${CATCHES.map((c) => {
    const on = set.catches.includes(c.v), dials = FIELDS.filter((f) => f.only === c.v);
    return `<div class="lcatch${on ? ' on' : ''}" style="--c:${COL[c.v]}"><button class="lrow ltick" data-act="catch" data-v="${c.v}" aria-pressed="${on}"><span class="llab"><span class="box">${IC.check}</span><b>${c.name}</b></span><span class="lctl lnote">${c.note}</span></button>` +
      (on && dials.length ? `<div class="ldials" role="group" aria-label="${c.name}">${dials.map((f) => fieldHTML(f, true)).join('')}</div>` : '') + '</div>';
  }).join('')}</div>`;
}
function renderBar() {
  const n = ALL.length, L = LETTER[S.cur], open = S.bar && S.facet, full = S.sets.length >= MAX_SETS;
  // the one main button: on the wall it simulates, on the results it goes back to the wall
  patch($('#barRun'), S.tab === 'setup' ? `<button class="btn sm quick" data-act="run" title="Simulate the fall${n === 1 ? '' : 's'} (R)">${IC.play}<span>Simulate</span></button>`
    : `<button class="btn ghost quick" data-act="tab" data-v="setup" title="Edit the wall (Esc)">${IC.edit}<span>Edit the wall</span></button>`);
  const sb = $('#setbtn');
  patch(sb, IC.sliders + '<span class="w">Settings</span><i class="chev"></i>');
  sb.setAttribute('aria-expanded', S.bar); sb.title = (S.bar ? 'Hide' : 'Show') + ' the settings (S)';
  sb.setAttribute('aria-label', (S.bar ? 'Hide' : 'Show') + ' the settings');
  $('#bar').classList.toggle('folded', !S.bar);
  if (removing && S.sets.length < 2) removing = false;
  $('#bar').classList.toggle('removing', removing);
  const nu = undoCount(), what = nu === 1 ? 'Bring back 1 set' : `Bring back ${nu} sets`;
  const undo = nu ? `<button class="fchip sundo" data-act="undo" aria-label="${what}" title="${what} (Ctrl+Z)">${IC.reset}<span>Undo</span></button>` : '';
  // while sets are removed, each has a cross in the place of its caret and a press removes it; Copy waits, the button reads Done
  patch($('#fbar'), (removing ? S.sets.map((s, i) => `<button class="fchip sset rmc${i === S.cur ? ' on' : ''}" data-act="rmset" data-v="${i}" aria-label="Remove set ${LETTER[i]}: ${esc(setName(i))}"><b class="sl">${LETTER[i]}</b><span>${esc(setName(i))}</span><i class="sx">${IC.x}</i></button>`).join('') +
      undo + `<button class="fchip srm done" data-act="removing" aria-label="Done removing sets">Done</button>`
    : S.sets.map((s, i) => `<button class="fchip sset${i === S.cur ? ' on' : ''}" data-act="edit" data-v="${i}" aria-expanded="${!!open && i === S.cur}" aria-controls="fpanel" aria-label="Set ${LETTER[i]}: ${esc(setName(i))}"><b class="sl">${LETTER[i]}</b><span>${esc(setName(i))}</span><i class="chev"></i></button>`).join('') +
    `<button class="fchip sadd" data-act="clone" aria-label="New set, a copy of set ${L}" title="${full ? 'Six sets at most' : 'New set, a copy of set ' + L}"${full ? ' disabled' : ''}>${IC.plus}<span>Copy ${L}</span></button>` + undo +
    (S.sets.length > 1 ? `<button class="fchip srm" data-act="removing" aria-label="Remove sets" title="Remove sets">${IC.minus}<span>Remove sets</span></button>` : '')));
  const p = $('#fpanel');
  p.hidden = !open;
  patch(p, open ? `<div class="fpin"><div class="fhead"><b class="sl">${L}</b><div class="seg sm" role="group" aria-label="Settings of set ${L}">${GROUPS.map((g) => `<button data-act="group" data-v="${g[0]}" aria-pressed="${g[0] === S.facet}">${g[1]}</button>`).join('')}</div><button class="fx" data-act="edit" data-v="${S.cur}" aria-label="Close the settings of set ${L}">${IC.x}</button></div>` +
    `<div class="fbody lbody">${S.facet === 'catch' ? catchesHTML() : `<div class="llist">${FIELDS.filter((f) => f.g === S.facet).map((f) => fieldHTML(f)).join('')}</div>`}</div>` +
    `${S.sets.length > 1 ? `<div class="ffoot"><button class="sdrop" data-act="drop">${IC.x}Remove set ${L}</button></div>` : ''}</div>` : '');
}
function renderSetup() {
  const D = derive(S.geo);
  patch($('#setup'), `
  <h2 class="h">Overview</h2>
  <div class="pan" style="margin-top:18px"><div class="meas" id="meas">${measHTML(D)}</div><div id="qd">${qdHTML(D)}</div></div>`);
}
let lastMeas = '';
function renderMeasOnly() { // cheap update while dragging
  const D = derive(S.geo), m = $('#meas');
  if (!m) return;
  const h = measHTML(D);
  if (h !== lastMeas) { m.innerHTML = h; lastMeas = h; }
  patchRows($('#qd'), qdHTML(D));
  $('#setup')._html = null; // patched by hand, so the next full render must not think nothing changed
}
/* the quickdraw table during a drag: only the rows that changed are put in again (the first time, or when rows come or go, all) */
function patchRows(el, h) {
  if (el._h === h) return;
  const t = document.createElement('template'); t.innerHTML = h;
  const now = t.content.querySelectorAll('tr'), old = el.querySelectorAll('tr');
  if (el._h == null || now.length !== old.length) el.replaceChildren(t.content);
  else now.forEach((n, i) => { if (!n.isEqualNode(old[i])) old[i].replaceWith(n); });
  el._h = h;
}

/* ---------- stage chrome ---------- */
const dockStepper = (lab, act, val, unit, lo, hi, aria) => `<div class="dk"><span class="lab">${esc(lab)}</span><button data-act="${act}" data-d="-1" aria-label="${esc(aria[0])}"${lo ? ' disabled' : ''}>${IC.minus}</button><output>${val}${unit ? `<small>${unit}</small>` : ''}</output><button data-act="${act}" data-d="1" aria-label="${esc(aria[1])}"${hi ? ' disabled' : ''}>${IC.plus}</button></div>`;
/* the simulation's own controls, in both docks: how long a fall is simulated (part of its input) and how fast the film plays */
const simControls = () => dockStepper('Simulation time', 'time', S.time, 's', S.time <= TIME_MIN, S.time >= TIME_MAX, ['Shorter simulation', 'Longer simulation']).replace('class="dk"', 'class="dk sim simt"') +
  `<div class="dk sim spd"><span class="lab">Speed</span><div class="seg sm" role="radiogroup" aria-label="Playback speed">${SPEEDS.map((v) => `<button data-act="speed" data-v="${v}" role="radio" aria-checked="${v === S.speed}">${v}×</button>`).join('')}</div></div>`;
/* the dock: the chosen section's angle (or the whole wall's), the height, the number of quickdraws; a step that would
   change nothing looks off */
function renderDockBuild() {
  const c = W.ctrl, j = W.sel, h = c[c.length - 1][1], n = W.draws.length, off = (fn) => !wouldAct(fn);
  let first;
  if (j >= 0 && S.view === 'side') { const ang = Math.round(angOf(c[j], c[j + 1])); first = dockStepper('Section ' + (j + 1) + ' angle', 'ang', ang + '°', '', off(() => setSecAngle(j, -1)), off(() => setSecAngle(j, 1)), ['Towards slab', 'Towards overhang']); }
  else { const a = Math.round(leanOf(c)); first = dockStepper('Wall angle', 'lean', a + '°', '', off(() => leanBy(-1)), off(() => leanBy(1)), ['Lean the whole wall back', 'Lean the whole wall out']); }
  const html = first + dockStepper('Wall height', 'wall', Math.round(h), 'm', h <= H_MIN + 1e-6 || off(() => setHeight(-1)), h >= H_MAX - 1e-6 || off(() => setHeight(1)), ['Lower the wall', 'Raise the wall']) +
    dockStepper('Quickdraws', 'qd', n, '', n <= 1, n >= MAX_DRAWS || !freeStretches(wprof(), W.draws).length, ['Remove a quickdraw', 'Add a quickdraw']) + simControls();
  patch($('#dockBuild'), html, true);
}
const viewSwitch = () => `<div class="viewsw" role="group" aria-label="View of the wall"><button data-act="view" data-v="side" aria-pressed="${S.view === 'side'}">${IC.vside}<span>Side</span></button><button data-act="view" data-v="front" aria-pressed="${S.view === 'front'}">${IC.vfront}<span>Front</span></button></div>`;
/* Scroll to zoom: while on, the wheel, two fingers and + and − zoom the picture; turned off, the whole wall comes back */
const zoomSwitch = () => `<button class="pill zoomb ztog" data-act="zoomtog" aria-pressed="${S.zoomOn}" aria-label="Scroll to zoom: ${S.zoomOn ? 'on' : 'off'}" title="${S.zoomOn ? 'Scroll to zoom: on. The wheel or two fingers zoom the picture; turn off to go back to the whole wall.' : 'Scroll to zoom: off. Turn on to zoom the picture with the wheel or two fingers.'}">${IC.wheel}</button>`;
/* what reacts in the side view: the wall's outline, or the quickdraws (the switch keeps its place in Front, off) */
const toolSwitch = (gone) => `<div class="viewsw toolsw"${gone ? ' style="visibility:hidden" aria-hidden="true" inert' : ''} role="group" aria-label="What you shape in the picture"><button data-act="tool" data-v="wall" aria-pressed="${S.tool === 'wall' && S.view === 'side'}"${S.view === 'front' ? ' disabled' : ''}>${IC.vwall}<span>Wall</span></button><button data-act="tool" data-v="qd" aria-pressed="${S.tool === 'qd' || S.view === 'front'}"${S.view === 'front' ? ' disabled' : ''}>${IC.biner}<span>Draws</span></button></div>`;
/* the i under Scroll to zoom, while the wall is built and in the film: a tap opens a short key to the marks in the picture,
   a tap on it or on ✕ closes it; it closes too when the other view comes (infoMode: the view it was opened in) */
let infoOn = false, infoMode = '';
const keyRow = (mark, text) => `<div>${mark}<span>${text}</span></div>`;
const keyBox = (rows, cls) => `<div class="infop${cls ? ' ' + cls : ''}" id="infop" data-act="info" role="note" aria-label="What the marks in the picture mean"><button class="x" data-act="info" aria-label="Close">${IC.x}</button>${rows}</div>`;
const swatch = (c) => `<i style="background:${c}"></i>`;
const infoKey = (front, rest) => keyBox(
  keyRow(swatch(RULE.above), 'Height above the last bolt') + keyRow(`<i style="background:${RULE.above};width:3px;margin:0 6.5px"></i>`, 'Last quickdraw') +
  (rest ? keyRow(swatch(INK), 'Slide down the rock') + keyRow(swatch(RULE.tight[0]), 'Where the climber stops: harness height above the ground') // friction holds the climber on the rock: no free fall
    : keyRow(swatch(INK), 'Free fall, straight down') + keyRow(swatch(RULE.tight[0]), 'Where the rope comes tight: harness height above the ground')) +
  keyRow(glyphIcon('turn'), 'How much the rope turns at a quickdraw') + (front ? '' : keyRow(glyphIcon('slack'), 'Slack')) +
  keyRow(glyphIcon('dist'), front ? 'Belayer from the first bolt: sideways' : 'Belayer from the first bolt: out from the wall'));
/* the film's key: each mark as it looks in the picture, with a number for an example */
const FILM_KEY = [['fall', '8.7', LOOK.fall, 'Fallen: from the start to the lowest point so far'], ['lift', '1.7', LOOK.lift, 'Belayer lifted off the ground: the highest so far'],
  ['force', '2.6 kN', {}, 'Force on the climber, the belayer or the last quickdraw; at the end, the peak'],
  ['hitDraw', '10 km/h', lvl('amber'), 'Belayer hits the first quickdraw at this speed; amber: a warning'], ['hitDraw', '17 km/h', lvl('red'), 'Red: a strong warning'],
  ['hitWall', '12 km/h', lvl('amber'), 'Climber or belayer hits the wall at this speed'], ['hitGround', '21 km/h', lvl('red'), 'Climber hits the ground at this speed'],
  ['slide', '1.2 m', LOOK.slide, 'Climber slides this far down the rock'], ['over', '40°', LOOK.angle, 'Wall angle: leaning out (overhang)'], ['slab', '20°', LOOK.angle, 'or leaning back (slab)']];
const keyChip = (g, t, look) => `<svg viewBox="0 0 92 26" width="92" height="26" aria-hidden="true"><rect width="92" height="26" rx="8" fill="#e6ecff"/>${gpill(5, 13, t, { anchor: 'start', g, ...look })}</svg>`;
const filmKey = () => keyBox(FILM_KEY.map(([g, t, look, text]) => keyRow(keyChip(g, t, look), text)).join(''), 'film');
/* A press anywhere outside the open key only closes it: the press and the click after it reach nothing else (no drag, no switch) */
let eatClick = 0;
document.addEventListener('pointerdown', (e) => {
  eatClick = 0;
  if (!infoOn || (e.target.closest && e.target.closest('.infop, .tinfo'))) return;
  e.preventDefault(); e.stopPropagation(); eatClick = performance.now();
  infoOn = false; renderStageTop();
}, true);
document.addEventListener('click', (e) => { if (eatClick && performance.now() - eatClick < 1500) { eatClick = 0; e.preventDefault(); e.stopPropagation(); } }, true);
const infoButton = (build) => `<button class="pill zoomb tinfo" data-act="info" aria-expanded="${infoOn}" aria-controls="infop" aria-label="What the marks mean" title="What the marks mean"><span>i</span></button>` + (!infoOn ? '' : build ? infoKey(S.view === 'front', derive(S.geo).restY != null) : filmKey());
function renderStageTop() {
  const mode = stageEl.dataset.mode, front = S.view === 'front';
  if (infoMode !== mode) infoOn = false; // the key of the wall closes when the film comes, and the film's when the wall comes back
  // the same row of tools while the wall is built and while the fall plays: what is not there in the fall keeps its place, so nothing moves
  // Reset is the first control at the top left, the same in Side and Front, while the wall is built
  const watch = mode !== 'build', tools = `<div class="tools build">${toolSwitch(watch)}${viewSwitch()}${zoomSwitch()}</div>`;
  let h = '';
  if (mode === 'build') h = `<button class="pill zoomb treset" data-act="reset" aria-label="Reset: back to the example" title="Reset: back to the example"${isChanged() ? '' : ' disabled'}>${IC.reset}</button>` + infoButton(true) + tools; // the i and its key stand under Scroll to zoom; tools stay last, layout() measures them
  else {
    const rd = ready(), f = focusRun(), many = S.sets.length > 1;
    // with more than one set, the shown one is named over the legend, with a step to the set before and after it
    h = (many ? `<div class="sstep" role="group" aria-label="Set on the wall"><button data-act="step" data-d="-1" aria-label="Previous set">${IC.prev}</button><b class="sl">${LETTER[S.cur]}</b><span title="${esc(setName(S.cur))}">${esc(setName(S.cur))}</span><button data-act="step" data-d="1" aria-label="Next set">${IC.next}</button></div>` : '') +
      (rd.length > 1 ? `<div class="sstep cstep${many ? ' second' : ''}" role="group" aria-label="Catch drawn solid"><button data-act="stepf" data-d="-1" aria-label="Previous catch">${IC.prev}</button><i class="cdot" style="background:${f.color}"></i><span>${esc(f.name)}</span><button data-act="stepf" data-d="1" aria-label="Next catch">${IC.next}</button></div>` : '') + infoButton(false) + tools;
  }
  const top = $('#stagetop'); if (!put(top, h)) return;
  const tb = top.querySelector('.tools.build'), wide = tb && tb.offsetTop < 4 && tb.offsetLeft > 0; // the steps stop short of the buttons on the right, when they share their row
  top.querySelectorAll('.sstep').forEach((step) => { step.style.maxWidth = (wide ? Math.max(120, tb.offsetLeft - 10) : Math.max(120, top.clientWidth)) + 'px'; });
  svg.setAttribute('aria-label', (front ? 'Front' : 'Side') + ' view of the climbing wall with the climber, the quickdraws, the rope and the belayer');
}
function renderOver() {
  const o = $('#over'), tl = timeline();
  const show = stageEl.dataset.mode === 'watch' && tl.preview && S.s >= tl.max - 1e-6 && !RUNS.some((r) => r.pending);
  o.hidden = !show;
  if (show && !o.innerHTML) o.innerHTML = `<b>This fall could not be simulated</b><p>Only the free fall is shown. The reason is in Results.</p>`;
}

/* ---------- scene render ---------- */
function renderScene() {
  cam.rb = resetBottom(); cam.ctl = ctlBoxes(); // read before the layers are written, so that reading them does not lay the page out again
  const D = derive(S.geo);
  if (!cam.frozen) layout(D); else if (cam.grow) growLayout(D);
  const boxes = D.front ? renderStaticFront(D) : renderStatic(D); // the rule's numbers, for the handles to keep clear of
  if (stageEl.dataset.mode === 'build') placeHandles(D, D.front ? buildLiveFront(D) : buildLive(D), boxes); else watchLive();
  stageEl.classList.toggle('panair', zoomed() && S.zoomOn);
}
const paintBuild = () => { renderScene(); renderMeasOnly(); renderDockBuild(); renderStageTop(); };
const paintView = () => { renderScene(); };
let geoRaf = 0;
function geoChanged(dragging) {
  fixGeo(S.geo);
  computeRuns();
  if (dragging) { if (!geoRaf) geoRaf = requestAnimationFrame(() => { geoRaf = 0; paintBuild(); }); return; }
  refreshAll();
}
let scrubbing = false; // the time line in the dock holds the pointer (6_player.js)
function refreshAll() {
  computeRuns();
  stageEl.dataset.mode = S.tab === 'setup' ? 'build' : 'watch';
  stageEl.dataset.view = S.view;
  $('#dockBuild').hidden = S.tab !== 'setup'; $('#dockWatch').hidden = S.tab === 'setup';
  $('#setup').hidden = S.tab !== 'setup'; $('#results').hidden = S.tab === 'setup';
  if (S.tab !== 'setup') { const tl = timeline(); S.s = clamp(S.s, tl.min, tl.max); } // while the wall is edited the fall keeps its place
  if (S.tab === 'setup') { renderSetup(); renderDockBuild(); } else { renderResults(); if (!scrubbing) renderDockWatch(); } // the time line held is not taken out of the hand
  renderBar();
  renderStageTop(); renderScene(); renderOver();
  if (S.tab !== 'setup') paintPlayhead();
}

/* ---------- actions ---------- */
/* A fall is simulated only when Simulate is pressed. A setting changed while the results are shown takes the page back
   to the wall, where the button says Simulate again, instead of putting new numbers and a new fall there by itself. */
function setChanged() {
  if (S.tab === 'results') toWall();
  refreshAll();
}
const toWall = () => { S.tab = 'setup'; S.playing = false; };
/* the Settings button and S: the row of settings folds away or comes back */
function toggleBar() { S.bar = !S.bar; S.facet = null; removing = false; barAuto = false; renderBar(); }
/* Simulating folds the settings away, so the fall and the results have the screen; going back to the
   wall brings them back. The page opens with them closed; nothing about them is remembered. */
let barAuto = false, lastGroup = 'catch'; // lastGroup: the group of settings that opens with a set
function doRun() {
  removing = false; S.simTime = S.time;
  if (S.bar) { S.bar = false; S.facet = null; barAuto = true; }
  STAT.busy = false; // time this run from here
  S.tab = 'results'; S.s = -0.4; S.playing = false; S.shown = reduced; // the results wait until the fall has played
  refreshAll();
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  if (!reduced) play(); else { S.s = timeline().max; atEnd = true; refreshAll(); toResults(); }
}
/* Turn the wall between its two views. The picture folds flat and opens again, like a door. */
let turning = 0;
function setView(v) {
  if (v === S.view || turning) return;
  const swap = () => { // a close view stays on the same height
    const cv = cam.view; S.view = v; if (v === 'front') W.sel = -1;
    if (cv) { if (v === 'front') cv.cx = 0; else { const prof = wprof(), y = clamp(cv.cy, 0, prof.top[1]); cv.cx = at(prof, frontS(prof, y, 0)).p[0]; } }
    refreshAll();
  };
  if (reduced) { swap(); return; }
  svg.style.transition = 'transform .16s ease-in'; svg.style.transform = 'scaleX(0.02)';
  turning = setTimeout(() => { swap(); svg.style.transition = 'transform .2s ease-out'; svg.style.transform = ''; turning = setTimeout(() => { turning = 0; svg.style.transition = ''; }, 210); }, 165);
}
/* A press anywhere outside the bar folds the open settings away. On the way down, since a press on the picture starts a drag and never becomes a click. */
document.addEventListener('pointerdown', (e) => { if (S.facet && !e.target.closest('#bar')) { S.facet = null; renderBar(); } }, true);
/* A fall's warnings open at its mark: while the pointer is on it, or pinned by a press (a tap on a phone, Enter or
   Space on a keyboard) until the next press anywhere. The press does not select the fall. */
let warnPinned = null;
function warnTip(el) {
  const html = el && warnTipHTML(el.dataset.warn); if (!html) { tipEl.classList.remove('on', 'warnt'); return; }
  tipEl.innerHTML = html; tipEl.classList.add('on', 'warnt');
  const m = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
  const y = m.bottom + 8 + t.height > window.innerHeight - 8 ? m.top - t.height - 8 : m.bottom + 8;
  tipEl.style.left = clamp(m.right - t.width + 6, 8, window.innerWidth - t.width - 8) + 'px'; tipEl.style.top = Math.max(8, y) + 'px';
}
document.addEventListener('pointerover', (e) => { const el = e.pointerType === 'mouse' && e.target.closest && e.target.closest('[data-warn]'); if (el && !warnPinned) warnTip(el); });
document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && !warnPinned && e.target.closest && e.target.closest('[data-warn]')) warnTip(null); });
window.addEventListener('scroll', () => { if (warnPinned) { warnPinned = null; warnTip(null); } }, { passive: true, capture: true });
/* what a press on a control does, by its data-act; d is its data-d (−1 or 1 on a stepper) */
const ACTS = {
  tab: () => { toWall(); if (barAuto) { S.bar = true; barAuto = false; } refreshAll(); window.scrollTo({ top: 0 }); }, // Edit the wall
  run: doRun,
  reset: resetAll,
  view: (b) => setView(b.dataset.v),
  bar: toggleBar,
  // the sets: show one and unfold its settings, copy the shown one, remove it, and change what it holds
  edit: (b) => { const i = +b.dataset.v, shut = i === S.cur && S.facet; showSet(i); S.bar = true; S.facet = shut ? null : lastGroup; refreshAll(); },
  group: (b) => { S.facet = lastGroup = b.dataset.v; renderBar(); },
  clone: () => { if (cloneSet(S.cur)) { undoSteps = []; clearTimeout(undoT); S.bar = true; S.facet = lastGroup; setChanged(); } },
  drop: () => { S.facet = null; if (dropSets([S.cur]) !== false) focusChip(S.cur); },
  removing: () => { removing = !removing; S.facet = null; renderBar(); if (!removing) undoLater(); }, // after Done the Undo has its full time again
  rmset: (b) => { const i = dropSets([+b.dataset.v]); if (i !== false) focusChip(removing ? i : S.cur); },
  undo: undoDrop,
  show: (b) => { showSet(+b.dataset.v); refreshAll(); },
  step: (b, d) => { showSet((S.cur + d + S.sets.length) % S.sets.length); refreshAll(); },
  stepf: (b, d) => { const rd = ready(), i = rd.findIndex((r) => r.id === focusRun().id); if (rd.length) { showFall(rd[(i + d + rd.length) % rd.length].id); refreshAll(); } }, // round the catches of the set on the wall
  pick: (b) => { const f = fieldOf(b.dataset.k); undoSteps = []; setValue(f.k, f.opts[+b.dataset.i].v); setChanged(); },
  catch: (b) => { if (toggleCatch(b.dataset.v)) { undoSteps = []; setChanged(); } },
  by: (b) => { S.group = b.dataset.v; renderResults(); },
  look: (b) => { S.look = b.dataset.v; renderResults(); },
  qlen: (b, d) => { const i = +b.dataset.i, id = W.ids[i], all = curSet().draw_m, v = clamp(round((lenOf(i) == null ? all : lenOf(i)) + d * 0.05, 0.01), LEN_MIN, LEN_MAX); if (Math.abs(v - all) < 1e-9) delete W.ls[id]; else W.ls[id] = v; geoChanged(false); },
  qsame: () => { W.ls = {}; geoChanged(false); },
  tool: (b) => { S.tool = b.dataset.v; W.sel = -1; refreshAll(); },
  info: () => { infoOn = !infoOn; infoMode = stageEl.dataset.mode; renderStageTop(); const b = $('#stagetop .tinfo'); if (b && !infoOn) b.focus({ preventScroll: true }); },
  zoomtog: () => { S.zoomOn = !S.zoomOn; if (!S.zoomOn) cam.view = null; refreshAll(); },
  lean: (b, d) => { W.sel = -1; leanBy(d); geoChanged(false); },
  ang: (b, d) => { if (W.sel >= 0) setSecAngle(W.sel, d); geoChanged(false); },
  wall: (b, d) => { setHeight(d); geoChanged(false); },
  qd: (b, d) => { if (d > 0) addDrawGap(); else removeOne(); geoChanged(false); },
  focus: (b) => { showFall(b.dataset.v); refreshAll(); },
  depth: (b) => { S.depth = b.dataset.v; refreshAll(); },
  csv: (b) => downloadCSV(b.dataset.v),
  play: () => { if (S.playing) pause(); else if (S.time !== S.simTime) { S.simTime = S.time; atEnd = false; STAT.busy = false; S.s = -0.4; refreshAll(); play(); } else play(); }, // a changed simulation time: simulated again first
  // the one setting that does not go back to the wall: the falls shown stay as they are; Simulate, or play when it differs, simulates with it
  time: (b, d) => { const t = clamp(S.time + d, TIME_MIN, TIME_MAX); if (t === S.time) return; S.time = t; if (S.tab === 'results') renderDockWatch(); else refreshAll(); },
  speed: (b) => { S.speed = +b.dataset.v; if (S.tab === 'setup') renderDockBuild(); else { renderDockWatch(); $(`#dockWatch [data-act="speed"][data-v="${S.speed}"]`).focus({ preventScroll: true }); } }, // only how fast the film plays: nothing is simulated again
  about: (b) => { // a link in the page's footer shows its section below the links, one at a time; again hides it
    const was = b.getAttribute('aria-expanded') === 'true';
    document.querySelectorAll('.plinks button').forEach((x) => { const on = x === b && !was; x.setAttribute('aria-expanded', on); $('#' + x.dataset.v).hidden = !on; });
    if (!was) $('#' + b.dataset.v).scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  },
};
/* Press and hold a − or + of any stepper: one step at once, then after 400 ms a step every 80 ms, every 40 ms after a second
   more; until it is let go, the pointer leaves it, or it greys at its limit. One handler for them all. A stepper is drawn
   anew with every step, so its button is found again each time by what it does. The click that follows the pointer is not
   a step of its own; Enter and Space come as clicks without one and step once (a held key repeats by itself). */
const HOLD_ACTS = new Set(['lean', 'ang', 'wall', 'qd', 'time', 'qlen']);
let hold = null, swallowClick = false;
const holdSel = (b) => `button[data-act="${b.dataset.act}"][data-d="${b.dataset.d}"]` + (b.dataset.i != null ? `[data-i="${b.dataset.i}"]` : '');
const holdButton = () => [...document.querySelectorAll(hold.sel)].find((x) => x.offsetParent !== null);
function holdStep() {
  const b = holdButton(); if (!b || b.disabled) { holdEnd(); return; }
  ACTS[b.dataset.act](b, +b.dataset.d);
  const again = holdButton(); if (!again || again.disabled) { holdEnd(); return; }
  hold.n++; hold.t = setTimeout(holdStep, hold.n === 1 ? 400 : performance.now() - hold.t0 > 1400 ? 40 : 80);
}
function holdEnd() {
  if (!hold) return;
  clearTimeout(hold.t); hold = null;
}
document.addEventListener('pointerdown', (e) => {
  swallowClick = false;
  const b = e.button === 0 && e.target.closest && e.target.closest('button[data-act][data-d]');
  if (!b || !HOLD_ACTS.has(b.dataset.act) || b.disabled) return;
  e.preventDefault(); b.focus({ preventScroll: true }); // no text selection, and the focus stays on the stepper
  holdEnd(); swallowClick = true;
  hold = { sel: holdSel(b), n: 0, t: 0, t0: performance.now() };
  holdStep();
});
['pointerup', 'pointercancel'].forEach((k) => document.addEventListener(k, () => { holdEnd(); setTimeout(() => { swallowClick = false; }, 0); }));
document.addEventListener('pointermove', (e) => { if (!hold) return; const el = document.elementFromPoint(e.clientX, e.clientY), b = el && el.closest('button'); if (!b || !b.matches(hold.sel)) holdEnd(); });
document.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('button[data-act][data-d]')) e.preventDefault(); });
window.addEventListener('blur', holdEnd);
document.addEventListener('click', (e) => {
  if (swallowClick && e.detail > 0) { swallowClick = false; if (e.target.closest && !e.target.closest('[data-warn]')) return; } // the pointer has stepped already
  const w = e.target.closest('[data-warn]');
  if (w || warnPinned) { const again = w && warnPinned === w.dataset.warn; warnPinned = w && !again ? w.dataset.warn : null; warnTip(warnPinned ? w : null); if (w) return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const f = ACTS[b.dataset.act]; if (f) f(b, +b.dataset.d || 0);
});
/* R runs the falls from anywhere, Escape goes back to the wall. */
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && undoSteps.length && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); undoDrop(); return; }
  // Delete or Backspace on a set removes it; the keyboard stays at the same place in the row
  const chip = (e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.closest && e.target.closest('#fbar .sset');
  if (chip) { e.preventDefault(); if (S.sets.length > 1) { const i = dropSets([+chip.dataset.v]); if (i !== false) focusChip(i); } return; }
  if (e.key === 'Escape' && removing) { removing = false; renderBar(); undoLater(); const b = $('#fbar [data-act="removing"]'); if (b) b.focus({ preventScroll: true }); return; }
  // a slider takes the arrow keys but lets Escape through, so the panel closes from a slider too
  if (e.ctrlKey || e.metaKey || e.altKey || (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !(e.key === 'Escape' && e.target.type === 'range'))) return;
  // Enter and Space press what is a button by its role only: a warning mark, a result card, a row of the side-by-side table
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-warn], [role="button"][data-act]')) {
    e.preventDefault(); e.stopPropagation();
    const t = e.target, again = t.dataset.act && `${t.tagName}.${t.classList[0]}[data-act="${t.dataset.act}"][data-v="${t.dataset.v}"]`;
    t.click();
    if (again && !t.isConnected) { const n = $(again); if (n) n.focus({ preventScroll: true }); } // drawn afresh: the keyboard stays on it
  }
  else if (e.key === 'Escape' && infoOn) ACTS.info();
  else if (e.key === 'Escape' && warnPinned) { warnPinned = null; warnTip(null); }
  else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); doRun(); }
  else if (e.key === 'Escape' && S.facet) { S.facet = null; renderBar(); }
  else if (e.key === 'Escape' && S.tab === 'setup' && W.sel >= 0) { W.sel = -1; refreshAll(); }
  else if (e.key === 'Escape' && zoomed()) { cam.view = null; refreshAll(); }
  else if (e.key === 'Escape' && S.tab === 'results') { toWall(); refreshAll(); }
  else if (e.key === 's' || e.key === 'S') toggleBar();
});
/* a slider says its value while it moves and sets it when it is let go */
document.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.k, f = k && e.target.id === 'sv_' + k ? fieldOf(k) : null; if (f) $('#sv_' + k + 'Out').textContent = f.fmt(+e.target.value); });
document.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k && e.target.id === 'sv_' + k) { undoSteps = []; setValue(k, +e.target.value); setChanged(); } });
