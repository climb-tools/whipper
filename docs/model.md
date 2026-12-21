# Whipper: the model

Climbing fall simulation built on the rope model of U. Leuthäusser, "The physics of a
climbing rope under a heavy dynamic load", Proc. IMechE Part P 231(2), 2017
(doi:10.1177/1754337116651184).

Two models share the rope:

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

The model is given the bolts, the belayer, the length of every quickdraw
(`--draw-length`, 0.25 m by default: a 12 cm sling and two carabiners) and the wall, a
plane or an outline of straight sections. On every step it lays the rope's way from the
belayer to the climber (`src/path.rs`): each carabiner goes where the pulls on it
balance, the rope either side and its sling, and a sling only pulls. A quickdraw the
rope does not load hangs down or lies on the rock, with the rope running straight
through it. Carabiners that meet push each other along the rope. Where the way would
cut through rock it is laid over the rock's edges, and lifted off them again as
everyone moves; a sling bends over an edge the same way. Two numbers per contact go to
the rope: the length of the span below it and the angle the rope turns through.
Quickdraws straighten the rope: with bolts 0.3 m left and right of the line, 25 cm
quickdraws take out most of the bend, and 75 cm slings all of it.

The way is laid with the same pull in every span, so the friction that makes the
pulls unequal does not lean the quickdraws (a few degrees), and slack rope does not
droop. Points of the way closer than 6 cm, such as carabiners pushed together, turn the
rope once between them and not once each.

The slack is whatever rope is out beyond that taut path, and the free fall is twice
the climber's height above the last carabiner plus the slack. `--above` is measured
from the last bolt, so longer quickdraws mean a longer fall.

### Friction that depends on the load

The friction coefficient of nylon on aluminium falls as the load rises. The model
takes μ proportional to tension to the power −1/3 (`--friction-exponent`; 0 gives the
plain capstan equation). That turns `e^(μθ)` into `(1 + qμθ / (T/T₀)^q)^(1/q)`, with μ
given at T₀ = 2 kN. A third is what Howell's law for fibres on a cylinder gives
(friction force as the normal force to the power 2/3), and the measurements agree
with it over a factor of forty in load:

| Load | Measured | Model, 0.17 at 2 kN |
|------|----------|---------------------|
| 111 N | 0.48, rope pulled over an aluminium edge (Manning 2000) | 0.45 |
| 353 N | 0.20 to 0.29 new ropes, 0.25 to 0.34 used ones, over aluminium rings (Kane, Arboriculture & Urban Forestry 33(1):31, 2007) | 0.30 |
| 2 to 3 kN | 0.12 to 0.22, 0.17 in the middle, over a half turn in falls on a used rope (Schad 2023: the climber's force over the belayer's is 1.5 to 2.0 in eight falls) | 0.15 to 0.17 |
| 2.5 to 6 kN | 0.13 to 0.22 over a half turn in Petzl's falls: 1.5 to 2.0 with people, 2.0 with a rigid mass | 0.12 to 0.16 |
| 2.3 to 3.2 kN | 0.11 to 0.14 across the redirect of the DAV's rig (2025: 1.37 to 1.48 over 165°) | 0.11 to 0.13 with 0.14 at 2 kN |

Belay devices hold as the hand's force to the power 0.7 (Titt), the same law. Below
100 N the coefficient is held, at 0.46. Until December 2026 the exponent was 0.22,
which joined 0.17 at 2 kN to Kane's new ropes.

**What the surface does.** The rope's own state counts for most: 0.17 is a rope that
has been climbed on, a new one has about 0.14, a fuzzy one up to half as much again,
a wet one a fifth to two fifths less (Kane, Titt). The carabiner's metal and finish
change it by 7 % at most (Kane: raw aluminium 0.244, steel 0.236, polished aluminium
0.214). Rock is below, under "The rope's friction".

**What the bending radius does.** By Howell's law a rope pressed on a wider bar is
pressed less hard per length and holds more, as the radius to the power 1/3. Against
that, bending a rope around a thinner bar costs more: pulleys with ball bearings lose
15 % over an 18 mm sheave and 5 % over a 38 mm one (Petzl). Between a 10 mm and a
12 mm carabiner the two nearly cancel and no measurement tells them apart, so the
model takes one coefficient for every carabiner. On rock, where the rope can lie on
a metre of rounded edge, the first effect is in the model ("The rope's friction").

**What friction does along the rope.** Every carabiner and every edge of rock the
rope slides over takes its share, so the tension falls step by step from the
climber down to the belayer. Four quickdraws in a zigzag 0.8 m wide, a rigid 80 kg
falling 4 m on 10 m of rope: 4.5 kN on the climber, 3.0 kN below the top
carabiner, then 2.8, 2.7 and 2.6 kN at the belay. With the same four in a straight
line it is 4.5, 2.9 and 2.9 kN: the top carabiner, where the rope turns back, takes
by far the most. Rope under less tension stretches less, so with friction less
rope catches the fall and it is harder: without any, the same fall has 4.3 kN.
For a rope that is a plain spring, the paper's second part has that in closed form
(each piece of rope counts for its length divided by every capstan ratio between
it and the climber), and a test holds the model to it within 1 %, piece by piece.
Rock is the same law with the rock's coefficient and the angle the rope turns on
it.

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
between each mass and its end of the rope: 8 kN/m and 800 N·s/m, the same for climber
and belayer. The spring is chosen so that Petzl's falls with people, measured with
load cells, are met on average (below); the damper they hardly tell, between 400 and
1200 N·s/m. Against a rigid mass this body takes 11 to 25 % off the force on the
climber, and fall-arrest tests have 10 to 40 %. `--rigid`, or
"Rigid weights" on the page, takes the bodies out, which is what a drop test with a
steel mass measures.

### The rope's friction

The paper's equation 6.5 is `y'' + 2δ y' Φ(-y') + ω1² y + ω3² y³ = g`: the internal
friction acts while the rope contracts and not while it stretches. The lead model
applies that to every piece of rope between two quickdraws. A rope that is loaded a
second time (a belayer who was lifted is stopped at the first quickdraw while the
climber is still on the way down) therefore stretches along the same curve as the
first time.

Each time step moves the two masses, lays the rope's way and then solves for the rope
that slid through every contact. The amounts that satisfy the capstan law everywhere,
sticking where they may and slipping where they must, are the minimum of one convex
function of them: the rope's stored energy, as it were, plus friction's work at every
contact. So a step has an answer whatever the geometry, spans of no length and slack
ones included, and the tensions are unique. It is found by Newton's method with a
tridiagonal matrix and a line search on that function, with sweeps over one contact at
a time behind it. `src/chain.rs` explains it in full. What a contact holds is set
before every step and may follow any rule of the angle, the load and the contact
itself (`Grip` in `src/lead.rs`). There are two kinds today. Every carabiner and
every edge of rock follows the capstan law. A quickdraw that brakes the rope
(`Brake`, `--brake point,factor`) holds a ratio of tensions that does not depend on
the load or the angle and need not be the same both ways: what the DAV measured for
the Ohm, the Ohmega, the Zaed and the like. A device whose hold follows its own rule
of load and speed would be a third kind, in the same place.

Rope on rock holds more the more rope lies on it. Edges that follow each other with
rock under the rope all the way between are one place. Its length is 5 cm of rounding
times the turn at every edge, plus the rock between; length over turn is the radius the
rope bends around, and the rock's coefficient is raised by (radius / 5 cm) to the
exponent of the load dependence, a third, up to a radius of 1 m (×2.7): Howell's law
again, a rope pressed on more rock is pressed less hard. All three numbers are
guesses (`ROCK_ROUNDING`, `ROCK_ROUNDING_MOST`, `ROCK_NEAR`).

The rock's coefficient at a sharp corner, at 2 kN: 0.16, 0.23 and 0.30 for the
page's limestone, gneiss and granite. The middle one is the only rope-over-rock-edge
measurement there is (Manning 2000: 0.60 over a sandstone edge under 111 N, beside
0.48 over an aluminium one), taken to 2 kN by the exponent; the other two lie as far
from it as the smoothest and the roughest rock in Manning's table of ropes at rest
(0.5 to 0.9, around 0.7 for sandstone and for aluminium). Rock, like for like, holds
a rope about as an aluminium edge does, up to a third more; what makes rope drag on
rock is how far the rope turns and how much of it lies there. Until December 2026
the three were 0.30, 0.38 and 0.45 with the exponent 0.22.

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

### Against measured falls

`make validate` simulates every set in `data/cases/` as its source describes it;
each file says what the source gives and what had to be assumed. In December 2026
every setup was read against its source again, by someone who had not written it,
and each set got its own rope: the paper's law with the impact force from the
rope's data sheet (`--rope 8.6kN`; the paper found the same proportions between
its three numbers in both its ropes, which leaves one number free, and built so
its own two ropes come out within 1 %).

**How the coefficients were chosen.** `tests/e2e/calibrate.py` simulates all the
measured falls for any carabiner friction, load exponent and body, and says set
by set how far the model is. Of what it can move:

- *Carabiner friction* (0.17 at 2 kN, falling as the load to the power 1/3) is
  where the measured lengths have it. Schad's sixteen lengths, fall and lift
  taken with a tape, are 0.99 m too long on average with 0.14 and no fall with
  load, within 0.02 m with the model's pair, and 0.48 m short with 0.23. The
  climber's force over the belayer's is 1.48 to 1.99 in those falls, 1.70 on
  average, and the model has 1.66 to 1.74.
- *The body's spring* is 8 kN/m: there Petzl's nine forces, taken with load
  cells, are met on average (10 has them 4 % high, 6 has them 6 % low). Edelrid's
  tower would have 10; Schad's forces, from a sensor at the hip, 5 or less.
- *The rope* is the paper's, with the paper's numbers. It is what the two sets
  with rigid masses test, and they are 14 to 27 % under the measurements. Tried:
  every stiffer linear part with the cubic part that keeps the drop test's
  force. With no cubic part at all Petzl's rigid falls come 0.7 to 0.9 kN nearer
  and the drop test's stretch is 22 % short, so the paper's fit stays.

**Petzl, people** ("Forces at work in a real fall": 80 kg climber and belayer,
Volta 9.2 mm, Grigri 2, a belayer who does nothing). Model / measured, in kN:

| Fall       | Climber   | Belayer   | Top quickdraw |
|------------|-----------|-----------|---------------|
| factor 0.3 | 2.6 / 2.5 | 1.6 / 1.5 | 4.2 / 4.0     |
| factor 0.7 | 2.9 / 3.0 | 1.8 / 2.0 | 4.6 / 5.0     |
| factor 1   | 3.5 / 4.0 | 2.3 / 2.0 | 5.6 / 6.0     |

Six of nine within the 0.3 kN Petzl states, and the others 0.4 to 0.5 kN off. The
body's spring was chosen here, so this is a fit. What it does not fit is the
slope: from the mildest fall to the hardest the measured force on the climber
rises by 60 % and the model's by 33 %.

**Petzl, a rigid mass** (the first two falls again with a rigid 80 kg and the
device fixed to the anchor). Model / measured, in kN:

| Fall       | Mass      | Top quickdraw |
|------------|-----------|---------------|
| factor 0.3 | 3.6 / 5.0 | 6.0 / 7.5     |
| factor 0.7 | 5.2 / 6.0 | 8.6 / 9.0     |

Here nothing but rope and carabiner stands between model and measurement, and the
model is 14 to 27 % low on the mass. The paper's law is a spring that is soft at
first and stiffens, fitted to one drop of factor 1.77 in which the rope stretches
by half its length; a fall a quarter as hard uses only the soft beginning. Petzl's
charts also put 2.0 between the two sides of the top quickdraw, where the model
has 1.6; more friction moves the mass's force by 0.1 kN.

**The DAV's rig** (bergundsteigen 132, 2025: block weights, 90 kg falling 2.0 m on
80 kg, a brake assistant at the first bolt, an Edelrid Tower 10.5 mm with 8.4 kN
of impact force, carabiner friction 0.14 from the table's own ratio at the
redirect). The device is a `Brake` with the factor the article gives. The force on
the falling weight is 11 to 24 % low (2.9 to 3.4 kN against 3.4 to 4.4 kN): the
rope in an ordinary fall again. The belay weight ends 0.2 m too high on average,
from 0.05 m too low to 0.5 m too high. The article's brake factor is the ratio of
two peaks in one drop, and its text says devices with the same factor let the
weight rise differently because they bite at different moments: two with 1.06 and
1.07 measured 1.53 and 1.12 m. A factor held through the fall cannot give that.

**Schad** (University of Alabama: eight real falls, a 73.7 kg climber, a used
Cobra 10.3 mm, a Grigri, a belayer who does nothing, no slack). Model / measured:

| Belayer | Free fall | On the climber, kN | Fall at rest, m | Belayer lifted, m |
|---------|-----------|--------------------|-----------------|-------------------|
| 67 kg   | 1.32 m    | 2.31 / 1.80        | 2.31 / 2.31     | 0.59 / 0.13       |
| 67 kg   | 1.93 m    | 2.58 / 2.44, 2.45  | 3.27 / 3.78, 3.83 | 0.92 / 1.07, 1.22 |
| 67 kg   | 2.54 m    | 2.79 / 2.24        | 4.25 / 4.24     | 1.27 / 1.12       |
| 67 kg   | 3.15 m    | 2.98 / 2.83        | 5.24 / 5.36     | 1.64 / 1.17       |
| 60 kg   | 2.54 m    | 2.73 / 2.31        | 4.70 / 4.70     | 1.75 / 1.50       |
| 87 kg   | 2.54 m    | 2.94 / 2.49        | 3.68 / 3.48     | 0.63 / 0.61       |
| 98 kg   | 2.54 m    | 3.00 / 2.76        | 3.57 / 3.73     | 0.48 / 0.56       |

The fall at rest is within 0.2 m in six of the eight falls and the lift within
0.3 m in six. The forces are 5 to 9 % high in four falls and 18 to 28 % in four.
They were not taken with a load cell: they are the person's mass times the largest
reading of an acceleration sensor at the hip, 50 times a second, from two of its
three axes; in the one trace the paper prints, the sensor reads 5 to 8 % low at
rest. The paper's own theory with rigid masses is 27 to 76 % above its measured
forces. And the falls are uneven among themselves: both 1.93 m falls were harder
than the 2.54 m fall and fell 0.2 m further beyond their free fall, and the lift
stays at 1.1 to 1.2 m from 1.93 m to 3.15 m of fall, for which the paper has no
reason. Ten percent is what these forces can tell. From the lightest belayer to
the heaviest the force on the climber rises 20 % as measured and 10 % in the
model.

**Edelrid's test tower** (a video: a 65 kg weight bag dropped 2 m onto a 65 kg
person's belay, the anchor 7.5 m up, one drop each): 4.0 kN at the anchor with a
belayer who does nothing and 4.6 kN with an Ohm at the first bolt; the model has
3.9 and 4.4 kN. That rests on the bag giving like a person and on the Cobra for a
rope the video does not name. The two drops with a belayer who gives (2.9 and
2.6 kN) are not simulated: in the film that belayer steps in, jumps and runs up
the wall for 2.3 to 2.8 m, which the model's soft catch, a jump of 0.3 m, is not.

**DeBruin's factor 2 fall onto a tied-off Munter hitch** is not simulated either:
a soft mass, a bowline, and a hitch that let rope through. The model's rigid drop
(9.8 kN) is its upper bound and the measured 7.8 kN lies under it.

So, by what stands between model and measurement:

| What the fall has | Sets | The model's forces |
|---|---|---|
| A rope alone, in a severe drop | Leuthäusser's two drop tests | within 2 % (fitted there) |
| A rope alone, in an ordinary fall | Petzl's rigid mass; the DAV's rig | 14 to 27 % low; 11 to 24 % low |
| People, load cells | Petzl; Edelrid's tower | within 0.5 kN (the body is chosen there); 3 and 5 % low |
| People, forces from a hip sensor | Schad | 5 to 28 % high |

and the lengths, where they were measured, are within 0.2 to 0.3 m for most falls.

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

`make bench` on one core of the x86 sandbox the engine was written in (the engine before
it took 1434 ns a step there for the six quickdraws at 100 µs):

| Model                         | Step   | Per step | Falls per second |
|-------------------------------|--------|----------|------------------|
| drop, 1.5 s                   | 100 µs | 26 ns    | 2500             |
| lead, six quickdraws, 3 s     | 100 µs | 1465 ns  | 23               |
| lead, six quickdraws, 3 s     | 1 ms   | 2230 ns  | 150              |

The rope's way is laid on every step for every quickdraw, so a route of thirty
quickdraws takes 9 µs a step and more. The page simulates with a 0.5 ms step: 30 ms a
fall in the middle, 0.1 to 0.3 s on thirty quickdraws. A plane wall costs
nothing: it is an outline of one section.

The default step is 100 µs. Against a step of 1 µs the example's peak force differs
by two parts in a hundred thousand at 100 µs and two in ten thousand at 1 ms.
Nothing is allocated inside the time loop.

## Limits

- The paper's rope parameters exist for two ropes, each fitted to one severe drop test
  (fall factor 1.77 on 2.6 m of rope). Every other rope length and fall is an
  extrapolation. Four more measured drops, of ropes the model has no numbers for,
  wait in `data/cases/ift-en892-drops.json`.
- The rope is too soft in an ordinary fall: with rigid masses the forces are 14 to
  27 % low against Petzl's and 11 to 24 % low on the DAV's rig, and no choice of
  the paper's three numbers mends it without losing the drop test ("Against
  measured falls"). With people the body's give makes up for it in a mild fall and
  not in a hard one: Petzl's factor 1 fall is 13 % low on the climber.
- A belayer or belay weight who is lifted ends within 0.3 m of the measurement in
  most falls and up to 0.5 m too high in some.
- How much a person gives in the harness is one spring and one damper, the same for
  everybody, fitted to three falls of 80 kg people.
- The rope has no weight and no inertia: stretch does not travel as a wave.
- The climber is a point. Without `--push-off` they fall straight down below the last
  quickdraw; with it they swing in the plane square to the wall and stop dead against
  it, and past an outline slide down rock that leans back with one friction
  coefficient. No legs, no swing sideways, no tumbling or knocks on a slab, and the
  wall they meet is the flat face, without the page's bulges and dimples. The last quickdraw is taken to
  hang as if the climber were straight below it (a few centimetres off at most).
- The rope's way is laid with the same pull in every span: friction does not lean the
  quickdraws, and slack rope does not droop.
- A step the solver does not settle is counted and reported. There is none in the 300
  setups of the fuzz.
- The belayer is one point that slides or flies. They do not lean, stem against the
  wall or run in any real sense: the grip of 0.6 and the running share of 0.5 are
  placeholders. A climber twice the belayer's weight or more is refused.
- The wall is a plane or an outline of straight sections, the same all along it. It
  stops the belayer's harness 0.25 m short of it and a swinging climber their standoff
  short; nobody bounces off it or braces against it.
- Rope on rock is found by the model from the wall (`LeadFall::wall_profile`, or the plane of `wall_overhang`), from the
  belayer to the climber and on every step. The friction of a place grows with the
  rope on it by a guessed rule (above). `LeadFall::rock` still marks points of a route
  as rock for a caller without an outline: they do not swing and have their own
  coefficient. The page shows the rock under the rope as it comes tight in the
  Overview, and the fall's in the film and the results.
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
per fall. The page simulates with a 0.5 ms step (the command line with 0.1 ms): against 0.01 ms the
climber's peak force is off by 0.004 % in the middle fall of the fuzz's setups and by
0.2 % in the worst of a hundred. A route
above 20 m for longer than 2.5 s (4 s at 100 m), where the peak comes a second
after the rope goes tight. Where the loaded rope would cut
through a bulge or the rim of a dimple, the page lays it over the rock and gives that
point the friction of the rock chosen: 0.30 for limestone, 0.38 for gneiss, 0.45 for
granite at 2 kN, against 0.17 in a carabiner. Manning (Rescue System Mechanics, 2000)
measured 0.5 to 0.9 for nylon rope at rest under a light load on limestone and the
same on granite; the three values are steps through that range, scaled to 2 kN as the
carabiners' is, and gneiss was not measured. `src/wasm.rs` and `web/src/0_model.js` are the two
halves of the interface between page and model.
