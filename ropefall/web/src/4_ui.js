function resetAll() {
  resetGeo(); fixGeo(S.geo); cam.view = null; cam.recenter = true;
  UID = 0; S.sets = [newSet()]; S.cur = 0; S.focus = null; S.facet = null; removing = false; undoSteps = [];
  S.s = -0.4; S.playing = false;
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
function measHTML(D) {
  const hit = D.tightY <= HARNESS_M;
  return `<div class="m"><div class="v">${f1(D.ropeOut)}<small>m</small></div><div class="l">Rope paid out</div><div class="f">belayer to climber, with slack</div></div>
  <div class="m"><div class="v">${f1(D.freeFall)}<small>m</small></div><div class="l">Free fall</div><div class="f">twice the ${fl((D.freeFall - D.slack) / 2)} m above the last carabiner, plus ${f1(D.slack)} m slack</div></div>
  <div class="m"><div class="v">${f2(D.ff)}</div><div class="l">Fall factor</div><div class="f">free fall ÷ rope paid out</div></div>
  <div class="m${hit ? ' bad' : ''}"><div class="v">${f1(Math.max(0, D.tightY - HARNESS_M))}<small>m</small></div><div class="l">${hit ? 'Hits the ground' : 'Left to the ground'}</div><div class="f">${hit ? 'the climber lands before the rope comes tight' : 'when the rope comes tight'}</div></div>`;
}
const sideText = (z) => (Math.abs(z) < 0.05 ? 'in line' : f1(Math.abs(z)) + ' m ' + (z > 0 ? 'right' : 'left'));
function qdHTML(D) {
  const n = D.P.length, own = lens0().some((l) => l != null), rock = rockById(curSet().rock);
  const stepper = (act, i, v, what) => `<span class="step in"><button data-act="${act}"${i == null ? '' : ` data-i="${i}"`} data-d="-1" aria-label="Shorter, ${what}">${IC.minus}</button><output>${cm(v)}</output><button data-act="${act}"${i == null ? '' : ` data-i="${i}"`} data-d="1" aria-label="Longer, ${what}">${IC.plus}</button></span>`;
  const place = (i) => sideText(sideOf(i));
  const rockRow = (c) => `<tr class="rk"><td><span class="dotr"></span>Rope on rock · ${rockLen(c.len)}</td><td colspan="3">${esc(rock.name.toLowerCase())}, friction ${f2(c.mu)}</td><td>${Math.round(c.turn)}°</td><td title="tension ratio ${c.hold.toFixed(3)}">${Math.round((1 - 1 / c.hold) * 100)} %</td></tr>`;
  // the way back from quickdraws of their own length is a small symbol behind "Length": it has its place whether it shows or not, so nothing on the page moves when it comes and goes
  let h = `<div class="qdw"><table class="qd"><thead><tr><th>Quickdraw</th><th>Along the wall</th><th>Off the line</th><th>Length<button class="qreset" data-act="qsame" title="Make all ${cm(D.L)} again" aria-label="Make all quickdraws ${cm(D.L)} again"${own ? '' : ' disabled'}>${IC.reset}</button></th><th>Rope turns</th><th>Friction loss</th></tr></thead><tbody>`;
  for (let i = n - 1; i >= 0; i--) h += D.contacts.filter((c) => c.after === i).reverse().map(rockRow).join('') + `<tr><td><span class="dotq"></span>${i === n - 1 ? 'Last' : i === 0 ? 'First' : 'No. ' + (i + 1)}</td><td>${f1(S.geo.draws[i])} m</td><td>${place(i)}</td><td class="${lenOf(i) != null ? 'own' : ''}">${stepper('qlen', i, D.lens[i], 'quickdraw ' + (i + 1))}</td><td>${Math.round(D.turns[i])}°${i === n - 1 ? ' <span class="note">in the fall</span>' : ''}</td><td>${Math.round((1 - 1 / D.holds[i]) * 100)} %</td></tr>`;
  return h + `</tbody></table></div><p class="qdnote">Rope turns is the bend of the loaded rope at each quickdraw. Friction loss is the share of a 2 kN pull that friction takes there. <b>Rope drag:</b> the leader pulls ${f1(D.drag)} times as hard as on a straight rope.</p>`;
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
  return `<p class="lintro">Tick one or more. Each is its own fall.</p><div class="llist" role="group" aria-label="Catches">${CATCHES.map((c) => {
    const on = set.catches.includes(c.v), dials = FIELDS.filter((f) => f.only === c.v);
    return `<div class="lcatch${on ? ' on' : ''}" style="--c:${COL[c.v]}"><button class="lrow ltick" data-act="catch" data-v="${c.v}" aria-pressed="${on}"><span class="llab"><span class="box">${IC.check}</span><b>${c.name}</b></span><span class="lctl lnote">${c.note}</span></button>` +
      (on && dials.length ? `<div class="ldials" role="group" aria-label="${c.name}">${dials.map((f) => fieldHTML(f, true)).join('')}</div>` : '') + '</div>';
  }).join('')}</div>`;
}
/* Put new HTML into an element only when it differs, and keep the keyboard focus on the same control across it. */
function patch(el, html) {
  if (el._html === html) return;
  const a = document.activeElement, inside = a && el.contains(a);
  const sel = !inside ? null : a.id ? '#' + a.id : a.dataset.act ? `[data-act="${a.dataset.act}"]` + ['k', 'v', 'd', 'i'].map((k) => (a.dataset[k] != null ? `[data-${k}="${a.dataset[k]}"]` : '')).join('') : null;
  const top = el.scrollTop, left = el.scrollLeft;
  el.innerHTML = html; el._html = html;
  el.scrollTop = top; el.scrollLeft = left;
  if (sel) { const again = el.querySelector(sel); if (again) again.focus({ preventScroll: true }); }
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
  <h2 class="h">Build the fall</h2>
  <p class="lede">Drag the wall, the quickdraws, the climber and the belayer, then press Simulate.</p>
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
  const now = t.content.querySelectorAll('tr, .qdnote'), old = el.querySelectorAll('tr, .qdnote');
  if (el._h == null || now.length !== old.length) el.replaceChildren(t.content);
  else now.forEach((n, i) => { if (!n.isEqualNode(old[i])) old[i].replaceWith(n); });
  el._h = h;
}

/* ---------- stage chrome ---------- */
const stepper = (lab, act, val, unit, lo, hi, aria) => `<div class="dk"><span class="lab">${esc(lab)}</span><button data-act="${act}" data-d="-1" aria-label="${esc(aria[0])}"${lo ? ' disabled' : ''}>${IC.minus}</button><output>${val}${unit ? `<small>${unit}</small>` : ''}</output><button data-act="${act}" data-d="1" aria-label="${esc(aria[1])}"${hi ? ' disabled' : ''}>${IC.plus}</button></div>`;
/* the dock: the chosen section's angle (or the whole wall's), the height, the number of quickdraws; a step that would
   change nothing looks off */
function renderDockBuild() {
  const c = W.ctrl, j = W.sel, h = c[c.length - 1][1], n = W.draws.length, off = (fn) => !wouldAct(fn);
  let first;
  if (j >= 0 && S.view === 'side') { const ang = Math.round(angOf(c[j], c[j + 1])); first = stepper('Section ' + (j + 1) + ' angle', 'ang', ang + '°', '', off(() => setSecAngle(j, -1)), off(() => setSecAngle(j, 1)), ['Towards slab', 'Towards overhang']); }
  else { const a = Math.round(leanOf(c)); first = stepper('Wall angle', 'lean', a + '°', '', off(() => leanBy(-1)), off(() => leanBy(1)), ['Lean the whole wall back', 'Lean the whole wall out']); }
  const html = first + stepper('Wall height', 'wall', Math.round(h), 'm', h <= H_MIN + 1e-6 || off(() => setHeight(-1)), h >= H_MAX - 1e-6 || off(() => setHeight(1)), ['Lower the wall', 'Raise the wall']) +
    stepper('Quickdraws', 'qd', n, '', n <= 1, n >= MAX_DRAWS || !freeStretches(wprof(), W.draws).length, ['Remove a quickdraw', 'Add a quickdraw']);
  const el = $('#dockBuild'); if (el._html === html) return;
  const a = document.activeElement, fk = a && el.contains(a) ? `[data-act="${a.dataset.act}"][data-d="${a.dataset.d}"]` : null;
  el.innerHTML = html; el._html = html;
  if (fk) { const again = el.querySelector(fk); if (again) again.focus({ preventScroll: true }); }
}
const viewSwitch = () => `<div class="viewsw" role="group" aria-label="View of the wall"><button data-act="view" data-v="side" aria-pressed="${S.view === 'side'}">${IC.vside}Side</button><button data-act="view" data-v="front" aria-pressed="${S.view === 'front'}">${IC.vfront}Front</button></div>`;
/* Scroll to zoom: while on, the wheel, two fingers and + and − zoom the picture; turned off, the whole wall comes back */
const zoomSwitch = () => `<button class="pill zoomb ztog" data-act="zoomtog" aria-pressed="${S.zoomOn}" aria-label="Scroll to zoom: ${S.zoomOn ? 'on' : 'off'}" title="${S.zoomOn ? 'Scroll to zoom: on. The wheel or two fingers zoom the picture; turn off to go back to the whole wall.' : 'Scroll to zoom: off. Turn on to zoom the picture with the wheel or two fingers.'}">${IC.wheel}</button>`;
/* what reacts in the side view: the wall's outline, or the quickdraws (the switch keeps its place in Front, off) */
const toolSwitch = (gone) => `<div class="viewsw toolsw"${gone ? ' style="visibility:hidden" aria-hidden="true" inert' : ''} role="group" aria-label="What you shape in the picture"><button data-act="tool" data-v="wall" aria-pressed="${S.tool === 'wall' && S.view === 'side'}"${S.view === 'front' ? ' disabled' : ''}>Wall</button><button data-act="tool" data-v="qd" aria-pressed="${S.tool === 'qd' || S.view === 'front'}"${S.view === 'front' ? ' disabled' : ''}>Quickdraws</button></div>`;
function renderStageTop() {
  const mode = stageEl.dataset.mode, front = S.view === 'front';
  // the same row of tools while the wall is built and while the fall plays: what is not there in the fall keeps its place, so nothing moves
  // Reset is the first control at the top left, the same in Side and Front, while the wall is built
  const watch = mode !== 'build', tools = `<div class="tools build">${toolSwitch(watch)}${viewSwitch()}${zoomSwitch()}</div>`;
  let h = '';
  if (mode === 'build') h = `<button class="pill zoomb treset" data-act="reset" aria-label="Reset: back to the example" title="Reset: back to the example"${isChanged() ? '' : ' disabled'}>${IC.reset}</button>` + tools;
  else {
    const rd = ready(), f = focusRun(), many = S.sets.length > 1;
    // with more than one set, the shown one is named over the legend, with a step to the set before and after it
    h = (many ? `<div class="sstep" role="group" aria-label="Set on the wall"><button data-act="step" data-d="-1" aria-label="Previous set">${IC.prev}</button><b class="sl">${LETTER[S.cur]}</b><span title="${esc(setName(S.cur))}">${esc(setName(S.cur))}</span><button data-act="step" data-d="1" aria-label="Next set">${IC.next}</button></div>` : '') +
      (rd.length > 1 ? `<div class="sstep cstep${many ? ' second' : ''}" role="group" aria-label="Catch drawn solid"><button data-act="stepf" data-d="-1" aria-label="Previous catch">${IC.prev}</button><i class="cdot" style="background:${f.color}"></i><span>${esc(f.name)}</span><button data-act="stepf" data-d="1" aria-label="Next catch">${IC.next}</button></div>` : '') + tools;
  }
  const top = $('#stagetop'); if (top._html === h) return; top.innerHTML = h; top._html = h;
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
  cam.rb = resetBottom(); // read before the layers are written, so that reading it does not lay the page out again
  const D = derive(S.geo);
  if (!cam.frozen) layout(D); else if (cam.grow) growLayout(D);
  D.cl = climberLabel(D);
  if (D.front) renderStaticFront(D); else renderStatic(D);
  if (stageEl.dataset.mode === 'build') placeHandles(D, D.front ? buildLiveFront(D) : buildLive(D)); else watchLive();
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
  if (S.tab === 'results') { S.tab = 'setup'; S.playing = false; }
  refreshAll();
}
/* Simulating folds the settings away, so the fall and the results have the screen; going back to the
   wall brings them back. The page opens with them closed; nothing about them is remembered. */
let barAuto = false, lastGroup = 'catch'; // lastGroup: the group of settings that opens with a set
function doRun() {
  removing = false;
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
document.addEventListener('click', (e) => {
  const w = e.target.closest('[data-warn]');
  if (w || warnPinned) { const again = w && warnPinned === w.dataset.warn; warnPinned = w && !again ? w.dataset.warn : null; warnTip(warnPinned ? w : null); if (w) return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, d = +b.dataset.d || 0;
  if (a === 'tab') { S.tab = 'setup'; S.playing = false; if (barAuto) { S.bar = true; barAuto = false; } refreshAll(); window.scrollTo({ top: 0 }); } // Edit the wall
  else if (a === 'run') doRun();
  else if (a === 'reset') resetAll();
  else if (a === 'view') setView(b.dataset.v);
  else if (a === 'bar') { S.bar = !S.bar; S.facet = null; removing = false; barAuto = false; renderBar(); }
  // the sets: show one and unfold its settings, copy the shown one, remove it, and change what it holds
  else if (a === 'edit') { const i = +b.dataset.v, shut = i === S.cur && S.facet; showSet(i); S.bar = true; S.facet = shut ? null : lastGroup; refreshAll(); }
  else if (a === 'group') { S.facet = lastGroup = b.dataset.v; renderBar(); }
  else if (a === 'clone') { if (cloneSet(S.cur)) { undoSteps = []; clearTimeout(undoT); S.bar = true; S.facet = lastGroup; setChanged(); } }
  else if (a === 'drop') { S.facet = null; if (dropSets([S.cur]) !== false) focusChip(S.cur); }
  else if (a === 'removing') { removing = !removing; S.facet = null; renderBar(); if (!removing) undoLater(); } // after Done the Undo has its full time again
  else if (a === 'rmset') { const i = dropSets([+b.dataset.v]); if (i !== false) focusChip(removing ? i : S.cur); }
  else if (a === 'undo') undoDrop();
  else if (a === 'show') { showSet(+b.dataset.v); refreshAll(); }
  else if (a === 'step') { showSet((S.cur + d + S.sets.length) % S.sets.length); refreshAll(); }
  else if (a === 'stepf') { const rd = ready(), i = rd.findIndex((r) => r.id === focusRun().id); if (rd.length) { showFall(rd[(i + d + rd.length) % rd.length].id); refreshAll(); } } // round the catches of the set on the wall
  else if (a === 'pick') { const f = fieldOf(b.dataset.k); undoSteps = []; setValue(f.k, f.opts[+b.dataset.i].v); setChanged(); }
  else if (a === 'catch') { if (toggleCatch(b.dataset.v)) { undoSteps = []; setChanged(); } }
  else if (a === 'by') { S.group = b.dataset.v; renderResults(); }
  else if (a === 'look') { S.look = b.dataset.v; renderResults(); }
  else if (a === 'qlen') { const i = +b.dataset.i, id = W.ids[i], all = curSet().draw_m, v = clamp(Math.round(((lenOf(i) == null ? all : lenOf(i)) + d * 0.05) * 100) / 100, LEN_MIN, LEN_MAX); if (Math.abs(v - all) < 1e-9) delete W.ls[id]; else W.ls[id] = v; geoChanged(false); }
  else if (a === 'qsame') { W.ls = {}; geoChanged(false); }
  else if (a === 'tool') { S.tool = b.dataset.v; W.sel = -1; refreshAll(); }
  else if (a === 'zoomtog') { S.zoomOn = !S.zoomOn; if (!S.zoomOn) cam.view = null; refreshAll(); }
  else if (a === 'lean') { W.sel = -1; leanBy(d); geoChanged(false); }
  else if (a === 'ang') { if (W.sel >= 0) setSecAngle(W.sel, d); geoChanged(false); }
  else if (a === 'wall') { setHeight(d); geoChanged(false); }
  else if (a === 'qd') { if (d > 0) addDrawGap(); else removeOne(); geoChanged(false); }
  else if (a === 'focus') { showFall(b.dataset.v); refreshAll(); }
  else if (a === 'depth') { S.depth = b.dataset.v; refreshAll(); }
  else if (a === 'csv') downloadCSV(b.dataset.v);
  else if (a === 'play') { if (S.playing) pause(); else play(); }
  else if (a === 'about') { // a link in the page's footer shows its section below the links, one at a time; again hides it
    const was = b.getAttribute('aria-expanded') === 'true';
    document.querySelectorAll('.plinks button').forEach((x) => { const on = x === b && !was; x.setAttribute('aria-expanded', on); $('#' + x.dataset.v).hidden = !on; });
    if (!was) $('#' + b.dataset.v).scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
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
  else if (e.key === 'Escape' && warnPinned) { warnPinned = null; warnTip(null); }
  else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); doRun(); }
  else if (e.key === 'Escape' && S.facet) { S.facet = null; renderBar(); }
  else if (e.key === 'Escape' && S.tab === 'setup' && W.sel >= 0) { W.sel = -1; refreshAll(); }
  else if (e.key === 'Escape' && zoomed()) { cam.view = null; refreshAll(); }
  else if (e.key === 'Escape' && S.tab === 'results') { S.tab = 'setup'; S.playing = false; refreshAll(); }
  else if (e.key === 's' || e.key === 'S') { S.bar = !S.bar; S.facet = null; removing = false; barAuto = false; renderBar(); }
});
/* a slider says its value while it moves and sets it when it is let go */
document.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.k, f = k && e.target.id === 'sv_' + k ? fieldOf(k) : null; if (f) $('#sv_' + k + 'Out').textContent = f.fmt(+e.target.value); });
document.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k && e.target.id === 'sv_' + k) { undoSteps = []; setValue(k, +e.target.value); setChanged(); } });
