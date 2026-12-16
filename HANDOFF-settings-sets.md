# Handoff: settings sets in Ropefall

Written 2026-12-16 for someone who has not seen the conversation behind it.
Ropefall is a single-file offline web page that simulates a lead climbing fall
(`ropefall/web/`; Rust engine compiled to wasm, plain JS and SVG, no libraries).

**Short version:** the port of "settings sets, as a list" into `web/src/` is done as far as
code and tests go. `web/whipper.html` builds, loads without console output, and
`web/uitest.mjs` passes on desk and phone (re-run by the coordinator after the agent
stopped: 209 ok, no console output). The drafts are deleted (`web/sets-1.html`,
`web/sets-2.html`, `web/drafts/`, on the user's instruction). What is left: a last look
at screenshots, the user's yes/no on a few removals (section 9b), and small polish.

**Changed after this was written (16 December, by the user's word; see "Defaults and the
picture" in `HANDOVER.md`):** the example is a 25 m wall with ten quickdraws, 70 kg
climber and belayer, static belayer and soft catch only; the button reads "Simulate"; the
height scale is on the left; the "Shape the wall" hint is gone; the picture never zooms by
itself. Where the text below says 16 m, six quickdraws, 85 kg or three default catches,
that is the state before. The results grid described below (one number per cell, with a
switch) was replaced by groups drawn as cards, bars or a table; `gridHTML`, `S.metric` and
the `metric` action no longer exist.

---

## 1. The goal, in the user's words

- "Maybe the cleanest is to have only one scenario and allow up to settings configarions.
  then for each set a simulation should be run and comparable. per setting set only one
  thing per category is allowed to be set. Have an agent build that. I imagine somewhat of
  a table of "drafted settings that can be changed and cloned" and once at least one exists
  (a default one) one can run a simulation"
- After seeing two drafts: "I choose sets as list. the catch should be part of these
  setting but it should allow as the only setting to select multiple."
- "it should always show all belay scenarios" (earlier; now superseded by the catch being
  a multi-select inside each set).
- "currently there are too many buttons and options complexity blows up quickly. also some
  text is much too long. Keep it simple and consistent!"
- "please use climbin gargain rather than words like Playing!"
- "the charts display should also follow the screnarion and should also let the user
  download a table for each graph for all scenarios."
- On the drafts: "you can remove 1 and 3. also the draft folder... if it's not in use
  now." and "also when draft 2 is not the main ropefallhtml you can also remove that last
  draft".

Read as a brief (agreed with the coordinator):

1. One wall (route, positions, angle, height), shared by everything.
2. Up to **6 settings sets**. A set holds exactly one value for every setting. The one
   exception is the **catch**: it belongs to the set and is the only multi-select
   (static belayer, soft, hard, rescue; at least one; default static + soft + hard).
3. A list of sets: a default one exists from the start; a set can be changed, cloned
   (adding = cloning) and removed (never the last).
4. Results: a grid, sets down and catches across, in the fixed order static, soft, hard,
   rescue; columns are the catches selected in at least one set; a quiet empty cell where
   a set lacks a catch. Picking a set puts it on the wall, in the cards and in the charts.
   At most 6 x 4 = 24 falls. No cartesian product, no "primary", no Compare button.
5. CSV files and per-chart tables hold every fall that was run, named by set and catch.
6. Words: catch, belay, slack, runout, quickdraws, fall. Nothing called
   "Playing", "film" or "watch" in the interface. A row is a "set", never a "scenario".
7. When the page is the sets version and the checks pass: delete `web/sets-1.html`,
   `web/sets-2.html` and the whole `web/drafts/` folder.

Standing wishes: settings easy to reach; the page looks the same on every device; results
concise; warnings only for the selected fall; the model and the page very fast.

---

## 2. The design as built

**The row of sets** sits under the top bar where the settings groups used to be
(`#fbar`). One chip per set: a letter A to F (by position) and what makes the set
different. A dashed chip "+ Copy B" clones the shown set. On a phone only the shown set's
chip carries its name; the others are their letter. The row wraps instead of scrolling.

**Changing a set:** pressing a chip puts that set on the wall and unfolds its settings
right below (`#fpanel`): four tabs, Catch / Gear / People / Friction. Named choices are
round "pick one" chips; numbers are sliders; the catches are square tick chips ("one or
more, each is its own fall"). The soft catch's two sliders appear only when the soft catch
is selected in that set, the rescue catch's two only with the rescue catch. "Remove set B"
is at the foot of the panel and absent when there is one set. Pressing the chip again, the
x, Escape, or anywhere outside the bar closes the panel.

**Names:** set A is named by rope and belayer ("Cobra · 85 kg belayer"). Every other set
by what differs from A ("Joker · 60 kg belayer"), plus its catches when they are not A's
("soft & rescue", "static only"). An identical copy is "Same as A". In files the name is
ASCII with no commas and without the catches part: `B: Joker + 60 kg belayer - Soft catch`.

**Results:** head "Results  3 sets, 9 falls". With more than one set, a grid: a switch of
up to four numbers (Climber, Into the wall, Belayer, Fall), catch columns, one row per
set. A cell is a fall: number, small difference from set A with the same catch, a bar on a
shared scale, a warning mark. Empty cell = a dash. Pressing a row's name shows that set;
pressing a cell selects that fall (and shows its set). Below: the shown set's name, the
selected fall's warnings, one card per catch of that set, and the fold with charts. Charts
are the shown set's; files and chart tables hold all falls. With one set there is no grid.

**On the wall:** with more than one set a stepper "< B Joker >" sits above the legend of
catches.

---

## 3. State of the port, file by file

The safety copy of everything before the port is in
`/home/agent/.claude/jobs/23ceedee/tmp/before-sets/` (see section 6). Nothing is half
edited. No wrappers, no renamed functions, no swapping of globals around the model call.

| File | Changed lines | State |
|---|---|---|
| `src/0_model.js` | 0 (identical by checksum) | untouched |
| `src/1_core.js` | 277 | done |
| `src/2_scene.js` | 18 | done |
| `src/3_interact.js` | 14 | done |
| `src/4_ui.js` | 183 | done |
| `src/5_results.js` | 156 | done |
| `src/6_player.js` | 30 | done |
| `src/app.css` | 141 | done |
| `src/body.html` | 6 | done |
| `uitest.mjs` | 142 | done, passing |
| `build.py`, Rust crate, `README.md`, `HANDOVER.md`, `test-model.js`, `sweep.js`, `shots.sh` | 0 | untouched |

### State shape

```js
S = { tab, depth, view, zoom, bar, facet,   // facet: which group of the shown set's settings is unfolded, or null
      geo,                                  // the one wall
      sets: [ {uid, catches: ['braced','soft','hard'], rope, device, slack_m, draw_m,
               climber_kg, belayer_kg, push, body, jumpHeight, jumpDelay, reaction, ledge,
               rock, friction, grip} ],     // 1 to 6
      cur,                                  // index of the set on the wall
      focus,                                // id of the selected fall: 'r' + set.uid + '_' + catch
      metric,                               // the number the grid shows
      s, playing, speed, hasRun }
```

- `BASE` is now the default set (it absorbed `BASE_COMBO`). `EXPONENT` is a constant
  (was `S.exponent`). `MAX_SETS = 6`, `LETTER = 'ABCDEF'`.
- `ALL` = every fall (sets in order, catches in order). `RUNS` = the shown set's falls;
  the wall, cards, charts, `ready()`, `focusRun()`, `baseRun()`, `timeline()` use `RUNS`.
- A fall: `{id, set, si, kind, key, sc, error, pending, name, short, color, prov, title, full}`.
  `kind` is the catch (was `combo.catch`); `full` is the file name.
- Caches: `MEMO` (results, keyed by wall + the set's values relevant to that catch + catch;
  trimmed above 240 entries) replaces `CACHE`. `DERIVED` (geometry) is keyed by wall + the
  set's slack, quickdraw length, friction, grip, rock, push.
- `STAT` and `window.ropefall = { stat, falls() }` exist only for tests and timing.

### New functions

`1_core.js`: `CATCHES`, `catchOf`, `FIELDS` (every setting: group, label, options or
slider range, formatting, name, the catch it belongs to), `GROUPS`, `fieldOf`, `inUse`,
`newSet`, `curSet`, `catchText`, `setParts`, `setName`, `setValue`, `toggleCatch`,
`cloneSet`, `removeSet`, `fallKey`, `solve`, `pump`, `showSet`, `showFall`.
`4_ui.js`: `fieldHTML`, `catchesHTML`. `5_results.js`: `MEAS` and helpers
(`measList`, `measNow`, `mv`, `fm`, `fmu`), `gridDelta`, `gridHTML`.

### Changed signatures

- `modelRun(set, kind)` (was `modelRun(combo)` reading globals).
- `derive(geo, set)` (set defaults to the shown one) and `measure(geo, set)`
  (were `derive(geo, slack, drawLen)` reading `S.friction` etc.).
- `computeRuns()` builds `ALL`, solves the shown set at once and leaves the rest to
  `pump()` between frames.
- `cardsHTML(runs, f, b)` now also draws a waiting or failed fall; scales come from `ALL`.
- `renderResults()` skips the DOM write when nothing changed (`el._key`).
- `renderBar()`, `renderStageTop()`, `resetAll()`, `isChanged`, `boot()` rewritten in place.

### Removed (tick-several model)

`BASE_COMBO`, `ROWS`, `rowOf`, `freshSel`, `S.sel`, `optList`, `describe`, `comboKey`,
`colorFor`, `COL_ALT`, `TODO_COL`, `pushName`, `CACHE`, `resultFor`, `setPrimary`,
`toggleTick`, `rowHTML`, `slider`, `picked`, `filterGroups`, `chipsHTML`, `addOpen`,
the globals `S.climberKg, S.body, S.push, S.friction, S.exponent, S.grip, S.rock,
S.jumpHeight, S.jumpDelay, S.reaction, S.ledge`, and the actions `tick, custom, cstep,
rock, push, ckg, body, unrun, addrun, compare, facet`. CSS: `.cmp`, `.rc*`, `.stalewrap`,
`.tag.base`, `.tag.todo`, `.chip.big`, `.rockhelp`.

**Old code still present but dead:** none found from the tick model (a scan for
identifiers used once found only `restDir` in `2_scene.js`, which was already unused
before). CSS classes `adv grab sec sr` are unused and were so before.

### Actions (`data-act`)

New: `edit` (show a set and open/close its settings), `group`, `clone`, `drop`, `show`,
`step`, `pick` (with `data-k`, `data-i`), `catch`, `metric`. Sliders have ids `sv_<key>`.
Kept: `tab, run, reset, view, bar, zoom, wall, ang, qd, slk, qall, qlen, qsame, focus,
depth, csv, play`.

### Hash options as they are now

Unchanged: `view=front`, `side=`, `out=`, `belayz=`, `wall=`, `zoom=`, `draws=`, `len=`,
`belayx=`, `above=`, `angle=`, `tab=results`, `detailed`, `bar=0`, `s=`.
Go to set A: `rock=`, `push=`, `drawlen=`, `ledge=`, `reaction=`.
New: `catches=soft,rescue` (set A's catches), `sets=N` (the example plus N-1 fixed
variations, for looking at the page with several sets), `set=C` (which set is shown),
`open=catch|gear|people|fine` (the shown set's settings unfolded at that group).
Gone: `only=`, `all`, `drawer`, and the old meanings of `open=`.

### Other behaviour changes made on the way (tell the user)

- The tab "Set up" is now called **"Wall"** (it sat next to "sets"; "Edit the wall" and
  "Back to the wall" already led there).
- The view switch reads "Side" / "Front" (was "From the side" / "From the front", which
  wrapped on a phone).
- An open settings panel now closes on pointer-down outside the bar, not on click. A press
  on the picture starts a drag and never becomes a click on a phone, so the old rule did
  not fire there.
- `ropefall-falls.csv` gained columns: `set`, `bodies`, `carabiner_friction`,
  `grip_on_the_ground`, `soft_catch_jump_m`, `soft_catch_jump_after_tight_s`,
  `rescue_catch_reaction_s`, `rescue_catch_drop_m` (sets can differ in these now). The
  `provisional` column was always "no" before (it read a field that did not exist); it
  now says "yes" for the hard and the rescue catch.
- Help texts in the settings were cut to one sentence each (see section 8).

---

## 4. What works in the built page, and what was not looked at

Seen working (headless Chromium, 1440x1000 and 390x844, no console output, no sideways
scroll): one set; cloning to six; changing values; catches on and off; removing; Run;
the grid with empty cells; picking a set and a cell; the stepper on the wall; charts and
files following; the rescue catch with its drop drawn on the wall; a 100 m wall with
thirty quickdraws and six sets.

Timing, median of five fresh loads, from pressing Run (`STAT.first_ms` is when the shown
set's falls are worked out; the paint follows in the same task):

| Case | First numbers | All falls |
|---|---|---|
| 1 set, 3 falls, default wall | 86 ms | 86 ms |
| 6 sets x 3 catches, default wall | 86 ms | 446 ms |
| 6 sets x 4 catches, default wall | 111 ms | 620 ms |
| 1 set, 3 falls, 100 m wall | 194 ms | 194 ms |
| 6 sets x 3 catches, 100 m wall | 194 ms | 1082 ms |
| 6 sets x 4 catches, 100 m wall | 344 ms | 2028 ms |

Phone-size numbers were the same as desk. The model call itself is unchanged.

**Not looked at / not verified:**

- The last screenshot pass (44 files in
  `/home/agent/.claude/jobs/23ceedee/tmp/expert/pshots/`) was taken from the final build
  but only partly looked at. Looked at in an earlier pass: desk and phone results with
  three sets and different catches, six sets, the 6 x 4 grid on a phone, the 100 m wall,
  editing on a phone. Not looked at in any pass: `desk-1-wall`, `*-1-results`,
  `*-6-charts*`, `desk-6-edit-people`, `*-3-edit-gear`, `phone-6-tall-results`.
- Tablet width (820 px), a real touch device, keyboard-only use (the "pick one" chips are
  `role="radio"` buttons without arrow-key movement), the front view with several sets,
  `web/shots.sh`.
- Numbers were not diffed fall by fall against the old page. The default wall gives the
  same peaks as before (2.98 / 2.29 / 3.34 kN on the climber), and the UI test compares
  the CSV with the cards.
- A fall that the model refuses, with several sets: the code path exists (a line per
  reason, "not run" in the cell, "Could not be run" on the card) but was not provoked.

Known weak spots:

- With a long name on a phone the row of sets takes two or three lines (bar 154 to 200 px
  of 844).
- On a tall wall nearly every cell carries a warning mark, which is noisy.
- Grid differences are always against set A; there is no way to pick another reference.

---

## 5. The checks

Serve `web/` on port 8081 first (`web/serve.sh`; it was already running, do not start a
second one). From `ropefall/`:

```sh
python3 web/build.py
ROPEFALL_PORT=9461 node web/uitest.mjs <out-dir>   # must end: "no console output, no exceptions" and "all checks passed"
node web/test-model.js
node web/sweep.js | tail -5
```

Last results seen: `uitest.mjs` exit 0, 209 "ok" lines, "no console output, no
exceptions", "all checks passed", desk and phone, run after the last source edit.
`test-model.js` and `sweep.js` ran cleanly earlier in the port; they only read
`src/0_model.js` and the wasm, both unchanged. One build was done at the very end and the
page loaded without console output at both sizes.

`uitest.mjs`: **no check still assumes the tick-several model.** Rewritten: the opening
checks (set row, catch selection, slider focus, outside press), rock and weights and
bodies and coming-off via the new controls, and the Compare-button checks were replaced
by a new block (search for "settings sets: one wall") covering: default set; clone;
one value changed; catches deselected one by one, never the last; rescue catch brings its
settings; limit of six; remove; Run; grid 2 sets x 4 catches with 5 falls and 3 empty
cells; picking a set and a cell; the wall stepper; charts follow; CSV and chart-table
names. Every other check is as it was. Helpers added near the top of the loop:
`hookFiles`, `file`, `group`, `pick`, `slide`, `mid`.

---

## 6. Going back

`/home/agent/.claude/jobs/23ceedee/tmp/before-sets/` holds `src/`, `uitest.mjs`,
`whipper.html` and `SHA1SUMS` from just before the port (there is no git here). To undo:

```sh
B=/home/agent/.claude/jobs/23ceedee/tmp/before-sets
cp -a $B/src/. ropefall/web/src/ && cp $B/uitest.mjs ropefall/web/ && python3 ropefall/web/build.py
```

Earlier drafts that were removed from `web/` are kept in
`/home/agent/.claude/jobs/23ceedee/tmp/expert/removed-drafts/` (`draft-1/2/3.html`,
`d1`, `d2`, `d3`, `common`).

---

## 7. What must keep working, and what must not be touched

Keep working (all covered by `uitest.mjs` except where noted): wall height stepper in 5 m
steps from 10 to 100 m, default 16 m; up to 30 quickdraws; the zoom button on tall walls;
`pace(q)` in `0_model.js`; the climber's swing and "Into the wall"; the two CSV files and
the per-chart "table" downloads; the speed slider; warnings only for the selected fall;
settings folding on Run; the front view; bulges and dimples; rope on rock; per-quickdraw
lengths.

Do not touch: the Rust crate, the interface of `src/0_model.js`, `web/build.py`,
`README.md`, `HANDOVER.md` (give the coordinator the facts for the docs instead;
sections 3 and 4 are those facts).

---

## 8. Remaining steps, in order

1. **Look at the screenshots** listed as not looked at in section 4 (or retake:
   `expert/prod-shots.mjs <desk|phone> '<hash>' <tag> ['run']`). Fix only what is broken.
2. **Get the user's yes/no** on the items in section 9b. Apply what is agreed, one at a
   time, with a build and a UI test run after each.
3. *(Done.)* The drafts are deleted; `ls web/` shows `build.py fonts whipper.html
   ropefall.wasm serve.sh shots.sh src sweep.js test-model.js uitest.mjs`.
4. *(Done.)* `README.md` and `HANDOVER.md` describe the sets model.
5. Optional, small: arrow keys inside the "pick one" chips; decide whether
   `window.ropefall` should stay.

---

## 9. Tidy-up audit

Counted from the sources, not measured in the page.

### 9a. Done in this port

| Item | File / function | Before | Now |
|---|---|---|---|
| Settings controls | `4_ui.js` `renderBar` | 5 group chips; 29 controls in the panels plus 4 conditional sliders; three kinds of control for a number (chips + "Other" stepper, stepper, slider); every chip a tick-several | 1 chip per set + copy; per set 4 tabs with 22 controls plus 4 conditional sliders; numbers are always sliders, choices always round chips, only the catch is tick-several |
| Compare | `5_results.js` `chipsHTML` | a chip per fall with an x, a Compare button, 6 "add" chips by default | removed; the grid and the set row do this |
| Panel head | `renderBar` | "Tick more than one option in a row and each extra one becomes its own fall, changing just that one thing." (20 words) | removed |
| Lede | `renderSetup` | about 37 words | "Drag the wall, the quickdraws, the climber and the belayer. The model is given what you draw." |
| Quickdraw note | `qdHTML` | about 50 words | "Angles of the loaded rope. A quickdraw holds back that share of the pull at 2 kN. Rope drag for the leader: x1.1" |
| Card caption | `cardsHTML` | about 38 words | "Light bar: free fall. Solid: on the rope. Curve: pull on the climber, first 2 s." |
| Chart card | `detailedHTML` | "All falls start at the same moment. Drag across a chart to move the animation; the dark line is where it is now." | "Drag across a chart to move the fall on the wall." |
| Slider help | `FIELDS` in `1_core.js` | 30 to 60 words each, a 70-word rock paragraph | one sentence each, e.g. "How high the belayer jumps.", "0.17 fits measured falls." |
| Failed-run notice | `renderOver` | "Only the free fall is shown, which comes straight from your drawing. The reason is given beside the results." | "Only the free fall is shown. The reason is beside the results." |
| Tab name | `body.html` | "Set up" | "Wall" |
| View switch | `viewSwitch` | "From the side" / "From the front" | "Side" / "Front" |
| Hint heading | `renderStageTop`, `body.html` | "Play with the wall" | "Shape the wall" |
| Player labels | `6_player.js` | "Play the fall", "Playback speed, ..." | "Start the fall", "Speed of the fall on the wall, ..." |
| Naming | `CATCHES`, `FIELDS` | "Static" and "Static belayer"; "Locks"; "Tube" and "Tube device"; "Comes off" | "Static belayer" (column head "Static"); "Locking" / "Tube"; "Lets go" |

### 9b. Needs a yes/no from the user (each removes or hides something)

1. **Dock "Slack" stepper** (`4_ui.js` `renderDockBuild`): slack can be set in three
   places (dock, handle on the picture, the set's Gear tab). Proposal: remove the dock
   stepper so the dock is three steppers in one row on a phone.
2. **"Length of all quickdraws" stepper** above the quickdraw table (`qdHTML`): duplicates
   the set's Quickdraws slider. Proposal: remove; keep the per-quickdraw steppers and
   "Make all 25 cm again".
3. **"Side by side" table** under the fold (`cmpTableHTML`): repeats the cards for the
   shown set. Proposal: remove. This also drops three numbers shown nowhere else on the
   page (top quickdraw peak, lowest point, belayer lifted as a column); they stay in the
   CSV.
4. **Warning marks in grid cells:** keep only on the cards and the selected fall?
5. **CSV byte-order mark:** files are UTF-8 without one; names are kept ASCII for that
   reason. Adding one would let Excel show non-ASCII text. Yes or leave?
6. **Legend and view-switch buttons are 32 px high**, under the 40 px touch target.
   Raising them costs room on the picture on a phone.
7. **The "Settings" button** now folds the row of sets. Rename it "Sets"?

---

## 10. Traps

- **`.sr` is a screen-reader-only class in `app.css`.** A new class with that name
  rendered nothing. Check new class names against `app.css` first.
- **A handler that re-renders, followed by another document click handler using
  `e.target.closest(...)`:** the target is detached by then and `closest` returns null.
  Use `e.composedPath()` or decide before rendering.
- **On a phone a press on the picture never becomes a click** (the drag code takes the
  pointer). Anything that must react to "pressed elsewhere" has to listen to `pointerdown`.
- **`patch(el, html)` keeps keyboard focus by rebuilding a selector from `data-act` plus
  `data-k, data-v, data-d, data-i`.** A new control needs to be unique by those.
- **`renderResults()` is called by `pump()` several times per run.** It must stay cheap
  and must not rebuild the charts when nothing changed (the `el._key` test does that).
- **File names must be ASCII without commas:** the CSV has no byte-order mark, and `f1`/`f2`
  write a real minus sign (U+2212), which `computeRuns` maps back to "-" for `full`.
- **The UI test presses real coordinates.** An element under the sticky top bar gets the
  bar's click instead; scroll it to the middle first (`mid(sel)` in `uitest.mjs`).
- **Running two heavy browser jobs at once skews the speed-slider checks** in the UI
  test. Run it alone.
- **Use your own Chromium debugging port** (not 9333, 9344, 9412, 9433; the UI test takes
  `ROPEFALL_PORT`, 9461 was used here), do not start or stop the server on 8081, and stop
  only browsers you started.
- **No git in this folder.** Copy before a large change.
