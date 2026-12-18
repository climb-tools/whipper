# Whipper: the model

Climbing fall simulation built on the rope model of U. Leuthäusser, "The physics of a
climbing rope under a heavy dynamic load", Proc. IMechE Part P 231(2), 2017
(doi:10.1177/1754337116651184).

Two models share that rope:

- **drop**: one mass falling onto a rope tied to a fixed anchor, the paper's drop test.
- **lead**: a lead fall, with quickdraws, a belayer who gets lifted, and a belay device.

Not validated for safety decisions. See "Limits" before trusting a number.

## Run

    cargo test --release
    cargo run --release -- paper                  # the paper's two drop tests
    cargo run --release -- drop --rope joker --mass 70 --height 3
    cargo run --release -- lead                   # example six-bolt route
    cargo run --release -- lead --climber 75 --belayer 60 --belay 1,1 \
        --draw 0,3 --draw 0.3,5 --draw -0.2,7.5 --above 1.2 --slack 0.4 --csv fall.csv
    cargo run --release -- --help

Positions are `x,y` in metres: `x` out from the wall, `y` above the ground.

    cargo run --release --example bench           # cost per step, accuracy against step size
    cargo run --release --example petzl           # comparison with Petzl's measured falls
    cargo run --release --example schad           # falls measured with belayers of different weight
    cargo run --release --example dav             # a drop rig with weights and brake assistants
    cargo run --release -- lead --wall 10 --push-off 0.5   # the climber swings into the wall
    cargo run --release --example stress          # 2000 random falls, solver statistics

## The lead-fall model

The quickdraws cut the rope into spans. The rope is weightless, so tension is uniform
within a span and follows from how much rope the span holds. Rope passes from span to
span through the carabiners against friction: a carabiner holds a tension ratio of up
to `e^(μθ)`, where θ is the angle the rope turns through (capstan equation). A straight
line of quickdraws therefore drags little and a wandering one a lot. Contacts stick and
slip exactly; there is no numerical creep.

### From points in space to a chain of spans

The model is given the bolts, the belayer and the length of the quickdraws
(`--draw-length`, 0.25 m by default: a 12 cm sling and two carabiners). It lets every
quickdraw come to where a loaded rope holds it and reads two numbers per quickdraw off
the result: the length of the span below it and the angle the rope turns through.
Those are all the rope ever sees. Where the quickdraws hang is solved exactly, for all
of them at once: the taut rope takes the shortest way through the carabiners, each
carabiner within its sling's length of its bolt (a sling only pulls, so a carabiner
can ride slack on the rope), outside the rock and out of the belay device's reach.
Carabiners never pass each other: a lower one that meets a higher one pushes it along,
the two are one bend while they touch, and they part again when the pulls on them do.
The belay device pushes the first carabiner straight ahead of it; one it pushes as far
as its sling lets it is pinned there, and the belayer is held at it. Quickdraws
straighten the rope: with bolts 0.3 m left and right of the line, 25 cm quickdraws take
out most of the bend, and 75 cm slings all of it. As the belayer is pulled in or
lifted, the quickdraws follow and lengths and angles are updated on every step.

The slack is whatever rope is out beyond that taut path, and the free fall is twice
the climber's height above the last carabiner plus the slack. `--above` is measured
from the last bolt, so longer quickdraws mean a longer fall.

### Friction that depends on the load

The friction coefficient of nylon on aluminium falls as the load rises. The model
takes μ proportional to tension to the power −0.22 (`--friction-exponent`; 0 gives the
plain capstan equation). That turns `e^(μθ)` into `(1 + qμθ / (T/T₀)^q)^(1/q)`, with μ
given at T₀ = 2 kN. The exponent joins two measurements: 0.17 at about 2 kN, from the
tension ratio Petzl measured across a top anchor, and about 0.25 at 350 N, measured
for tree-climbing ropes sliding over aluminium rings (Arboriculture & Urban Forestry
33(1):31, 2007). Different ropes and hardware, so it is an estimate. Below 100 N the
coefficient is held at 0.33. In a fall the loads are near 2 kN and the change is a few
percent; it matters for strands that many quickdraws have already unloaded, and for
the rope drag a leader feels, which `survey` reports.

Points are in space: out from the wall, up, and sideways along the wall
(`--draw 0.2,5,-0.4`). A route that wanders sideways turns the rope just as one that
wanders in and out does.

The belayer stands on the ground and the rope pulls them toward the first quickdraw.
The part of the pull that points up takes weight off their feet; once it exceeds
their weight they are lifted. The part that points along the ground they resist with
the grip of their shoes (`--ground-friction`, 0.6 by default) on whatever weight is
still on their feet. Beyond that they run toward the wall, braking with half of that
grip. So a belayer far out under a low first quickdraw is dragged in rather than
lifted, and holds much less than their weight. The angle of the rope at the first
quickdraw follows the belayer as they move. The belay device locks, or pays out rope
at a set tension.

Besides the forces, the model reports what the fall runs into:

- **Ground fall.** The climber is on the ground when their tie-in point is 1 m above
  it, or above a ledge of an outline. The simulation ends there and gives the landing speed. A fall that lands before
  the rope comes taut is reported without simulating anything.
- **Belayer into the first quickdraw.** A quickdraw is a sling: it only pulls. A
  belayer who comes within 0.3 m of the first carabiner pushes it ahead of them, along
  the rope toward the second quickdraw, until its sling is taut. There they are stopped
  0.3 m short of it without a bounce, and the speed of the impact is recorded. With the
  rope running straight up, a 1 m quickdraw stops them 0.7 m above its bolt. While the
  sling is slack the carabiner rides on the rope where it runs straight.
- **Belayer pulled past the first bolt.** Only forces move the belayer: the rope, their
  weight, the ground's grip, the rock and the first quickdraw. One who is dragged over
  the ground runs on until their grip, the rock or the first quickdraw stops them; one
  who is lifted swings about the first carabiner like a pendulum, past its plumb line
  and back. A belayer who stands behind the first bolt,
  nearer the wall under an overhang, is pulled out from the wall and swings out past it.
- **Belayer into the wall.** With `--wall <degrees>` the rock face is a plane rising
  from `x = 0` on the ground, tilted that many degrees past vertical; past an outline
  (`wall_profile`, what the page sends) it is the outline's straight sections. A
  belayer's harness comes no closer to it than 0.25 m: one who is dragged into it stops
  there, the speed of the impact is recorded, and from then on they are lifted along
  the face. A belayer who swings back into the rock is stopped the same way.
- **Climber into the wall.** With `--push-off <m/s>` the climber is not a weight on the
  plumb line under the last carabiner. Their harness starts 0.3 m out from the rock at
  their height, which on an overhang is well out from the carabiner; they leave the wall at
  the speed given, fall, and the rope comes taut at a slant and swings them in. The
  wall stops whatever speed they have into it, and the hardest such meeting is
  reported. The rope's last piece is as long as the slanted line needs, so on steep
  walls the fall is longer than the height alone says (0.3 m at 20°, 0.6 m at 35°), and
  the turn at the last carabiner follows the climber. See "What the wall tells apart"
  below for why this is there.
- **Climber down a slab.** Past an outline (`wall_profile`, what the page sends) the
  climber starts and comes off a slab as off any rock, and flies until the rock stops
  them, which on a slab is soon. The rock takes only the speed square to it; from then
  on they slide along the outline, over sections of any angle and round its corners.
  Gravity and the rope press them onto rock that leans back, and that push times a
  friction coefficient (`climber_rock_friction`, 0.4, a guess; on the page "Climber on
  rock") holds back their sliding, to a stop where it can. Where nothing presses them
  on any more, because the rock steepens past their path or the rope pulls them off,
  they fly again until the next contact. A ledge is still ground. On steep and
  overhanging rock nothing changes: there the climber hangs on the rope and the wall
  only stops them. A point and no more: no rolling, tumbling or knocks. With 0.4 the
  climber slides on anything steeper than about 68° from vertical; on flatter rock
  they would stop, and flatter than 60° counts as a ledge anyway. On a slab given as a
  plane (`--wall` below 0) the climber cannot swing and falls plumb.

### People and steel

A rigid mass stops the instant the rope does. A person folds, the harness slides and
tightens, the knot pulls tight. The model puts a spring and a damper, side by side,
between each mass and its end of the rope: 10 kN/m and 800 N·s/m, the same for climber
and belayer. The numbers are fitted to Petzl's falls with people (below), where
anything from 8 to 10 kN/m with 400 to 1000 N·s/m fits about as well. `--rigid`, or
"Rigid weights" on the page, takes the bodies out, which is what a drop test with a
steel mass measures.

### The rope's friction

The paper's equation 6.5 is `y'' + 2δ y' Φ(-y') + ω1² y + ω3² y³ = g`: the internal
friction acts while the rope contracts and not while it stretches. The lead model
applies that to every piece of rope between two quickdraws. A rope that is loaded a
second time (a belayer who was lifted is stopped at the first quickdraw while the
climber is still on the way down) therefore stretches along the same curve as the
first time.

Each time step moves the two masses and then solves for the rope that slid through
every contact. That is a small system with one unknown per quickdraw, solved by
Newton's method with a tridiagonal matrix. A span's tension has three pieces, slack,
contracting and stretching, whose slopes differ a thousandfold where they meet; once a
Newton step makes things worse, each step stops just past the first such corner it
reaches, so Newton's method cannot jump back and forth over it. If that fails, a slow
but sure fallback settles one contact at a time by bisection and sweeps until all hold
(nonlinear Gauss–Seidel). `src/spans.rs` explains it in full.

## Checks

The drop model against the paper's measurements (80 kg, 4.6 m fall, 2.6 m rope):

| Rope                  | Peak force sim / measured | Max stretch sim / measured | Peak time sim / measured |
|-----------------------|---------------------------|----------------------------|--------------------------|
| Edelrid Cobra 10.3 mm | 9.11 / 9.2 kN             | 1.137 / 1.14 m             | 173 / about 160 ms       |
| Beal Joker 9.1 mm     | 8.25 / 8.1 kN             | 1.362 / 1.36 m             | 203 ms / not given       |

The lead model:

- With no quickdraws and a fixed belay it reproduces the drop model's peak force to
  five digits.
- A frictionless route behaves like one straight rope of the same length.
- Tension drops across a quickdraw by the capstan ratio; everything ends at rest in
  balance; the amount of rope is conserved.

The lead model against Petzl's falls with real people ("Forces at work in a real
fall": 80 kg climber and belayer, Volta 9.2 mm rope, Grigri 2). Simulated with the
Joker, the closer of the two fitted ropes, in kN:

| Fall       | Bodies | Climber sim / measured | Belayer sim / measured | Redirect sim / measured |
|------------|--------|------------------------|------------------------|-------------------------|
| factor 0.3 | rigid  | 3.1 / 2.5              | 1.9 / 1.5              | 5.0 / 4.0               |
| factor 0.3 | people | 2.7 / 2.5              | 1.6 / 1.5              | 4.3 / 4.0               |
| factor 0.7 | rigid  | 4.2 / 3.0              | 2.6 / 2.0              | 6.8 / 5.0               |
| factor 0.7 | people | 3.1 / 3.0              | 1.9 / 2.0              | 4.9 / 5.0               |
| factor 1   | rigid  | 5.0 / 4.0              | 3.1 / 2.0              | 8.1 / 6.0               |
| factor 1   | people | 3.7 / 4.0              | 2.3 / 2.0              | 6.0 / 6.0               |

With rigid masses the model reads 25 to 55 % high, which is the expected direction:
Petzl measured up to 70 % more force on a rigid mass than on a person in the same
fall. With bodies that give, all nine numbers are within 0.3 kN, which is the
uncertainty Petzl states. That is a fit, not a confirmation: the body's two numbers
were chosen to match these nine, the default friction coefficient (0.17) was chosen
to match the climber-to-belayer force ratio in the same tests, the rope is a
different model, and Petzl publishes rope length and fall length but not the exact
positions. What the body should be for a light or a heavy person, or in a longer
fall, nobody has measured here.

### Belayers of different weight, against measurements

Two sets of measurements vary how hard the belay end is held. `examples/schad.rs`
and `examples/dav.rs` run them.

Schad et al. (University of Alabama; real lead falls, a 73.7 kg climber, a Grigri, a
belayer who does nothing, no slack, 2.54 m nominal fall) changed the belayer from
60 to 98 kg:

| Belayer | On the climber, model / measured | Fall at rest | Belayer lifted |
|---------|----------------------------------|--------------|----------------|
| 60 kg   | 2.90 / 2.30 kN                   | 5.45 / 4.70 m | 2.29 / 1.50 m |
| 67 kg   | 2.97 / 2.23 kN                   | 4.80 / 4.22 m | 1.62 / 1.10 m |
| 87 kg   | 3.14 / 2.49 kN                   | 4.00 / 3.45 m | 0.75 / 0.60 m |
| 98 kg   | 3.21 / 2.76 kN                   | 3.86 / 3.72 m | 0.57 / 0.55 m |

From the lightest belayer to the heaviest the force on the climber rises 20 % as
measured and 11 % in the model, while the lift falls to a third as measured and to a
quarter in the model. The model's
11 % does not move with the rope or with how the bodies give (tried: rigid, and
springs from 3 to 10 kN/m); it is what two weights on a rope do, and Leuthäusser's
closed formulas, which the paper plots, give 4 %. The measured 20 % rests on four
falls, and the paper's own second series has two falls 0.6 m apart in length whose
forces differ by 10 % the wrong way round. The model's forces are 16 to 33 % above
these, which were not taken with a load cell but as the hip's largest acceleration
times the person's mass. Lift and fall length were taken with a tape, and there the
model lifts a light belayer half a metre or more too far at the default friction;
with 0.20 in place of 0.17 the lift is within 0.2 m on all four and the fall within
0.4 m.

The DAV's drop rig (bergundsteigen 132, 2025: rigid weights, 90 kg falling on 80 kg,
a brake assistant at the first bolt) is the closest thing to a belay end held harder
and harder. With a device that hardly brakes, the model has the force on the falling
weight within 0.2 kN (3.5 to 3.7 against 3.4 to 3.6 kN) and the lift within 0.5 m.
From there to the device that brakes most, the measured force rises by 26 % (to
4.4 kN, one device 4.8) and the model's by 18 % (to 4.1), as the lift goes from
1.5 m to 0.1 m (model 1.7 to 0.3 m).

So the model shows the right direction and about half to two thirds of the measured
size: in both sets, and in the model, how hard the belay end is held changes the
force on the climber by a fifth or a quarter at the very most, and changes how far
everybody travels several times over.

### What the wall tells apart

A hard catch feels far harder than a fifth more force. What differs is the wall. The
climber swings in on the rope, and how fast they meet the rock depends on how short
the rope has been kept and how hard it pulls while they swing. On a 16 m wall with
six quickdraws (10° past vertical, 75 kg climber who comes off at 0.5 m/s):

| Belayer and catch | On the climber | Into the wall |
|-------------------|----------------|---------------|
| 85 kg, soft       | 2.44 kN        | 8.5 km/h      |
| 85 kg, static     | 2.98 kN        | 10.6 km/h     |
| 85 kg, hard       | 3.34 kN        | 11.9 km/h     |
| 60 kg, static     | 2.75 kN        | 8.4 km/h      |
| 120 kg, static    | 3.16 kN        | 11.5 km/h     |

With feet that simply slip, the same three catches give 4.5, 6.2 and 7.2 km/h; the
blow is the square of that, so the hard catch lands 2.6 times the soft one's, and
under a 20° overhang the soft catch then brings the climber in at only 2 km/h. More slack makes
the meeting gentler (11.3 km/h with none, 7.5 with 3 m), and a longer runout harder.
None of this is measured: the climber is a point that the wall stops dead, with no
legs to take the blow, the speed at which they leave the wall is a guess with three
settings. On a slab the climber slides (above); the numbers here are for an overhang.

## Performance

`make bench` on one core of an arm64 machine:

| Model                         | Step   | Per step | Falls per second |
|-------------------------------|--------|----------|------------------|
| drop, 1.5 s                   | 100 µs | 20 ns    | 3300             |
| lead, six quickdraws, 3 s     | 100 µs | 550 ns   | 60               |
| lead, six quickdraws, 3 s     | 1 ms   | 680 ns   | 490              |

The stress run takes about 8 ms per six-second fall, and the WebAssembly build about
31 ms for the example's 2.5 s fall (`make test`). A fall past an outline costs one look
at the rock per step.

The default step is 100 µs. Against a step of 1 µs the example's peak force differs
by two parts in a hundred thousand at 100 µs and two in ten thousand at 1 ms.
Nothing is allocated inside the time loop.

## Limits

- Rope parameters exist for two ropes, each fitted to one severe drop test (fall
  factor 1.77 on 2.6 m of rope). Every other rope length and fall is an extrapolation.
- How much a person gives in the harness is one spring and one damper, the same for
  everybody, fitted to three falls of 80 kg people.
- The rope has no weight and no inertia: stretch does not travel as a wave.
- The climber is a point. Without `--push-off` they fall straight down below the last
  quickdraw; with it they swing in the plane square to the wall and stop dead against
  it, and past an outline slide down rock that leans back with one friction
  coefficient. No legs, no swing sideways, no tumbling or knocks on a slab, and the
  wall they meet is the flat face, without the page's bulges and dimples. The last quickdraw is taken to
  hang as if the climber were straight below it (a few centimetres off at most).
- The quickdraws are placed as if both strands at each carabiner pulled equally.
  Friction makes them unequal and tilts each quickdraw a few degrees more.
- A step that nothing settles is taken with the rope held still. That happens where a
  span would have to give up more than half its rope in one step (spans that shrink to
  nothing). Such steps count toward the peaks like any other, and their number is
  reported. Route points closer than 1 cm are one point to the rope.
- The belayer is one point that slides or flies. They do not lean, stem against the
  wall or run in any real sense: the grip of 0.6 and the running share of 0.5 are
  placeholders. A climber twice the belayer's weight or more is refused.
- The wall is a plane or an outline of straight sections, the same all along it. It
  stops the belayer's harness 0.25 m short of it and a swinging climber their standoff
  short; nobody bounces off it or braces against it.
- Rope on rock is a point, not a surface. `LeadFall::rock` marks points of the route
  where the loaded rope bends over rock instead of running through a carabiner: they
  do not swing, have their own friction coefficient, and cost nothing while the rope
  would lift off them. The first point can be rock (a bulge between the belayer and
  the first quickdraw), and so can the last (a lip the climber falls past); the height
  above the last bolt is still counted from the last quickdraw. Off such a point at an
  end the rope runs straight past it, from the belayer to the first point it bends
  over and from the last quickdraw to the climber, and only the outline keeps the
  belayer and the climber off the rock there: with a belayer who can move, rock below
  the first quickdraw needs the outline, and so does rock beyond the last with a
  climber who swings. Finding those points is
  left to the caller. The page does it twice for a fall with rock: once with everyone
  where they start, and once with the rock the whole rope touches during the catch,
  from the belayer to the climber, on average from the rope coming tight to the
  climber's peak force, with every carabiner where the model has it then
  (`Outcome::point_samples`). It simulates the fall again with those points when they
  differ. Past an outline a quickdraw whose swing would take it into the rock stops at
  the rock.
- The catches are simple. `--catch soft` is a jump: the legs push the belayer up for
  a quarter of a second, hard enough for a jump of `--jump-height` (0.3 m, a belayer's
  own figure), starting `--jump-delay` seconds after the rope comes taut. While they
  push, the legs carry the weight the rope does not; only where the rope pulls up
  harder than the belayer weighs does its pull come on top. A good soft catch is timed exactly as the rope comes taut, which is
  the default of 0; timing matters more than height. A jump begun before that lifts
  the belayer first, which frees rope and lengthens the fall. `--catch hard` is a
  belayer who sits down against the rope: they let themselves go a tenth of a second
  before the rope comes taut, so they are already moving down at 1 m/s when it loads,
  and can drop up to half a metre. That timing is about the hardest there is; sitting
  down only as the rope comes taut adds 4 % to the climber's peak, this adds 10 to
  11 %, for belayers from 60 to 120 kg. A free-standing belayer cannot do much more
  than that: on the example wall one who cannot be lifted at all is only 9 % above
  one who stands still. `--catch rescue` is a belayer who
  reacts `--reaction` seconds (0.5, a belayer's own figure) after the climber lets go
  and drops off their stance to take in rope: they fall, the other way on the rope,
  until the rope or the ground `--ledge <m>` below (3 by default) stops them. With
  `--ledge 0` they can only run out over flat ground, gaining 3 m/s each second up to
  3 m/s, and keep running back up to 1 m once the rope pulls; then their feet grip and
  brake them, and nothing holds them where they stopped running. The model
  finds the moment the rope comes taut given the rope they have taken in by then,
  and starts the catch with the belayer where they are and moving as they are. A
  belayer who is still falling hangs their whole weight on the rope. The sit depth of
  a hard catch and the running figures are placeholders. A soft catch on a small fall can outrun the climber and leave
  the rope slack, where the result is not reliable.
- The paper's friction acts per span, while that span contracts. The paper defines
  it only for a single rope; this is the simplest extension. The change-over sits a
  hair above zero strain rate (1e-6 per second) rather than at zero, so that a rope
  at rest is equally stiff both ways; a stretching rope carries a hundredth of a
  newton of friction for it.
- A step the solver cannot settle is tried again from the solution for a rope that
  could push, then with the fallback, and only then, as last resorts that change the
  model for that step, with friction acting both ways and with the rope held in the
  quickdraws. In 2000 random realistic falls (120 million steps) 35 steps needed the
  second attempt, 3 the fallback and none the last resorts. The count of steps held
  still is reported with every result.
- Two small artificial forces keep the contact equations well posed: 1 N of drag per
  carabiner at zero tension, and 0.01 N·s/m of speed-dependent drag on slipping rope
  (0.05 N at 5 m/s).

## Rebound in the drop model

On the rebound the paper's equation asks the rope to push: its tension dips to about
-0.5 kN. By default the mass separates and flies freely while the rope relaxes on its
own. Peak force and stretch are identical either way; `drop --paper-exact` gives the
equation as written.

## In the browser

`tools/build-wasm.sh` compiles the crate to `out/whipper.wasm` and
`python3 web/build.py` puts the page together as `out/whipper.html`, one file with
the model and fonts inside that opens straight from disk (`make build` does both).
`node tests/web/test-model.js` runs the WebAssembly build and prints it next to the
native program.

`node tests/web/uitest.mjs` drives the built page in a headless Chromium (serve `out/`
first with `web/serve.sh`; `CHROME` names the browser if it is not `chromium`).

### Publishing

`.github/workflows/pages.yml` runs on every push and pull request: the model's tests,
the build, the page tests. On `main`, when they pass, it publishes the page to GitHub
Pages. `node tools/site.mjs` makes what is published in `out/site`: the page as `index.html`
and, beside it, its icons (`favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`),
drawn from the mark in the top bar. The repository needs Settings > Pages > Source
set to "GitHub Actions". The build output is not in the repository.

To try the workflow on your own machine, with Docker and
[act](https://github.com/nektos/act):

    act push -j test -P ubuntu-latest=catthehacker/ubuntu:act-latest --network bridge --artifact-server-path /tmp/artifacts

(`--network bridge` keeps the page server of the run off your own port 8081.) With
act 0.2.99 every step passes up to the last one: its own artifact server does not
take the upload of the site, and the publishing job only runs on GitHub.

The page lets you tilt the wall, make it 10 to 100 m high in steps of five (it is bolted afresh at the
spacing it had, with thirty quickdraws at most), drag quickdraws, climber and belayer, turn the wall
to face you to move quickdraws and the belayer sideways, nudge a quickdraw out of the
wall onto a bulge or into a dimple, set the length of all quickdraws or of each one,
keep up to six sets of settings (rope, device, weights, slack, friction and so on:
one value each, and one or more catches), each of which is run on the same wall with
every catch it names, say how the climber comes off (slips, lets go at 0.5 m/s,
jumps off at 1.5 m/s), and compare the falls grouped by set, by catch or by any
setting the sets differ in, drawn as cards, bars or a table, with the pull on the
climber also given in body weights and charts for the set that is shown; every fall says how fast the
climber meets the wall on the swing. Every impact, climber or belayer, into the wall,
the first quickdraw, a ledge or the ground, is amber from 10 km/h (like a jump down
from 0.4 m) and red from 15 km/h (0.9 m). Every number can be downloaded as CSV:
one file with a line per fall, one with every 10 ms of every fall, and behind each chart its own table with a column
per fall. A route with more than ten points is run with a 0.25 ms step, and one
above 20 m for longer than 2.5 s (4 s at 100 m), where the peak comes a second
after the rope goes tight. Where the loaded rope would cut
through a bulge or the rim of a dimple, the page lays it over the rock and gives that
point the friction of the rock chosen: 0.30 for limestone, 0.38 for gneiss, 0.45 for
granite at 2 kN, against 0.17 in a carabiner. Manning (Rescue System Mechanics, 2000)
measured 0.5 to 0.9 for nylon rope at rest under a light load on limestone and the
same on granite; the three values are steps through that range, scaled to 2 kN as the
carabiners' is, and gneiss was not measured. `src/wasm.rs` and `web/src/0_model.js` are the two
halves of the interface between page and model.
