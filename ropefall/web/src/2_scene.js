/* ---------- camera ---------- */
const stageEl = $('#stage'), svg = $('#scene'), lStatic = $('#lStatic'), lLive = $('#lLive'), lHandles = $('#lHandles'), defs = $('#defs');
const cam = { k: 48, ox: 200, gy: 800, W: 660, H: 960, tox: 200, frozen: false, pit: 0 };
const X = (x) => cam.ox + x * cam.k, Y = (y) => cam.gy - y * cam.k;
const P2 = (p) => [X(p[0]), Y(p[1])];
const n1 = (v) => (Math.round(v * 10) / 10);
const pt = (p) => n1(X(p[0])) + ' ' + n1(Y(p[1]));
/* How much of the wall is in the picture: all of it, always, so that the fall looks the same whatever the wall's height.
   On a wall above 25 m a button closes in on the fall (S.zoom 'near') and back; the page never does that by itself.
   Close in, the picture runs from above the climber down to below the lowest point of the falls on the wall, 16.6 m at least. */
const tallWall = () => WALL_LEN > TALL + 0.2;
const zoomNow = () => (tallWall() && S.zoom === 'near' ? 'near' : 'wall');
function viewWindow() {
  if (zoomNow() === 'wall') return { bottom: 0, height: tallWall() ? WALL_LEN * 1.035 + 0.5 : WALL_LEN + 0.5, near: false }; // a little air over a tall wall, where half a metre is a few pixels
  const br = baseRun(); if (!br) return { bottom: 0, height: WALL_LEN * 1.035 + 0.5, near: false }; // before the first falls are worked out
  const D = derive(S.geo), rd = S.tab === 'results' ? ready() : [];
  const top = Math.min(WALL_LEN * D.cs + 0.5, D.yh + 3.2), low = (rd.length ? Math.min(...rd.map((r) => r.sc.summary.lowest_height_m)) : D.tightY - 2) - 3;
  const height = Math.max(VIEW_M, top - low), bottom = Math.max(0, top - height);
  return bottom < 2 ? { bottom: 0, height: Math.max(height, top), near: true } : { bottom, height, near: true };
}
const camKey = () => { const v = viewWindow(); return [v.near, v.bottom.toFixed(2), v.height.toFixed(2), pitShown(), S.tab === 'setup'].join(' '); };
function camLayout(snap) {
  const r = stageEl.getBoundingClientRect();
  cam.W = r.width; cam.H = r.height;
  const floor = cam.W < 560 ? 134 : 150; // what the controls at the bottom cover, the same on both tabs so that the wall keeps its size
  cam.pit = pitShown();
  const head = cam.W < 560 ? 52 : 12; // on a narrow picture the view switch spans the top, so the wall starts below it
  const v = viewWindow(), tn = Math.tan(rad(S.geo.angle));
  cam.key = camKey(); cam.y0 = v.bottom; cam.y1 = v.bottom + v.height;
  cam.k = (cam.H - floor - head) / (v.height + cam.pit);
  // across: the foot of the wall to its top, or the stretch of it that is in the picture
  const xTop = WALL_LEN * Math.sin(rad(S.geo.angle)), xa = v.near ? v.bottom * tn : 0, xb = v.near ? Math.min(xTop, cam.y1 * tn) : xTop;
  const xL = Math.min(xa, xb) - 1.0, xR = v.near ? Math.max(xa, xb) + 4.7 : Math.max(5.7, xTop + 1.5);
  if (tallWall() && !v.near && S.view !== 'front') cam.k = Math.min(cam.k, (cam.W - 20) / (xR - xL)); // a tall leaning wall has to fit across as well
  cam.gy = cam.H - floor - cam.pit * cam.k + v.bottom * cam.k; // room below the ground for a belayer who jumps off a drop; close in, the ground lies below the picture
  const need = (xR - xL) * cam.k;
  cam.tox = S.view === 'front' ? cam.W * 0.47 : need > cam.W - 20 ? cam.W - 10 - xR * cam.k : (cam.W - need) / 2 - xL * cam.k;
  if (snap || reduced) cam.ox = cam.tox;
}
let camRaf = 0;
function camSettle() {
  if (camRaf || cam.frozen) return;
  const step = () => {
    camRaf = 0;
    if (cam.frozen) return;
    const d = cam.tox - cam.ox;
    if (Math.abs(d) < 0.4) { cam.ox = cam.tox; renderScene(); return; }
    cam.ox += d * 0.2; renderScene();
    camRaf = requestAnimationFrame(step);
  };
  camRaf = requestAnimationFrame(step);
}

const pitShown = () => (S.tab === 'results' && RUNS.some((r) => r.kind === 'rescue') ? curSet().ledge : 0); // the drop below the stance, when the shown set has a rescue catch
/* ---------- text pills ---------- */
const mctx = document.createElement('canvas').getContext('2d');
const tw = (t, font) => { mctx.font = font || '600 12.5px Figtree'; return mctx.measureText(t).width; };
function pill(x, y, text, o) {
  o = o || {};
  let fs = o.fs || 12.5, pad = o.pad || 16, w = tw(text, '600 ' + fs + 'px Figtree') + pad; const h = o.h || 24;
  const left = (ww) => (o.anchor === 'start' ? x : o.anchor === 'end' ? x - ww : x - ww / 2);
  // a label stays inside the picture: set a little smaller if that is enough, pushed in from the edge if not
  if (left(w) + w > cam.W - 4 && !o.fs) { fs = 11.5; pad = 12; w = tw(text, '600 ' + fs + 'px Figtree') + pad; }
  const ax = cam.W > w + 8 ? clamp(left(w), 4, cam.W - w - 4) : left(w);
  return `<g${o.op != null ? ` opacity="${o.op}"` : ''}><rect x="${n1(ax)}" y="${n1(y - h / 2)}" width="${n1(w)}" height="${h}" rx="${h / 2}" fill="${o.bg || '#fff'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="1.5"` : ''}/><text x="${n1(ax + w / 2)}" y="${n1(y + fs * 0.35)}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="${o.fg || '#171a4a'}">${esc(text)}</text></g>`;
}
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
};

/* ---------- the static scenery: air, wall, floor ---------- */
const HOLDS = [];
function growHolds() { // the same holds low down whatever the height, and more of them on a taller wall
  if (HOLDS.len === WALL_LEN) return; HOLDS.length = 0; HOLDS.len = WALL_LEN;
  let d = 0.7, i = 0; while (d < WALL_LEN - 0.5) { const r = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1; HOLDS.push([d, 0.16 + r * 0.26, 0.07 + ((r * 7) % 1) * 0.11, i % 4]); d += 0.62 + ((r * 13) % 1) * 0.75; i++; }
}
/* the scale in metres at the right edge: every metre on a wall of ordinary height, every five or ten on a tall one */
const SCALE_W = 40; // the strip down the left edge that the height scale takes; what is written on the wall starts right of it
function scaleSVG(col) {
  const k = cam.k, W = cam.W, big = k >= 22 ? 2 : k >= 11 ? 5 : 10, small = k >= 11 ? 1 : 5, top = Math.floor(Math.min(WALL_LEN, cam.y1 + 1)), from = Math.max(1, Math.ceil(cam.y0));
  const rim = WALL_LEN * Math.cos(rad(S.geo.angle)), named = (m) => m % big === 0 && m <= rim - 9 / k; // the scale is written on the wall: it ends at the rim, and the last number keeps clear of it
  let h = '', last = 0;
  for (let m = from; m <= top; m++) if (named(m)) last = m;
  if (!col) { // the faint lines across, behind the wall
    for (let m = from; m <= top; m++) if (m % big === 0) h += `<path d="M0 ${n1(Y(m))}H${W}" stroke="#171a4a" stroke-opacity=".06"/>`;
    return h;
  }
  for (let m = from; m <= top; m++) {
    if (m % small || m > rim - 3 / k) continue;
    h += `<path d="M0 ${n1(Y(m))}h${m % big ? 6 : 11}" stroke="${col}" stroke-width="1.5" stroke-linecap="round"/>`;
    if (named(m)) h += `<text x="16" y="${n1(Y(m) + 4)}" font-size="11.500" font-weight="600" fill="${col}">${m}${m === last ? ' m' : ''}</text>`;
  }
  return `<g class="hscale">${h}</g>`;
}
const HOLD_COL = ['#ffffff', '#b9c5ff', '#171a4a', '#8ea0ff'];
function renderStatic(D) {
  growHolds();
  const k = cam.k, W = cam.W, H = cam.H, gy = cam.gy, deg = S.geo.angle;
  const F = [X(D.faceOff), gy], T = [X(WALL_LEN * D.sn + D.faceOff), Y(WALL_LEN * D.cs)];
  const ux = D.sn, uy = -D.cs, rr = Math.min(30, k * 0.6);
  // the face: straight, except where a bolt sits on a bulge or in a dimple
  const g = S.geo, bumpy = g.out.some((o) => Math.abs(o) > 1e-9);
  const face = (d) => { const b = bumpy ? bulge(g, d) : 0; return [X(d * D.sn + D.faceOff + b * D.cs), Y(d * D.cs - b * D.sn)]; };
  let prof = '';
  if (bumpy) for (let d = Math.max(0.1, g.draws[0] - BUMP); d < Math.min(WALL_LEN - 0.65, g.draws[g.draws.length - 1] + BUMP) + 1e-9; d += 0.05) { const p = face(d); prof += `L${n1(p[0])} ${n1(p[1])}`; }
  const wall = `M${n1(F[0])} ${gy + 4}L${n1(F[0])} ${gy}${prof}L${n1(T[0] - ux * rr)} ${n1(T[1] - uy * rr)}Q${n1(T[0])} ${n1(T[1])} ${n1(T[0] - rr)} ${n1(T[1])}L-80 ${n1(T[1])}L-80 ${gy + 4}Z`;
  const e = Math.max(5, k * 0.13), ax = e * (1 + Math.abs(D.sn)) / D.cs;
  defs.innerHTML =
    `<pattern id="nuts" width="${n1(k * 0.5)}" height="${n1(k * 0.5)}" patternUnits="userSpaceOnUse" patternTransform="translate(${n1(F[0])} ${gy}) rotate(${deg})"><circle cx="${n1(k * 0.25)}" cy="${n1(k * 0.25)}" r="${n1(Math.max(1.1, k * 0.032))}" fill="#fff" opacity=".2"/></pattern>` +
    `<pattern id="seams" width="${n1(k * 2.44)}" height="${n1(k * 2.44)}" patternUnits="userSpaceOnUse" patternTransform="translate(${n1(F[0])} ${gy}) rotate(${deg})"><path d="M0 0H${n1(k * 2.44)}M${n1(k * 1.22)} 0V${n1(k * 2.44)}M0 ${n1(k * 1.22)}H${n1(k * 1.22)}" stroke="#101c9c" stroke-width="1.5" opacity=".28" fill="none"/></pattern>` +
    `<clipPath id="wallclip"><path d="${wall}"/></clipPath>`;
  let h = `<rect width="${W}" height="${H}" fill="#e6ecff"/><circle cx="${n1(W * 0.8)}" cy="${n1(H * 0.2)}" r="${n1(W * 0.34)}" fill="#eef2ff"/>`;
  h += scaleSVG();
  HOLDS.forEach((o) => {
    const c = face(o[0]);
    h += `<ellipse cx="${n1(c[0])}" cy="${n1(c[1])}" rx="${n1(o[2] * k)}" ry="${n1(o[1] * k * 0.5)}" transform="rotate(${deg} ${n1(c[0])} ${n1(c[1])})" fill="${HOLD_COL[o[3]]}"/>`;
  });
  h += `<path d="${wall}" fill="#6c7fff"/><g clip-path="url(#wallclip)"><g transform="translate(${n1(-ax)} ${n1(e)})"><path d="${wall}" fill="#3248f2"/><path d="${wall}" fill="url(#seams)"/><path d="${wall}" fill="url(#nuts)"/></g></g>`;
  // angle from vertical, drawn at the foot of the wall
  if (Math.abs(deg) >= 1) {
    const R = k * 2.3, a1 = [F[0], gy - R], a2 = [F[0] + ux * R, gy + uy * R], col = deg > 0 ? '#fff' : '#171a4a';
    h += `<path d="M${n1(F[0])} ${gy}V${n1(gy - R - k * 0.5)}" stroke="${col}" stroke-width="1.5" stroke-dasharray="1 6" stroke-linecap="round" opacity=".8"/><path d="M${n1(a1[0])} ${n1(a1[1])}A${n1(R)} ${n1(R)} 0 0 ${deg > 0 ? 1 : 0} ${n1(a2[0])} ${n1(a2[1])}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" opacity=".9"/>`;
  }
  h += scaleSVG('#dfe5ff');
  const big = clamp(W * 0.115, 40, 78), ty = W < 560 && deg > 0 ? gy - Math.max(k * 4.3, (gy - T[1]) * 0.56) : gy - Math.max(k * 4.3, 104); // clear of the rope's colour scale; on a narrow picture where an overhanging wall leaves room
  h += `<text class="disp" x="${SCALE_W + 16}" y="${n1(ty)}" font-size="${n1(big)}" font-weight="800" fill="#fff" letter-spacing="-2">${Math.abs(deg)}°</text><text class="disp" x="${SCALE_W + 18}" y="${n1(ty + 26)}" font-size="18" font-weight="700" fill="#fff" opacity=".9">${deg > 0 ? 'overhang' : deg < 0 ? 'slab' : 'vertical'}</text>`;
  // floor and mat
  h += `<rect x="0" y="${gy}" width="${W}" height="${Math.max(0, H - gy)}" fill="#171a4a"/><rect x="${n1(F[0] - k * 0.5)}" y="${gy}" width="${n1(W - F[0] + k * 0.5 + 40)}" height="${n1(k * 0.36)}" rx="7" fill="#4a5be0"/><rect x="${n1(F[0] - k * 0.5)}" y="${gy}" width="${n1(W - F[0] + k * 0.5 + 40)}" height="4" rx="2" fill="#8ea0ff"/>`;
  lStatic.innerHTML = h;
}

/* The same wall turned to face you: across is metres sideways along the wall, up is height. */
function renderStaticFront(D) {
  growHolds();
  const k = cam.k, W = cam.W, H = cam.H, gy = cam.gy, deg = S.geo.angle;
  const xl = X(-WALL_HALF), xr = X(WALL_HALF), ty = Y(WALL_LEN * D.cs), rr = Math.min(30, k * 0.6);
  const wall = `M${n1(xl)} ${gy + 4}V${n1(ty + rr)}Q${n1(xl)} ${n1(ty)} ${n1(xl + rr)} ${n1(ty)}H${n1(xr - rr)}Q${n1(xr)} ${n1(ty)} ${n1(xr)} ${n1(ty + rr)}V${gy + 4}Z`;
  defs.innerHTML =
    `<pattern id="nuts" width="${n1(k * 0.5)}" height="${n1(k * 0.5 * D.cs)}" patternUnits="userSpaceOnUse" patternTransform="translate(${n1(X(0))} ${gy})"><circle cx="${n1(k * 0.25)}" cy="${n1(k * 0.25 * D.cs)}" r="${n1(Math.max(1.1, k * 0.032))}" fill="#fff" opacity=".2"/></pattern>` +
    `<pattern id="seams" width="${n1(k * 2.44)}" height="${n1(k * 2.44 * D.cs)}" patternUnits="userSpaceOnUse" patternTransform="translate(${n1(X(0))} ${gy})"><path d="M0 0H${n1(k * 2.44)}M${n1(k * 1.22)} 0V${n1(k * 2.44 * D.cs)}M0 ${n1(k * 1.22 * D.cs)}H${n1(k * 1.22)}" stroke="#101c9c" stroke-width="1.5" opacity=".28" fill="none"/></pattern>` +
    `<clipPath id="wallclip"><path d="${wall}"/></clipPath>` +
    `<radialGradient id="bumpOut"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".6" stop-color="#b9c5ff" stop-opacity=".4"/><stop offset="1" stop-color="#9fb0ff" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="bumpIn"><stop offset="0" stop-color="#0b1470" stop-opacity=".85"/><stop offset=".6" stop-color="#101c9c" stop-opacity=".5"/><stop offset="1" stop-color="#101c9c" stop-opacity="0"/></radialGradient>`;
  let h = `<rect width="${W}" height="${H}" fill="#e6ecff"/><circle cx="${n1(W * 0.8)}" cy="${n1(H * 0.2)}" r="${n1(W * 0.34)}" fill="#eef2ff"/>`;
  h += scaleSVG();
  h += `<path d="${wall}" fill="#3248f2"/><path d="${wall}" fill="url(#seams)"/><path d="${wall}" fill="url(#nuts)"/><g clip-path="url(#wallclip)">`;
  HOLDS.forEach((o, i) => {
    [0.13, 0.61].forEach((ph, j) => {
      const z = (((i * 0.618034 + ph) % 1) - 0.5) * (2 * WALL_HALF - 0.5), y = (o[0] + j * 0.31) * D.cs;
      h += `<ellipse cx="${n1(X(z))}" cy="${n1(Y(y))}" rx="${n1(o[1] * k * 0.5)}" ry="${n1(o[1] * k * 0.36 * D.cs)}" transform="rotate(${(i * 37 + j * 60) % 90 - 45} ${n1(X(z))} ${n1(Y(y))})" fill="${HOLD_COL[(o[3] + j) % 4]}" opacity=".9"/>`;
    });
  });
  // a bulge catches the light, a dimple lies in shade; each sits where its bolt is, so it follows the bolt sideways
  S.geo.out.forEach((o, i) => {
    if (Math.abs(o) < 0.025) return;
    const cx = X(D.P[i][0]), cy = Y(D.P[i][1]), rx = BUMP * 1.6 * k, ry = rx * Math.max(0.5, D.cs), a = (0.45 + 0.55 * Math.abs(o) / OUT_MAX).toFixed(2); // drawn wider than it is, or the handle would hide it
    h += `<ellipse class="bump" data-i="${i}" cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(rx)}" ry="${n1(ry)}" fill="url(#${o > 0 ? 'bumpOut' : 'bumpIn'})" opacity="${a}"/><ellipse cx="${n1(cx)}" cy="${n1(cy + (o > 0 ? 1 : -1) * ry * 0.16)}" rx="${n1(rx * 0.86)}" ry="${n1(ry * 0.86)}" fill="none" stroke="${o > 0 ? '#101c9c' : '#fff'}" stroke-width="${n1(Math.max(2.5, k * 0.07))}" stroke-dasharray="${n1(rx * 1.6)} ${n1(rx * 9)}" stroke-dashoffset="${n1(o > 0 ? -rx * 0.55 : -rx * 3.25)}" stroke-linecap="round" opacity="${(a * 0.6).toFixed(2)}"/>`;
  });
  h += `</g><path d="M${n1(X(0))} ${gy}V${n1(ty + 8)}" stroke="#fff" stroke-width="1.5" stroke-dasharray="1 7" stroke-linecap="round" opacity=".55"/>`;
  const slim = W < 560, big = slim ? 34 : clamp(W * 0.115, 40, 78), tyy = gy - k * 7.2, ink = xl > 60 ? '#171a4a' : '#fff'; // on a narrow picture the wall leaves a strip beside the scale, no more
  h += scaleSVG(xl > 52 ? '#7f84ad' : '#dfe5ff');
  h += `<text class="disp" x="${SCALE_W + 16}" y="${n1(tyy)}" font-size="${n1(big)}" font-weight="800" fill="${ink}" letter-spacing="-2">${Math.abs(deg)}°</text><text class="disp" x="${SCALE_W + 18}" y="${n1(tyy + (slim ? 20 : 26))}" font-size="${slim ? 14 : 18}" font-weight="700" fill="${ink}" opacity=".9">${deg > 0 ? 'overhang' : deg < 0 ? 'slab' : 'vertical'}</text>`;
  // floor, mat and a sideways scale in metres
  h += `<rect x="0" y="${gy}" width="${W}" height="${Math.max(0, H - gy)}" fill="#171a4a"/><rect x="${n1(xl - k * 0.5)}" y="${gy}" width="${n1(xr - xl + k)}" height="${n1(k * 0.36)}" rx="7" fill="#4a5be0"/><rect x="${n1(xl - k * 0.5)}" y="${gy}" width="${n1(xr - xl + k)}" height="4" rx="2" fill="#8ea0ff"/>`;
  for (let m = -3; m <= 3; m++) h += `<path d="M${n1(X(m))} ${n1(gy + k * 0.36 + 5)}v${m ? 6 : 10}" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>` + (m % 3 === 0 ? `<text x="${n1(X(m))}" y="${n1(gy + k * 0.36 + 30)}" text-anchor="middle" font-size="11.500" font-weight="600" fill="#fff" opacity=".75">${m ? Math.abs(m) + ' m ' + (m < 0 ? 'left' : 'right') : 'middle'}</text>` : '');
  lStatic.innerHTML = h;
}

/* ---------- where everything is at time s (seconds after letting go) ---------- */
function restDir(D) {
  let g = [0, -1]; const c = g[0] * D.n[0] + g[1] * D.n[1];
  if (c < 0.12) g = add(g, D.n, 0.12 - c);
  return norm(g);
}
function stateAt(D, run, s) {
  const sc = run && run.sc, tff = sc ? sc.summary.free_fall_time_s : D.tff, n = D.P.length, top = D.top;
  const Ltop = dist(top, D.start);
  let H, along = 0, up = 0, takenIn = 0, phase = 'ready', t = 0, tau = 0, force = 0, vy = 0, vb = 0, pieces = null;
  if (s <= 0) H = D.start.slice();
  else if (s < tff || !sc) {
    const ss = Math.min(s, tff), y = D.yh - 0.5 * G * ss * ss;
    // a climber who swings drifts out at the speed they left the wall with; on a slab they are eased under the last carabiner
    H = [D.front ? top[0] : D.swing ? D.start[0] + (run ? run.set : curSet()).push * ss : Math.max(lerp(D.start[0], top[0], smooth(ss / tff)), y * D.tn + 0.14), y];
    phase = s < tff ? 'fall' : 'tight'; vy = -G * ss;
    if (sc) { // a belayer who is already moving when the rope comes tight: running out, or pushing off early
      const u = smooth(clamp((ss / tff - 0.35) / 0.65, 0, 1));
      along = sc.series.belayer_along_m[0] * u; up = sc.series.belayer_up_m[0] * u; takenIn = Math.max(0, D.freeFall - sc.summary.free_fall_m) * u;
    }
  } else {
    const tm = (sc.series.climber_height_m.length - 1) * DT;
    t = Math.min(s - tff, tm);
    H = [top[0], sample(sc, 'climber_height_m', t)];
    along = sample(sc, 'belayer_along_m', t); up = sample(sc, 'belayer_up_m', t);
    vb = (sample(sc, 'belayer_up_m', Math.min(tm, t + 0.03)) - sample(sc, 'belayer_up_m', Math.max(0, t - 0.03))) / 0.06;
    force = sample(sc, 'climber_force_kN', t);
    tau = clamp(sample(sc, 'belayer_force_kN', t) / 1.2, 0.25, 1);
    // tension in each piece of rope, belayer to climber
    const x = clamp(t / DT, 0, sc.series.climber_height_m.length - 1), i0 = Math.min(sc.series.climber_height_m.length - 2, Math.floor(x));
    pieces = sc.series.piece_kN.map((a) => lerp(a[i0], a[i0 + 1], x - i0));
    phase = 'caught';
  }
  const dTop = dist(top, H);
  let spare = 0, loop = D.slack;
  if (phase === 'fall' || phase === 'tight') { spare = Math.max(0, Ltop - dTop); loop = clamp(D.slack - takenIn - Math.max(0, dTop - Ltop), 0, D.slack); if (dTop > Ltop) tau = 0.12; }
  if (phase === 'caught') loop = 0;
  const B = [D.belay[0] + D.hd[0] * along, D.belay[1] + up]; // run toward the wall, lifted off the ground
  // Each quickdraw hangs from its bolt until the rope loads it, then swings to where the model says it settles.
  const bolts = D.P, w = phase === 'caught' ? smooth(tau * 2) : phase === 'ready' ? 0 : smooth(tau * 4);
  const C = D.P.map((p, i) => {
    const m = mixp(D.HG[i], D.CL[i], w), v = [m[0] - p[0], m[1] - p[1]], l = Math.hypot(v[0], v[1]) || 1;
    const far = Math.max(Math.hypot(D.HG[i][0] - p[0], D.HG[i][1] - p[1]), Math.hypot(D.CL[i][0] - p[0], D.CL[i][1] - p[1]), 0.03);
    return add(p, v, Math.min(1, far / l)); // keep it on its sling while it swings
  });
  if (phase === 'caught') H = [!D.front && sc.summary.climber_swings ? sample(sc, 'climber_out_m', t) : C[n - 1][0], H[1]];
  // the rope's way up: through every carabiner, and over the rock wherever it lies on it
  const path = [];
  C.forEach((c, i) => { path.push(c); D.rocks.forEach((r) => { if (r.after === i) path.push(r.p); }); });
  // a belayer who has jumped off a drop has the ground that far below their stance
  const floorY = sc && sc.summary.ledge_m > 0 && up < -0.3 ? -sc.summary.ledge_m : 0;
  return { H, B, C, path, bolts, loop, spare, phase, t, tau, force, along, up, vy, vb, tff, s, floorY, pieces };
}

/* ---------- figures: two-bone limbs so hands and feet land where they should ---------- */
const SEG = { torso: 0.5, neck: 0.2, ua: 0.29, fa: 0.29, th: 0.47, sh: 0.47 };
function ik(A, T, l1, l2, sgn) {
  const dx = T[0] - A[0], dy = T[1] - A[1], d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.004);
  const b = Math.atan2(dy, dx), a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [[A[0] + l1 * Math.cos(b + sgn * a), A[1] + l1 * Math.sin(b + sgn * a)], [A[0] + d * Math.cos(b), A[1] + d * Math.sin(b)]];
}
function rig(hip, lean, tilt, hands, feet, sg, squash) {
  const tl = SEG.torso * (1 - (squash || 0));
  const neck = [hip[0] + Math.sin(lean) * tl, hip[1] + Math.cos(lean) * tl];
  const head = [neck[0] + Math.sin(lean + tilt) * SEG.neck, neck[1] + Math.cos(lean + tilt) * SEG.neck];
  const aL = ik(neck, hands[0], SEG.ua, SEG.fa, sg[0]), aR = ik(neck, hands[1], SEG.ua, SEG.fa, sg[1]);
  const gL = ik(hip, feet[0], SEG.th, SEG.sh, sg[2]), gR = ik(hip, feet[1], SEG.th, SEG.sh, sg[3]);
  return { hip, neck, head, eL: aL[0], hL: aL[1], eR: aR[0], hR: aR[1], kL: gL[0], fL: gL[1], kR: gR[0], fR: gR[1], ha: lean + tilt };
}
function mixRig(a, b, u) {
  if (u <= 0) return a; if (u >= 1) return b;
  const o = {};
  for (const j in a) o[j] = j === 'ha' ? lerp(a.ha, b.ha, u) : mixp(a[j], b[j], u);
  return o;
}
function climberRig(D, st) {
  const H = st.H, s = st.s, face = (dd) => [D.onWall[0] + D.u[0] * dd + D.faceOff + 0.02, D.onWall[1] + D.u[1] * dd];
  const wob = s < 0 ? Math.sin(clamp(s + 0.4, 0, 0.4) / 0.4 * Math.PI) : 0; // a slip just before letting go
  const climb = D.front // seen from behind, spread on the wall
    ? rig(D.start, 0.05 + wob * 0.08, -wob * 0.15, [add(D.start, [-0.36, 0.9 - wob * 0.02]), mixp(add(D.start, [0.4, 0.74]), add(D.start, [0.52, 0.36]), wob)],
      [add(D.start, [-0.34, -0.74]), mixp(add(D.start, [0.36, -0.5]), add(D.start, [0.24, -0.82]), wob * 0.6)], [1, -1, -1, 1])
    : rig(D.start, D.th * 0.6 - 0.1 + wob * 0.1, -0.1 - wob * 0.2,
      [face(0.98 - wob * 0.02), mixp(face(0.68), add(D.start, [0.3, 0.42]), wob)], [face(-0.62), mixp(face(-0.24), add(D.start, [-0.05, -0.55]), wob * 0.6)], [1, 1, -1, -1]);
  if (st.phase === 'ready') return climb;
  const sf = Math.min(s, st.tff), u = sf / st.tff, w = Math.sin(sf * 17), w2 = Math.cos(sf * 13);
  const fallLean = 0.34 * smooth(u * 1.6);
  const nk = [H[0] + Math.sin(fallLean) * SEG.torso, H[1] + Math.cos(fallLean) * SEG.torso];
  const fall = rig(H, fallLean, 0.12,
    [add(nk, [-0.3 + 0.07 * w, 0.44 + 0.1 * u]), add(nk, [0.36 + 0.05 * w2, 0.36 + 0.1 * u - 0.06 * w])],
    [add(H, [-0.36 + 0.07 * w2, -0.6 + 0.14 * u]), add(H, [0.1 - 0.05 * w, -0.8 + 0.1 * u])], [1, -1, -1, -1]);
  if (st.phase !== 'caught') return mixRig(climb, fall, smooth(sf / 0.2));
  const t = st.t, j = Math.exp(-5 * t) * Math.cos(13 * t), sway = Math.exp(-1.6 * t) * Math.sin(5.2 * t);
  const lean = 0.3 + 0.32 * j + 0.05 * sway;
  const hang = D.front
    ? rig(H, 0.05 * sway, -0.25 * j, [add(H, [-0.05, 0.62]), add(H, [0.05, 0.46])],
      [add(H, [-0.27 + 0.06 * sway, -0.84 + 0.3 * Math.abs(j)]), add(H, [0.25 + 0.09 * sway, -0.86 + 0.22 * Math.abs(j)])], [1, -1, -1, 1], 0.1 * clamp(st.force / 4, 0, 1))
    : rig(H, lean, -0.4 * j - 0.08,
      [add(H, [0.01, 0.62]), add(H, [0.0, 0.46])],
      [add(H, [-0.6 + 0.26 * j + 0.05 * sway, -0.3 - 0.36 * j]), add(H, [-0.5 + 0.2 * j + 0.08 * sway, -0.54 - 0.26 * j])], [1, 1, -1, -1], 0.1 * clamp(st.force / 4, 0, 1));
  const hf = smooth((t - 0.06) / 0.34);
  const mid = mixRig(fall, hang, smooth(t / 0.16));
  if (hf < 1) { // arms arrive late: they are still flung up when the rope bites
    const up = rig(H, D.front ? 0 : lean, 0, [add(H, [-0.26, 1.02 + 0.1 * j]), add(H, [0.4, 0.92 + 0.1 * j])], [mid.fL, mid.fR], [1, -1, -1, -1]);
    mid.eL = mixp(up.eL, hang.eL, hf); mid.hL = mixp(up.hL, hang.hL, hf); mid.eR = mixp(up.eR, hang.eR, hf); mid.hR = mixp(up.hR, hang.hR, hf);
  }
  return mid;
}
function belayerRig(D, st, ropeTo) {
  const hip = add(st.B, D.front ? [0, -0.07] : [0.07, -0.07]);
  // feet stay under the belayer and take strides while they are pulled over the ground
  const stride = Math.sin(st.along * 6.5), bx = st.B[0], reachX = D.hd[0] * 0.24 * stride;
  const fy = st.floorY;
  const plant = D.front ? [[bx + 0.2 + reachX, fy + Math.max(0, 0.1 * stride)], [bx - 0.2 - reachX, fy + Math.max(0, -0.1 * stride)]]
    : [[bx + 0.21 + reachX, fy + Math.max(0, 0.1 * stride)], [bx - 0.1 - reachX, fy + Math.max(0, -0.1 * stride)]];
  const need = Math.max(dist(hip, plant[0]), dist(hip, plant[1])), air = smooth((need - 0.9) / 0.1);
  const t = st.t, lag = clamp(st.vb * 0.07, -0.3, 0.3), sw = st.phase === 'caught' ? Math.exp(-1.8 * t) * Math.sin(7 * t) * 0.1 : 0;
  const feet = [mixp(plant[0], add(hip, [0.13 + lag * 0.8 + sw, -0.86 + Math.abs(lag) * 0.2]), air), mixp(plant[1], add(hip, [-0.07 + lag + sw * 1.4, -0.9 + Math.abs(lag) * 0.25]), air)];
  const dir = norm([ropeTo[0] - st.B[0], ropeTo[1] - st.B[1]]);
  const guide = add(st.B, dir, 0.42), brake = add(st.B, [0.2, -0.17]);
  const lean = 0.1 + 0.1 * air - lag * 0.3;
  const r = D.front ? rig(hip, -lag * 0.3, 0, [guide, brake], feet, [1, -1, -1, 1]) : rig(hip, lean, 0.3, [guide, brake], feet, [1, 1, -1, -1]);
  r.brake = r.hR; return r;
}
function figSVG(r, col, o) {
  const k = cam.k, limb = Math.max(3.4, k * 0.125), torso = limb * 1.75, hr = k * 0.155, ol = o.ghost ? 0 : Math.max(2, k * 0.045);
  const q = (a) => a.map((p, i) => (i ? 'L' : 'M') + pt(p)).join('');
  const far = q([r.neck, r.eL, r.hL]) + q([r.hip, r.kL, r.fL]), near = q([r.neck, r.eR, r.hR]) + q([r.hip, r.kR, r.fR]), tor = q([r.hip, r.neck]);
  const hd = P2(r.head), hip = P2(r.hip);
  const lc = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  let h = `<g${o.ghost ? ' opacity=".5"' : ''}>`;
  if (ol) h += `<g stroke="#171a4a" ${lc}><path d="${far + near}" stroke-width="${n1(limb + ol * 2)}"/><path d="${tor}" stroke-width="${n1(torso + ol * 2)}"/></g><circle cx="${n1(hd[0])}" cy="${n1(hd[1])}" r="${n1(hr + ol)}" fill="#171a4a"/>`;
  const dark = shade(col, -0.24);
  h += `<path d="${far}" stroke="${o.ghost ? col : dark}" stroke-width="${n1(limb)}" ${lc}/><path d="${tor}" stroke="${col}" stroke-width="${n1(torso)}" ${lc}/><circle cx="${n1(hd[0])}" cy="${n1(hd[1])}" r="${n1(hr)}" fill="${col}"/><path d="${near}" stroke="${col}" stroke-width="${n1(limb)}" ${lc}/>`;
  if (!o.ghost) {
    const a = r.ha * 180 / Math.PI;
    if (o.helmet) h += `<path transform="translate(${n1(hd[0])} ${n1(hd[1])}) rotate(${n1(a - 14)})" d="M${n1(-hr - 1.2)} ${n1(hr * 0.12)}A${n1(hr + 1.2)} ${n1(hr + 1.2)} 0 0 1 ${n1(hr + 1.2)} ${n1(hr * 0.12)}Z" fill="#fff" stroke="#171a4a" stroke-width="${n1(ol * 0.85)}" stroke-linejoin="round"/>`;
    else h += `<path transform="translate(${n1(hd[0])} ${n1(hd[1])}) rotate(${n1(a + 8)})" d="M${n1(-hr * 0.2)} ${n1(-hr - 0.6)}A${n1(hr + 0.6)} ${n1(hr + 0.6)} 0 0 1 ${n1(hr + 0.6)} ${n1(hr * 0.1)}L${n1(hr * 0.3)} ${n1(-hr * 0.05)}Z" fill="#171a4a"/>`;
    // harness and, on the climber, a chalk bag
    const tx = Math.sin(r.ha - (o.helmet ? 0 : 0)), nx = r.neck[0] - r.hip[0], ny = r.neck[1] - r.hip[1], nl = Math.hypot(nx, ny) || 1, px = -ny / nl, py = nx / nl;
    const hb = add(r.hip, [nx / nl, ny / nl], 0.07);
    h += `<path d="M${pt(add(hb, [px, py], torso / k * 0.5))}L${pt(add(hb, [px, py], -torso / k * 0.5))}" stroke="#171a4a" stroke-width="${n1(Math.max(2.5, k * 0.06))}" stroke-linecap="butt"/>`;
    if (o.helmet) { const cb = add(r.hip, [-px, -py], torso / k * 0.5 + 0.05); h += `<circle cx="${n1(X(cb[0]))}" cy="${n1(Y(cb[1]) + 2)}" r="${n1(k * 0.075)}" fill="#fff" stroke="#171a4a" stroke-width="${n1(ol * 0.8)}"/>`; }
  }
  return h + '</g>';
}

/* ---------- rope ---------- */
function bezLen(p0, p1, p2, p3) {
  let L = 0, pr = p0;
  for (let i = 1; i <= 20; i++) { const u = i / 20, v = 1 - u; const q = [v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0], v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1]]; L += dist(pr, q); pr = q; }
  return L;
}
function loopCtrl(B, C1, slack) {
  if (slack < 0.03) return null;
  const want = dist(B, C1) + slack;
  const make = (q) => {
    const y1 = B[1] - 1.15 * q, y2 = lerp(B[1], C1[1], 0.4) - 1.05 * q, o1 = Math.max(0, 0.07 - y1), o2 = Math.max(0, 0.07 - y2);
    return [[B[0] - 0.1 * q - 0.04 + 0.7 * o1, Math.max(0.07, y1)], [lerp(B[0], C1[0], 0.62) + 0.1 * q - 0.9 * o2, Math.max(0.07, y2)]];
  };
  let lo = 0, hi = 6;
  for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, c = make(m); if (bezLen(B, c[0], c[1], C1) < want) lo = m; else hi = m; }
  return make((lo + hi) / 2);
}
function ropePath(D, st) {
  const n = st.C.length, top = st.C[n - 1];
  let d = 'M' + pt(st.H);
  if (st.spare > 0.03) {
    const c = dist(st.H, top), sag = Math.sqrt(3 * Math.max(c, 0.3) * st.spare / 8) * 1.5, mid = mixp(st.H, top, 0.5);
    d += 'Q' + pt([mid[0] + sag * 0.75 + 0.1, mid[1] - sag * 0.55]) + ' ' + pt(top);
  } else d += 'L' + pt(top);
  for (let i = st.path.length - 2; i >= 0; i--) d += 'L' + pt(st.path[i]);
  const lc = loopCtrl(st.B, st.C[0], st.loop);
  d += lc ? 'C' + pt(lc[1]) + ' ' + pt(lc[0]) + ' ' + pt(st.B) : 'L' + pt(st.B);
  return { d, lc };
}
function loopLow(st) { // lowest point of the slack loop, for its label and handle
  const lc = loopCtrl(st.B, st.C[0], st.loop);
  if (!lc) return mixp(st.B, st.C[0], 0.3);
  let best = st.B;
  for (let i = 1; i < 12; i++) { const u = i / 12, v = 1 - u; const q = [v * v * v * st.B[0] + 3 * v * v * u * lc[0][0] + 3 * v * u * u * lc[1][0] + u * u * u * st.C[0][0], v * v * v * st.B[1] + 3 * v * v * u * lc[0][1] + 3 * v * u * u * lc[1][1] + u * u * u * st.C[0][1]]; if (q[1] < best[1]) best = q; }
  return best;
}
/* Colour for a tension, from slack (pale) through yellow and orange to red at `full` kN. */
const HEAT = [[0, [223, 229, 255]], [0.25, [255, 210, 63]], [0.6, [255, 138, 40]], [1, [220, 60, 61]]];
function heat(kN, full) {
  const u = clamp(kN / full, 0, 1);
  let i = 1; while (i < HEAT.length - 1 && u > HEAT[i][0]) i++;
  const a = HEAT[i - 1], b = HEAT[i], f = (u - a[0]) / (b[0] - a[0]);
  return 'rgb(' + a[1].map((c, j) => Math.round(lerp(c, b[1][j], f))).join(',') + ')';
}
/* The scale for the rope's colours: the highest tension any fall on show reaches in any piece, rounded up. */
function heatFull() {
  let mx = 1;
  ready().forEach((r) => { mx = Math.max(mx, r.sc.summary.peak_climber_kN); });
  return Math.ceil(mx);
}
function ropeSVG(D, st, col, ghost) {
  const k = cam.k, rp = ropePath(D, st), w = Math.max(2.6, k * 0.07);
  if (ghost) return `<path d="${rp.d}" fill="none" stroke="${col}" stroke-width="${n1(w * 0.7)}" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/>`;
  const thin = 1 - 0.22 * (st.phase === 'caught' ? clamp(st.force / 4, 0, 1) : 0);
  const edge = `<path d="${rp.d}" fill="none" stroke="#171a4a" stroke-width="${n1(w * thin + 3.6)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (st.pieces && !rp.lc && st.spare <= 0.03) {
    // Caught: every piece between two quickdraws, or a quickdraw and the rock, carries its own tension, and is coloured by it.
    const n = st.path.length, full = heatFull(), pts = [st.B].concat(st.path, [st.H]);
    let h = edge;
    for (let i = 0; i <= n; i++) h += `<path d="M${pt(pts[i])}L${pt(pts[i + 1])}" fill="none" stroke="${heat(st.pieces[i], full)}" stroke-width="${n1(w * thin)}" stroke-linecap="round"/>`;
    return h;
  }
  return edge + `<path d="${rp.d}" fill="none" stroke="${col}" stroke-width="${n1(w * thin)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${rp.d}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="${n1(w * thin)}" stroke-dasharray="${n1(k * 0.11)} ${n1(k * 0.3)}" stroke-linejoin="round"/>`;
}
/* where the rope lies on the rock: a scuff mark on it */
function rubSVG(D) {
  const k = cam.k; let h = '';
  D.rocks.forEach((r) => { const c = P2(r.p), q = Math.max(5.5, k * 0.13); h += `<g class="rub"><circle cx="${n1(c[0])}" cy="${n1(c[1])}" r="${n1(q)}" fill="#ff8a1f" stroke="#171a4a" stroke-width="2"/><path d="M${n1(c[0] - q * 0.45)} ${n1(c[1] - q * 0.45)}l${n1(q * 0.9)} ${n1(q * 0.9)}M${n1(c[0] - q * 0.45)} ${n1(c[1] + q * 0.45)}l${n1(q * 0.9)} ${n1(-q * 0.9)}" stroke="#171a4a" stroke-width="1.6" stroke-linecap="round"/></g>`; });
  return h;
}
function hardwareSVG(D, st, hideRings) {
  const k = cam.k; let h = '';
  st.C.forEach((c, i) => {
    const b = P2(st.bolts[i]), cc = P2(c);
    h += `<path d="M${n1(b[0])} ${n1(b[1])}L${n1(cc[0])} ${n1(cc[1])}" stroke="#171a4a" stroke-width="${n1(Math.max(5, k * 0.13))}" stroke-linecap="round"/><path d="M${n1(b[0])} ${n1(b[1])}L${n1(cc[0])} ${n1(cc[1])}" stroke="#ffd23f" stroke-width="${n1(Math.max(2.4, k * 0.07))}" stroke-linecap="round"/><circle cx="${n1(b[0])}" cy="${n1(b[1])}" r="${n1(Math.max(3, k * 0.075))}" fill="#dfe5ff" stroke="#171a4a" stroke-width="2"/>`;
    if (!hideRings) h += `<circle cx="${n1(cc[0])}" cy="${n1(cc[1])}" r="${n1(Math.max(4.5, k * 0.11))}" fill="#fff" stroke="#171a4a" stroke-width="${n1(Math.max(2.4, k * 0.06))}"/>`;
  });
  return h;
}
function tailSVG(D, st, br, col, ghost) {
  if (ghost) return '';
  const k = cam.k, w = Math.max(2.6, k * 0.07), pile = [D.belay[0] + 0.5, 0.05];
  const d = `M${pt(st.B)}L${pt(br.brake)}Q${pt([br.brake[0] + 0.12, lerp(br.brake[1], 0, 0.6)])} ${pt(pile)}`;
  return `<ellipse cx="${n1(X(pile[0] + 0.1))}" cy="${n1(Y(0.07))}" rx="${n1(k * 0.24)}" ry="${n1(k * 0.065)}" fill="none" stroke="#171a4a" stroke-width="${n1(w + 3)}"/><ellipse cx="${n1(X(pile[0] + 0.1))}" cy="${n1(Y(0.07))}" rx="${n1(k * 0.24)}" ry="${n1(k * 0.065)}" fill="none" stroke="${col}" stroke-width="${n1(w)}"/><path d="${d}" fill="none" stroke="#171a4a" stroke-width="${n1(w + 3.6)}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${n1(w)}" stroke-linecap="round"/>`;
}
function actorSVG(D, run, s, o) {
  const st = stateAt(D, run, s), col = o.color, n = st.C.length;
  const lc = loopCtrl(st.B, st.C[0], st.loop), ropeTo = lc ? lc[0] : st.C[0];
  const br = belayerRig(D, st, lc ? add(st.B, [-0.25, 0.5]) : ropeTo), cr = climberRig(D, st);
  let h = '';
  if (!o.ghost) h += hardwareSVG(D, st, o.hideRings);
  h += tailSVG(D, st, br, col, o.ghost) + ropeSVG(D, st, col, o.ghost);
  if (!o.ghost) h += rubSVG(D);
  if (!o.ghost && !o.hideRings) st.C.forEach((c) => { const cc = P2(c); h += `<path d="M${n1(cc[0] - cam.k * 0.11)} ${n1(cc[1])}a${n1(cam.k * 0.11)} ${n1(cam.k * 0.11)} 0 0 0 ${n1(cam.k * 0.22)} 0" fill="none" stroke="#171a4a" stroke-width="${n1(Math.max(2.4, cam.k * 0.06))}" stroke-linecap="round"/>`; });
  h += figSVG(br, col, { ghost: o.ghost }) + figSVG(cr, col, { ghost: o.ghost, helmet: true });
  return { h, st, cr, br };
}

/* ---------- build mode: live dimensions drawn on the wall ---------- */
function dimV(x, y1, y2, col) { // vertical measure with end ticks, world coords
  return `<path d="M${n1(X(x) - 5)} ${n1(Y(y1))}h10M${n1(X(x))} ${n1(Y(y1))}V${n1(Y(y2))}M${n1(X(x) - 5)} ${n1(Y(y2))}h10" stroke="${col}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
}
/* How high the climber is above the last quickdraw, how far they fall freely, and what is left to the ground. */
function fallDims(D, st) {
  const k = cam.k, n = D.P.length;
  let h = '', lab = '';
  // climber height above the last quickdraw
  const xc = D.front ? WALL_HALF + 0.3 : D.start[0] + 0.85;
  h += dimV(xc, D.P[n - 1][1], D.yh, '#171a4a') + `<path d="M${pt(st.bolts[n - 1])}H${n1(X(xc))}" stroke="#171a4a" stroke-width="1.5" stroke-dasharray="1 5" stroke-linecap="round" opacity=".6"/>`;
  lab += pill(X(xc) + 20, Y((D.P[n - 1][1] + D.yh) / 2), f1(S.geo.above) + ' m above the bolt', { anchor: 'start', bg: drag && drag.kind === 'climber' ? '#ffd23f' : '#fff' });
  // free fall and what is left to the ground
  const xf = D.front ? WALL_HALF + 0.75 : D.top[0] + 1.25, hit = D.tightY <= HARNESS_M, ty = Math.max(D.tightY, HARNESS_M);
  const gr = rig([D.top[0], ty], 0.3, -0.08, [[D.top[0] + 0.01, ty + 0.62], [D.top[0], ty + 0.46]], [[D.top[0] - 0.6, ty - 0.3], [D.top[0] - 0.5, ty - 0.54]], [1, 1, -1, -1]);
  const q = (a) => a.map((p, i) => (i ? 'L' : 'M') + pt(p)).join('');
  h += `<g fill="none" stroke="${hit ? '#dc3c3d' : '#171a4a'}" stroke-width="2" stroke-dasharray="1 5.5" stroke-linecap="round" opacity=".75"><path d="M${pt(D.top)}L${pt([D.top[0], ty])}"/><path d="${q([gr.neck, gr.eL, gr.hL]) + q([gr.hip, gr.kL, gr.fL]) + q([gr.neck, gr.eR, gr.hR]) + q([gr.hip, gr.kR, gr.fR]) + q([gr.hip, gr.neck])}"/><circle cx="${n1(X(gr.head[0]))}" cy="${n1(Y(gr.head[1]))}" r="${n1(k * 0.155)}"/></g>`;
  h += dimV(xf, D.yh, ty, hit ? '#dc3c3d' : '#171a4a');
  lab += pill(X(xf) + 12, Y((D.yh + ty) / 2), 'free fall ' + f1(D.freeFall) + ' m', { anchor: 'start', bg: '#171a4a', fg: '#fff' });
  if (hit) lab += pill(X(xf) + 12, Y(0) - 16, 'hits the ground first', { anchor: 'start', bg: '#dc3c3d', fg: '#fff' });
  else {
    if (ty * k > 46) h += dimV(xf, ty, HARNESS_M, '#7f84ad');
    lab += pill(X(xf) + 12, Y(ty * 0.5) + (ty * k > 46 ? 0 : -16), 'rope comes tight ' + f1(D.tightY) + ' m up', { anchor: 'start', bg: '#fff' });
  }
  return { h, lab };
}
function buildLive(D) {
  const k = cam.k, run = baseRun();
  const act = actorSVG(D, run, -1, { color: run.color });
  const st = act.st, n = D.P.length;
  let h = '', lab = '';
  // gaps between quickdraws, on the wall side
  const inn = [-D.n[0], -D.n[1]];
  for (let i = 0; i < n; i++) {
    const a = i ? D.P[i - 1] : [D.faceOff, 0], b = D.P[i], m = add(mixp(a, b, 0.5), inn, 0.95), a2 = add(a, inn, 0.42), b2 = add(b, inn, 0.42);
    const hot = drag && drag.kind === 'draw' && (drag.i === i || drag.i === i - 1);
    h += `<path d="M${pt(add(a2, D.u, 0.08))}L${pt(add(b2, D.u, -0.08))}" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="${hot ? 1 : 0.55}"/>`;
    if (D.gaps[i] * k > 46) lab += pill(X(m[0]), Y(m[1]), f1(D.gaps[i]) + ' m', { bg: hot ? '#ffd23f' : 'rgba(16,28,156,.55)', fg: hot ? '#171a4a' : '#fff', h: 22, fs: 12 });
  }
  // rope turn at the first quickdraw
  if (D.turns[0] >= 1) { const p = add(st.C[0], D.n, 0.62); lab += pill(X(p[0]) + 6, Y(p[1]) - 4, 'rope turns ' + Math.round(D.turns[0]) + '° under load', { anchor: 'start', h: 22, fs: 12 }); }
  D.rocks.forEach((r) => { lab += pill(X(r.p[0]) + 16, Y(r.p[1]), 'rope on rock, turns ' + Math.round(r.turn) + '°', { anchor: 'start', h: 22, fs: 12, bg: '#ff8a1f', fg: '#171a4a' }); });
  const fd = fallDims(D, st); h += fd.h; lab += fd.lab;
  // belayer distance and slack
  const by = cam.gy + cam.k * 0.36 + 16;
  h += `<path d="M${n1(X(D.faceOff))} ${n1(by - 5)}v10M${n1(X(D.faceOff))} ${n1(by)}H${n1(X(D.belay[0]))}M${n1(X(D.belay[0]))} ${n1(by - 5)}v10" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".8"/>`;
  lab += pill(X(D.belay[0]) + 22, by, f1(D.belay[0]) + ' m from the wall', { anchor: 'start', bg: drag && drag.kind === 'belayer' ? '#ffd23f' : 'rgba(255,255,255,.16)', fg: drag && drag.kind === 'belayer' ? '#171a4a' : '#fff', h: 22, fs: 12 });
  const low = loopLow(st);
  lab += pill(X(Math.max(low[0], D.belay[0]) + 0.75) + 8, Y(Math.max(low[1], 0.25)) - 2, f1(D.slack) + ' m slack', { anchor: 'start', h: 22, fs: 12, bg: drag && drag.kind === 'slack' ? '#ffd23f' : '#fff' });
  lLive.innerHTML = h + act.h + lab;
  return { st, low };
}

/* ---------- build mode with the wall facing you: how far sideways, and how much the rope turns ---------- */
function buildLiveFront(D) {
  const k = cam.k, run = baseRun(), act = actorSVG(D, run, -1, { color: run.color });
  const st = act.st, n = D.P.length;
  let h = '', lab = '';
  for (let i = 0; i < n; i++) {
    const z = S.geo.side[i], hot = drag && drag.kind === 'draw' && drag.i === i && !drag.detached, t = Math.round(D.turns[i]), parts = [];
    if (Math.abs(z) >= 0.05) parts.push(f1(Math.abs(z)) + ' m ' + (z > 0 ? 'right' : 'left'));
    if (Math.abs(S.geo.out[i]) >= 0.025) parts.push(outText(S.geo.out[i]));
    if (S.geo.len[i] != null) parts.push(Math.round(S.geo.len[i] * 100) + ' cm long');
    if (i < n - 1 && t >= 1) parts.push('rope turns ' + t + '°');
    if (!parts.length && !hot) continue;
    const out = z > 0 || (z === 0 && D.belay[0] <= 0) ? 1 : -1;
    lab += pill(X(st.C[i][0]) + out * 20, Y(st.C[i][1]), parts.join(', ') || 'in line', { anchor: out > 0 ? 'start' : 'end', h: 22, fs: 12, bg: hot ? '#ffd23f' : 'rgba(16,28,156,.6)', fg: hot ? '#171a4a' : '#fff' });
  }
  const fd = fallDims(D, st); h += fd.h; lab += fd.lab;
  const by = cam.gy + cam.k * 0.36 + 16, bz = S.geo.belayZ, hotB = drag && drag.kind === 'belayer';
  lab += pill(X(D.belay[0]) + 22, by, Math.abs(bz) < 0.05 ? 'belayer in the middle' : 'belayer ' + f1(Math.abs(bz)) + ' m ' + (bz > 0 ? 'right' : 'left'), { anchor: 'start', bg: hotB ? '#ffd23f' : 'rgba(255,255,255,.16)', fg: hotB ? '#171a4a' : '#fff', h: 22, fs: 12 });
  const low = loopLow(st);
  const away = D.P[0][0] >= D.belay[0] ? -1 : 1; // on the side away from the first quickdraw
  if (D.slack >= 0.05) lab += pill(X(D.belay[0] + away * 0.5), Y(0.5), f1(D.slack) + ' m slack', { anchor: away < 0 ? 'end' : 'start', h: 22, fs: 12 });
  lLive.innerHTML = h + act.h + lab;
  return { st, low };
}

const burst = (c, k) => { let h = ''; for (let i = 0; i < 7; i++) { const an = Math.PI * (0.08 + i * 0.14), r1_ = k * 0.5, r2 = k * 0.85; h += `<path d="M${n1(c[0] + Math.cos(an) * r1_)} ${n1(c[1] - Math.sin(an) * r1_)}L${n1(c[0] + Math.cos(an) * r2)} ${n1(c[1] - Math.sin(an) * r2)}" stroke="#dc3c3d" stroke-width="4" stroke-linecap="round"/>`; } return h; };
/* ---------- the falls of the shown set, all at once ---------- */
function watchLive(D0) {
  const k = cam.k, fr = focusRun(), tl = timeline();
  let h = '', ov = '';
  if (tl.preview) {
    const D = derive(S.geo), a = actorSVG(D, null, S.s, { color: baseRun().color });
    h = a.h;
    if (a.st.phase === 'tight') ov += pill(X(a.st.H[0]) + 46, Y(a.st.H[1]), 'the rope comes tight here, ' + f1(D.tightY) + ' m up', { anchor: 'start', bg: '#171a4a', fg: '#fff', h: 26 });
    lLive.innerHTML = h + ov; return;
  }
  const rd = ready(), main = fr.sc ? fr : rd[0];
  if (cam.pit > 0) { // the drop the rescue belayer jumps off: the ground falls away on the far side of their stance
    const D1 = derive(S.geo, main.set), x0 = D1.front ? X(D1.belay[0] - 0.7) : X(D1.belay[0] + 0.02), x1 = D1.front ? X(D1.belay[0] + 0.7) : cam.W;
    h += `<rect x="${n1(x0)}" y="${cam.gy - 1}" width="${n1(x1 - x0)}" height="${n1(cam.pit * k + 1)}" fill="#e6ecff"/><path d="M${n1(x0)} ${cam.gy}V${n1(cam.gy + cam.pit * k)}H${n1(x1)}" fill="none" stroke="#8ea0ff" stroke-width="3"/>`;
    ov += pill(x0 + 10, cam.gy + cam.pit * k - 14, f1(cam.pit) + ' m drop', { anchor: 'start', h: 22, fs: 12, bg: '#171a4a', fg: '#fff' });
  }
  rd.filter((r) => r !== main).forEach((r) => { h += actorSVG(derive(S.geo, r.set), r, S.s, { color: r.color, ghost: true }).h; });
  const D = derive(S.geo, main.set), a = actorSVG(D, main, S.s, { color: main.color }), st = a.st, sm = main.sc.summary;
  // start marker, and how far the climber has dropped so far
  const fallen = D.yh - (S.s <= 0 ? D.yh : st.phase === 'caught' ? Math.min(...main.sc.series.climber_height_m.slice(0, Math.max(1, Math.round(st.t / DT) + 1))) : st.H[1]);
  const xb = D.start[0] + 0.95;
  h += `<path d="M${n1(X(D.start[0]) - k * 0.2)} ${n1(Y(D.yh))}H${n1(X(xb) + 5)}" stroke="#171a4a" stroke-width="1.5" stroke-dasharray="1 5" stroke-linecap="round" opacity=".55"/>`;
  if (fallen > 0.15) { ov += dimV(xb, D.yh, D.yh - fallen, '#171a4a') + pill(X(xb) + 12, Y(D.yh - fallen / 2), 'fallen ' + f1(fallen) + ' m', { anchor: 'start', bg: '#171a4a', fg: '#fff' }); }
  // motion lines while dropping
  if (st.phase === 'fall' && st.vy < -2.5) { const L = clamp(-st.vy * 0.05, 0.1, 0.5); [-0.3, 0, 0.3].forEach((dx, i) => { ov += `<path d="M${pt([st.H[0] + dx, st.H[1] + 1.15 + (i === 1 ? 0.12 : 0)])}v${n1(-L * k)}" stroke="#171a4a" stroke-width="3" stroke-linecap="round" opacity=".28"/>`; }); }
  if (st.phase === 'caught') {
    const fc = st.force, fb = sample(main.sc, 'belayer_force_kN', st.t), ft = sample(main.sc, 'top_draw_load_kN', st.t), n = st.C.length;
    const pk = clamp(1 - Math.abs(st.t - sm.time_of_peak_s) / 0.12, 0, 1);
    if (pk > 0) { const c = P2(st.C[n - 1]); for (let i = 0; i < 5; i++) { const an = -0.3 + i * 0.42, r1_ = k * 0.34, r2 = k * (0.48 + 0.16 * pk); ov += `<path d="M${n1(c[0] + Math.cos(an) * r1_)} ${n1(c[1] - Math.sin(an) * r1_)}L${n1(c[0] + Math.cos(an) * r2)} ${n1(c[1] - Math.sin(an) * r2)}" stroke="#171a4a" stroke-width="3" stroke-linecap="round" opacity="${n1(pk)}"/>`; } }
    ov += pill(X(st.C[n - 1][0]) + 30, Y(st.C[n - 1][1]) - 20, 'last quickdraw ' + f1(ft) + ' kN', { anchor: 'start', h: 26 });
    ov += pill(X(st.H[0]) + 42, Y(st.H[1]) + 26, 'climber ' + f1(fc) + ' kN', { anchor: 'start', h: 26 });
    ov += pill(X(st.B[0]) + 40, Y(st.B[1]) - 2, 'belayer ' + f1(fb) + ' kN', { anchor: 'start', h: 26 });
    const lift = (st.B[1] - D.belay[1]);
    if (lift > 0.08) ov += pill(X(st.B[0]) + 40, Y(st.B[1]) + 26, 'lifted ' + f1(lift) + ' m', { anchor: 'start', bg: '#171a4a', fg: '#fff', h: 24 });
    else if (st.along > 0.15) ov += pill(X(st.B[0]) + 40, Y(st.B[1]) + 26, 'pulled ' + f1(st.along) + ' m towards the wall', { anchor: 'start', bg: '#171a4a', fg: '#fff', h: 24 });
    const ri = sm.belayer_ran_in;
    if (ri && st.t >= ri.t_s && st.t < ri.t_s + 0.6) ov += burst(P2(st.B), k) + pill(X(st.B[0]) + 40, Y(st.B[1]) - 30, 'under the first quickdraw at ' + kmh(ri.speed_m_s) + ' km/h', { anchor: 'start', bg: '#dc3c3d', fg: '#fff', h: 26 });
    // the swing ends on the rock: a mark where the climber meets it, in red when it is a hard one
    const cw = sm.climber_wall_hit;
    if (cw && st.t >= cw.t_s && st.t < cw.t_s + 0.8) ov += burst(P2(st.H), k) + pill(X(st.H[0]) + 42, Y(st.H[1]) - 6, 'into the wall at ' + kmh(cw.speed_m_s) + ' km/h', { anchor: 'start', bg: wallLevel(cw.speed_m_s) === 'red' ? '#dc3c3d' : wallLevel(cw.speed_m_s) ? '#fbb315' : '#171a4a', fg: wallLevel(cw.speed_m_s) === 'amber' ? '#171a4a' : '#fff', h: 26 });
    const bw = sm.belayer_hit_wall;
    if (bw && st.t >= bw.t_s && st.t < bw.t_s + 0.6) ov += burst(P2(st.B), k) + pill(X(st.B[0]) + 40, Y(st.B[1]) - 30, 'hits the wall at ' + kmh(bw.speed_m_s) + ' km/h', { anchor: 'start', bg: '#dc3c3d', fg: '#fff', h: 26 });
    // the rope's colours: a scale, and with the fall stopped the tension written on every piece
    const full = heatFull(), lw = Math.min(130, Math.max(74, cam.W * 0.3 - SCALE_W)), lx = SCALE_W + 21, ly = cam.gy - 38; // at the foot of the wall, where nothing else is written
    ov += `<g><rect x="${lx - 9}" y="${n1(ly - 22)}" width="${n1(lw + 18)}" height="50" rx="10" fill="#fff" opacity=".94"/>` + Array.from({ length: 24 }, (_, i) => `<rect x="${n1(lx + i * lw / 24)}" y="${n1(ly)}" width="${n1(lw / 24 + 0.6)}" height="8" fill="${heat((i + 0.5) / 24 * full, full)}"/>`).join('') +
      `<rect x="${lx}" y="${n1(ly)}" width="${n1(lw)}" height="8" rx="2" fill="none" stroke="#171a4a" stroke-width="1.5"/><text x="${lx}" y="${n1(ly - 6)}" font-size="11.5" font-weight="700" fill="#171a4a">Rope tension</text><text x="${lx}" y="${n1(ly + 21)}" font-size="11" font-weight="600" fill="#171a4a">0</text><text x="${n1(lx + lw)}" y="${n1(ly + 21)}" text-anchor="end" font-size="11" font-weight="600" fill="#171a4a">${full} kN</text></g>`;
    if (!S.playing && st.pieces) {
      const pts = [st.B].concat(st.path, [st.H]);
      for (let i = 1; i < st.path.length; i++) { // the pieces between quickdraws; the two end pieces have their own labels
        if (dist(pts[i], pts[i + 1]) * k < 34) continue;
        const m = mixp(pts[i], pts[i + 1], 0.5);
        ov += pill(X(m[0]) - 14, Y(m[1]), f1(st.pieces[i]) + ' kN', { anchor: 'end', h: 20, fs: 11.5, bg: heat(st.pieces[i], full), stroke: '#171a4a' });
      }
    }
    const bh = sm.belayer_hit;
    if (bh && st.t >= bh.t_s) ov += burst(P2(st.B), k) + pill(X(st.B[0]) + 40, Y(st.B[1]) - 30, 'hits the first quickdraw at ' + kmh(bh.speed_m_s) + ' km/h', { anchor: 'start', bg: '#dc3c3d', fg: '#fff', h: 26 });
  }
  const gh = sm.ground_hit;
  if (gh && S.s >= sm.free_fall_time_s + Math.max(0, gh.t_s) - 1e-6) ov += burst([X(st.H[0]), Y(0.1)], k) + pill(X(st.H[0]) + 46, Y(1.9), 'hits the ground at ' + kmh(gh.speed_m_s) + ' km/h', { anchor: 'start', bg: '#dc3c3d', fg: '#fff', h: 28, fs: 13.5 });
  lLive.innerHTML = h + a.h + ov;
}
