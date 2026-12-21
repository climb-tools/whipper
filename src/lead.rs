//! A lead fall: climber above the last quickdraw, rope running down through
//! the quickdraws to a belayer.
//!
//! What is modelled:
//!
//! * the rope law of [`crate::rope`], span by span;
//! * quickdraws with a length. Each hangs from its bolt and, once the rope
//!   is loaded, swings to where the pull of the two strands through it is
//!   balanced. That straightens the rope: a short quickdraw absorbs a small
//!   zigzag almost entirely, a long sling a large one;
//! * quickdraws of different lengths, and places where the loaded rope
//!   lies on the rock instead of running through a carabiner ([`Rock`]):
//!   those do not swing, rub much harder, and cost nothing once the rope
//!   lifts off them;
//! * friction at every quickdraw, growing with the angle the rope actually
//!   turns through there, with true sticking and slipping. The friction
//!   coefficient falls as the rope tension rises, as measured for nylon on
//!   aluminium, so a lightly loaded strand is held back more than a heavily
//!   loaded one;
//! * a belayer of given mass, standing on the ground. The rope pulls them
//!   toward the first quickdraw. The part of that pull that points up takes
//!   weight off their feet, and they are lifted once it exceeds their weight;
//!   the part that points along the ground makes them run toward the wall
//!   once it exceeds the grip of their shoes, which shrinks as their feet
//!   unload, and they brake with part of that grip as they run;
//! * the climber reaching the ground or a ledge, which ends the simulation
//!   there, and the belayer being pulled into the first quickdraw, which
//!   they push up its sling until it is taut and stops them;
//! * on request ([`Swing`]), a climber who starts out from the rock, swings
//!   on the rope and meets the wall again. How fast they meet it tells the
//!   catches and the belayers apart far more than the rope's pull does;
//! * a belay device that locks, or lets rope slip above a set tension;
//! * the rock as one plane ([`LeadFall::wall_overhang`]) or as an outline of
//!   straight sections in the side view ([`LeadFall::wall_profile`], see
//!   `src/wall.rs`): it stops the belayer and a swinging climber, and with
//!   an outline a ledge under the climber is ground and a quickdraw whose
//!   swing would take it into the rock stops at the rock (before the fall
//!   and while it follows the belayer), its bolt on the outline.
//!
//! What is not:
//!
//! * the rope has no weight and no inertia, so stretch does not travel as a
//!   wave and every span reacts at once;
//! * how a person gives in the harness is a spring and a damper fitted to
//!   three measured falls ([`Body`]); without it climber and belayer are
//!   rigid masses, and the model reads high against tests with people;
//! * without a [`Swing`] the climber falls straight down below the last
//!   quickdraw: no swing, no contact with the rock. With one they are a
//!   point that swings in the plane square to the wall and stops dead
//!   against it, and past an outline slides down rock that leans back
//!   against friction ([`LeadFall::climber_rock_friction`]): no legs to
//!   take the blow, no tumbling, no swing sideways. Quickdraws may sit
//!   anywhere in space, so a route that wanders sideways turns the rope
//!   more and adds friction, but the fall itself stays in that plane;
//! * the rope from the last quickdraw to the climber runs straight, even
//!   through the lip of a roof between them: no bend and no friction there;
//! * the belayer is a single point that slides or flies; they do not lean,
//!   brace against the wall, run, or do anything active beyond the start
//!   speeds of [`Catch`].
//!
//! The simulation starts at the moment the rope comes taut. Before that the
//! climber is in free fall for twice the height above the last quickdraw plus
//! the slack (a little less when they swing, since the rope then runs to
//! them at a slant).

use crate::chain::Chain;
pub use crate::chain::SolverStats;
use crate::hyp;
pub use crate::path::PathStats;
use crate::path::{Contact, Path, Splice};
use crate::rope::{Rope, G};
use crate::taut::Outline;
use crate::wall::Face;
pub use crate::wall::LEDGE_SLOPE_DEGREES;
use crate::{bisect, crossing};
use std::fmt;

/// A point of the route, in metres.
///
/// `x` is the horizontal distance out from the foot of the wall, toward the
/// belayer; `y` is the height above the ground; `z` is the distance sideways
/// along the wall, to the right as seen by someone facing it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

impl Point {
    /// A point in the vertical plane straight out from the wall (`z = 0`).
    pub fn new(x: f64, y: f64) -> Self {
        Point { x, y, z: 0.0 }
    }

    /// A point that may also be off to one side.
    pub fn at(x: f64, y: f64, z: f64) -> Self {
        Point { x, y, z }
    }
}

/// Everything that defines one lead fall.
#[derive(Debug, Clone, PartialEq)]
pub struct LeadFall {
    pub rope: Rope,
    /// Mass of the climber in kg.
    pub climber_mass: f64,
    /// Where the belay device is when the fall starts.
    pub belay: Point,
    /// Mass of the belayer in kg. `None` ties the belay to a fixed anchor.
    pub belayer_mass: Option<f64>,
    /// Farthest the belayer can be pulled toward the first quickdraw, in m,
    /// for a belayer tethered to an anchor. `None` leaves them free.
    pub belayer_tether: Option<f64>,
    /// Speed of the belayer at the moment the rope comes taut, in m/s.
    /// Positive is a belayer who moves with the pull, along the rope toward
    /// the first quickdraw; negative one who is stepping back along the
    /// ground, away from the wall; zero one who simply stands there. The
    /// catches of [`Catch`] do not use it, except a rescue catch on flat
    /// ground, which runs out.
    pub belayer_start_speed: f64,
    /// How far the belayer means to step back from where they stand, in m:
    /// there their legs stop carrying them back, and the ground's grip brakes
    /// them like any slide.
    pub belayer_step_back: f64,
    /// A soft catch: the belayer jumps. This is how high the jump would take
    /// them with no rope attached, in m; zero is no jump.
    pub jump_height: f64,
    /// When the push-off of that jump starts, in s after the rope comes
    /// taut. Negative is a belayer who is already pushing off by then, by at
    /// most [`JUMP_PUSH_TIME`].
    pub jump_delay: f64,
    /// A hard catch: the belayer drops their weight against the rope, as if
    /// sitting down. This is how far their harness can drop, in m; zero is
    /// a belayer who stays on their feet. How far they have dropped and how
    /// fast they are falling when the rope comes taut are `belayer_drop`
    /// and `belayer_fall_speed`.
    pub sit_depth: f64,
    /// A rescue catch: how far the belayer has already run away from the
    /// wall when the rope comes taut, in m. The rope that takes in shortens
    /// the fall. See [`LeadFall::with_rescue`].
    pub belayer_head_start: f64,
    /// A rescue catch off a ledge: how far the belayer has already dropped
    /// when the rope comes taut, in m, and how fast they are falling, in m/s.
    pub belayer_drop: f64,
    pub belayer_fall_speed: f64,
    /// How far below the belayer's stance the ground is where they jump
    /// off, in m. Zero is flat ground.
    pub ledge_height: f64,
    /// Friction coefficient between the belayer's shoes and the ground: the
    /// sideways pull they can resist, as a fraction of the weight still on
    /// their feet.
    pub ground_friction: f64,
    /// Rope tension in N above which the belay device lets rope slip.
    /// `None` is a device that locks.
    pub device_slip_force: Option<f64>,
    /// The quickdraws the rope runs through, from the belay upward. With none,
    /// the climber falls onto the belay itself, which must then be fixed.
    pub draws: Vec<Point>,
    /// Length of every quickdraw, in m: from the bolt to where the rope runs
    /// through its lower carabiner. Zero pins the rope to the points given.
    pub draw_length: f64,
    /// Length of each quickdraw where they differ, in m: one per entry of
    /// `draws`, or empty, in which case every one is `draw_length` long.
    pub draw_lengths: Vec<f64>,
    /// Where the loaded rope lies against the rock: one entry per entry of
    /// `draws`, `Some` where that point is not a quickdraw but a place on
    /// the rock the rope bends over, or empty when the rope touches nothing.
    /// The first point can be rock (a bulge between the belayer and the
    /// first quickdraw) and so can the last (a lip between the last quickdraw
    /// and the climber); at least one point is a quickdraw.
    pub rock: Vec<Option<Rock>>,
    /// Quickdraws that hold the rope back in a way of their own: one entry
    /// per entry of `draws`, `Some` where that quickdraw is a [`Brake`], or
    /// empty when every one is a plain carabiner.
    pub brakes: Vec<Option<Brake>>,
    /// How far the climber's tie-in point is above the bolt of the last
    /// quickdraw, in m.
    pub height_above_last_draw: f64,
    /// Rope paid out beyond what the route needs, in m.
    pub slack: f64,
    /// Friction coefficient μ between rope and carabiner, at a rope tension
    /// of [`REFERENCE_TENSION`].
    pub friction: f64,
    /// How fast that coefficient falls as the tension rises: μ is taken
    /// proportional to tension to the power of minus this. Zero is the plain
    /// capstan equation with one coefficient for every load.
    pub friction_load_exponent: f64,
    /// Gravity in m/s².
    pub g: f64,
    /// The rock face, for a belayer who is dragged or lifted into it: how
    /// far the wall overhangs, in radians past vertical (negative for a
    /// slab). The face rises from the line `x = 0` on the ground, so at
    /// height `y` it stands at `x = y tan(overhang)`. `None` is no wall: a
    /// belayer who runs in is then stopped only by their grip, the first
    /// quickdraw or a tether.
    pub wall_overhang: Option<f64>,
    /// How the climber's and the belayer's body give under the rope's pull.
    /// `None` is a rigid mass, as in a drop test with a block of steel.
    pub climber_body: Option<Body>,
    pub belayer_body: Option<Body>,
    /// A climber who swings on the rope and can meet the wall. `None` is a
    /// climber who falls down the plumb line under the last carabiner.
    pub climber_swing: Option<Swing>,
    /// Friction between a swinging climber and rock that leans back, which
    /// they slide down once they meet it: the rock's push square to its
    /// surface times this holds back their sliding. See
    /// [`DEFAULT_CLIMBER_ROCK_FRICTION`].
    pub climber_rock_friction: f64,
    /// Friction coefficient, at 2 kN, of the rope on the rock of the
    /// outline where it comes to lie on it, on a sharp edge
    /// ([`ROCK_ROUNDING`] for how more rock under the rope holds more).
    pub wall_friction: f64,
    /// The rock as an outline in the side view, the same at every `z`: its
    /// points (`x`, `y`; `z` is ignored) from the foot of the wall on the
    /// ground to the top, rock on the left when walking up it. Empty is no
    /// outline. Takes the place of `wall_overhang`, which must then be
    /// `None`. With it the belayer keeps [`WALL_STANDOFF`] from every part
    /// of the rock, a swinging climber their standoff, and rock that faces
    /// up within [`LEDGE_SLOPE_DEGREES`] of level is ground for the climber.
    /// Below the foot and above the top the first and the last section go
    /// on straight. See `src/wall.rs` for how clearances are measured.
    pub wall_profile: Vec<Point>,
}

/// Time step of the climber's free fall past an outline of rock, in s.
/// Between steps the flight is exact; the rock is looked at once a step.
const FLIGHT_STEP: f64 = 1e-3;

/// A climber still in the air after this long past an outline, in s, is
/// refused: the rock keeps them off the rope.
const LONGEST_FLIGHT: f64 = 60.0;

/// Halvings of a time bracket: when the rope comes taut, or the ground is
/// reached.
const TIME_BISECTIONS: usize = 50;

/// How close the moment the rope comes taut in a rescue catch is found, in
/// s: in that time a falling climber moves a hundredth of a micrometre.
const RESCUE_TIME: f64 = 1e-9;

/// Steps in time, in s, in which a climber who meets no rock is followed
/// until the rope has come taut; the moment is then found within the step.
const FLIGHT_SEARCH: f64 = 0.02;

/// How much less of the rope left over is counted on in [`fly`] for what the
/// slings give, in m.
const SLINGS_GIVE: f64 = 0.02;

/// What [`fly`] asks of the rope with the climber at some place.
#[derive(Debug, Clone, Copy)]
struct RopeTo {
    /// How much longer the rope is than its way, in m.
    left: f64,
    /// The point it runs to the climber from.
    top: V3,
    /// How far the climber can move from there with that point staying the
    /// same thing, a carabiner or the belayer's end: no rock comes into the
    /// way between it and them. In m.
    stays: f64,
    /// The length of that carabiner's sling, in m: it stays within twice
    /// that of where it is. Zero for what does not move.
    swing: f64,
}

/// Before anyone falls the quickdraws hang as a rope would hold them that
/// leaves the last one straight down: one whose end is this far under the
/// last carabiner, in m.
const HANGS_UNDER: f64 = 1.0;

/// Looks at the rock nearest a point that is kept off it: a second and a
/// third find an inside corner, where two faces meet.
const CORNER_LOOKS: usize = 3;

/// Halvings of the step in which the climber lands, to find the moment they
/// touch the ground or a ledge: to a part in 10¹² of the step.
const LANDING_LOOKS: usize = 40;

/// Steep rock pushes a belayer back along the ground if a metre that way
/// takes them at least this far out of it. A belayer who stands off to the
/// side of the first quickdraw moves along the wall, not toward it, and is
/// pushed the shortest way out that is open to them, which may be up or
/// down ([`BelayerBody::keep_off`]).
const LEADS_OUT: f64 = 0.25;

/// How the climber is placed against the rock and how they come off it.
///
/// The climber's harness starts `standoff` out from the rock face at their
/// height (or, with no wall given, out from the last bolt's plumb line),
/// which on an overhang is well out from the last carabiner. They fall from
/// there, the rope comes taut at a slant and swings them in under the
/// carabiner, and the wall stops whatever speed they have toward it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Swing {
    /// How far the harness is from the rock while climbing, and how close
    /// it can come to it again, in m, measured level.
    pub standoff: f64,
    /// How fast the climber moves out from the wall as they come off, in
    /// m/s: nothing for feet that slip, about one for someone who lets go
    /// and pushes clear.
    pub push_off: f64,
}

/// See [`Swing::standoff`]: hips over the feet on steep rock.
pub const CLIMBER_STANDOFF: f64 = 0.3;

/// See [`LeadFall::climber_rock_friction`]: a climber in clothes and shoes
/// sliding on rock. A guess: shoe rubber on granite measures about 0.7, a
/// body in clothes less, and nobody has measured a sliding climber. With
/// 0.4 a climber slides on rock steeper than about 68° from vertical.
pub const DEFAULT_CLIMBER_ROCK_FRICTION: f64 = 0.4;

/// The climber meeting the wall on the swing.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WallHit {
    /// Time since the rope came taut, in s.
    pub t: f64,
    /// Speed square into the wall that it stopped, in m/s.
    pub speed: f64,
}

/// A person in a harness, as the rope's end feels them: a spring and a
/// damper side by side between the rope and the mass. A rigid mass stops
/// the instant the rope does; a body folds, the harness slides and tightens,
/// and that both delays the peak and takes energy out of the fall.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Body {
    /// Stiffness in N/m.
    pub stiffness: f64,
    /// Damping in N·s/m.
    pub damping: f64,
}

/// See [`Body::person`].
pub const BODY_STIFFNESS: f64 = 8_000.0;
pub const BODY_DAMPING: f64 = 800.0;

impl Body {
    /// A person: everything that gives besides the rope, which is the body
    /// folding, the harness sliding and tightening, the knot pulling tight.
    ///
    /// Chosen against the measured falls with people in `data/cases/`, each
    /// on its own rope (`tests/e2e/calibrate.py` scans it), and known no
    /// better than 8 give or take 3 kN/m. Petzl's nine forces, taken with
    /// load cells, are met on average with 8 (10 has them 6 % high, 6 has
    /// them 4 % low), but each of the three falls alone would have another
    /// value (6, 10 and 8), and they hardly tell 400 from 1200 N·s/m.
    /// Edelrid's tower would have 10 kN/m; Schad's forces, from a sensor at
    /// the hip, 3 or less. It was chosen on a rope that is too soft in
    /// such falls, so part of it stands for the rope. Against a rigid mass
    /// this body takes 11 to 25 % off the force on the climber, where
    /// fall-arrest tests have 10 to 40 %.
    pub fn person() -> Self {
        Body {
            stiffness: BODY_STIFFNESS,
            damping: BODY_DAMPING,
        }
    }
}

/// How close to the rock face a belayer's harness can come, in m: a person
/// with their feet or hands on the wall.
pub const WALL_STANDOFF: f64 = 0.25;

/// Steepest a wall given as a plane can overhang or lean back, in radians
/// from vertical (about 80°).
pub const MAX_OVERHANG: f64 = 1.4;

/// A climber this many times heavier than the belayer, or more, is refused.
///
/// Beyond it the belayer is flung into the first quickdraw and much of the
/// rope goes slack, a state this model was not built or tested for.
pub const MAX_MASS_RATIO: f64 = 2.0;
// The refusal says "twice", and the page's tests look for that word.
const _: () = assert!(MAX_MASS_RATIO == 2.0);

/// What the belayer does as the rope comes taut.
///
/// A soft catch is a jump. The belayer stands with one foot up on a boulder
/// or step and pushes off as the rope starts to pull, as someone who does
/// this reports: half a metre of jump is easy. The push is modelled as the
/// legs driving the body straight up for [`JUMP_PUSH_TIME`], hard enough to
/// reach the take-off speed of a jump of [`LeadFall::jump_height`] if there
/// were no rope. While they push, the legs carry whatever of the belayer's
/// weight the rope does not; once the rope pulls up harder than the belayer
/// weighs, that excess lifts them on top of the push. (Legs that kept
/// pushing with full force however much the rope unloads them would throw
/// the belayer up at 4.5 m/s, which nobody's legs do.) The push ends early
/// once the legs are straight, [`LEG_REACH`] above where they started. A
/// push that starts before the rope is taut lifts the belayer first, which
/// frees rope: the climber falls that much further.
///
/// A hard catch is the belayer pulling against the fall: they drop their
/// weight onto the rope, like sitting down hard, and time it so that they
/// are already on the way down when the rope comes taut, [`SIT_LEAD`]
/// seconds into the sit. Nothing holds them up until their harness is
/// [`LeadFall::sit_depth`] lower, so they are falling against the rope while
/// it loads. Sitting down only as the rope comes taut does much less, since
/// the rope carries the belayer after a tenth of a metre; sitting down much
/// earlier ends on the ground before the rope pulls, which is a standing
/// belayer with a little less slack.
///
/// A rescue catch is for a climber who would otherwise hit something: half
/// a second after the climber lets go, the belayer drops off their stance
/// and falls while the climber is still in free fall. A belayer with no
/// drop to step off can only run out from the wall, which does far less.
/// See [`LeadFall::with_rescue`]. The rope they take in shortens the fall,
/// and a belayer who is falling when the rope comes taut pulls against the
/// climber with their whole weight; the catch is the hardest of all.
///
/// The jump height, the timing of the jump (as the rope comes taut) and the
/// rescue reaction time are a belayer's own figures. The sit depth and the
/// running figures are placeholders.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Catch {
    /// Stands still until the rope pulls.
    Braced,
    /// Jumps as the rope comes taut: [`LeadFall::jump_height`] and
    /// [`LeadFall::jump_delay`].
    Soft {
        /// How high the belayer's push-off would lift them, in m.
        height: f64,
        /// When the push-off starts after the rope comes taut, in s.
        delay: f64,
    },
    /// Drops their weight against the rope as it comes taut.
    Hard,
    /// Gets away from the wall during the free fall to take in rope: see
    /// [`LeadFall::with_rescue`].
    Rescue {
        /// How long the belayer takes to react after the climber lets go, in s.
        reaction: f64,
        /// Height of the drop the belayer jumps off, in m; zero to run back.
        ledge: f64,
    },
}

impl Catch {
    /// The soft and the rescue catch with the default figures.
    pub const SOFT: Catch = Catch::Soft {
        height: DEFAULT_JUMP_HEIGHT,
        delay: DEFAULT_JUMP_DELAY,
    };
    pub const RESCUE: Catch = Catch::Rescue {
        reaction: DEFAULT_REACTION,
        ledge: DEFAULT_RESCUE_DROP,
    };
}

/// Friction coefficient of a rope in a carabiner at [`REFERENCE_TENSION`]:
/// a rope that has been climbed on. Schad's falls on a used rope put 1.5
/// to 2.0 between climber and belayer over a half turn (0.12 to 0.22,
/// 0.17 in the middle), Petzl's 1.5 to 2.0, and Manning's 0.48 over an aluminium edge at 111 N
/// comes to 0.18 at 2 kN with the exponent below. The DAV's 2025 rig
/// has 0.14 (how old its rope was is not said); new ropes have less than
/// used ones, fuzzy ropes up to half as much again and wet ones a fifth
/// to two fifths less (Kane 2007, Titt).
pub const DEFAULT_FRICTION: f64 = 0.17;

/// Rope tension, in N, at which [`LeadFall::friction`] applies.
pub const REFERENCE_TENSION: f64 = 2000.0;

/// Default for [`LeadFall::friction_load_exponent`]: a third. Howell's
/// law for fibres on a cylinder (the friction force as the normal force
/// to the power 2/3) gives it, and three sets of measurements agree: the
/// hold of belay devices grows as the hand's force to the power 0.7
/// (Titt); 0.17 at 2 kN becomes 0.30 at 353 N, where ropes on aluminium
/// rings measure 0.20 to 0.34 (Kane 2007), and 0.45 at 111 N, where
/// Manning has 0.48; and within the DAV's rig the coefficient falls as
/// the load rises.
pub const DEFAULT_FRICTION_LOAD_EXPONENT: f64 = 1.0 / 3.0;

/// Below this tension, in N, the friction coefficient stops rising, and
/// above the other it stops falling.
const TENSION_FLOOR: f64 = 100.0;
const TENSION_CEILING: f64 = TENSION_FLOOR + (TABLE - 1) as f64 * TENSION_STEP;

/// A sport quickdraw: a 12 cm sling and two carabiners.
pub const DEFAULT_DRAW_LENGTH: f64 = 0.25;

/// Friction of the rope on rock that the engine finds for itself past an
/// outline, when the fall says nothing of the rock: a guess, the roughest
/// of the page's three rocks (0.16, 0.23 and 0.30 at 2 kN). One edge of
/// sandstone at 111 N is all that is measured of a rope sliding on rock.
pub const DEFAULT_ROCK_FRICTION: f64 = 0.3;

/// Rope on rock holds more the more rock it lies on. No edge of real rock
/// is sharp: seen close, each is rounded to at least this radius, in m, so
/// the rope always has some rock under it. Edges that the rope runs over
/// one after the other, with rock under it all the way between them, are
/// one place. The rope on rock there is this radius times the angle it
/// turns through, and the rock between those edges, and the rock beside
/// them that lies under the rope ([`ROCK_NEAR`]).
/// That length over the angle is the place's radius, no less than this and
/// no more than [`ROCK_ROUNDING_MOST`]. Spread over more rock the rope
/// presses less on each part of it, and friction rises as the pressure
/// falls, by the exponent the carabiners' friction falls with the load
/// ([`LeadFall::friction_load_exponent`]): the place's coefficient is the
/// rock's times (radius over this radius) to that exponent. So one sharp
/// edge holds what the rock's coefficient gives, and rope lying over a
/// stretch of rock holds more.
///
/// The three lengths are guesses. The most a place can hold more than a
/// sharp edge is 2.7 times, as far as the load exponent is stretched here.
pub const ROCK_ROUNDING: f64 = 0.05;
pub const ROCK_ROUNDING_MOST: f64 = 1.0;

/// Rock beside or between edges that the rope lies on counts as under the
/// rope in full where the rope touches the next point of the outline, less
/// the further that point lies below the rope, and not at all from this far
/// below, in m; a section counts as much as the less of its two ends. So
/// the length grows and shrinks smoothly as edges come to touch the rope or
/// leave it.
pub const ROCK_NEAR: f64 = 0.05;

/// Height of a soft-catch jump, in m, and when its push-off starts after the
/// rope comes taut, in s. The height is a belayer's own figure; the timing is
/// the one that cuts the climber's peak force most on the example route.
pub const DEFAULT_JUMP_HEIGHT: f64 = 0.3;
pub const DEFAULT_JUMP_DELAY: f64 = 0.0;

/// A hard catch: how far the belayer's harness drops as they sit down, in m,
/// and how long before the rope comes taut they let themselves go, in s. A
/// tenth of a second is about the timing that loads the rope hardest for
/// belayers from 60 to 120 kg; both numbers are placeholders.
pub const DEFAULT_SIT_DEPTH: f64 = 0.5;
pub const SIT_LEAD: f64 = 0.1;

/// A rescue catch: how long after the climber lets go the belayer drops off
/// their stance, in s, and how far below it the ground is, in m. Half a
/// second is a belayer's own figure. The belayer falls, the opposite way on
/// the rope to the climber, until the rope or that ground stops them.
///
/// For a belayer with nowhere to drop ([`LeadFall::with_rescue`] with no
/// ledge): how quickly they get going on flat ground, in m/s², how fast
/// they can run, in m/s, and how much further they keep running once the
/// rope pulls, in m (then their feet grip and brake them). Those three are
/// placeholders.
pub const DEFAULT_REACTION: f64 = 0.5;
pub const DEFAULT_RESCUE_DROP: f64 = 3.0;
pub const RUN_ACCELERATION: f64 = 3.0;
pub const RESCUE_SPEED: f64 = 3.0;
pub const RESCUE_OVERRUN: f64 = 1.0;

/// How long the legs push in a jump, in s, and how far they can extend, in m.
pub const JUMP_PUSH_TIME: f64 = 0.25;
pub const LEG_REACH: f64 = 0.45;

/// Grip of the belayer's shoes on the ground. A placeholder: rubber on rock
/// or a gym floor holds more than this, but a person who is yanked forward
/// is not a block of rubber.
pub const DEFAULT_GROUND_FRICTION: f64 = 0.6;

/// A belayer who has been pulled off their stance runs toward the wall and
/// brakes as they go. Their legs then hold back this fraction of what their
/// shoes could hold while they stood braced. A placeholder as well.
pub const RUNNING_GRIP: f64 = 0.5;

/// The climber is taken to hit the ground when their tie-in point comes this
/// close to it, in m: about the height of a standing person's harness.
pub const HARNESS_HEIGHT: f64 = 1.0;

/// The belayer cannot come closer to the first quickdraw than this, in m.
const STOP_SHORT: f64 = 0.3;

/// What the rope is taken to pull with all along where its way is worked
/// out, in N ([`Route::settle`]): a rope under load. It decides how much a
/// quickdraw's weight counts against the rope, and nothing else that
/// matters.
const WAY_PULL: f64 = 1000.0;

/// From this close, in m, the belayer's end of the rope pushes a first
/// carabiner on a sling ahead of it: a little farther than where the
/// belayer is stopped, so that a carabiner that can still move has moved.
const PUSH_AHEAD: f64 = STOP_SHORT + 0.02;

impl LeadFall {
    /// A six-bolt sport route: belayer one metre out from the wall, bolts
    /// every two metres up to 13 m, climber 1.5 m above the last one with
    /// half a metre of slack. Both people weigh 80 kg; the device locks.
    pub fn example() -> Self {
        let offsets = [0.0, 0.2, -0.1, 0.25, 0.0, 0.15];
        LeadFall {
            rope: Rope::cobra(),
            climber_mass: 80.0,
            belay: Point::new(1.0, 1.0),
            belayer_mass: Some(80.0),
            belayer_tether: None,
            belayer_start_speed: 0.0,
            belayer_step_back: 0.0,
            jump_height: 0.0,
            jump_delay: 0.0,
            sit_depth: 0.0,
            belayer_head_start: 0.0,
            belayer_drop: 0.0,
            belayer_fall_speed: 0.0,
            ledge_height: 0.0,
            ground_friction: DEFAULT_GROUND_FRICTION,
            device_slip_force: None,
            draws: offsets
                .iter()
                .enumerate()
                .map(|(i, &x)| Point::new(x, 3.0 + 2.0 * i as f64))
                .collect(),
            draw_length: DEFAULT_DRAW_LENGTH,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            brakes: Vec::new(),
            height_above_last_draw: 1.5,
            slack: 0.5,
            friction: DEFAULT_FRICTION,
            friction_load_exponent: DEFAULT_FRICTION_LOAD_EXPONENT,
            g: G,
            wall_overhang: None,
            climber_body: None,
            belayer_body: None,
            climber_swing: None,
            climber_rock_friction: DEFAULT_CLIMBER_ROCK_FRICTION,
            wall_friction: DEFAULT_ROCK_FRICTION,
            wall_profile: Vec::new(),
        }
    }

    /// The same fall with the belayer behaving as `catch` describes.
    pub fn with_catch(self, catch: Catch) -> Self {
        let still = LeadFall {
            belayer_start_speed: 0.0,
            belayer_step_back: 0.0,
            jump_height: 0.0,
            jump_delay: 0.0,
            sit_depth: 0.0,
            belayer_head_start: 0.0,
            belayer_drop: 0.0,
            belayer_fall_speed: 0.0,
            ledge_height: 0.0,
            ..self
        };
        match catch {
            Catch::Braced => still,
            Catch::Soft { height, delay } => LeadFall {
                jump_height: height,
                jump_delay: delay,
                ..still
            },
            Catch::Hard => LeadFall {
                sit_depth: DEFAULT_SIT_DEPTH,
                belayer_drop: 0.5 * still.g * SIT_LEAD * SIT_LEAD,
                belayer_fall_speed: still.g * SIT_LEAD,
                ..still
            },
            Catch::Rescue { reaction, ledge } => still.with_rescue(reaction, ledge),
        }
    }

    /// The same fall with a belayer who sees it coming and gets away from
    /// the wall to take in rope before it comes taut.
    ///
    /// They start moving `reaction` seconds after the climber lets go. With a
    /// `ledge_height` they step off a drop of that height and fall; on flat
    /// ground they run, gaining [`RUN_ACCELERATION`] up to [`RESCUE_SPEED`].
    /// Every metre they move takes in rope, so the rope comes taut sooner
    /// than it would have: this finds that moment and sets where the belayer
    /// is by then and how fast they are going. A belayer who has jumped keeps
    /// falling until the rope or the ground below the ledge stops them.
    /// A `reaction` or `ledge_height` that is not a number makes a fall that
    /// [`simulate`] refuses.
    pub fn with_rescue(self, reaction: f64, ledge_height: f64) -> Self {
        let still = self.with_catch(Catch::Braced);
        if !reaction.is_finite() || !ledge_height.is_finite() {
            return LeadFall {
                belayer_head_start: f64::NAN,
                ..still
            };
        }
        let g = still.g;
        // Running back from the first quickdraw can be running into the
        // rock, on an overhang that leans out over the belayer.
        let room = still.room_behind();
        // Where the belayer is and how fast, `t` seconds after the climber
        // let go: (run out, dropped, running speed, falling speed).
        let moved = |t: f64| {
            let moving = (t - reaction).max(0.0);
            if ledge_height > 0.0 {
                let drop = 0.5 * g * moving * moving;
                if drop < ledge_height {
                    (0.0, drop, 0.0, g * moving)
                } else {
                    (0.0, ledge_height, 0.0, 0.0)
                }
            } else {
                let to_full_speed = RESCUE_SPEED / RUN_ACCELERATION;
                let sprint = moving.min(to_full_speed);
                let run = 0.5 * RUN_ACCELERATION * sprint * sprint
                    + RESCUE_SPEED * (moving - to_full_speed).max(0.0);
                if run >= room {
                    // Run back against the rock, and stopped there.
                    (room, 0.0, 0.0, 0.0)
                } else {
                    (run, 0.0, RUN_ACCELERATION * sprint, 0.0)
                }
            }
        };
        let at = |t: f64| {
            let (run, drop, running, falling) = moved(t);
            LeadFall {
                belayer_head_start: run,
                belayer_drop: drop,
                belayer_start_speed: -running,
                belayer_fall_speed: falling,
                belayer_step_back: (run + RESCUE_OVERRUN).min(room),
                ledge_height,
                ..still.clone()
            }
        };
        // The rope comes taut when the climber has fallen as far as the rope
        // then lets them. A belayer who would take in more rope than there is
        // has it taut already.
        let short = |t: f64| {
            let needed = Route::new(&at(t)).map_or(0.0, |route| route.free_fall);
            0.5 * g * t * t - needed
        };
        // Each look lays the whole route out anew, so the moment is found in
        // as few looks as can be.
        let late = (2.0 * still.free_fall() / g).sqrt();
        let (early, _) = crossing(0.0, late, RESCUE_TIME, short);
        // On the side where the route is still valid.
        at(early)
    }

    /// How far the belayer can move back over the ground, away from the
    /// first quickdraw, before the rock stops them as it stops them in
    /// [`simulate`]; infinite if nothing does.
    fn room_behind(&self) -> f64 {
        let (Some(_), Some(first)) = (self.belayer_mass, self.draws.first()) else {
            return f64::INFINITY;
        };
        let (dx, dz) = (first.x - self.belay.x, first.z - self.belay.z);
        let reach = hyp(dx, dz);
        // Moving back takes them in toward the rock only if the first
        // quickdraw is farther out than they are.
        if !(reach > 0.0 && dx > 0.0) {
            return f64::INFINITY;
        }
        let inward = dx / reach;
        if let Some(tilt) = self.wall_overhang {
            let gap = self.belay.x - self.belay.y * tilt.tan();
            return ((gap - WALL_STANDOFF) / inward).max(0.0);
        }
        if self.wall_profile.is_empty() {
            return f64::INFINITY;
        }
        let points: Vec<[f64; 2]> = self.wall_profile.iter().map(|p| [p.x, p.y]).collect();
        let Ok(face) = Face::new(&points) else {
            return f64::INFINITY;
        };
        // Leave them the room they have to spare, as `simulate` does.
        let short = |back: f64| {
            face.nearest([self.belay.x - inward * back, self.belay.y])
                .map_or(-1.0, |near| near.clearance(WALL_STANDOFF) - near.gap)
        };
        let spare = short(0.0).max(0.0);
        let mut back = 0.0;
        while back < 50.0 {
            if short(back + 0.01) > spare {
                return back;
            }
            back += 0.01;
        }
        f64::INFINITY
    }

    /// Distance the climber falls before the rope comes taut, in m. Falling
    /// plumb it is their height above the last carabiner as it hangs loaded
    /// (from the bolt, toward the rope's pull) twice over, plus the slack,
    /// less what the belayer takes in. A climber who comes off away from
    /// the wall is taut on a circle around that carabiner and falls less;
    /// past a wall outline it is the drop of their flight or slide. Without
    /// a route, twice the height above the last bolt plus the slack.
    pub fn free_fall(&self) -> f64 {
        Route::new(self).map_or(2.0 * self.height_above_last_draw + self.slack, |route| {
            route.free_fall
        })
    }

    /// Unstretched rope between belay device and climber, in m: the taut
    /// path through the loaded quickdraws and up to the climber, plus the
    /// slack.
    pub fn rope_out(&self) -> f64 {
        Route::new(self).map_or(f64::NAN, |route| route.rope_out)
    }

    pub fn fall_factor(&self) -> f64 {
        self.free_fall() / self.rope_out()
    }

    /// The largest tension ratio a quickdraw can hold across itself when the
    /// rope turns through `angle` radians there and the slacker strand
    /// carries `tension` N.
    ///
    /// With a friction coefficient that falls with the load as
    /// `μ ∝ tension^-q`, integrating around the carabiner gives
    /// `(1 + q μ θ / (tension / reference)^q)^(1/q)` in place of the capstan
    /// equation's `e^(μθ)`, which it becomes as `q` goes to zero.
    pub fn capstan_ratio(&self, angle: f64, tension: f64) -> f64 {
        self.capstan_ratio_for(self.friction, angle, tension)
    }

    /// [`LeadFall::capstan_ratio`] for a friction coefficient of `mu`.
    fn capstan_ratio_for(&self, mu: f64, angle: f64, tension: f64) -> f64 {
        let q = self.friction_load_exponent;
        if q == 0.0 {
            return (mu * angle).exp();
        }
        let load = (tension.clamp(TENSION_FLOOR, TENSION_CEILING) / REFERENCE_TENSION).powf(q);
        (1.0 + q * mu * angle / load).powf(1.0 / q)
    }

    /// Where a belayer who starts their jump before the rope is taut has got
    /// to by the time it is: how far up, in m, and how fast, in m/s. The legs
    /// push until they are straight; after that the belayer is in the air.
    fn early_jump(&self) -> (f64, f64) {
        if self.belayer_mass.is_none() || self.jump_height <= 0.0 || self.jump_delay >= 0.0 {
            return (0.0, 0.0);
        }
        let early = -self.jump_delay;
        let push = (2.0 * self.g * self.jump_height).sqrt() / JUMP_PUSH_TIME;
        let pushing = early.min((2.0 * LEG_REACH / push).sqrt());
        let flying = early - pushing;
        let take_off = push * pushing;
        (
            0.5 * push * pushing * pushing + take_off * flying - 0.5 * self.g * flying * flying,
            take_off - self.g * flying,
        )
    }

    /// Friction coefficient at point `i` of the route: the carabiners', or
    /// the rock's where the rope lies on rock.
    /// Friction of the rope on rock that the engine finds for itself past
    /// an outline: [`LeadFall::wall_friction`], or the mean of what the fall
    /// says of the rock at points of its own, if it has any.
    fn rock_friction(&self) -> f64 {
        let told = self.rock.iter().flatten().count();
        if told == 0 {
            return self.wall_friction;
        }
        self.rock
            .iter()
            .flatten()
            .map(|rock| rock.friction)
            .sum::<f64>()
            / told as f64
    }

    fn friction_at(&self, i: usize) -> f64 {
        match self.rock.get(i) {
            Some(Some(rock)) => rock.friction,
            _ => self.friction,
        }
    }

    /// The largest tension ratio point `i` of the route holds toward the
    /// climber, where the rope turns through `angle` and its slacker side
    /// pulls with `tension` N.
    fn hold_ratio_at(&self, i: usize, angle: f64, tension: f64) -> f64 {
        match self.brakes.get(i) {
            Some(Some(brake)) => brake.toward_climber,
            _ => self.capstan_ratio_for(self.friction_at(i), angle, tension),
        }
    }

    /// Length of the quickdraw at point `i`; a point of rock has none.
    fn draw_length_at(&self, i: usize) -> f64 {
        match self.rock.get(i) {
            Some(Some(_)) => 0.0,
            _ => self
                .draw_lengths
                .get(i)
                .copied()
                .unwrap_or(self.draw_length),
        }
    }
}

/// A place where the loaded rope bends over the rock instead of running
/// through a carabiner: an edge, the rim of a dimple, the crown of a bulge.
/// It does not swing, and rope rubs on rock much harder than on aluminium.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rock {
    /// Friction coefficient μ between rope and rock, at a rope tension of
    /// [`REFERENCE_TENSION`]. It falls with the load as the carabiners' does.
    pub friction: f64,
    /// Direction out of the rock there. The rope only rubs while it presses
    /// against the rock; when the route moves so that it would lift off,
    /// the point costs nothing.
    pub out: Point,
}

/// A quickdraw that brakes the rope: a device in the rope's line that
/// holds it back harder than a carabiner does, such as the brake assistants
/// clipped to the first bolt for a light belayer.
///
/// It holds a ratio of tensions across itself that does not depend on the
/// load or on the angle the rope turns through there, and need not be the
/// same both ways.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Brake {
    /// How many times harder the rope must pull above it than below before
    /// it runs up through it, toward the climber, as it does in a fall. At
    /// least 1.
    pub toward_climber: f64,
    /// How many times harder it must pull below than above before it runs
    /// back down, toward the belayer. At least 1.
    pub toward_belayer: f64,
}

/// Arc cosine to within 0.00007 rad, from one square root (Abramowitz and
/// Stegun 4.4.45). The exact one is slow where there is no hardware for it,
/// as in WebAssembly, and it is wanted on every step.
fn quick_acos(x: f64) -> f64 {
    let a = x.abs().min(1.0);
    let positive =
        (1.0 - a).sqrt() * (1.570_728_8 + a * (-0.212_114_4 + a * (0.074_261_0 - a * 0.018_729_3)));
    if x >= 0.0 {
        positive
    } else {
        std::f64::consts::PI - positive
    }
}

/// [`LeadFall::capstan_ratio`] without the two powers it takes, which are
/// too slow to evaluate for every quickdraw on every step. Both are read off
/// tables instead: how far the coefficient has dropped at a given tension,
/// and the ratio that a given amount of friction builds up to.
struct Friction {
    plain: bool,
    /// `(tension / reference)^-q` for tensions from one step under the
    /// floor up in steps of `TENSION_STEP`. Beyond the table the coefficient stops falling.
    drop: Vec<f64>,
    /// `(1 + x)^(1/q)` for `x` from one step under zero in steps of `x_step`.
    build_up: Vec<f64>,
    /// The exponent over the step of that table.
    per_step: f64,
}

const TENSION_STEP: f64 = 10.0;
const TABLE: usize = 1200;

/// A table read at `position`, counted in steps from its second entry and
/// kept within its [`TABLE`] steps: on the curve through the two entries
/// before and the two after (Catmull and Rom's), which follows a bent
/// function a hundred times closer than straight lines between entries do.
fn smooth(table: &[f64], position: f64) -> f64 {
    let position = position.clamp(0.0, (TABLE - 1) as f64);
    let i = position as usize;
    let t = position - i as f64;
    let (a, b, c, d) = (table[i], table[i + 1], table[i + 2], table[i + 3]);
    b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a)))
}

impl Friction {
    fn new(fall: &LeadFall, bends: usize) -> Friction {
        // The tables reach as far as the roughest thing the rope runs over,
        // `bends` times at one point.
        let q = fall.friction_load_exponent;
        let roughest = if fall.wall_profile.is_empty() {
            fall.friction
        } else {
            // Rope on a long stretch of rock, see [`ROCK_ROUNDING`].
            fall.friction
                .max(fall.rock_friction() * (ROCK_ROUNDING_MOST / ROCK_ROUNDING).powf(q.max(0.0)))
        };
        let mu = (0..fall.draws.len())
            .map(|i| fall.friction_at(i))
            .fold(roughest, f64::max);
        let plain = q == 0.0 || mu == 0.0;
        // Each table has an entry before its first and two after its last,
        // for the curve that is laid through four of them ([`smooth`]).
        let tension = |i: usize| TENSION_FLOOR + (i as f64 - 1.0) * TENSION_STEP;
        // The most friction a full turn can amount to, at the floor.
        let x_step = (q
            * mu
            * std::f64::consts::PI
            * (REFERENCE_TENSION / TENSION_FLOOR).powf(q)
            * bends as f64)
            .max(1e-9)
            / (TABLE - 1) as f64;
        Friction {
            plain,
            drop: (0..TABLE + 3)
                .map(|i| (tension(i) / REFERENCE_TENSION).powf(-q))
                .collect(),
            build_up: if plain {
                Vec::new()
            } else {
                (0..TABLE + 3)
                    .map(|i| (1.0 + (i as f64 - 1.0) * x_step).powf(1.0 / q))
                    .collect()
            },
            per_step: q / x_step,
        }
    }

    fn ratio(&self, mu: f64, angle: f64, tension: f64) -> f64 {
        if self.plain {
            return (mu * angle).exp();
        }
        let drop = smooth(&self.drop, (tension - TENSION_FLOOR) / TENSION_STEP);
        smooth(&self.build_up, self.per_step * mu * angle * drop)
    }
}

type V3 = [f64; 3];
const DOWN: V3 = [0.0, -1.0, 0.0];

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn norm(a: V3) -> f64 {
    dot(a, a).sqrt()
}

/// `a + k b`.
fn along(a: V3, b: V3, k: f64) -> V3 {
    [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]
}

/// Why a [`LeadFall`] cannot be simulated.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SetupError(String);

impl fmt::Display for SetupError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for SetupError {}

/// What a point of the route does to the rope that runs through or over it:
/// how many times harder the rope must pull on one side than on the other
/// before it slides, each way.
///
/// Every point the rope touches has one. A quickdraw that holds the rope in
/// a way of its own (one that brakes it harder toward the climber than
/// toward the belayer, say) is one more kind here: the rope solver takes
/// what each contact holds each way ([`Chain::set_hold`]), and nothing else
/// in the engine needs to know what kind of thing holds it.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Grip {
    /// Rope over a round edge, a carabiner or rock: the capstan law, with a
    /// coefficient that falls as the load rises ([`Friction`]). The same
    /// both ways.
    Capstan { mu: f64 },
    /// A [`Brake`]: the logarithms of the two ratios it holds.
    Brake {
        toward_climber: f64,
        toward_belayer: f64,
    },
}

impl Grip {
    /// The logarithms of the largest tension ratios this holds, for rope
    /// that would slide toward the climber and toward the belayer, where
    /// the rope turns through `angle` and its slacker side pulls with
    /// `slacker` N.
    fn holds(self, friction: &Friction, angle: f64, slacker: f64) -> (f64, f64) {
        match self {
            Grip::Capstan { mu } => {
                let hold = friction.ratio(mu, angle, slacker).max(1.0).ln();
                (hold, hold)
            }
            Grip::Brake {
                toward_climber,
                toward_belayer,
            } => (toward_climber, toward_belayer),
        }
    }
}

/// The route as the rope runs it: the rope's way ([`Path`]), and what each
/// point the fall was given is to it.
struct Route {
    belay: V3,
    /// Horizontal unit vector (x, z) from the belay toward the first bolt.
    heading: (f64, f64),
    /// The rope's way, from the belayer through the carabiners and over the
    /// rock to the climber.
    path: Path,
    /// For every point the fall was given: which quickdraw of the path it
    /// is. `None` for rock the caller found past an outline: there the path
    /// finds the rock the rope lies on for itself, as the fall goes on.
    draw_of: Vec<Option<usize>>,
    /// The last point the fall was given that is a quickdraw.
    last_draw: Option<usize>,
    /// For every quickdraw of the path: how its carabiner holds the rope
    /// (or the rock does, at a point of rock given without an outline), and
    /// the direction out of that rock.
    grips: Vec<Grip>,
    out_of_rock: Vec<Option<V3>>,
    /// How rock that the path finds holds the rope: its coefficient on a
    /// sharp edge, and the exponent by which more rock under the rope
    /// raises it ([`ROCK_ROUNDING`]).
    rock_friction: f64,
    rock_exponent: f64,
    /// Length of the first quickdraw's sling, if there is a quickdraw.
    first_sling: Option<f64>,
    /// Height of the climber when the fall starts.
    start_height: f64,
    /// Unstretched rope between belay device and climber, in m.
    rope_out: f64,
    /// Drop of the climber before the rope comes taut, in m.
    free_fall: f64,
    /// Where the belayer's end of the rope and the climber's are as the rope
    /// comes taut.
    belayer: V3,
    climber: V3,
    /// A swinging climber as the rope comes taut.
    taut: Option<Taut>,
    /// The rock as an outline, if one is given.
    face: Option<Face>,
    /// How far out from the foot of the wall a climber who swings starts.
    start_out: Option<f64>,
    /// Past an outline, the swinging climber's free fall.
    flight: Option<Flight>,
    /// Room for what the path reports of its spans, and for what the rope
    /// pulls with in each.
    splices: Vec<Splice>,
    pulls: Vec<f64>,
}

/// A swinging climber as the rope comes taut: how far out from the foot of
/// the wall they are, in m, and their speed outward and downward, in m/s.
#[derive(Debug, Clone, Copy)]
struct Taut {
    x: f64,
    out_speed: f64,
    down_speed: f64,
}

impl Route {
    fn new(fall: &LeadFall) -> Result<Route, SetupError> {
        let err = |msg: &str| Err(SetupError(msg.to_string()));
        let positive = |x: f64| x.is_finite() && x > 0.0;
        let not_negative = |x: f64| x.is_finite() && x >= 0.0;

        if !positive(fall.climber_mass) {
            return err("the climber's mass must be positive");
        }
        let rope = &fall.rope;
        if ![rope.ea1, rope.ea3, rope.eta].iter().all(|x| x.is_finite()) {
            return err("the rope's figures must be numbers");
        }
        if !positive(fall.g) {
            return err("gravity must be positive");
        }
        if !not_negative(fall.friction) {
            return err("the friction coefficient cannot be negative");
        }
        if !(0.0..1.0).contains(&fall.friction_load_exponent) {
            return err("the friction's load exponent must be at least 0 and below 1");
        }
        if !not_negative(fall.draw_length) || fall.draw_lengths.iter().any(|&l| !not_negative(l)) {
            return err("the length of the quickdraws cannot be negative");
        }
        if !fall.draw_lengths.is_empty() && fall.draw_lengths.len() != fall.draws.len() {
            return err("there must be one quickdraw length for every quickdraw, or none");
        }
        if !fall.brakes.is_empty() {
            if fall.brakes.len() != fall.draws.len() {
                return err(
                    "there must be one entry about a brake for every point of the route, or none",
                );
            }
            for (i, brake) in fall.brakes.iter().enumerate() {
                let Some(brake) = brake else { continue };
                if !(brake.toward_climber >= 1.0 && brake.toward_belayer >= 1.0)
                    || !(brake.toward_climber.is_finite() && brake.toward_belayer.is_finite())
                {
                    return err("a brake holds the rope back by a factor of at least 1 each way");
                }
                if fall.rock.get(i).copied().flatten().is_some() {
                    return err("a point of rock cannot be a brake");
                }
            }
        }
        if !fall.rock.is_empty() {
            if fall.rock.len() != fall.draws.len() {
                return err(
                    "there must be one entry about the rock for every point of the route, or none",
                );
            }
            if fall.rock.iter().all(Option::is_some) {
                return err("a route needs at least one quickdraw");
            }
            for rock in fall.rock.iter().flatten() {
                let out = [rock.out.x, rock.out.y, rock.out.z];
                if !not_negative(rock.friction) || !positive(norm(out)) {
                    return err("rock needs a friction coefficient that is not negative and a direction out of it");
                }
            }
            // Only the outline keeps a belayer or climber off rock they
            // move toward.
            if fall.wall_profile.is_empty() {
                if fall.belayer_mass.is_some() && fall.rock[0].is_some() {
                    return err("rock below the first quickdraw needs the wall's outline when the belayer can move");
                }
                if fall.climber_swing.is_some() && fall.rock.last().is_some_and(Option::is_some) {
                    return err("rock beyond the last quickdraw needs the wall's outline when the climber swings");
                }
            }
        }
        if !not_negative(fall.height_above_last_draw) || !not_negative(fall.slack) {
            return err("height above the last quickdraw and slack cannot be negative");
        }
        if let Some(swing) = fall.climber_swing {
            if !not_negative(swing.standoff) || !not_negative(swing.push_off) {
                return err(
                    "the climber's distance from the rock and their push-off cannot be negative",
                );
            }
            if fall.draws.is_empty() {
                return err("the climber needs a quickdraw to swing from");
            }
            if !not_negative(fall.climber_rock_friction) {
                return err("the friction between climber and rock cannot be negative");
            }
            if fall.wall_overhang.is_some_and(|tilt| tilt < 0.0) {
                return err(
                    "on a slab the climber slides down the rock: give the rock as an outline",
                );
            }
        }
        if !positive(fall.height_above_last_draw + fall.slack) {
            return err("the climber is at the last quickdraw, so there is nothing to fall on");
        }
        if fall.belayer_mass.is_some_and(|m| !positive(m)) {
            return err("the belayer's mass must be positive");
        }
        if fall.belayer_tether.is_some_and(|t| !not_negative(t)) {
            return err("the belayer's tether cannot be negative");
        }
        if !not_negative(fall.ground_friction) {
            return err("the friction between shoes and ground cannot be negative");
        }
        if ![
            fall.jump_height,
            fall.jump_delay,
            fall.sit_depth,
            fall.belayer_head_start,
            fall.belayer_drop,
            fall.belayer_fall_speed,
            fall.ledge_height,
            fall.belayer_start_speed,
            fall.belayer_step_back,
        ]
        .iter()
        .all(|x| x.is_finite())
        {
            return err("the catch must be given in numbers");
        }
        if !not_negative(fall.jump_height) || fall.jump_delay < -JUMP_PUSH_TIME {
            return Err(SetupError(format!("the jump height cannot be negative, and the push-off cannot start more than {JUMP_PUSH_TIME} s before the rope comes taut")));
        }
        if !not_negative(fall.sit_depth)
            || !not_negative(fall.belayer_head_start)
            || !not_negative(fall.belayer_drop)
            || !not_negative(fall.belayer_fall_speed)
            || !not_negative(fall.ledge_height)
        {
            return err("the sit depth, the belayer's head start and drop and the ledge height cannot be negative");
        }
        if !not_negative(fall.belayer_step_back) {
            return err("the belayer's step back cannot be negative");
        }
        if fall.device_slip_force.is_some_and(|f| !positive(f)) {
            return err("the belay device's slip force must be positive");
        }
        if fall
            .wall_overhang
            .is_some_and(|tilt| tilt.is_nan() || tilt.abs() >= MAX_OVERHANG)
        {
            let most = MAX_OVERHANG.to_degrees();
            return Err(SetupError(format!(
                "the wall's overhang must be between -{most:.0} and {most:.0} degrees"
            )));
        }
        let face = if fall.wall_profile.is_empty() {
            None
        } else {
            if fall.wall_overhang.is_some() {
                return err("the wall is given both as an overhang and as an outline");
            }
            let points: Vec<[f64; 2]> = fall.wall_profile.iter().map(|p| [p.x, p.y]).collect();
            Some(Face::new(&points).map_err(SetupError)?)
        };
        if [fall.climber_body, fall.belayer_body]
            .iter()
            .flatten()
            .any(|body| !positive(body.stiffness) || !not_negative(body.damping))
        {
            return err("a body's stiffness must be positive and its damping cannot be negative");
        }
        if fall
            .belayer_mass
            .is_some_and(|m| fall.climber_mass >= MAX_MASS_RATIO * m)
        {
            return err("the climber is twice as heavy as the belayer or more");
        }
        if fall.belayer_mass.is_some() && fall.draws.is_empty() {
            return err("a belayer who can move needs at least one quickdraw above them");
        }

        let belay = [fall.belay.x, fall.belay.y, fall.belay.z];
        let bolts: Vec<V3> = fall.draws.iter().map(|p| [p.x, p.y, p.z]).collect();
        if belay
            .iter()
            .chain(bolts.iter().flatten())
            .any(|v| !v.is_finite())
        {
            return err("every point of the route and the belay needs a position in numbers");
        }
        let mut from = belay;
        for &bolt in &bolts {
            if !positive(norm(sub(bolt, from))) {
                return err("two neighbouring points of the route coincide");
            }
            from = bolt;
        }
        let draws = bolts.len();
        let rock_given = |i: usize| fall.rock.get(i).copied().flatten();
        // The rock the rope and the quickdraws are kept out of: the outline,
        // or the plane of a wall given by its overhang, which is an outline
        // of one straight section.
        let outline = match (&face, fall.wall_overhang) {
            (Some(_), _) => {
                let points: Vec<[f64; 2]> = fall.wall_profile.iter().map(|p| [p.x, p.y]).collect();
                Some(Outline::new(&points))
            }
            (None, Some(tilt)) => Some(Outline::new(&[[0.0, 0.0], [tilt.tan(), 1.0]])),
            (None, None) => None,
        };
        // Past an outline the path finds the rock the rope lies on, and
        // points of rock the caller found are left out. Without one (a
        // plane has no edge to lie on) they are points the rope is held at,
        // as a bolt without a sling is.
        let mut draw_of = vec![None; draws];
        let (mut path_bolts, mut slings) = (Vec::new(), Vec::new());
        let (mut grips, mut out_of_rock) = (Vec::new(), Vec::new());
        for i in 0..draws {
            let rock = rock_given(i);
            if rock.is_some() && face.is_some() {
                continue;
            }
            draw_of[i] = Some(path_bolts.len());
            path_bolts.push(bolts[i]);
            slings.push(fall.draw_length_at(i));
            grips.push(match fall.brakes.get(i).copied().flatten() {
                Some(brake) => Grip::Brake {
                    toward_climber: brake.toward_climber.ln(),
                    toward_belayer: brake.toward_belayer.ln(),
                },
                None => Grip::Capstan {
                    mu: fall.friction_at(i),
                },
            });
            out_of_rock.push(rock.map(|rock| {
                let out = [rock.out.x, rock.out.y, rock.out.z];
                along([0.0; 3], out, 1.0 / norm(out))
            }));
        }
        // The belayer moves toward the first quickdraw's bolt, also where the
        // rope lies on rock below it.
        let first_draw = (0..draws).find(|&i| rock_given(i).is_none());
        let last_draw = (0..draws).rev().find(|&i| rock_given(i).is_none());
        let heading = match first_draw.map(|i| bolts[i]) {
            Some(first) => {
                let (dx, dz) = (first[0] - belay[0], first[2] - belay[2]);
                let reach = hyp(dx, dz);
                if reach > 0.0 {
                    (dx / reach, dz / reach)
                } else {
                    (0.0, 0.0)
                }
            }
            None => (0.0, 0.0),
        };
        // A belayer who can move pushes a first carabiner on a sling ahead.
        let pushes = fall.belayer_mass.is_some() && slings.first().is_some_and(|&l| l > 0.0);
        let n = path_bolts.len();
        let mut path = Path::new(
            outline,
            &path_bolts,
            &slings,
            if pushes { PUSH_AHEAD } else { 0.0 },
        );

        // The rope that is out: along the taut way through the quickdraws
        // as they hang loaded, on to the climber, and the slack. On a route
        // that wanders, rope drag has pulled the quickdraws into line long
        // before anyone falls. The last one hangs as if the rope left it
        // straight down.
        let start_height =
            last_draw.map_or(belay[1], |i| bolts[i][1]) + fall.height_above_last_draw;
        let mut under = match n {
            0 => belay,
            _ => along(path_bolts[n - 1], DOWN, slings[n - 1] + HANGS_UNDER),
        };
        // The rope is counted from the last quickdraw: rock beyond it that
        // the fall names takes its share once the climber is below it.
        let last = last_draw.and_then(|i| draw_of[i]);
        let to_last = |path: &Path| {
            last.map_or(0.0, |draw| {
                path.lengths()[..path.place(draw)].iter().sum::<f64>()
            })
        };
        let mut pulls = Vec::new();
        let mut settle = |path: &mut Path, belayer: V3, under: V3| {
            pulls.clear();
            pulls.resize(path.spans(), WAY_PULL);
            path.settle(belayer, under, &pulls);
        };
        // Straight down from where the last carabiner hangs, which is found
        // by hanging it: twice over is as good as there.
        for _ in 0..if n > 0 { 3 } else { 0 } {
            settle(&mut path, belay, under);
            under = along(path.carabiner(n - 1), DOWN, HANGS_UNDER);
        }
        let top = last.map_or(belay, |draw| path.carabiner(draw));
        let beyond = if n == 0 { belay } else { path.carabiner(n - 1) };
        let standing = to_last(&path);
        let start_out = fall.climber_swing.and_then(|swing| {
            Some(match (&face, fall.wall_overhang) {
                (Some(face), _) => face.start_out(start_height, swing.standoff)?,
                (None, Some(tilt)) => start_height * tilt.tan() + swing.standoff,
                (None, None) => bolts[draws - 1][0] + swing.standoff,
            })
        });
        // A climber who falls plumb is straight above where the rope ends
        // up running to them from.
        let start = [start_out.unwrap_or(beyond[0]), start_height, beyond[2]];
        let above = match start_out {
            Some(_) => path.way_between(top, start),
            None => start_height - top[1],
        };
        let rope_out = standing + above + fall.slack;
        // A belayer who has run out from the wall, has dropped or has started
        // to jump is elsewhere as the rope comes taut, and has taken rope in
        // or given some.
        let (head_start, drop) = if fall.belayer_mass.is_some() {
            (fall.belayer_head_start, fall.belayer_drop)
        } else {
            (0.0, 0.0)
        };
        let (risen, _) = fall.early_jump();
        let belayer = [
            belay[0] - heading.0 * head_start,
            belay[1] - drop + risen,
            belay[2] - heading.1 * head_start,
        ];
        if n > 0 && belayer != belay {
            settle(&mut path, belayer, under);
            let taken_in = to_last(&path) - standing;
            if taken_in > 0.0 && rope_out - to_last(&path) < 0.05 {
                return err("the fall is too short for this catch: the belayer takes in more rope than the climber falls");
            }
        }
        if !(rope_out.is_finite() && rope_out - standing > 0.0) {
            return err("the climber is at the last quickdraw, so there is nothing to fall on");
        }

        let mut route = Route {
            belay,
            heading,
            path,
            draw_of,
            last_draw,
            grips,
            out_of_rock,
            rock_friction: fall.rock_friction(),
            rock_exponent: fall.friction_load_exponent,
            first_sling: slings.first().copied(),
            start_height,
            rope_out,
            free_fall: 0.0,
            belayer,
            climber: start,
            taut: None,
            face,
            start_out,
            flight: None,
            splices: Vec::new(),
            pulls: Vec::new(),
        };

        // The fall until the rope comes taut: until the rope's way from the
        // belayer to the climber is as long as the rope.
        let z = start[2];
        let swing = fall.climber_swing.filter(|_| start_out.is_some());
        let past_rock = swing.and_then(|swing| Some((swing, route.face.take()?)));
        if let Some((swing, face)) = past_rock {
            // Past an outline the flight can meet rock and ledges.
            let flight = fly(
                &face,
                [start[0], start_height],
                swing,
                fall.climber_rock_friction,
                fall.g,
                |x, y| route.rope_to([x, y, z]),
            );
            route.face = Some(face);
            let flight = flight?;
            route.free_fall = flight.drop;
            route.taut = Some(flight.taut);
            route.climber = [flight.taut.x, start_height - flight.drop, z];
            route.flight = Some(flight);
        } else {
            // Out at the push-off's speed, if there is one, and down under
            // gravity. The rope is taut the first time its way is as long
            // as it is once they have passed the height of the point it
            // runs to them from.
            let push_off = swing.map_or(0.0, |swing| swing.push_off);
            let at = |t: f64| {
                [
                    start[0] + push_off * t,
                    start_height - 0.5 * fall.g * t * t,
                    z,
                ]
            };
            let level = (2.0 * (start_height - beyond[1]).max(0.0) / fall.g).sqrt();
            let (mut early, mut late) = (level, level);
            while route.rope_to(at(late)).left > 0.0 {
                early = late;
                late += FLIGHT_SEARCH;
                if late > LONGEST_FLIGHT {
                    return err("the climber never comes onto the rope");
                }
            }
            let (_, late) = bisect(early, late, TIME_BISECTIONS, |t| {
                route.rope_to(at(t)).left <= 0.0
            });
            route.climber = at(late);
            route.free_fall = 0.5 * fall.g * late * late;
            if swing.is_some() {
                route.taut = Some(Taut {
                    x: route.climber[0],
                    out_speed: push_off,
                    down_speed: fall.g * late,
                });
            }
        }
        // The rope's way as the rope comes taut.
        route.rope_to(route.climber);
        if !(route.free_fall.is_finite() && route.free_fall > 0.0) {
            return err("the climber is at the last quickdraw, so there is nothing to fall on");
        }
        Ok(route)
    }

    /// Work out the rope's way with its ends at `belayer` and `climber`.
    ///
    /// The carabiners go where a taut rope that pulls the same all along
    /// holds them: on the shortest way the slings and the rock leave it.
    /// So the way follows from where the rope's ends are and from nothing
    /// else, whatever the rope's tension at the moment. Two things are left
    /// out by that. A slack rope lets the quickdraws hang; here they stay
    /// where the taut rope had them, as they are again when it next pulls.
    /// And the tension differs from span to span by what the carabiners
    /// hold, which leans a quickdraw toward the side the rope slides to, by
    /// the friction angle (some 10° for a carabiner). To take that from the
    /// tensions of the step before does not work: a sling gives a little
    /// under its load, the rope answers a span's change of length within one
    /// step with a force, and the two together swing the carabiners back and
    /// forth without end, the harder the shorter the step.
    fn settle(&mut self, belayer: V3, climber: V3) {
        self.pulls.clear();
        self.pulls.resize(self.path.spans(), WAY_PULL);
        self.path.settle(belayer, climber, &self.pulls);
    }

    /// The rope with the belayer's end where it is as the rope comes taut
    /// and the climber's at `climber`.
    fn rope_to(&mut self, climber: V3) -> RopeTo {
        self.settle(self.belayer, climber);
        let points = self.path.points();
        let (stays, swing) = self.path.last_stays();
        RopeTo {
            left: self.rope_out - self.path.lengths().iter().sum::<f64>(),
            top: points[points.len() - 2],
            stays,
            swing,
        }
    }

    /// Let the rope's way follow its two ends, and the rope's spans the way:
    /// their number, as the rope comes to lie on rock or lifts off it, and
    /// their lengths.
    fn follow(&mut self, belayer: V3, climber: V3, rope: &mut Chain) {
        self.settle(belayer, climber);
        self.path.take_splices(&mut self.splices);
        for splice in &self.splices {
            match *splice {
                Splice::Split { span, fraction } => rope.split(span, fraction),
                Splice::Join { contact } => rope.join(contact),
            }
        }
        for (i, &length) in self.path.lengths().iter().enumerate() {
            rope.set_length(i, length);
        }
    }

    /// Tell the rope what every contact holds: by what the rope runs over
    /// there, by the angle it turns through, and by the load on it.
    fn set_holds(&self, rope: &mut Chain, friction: &Friction) {
        let (contacts, cosines) = (self.path.contacts(), self.path.cosines());
        // The row of edges the rope is on, up to which contact, and what
        // the rock holds there.
        let (mut row_ends, mut on_rock) = (0, 0.0);
        for (j, contact) in contacts.iter().enumerate() {
            let grip = match *contact {
                Contact::Carabiner(draw) if self.lifts_off(draw) => {
                    rope.set_hold(j + 1, 0.0, 0.0);
                    continue;
                }
                Contact::Carabiner(draw) => self.grips[draw],
                Contact::Rock(_) => {
                    if j >= row_ends {
                        let last = self.row_end(j);
                        (row_ends, on_rock) = (last + 1, self.row_friction(j, last).0);
                    }
                    Grip::Capstan { mu: on_rock }
                }
            };
            let tensions = rope.tensions();
            let slacker = tensions[j].min(tensions[j + 1]);
            let (toward_climber, toward_belayer) =
                grip.holds(friction, quick_acos(cosines[j]), slacker);
            rope.set_hold(j + 1, toward_climber, toward_belayer);
        }
    }

    /// Whether the rope lifts off the point of rock that quickdraw `draw` of
    /// the path stands for: it turns away from the rock there, not around
    /// it. Then the rock costs it nothing.
    fn lifts_off(&self, draw: usize) -> bool {
        let Some(out) = self.out_of_rock[draw] else {
            return false;
        };
        let points = self.path.points();
        let at = self.path.place(draw);
        let (incoming, outgoing) = (
            toward(points[at - 1], points[at]),
            toward(points[at], points[at + 1]),
        );
        dot(sub(outgoing, incoming), out) >= 0.0
    }

    /// The angle the rope turns through at point `i` of the fall, in
    /// radians: nothing where the path leaves the point out, or where the
    /// rope lifts off a point of rock.
    fn turn_angle(&self, i: usize) -> f64 {
        match self.draw_of[i] {
            Some(draw) if !self.lifts_off(draw) => {
                quick_acos(self.path.cosines()[self.path.place(draw) - 1])
            }
            _ => 0.0,
        }
    }

    /// The rock the path has the rope lying on, from the belayer's end.
    /// The rock under the rope between contact `j` of its way and the next,
    /// in m, if both are edges of the outline with rock under the rope all
    /// the way from one to the other: every point of the outline between
    /// them lies less than [`ROCK_NEAR`] below the rope. Such edges are one
    /// row, one place where the rope lies on the rock. A section of the
    /// outline counts as much as the less of its two ends does.
    fn rock_between(&self, j: usize) -> Option<f64> {
        let (contacts, points) = (self.path.contacts(), self.path.points());
        let (&Contact::Rock(from), &Contact::Rock(to)) = (contacts.get(j)?, contacts.get(j + 1)?)
        else {
            return None;
        };
        let rock = self.path.outline()?;
        if from == to {
            return None;
        }
        let (at, far) = (points[j + 1], points[j + 2]);
        let along = [far[0] - at[0], far[1] - at[1]];
        let length = hyp(along[0], along[1]);
        if length < 1e-9 {
            return Some(0.0);
        }
        // A rope that crosses the wall at a slant lies on more of it.
        let slant = norm(sub(far, at)) / length;
        let (mut total, mut touching, mut here, mut i) = (0.0, 1.0_f64, rock.corner(from), from);
        while i != to {
            i = if to > from { i + 1 } else { i - 1 };
            let p = rock.corner(i);
            let near = if i == to {
                1.0
            } else {
                let below = (along[0] * (p[1] - at[1]) - along[1] * (p[0] - at[0])).abs() / length;
                1.0 - below / ROCK_NEAR
            };
            if near <= 0.0 {
                return None;
            }
            total += touching.min(near) * slant * hyp(p[0] - here[0], p[1] - here[1]);
            (touching, here) = (near, p);
        }
        Some(total)
    }

    /// The last contact of the row of edges of the outline that starts at
    /// contact `j` of the rope's way ([`Route::rock_between`]).
    fn row_end(&self, j: usize) -> usize {
        let mut k = j;
        while self.rock_between(k).is_some() {
            k += 1;
        }
        k
    }

    /// What the rock holds the rope with on the row of edges from contact
    /// `j` to contact `k` of the rope's way, see [`ROCK_ROUNDING`]: the
    /// friction coefficient, and the length of rope on rock there, in m.
    fn row_friction(&self, j: usize, k: usize) -> (f64, f64) {
        let (contacts, points, cosines) = (
            self.path.contacts(),
            self.path.points(),
            self.path.cosines(),
        );
        let turn: f64 = (j..=k).map(|c| quick_acos(cosines[c])).sum();
        let mut way: f64 = (j..k).filter_map(|c| self.rock_between(c)).sum();
        if let Some(rock) = self.path.outline() {
            let corner = |c: usize| match contacts[c] {
                Contact::Rock(corner) => corner as isize,
                Contact::Carabiner(_) => 0,
            };
            // The rock beside the row, under the strand that comes to it
            // and the one that leaves it: on from its ends, or either way
            // from a single edge.
            let (first, last) = (corner(j), corner(k));
            let (back, on): (&[isize], &[isize]) = if j == k {
                (&[-1, 1], &[-1, 1])
            } else {
                (
                    &[(first - corner(j + 1)).signum()],
                    &[(last - corner(k - 1)).signum()],
                )
            };
            let under = |at: V3, far: V3, edge: isize, steps: &[isize]| {
                steps
                    .iter()
                    .map(|&step| rock_under(rock, at, far, edge, step))
                    .fold(0.0, f64::max)
            };
            way += under(points[j + 1], points[j], first, back)
                + under(points[k + 1], points[k + 2], last, on);
        }
        let length = ROCK_ROUNDING * turn + way;
        let radius = if turn > 0.0 {
            (length / turn).clamp(ROCK_ROUNDING, ROCK_ROUNDING_MOST)
        } else {
            ROCK_ROUNDING
        };
        (
            self.rock_friction * (radius / ROCK_ROUNDING).powf(self.rock_exponent),
            length,
        )
    }

    /// The lowest-numbered edge of the outline among contacts `j` to `k`
    /// of the rope's way: the name of that row of edges.
    fn row_name(&self, j: usize, k: usize) -> usize {
        self.path.contacts()[j..=k]
            .iter()
            .filter_map(|contact| match *contact {
                Contact::Rock(corner) => Some(corner),
                Contact::Carabiner(_) => None,
            })
            .min()
            .unwrap_or(0)
    }

    /// The point of the fall, among those that are quickdraws, that the
    /// rope reaches next after contact `j` of its way; the number of points
    /// if it reaches the climber next.
    fn point_after(&self, j: usize) -> usize {
        (0..self.draw_of.len())
            .find(|&i| self.draw_of[i].is_some_and(|draw| self.path.place(draw) > j + 1))
            .unwrap_or(self.draw_of.len())
    }

    /// The rope's way as it is now, for [`Outcome::way_samples`]: two
    /// numbers for every contact from the belayer's end. Returns how many
    /// contacts there are.
    fn way(&self, into: &mut Vec<f64>) -> usize {
        let (contacts, points) = (self.path.contacts(), self.path.points());
        for (j, contact) in contacts.iter().enumerate() {
            let what = match *contact {
                Contact::Carabiner(draw) => self
                    .draw_of
                    .iter()
                    .position(|&of| of == Some(draw))
                    .map_or(0.0, |point| point as f64),
                Contact::Rock(corner) => -1.0 - corner as f64,
            };
            into.extend([what, points[j + 1][2]]);
        }
        contacts.len()
    }

    /// How hard the rope presses on the rock it lies on, with these
    /// tensions in its spans: every edge's largest so far is kept in
    /// `peaks`. The edges of a row ([`Route::rock_between`]) are one place,
    /// pressed on by the rope that comes to the first and the rope that
    /// leaves the last.
    fn press_on_rock(&self, tensions: &[f64], peaks: &mut Vec<RockLoad>) {
        let (contacts, points) = (self.path.contacts(), self.path.points());
        let mut j = 0;
        while j < contacts.len() {
            let Contact::Rock(_) = contacts[j] else {
                j += 1;
                continue;
            };
            let k = self.row_end(j);
            let place = self.row_name(j, k);
            let (a, b) = (tensions[j], tensions[k + 1]);
            let cosine = dot(
                toward(points[j], points[j + 1]),
                toward(points[k + 1], points[k + 2]),
            );
            let load = (a * a + b * b - 2.0 * a * b * cosine).max(0.0).sqrt();
            for c in j..=k {
                let Contact::Rock(corner) = contacts[c] else {
                    continue;
                };
                // The rope can lie on one edge twice, on its way up and
                // again on its way down to a climber who hangs below it.
                let before = self.point_after(c);
                let known = peaks
                    .iter()
                    .position(|peak| peak.corner == corner && peak.before == before);
                if load <= known.map_or(0.0, |at| peaks[at].peak_load) {
                    continue;
                }
                let at = points[c + 1];
                let now = RockLoad {
                    corner,
                    at: Point::at(at[0], at[1], at[2]),
                    before,
                    place,
                    peak_load: load,
                    turn_angle: quick_acos(cosine),
                };
                match known {
                    Some(at) => peaks[at] = now,
                    None => peaks.push(now),
                }
            }
            j = k + 1;
        }
    }

    fn rock_contacts(&self, fall: &LeadFall) -> Vec<RockContact> {
        let (points, cosines) = (self.path.points(), self.path.cosines());
        let mut found = Vec::new();
        let (mut row_ends, mut place, mut friction, mut length) = (0, 0, 0.0, 0.0);
        for (j, contact) in self.path.contacts().iter().enumerate() {
            let &Contact::Rock(corner) = contact else {
                continue;
            };
            if j >= row_ends {
                let last = self.row_end(j);
                (row_ends, place) = (last + 1, self.row_name(j, last));
                (friction, length) = self.row_friction(j, last);
            }
            let at = points[j + 1];
            let turn_angle = quick_acos(cosines[j]);
            found.push(RockContact {
                corner,
                at: Point::at(at[0], at[1], at[2]),
                before: self.point_after(j),
                place,
                turn_angle,
                friction,
                length,
                hold_ratio: fall.capstan_ratio_for(friction, turn_angle, REFERENCE_TENSION),
            });
        }
        found
    }

    /// Where the belayer's end of the rope is when they have moved `along`
    /// the ground and `up`.
    fn belayer_at(&self, along: f64, up: f64) -> V3 {
        let (hx, hz) = self.heading;
        [
            self.belay[0] + hx * along,
            self.belay[1] + up,
            self.belay[2] + hz * along,
        ]
    }

    /// Where the rope from the belayer runs straight to, seen from where
    /// they started: how far along the ground toward the first bolt, and
    /// how far up.
    fn belay_point(&self) -> (f64, f64) {
        let to = self.path.points()[1];
        (
            (to[0] - self.belay[0]) * self.heading.0 + (to[2] - self.belay[2]) * self.heading.1,
            to[1] - self.belay[1],
        )
    }

    /// How far to the side of the belayer's way along the ground that point
    /// is: a first carabiner that a rope running on sideways has swung out.
    fn belay_point_aside(&self) -> f64 {
        let to = self.path.points()[1];
        (to[2] - self.belay[2]) * self.heading.0 - (to[0] - self.belay[0]) * self.heading.1
    }

    /// Whether the rope from the belayer runs to rock before it runs to a
    /// carabiner.
    fn to_rock(&self) -> bool {
        match self.path.contacts().first() {
            Some(Contact::Rock(_)) => true,
            Some(&Contact::Carabiner(draw)) => self.out_of_rock[draw].is_some(),
            None => false,
        }
    }

    /// The direction from the climber's end of the rope to the point the
    /// rope runs to them from: the last carabiner, or rock beyond it.
    fn to_top(&self) -> V3 {
        let points = self.path.points();
        let way = toward(points[points.len() - 1], points[points.len() - 2]);
        if way == [0.0; 3] {
            [0.0, 1.0, 0.0]
        } else {
            way
        }
    }

    /// Where the rope runs at point `i` of the fall: through the carabiner
    /// of a quickdraw, or over rock where the caller said.
    fn point(&self, fall: &LeadFall, i: usize) -> V3 {
        match self.draw_of[i] {
            Some(draw) => self.path.carabiner(draw),
            None => [fall.draws[i].x, fall.draws[i].y, fall.draws[i].z],
        }
    }

    /// The square of the load on point `i` of the fall, in N²: the two rope
    /// tensions there pull on it at the angle the rope turns through. Zero
    /// for a point the path leaves out.
    ///
    /// Carabiners that the rope has pushed into each other hold it
    /// together: the rope may bend over one whose sling hangs slack, which
    /// rests on the next. What the rope puts on all of them is shared out
    /// by how far each one's sling is stretched, so a slack sling holds
    /// nothing and the bolt that takes the load is the one it is told of.
    fn load_squared(&self, i: usize, tensions: &[f64]) -> f64 {
        let Some(draw) = self.draw_of[i] else {
            return 0.0;
        };
        let draws = self.draw_of.iter().flatten().count();
        let (mut first, mut last) = (draw, draw);
        while first > 0 && self.path.pressed_together(first - 1) {
            first -= 1;
        }
        while last + 1 < draws && self.path.pressed_together(last) {
            last += 1;
        }
        let (from, to) = (self.path.place(first), self.path.place(last));
        let whole: f64 = (first..=last).map(|k| self.path.sling_stretch(k)).sum();
        if first == last || to - from != last - first || whole <= 0.0 {
            let at = self.path.place(draw);
            let (a, b) = (tensions[at - 1], tensions[at]);
            return a * a + b * b - 2.0 * a * b * self.path.cosines()[at - 1];
        }
        let points = self.path.points();
        let (a, b) = (tensions[from - 1], tensions[to]);
        let cosine = dot(
            toward(points[from - 1], points[from]),
            toward(points[to], points[to + 1]),
        );
        let share = self.path.sling_stretch(draw) / whole;
        share * share * (a * a + b * b - 2.0 * a * b * cosine)
    }

    /// Something every span of the rope has, told per point of the fall:
    /// one number for the rope that arrives at each point, and one for the
    /// rope that arrives at the climber. Rock the path found cuts the rope
    /// between two points into several spans: the number is that of the
    /// last of them or, if `summed`, of all of them together. A point the
    /// path leaves out gets what the next point gets, or nothing if
    /// `summed`.
    fn per_point(&self, per_span: &[f64], summed: bool, into: &mut Vec<f64>) {
        let mut from = 0;
        let mut waiting = 0;
        let places = self
            .draw_of
            .iter()
            .map(|draw| draw.map(|draw| self.path.place(draw)))
            .chain([Some(per_span.len())]);
        for place in places {
            let Some(place) = place else {
                waiting += 1;
                into.push(0.0);
                continue;
            };
            let value = if summed {
                per_span[from..place].iter().sum()
            } else {
                per_span[place - 1]
            };
            if !summed {
                let filled = into.len();
                into[filled - waiting..].fill(value);
            }
            waiting = 0;
            into.push(value);
            from = place;
        }
    }
}

/// The unit vector from `from` toward `to`, or nothing if they are one point.
/// How much rock beside an edge of the outline lies under a strand of rope
/// that runs from that edge, at `at`, to `far`: the outline's sections from
/// the edge on, `step` points at a time, see [`ROCK_NEAR`]. In m, along the
/// rope.
fn rock_under(rock: &Outline, at: V3, far: V3, edge: isize, step: isize) -> f64 {
    let (a, b) = ([at[0], at[1]], [far[0], far[1]]);
    let along = [b[0] - a[0], b[1] - a[1]];
    let length = hyp(along[0], along[1]);
    if length < 1e-9 {
        return 0.0;
    }
    // A rope that crosses the wall at a slant lies on more of it.
    let slant = norm(sub(far, at)) / length;
    let (mut total, mut touching, mut here) = (0.0, 1.0_f64, rock.corner(edge as usize));
    let mut i = edge + step;
    // The outline's two ends are far away, where no rope is.
    while i > 0 && i < rock.corners() as isize - 1 {
        let p = rock.corner(i as usize);
        let to = [p[0] - a[0], p[1] - a[1]];
        let share = (to[0] * along[0] + to[1] * along[1]) / (length * length);
        if !(share > 0.0 && share < 1.0) {
            break;
        }
        let below = (along[0] * to[1] - along[1] * to[0]).abs() / length;
        let near = (1.0 - below / ROCK_NEAR).clamp(0.0, 1.0);
        let counts = touching.min(near);
        if counts <= 0.0 {
            break;
        }
        total += counts * slant * hyp(p[0] - here[0], p[1] - here[1]);
        (touching, here) = (near, p);
        i += step;
    }
    total
}

fn toward(from: V3, to: V3) -> V3 {
    let way = sub(to, from);
    let length = norm(way);
    if length > 0.0 {
        along([0.0; 3], way, 1.0 / length)
    } else {
        [0.0; 3]
    }
}

/// Keep a swinging climber at (`x`, `y`) their `standoff` clear of an
/// outline of rock, as the plane of [`LeadFall::wall_overhang`] does: the
/// speed square into the rock is removed and they are put back out, level
/// from steep rock and plumb from flat rock. Returns the largest speed into
/// the rock that was stopped, in m/s, or zero, and the direction out of the
/// rock that held them, if any did: they are on it.
fn keep_off_rock(
    face: &Face,
    standoff: f64,
    x: &mut f64,
    y: &mut f64,
    out_speed: &mut f64,
    down_speed: &mut f64,
) -> (f64, Option<[f64; 2]>) {
    let mut stopped = 0.0_f64;
    let mut on = None;
    for _ in 0..CORNER_LOOKS {
        let Some(near) = face.nearest([*x, *y]) else {
            break;
        };
        let short = near.clearance(standoff) - near.gap;
        if short <= 0.0 {
            break;
        }
        on = Some(near.out);
        let leaving = *out_speed * near.out[0] - *down_speed * near.out[1];
        if leaving < 0.0 {
            stopped = stopped.max(-leaving);
            *out_speed -= leaving * near.out[0];
            *down_speed += leaving * near.out[1];
        }
        if near.steep() {
            *x += short / near.out[0];
        } else {
            *y += short / near.out[1];
        }
    }
    (stopped, on)
}

/// Whether a climber who was on the rock with direction `was` out of it
/// meets it anew where its direction is `now`: they come onto it from the
/// air, or onto another face of it. Only that counts as meeting the rock;
/// sliding on along the same face does not.
fn meets_rock(was: Option<[f64; 2]>, now: Option<[f64; 2]>) -> bool {
    match (was, now) {
        (Some(a), Some(b)) => a[0] * b[0] + a[1] * b[1] < SAME_FACE,
        _ => true,
    }
}

/// A climber on the rock slower than this, in m/s, is at rest: friction
/// holds them (what is left is rounding).
const RESTING: f64 = 1e-9;

/// Two directions out of the rock closer than this cosine (about 0.8°)
/// are the same face: see [`meets_rock`].
const SAME_FACE: f64 = 0.9999;

/// A climber on rock that leans back slides down it against friction.
/// `out` is the direction out of the rock, `into` the acceleration with
/// which gravity and the rope press them onto it (the rock's push divided
/// by their mass), and `grip` the friction coefficient times the time
/// step. Friction slows the speed along the rock by `grip · into`, and no
/// further than to a stop: a climber at rest stays there while friction can
/// hold them. On steep rock, or where nothing presses them on, nothing
/// happens: there the climber hangs on the rope or leaves the rock.
fn slide(out: [f64; 2], into: f64, grip: f64, out_speed: &mut f64, down_speed: &mut f64) {
    if out[1] <= 0.0 || into <= 0.0 {
        return;
    }
    // The speed (out, up) split into the part square to the rock, which the
    // rock has already stopped, and the part along it.
    let (vx, vy) = (*out_speed, -*down_speed);
    let square = vx * out[0] + vy * out[1];
    let (ax, ay) = (vx - square * out[0], vy - square * out[1]);
    let along = hyp(ax, ay);
    if along == 0.0 {
        return;
    }
    let kept = (1.0 - grip * into / along).max(0.0);
    *out_speed = square * out[0] + kept * ax;
    *down_speed = -(square * out[1] + kept * ay);
}

/// A swinging climber's free fall past an outline of rock. Times are from
/// the moment the rope comes taut (or would have, after a landing or a rest).
struct Flight {
    /// Where they are and how fast as the rope comes taut, and how far they
    /// fell, in m.
    taut: Taut,
    drop: f64,
    /// The hardest they met the rock.
    hit: Option<WallHit>,
    /// A ledge or the ground they landed on before the rope came taut.
    landing: Option<Landing>,
    /// How far they slid along the rock, in m, and the rock they are on as
    /// the rope comes taut (the direction out of it), if any.
    slid: f64,
    on: Option<[f64; 2]>,
    /// Where friction stopped them on the rock before the rope came taut.
    rest: Option<Rest>,
    /// The way they came, every [`PATH_EVERY`] s from letting go, ending
    /// where the rope comes taut (or where they land): time, out, up.
    path: Vec<[f64; 3]>,
}

/// A climber landing before the rope comes taut: when and how fast, the
/// height of the rock they land on (zero for the ground), and how far out.
#[derive(Debug, Clone, Copy)]
struct Landing {
    hit: GroundHit,
    surface: f64,
    x: f64,
}

/// A climber held on the rock by friction: when, how far out and how high.
#[derive(Debug, Clone, Copy)]
struct Rest {
    t: f64,
    x: f64,
    y: f64,
}

/// How often the flight's way is recorded, in s: the page's samples.
const PATH_EVERY: f64 = 0.01;

/// Fly a climber from `start` (out, up), leaving the rock at `swing`'s
/// push-off, until they are `material` from the last carabiner `top` below
/// its height. Exact under gravity between steps of [`FLIGHT_STEP`]; after
/// each step the rock keeps them out ([`keep_off_rock`]) and a ledge within
/// [`HARNESS_HEIGHT`] under them is noted, as is the ground once their
/// harness is that high, found exactly within the step (after which the
/// rock is left out: the landing's time is counted back from when the rope
/// would have come taut, as for a plumb fall). With no rock met this is the
/// flight that [`Route::new`] solves in closed form for a plane.
///
/// Rock that leans back holds them on it: they slide down along it, held
/// back by `friction` times its push, and leave it where it steepens and no
/// longer pushes ([`slide`]). Only gravity acts before the rope is taut, so
/// it is gravity that presses them on.
fn fly(
    face: &Face,
    start: [f64; 2],
    swing: Swing,
    friction: f64,
    g: f64,
    mut rope: impl FnMut(f64, f64) -> RopeTo,
) -> Result<Flight, SetupError> {
    let (mut x, mut y, mut out_speed, mut up_speed) = (start[0], start[1], swing.push_off, 0.0);
    let mut t = 0.0;
    let mut path = vec![[0.0, x, y]];
    let steps_per_point = (PATH_EVERY / FLIGHT_STEP).round() as usize;
    let mut step = 0_usize;
    let mut hit: Option<(f64, f64)> = None;
    let mut landing: Option<Landing> = None;
    // A climber who starts against the rock is on it from the start: they
    // slide, and only meet it where they leave it and come back.
    let mut on_rock = face
        .nearest(start)
        .filter(|n| n.gap <= n.clearance(swing.standoff) + 1e-6)
        .map(|n| n.out);
    let mut slid = 0.0;
    // The rock they were on last, while they are off it: coming back onto
    // it is no landing on a ledge, they slide on it again.
    let mut last_rock = on_rock;
    let mut rest: Option<Rest> = None;
    // The rope is taut once none of it is left over and the climber is
    // below the point it runs to them from.
    //
    // The rope's way need not be worked out everywhere on the way down:
    // moving the climber takes up no more rope than how far they move, so
    // with rope left over at one place there is some left wherever they are
    // nearer to that place than the length left over. And where they were
    // well above the point the rope ran to them from, they are still above
    // it while that point stays the same one ([`RopeTo::stays`]).
    let mut known: Option<([f64; 2], RopeTo)> = None;
    let mut taut = |x: f64, y: f64| {
        if let Some((at, to)) = &known {
            let moved = hyp(x - at[0], y - at[1]);
            let slack = moved < 0.9 * to.left - SLINGS_GIVE;
            let above = moved < 0.5 * to.stays && y > to.top[1] + 2.0 * to.swing + SLINGS_GIVE;
            if slack || above {
                return None;
            }
        }
        let to = rope(x, y);
        let taut = (y < to.top[1] && to.left <= 0.0).then_some((to.left, to.top));
        known = Some(([x, y], to));
        taut
    };
    let (x, y, up_speed) = loop {
        let after = |s: f64| {
            (
                x + out_speed * s,
                y + up_speed * s - 0.5 * g * s * s,
                up_speed - g * s,
            )
        };
        let (next_x, next_y, next_up) = after(FLIGHT_STEP);
        if landing.is_none() && rest.is_none() && next_y <= HARNESS_HEIGHT {
            // The ground, unless the rope comes taut first.
            let (_, late) = bisect(0.0, FLIGHT_STEP, TIME_BISECTIONS, |s| {
                after(s).1 <= HARNESS_HEIGHT
            });
            let (ground_x, ground_y, ground_up) = after(late);
            if taut(ground_x, ground_y).is_none() {
                landing = Some(Landing {
                    hit: GroundHit {
                        t: t + late,
                        speed: -ground_up,
                    },
                    surface: 0.0,
                    x: ground_x,
                });
                path.push([t + late, ground_x, ground_y]);
            }
        }
        if taut(next_x, next_y).is_some() {
            let (_, late) = bisect(0.0, FLIGHT_STEP, TIME_BISECTIONS, |s| {
                let (x, y, _) = after(s);
                taut(x, y).is_some()
            });
            let (x, y, up_speed) = after(late);
            t += late;
            if landing.is_none() && rest.is_none() {
                path.push([t, x, y]);
            }
            break (x, y, up_speed);
        }
        let (was_x, was_y) = (x, y);
        (x, y, up_speed) = (next_x, next_y, next_up);
        t += FLIGHT_STEP;
        step += 1;
        if landing.is_some() || rest.is_some() {
            // Landed, or at rest on the rock: the rest only finds when the
            // rope would have come taut, as for a plumb fall that lands,
            // past no rock.
            continue;
        }
        let mut down_speed = -up_speed;
        let (stopped, on) = keep_off_rock(
            face,
            swing.standoff,
            &mut x,
            &mut y,
            &mut out_speed,
            &mut down_speed,
        );
        if on.is_some() {
            slid += hyp(x - was_x, y - was_y);
        }
        if meets_rock(on_rock, on) && stopped > hit.map_or(0.0, |(_, speed)| speed) {
            hit = Some((t, stopped));
        }
        on_rock = on;
        last_rock = on.or(last_rock);
        if let Some(out) = on {
            // On the rock: gravity presses them on with its part square to it.
            slide(
                out,
                g * out[1],
                friction * FLIGHT_STEP,
                &mut out_speed,
                &mut down_speed,
            );
            if hyp(out_speed, down_speed) < RESTING {
                // Friction holds them: they stay there, and the rope never
                // comes taut.
                rest = Some(Rest { t, x, y });
                path.push([t, x, y]);
                up_speed = 0.0;
                continue;
            }
        }
        up_speed = -down_speed;
        if step.is_multiple_of(steps_per_point) {
            path.push([t, x, y]);
        }
        if let Some((left, top)) = taut(x, y) {
            // The rock has put them out past the rope's length: the rope
            // comes taut here, with the climber as far from the point it
            // runs to them from as it reaches.
            let (out, drop) = (x - top[0], top[1] - y);
            let scale = (1.0 + left / hyp(out, drop)).max(0.0);
            (x, y) = (top[0] + out * scale, top[1] - drop * scale);
            path.push([t, x, y]);
            break (x, y, up_speed);
        }
        if let Some((surface, out)) = face.ledge_and_out_under(x, y, HARNESS_HEIGHT) {
            // Rock flat enough to stand on stops a fall onto it, but not a
            // climber on it already: they slide, or friction holds them.
            if meets_rock(last_rock, Some(out)) {
                landing = Some(Landing {
                    hit: GroundHit {
                        t,
                        speed: -up_speed,
                    },
                    surface,
                    x,
                });
                path.push([t, x, y]);
            }
        }
        if t > LONGEST_FLIGHT {
            return Err(SetupError(
                "the climber never comes onto the rope past this rock".into(),
            ));
        }
    };
    Ok(Flight {
        taut: Taut {
            x,
            out_speed,
            down_speed: -up_speed,
        },
        drop: start[1] - y,
        hit: hit.map(|(at, speed)| WallHit { t: at - t, speed }),
        landing: landing.map(|landing| Landing {
            hit: GroundHit {
                t: landing.hit.t - t,
                ..landing.hit
            },
            ..landing
        }),
        slid,
        on: on_rock,
        rest: rest.map(|rest| Rest {
            t: rest.t - t,
            ..rest
        }),
        path,
    })
}

/// What the model makes of a route before anything falls: the measurements
/// it reduces the points in space to.
#[derive(Debug, Clone)]
pub struct Survey {
    /// Unstretched rope between belay device and climber, in m.
    pub rope_out: f64,
    /// Drop of the climber before the rope comes taut, in m.
    pub free_fall: f64,
    /// Height of the climber when the fall starts, in m.
    pub start_height: f64,
    /// Where the rope runs through each quickdraw once it is loaded.
    pub carabiners: Vec<Point>,
    /// Angle the rope turns through at each quickdraw, in radians.
    pub turn_angles: Vec<f64>,
    /// Largest tension ratio each quickdraw can hold at the reference load.
    pub hold_ratios: Vec<f64>,
    /// Rope drag for the leader: how many times harder they must pull to
    /// take rope up than the belayer's hand holds it back with
    /// [`HAND_TENSION`]. Friction at every quickdraw but the last, which the
    /// rope leaves upward while climbing; the rope's weight is not counted.
    pub climbing_drag: f64,
    /// For a climber who swings, how far out from the foot of the wall
    /// their harness starts, in m. `None` for one who falls plumb.
    pub climber_start_out: Option<f64>,
    /// Past an outline, the height at which friction holds the climber on
    /// the rock before the rope comes taut, if it does
    /// ([`Outcome::climber_rest`]), in m.
    pub climber_rest_height: Option<f64>,
    /// Past an outline, the rock the rope lies on as it comes taut, from
    /// the belayer's end to the climber's.
    pub rock: Vec<RockContact>,
}

/// Rock that the rope lies on past an outline, as the engine finds it: an
/// edge of the outline that the rope bends over.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RockContact {
    /// Which point of the outline the edge is, counted from 0.
    pub corner: usize,
    /// Where the edge is.
    pub at: Point,
    /// The point of the route (counted from 0) that the rope reaches next
    /// after it, among those that are quickdraws; the number of points if
    /// it reaches the climber next.
    pub before: usize,
    /// The place it is part of: edges with rock under the rope all the way
    /// from one to the next are one row, one place where the rope lies on
    /// the rock ([`ROCK_ROUNDING`]), named by its lowest-numbered edge.
    pub place: usize,
    /// Angle the rope turns through there, in radians.
    pub turn_angle: f64,
    /// The friction coefficient of the rope on the rock there, at the
    /// reference load, and the length of rope on rock, in m: those of its
    /// place.
    pub friction: f64,
    pub length: f64,
    /// Largest tension ratio the rock holds there at the reference load.
    pub hold_ratio: f64,
}

/// The hardest the rope pressed on an edge of the outline during a fall,
/// between the same two quickdraws.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RockLoad {
    /// Which point of the outline the edge is, counted from 0.
    pub corner: usize,
    /// Where on the edge the rope lay then.
    pub at: Point,
    /// The point of the route that the rope reached next after it then, as
    /// [`RockContact::before`].
    pub before: usize,
    /// The place it was part of then, as [`RockContact::place`].
    pub place: usize,
    /// The load on the rock then, in N: that on its whole place.
    pub peak_load: f64,
    /// The angle the rope turned through over that place then, in radians.
    pub turn_angle: f64,
}

/// Pull of a belayer's hand feeding rope, in N.
pub const HAND_TENSION: f64 = 20.0;

/// Measure a route the way [`simulate`] does, without simulating.
pub fn survey(fall: &LeadFall) -> Result<Survey, SetupError> {
    let route = Route::new(fall)?;
    let draws = fall.draws.len();
    let turn_angles: Vec<f64> = (0..draws).map(|i| route.turn_angle(i)).collect();
    let pull = turn_angles[..draws.saturating_sub(1)]
        .iter()
        .enumerate()
        .fold(HAND_TENSION, |tension, (i, &angle)| {
            tension * fall.hold_ratio_at(i, angle, tension)
        });
    Ok(Survey {
        climbing_drag: pull / HAND_TENSION,
        rope_out: route.rope_out,
        climber_start_out: route.start_out,
        climber_rest_height: route
            .flight
            .as_ref()
            .and_then(|f| f.rest)
            .map(|rest| rest.y),
        free_fall: route.free_fall,
        start_height: route.start_height,
        carabiners: (0..draws)
            .map(|i| {
                let c = route.point(fall, i);
                Point::at(c[0], c[1], c[2])
            })
            .collect(),
        hold_ratios: turn_angles
            .iter()
            .enumerate()
            .map(|(i, &angle)| fall.hold_ratio_at(i, angle, REFERENCE_TENSION))
            .collect(),
        turn_angles,
        rock: route.rock_contacts(fall),
    })
}

/// The belayer as a body in the vertical plane through the belay and the
/// first quickdraw, moved by the rope and gravity, and by their own legs
/// while they step back on purpose, and held by the ground and its grip, the
/// rock, the first quickdraw and a tether. Lifted, they swing about the
/// point their rope runs straight to (the first carabiner, or rock below
/// it), past its plumb line and back. `along` is how
/// far they have moved over the ground toward the first bolt, `up` how far
/// they have been lifted, both in m from where they stood.
struct BelayerBody {
    /// One over the mass; zero for a belay tied to a fixed anchor.
    inv_mass: f64,
    g: f64,
    ground_friction: f64,
    /// Where the first quickdraw's carabiner is from the starting position:
    /// what the rope pulls the belayer toward.
    reach: f64,
    rise: f64,
    /// How far to the side of their way along the ground that point is.
    aside: f64,
    /// Closest the belayer can come to the first carabiner. Closer, they
    /// push it ahead of them ([`Route::push_first`]), and it stops them
    /// only where its sling is taut.
    stop_short: f64,
    /// Their rope runs to rock below the first quickdraw: only the outline
    /// stops them there.
    to_rock: bool,
    /// Farthest a tether lets them move from where they stood.
    tether: f64,
    /// How far back they mean to step: there their legs stop carrying them
    /// back, and the ground's grip brakes them like any slide.
    step_back: f64,
    /// Still walking backward on purpose?
    stepping_back: bool,
    along: f64,
    up: f64,
    speed_along: f64,
    speed_up: f64,
    /// Lowest the harness can go, in m from where it started: zero for a
    /// belayer on their feet, below that for one who sits down.
    floor: f64,
    /// Upward acceleration the legs add right now, in m/s²: the push-off of
    /// a jump. While it lasts the legs also carry the belayer's weight.
    push: f64,
    /// The share of the current step the legs push for.
    pushing: f64,
    /// Held against the first quickdraw at the moment.
    at_draw: bool,
    /// The rock face: how far out it stands per metre of height, where the
    /// harness started (distance out from the foot of the wall, height), and
    /// how much of a step along the ground is a step away from the foot.
    wall_slope: f64,
    wall_start: (f64, f64),
    wall_heading: f64,
    /// Closest the harness can come to the face; minus infinity for no wall.
    standoff: f64,
    /// Against an outline of rock: how much closer than [`WALL_STANDOFF`]
    /// the belayer may come, measured as the clearance is (zero, or what a
    /// belayer who already stands closer than that has to spare, negative).
    allow: f64,
    at_wall: bool,
    /// Speed into the face with which they first ran into it.
    hit_wall: Option<f64>,
}

impl BelayerBody {
    /// The belayer as the rope comes taut. A fixed belay is a belayer who
    /// cannot move.
    fn new(fall: &LeadFall, route: &Route, rock: Option<&Face>) -> Self {
        let (reach, rise) = route.belay_point();
        let wall_slope = fall.belayer_mass.and(fall.wall_overhang).map(f64::tan);
        let mut belayer = BelayerBody {
            inv_mass: fall.belayer_mass.map_or(0.0, |m| 1.0 / m),
            g: fall.g,
            ground_friction: fall.ground_friction,
            reach,
            rise,
            aside: route.belay_point_aside(),
            // A quickdraw that starts closer than that is pushed away; a bolt
            // without one does not move, and they are not pushed off it.
            stop_short: match route.first_sling {
                Some(sling) if sling > 0.0 => STOP_SHORT,
                Some(_) => STOP_SHORT.min(norm(sub(route.path.carabiner(0), route.belayer))),
                None => STOP_SHORT,
            },
            to_rock: route.to_rock(),
            tether: fall.belayer_tether.unwrap_or(f64::INFINITY),
            step_back: fall.belayer_step_back,
            stepping_back: false,
            along: if fall.belayer_mass.is_some() {
                -fall.belayer_head_start
            } else {
                0.0
            },
            up: if fall.belayer_mass.is_some() {
                -fall.belayer_drop
            } else {
                0.0
            },
            speed_along: 0.0,
            speed_up: if fall.belayer_mass.is_some() {
                -fall.belayer_fall_speed
            } else {
                0.0
            },
            floor: if fall.belayer_mass.is_some() {
                -fall.sit_depth - fall.ledge_height
            } else {
                0.0
            },
            push: 0.0,
            pushing: 0.0,
            at_draw: false,
            wall_slope: wall_slope.unwrap_or(0.0),
            wall_start: (fall.belay.x, fall.belay.y),
            wall_heading: route.heading.0,
            // A belayer who already stands closer than the standoff, or under
            // the lip of an overhang, is left where they are.
            standoff: wall_slope.map_or(f64::NEG_INFINITY, |slope| {
                WALL_STANDOFF.min(fall.belay.x - fall.belay.y * slope)
            }),
            // The same against an outline.
            allow: rock
                .and_then(|rock| rock.nearest([fall.belay.x, fall.belay.y]))
                .map_or(0.0, |near| {
                    let major = near.out[0].abs().max(near.out[1].abs());
                    ((near.gap - near.clearance(WALL_STANDOFF)) / major).min(0.0)
                }),
            at_wall: false,
            hit_wall: None,
        };
        // Already pushing when the rope comes taut.
        let (risen, rising) = fall.early_jump();
        belayer.up += risen;
        belayer.speed_up += rising;
        if fall.belayer_mass.is_some() {
            let (_, along, up) = belayer.rope_line();
            if fall.belayer_start_speed > 0.0 {
                // Moving with the pull, along the rope.
                belayer.speed_along += fall.belayer_start_speed * along;
                belayer.speed_up += fall.belayer_start_speed * up;
            } else if fall.belayer_start_speed < 0.0 && fall.belayer_step_back > 0.0 {
                // A step back, along the ground.
                belayer.speed_along = fall.belayer_start_speed;
                belayer.stepping_back = true;
            }
        }
        belayer
    }

    /// Toward where the rope from them now runs ([`Route::belay_point`]).
    fn aim(&mut self, route: &Route) {
        (self.reach, self.rise) = route.belay_point();
        self.aside = route.belay_point_aside();
        self.to_rock = route.to_rock();
    }

    /// The rope from the belayer to the first quickdraw: its length, and its
    /// direction as (along the ground, up).
    fn rope_line(&self) -> (f64, f64, f64) {
        let (across, height) = (self.reach - self.along, self.rise - self.up);
        let length = hyp(across, height);
        if length > 1e-9 {
            (length, across / length, height / length)
        } else {
            (length, 0.0, 1.0)
        }
    }

    /// The direction of the rope's pull on the belayer, as (along the
    /// ground, up): the part of it in the plane they move in. A rope that
    /// runs off to the side as well pulls less in that plane.
    fn rope_pull(&self) -> (f64, f64) {
        let (across, height) = (self.reach - self.along, self.rise - self.up);
        let length = hyp(hyp(across, height), self.aside);
        if length > 1e-9 {
            (across / length, height / length)
        } else {
            (0.0, 1.0)
        }
    }

    fn on_ground(&self) -> bool {
        self.up <= self.floor && self.speed_up <= 0.0
    }

    /// Acceleration (along the ground, up) for a given rope tension.
    ///
    /// On the ground the upward part of the pull unloads the feet; what
    /// weight is left on them, times the friction coefficient, is the grip
    /// that resists being dragged toward the wall. A belayer who stands
    /// holds with all of it. Once the pull is more than that they run toward
    /// the wall, braking with [`RUNNING_GRIP`] of it.
    fn acceleration(&self, tension: f64) -> (f64, f64) {
        if self.inv_mass == 0.0 {
            return (0.0, 0.0);
        }
        let (along, up) = self.rope_pull();
        let pull = tension * self.inv_mass;
        let pushed = if self.push > 0.0 {
            // Pushing off: the legs carry the weight the rope does not, and
            // drive the body up on top of that.
            let pushed = (pull * along, (pull * up - self.g).max(0.0) + self.push);
            if self.pushing >= 1.0 {
                return pushed;
            }
            pushed
        } else {
            (0.0, 0.0)
        };
        let (a_along, a_up) = self.unpushed(pull, along, up);
        // The step in which the push begins or ends: each for its share.
        (
            a_along + self.pushing * (pushed.0 - a_along),
            a_up + self.pushing * (pushed.1 - a_up),
        )
    }

    /// [`BelayerBody::acceleration`] of a belayer whose legs do not push.
    fn unpushed(&self, pull: f64, along: f64, up: f64) -> (f64, f64) {
        let (mut a_along, mut a_up) = (pull * along, pull * up - self.g);
        if self.on_ground() && a_up <= 0.0 {
            let grip = self.ground_friction * -a_up;
            a_up = 0.0;
            if self.stepping_back {
                // Walking, not sliding: only the rope slows the step.
            } else if self.speed_along != 0.0 {
                // Running with the pull, braking as they go.
                a_along -= RUNNING_GRIP * grip * self.speed_along.signum();
            } else if a_along.abs() <= grip {
                a_along = 0.0;
            } else {
                a_along -= grip * a_along.signum();
            }
        }
        (a_along, a_up)
    }

    /// Keep the belayer above the ground, within their tether, out of the
    /// rock and no closer to the first carabiner than `stop_short`.
    /// Nothing bounces. Returns the speed toward the first quickdraw if
    /// they have just run into it.
    ///
    /// Keeping them `stop_short` from the carabiner can put them back into
    /// the ground or the rock, and those can bring them closer again: the
    /// corrections are repeated until all hold, and ground and rock have the
    /// last say.
    fn constrain(&mut self, reached_limit: &mut bool, face: Option<&Face>) -> Option<f64> {
        let mut hit = None;
        let mut at_draw = false;
        let mut held = false;
        for _ in 0..4 {
            self.hold_off(reached_limit, face);
            let (length, along, up) = self.rope_line();
            if self.to_rock || length >= self.stop_short - 1e-9 {
                held = true;
                break;
            }
            (self.along, self.up) = (
                self.reach - self.stop_short * along,
                (self.rise - self.stop_short * up).max(self.floor),
            );
            let toward = (self.speed_along * along + self.speed_up * up).max(0.0);
            self.speed_along -= toward * along;
            self.speed_up -= toward * up;
            *reached_limit = true;
            if !at_draw && !self.at_draw {
                hit = Some(toward);
            }
            at_draw = true;
        }
        if !held {
            self.hold_off(reached_limit, face);
        }
        self.at_draw = at_draw;
        hit
    }

    /// The ground, the rock and the tether of [`BelayerBody::constrain`].
    fn hold_off(&mut self, reached_limit: &mut bool, face: Option<&Face>) {
        if self.up < self.floor {
            self.up = self.floor;
            self.speed_up = self.speed_up.max(0.0);
        }
        if self.standoff > f64::NEG_INFINITY && self.wall_heading != 0.0 {
            // The face stops a belayer who is dragged into it, and one who
            // is lifted under an overhang slides out along it.
            let out = self.wall_start.0 + self.wall_heading * self.along;
            let gap = out - (self.wall_start.1 + self.up) * self.wall_slope;
            if gap < self.standoff
                && self.wall_slope != 0.0
                && (self.up > self.floor || self.wall_heading.abs() < LEADS_OUT)
            {
                // Off the ground, or with a way along the ground that hardly
                // leads to the face or away from it: the face pushes square
                // to itself. They go the shortest way out and lose the speed
                // that took them in, and no more: what they have along the
                // face they keep (as in [`BelayerBody::keep_off`]).
                let leads = [self.wall_heading, -self.wall_slope];
                let square = leads[0] * leads[0] + leads[1] * leads[1];
                let short = self.standoff - gap;
                self.along += short * leads[0] / square;
                self.up = (self.up + short * leads[1] / square).max(self.floor);
                let rate = leads[0] * self.speed_along + leads[1] * self.speed_up;
                if rate < 0.0 {
                    if !self.at_wall {
                        self.hit_wall.get_or_insert(-rate);
                    }
                    self.speed_along -= rate * leads[0] / square;
                    self.speed_up -= rate * leads[1] / square;
                }
                self.at_wall = true;
            } else if gap < self.standoff {
                self.along += (self.standoff - gap) / self.wall_heading;
                let into = self.wall_slope * self.speed_up - self.wall_heading * self.speed_along;
                if into > 0.0 {
                    if !self.at_wall {
                        self.hit_wall.get_or_insert(into);
                    }
                    self.speed_along += into / self.wall_heading;
                    // A step back that ends against the rock is over.
                    self.stepping_back = false;
                }
                self.at_wall = true;
            } else if gap > self.standoff + 1e-6 {
                self.at_wall = false;
            }
        } else if let Some(face) = face {
            self.keep_off(face, false);
            if self.up < self.floor {
                // Rock that leans out over the ground has pushed them into
                // it: the ground holds them, and the rock pushes them out
                // along it.
                self.up = self.floor;
                self.speed_up = self.speed_up.max(0.0);
                self.keep_off(face, true);
            }
        }
        let moved = hyp(self.along, self.up);
        if moved > self.tether {
            let (out_along, out_up) = (self.along / moved, self.up / moved);
            (self.along, self.up) = (out_along * self.tether, out_up * self.tether);
            let outward = (self.speed_along * out_along + self.speed_up * out_up).max(0.0);
            self.speed_along -= outward * out_along;
            self.speed_up -= outward * out_up;
            *reached_limit = true;
        }
    }

    /// The outline of rock stops a belayer who is dragged or lifted into
    /// it, as the plane does: [`WALL_STANDOFF`] from every part of it,
    /// measured level against steep rock and plumb against flat rock (see
    /// `src/wall.rs`), pushed back out along the ground from steep rock and
    /// down or up from flat rock, or along the ground from any rock if
    /// `level`. The speed into the rock is removed.
    fn keep_off(&mut self, face: &Face, level: bool) {
        let heading = self.wall_heading;
        let (mut touching, mut clear) = (false, true);
        for _ in 0..CORNER_LOOKS {
            let at = [
                self.wall_start.0 + heading * self.along,
                self.wall_start.1 + self.up,
            ];
            let Some(near) = face.nearest(at) else {
                break;
            };
            let major = near.out[0].abs().max(near.out[1].abs());
            let short = near.clearance(WALL_STANDOFF) + major * self.allow - near.gap;
            if short <= -1e-6 * major {
                break;
            }
            clear = false;
            let steep = near.steep() || level;
            // How fast a step along the ground, and one up, lead out of
            // this rock.
            let leads = [near.out[0] * heading, near.out[1]];
            if short <= 0.0 || (steep && leads[0] == 0.0) {
                break;
            }
            // Out the way that is theirs to go. In the air that is square to
            // the rock, so that it takes only the speed into it. On the
            // ground: along the ground from steep rock, up or down from flat
            // rock. A belayer who stands off to
            // the side moves along the wall, and a step along the ground
            // hardly leads out of rock they have sunk or risen into: they
            // go the shortest way out that they can, and lose only the
            // speed that took them in.
            let square = leads[0] * leads[0] + leads[1] * leads[1];
            let way = if self.up > self.floor && !level {
                // Off the ground the rock pushes square to itself.
                [leads[0] / square, leads[1] / square]
            } else if !steep {
                [0.0, 1.0 / leads[1]]
            } else if leads[0].abs() >= LEADS_OUT {
                [1.0 / leads[0], 0.0]
            } else if level {
                // Held on the ground, with no way out along it.
                break;
            } else {
                [leads[0] / square, leads[1] / square]
            };
            touching = true;
            self.along += short * way[0];
            self.up += short * way[1];
            let rate = leads[0] * self.speed_along + leads[1] * self.speed_up;
            if rate < 0.0 {
                if !self.at_wall {
                    self.hit_wall.get_or_insert(-rate / major);
                }
                self.speed_along -= rate * way[0];
                self.speed_up -= rate * way[1];
                if way[0] != 0.0 {
                    self.stepping_back = false;
                }
            }
        }
        if touching {
            self.at_wall = true;
        } else if clear {
            self.at_wall = false;
        }
    }
}

/// One recorded instant of a lead fall.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sample {
    /// Time since the rope came taut, in s.
    pub t: f64,
    /// Height of the climber above the ground, in m.
    pub climber_height: f64,
    /// Downward speed of the climber, in m/s.
    pub climber_speed: f64,
    /// Rope tension at the climber, in N.
    pub climber_force: f64,
    /// Rope tension at the belay device, in N.
    pub belayer_force: f64,
    /// Load on the last quickdraw, in N. Zero if there are no quickdraws.
    pub top_draw_load: f64,
    /// How far the belayer has moved over the ground toward the wall, and
    /// how far they have been lifted, in m.
    pub belayer_along: f64,
    pub belayer_up: f64,
    /// Rope that has slipped through the belay device, in m.
    pub device_slip: f64,
    /// How far out from the foot of the wall the climber is, in m: under
    /// the last carabiner unless they swing.
    pub climber_out: f64,
}

/// The climber reaching the ground.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct GroundHit {
    /// Time since the rope came taut, in s. Negative if the climber lands
    /// while still in free fall.
    pub t: f64,
    /// Downward speed at that moment, in m/s.
    pub speed: f64,
}

/// Result of a lead-fall simulation.
#[derive(Debug, Clone)]
pub struct Outcome {
    pub samples: Vec<Sample>,
    /// Unstretched rope between belay device and climber as the rope comes
    /// taut, in m: [`LeadFall::rope_out`].
    pub rope_out: f64,
    /// Free fall before the rope came taut, in m, and the speed reached.
    pub free_fall: f64,
    pub impact_speed: f64,
    /// Largest rope tension at the climber, in N, and when it occurred.
    pub peak_climber_force: f64,
    pub t_peak: f64,
    /// Largest rope tension at the belay device, in N.
    pub peak_belayer_force: f64,
    /// Largest load on each quickdraw, in N, in route order.
    pub peak_draw_loads: Vec<f64>,
    /// The rope piece by piece at the moment of the climber's peak force,
    /// from the piece between belayer and first quickdraw up to the piece
    /// that ends at the climber: the tension in each, in N, and its strain
    /// (stretch per metre of unstretched rope). Every piece has its own:
    /// each quickdraw holds back part of the pull, so the pieces carry less
    /// and stretch less the further they are from the climber.
    pub span_tensions_at_peak: Vec<f64>,
    pub span_strains_at_peak: Vec<f64>,
    /// Unstretched rope in each piece, in m: when the rope came taut, at the
    /// moment of the climber's peak force, and at the end. Only reported:
    /// the rope that slid through each quickdraw or over each place on the
    /// rock follows from them (see `tests/web/friction-study.js`), and the stretch
    /// of a piece is its strain times its rope.
    pub span_materials_at_start: Vec<f64>,
    pub span_materials_at_peak: Vec<f64>,
    pub span_materials_at_end: Vec<f64>,
    /// Drop of the climber from the start of the fall to the lowest point, in m.
    pub fall_distance: f64,
    /// Height of the climber above the ground at the lowest point, in m.
    pub lowest_height: f64,
    /// Set if the climber reached the ground. The simulation ends there:
    /// every peak and distance is then the value up to that moment.
    pub ground_hit: Option<GroundHit>,
    /// Farthest the belayer was moved from where they stood, in m; how much
    /// of that was upward; and how far they were dragged toward the wall.
    pub belayer_travel: f64,
    pub belayer_lift: f64,
    pub belayer_dragged: f64,
    /// Whether the belayer was pulled as far as they can go: into the first
    /// quickdraw, or to the end of their tether.
    pub belayer_reached_limit: bool,
    /// Speed at which the belayer ran into the first quickdraw, in m/s, if
    /// they did: where its sling, pushed up, came taut and stopped them.
    pub belayer_hit_draw: Option<f64>,
    /// Speed, in m/s, at which the belayer ran into the rock, if the fall
    /// has a wall ([`LeadFall::wall_overhang`] or
    /// [`LeadFall::wall_profile`]) and they were dragged or lifted into it.
    pub belayer_hit_wall: Option<f64>,
    /// A swinging climber meeting the wall: the hardest such meeting. Past
    /// an outline it can come before the rope is taut (negative time).
    pub climber_hit_wall: Option<WallHit>,
    /// Past an outline, how far the climber slid down the rock before the
    /// rope came taut, in m: on a slab they start against it and slide
    /// without meeting it, so this and not [`Outcome::climber_hit_wall`]
    /// is what happened to them there.
    pub climber_slid: f64,
    /// Past an outline, whether friction held the climber on the rock
    /// before the rope came taut: the rock is too flat to slide down, or
    /// they slid and stopped. Then nothing catches them and nothing hits:
    /// the outcome ends where they stopped ([`Outcome::lowest_height`]).
    pub climber_rest: bool,
    /// Whether the climber swung ([`LeadFall::climber_swing`]); past an
    /// outline that includes sliding down a slab.
    pub climber_swings: bool,
    /// Past an outline, the climber's way from letting go to the moment
    /// the rope came taut (or they landed on a ledge first): time since
    /// letting go in s, then out from the foot of the wall and height in m,
    /// every 10 ms and at the end. Empty without an outline, where the
    /// free fall is a parabola.
    pub flight: Vec<[f64; 3]>,
    /// Set if `ground_hit` was on rock of the outline that counts as
    /// ground (a ledge, the top of a roof): the height of that rock, in m.
    pub ledge_hit: Option<f64>,
    /// Time of the last step simulated, in s.
    pub simulated_time: f64,
    /// The tension in every piece of rope at every recorded instant, in N:
    /// for each entry of `samples` in turn, the pieces from the belayer up
    /// to the climber. One more number per sample than there are quickdraws.
    pub span_tension_samples: Vec<f64>,
    /// Where every point of the route is at every recorded instant, in m:
    /// for each entry of `samples` in turn, x y z of each point from the
    /// bottom. The quickdraws swing under load, and a belayer pulled into the
    /// first pushes it up; rock stays put.
    pub point_samples: Vec<f64>,
    /// The rope's way at every recorded instant: for each entry of
    /// `samples`, how many things the rope ran through or over between
    /// belayer and climber ([`Outcome::way_counts`]), and here two numbers
    /// for each of them, from the belayer's end. The first says what it is:
    /// the number of a point of the route (0 or more), or an edge of the
    /// outline that the rope lies on, as -1 less the number of the
    /// outline's point. The second is how far along the wall it is there
    /// (z), in m. Rock the rope comes to lie on or lifts off during the fall
    /// comes and goes here.
    pub way_samples: Vec<f64>,
    pub way_counts: Vec<usize>,
    /// The rock the rope pressed on during the catch, past an outline:
    /// every edge it lay on under load, with the hardest it pressed there,
    /// from the belayer's end of the route up.
    pub rock_loads: Vec<RockLoad>,
    /// Rope that slipped through the belay device, in m.
    pub device_slip: f64,
    /// Total time the rope at the climber was slack after the catch, in s.
    pub time_slack: f64,
    pub solver: SolverStats,
    /// How the search for the rope's way went: where the carabiners hang
    /// and which rock the rope lies on, worked out once per step.
    pub way: PathStats,
}

/// Simulate a lead fall from the moment the rope comes taut.
///
/// `dt` is the time step and `t_end` the simulated duration, both in seconds.
/// Every `sample_every`-th step is recorded.
pub fn simulate(
    fall: &LeadFall,
    dt: f64,
    t_end: f64,
    sample_every: usize,
) -> Result<Outcome, SetupError> {
    if !(dt > 0.0 && t_end > 0.0 && t_end.is_finite() && sample_every > 0) {
        return Err(SetupError(
            "time step, duration and sampling must be positive numbers".into(),
        ));
    }
    let mut route = Route::new(fall)?;
    let mut flight = route.flight.take();
    let draws = fall.draws.len();

    // Rope: unstretched along its way, with the climber's end just taut.
    // What the way's spans did before now is nothing to the rope. Friction
    // starts from what an unloaded rope would feel.
    route.path.take_splices(&mut route.splices);
    route.splices.clear();
    let slip_force = fall.device_slip_force.unwrap_or(f64::INFINITY);
    let friction = Friction::new(fall, 1);
    let lengths = route.path.lengths().to_vec();
    let mut rope = Chain::new(
        &fall.rope,
        &lengths,
        &vec![1.0; lengths.len() - 1],
        slip_force,
    );
    let give = |body: Body| (body.stiffness, body.damping);
    rope.set_bodies(
        fall.belayer_mass.and(fall.belayer_body).map(give),
        fall.climber_body.map(give),
    );
    route.set_holds(&mut rope, &friction);

    // Climber: where they are, out from the foot of the wall and up, and
    // how fast they move outward and downward. One who does not swing only
    // moves down.
    let inv_climber_mass = 1.0 / fall.climber_mass;
    let (free_fall, start_height) = (route.free_fall, route.start_height);
    let swings = route.taut.is_some();
    let [mut out_there, mut height, aside] = route.climber;
    let (mut speed, mut speed_out) = match route.taut {
        // Rock met on the way down may have taken some of the speed.
        Some(taut) => (taut.down_speed, taut.out_speed),
        None => ((2.0 * fall.g * free_fall).sqrt(), 0.0),
    };
    let standoff = fall.climber_swing.map_or(0.0, |swing| swing.standoff);
    // The face as the climber meets it: its slope, and the unit normal out of it.
    let face = match (swings, fall.wall_overhang) {
        (true, Some(tilt)) => Some((tilt.tan(), tilt.cos(), tilt.sin())),
        _ => None,
    };
    // An outline of rock, for the climber who swings and the belayer. The
    // rope's way keeps its own.
    let outline = route.face.clone();
    let climber_rock = outline.as_ref().filter(|_| swings);
    let belayer_rock = outline.as_ref().filter(|_| fall.belayer_mass.is_some());
    let ledges = outline.as_ref().filter(|rock| rock.has_ledges());
    // Above this the climber's harness is clear of the ground and of every
    // ledge.
    let landing_below =
        HARNESS_HEIGHT + ledges.map_or(0.0, |rock| rock.highest_ledge().max(0.0)) + 1e-6;
    let impact_speed = hyp(speed, speed_out);

    let mut belayer = BelayerBody::new(fall, &route, belayer_rock);
    // The push-off of a jump: the acceleration that reaches the take-off
    // speed in the time the legs push.
    let jumps = fall.belayer_mass.is_some() && fall.jump_height > 0.0;
    let push = (2.0 * fall.g * fall.jump_height).sqrt() / JUMP_PUSH_TIME;

    let steps = (t_end / dt).round() as usize;
    let mut materials = Vec::with_capacity(draws + 1);
    route.per_point(rope.materials(), true, &mut materials);
    let mut out = Outcome {
        samples: Vec::with_capacity(steps / sample_every + 2),
        rope_out: route.rope_out,
        free_fall,
        impact_speed,
        peak_climber_force: 0.0,
        t_peak: 0.0,
        peak_belayer_force: 0.0,
        peak_draw_loads: vec![0.0; draws],
        span_tensions_at_peak: vec![0.0; draws + 1],
        span_strains_at_peak: vec![0.0; draws + 1],
        span_materials_at_start: materials.clone(),
        span_materials_at_peak: materials.clone(),
        span_materials_at_end: materials,
        fall_distance: 0.0,
        lowest_height: 0.0,
        ground_hit: None,
        belayer_travel: 0.0,
        belayer_lift: 0.0,
        belayer_dragged: 0.0,
        belayer_reached_limit: false,
        belayer_hit_draw: None,
        belayer_hit_wall: None,
        climber_hit_wall: flight.as_ref().and_then(|f| f.hit),
        climber_slid: flight.as_ref().map_or(0.0, |f| f.slid),
        climber_rest: false,
        climber_swings: swings,
        flight: flight
            .as_mut()
            .map_or_else(Vec::new, |f| std::mem::take(&mut f.path)),
        ledge_hit: None,
        simulated_time: 0.0,
        span_tension_samples: Vec::with_capacity((steps / sample_every + 2) * (draws + 1)),
        point_samples: Vec::with_capacity((steps / sample_every + 2) * 3 * draws),
        way_samples: Vec::new(),
        way_counts: Vec::new(),
        rock_loads: Vec::new(),
        device_slip: 0.0,
        time_slack: 0.0,
        solver: SolverStats::default(),
        way: PathStats::default(),
    };

    // Record the instant `t`: the climber `height` up and `x` out, falling
    // at `speed`, the tension in the rope that arrives at every point of
    // the route and at the climber, and where every point of the route is.
    let record = |out: &mut Outcome,
                  [t, height, speed, x]: [f64; 4],
                  rope: &Chain,
                  belayer: &BelayerBody,
                  route: &Route| {
        let tensions = rope.tensions();
        out.samples.push(Sample {
            climber_out: x,
            t,
            climber_height: height,
            climber_speed: speed,
            climber_force: tensions[tensions.len() - 1],
            belayer_force: tensions[0],
            top_draw_load: route
                .last_draw
                .map_or(0.0, |i| route.load_squared(i, tensions).sqrt()),
            belayer_along: belayer.along,
            belayer_up: belayer.up,
            device_slip: rope.paid_out(),
        });
        route.per_point(tensions, false, &mut out.span_tension_samples);
        for i in 0..draws {
            out.point_samples.extend(route.point(fall, i));
        }
        let contacts = route.way(&mut out.way_samples);
        out.way_counts.push(contacts);
    };

    // A plumb fall past an outline lands on the highest ledge under it.
    let plumb_ledge = match (ledges, swings) {
        (Some(rock), false) => rock.ledge_under(out_there, start_height, f64::INFINITY),
        _ => None,
    };
    let floor = plumb_ledge.map_or(HARNESS_HEIGHT, |surface| {
        (surface + HARNESS_HEIGHT).max(HARNESS_HEIGHT)
    });
    // A fall that ends before the rope comes taut: the instant it ends, and
    // how far the climber fell.
    let ended = if let Some(rest) = flight.as_ref().and_then(|f| f.rest) {
        // Friction holds the climber on the rock: the rope never comes
        // taut, and nothing is caught.
        out.climber_rest = true;
        Some(([rest.t, rest.y, 0.0, rest.x], start_height - rest.y))
    } else if let Some(Landing { hit, surface, x }) = flight.as_ref().and_then(|f| f.landing) {
        // A swinging climber lands on a ledge or the ground.
        out.ground_hit = Some(hit);
        out.ledge_hit = Some(surface).filter(|&s| s > 0.0);
        let lowest = surface + HARNESS_HEIGHT;
        Some(([hit.t, lowest, hit.speed, x], start_height - lowest))
    } else if start_height - free_fall <= floor {
        // The climber lands before the rope comes taut: nothing to simulate.
        let dropped = (start_height - floor).max(0.0);
        let landing_speed = (2.0 * fall.g * dropped).sqrt();
        let t = (landing_speed - impact_speed) / fall.g;
        out.ground_hit = Some(GroundHit {
            t,
            speed: landing_speed,
        });
        out.ledge_hit = plumb_ledge.filter(|_| floor > HARNESS_HEIGHT);
        let lowest = start_height - dropped;
        Some(([t, lowest, landing_speed, out_there], dropped))
    } else {
        None
    };
    if let Some((instant, fallen)) = ended {
        [out.simulated_time, out.lowest_height, ..] = instant;
        out.fall_distance = fallen;
        // The rope never came taut. Its way is recorded to where the
        // climber ended up, for whoever draws it.
        let [_, y, _, x] = instant;
        route.follow(
            route.belayer_at(belayer.along, belayer.up),
            [x, y, aside],
            &mut rope,
        );
        record(&mut out, instant, &rope, &belayer, &route);
        return Ok(out);
    }
    record(
        &mut out,
        [0.0, height, speed, out_there],
        &rope,
        &belayer,
        &route,
    );

    // Largest squared load on each quickdraw; the root is taken at the end.
    let mut peak_loads_squared = vec![0.0_f64; draws];
    let mut lowest_height = height;
    let mut hardest_hit = out.climber_hit_wall.map_or(0.0, |hit| hit.speed);
    let mut climber_on = flight.as_ref().and_then(|f| f.on);
    // The rock they were on last: rock flat enough to stand on is no
    // ledge to land on for a climber who slides on it.
    let mut climber_last = climber_on;
    let mut steps_until_sample = sample_every;
    // The direction the rope pulls the climber in: toward the point it runs
    // to them from.
    let mut to_top = route.to_top();

    for step in 0..steps {
        // Velocity Verlet: move both masses with the current forces, let the
        // rope's way and the rope settle around the new positions, then
        // update the speeds with the mean of old and new forces.
        let began = step as f64 * dt;
        // The rope pulls the climber along itself. One who does not swing
        // only moves down, and what the rope pulls sideways is not theirs
        // to follow.
        let pull = rope.tensions()[rope.spans() - 1] * inv_climber_mass;
        let climber_accel = fall.g - pull * to_top[1];
        let accel_out = if swings { pull * to_top[0] } else { 0.0 };
        // Where the step takes the climber is known before the rope is
        // asked. A step that takes them to the ground or a ledge is cut
        // short to end as they touch it: the force and the speed they land
        // with are those of that moment, whatever the step.
        let after = |h: f64| {
            (
                out_there + speed_out * h + 0.5 * accel_out * h * h,
                height - (speed * h + 0.5 * climber_accel * h * h),
            )
        };
        let lands = |h: f64| -> Option<Option<f64>> {
            let (x, y) = after(h);
            ledges
                .and_then(|rock| rock.ledge_and_out_under(x, y, HARNESS_HEIGHT))
                .filter(|&(_, out)| meets_rock(climber_last, Some(out)))
                .map(|(surface, _)| Some(surface))
                .or((y <= HARNESS_HEIGHT).then_some(None))
        };
        // (Only a climber who is down where there is something to land on
        // is looked at closely.)
        let mut touches = if after(dt).1 <= landing_below {
            lands(dt)
        } else {
            None
        };
        let dt = if touches.is_some() {
            let (mut before, mut at) = (0.0, dt);
            for _ in 0..LANDING_LOOKS {
                let middle = 0.5 * (before + at);
                match lands(middle) {
                    Some(found) => (at, touches) = (middle, Some(found)),
                    None => before = middle,
                }
            }
            at
        } else {
            dt
        };
        let t = if touches.is_some() {
            began + dt
        } else {
            (step + 1) as f64 * dt
        };
        (out_there, height) = after(dt);

        // The legs push for a set time, which begins and ends within a
        // step: of such a step they push for their share.
        let since_push_began = began - fall.jump_delay;
        let pushing =
            ((since_push_began + dt).min(JUMP_PUSH_TIME) - since_push_began.max(0.0)).max(0.0) / dt;
        (belayer.push, belayer.pushing) = if jumps && pushing > 0.0 && belayer.up < LEG_REACH {
            (push, pushing)
        } else {
            (0.0, 0.0)
        };
        let (a_along, a_up) = belayer.acceleration(rope.tensions()[0]);
        belayer.along += belayer.speed_along * dt + 0.5 * a_along * dt * dt;
        belayer.up += belayer.speed_up * dt + 0.5 * a_up * dt * dt;
        if belayer.stepping_back && belayer.along <= -belayer.step_back {
            // As far back as they meant to go: the legs stop carrying them,
            // and from now on the ground's grip brakes them.
            belayer.stepping_back = false;
        }
        // Into the first carabiner they push it ahead of them as far as its
        // sling lets it (the rope's way sees to that), and are stopped only
        // there.
        if let Some(hit) = belayer.constrain(&mut out.belayer_reached_limit, belayer_rock) {
            out.belayer_hit_draw.get_or_insert(hit);
        }
        // The carabiners go where the rope now pulls them, the rope lies on
        // the rock it meets and lifts off the rock it leaves, and with that
        // every span has its length and every contact its angle. What each
        // contact can hold follows the angle there and the load on the rope.
        route.follow(
            route.belayer_at(belayer.along, belayer.up),
            [out_there, height, aside],
            &mut rope,
        );
        belayer.aim(&route);
        route.set_holds(&mut rope, &friction);
        to_top = route.to_top();
        let lengths = route.path.lengths();

        // A step the solver could not settle is taken with the rope held
        // still. It counts in the peaks like any other: leaving it out would
        // report a later, smaller peak for a catch the solver cannot settle,
        // and the outcome's unsettled steps flag such a catch.
        rope.advance(lengths[0], lengths[lengths.len() - 1], dt);

        let tensions = rope.tensions();
        let (climber_force, belayer_force) = (tensions[tensions.len() - 1], tensions[0]);
        let pull = climber_force * inv_climber_mass;
        speed += 0.5 * (climber_accel + fall.g - pull * to_top[1]) * dt;
        if swings {
            speed_out += 0.5 * (accel_out + pull * to_top[0]) * dt;
            if let Some((slope, across, down)) = face {
                // The rock stops whatever speed they have into it, and they
                // stay the standoff clear of it.
                let gap = out_there - height * slope - standoff;
                if gap < 0.0 {
                    let leaving = speed_out * across + speed * down;
                    if leaving < 0.0 {
                        if -leaving > hardest_hit {
                            hardest_hit = -leaving;
                            out.climber_hit_wall = Some(WallHit { t, speed: -leaving });
                        }
                        speed_out -= leaving * across;
                        speed -= leaving * down;
                    }
                    out_there -= gap;
                }
            } else if let Some(rock) = climber_rock {
                let (stopped, on) = keep_off_rock(
                    rock,
                    standoff,
                    &mut out_there,
                    &mut height,
                    &mut speed_out,
                    &mut speed,
                );
                if meets_rock(climber_on, on) && stopped > hardest_hit {
                    hardest_hit = stopped;
                    out.climber_hit_wall = Some(WallHit { t, speed: stopped });
                }
                climber_on = on;
                climber_last = on.or(climber_last);
                if let Some(rock_out) = on {
                    // On rock that leans back they slide: gravity and the
                    // rope press them onto it, and friction holds back their
                    // sliding by that push. Where the push would turn to a
                    // pull, the step has already taken them off the rock.
                    let (pull_out, pull_down) = (pull * to_top[0], fall.g - pull * to_top[1]);
                    let into = pull_down * rock_out[1] - pull_out * rock_out[0];
                    slide(
                        rock_out,
                        into,
                        fall.climber_rock_friction * dt,
                        &mut speed_out,
                        &mut speed,
                    );
                }
            }
        }
        let (b_along, b_up) = belayer.acceleration(belayer_force);
        let sliding = belayer.speed_along;
        belayer.speed_along += 0.5 * (a_along + b_along) * dt;
        belayer.speed_up += 0.5 * (a_up + b_up) * dt;
        if sliding != 0.0 && sliding * belayer.speed_along < 0.0 && belayer.on_ground() {
            // Feet that stop sliding grip again; a step back that the rope
            // has stopped is over.
            belayer.speed_along = 0.0;
            belayer.stepping_back = false;
        }

        // Bookkeeping.
        if climber_force > out.peak_climber_force {
            out.peak_climber_force = climber_force;
            out.t_peak = t;
            out.span_tensions_at_peak.clear();
            route.per_point(tensions, false, &mut out.span_tensions_at_peak);
            out.span_strains_at_peak.clear();
            route.per_point(rope.strains(), false, &mut out.span_strains_at_peak);
            out.span_materials_at_peak.clear();
            route.per_point(rope.materials(), true, &mut out.span_materials_at_peak);
        }
        out.peak_belayer_force = out.peak_belayer_force.max(belayer_force);
        for (i, peak) in peak_loads_squared.iter_mut().enumerate() {
            *peak = peak.max(route.load_squared(i, tensions));
        }
        route.press_on_rock(tensions, &mut out.rock_loads);
        out.belayer_travel = out.belayer_travel.max(hyp(belayer.along, belayer.up));
        out.belayer_lift = out.belayer_lift.max(belayer.up);
        out.belayer_dragged = out.belayer_dragged.max(belayer.along);
        if climber_force == 0.0 {
            out.time_slack += dt;
        }

        // A ledge under the climber is ground as well.
        let ledge = ledges
            .and_then(|rock| rock.ledge_and_out_under(out_there, height, HARNESS_HEIGHT))
            .filter(|&(_, out)| meets_rock(climber_last, Some(out)))
            .map(|(surface, _)| surface);
        let ledge = ledge.or(touches.flatten());
        let landed = height <= HARNESS_HEIGHT || ledge.is_some() || touches.is_some();
        out.simulated_time = t;
        if landed {
            // The fall ends on the ground; what the rope does next is moot.
            height = HARNESS_HEIGHT + ledge.unwrap_or(0.0).max(0.0);
            out.ground_hit = Some(GroundHit { t, speed });
            out.ledge_hit = ledge.filter(|_| height > HARNESS_HEIGHT);
        }
        lowest_height = lowest_height.min(height);
        steps_until_sample -= 1;
        if steps_until_sample == 0 || landed {
            steps_until_sample = sample_every;
            record(
                &mut out,
                [t, height, speed, out_there],
                &rope,
                &belayer,
                &route,
            );
        }
        if landed {
            break;
        }
    }

    for (load, squared) in out.peak_draw_loads.iter_mut().zip(&peak_loads_squared) {
        *load = squared.sqrt();
    }
    out.rock_loads
        .sort_by_key(|rock| (rock.before, rock.corner));
    out.fall_distance = start_height - lowest_height;
    out.lowest_height = lowest_height;
    out.belayer_hit_wall = belayer.hit_wall;
    out.device_slip = rope.paid_out();
    out.span_materials_at_end.clear();
    route.per_point(rope.materials(), true, &mut out.span_materials_at_end);
    out.solver = rope.stats();
    out.way = route.path.stats();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chain::DRAG_FLOOR;
    use crate::drop;
    use std::f64::consts::PI;

    const DT: f64 = 1e-4;

    /// Where the first point of the route is at sample `i`.
    fn first_carabiner(o: &Outcome, i: usize) -> [f64; 3] {
        let width = o.point_samples.len() / o.samples.len();
        let p = &o.point_samples[i * width..i * width + 3];
        [p[0], p[1], p[2]]
    }

    fn close(actual: f64, expected: f64, rel: f64) -> bool {
        (actual - expected).abs() <= rel * expected.abs()
    }

    fn run(fall: &LeadFall, t_end: f64) -> Outcome {
        let o = simulate(fall, DT, t_end, 10).unwrap();
        // The odd step where the whole rope goes slack at once is allowed to
        // fall back to holding the rope still; more than that is a fault.
        let steps = (t_end / DT) as u64;
        assert!(
            o.solver.unsettled_steps * 3000 <= steps,
            "{}",
            o.solver.unsettled_steps
        );
        o
    }

    /// The paper's drop test, set up as a lead fall: no quickdraws, fixed belay.
    fn uiaa_as_lead_fall() -> LeadFall {
        LeadFall {
            rope: Rope::cobra(),
            climber_mass: 80.0,
            belay: Point::new(0.0, 10.0),
            belayer_mass: None,
            belayer_tether: None,
            belayer_start_speed: 0.0,
            belayer_step_back: 0.0,
            jump_height: 0.0,
            jump_delay: 0.0,
            sit_depth: 0.0,
            belayer_head_start: 0.0,
            belayer_drop: 0.0,
            belayer_fall_speed: 0.0,
            ledge_height: 0.0,
            ground_friction: DEFAULT_GROUND_FRICTION,
            device_slip_force: None,
            draws: vec![],
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            brakes: Vec::new(),
            friction_load_exponent: 0.0,
            height_above_last_draw: 2.0,
            slack: 0.6,
            friction: DEFAULT_FRICTION,
            g: G,
            wall_overhang: None,
            climber_body: None,
            belayer_body: None,
            climber_swing: None,
            climber_rock_friction: DEFAULT_CLIMBER_ROCK_FRICTION,
            wall_friction: DEFAULT_ROCK_FRICTION,
            wall_profile: Vec::new(),
        }
    }

    /// One quickdraw straight above a fixed belay, climber falling back down
    /// past it: the rope turns through 180° at the quickdraw.
    fn top_rope_style() -> LeadFall {
        LeadFall {
            belay: Point::new(0.0, 1.0),
            draws: vec![Point::new(0.0, 9.0)],
            height_above_last_draw: 1.0,
            slack: 0.5,
            ..uiaa_as_lead_fall()
        }
    }

    #[test]
    fn with_no_quickdraws_and_a_fixed_belay_it_is_the_drop_test() {
        let lead = run(&uiaa_as_lead_fall(), 1.5);
        let reference = drop::simulate(
            &Rope::cobra(),
            &drop::Fall::uiaa(),
            drop::SlackModel::Unilateral,
            DT,
            1.5,
            10,
        );
        assert!(close(lead.peak_climber_force, reference.peak_force, 1e-5));
        assert!(close(lead.t_peak, reference.t_peak, 1e-3));
        let stretch = lead.fall_distance - lead.free_fall;
        assert!(close(stretch, reference.max_stretch, 1e-6), "{stretch}");
        // The two integrate the rebound differently, so they agree less well there.
        assert!((lead.time_slack - reference.time_slack).abs() < 2e-3);
        let (a, b) = (
            lead.samples.last().unwrap(),
            reference.samples.last().unwrap(),
        );
        assert!((a.climber_force - b.tension).abs() < 1.0);
    }

    #[test]
    fn a_frictionless_route_behaves_like_one_straight_rope() {
        let fall = LeadFall {
            friction: 0.0,
            belayer_mass: None,
            ..LeadFall::example()
        };
        let lead = run(&fall, 1.0);
        let straight = drop::Fall {
            mass: fall.climber_mass,
            rope_length: fall.rope_out(),
            fall_height: fall.free_fall(),
            g: fall.g,
        };
        let reference = drop::simulate(
            &fall.rope,
            &straight,
            drop::SlackModel::Unilateral,
            DT,
            1.0,
            10,
        );
        // Equal up to the newton of drag at each of the six quickdraws.
        assert!((lead.peak_climber_force - reference.peak_force).abs() < 6.0 * DRAG_FLOOR);
        assert!(lead.peak_climber_force - lead.peak_belayer_force <= 6.0 * DRAG_FLOOR + 1.0);
    }

    #[test]
    fn tension_drops_across_a_quickdraw_by_the_capstan_ratio() {
        let fall = top_rope_style();
        let o = run(&fall, 1.0);
        let ratio = (fall.friction * PI).exp();
        // Exact up to the token drags of the solver, well under a newton.
        let expected = ratio * o.peak_belayer_force + DRAG_FLOOR;
        assert!((o.peak_climber_force - expected).abs() < 0.5);
        // The rope turns back on itself, so the quickdraw carries both strands.
        let both = o.peak_climber_force + o.peak_belayer_force;
        assert!((o.peak_draw_loads[0] - both).abs() < 1e-6);
    }

    /// Friction at every quickdraw takes tension off the rope on its way
    /// down to the belay, so the rope below stretches less and the fall is
    /// caught by less rope. For a rope that is a plain spring the paper's
    /// second part has it in closed form (Leuthäusser, "Physics of climbing
    /// ropes: impact forces, fall factors and rope drag", 2016): the rope
    /// acts like one of the length `l_n + l_(n-1)/r_(n-1) + ...`, each
    /// piece divided by every capstan ratio between it and the climber.
    /// The formula holds the pieces' lengths fixed, which a rope that
    /// stretches by a quarter does not (rope moves from piece to piece, and
    /// the model's force is then 4 to 5 % under the formula's), so the
    /// spring here is a hundred times as stiff as a rope.
    #[test]
    fn friction_along_the_route_shortens_the_rope_that_catches_as_the_closed_formula_says() {
        const STIFF: f64 = 2.0e6;
        let draws = vec![
            Point::new(0.0, 3.0),
            Point::new(1.0, 5.0),
            Point::new(0.0, 7.0),
            Point::new(1.0, 9.0),
        ];
        let fall = LeadFall {
            rope: Rope {
                name: "a plain spring",
                ea1: STIFF,
                ea3: 0.0,
                eta: 0.0,
            },
            belay: Point::new(0.0, 1.0),
            belayer_mass: None,
            climber_body: None,
            belayer_body: None,
            draws: draws.clone(),
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            height_above_last_draw: 1.5,
            slack: 0.0,
            friction: 0.2,
            friction_load_exponent: 0.0,
            ..LeadFall::example()
        };
        let o = run(&fall, 1.0);

        // the way of the rope at the peak: belay, quickdraws, straight down
        let mut way = vec![fall.belay];
        way.extend(draws.iter().copied());
        let top = *draws.last().unwrap();
        way.push(Point::new(top.x, top.y - 1.0));
        let direction = |a: Point, b: Point| {
            let (x, y) = (b.x - a.x, b.y - a.y);
            let length = x.hypot(y);
            (x / length, y / length, length)
        };
        let mut effective = fall.height_above_last_draw;
        let mut ratio = 1.0;
        let mut expected = Vec::new();
        for i in (1..way.len() - 1).rev() {
            let (ax, ay, length) = direction(way[i - 1], way[i]);
            let (bx, by, _) = direction(way[i], way[i + 1]);
            let turn = (ax * bx + ay * by).clamp(-1.0, 1.0).acos();
            ratio *= (fall.friction * turn).exp();
            effective += length / ratio;
            expected.push(1.0 / ratio);
        }
        let weight = fall.climber_mass * fall.g;
        let stiffness = fall.rope.ea1 / effective;
        let formula =
            weight + (weight * weight + 2.0 * weight * fall.free_fall() * stiffness).sqrt();
        assert!(
            close(o.peak_climber_force, formula, 0.01),
            "{} against the formula's {formula}",
            o.peak_climber_force
        );
        // with no friction the same fall is a fifth softer: all the rope stretches
        let whole = fall.rope.ea1 / fall.rope_out();
        let frictionless =
            weight + (weight * weight + 2.0 * weight * fall.free_fall() * whole).sqrt();
        assert!(formula > 1.15 * frictionless, "{formula} {frictionless}");
        // and piece by piece the tension is the climber's divided by every
        // ratio on the way, down to the belay
        let tensions = &o.span_tensions_at_peak;
        assert_eq!(tensions.len(), draws.len() + 1);
        expected.reverse();
        for (tension, share) in tensions.iter().zip(&expected) {
            assert!(
                close(*tension, share * o.peak_climber_force, 0.01),
                "{tension} against {}",
                share * o.peak_climber_force
            );
        }
    }

    #[test]
    fn the_climber_comes_to_rest_and_the_belayer_swings_under_the_first_quickdraw() {
        let fall = LeadFall::example();
        let o = run(&fall, 8.0);
        let last = o.samples.last().unwrap();
        assert!(last.climber_speed.abs() < 1e-3);
        assert!(close(last.climber_force, fall.climber_mass * fall.g, 1e-3));
        // The belayer, lifted, swings to and fro under the first quickdraw
        // like a pendulum. The swing dies down slowly, it stays centred under
        // the quickdraw (a metre in from where they stood), and over whole
        // swings the rope carries their weight.
        let swing = |from: f64, to: f64| {
            let part: Vec<(usize, &Sample)> = o
                .samples
                .iter()
                .enumerate()
                .filter(|(_, s)| s.t > from && s.t <= to)
                .collect();
            let n = part.len() as f64;
            let along = part.iter().map(|(_, s)| s.belayer_along);
            let (low, high) = (
                along.clone().fold(f64::INFINITY, f64::min),
                along.clone().fold(f64::NEG_INFINITY, f64::max),
            );
            let lift = part
                .iter()
                .map(|(_, s)| s.belayer_up)
                .fold(f64::INFINITY, f64::min);
            let carried = part
                .iter()
                .map(|&(i, s)| {
                    let (x, y) = (fall.belay.x - s.belayer_along, fall.belay.y + s.belayer_up);
                    let c = first_carabiner(&o, i);
                    s.belayer_force * (c[1] - y) / hyp(c[0] - x, c[1] - y)
                })
                .sum::<f64>()
                / n;
            (low, high, along.sum::<f64>() / n, lift, carried)
        };
        let (low, high, _, _, _) = swing(4.0, 6.0);
        let (last_low, last_high, _, _, _) = swing(6.0, 8.0);
        let (_, _, mean, lift, carried) = swing(4.0, 8.0);
        assert!(lift > 0.5, "{lift}");
        assert!(low < 0.5 && high > 1.5, "{low} {high}");
        assert!(last_high - last_low < high - low);
        assert!((mean - 1.0).abs() < 0.2, "{mean}");
        assert!(close(carried, 80.0 * fall.g, 0.03), "{carried}");
    }

    /// A belayer who stands nearly under the first bolt is lifted toward the
    /// first carabiner, which the rope holds out over them toward the second
    /// quickdraw: they swing out past where they stood.
    #[test]
    fn a_belayer_is_not_held_where_they_stood() {
        let fall = LeadFall {
            belay: Point::new(0.1, 1.0),
            ..LeadFall::example()
        };
        let o = run(&fall, 4.0);
        let back = o
            .samples
            .iter()
            .map(|s| s.belayer_along)
            .fold(f64::INFINITY, f64::min);
        assert!(back < -0.03 && o.belayer_lift > 1.5, "{back}");
    }

    #[test]
    fn a_lighter_belayer_is_lifted_further_and_softens_the_catch() {
        let heavy = run(
            &LeadFall {
                belayer_mass: Some(95.0),
                ..LeadFall::example()
            },
            3.0,
        );
        let light = run(
            &LeadFall {
                belayer_mass: Some(55.0),
                ..LeadFall::example()
            },
            3.0,
        );
        assert!(light.belayer_lift > heavy.belayer_lift + 0.2);
        assert!(light.peak_climber_force < heavy.peak_climber_force);
        assert!(light.fall_distance > heavy.fall_distance);
    }

    #[test]
    fn a_wandering_route_drags_more_than_a_straight_one() {
        let straight = LeadFall {
            draws: (0..6)
                .map(|i| Point::new(0.0, 3.0 + 2.0 * i as f64))
                .collect(),
            ..LeadFall::example()
        };
        let wandering = LeadFall {
            draws: (0..6)
                .map(|i| Point::new(if i % 2 == 0 { -0.8 } else { 0.8 }, 3.0 + 2.0 * i as f64))
                .collect(),
            ..LeadFall::example()
        };
        let (a, b) = (run(&straight, 3.0), run(&wandering, 3.0));
        // Drag shields the belayer and makes the catch harder for the climber.
        assert!(b.peak_belayer_force < 0.8 * a.peak_belayer_force);
        assert!(b.peak_climber_force > a.peak_climber_force);
        assert!(b.belayer_lift < a.belayer_lift);
    }

    #[test]
    fn a_slipping_device_caps_the_belayer_force_and_lengthens_the_fall() {
        let locked = LeadFall {
            belayer_mass: None,
            ..LeadFall::example()
        };
        let slipping = LeadFall {
            device_slip_force: Some(1200.0),
            ..locked.clone()
        };
        let (a, b) = (run(&locked, 3.0), run(&slipping, 3.0));
        assert!(a.peak_belayer_force > 1300.0);
        assert!(b.peak_belayer_force <= 1200.0 + 1.0);
        assert!(b.device_slip > 0.05);
        assert!(b.peak_climber_force < a.peak_climber_force);
        assert!(b.fall_distance > a.fall_distance);
        assert_eq!(a.device_slip, 0.0);
    }

    #[test]
    fn a_soft_catch_is_gentler_and_a_hard_catch_harsher() {
        let braced = run(&LeadFall::example(), 3.0);
        let soft = run(&LeadFall::example().with_catch(Catch::SOFT), 3.0);
        let hard = run(&LeadFall::example().with_catch(Catch::Hard), 3.0);
        assert!(soft.peak_climber_force < braced.peak_climber_force);
        assert!(hard.peak_climber_force > braced.peak_climber_force);
        assert!(soft.fall_distance > braced.fall_distance);
        assert!(hard.fall_distance < braced.fall_distance);
    }

    #[test]
    fn a_tether_stops_the_belayer() {
        let pinned = LeadFall {
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            ..LeadFall::example()
        };
        let free = run(&pinned, 3.0);
        let short = LeadFall {
            belayer_tether: Some(0.05),
            ..pinned
        };
        let tethered = run(&short, 3.0);
        assert!(free.belayer_travel > 0.8 && !free.belayer_reached_limit);
        assert!(close(tethered.belayer_travel, 0.05, 1e-9));
        assert!(tethered.belayer_reached_limit);
        assert!(tethered.peak_climber_force > free.peak_climber_force);
    }

    #[test]
    fn the_result_is_converged_in_time_step() {
        let fall = LeadFall::example();
        let coarse = simulate(&fall, 2e-4, 3.0, 5).unwrap();
        let fine = simulate(&fall, 2.5e-5, 3.0, 40).unwrap();
        assert!(close(
            coarse.peak_climber_force,
            fine.peak_climber_force,
            1e-3
        ));
        assert!(close(
            coarse.peak_belayer_force,
            fine.peak_belayer_force,
            1e-3
        ));
        assert!(close(coarse.fall_distance, fine.fall_distance, 1e-3));
        assert!(close(coarse.belayer_travel, fine.belayer_travel, 1e-2));
    }

    #[test]
    fn impossible_setups_are_refused() {
        let ok = LeadFall::example();
        let bad = [
            LeadFall {
                climber_mass: 0.0,
                ..ok.clone()
            },
            LeadFall {
                friction: -0.1,
                ..ok.clone()
            },
            LeadFall {
                slack: -1.0,
                ..ok.clone()
            },
            LeadFall {
                height_above_last_draw: 0.0,
                slack: 0.0,
                ..ok.clone()
            },
            LeadFall {
                draws: vec![],
                ..ok.clone()
            },
            LeadFall {
                draws: vec![ok.belay],
                ..ok.clone()
            },
            LeadFall {
                device_slip_force: Some(0.0),
                ..ok.clone()
            },
            LeadFall {
                climber_mass: 100.0,
                belayer_mass: Some(50.0),
                ..ok.clone()
            },
        ];
        for fall in &bad {
            assert!(simulate(fall, DT, 1.0, 10).is_err(), "{fall:?}");
        }
        assert!(simulate(&ok, 0.0, 1.0, 10).is_err());
    }

    /// Small deterministic random number generator, so the test below needs
    /// no dependency and always sees the same scenarios.
    struct Random(u64);

    impl Random {
        fn between(&mut self, low: f64, high: f64) -> f64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            low + (high - low) * (self.0 >> 11) as f64 / (1u64 << 53) as f64
        }
    }

    #[test]
    fn random_realistic_falls_run_cleanly_and_end_in_balance() {
        let mut random = Random(0x9E37_79B9_7F4A_7C15);
        let (mut steps, mut unsettled) = (0, 0);
        for case in 0..60 {
            let draws = random.between(1.0, 13.0) as usize;
            let mut height = random.between(0.8, 1.5);
            let belay = Point::new(random.between(0.3, 2.0), height);
            let mut points = Vec::new();
            for _ in 0..draws {
                height += random.between(1.0, 3.0);
                points.push(Point::new(random.between(-0.6, 0.6), height));
            }
            let climber_mass = random.between(50.0, 100.0);
            let lightest_belayer = 0.51 * climber_mass;
            let fall = LeadFall {
                rope: if case % 2 == 0 {
                    Rope::cobra()
                } else {
                    Rope::joker()
                },
                climber_mass,
                belay,
                belayer_mass: (case % 6 != 0).then(|| random.between(lightest_belayer, 100.0)),
                belayer_tether: (case % 5 == 0).then(|| random.between(0.3, 1.5)),
                belayer_start_speed: 0.0,
                belayer_step_back: 0.0,
                jump_height: 0.0,
                jump_delay: 0.0,
                sit_depth: 0.0,
                belayer_head_start: 0.0,
                belayer_drop: 0.0,
                belayer_fall_speed: 0.0,
                ledge_height: 0.0,
                ground_friction: random.between(0.3, 1.0),
                draw_length: random.between(0.0, 0.6),
                draw_lengths: Vec::new(),
                rock: Vec::new(),
                brakes: Vec::new(),
                friction_load_exponent: random.between(0.0, 0.3),
                device_slip_force: (case % 3 == 0).then(|| random.between(1500.0, 3500.0)),
                draws: points,
                height_above_last_draw: random.between(0.0, 3.0),
                slack: random.between(0.05, 1.5),
                friction: random.between(0.05, 0.4),
                g: G,
                wall_overhang: None,
                climber_body: None,
                belayer_body: None,
                climber_swing: None,
                climber_rock_friction: DEFAULT_CLIMBER_ROCK_FRICTION,
                wall_friction: DEFAULT_ROCK_FRICTION,
                wall_profile: Vec::new(),
            };
            let o = simulate(&fall, 2e-4, 6.0, 50).unwrap_or_else(|e| panic!("case {case}: {e}"));
            steps += 30_000;
            unsettled += o.solver.unsettled_steps;

            assert!(o.peak_climber_force.is_finite() && o.fall_distance.is_finite());
            assert!(o
                .samples
                .iter()
                .all(|s| s.climber_force >= 0.0 && s.belayer_force >= 0.0));
            if let Some(limit) = fall.device_slip_force {
                assert!(o.peak_belayer_force <= limit + 1.0, "case {case}");
            }
            if let Some(hit) = o.ground_hit {
                // A ground fall ends there, at the height of the harness.
                assert!(hit.speed > 0.0 && close(o.lowest_height, HARNESS_HEIGHT, 1e-9));
                continue;
            }
            // Catching a falling climber takes more than holding a hanging one.
            let weight = fall.climber_mass * fall.g;
            assert!(o.peak_climber_force > weight, "case {case}");
            // The climber ends up hanging at rest.
            let last = o.samples.last().unwrap();
            // unless a light belayer on a route with little drag is still
            // being hoisted, which is slow and steady.
            assert!(
                close(last.climber_force, weight, 0.02) || last.climber_speed.abs() > 0.01,
                "case {case}: {last:?}"
            );
        }
        // Steps the solver has to skip are rare: fewer than one in 20,000.
        assert!(
            unsettled * 20_000 < steps,
            "{unsettled} of {steps} steps unsettled"
        );
    }

    /// Turning the whole route about the vertical changes nothing, so offsets
    /// out from the wall and offsets along it must count exactly alike.
    #[test]
    fn sideways_offsets_count_like_outward_ones() {
        let outward = LeadFall::example();
        let mut sideways = outward.clone();
        let turn = |p: Point| Point::at(0.0, p.y, p.x);
        sideways.belay = turn(outward.belay);
        sideways.draws = outward.draws.iter().map(|&p| turn(p)).collect();

        let (a, b) = (run(&outward, 2.0), run(&sideways, 2.0));
        assert!(close(a.peak_climber_force, b.peak_climber_force, 1e-9));
        assert!(close(a.peak_belayer_force, b.peak_belayer_force, 1e-9));
        assert!(close(a.fall_distance, b.fall_distance, 1e-9));
        assert!(close(outward.rope_out(), sideways.rope_out(), 1e-12));
    }

    /// A route that wanders along the wall drags more than a straight one.
    #[test]
    fn wandering_sideways_adds_friction() {
        let mut straight = LeadFall::example();
        for draw in &mut straight.draws {
            draw.x = 0.0;
        }
        let mut wandering = straight.clone();
        for (i, draw) in wandering.draws.iter_mut().enumerate() {
            draw.z = if i % 2 == 0 { -0.8 } else { 0.8 };
        }
        let (a, b) = (run(&straight, 2.0), run(&wandering, 2.0));
        assert!(b.peak_belayer_force < a.peak_belayer_force);
        assert!(b.peak_climber_force > a.peak_climber_force);
    }

    /// The user's case: first quickdraw at hip height, belayer five metres
    /// out. The rope pulls level with the ground, so none of the belayer's
    /// weight hangs on it; only the grip of their shoes holds them.
    #[test]
    fn a_body_that_gives_softens_the_catch_and_delays_it() {
        let rigid = run(&LeadFall::example(), 4.0);
        let person = Some(Body::person());
        let soft = run(
            &LeadFall {
                climber_body: person,
                belayer_body: person,
                ..LeadFall::example()
            },
            4.0,
        );
        assert!(soft.peak_climber_force < 0.92 * rigid.peak_climber_force);
        assert!(soft.peak_belayer_force < 0.92 * rigid.peak_belayer_force);
        assert!(soft.t_peak > rigid.t_peak);
        assert!(soft.fall_distance > rigid.fall_distance);
        // It changes how the fall is caught, not where it ends: the climber
        // hangs with their weight on the rope either way.
        let weight = 80.0 * G;
        let last = soft.samples.last().unwrap();
        assert!(
            close(last.climber_force, weight, 0.02),
            "{}",
            last.climber_force
        );
        assert!(last.climber_speed.abs() < 0.05);
        assert!(soft.solver.unsettled_steps == 0);
        // One body alone does part of it.
        let climber_only = run(
            &LeadFall {
                climber_body: person,
                ..LeadFall::example()
            },
            4.0,
        );
        assert!(climber_only.peak_climber_force < rigid.peak_climber_force);
        assert!(climber_only.peak_climber_force > soft.peak_climber_force);
    }

    #[test]
    fn the_wall_stops_a_belayer_who_is_dragged_into_it() {
        // A slab: the face leans away, and the first carabiner hangs beyond
        // the foot of the wall. Without the wall the belayer is dragged to
        // right under it, through the rock.
        let tilt = -15.0_f64.to_radians();
        let on_the_face = |y: f64| Point::new(y * tilt.tan(), y);
        let open = LeadFall {
            belay: Point::new(2.5, 1.0),
            belayer_mass: Some(50.0),
            climber_mass: 90.0,
            draws: (0..6).map(|i| on_the_face(3.0 + 2.0 * i as f64)).collect(),
            ..LeadFall::example()
        };
        let walled = LeadFall {
            wall_overhang: Some(tilt),
            ..open.clone()
        };
        let (open_run, walled_run) = (run(&open, 3.0), run(&walled, 3.0));
        let distance_to_face = |o: &Outcome, fall: &LeadFall| {
            o.samples
                .iter()
                .map(|s| {
                    // The belayer runs straight at the wall here.
                    let x = fall.belay.x - s.belayer_along;
                    x - (fall.belay.y + s.belayer_up) * tilt.tan()
                })
                .fold(f64::INFINITY, f64::min)
        };
        assert!(distance_to_face(&open_run, &open) < 0.0);
        assert!(open_run.belayer_hit_wall.is_none());
        let closest = distance_to_face(&walled_run, &walled);
        assert!((closest - WALL_STANDOFF).abs() < 1e-6, "{closest}");
        assert!(walled_run.belayer_hit_wall.unwrap() > 1.0);
        assert!(walled_run.solver.unsettled_steps == 0);
        // Against the wall they are lifted instead of dragged on.
        assert!(walled_run.belayer_dragged < open_run.belayer_dragged);
        assert!(walled_run.belayer_lift > 0.3);

        // A wall nobody reaches changes nothing.
        let far = LeadFall {
            wall_overhang: Some(0.0),
            belay: Point::new(1.0, 1.0),
            ..LeadFall::example()
        };
        let (with, without) = (run(&far, 2.0), run(&LeadFall::example(), 2.0));
        if with.belayer_hit_wall.is_none() {
            assert_eq!(with.peak_climber_force, without.peak_climber_force);
        }
        let lying_flat = LeadFall {
            wall_overhang: Some(1.5),
            ..LeadFall::example()
        };
        assert!(simulate(&lying_flat, DT, 1.0, 10).is_err());
    }

    #[test]
    fn every_recorded_instant_has_the_tension_of_every_piece_of_rope() {
        let o = run(&LeadFall::example(), 2.0);
        let pieces = 7;
        assert_eq!(o.span_tension_samples.len(), pieces * o.samples.len());
        for (sample, tensions) in o.samples.iter().zip(o.span_tension_samples.chunks(pieces)) {
            assert_eq!(tensions[0], sample.belayer_force);
            assert_eq!(tensions[pieces - 1], sample.climber_force);
        }
        // At the peak the climber's piece carries the most and the tension
        // falls from quickdraw to quickdraw toward the belayer.
        let at_peak = o
            .span_tension_samples
            .chunks(pieces)
            .max_by(|a, b| a[pieces - 1].total_cmp(&b[pieces - 1]))
            .unwrap();
        assert!(at_peak.windows(2).all(|pair| pair[0] <= pair[1]));
    }

    fn low_first_draw() -> LeadFall {
        LeadFall {
            belay: Point::new(5.0, 1.0),
            draws: std::iter::once(Point::new(0.0, 1.0))
                .chain((0..6).map(|i| Point::new(0.0, 3.0 + 2.0 * i as f64)))
                .collect(),
            ..LeadFall::example()
        }
    }

    #[test]
    fn a_level_pull_drags_the_belayer_instead_of_lifting_them() {
        let o = run(&low_first_draw(), 3.0);
        assert_eq!(o.belayer_lift, 0.0);
        assert!(o.belayer_dragged > 0.3, "{}", o.belayer_dragged);
        // The belayer cannot hold more than the grip of their shoes for long,
        // so the catch is softer than with the same belayer under the route.
        let under = run(&LeadFall::example(), 3.0);
        assert!(o.peak_belayer_force < under.peak_belayer_force);
    }

    #[test]
    fn a_belayer_who_grips_well_enough_is_not_dragged() {
        let glued = LeadFall {
            ground_friction: 50.0,
            ..low_first_draw()
        };
        let fixed = LeadFall {
            belayer_mass: None,
            ..low_first_draw()
        };
        let (a, b) = (run(&glued, 3.0), run(&fixed, 3.0));
        assert_eq!(a.belayer_travel, 0.0);
        assert!(close(a.peak_climber_force, b.peak_climber_force, 1e-9));
    }

    #[test]
    fn the_belayer_is_not_lifted_until_the_pull_exceeds_their_weight() {
        // Straight under the first quickdraw, with a pull that stays below
        // the belayer's weight: they do not move at all.
        let fall = LeadFall {
            belay: Point::new(0.0, 1.0),
            climber_mass: 50.0,
            belayer_mass: Some(95.0),
            friction: 0.4,
            draws: (0..6)
                .map(|i| Point::new([0.0, 0.8, -0.8][i % 3], 3.0 + 2.0 * i as f64))
                .collect(),
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            ..LeadFall::example()
        };
        let o = run(&fall, 3.0);
        assert!(
            o.peak_belayer_force < 95.0 * fall.g,
            "{}",
            o.peak_belayer_force
        );
        assert_eq!(o.belayer_travel, 0.0);
    }

    #[test]
    fn a_fall_that_reaches_the_ground_ends_there() {
        // Two metres above a quickdraw that is only five metres up, with slack.
        let fall = LeadFall {
            draws: vec![Point::new(0.0, 5.0)],
            height_above_last_draw: 2.0,
            slack: 1.0,
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            ..LeadFall::example()
        };
        let o = run(&fall, 3.0);
        let hit = o.ground_hit.expect("the climber should reach the ground");
        assert!(hit.t > 0.0 && hit.speed > 2.0);
        assert!(close(o.lowest_height, HARNESS_HEIGHT, 1e-9));
        assert!(close(o.fall_distance, 7.0 - HARNESS_HEIGHT, 1e-9));
        let last = o.samples.last().unwrap();
        assert!(close(last.t, hit.t, 1e-9) && close(last.climber_height, HARNESS_HEIGHT, 1e-9));
        // The rope had started to slow the climber, so they land slower than
        // in an unroped fall from the same height.
        let unroped = (2.0 * fall.g * o.fall_distance).sqrt();
        assert!(hit.speed < unroped);
    }

    #[test]
    fn a_fall_that_lands_before_the_rope_comes_taut_is_reported_as_such() {
        let fall = LeadFall {
            draws: vec![Point::new(0.0, 3.0)],
            height_above_last_draw: 2.0,
            slack: 0.5,
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            ..LeadFall::example()
        };
        let o = simulate(&fall, DT, 3.0, 10).unwrap();
        let hit = o.ground_hit.unwrap();
        assert!(hit.t < 0.0);
        assert!(close(hit.speed, (2.0 * fall.g * 4.0).sqrt(), 1e-12));
        assert_eq!(o.peak_climber_force, 0.0);
        assert_eq!(o.samples.len(), 1);
    }

    #[test]
    fn a_belayer_pulled_into_the_first_quickdraw_is_stopped_there() {
        // A light belayer close under a low first quickdraw.
        let fall = LeadFall {
            belay: Point::new(0.5, 1.0),
            climber_mass: 95.0,
            belayer_mass: Some(50.0),
            draws: (0..6)
                .map(|i| Point::new(0.0, 2.5 + 2.0 * i as f64))
                .collect(),
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            ..LeadFall::example()
        };
        let o = simulate(&fall, DT, 3.0, 10).unwrap();
        let speed = o
            .belayer_hit_draw
            .expect("the belayer should hit the quickdraw");
        assert!(speed > 0.5 && o.belayer_reached_limit);
        // Never closer than the stop, and never through it.
        let (reach, rise) = (0.5, 1.5);
        for s in &o.samples {
            let gap = hyp(reach - s.belayer_along, rise - s.belayer_up);
            assert!(gap >= STOP_SHORT - 1e-9, "{gap}");
        }
    }

    /// A quickdraw is a sling: a light belayer hauled straight up into a
    /// long first quickdraw pushes its carabiner up the rope until the sling
    /// is taut, and is stopped [`STOP_SHORT`] below it, nearly its length
    /// above the bolt, not at the bolt. One hauled in from farther out
    /// swings in past the bolt; the sling holds the carabiner all the same.
    #[test]
    fn a_belayer_hauled_into_a_long_first_quickdraw_pushes_it_up_its_length() {
        for (length, belay_x) in [(1.0, 0.3), (1.0, 1.5), (0.25, 0.3), (1.0, 4.0)] {
            let fall = LeadFall {
                belay: Point::new(belay_x, 1.0),
                climber_mass: 100.0,
                belayer_mass: Some(55.0),
                draws: (0..5)
                    .map(|i| Point::new(0.0, 2.0 + 2.0 * i as f64))
                    .collect(),
                draw_length: 0.25,
                draw_lengths: vec![length, 0.25, 0.25, 0.25, 0.25],
                rock: Vec::new(),
                ..LeadFall::example()
            };
            let o = simulate(&fall, DT, 3.0, 10).unwrap();
            assert!(o.belayer_hit_draw.is_some(), "{length} {belay_x}");
            // The carabiner goes no farther from the bolt than the sling.
            for i in 0..o.samples.len() {
                let c = first_carabiner(&o, i);
                // (A sling gives a little under its load.)
                assert!(hyp(c[0], c[1] - 2.0) <= length + 2e-3);
            }
            if belay_x > 0.5 {
                // Hauled in from out there they swing in past the bolt.
                assert!(
                    o.belayer_dragged > belay_x,
                    "{belay_x}: {}",
                    o.belayer_dragged
                );
                continue;
            }
            // Highest harness above the bolt, 1 m above the belay.
            let top = o
                .samples
                .iter()
                .map(|s| s.belayer_up)
                .fold(f64::NEG_INFINITY, f64::max)
                - 1.0;
            // The rope runs up from them to the second quickdraw. They come
            // in from the side, so the carabiner they push swings a little
            // aside and lets them a little higher.
            assert!(
                (top - (length - STOP_SHORT)).abs() < 0.12,
                "{length} {belay_x}: {top}"
            );
        }
    }

    /// A light belayer four metres out, first quickdraw two metres above
    /// their harness. The rope starts at a shallow angle and pulls them in;
    /// as they come closer it steepens, takes the weight off their feet, and
    /// lifts them. There is no rock, and nothing stops them under the
    /// quickdraw: they swing in past it and up.
    #[test]
    fn a_belayer_far_out_is_pulled_in_first_and_lifted_once_the_rope_steepens() {
        let fall = LeadFall {
            belay: Point::new(4.0, 1.0),
            climber_mass: 90.0,
            belayer_mass: Some(55.0),
            draws: (0..6)
                .map(|i| Point::new(0.0, 3.0 + 2.0 * i as f64))
                .collect(),
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            ..LeadFall::example()
        };
        let o = simulate(&fall, DT, 3.0, 10).unwrap();
        let angle = |s: &Sample| (2.0 - s.belayer_up).atan2(4.0 - s.belayer_along);
        let lift_off = o
            .samples
            .iter()
            .find(|s| s.belayer_up > 0.0)
            .expect("lifted");
        // They were pulled over the ground before they left it, the rope
        // starting at 27°, and by the time they are highest they have swung
        // in past the quickdraw's plumb line.
        assert!(lift_off.belayer_along > 0.05, "{}", lift_off.belayer_along);
        assert!(angle(&o.samples[0]).to_degrees() < 28.0);
        let highest = o
            .samples
            .iter()
            .max_by(|a, b| a.belayer_up.total_cmp(&b.belayer_up))
            .unwrap();
        assert!(highest.belayer_up > 0.5 && highest.belayer_along > 4.0);
        // Lift-off is exactly when the upward part of the pull beats their weight.
        let before = o.samples.iter().rev().find(|s| s.t < lift_off.t).unwrap();
        let weight = 55.0 * fall.g;
        assert!(lift_off.belayer_force * angle(lift_off).sin() > 0.97 * weight);
        assert!(before.belayer_force * angle(before).sin() < 1.03 * weight);
        // While on the ground the upward part never exceeded their weight.
        for s in o.samples.iter().take_while(|s| s.t < lift_off.t) {
            assert!(s.belayer_force * angle(s).sin() <= 1.03 * weight);
        }
    }

    /// Bolts that zigzag half a metre to each side.
    fn zigzag(draw_length: f64) -> LeadFall {
        LeadFall {
            belay: Point::new(1.0, 1.0),
            draws: (0..6)
                .map(|i| Point::at(0.0, 3.0 + 2.0 * i as f64, [0.0, 0.5, -0.5][i % 3]))
                .collect(),
            draw_length,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            belayer_mass: None,
            ..LeadFall::example()
        }
    }

    #[test]
    fn each_quickdraw_can_have_its_own_length() {
        let all = zigzag(0.25);
        let same = LeadFall {
            draw_lengths: vec![0.25; 6],
            ..zigzag(0.6)
        };
        assert_eq!(
            run(&all, 2.0).peak_climber_force,
            run(&same, 2.0).peak_climber_force
        );
        // A longer last quickdraw lets the climber fall twice the difference
        // further, less what the rope below pulls it aside.
        let long_last = LeadFall {
            draw_lengths: vec![0.25, 0.25, 0.25, 0.25, 0.25, 0.6],
            ..zigzag(0.25)
        };
        let extra = long_last.free_fall() - all.free_fall();
        assert!(extra > 0.6 && extra <= 0.7 + 1e-9, "{extra}");
        // A longer one in the middle straightens the rope there instead.
        let long_middle = LeadFall {
            draw_lengths: vec![0.25, 0.25, 0.75, 0.25, 0.25, 0.25],
            ..zigzag(0.25)
        };
        let (a, b) = (survey(&all).unwrap(), survey(&long_middle).unwrap());
        assert!(b.turn_angles[2] < a.turn_angles[2] - 0.05);
        assert!(close(long_middle.free_fall(), all.free_fall(), 0.02));
        let short = LeadFall {
            draw_lengths: vec![0.25; 5],
            ..zigzag(0.25)
        };
        assert!(simulate(&short, DT, 1.0, 10).is_err());
    }

    /// A straight route whose rope is pushed out of line at one point by
    /// the rock, 0.4 m out from the wall.
    fn over_an_edge(friction: f64, out: f64) -> LeadFall {
        let mut draws: Vec<Point> = (0..5)
            .map(|i| Point::new(0.0, 3.0 + 2.5 * i as f64))
            .collect();
        draws[2] = Point::new(0.4, 8.0);
        let mut rock = vec![None; 5];
        rock[2] = Some(Rock {
            friction,
            out: Point::new(out, 0.0),
        });
        LeadFall {
            belay: Point::new(0.0, 1.0),
            draws,
            draw_length: 0.0,
            rock,
            ..LeadFall::example()
        }
    }

    #[test]
    fn rope_that_bends_over_rock_is_held_back_harder_than_by_a_carabiner() {
        let carabiner = run(
            &LeadFall {
                rock: Vec::new(),
                ..over_an_edge(0.0, 1.0)
            },
            3.0,
        );
        let rock = run(&over_an_edge(0.5, 1.0), 3.0);
        let smooth = run(&over_an_edge(0.0, 1.0), 3.0);
        // The belayer feels less of the fall and the climber more.
        assert!(rock.peak_belayer_force < 0.97 * carabiner.peak_belayer_force);
        assert!(rock.peak_climber_force > carabiner.peak_climber_force);
        assert!(smooth.peak_belayer_force > carabiner.peak_belayer_force);
        // Rope that would have to pull out of the rock has lifted off: the
        // point costs nothing, however rough the rock.
        let lifted = run(&over_an_edge(0.5, -1.0), 3.0);
        assert!(close(
            lifted.peak_belayer_force,
            smooth.peak_belayer_force,
            0.01
        ));
        // The tension ratio across the edge is the capstan ratio for rock.
        let fall = over_an_edge(0.5, 1.0);
        let angle = survey(&fall).unwrap().turn_angles[2];
        assert!(angle > 0.2 && angle < 0.5, "{angle}");
        assert!(close(
            survey(&fall).unwrap().hold_ratios[2],
            fall.capstan_ratio_for(0.5, angle, REFERENCE_TENSION),
            1e-12
        ));
        // A route of rock alone is refused.
        let mut all_rock = over_an_edge(0.5, 1.0);
        all_rock.rock = vec![all_rock.rock[2]; 5];
        assert!(simulate(&all_rock, DT, 1.0, 10).is_err());
    }

    #[test]
    fn rock_at_an_end_needs_the_outline_that_keeps_a_body_off_it() {
        // Rock below the first quickdraw, a belayer who can move, no outline.
        let below = LeadFall {
            wall_profile: Vec::new(),
            ..rock_at_an_end(true, Point::new(0.9, 2.5), 0.5)
        };
        assert!(below.belayer_mass.is_some());
        assert!(simulate(&below, DT, 1.0, 10).is_err());
        // Rock beyond the last quickdraw and a climber who swings, no outline.
        let beyond = LeadFall {
            climber_swing: Some(Swing {
                standoff: CLIMBER_STANDOFF,
                push_off: 0.0,
            }),
            ..rock_at_an_end(false, Point::new(0.6, 10.3), 0.5)
        };
        assert!(beyond.wall_profile.is_empty());
        assert!(simulate(&beyond, DT, 1.0, 10).is_err());
        // With no swing it is simulated.
        let still = LeadFall {
            climber_swing: None,
            ..beyond
        };
        assert!(simulate(&still, DT, 1.0, 10).is_ok());
    }

    /// Four quickdraws straight up a vertical wall, and a point of rock with
    /// friction `friction` at `at`, first or last in the route. Below the
    /// first quickdraw it is the tip of a bulge in the wall's outline.
    fn rock_at_an_end(first: bool, at: Point, friction: f64) -> LeadFall {
        let mut draws: Vec<Point> = (0..4)
            .map(|i| Point::new(0.0, 3.0 + 2.5 * i as f64))
            .collect();
        let mut rock = vec![None; 4];
        let edge = Some(Rock {
            friction,
            out: Point::new(1.0, 0.0),
        });
        let mut wall_profile = Vec::new();
        if first {
            draws.insert(0, at);
            rock.insert(0, edge);
            wall_profile = outline(&[
                (0.0, 0.0),
                (0.0, at.y - 0.3),
                (at.x, at.y),
                (0.0, at.y + 0.3),
                (0.0, 12.0),
            ]);
        } else {
            draws.push(at);
            rock.push(edge);
        }
        LeadFall {
            belay: Point::new(1.0, 1.0),
            draws,
            draw_length: 0.0,
            rock,
            wall_profile,
            ..LeadFall::example()
        }
    }

    #[test]
    fn a_bulge_between_the_belayer_and_the_first_quickdraw_holds_back_the_rope() {
        // The rope from the belayer comes up and is bent in over the bulge.
        let bulge = Point::new(0.9, 2.5);
        let rough = run(&rock_at_an_end(true, bulge, 0.5), 3.0);
        let smooth = run(&rock_at_an_end(true, bulge, 0.0), 3.0);
        // The engine finds the bulge in the outline for itself: the point
        // the fall names there is left out.
        let route = survey(&rock_at_an_end(true, bulge, 0.5)).unwrap();
        assert_eq!(route.turn_angles[0], 0.0);
        let [found] = route.rock[..] else {
            panic!("{:?}", route.rock);
        };
        assert!(found.turn_angle > 0.3 && found.before == 1, "{found:?}");
        assert!((found.at.x - 0.9).abs() < 1e-5 && (found.at.y - 2.5).abs() < 1e-5);
        assert!(found.hold_ratio > 1.1);
        assert!(rough.peak_belayer_force < 0.9 * smooth.peak_belayer_force);
        // A bump the rope runs past, clear of it, does nothing: the
        // belayer's rope runs straight to the first quickdraw, and only the
        // outline keeps them off the rock. A light belayer and a heavy
        // climber, so that the belayer is lifted past it, close.
        let bump = Point::new(0.1, 2.0);
        let past = LeadFall {
            belayer_mass: Some(50.0),
            climber_mass: 90.0,
            ..rock_at_an_end(true, bump, 0.5)
        };
        let bare = LeadFall {
            draws: past.draws[1..].to_vec(),
            rock: Vec::new(),
            ..past.clone()
        };
        let (past, bare) = (run(&past, 3.0), run(&bare, 3.0));
        assert!(past.samples.iter().any(|s| {
            hyp(1.0 - s.belayer_along - bump.x, 1.0 + s.belayer_up - bump.y) < STOP_SHORT
        }));
        for (a, b) in [
            (past.peak_belayer_force, bare.peak_belayer_force),
            (past.peak_climber_force, bare.peak_climber_force),
            (past.belayer_lift, bare.belayer_lift),
        ] {
            assert!(close(a, b, 1e-3), "{a} {b}");
        }
        // Pulled in, they move toward the first quickdraw's bolt, not the bulge.
        let aside = Route::new(&rock_at_an_end(true, Point::at(0.9, 2.5, 0.5), 0.5)).unwrap();
        assert_eq!(aside.heading, (-1.0, 0.0));
    }

    #[test]
    fn a_lip_below_the_climber_takes_the_rope_beyond_the_last_quickdraw() {
        let lip = Point::new(0.6, 10.3);
        let fall = rock_at_an_end(false, lip, 0.5);
        let plain = LeadFall {
            draws: fall.draws[..4].to_vec(),
            rock: Vec::new(),
            ..fall.clone()
        };
        let (with, without) = (survey(&fall).unwrap(), survey(&plain).unwrap());
        // The height above the last quickdraw is counted from its bolt, and
        // the rope paid out is the same: the lip takes some of it.
        assert!(close(with.start_height, without.start_height, 1e-12));
        assert!(close(with.rope_out, without.rope_out, 1e-12));
        let over = hyp(0.6_f64, 0.2);
        assert!(close(without.free_fall - with.free_fall, over - 0.2, 1e-9));
        assert!(with.turn_angles[4] > 1.0, "{}", with.turn_angles[4]);
        // The lip holds back the rope, so the last quickdraw and the
        // belayer feel less, and the top load is the last quickdraw's.
        let (rough, smooth) = (run(&fall, 3.0), run(&rock_at_an_end(false, lip, 0.0), 3.0));
        assert!(rough.peak_belayer_force < 0.8 * smooth.peak_belayer_force);
        let top = rough
            .samples
            .iter()
            .map(|s| s.top_draw_load)
            .fold(0.0, f64::max);
        assert!(close(top, rough.peak_draw_loads[3], 0.02), "{top}");
        // Rope that would pull out of the rock lifts off it.
        let under = rock_at_an_end(false, Point::new(-0.3, 10.3), 0.5);
        assert!(survey(&under).unwrap().turn_angles[4] == 0.0);
    }

    #[test]
    fn a_loaded_quickdraw_points_along_the_bisector_of_the_bend() {
        let fall = zigzag(0.25);
        let route = Route::new(&fall).unwrap();
        // What the rope is taken to pull with, and the quickdraw's weight
        // beside it.
        let rope_pull = WAY_PULL + crate::path::SLACK_PULL;
        let weight = crate::path::DRAW_WEIGHT / rope_pull;
        for (i, &bolt) in fall.draws.iter().enumerate() {
            let here = route.path.carabiner(i);
            let sling = sub(here, [bolt.x, bolt.y, bolt.z]);
            // A sling gives a little under its load.
            let length = norm(sling);
            assert!(close(length, 0.25, 1e-2) && length >= 0.25, "{length}");
            let below = toward(
                here,
                if i == 0 {
                    route.belay
                } else {
                    route.path.carabiner(i - 1)
                },
            );
            let above = toward(
                here,
                if i == 5 {
                    route.climber
                } else {
                    route.path.carabiner(i + 1)
                },
            );
            let pull = along(along(below, above, 1.0), DOWN, weight);
            // No part of the pull is left pushing the quickdraw sideways.
            let outward = dot(pull, sling) / length;
            let sideways = norm(along(pull, sling, -outward / length));
            assert!(sideways < 1e-6, "quickdraw {i}: {sideways}");
            assert!(outward > 0.0);
        }
    }

    #[test]
    fn longer_quickdraws_straighten_a_zigzag_and_cut_the_drag() {
        let turned = |length: f64| -> f64 {
            let route = Route::new(&zigzag(length)).unwrap();
            (0..5).map(|i| route.turn_angle(i)).sum()
        };
        let (pinned, sport, extended) = (turned(0.0), turned(0.25), turned(0.75));
        assert!(
            sport < 0.75 * pinned && extended < 0.5 * sport,
            "{pinned} {sport} {extended}"
        );

        let (a, b) = (run(&zigzag(0.0), 2.0), run(&zigzag(0.75), 2.0));
        // Less drag passes more of the climber's load on to the belay.
        let share = |o: &Outcome| o.peak_belayer_force / o.peak_climber_force;
        assert!(share(&b) > 1.2 * share(&a), "{} {}", share(&a), share(&b));
    }

    #[test]
    fn the_free_fall_is_measured_from_the_carabiner_not_the_bolt() {
        let (pinned, sport) = (zigzag(0.0), zigzag(0.25));
        assert!(close(pinned.free_fall(), 3.5, 1e-12));
        // The last carabiner hangs a quickdraw's length below its bolt, a
        // little less where the rope below pulls it aside.
        let extra = sport.free_fall() - 3.5;
        assert!(extra > 0.4 && extra <= 0.5 + 1e-12, "{extra}");
        let o = run(&sport, 2.0);
        assert!(close(o.free_fall, sport.free_fall(), 1e-12));
        // Straightened, the taut path is shorter, even with the extra to the carabiner.
        assert!(sport.rope_out() < pinned.rope_out() + 0.25);
    }

    #[test]
    fn friction_falls_as_the_load_rises() {
        let fall = LeadFall::example();
        let coefficient = |tension: f64| fall.capstan_ratio(0.01, tension).ln() / 0.01;
        assert!(close(coefficient(REFERENCE_TENSION), 0.17, 1e-3));
        // Kane's rings under 36 kg (0.20 to 0.34), Manning's aluminium edge
        // under 111 N (0.48), and the floor below 100 N.
        assert!((coefficient(353.0) - 0.30).abs() < 0.01);
        assert!((coefficient(111.0) - 0.45).abs() < 0.01);
        assert!(close(coefficient(1.0), coefficient(TENSION_FLOOR), 1e-12));
        assert!(coefficient(8000.0) < 0.13);
        // Over half a turn at the reference load it is close to the plain
        // capstan value, a little under because the load rises on the way round.
        let half_turn = fall.capstan_ratio(PI, REFERENCE_TENSION);
        assert!(half_turn < (0.17 * PI).exp() && half_turn > 0.95 * (0.17 * PI).exp());
        let plain = LeadFall {
            friction_load_exponent: 0.0,
            ..fall
        };
        assert_eq!(plain.capstan_ratio(PI, 50.0), (0.17 * PI).exp());
    }

    #[test]
    fn the_quick_friction_arithmetic_matches_the_exact_one() {
        let fall = LeadFall::example();
        let quick = Friction::new(&fall, 1);
        let mut random = Random(0x1234_5678_9ABC_DEF1);
        for _ in 0..2000 {
            let (angle, tension) = (random.between(0.0, PI), random.between(0.0, 15_000.0));
            let exact = fall.capstan_ratio(angle, tension);
            assert!(
                close(quick.ratio(fall.friction, angle, tension), exact, 1e-5),
                "{angle} {tension}"
            );
            let cosine = random.between(-1.0, 1.0);
            assert!((quick_acos(cosine) - cosine.acos()).abs() < 7e-5);
        }
    }

    #[test]
    fn a_jump_without_a_rope_reaches_the_height_it_is_named_for() {
        // A climber so light and a rope so slack-free that it never pulls
        // hard: fix the belay's rope out of the way by making the pull tiny.
        let fall = LeadFall {
            climber_mass: 1.0,
            belayer_mass: Some(80.0),
            belay: Point::new(0.0, 1.0),
            draws: vec![Point::new(0.0, 12.0)],
            draw_length: 0.0,
            draw_lengths: Vec::new(),
            rock: Vec::new(),
            friction: 0.0,
            ..LeadFall::example()
        }
        .with_catch(Catch::SOFT);
        let o = simulate(&fall, DT, 1.5, 10).unwrap();
        // The legs straighten at half the take-off speed for the length of
        // the push (0.30 m for a 0.3 m jump), then the body flies the jump's
        // height more. One kilogram on the rope adds a few centimetres at most.
        let push = 0.5 * (2.0 * G * DEFAULT_JUMP_HEIGHT).sqrt() * JUMP_PUSH_TIME;
        let rise = push + DEFAULT_JUMP_HEIGHT;
        assert!(
            o.belayer_lift > rise - 0.02 && o.belayer_lift < rise + 0.11,
            "{} against {rise}",
            o.belayer_lift
        );
    }

    #[test]
    fn jumping_lifts_the_belayer_much_further_and_softens_the_catch() {
        let braced = run(&LeadFall::example(), 3.0);
        let soft = run(&LeadFall::example().with_catch(Catch::SOFT), 3.0);
        assert!(soft.belayer_lift > braced.belayer_lift + 0.1);
        assert!(soft.peak_climber_force < 0.95 * braced.peak_climber_force);
    }

    #[test]
    fn a_small_hop_is_nearly_a_standing_belayer() {
        // The legs carry the weight the rope does not, so a jump that
        // shrinks to nothing shrinks to standing still.
        let braced = run(&LeadFall::example(), 3.0);
        let hop = LeadFall {
            jump_height: 0.001,
            ..LeadFall::example().with_catch(Catch::SOFT)
        };
        let hop = run(&hop, 3.0);
        assert!(close(
            hop.peak_climber_force,
            braced.peak_climber_force,
            0.03 * braced.peak_climber_force
        ));
        // At the end of the push the belayer is no faster than the legs
        // alone would have made them, plus what the rope added while it
        // pulled harder than they weigh.
        let soft = simulate(&LeadFall::example().with_catch(Catch::SOFT), DT, 3.0, 10).unwrap();
        let take_off = (2.0 * G * DEFAULT_JUMP_HEIGHT).sqrt();
        let fastest = soft
            .samples
            .windows(2)
            .take_while(|w| w[1].t <= JUMP_PUSH_TIME)
            .map(|w| (w[1].belayer_up - w[0].belayer_up) / (w[1].t - w[0].t))
            .fold(0.0, f64::max);
        assert!(fastest < take_off + 0.7, "{fastest}");
    }

    #[test]
    fn a_jump_begun_early_frees_rope_and_runs_cleanly() {
        let on_time = LeadFall::example().with_catch(Catch::SOFT);
        let early = LeadFall {
            jump_delay: -0.15,
            ..on_time.clone()
        };
        // 0.15 s of pushing has lifted the belayer some 0.14 m, and the
        // climber falls about that much further.
        let extra = early.free_fall() - on_time.free_fall();
        assert!(extra > 0.08 && extra < 0.16, "{extra}");
        assert!(close(early.rope_out(), on_time.rope_out(), 1e-9));
        let o = run(&early, 3.0);
        assert!(o.solver.unsettled_steps == 0);
        assert!(o.peak_climber_force < run(&LeadFall::example(), 3.0).peak_climber_force);
    }

    #[test]
    fn a_heavier_belayer_makes_a_hard_catch_harder() {
        let peak = |mass: f64, catch: Catch| {
            let fall = LeadFall {
                belayer_mass: Some(mass),
                ..LeadFall::example()
            };
            run(&fall.with_catch(catch), 3.0).peak_climber_force
        };
        let mut last = 0.0;
        for mass in [60.0, 85.0, 120.0] {
            let (braced, hard) = (peak(mass, Catch::Braced), peak(mass, Catch::Hard));
            // Sitting down just before the rope comes taut costs the
            // climber a good 5 % more than a belayer who stands still.
            assert!(hard > 1.05 * braced, "{mass}: {hard} {braced}");
            assert!(hard > last);
            last = hard;
        }
    }

    #[test]
    fn sitting_down_pulls_against_the_fall() {
        let braced = run(&LeadFall::example(), 3.0);
        let hard = simulate(&LeadFall::example().with_catch(Catch::Hard), DT, 3.0, 10).unwrap();
        assert!(hard.peak_climber_force > braced.peak_climber_force);
        assert!(hard.fall_distance < braced.fall_distance);
        // The harness goes down before the rope takes it up again.
        let lowest = hard
            .samples
            .iter()
            .map(|s| s.belayer_up)
            .fold(0.0, f64::min);
        assert!(
            (-DEFAULT_SIT_DEPTH - 1e-12..-0.03).contains(&lowest),
            "{lowest}"
        );
    }

    #[test]
    fn a_rescue_run_shortens_the_fall_by_the_rope_it_takes_in() {
        let braced = LeadFall::example();
        let rescue = LeadFall::example().with_rescue(0.3, 0.0);
        let taken_in = braced.free_fall() - rescue.free_fall();
        assert!(
            taken_in > 0.05 && taken_in < rescue.belayer_head_start,
            "{taken_in}"
        );
        assert!(close(braced.rope_out(), rescue.rope_out(), 1e-9));
        // The belayer set off 0.3 s after the climber and is where a runner
        // gaining 3 m/s each second would be when the rope comes taut.
        let taut = (2.0 * rescue.free_fall() / rescue.g).sqrt();
        assert!(close(
            rescue.belayer_head_start,
            1.5 * (taut - 0.3).powi(2),
            1e-6
        ));
        assert!(close(-rescue.belayer_start_speed, 3.0 * (taut - 0.3), 1e-6));

        let (a, b) = (run(&braced, 3.0), simulate(&rescue, DT, 3.0, 10).unwrap());
        assert!(b.fall_distance < a.fall_distance);
        assert!(b.peak_climber_force > a.peak_climber_force);
        assert!(close(
            b.samples[0].belayer_along,
            -rescue.belayer_head_start,
            1e-12
        ));
    }

    #[test]
    fn jumping_off_a_ledge_takes_in_far_more_rope_than_running() {
        let run_out = LeadFall::example().with_rescue(0.3, 0.0);
        let jump_off = LeadFall::example().with_rescue(0.3, 4.0);
        // Falling beats running: more rope in, and a falling belayer at the end.
        assert!(jump_off.free_fall() < run_out.free_fall() - 0.3);
        assert!(jump_off.belayer_drop > 0.8 && jump_off.belayer_fall_speed > 3.5);
        // The belayer fell for as long as the climber did, less the reaction.
        let taut = (2.0 * jump_off.free_fall() / jump_off.g).sqrt();
        assert!(close(
            jump_off.belayer_drop,
            0.5 * jump_off.g * (taut - 0.3).powi(2),
            1e-6
        ));

        let (a, b) = (
            simulate(&run_out, DT, 3.0, 10).unwrap(),
            simulate(&jump_off, DT, 3.0, 10).unwrap(),
        );
        assert!(b.fall_distance < a.fall_distance - 0.5);
        // The belayer keeps falling after the rope comes taut, then is hauled back up.
        let lowest = b.samples.iter().map(|s| s.belayer_up).fold(0.0, f64::min);
        assert!(
            lowest < -jump_off.belayer_drop - 0.02 && lowest >= -4.0 - 1e-9,
            "{lowest}"
        );
        // Better reflexes take in more.
        let quick = LeadFall::example().with_rescue(0.15, 4.0);
        assert!(quick.free_fall() < jump_off.free_fall());
    }

    #[test]
    fn a_rescue_catch_can_keep_a_climber_off_the_ground() {
        // Low on the route with a lot of slack out.
        let low = LeadFall {
            belay: Point::new(2.0, 1.0),
            draws: vec![Point::new(0.0, 3.0), Point::new(0.0, 5.0)],
            height_above_last_draw: 1.0,
            slack: 1.2,
            ..LeadFall::example()
        };
        let braced = simulate(&low, DT, 3.0, 10).unwrap();
        let rescue = simulate(&low.clone().with_rescue(0.3, 3.0), DT, 3.0, 10).unwrap();
        assert!(
            braced.ground_hit.is_some(),
            "lowest {}",
            braced.lowest_height
        );
        assert!(
            rescue.ground_hit.is_none(),
            "lowest {}",
            rescue.lowest_height
        );
    }

    #[test]
    fn a_belayer_right_under_the_first_bolt_is_caught_like_their_neighbours() {
        // A 25 degree overhang, first bolt 1.48 m out from the foot of the
        // wall. The loaded quickdraw swings out past a belayer who stands
        // just beyond the point under the bolt. They are caught like their
        // neighbours: the same peak within 3 %, no unsettled steps, lifted.
        let (sin, cos) = 25.0_f64.to_radians().sin_cos();
        let wall = |belay_x: f64| LeadFall {
            climber_mass: 75.0,
            belayer_mass: Some(85.0),
            belay: Point::new(belay_x, 1.0),
            draws: [3.5, 5.5, 7.5, 9.5, 11.5, 13.5]
                .iter()
                .map(|&along| Point::new(along * sin, along * cos))
                .collect(),
            ..LeadFall::example()
        };
        let beside = simulate(&wall(1.3), DT, 2.5, 100).unwrap();
        for belay_x in [1.48, 1.5, 1.55, 1.6, 1.7] {
            let under = simulate(&wall(belay_x), DT, 2.5, 100).unwrap();
            assert!(
                under.solver.unsettled_steps == 0,
                "{belay_x}: {} unsettled steps",
                under.solver.unsettled_steps
            );
            let ratio = under.peak_climber_force / beside.peak_climber_force;
            assert!((0.97..1.03).contains(&ratio), "{belay_x}: {ratio}");
            assert!(
                under.belayer_lift > 1.0,
                "{belay_x}: {}",
                under.belayer_lift
            );
        }
    }

    #[test]
    fn every_piece_of_rope_between_quickdraws_has_its_own_tension_and_stretch() {
        // A route that zigzags a metre left and right, with a fixed belay so
        // that the angles hold still.
        let fall = LeadFall {
            belayer_mass: None,
            draws: (0..6)
                .map(|i| {
                    let side = if i % 2 == 0 { -1.0 } else { 1.0 };
                    Point::at(0.0, 3.0 + 2.0 * i as f64, side)
                })
                .collect(),
            ..LeadFall::example()
        };
        let angles = survey(&fall).unwrap().turn_angles;
        let o = run(&fall, 1.0);
        let (tension, strain) = (&o.span_tensions_at_peak, &o.span_strains_at_peak);
        assert_eq!(tension.len(), 7);
        assert_eq!(tension[6], o.peak_climber_force);
        for k in 0..6 {
            // While the climber loads the rope it slides up through every
            // quickdraw, so each holds back exactly what its friction can:
            // the piece above carries the capstan ratio times the one below.
            let ratio = fall.capstan_ratio(angles[k], tension[k]);
            assert!(ratio > 1.2, "quickdraw {k}: {ratio}");
            let expected = ratio * tension[k] + DRAG_FLOOR;
            assert!(
                (tension[k + 1] / expected - 1.0).abs() < 0.01,
                "quickdraw {k}: {} against {expected}",
                tension[k + 1]
            );
            // Less tension, less stretch.
            assert!(strain[k] < strain[k + 1]);
        }
        // Each piece is stretched as far as the rope law says its own tension
        // stretches it. This is still the first loading, without damping.
        for i in 0..7 {
            let expected = fall.rope.static_strain(tension[i]);
            assert!(
                (strain[i] / expected - 1.0).abs() < 0.01,
                "piece {i}: {} against {expected}",
                strain[i]
            );
        }
        // The piece at the belayer carries under a third of the climber's.
        assert!(tension[0] < 0.3 * tension[6], "{tension:?}");
    }

    /// A sport route on a wall that overhangs by `degrees`, with people who
    /// give in the harness and a climber who swings.
    fn on_an_overhang(degrees: f64, belayer: f64, push_off: f64) -> LeadFall {
        let tilt = degrees.to_radians();
        LeadFall {
            climber_mass: 75.0,
            belay: Point::new(1.5, 1.0),
            belayer_mass: Some(belayer),
            draws: (0..6)
                .map(|i| {
                    let up = 3.5 + 2.0 * i as f64;
                    Point::new(up * tilt.sin(), up * tilt.cos())
                })
                .collect(),
            wall_overhang: Some(tilt),
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            climber_swing: Some(Swing {
                standoff: CLIMBER_STANDOFF,
                push_off,
            }),
            ..LeadFall::example()
        }
    }

    fn into_the_wall(fall: &LeadFall) -> f64 {
        run(fall, 4.0).climber_hit_wall.map_or(0.0, |hit| hit.speed)
    }

    #[test]
    fn a_climber_right_under_the_carabiner_swings_nowhere() {
        // Everything on one plumb line and no push: the swing has nothing to
        // work with and the fall is the one straight down.
        let straight = LeadFall {
            belay: Point::new(0.0, 1.0),
            draws: (0..4)
                .map(|i| Point::new(0.0, 3.0 + 2.0 * i as f64))
                .collect(),
            ..LeadFall::example()
        };
        let swinging = LeadFall {
            climber_swing: Some(Swing {
                standoff: 0.0,
                push_off: 0.0,
            }),
            ..straight.clone()
        };
        let (a, b) = (run(&straight, 3.0), run(&swinging, 3.0));
        assert!(close(a.free_fall, b.free_fall, 1e-9));
        assert!(close(a.peak_climber_force, b.peak_climber_force, 1e-6));
        assert!(close(a.peak_belayer_force, b.peak_belayer_force, 1e-6));
        assert!(close(a.fall_distance, b.fall_distance, 1e-6));
        assert!(b.climber_hit_wall.is_none());
        assert!(b.samples.iter().all(|s| s.climber_out.abs() < 1e-9));
    }

    #[test]
    fn the_rope_runs_at_a_slant_to_a_climber_out_from_the_carabiner() {
        let swinging = on_an_overhang(20.0, 80.0, 0.0);
        let straight = LeadFall {
            climber_swing: None,
            ..swinging.clone()
        };
        // The last carabiner as it hangs before the fall: as under a
        // climber who falls plumb.
        let top = Route::new(&straight).unwrap().path.carabiner(5);
        let mut route = Route::new(&swinging).unwrap();
        let above = route.start_height - top[1];
        // The climber starts the standoff out from the rock at their height.
        let out =
            route.start_height * swinging.wall_overhang.unwrap().tan() + CLIMBER_STANDOFF - top[0];
        assert!(out > 0.7, "{out}");
        // That takes more rope than the height alone...
        let extra = swinging.rope_out() - straight.rope_out();
        assert!(close(extra, hyp(out, above) - above, 1e-3), "{extra}");
        // ...and it comes taut when none of it is left over, which is
        // sooner below the carabiner than straight down would be.
        let RopeTo { left, top, .. } = route.rope_to(route.climber);
        assert!(left.abs() < 1e-9, "{left}");
        let reach = *route.path.lengths().last().unwrap();
        let drop = top[1] - route.climber[1];
        assert!(drop > 0.0 && drop < reach - 0.05, "{drop} {reach}");
        // With no push they have fallen plumb.
        assert!(close(
            route.taut.unwrap().x,
            route.start_out.unwrap(),
            1e-12
        ));
    }

    #[test]
    fn a_harder_catch_swings_the_climber_into_the_wall_faster() {
        let braced = on_an_overhang(10.0, 85.0, 0.0);
        let soft = into_the_wall(&braced.clone().with_catch(Catch::SOFT));
        let hard = into_the_wall(&braced.clone().with_catch(Catch::Hard));
        let braced = into_the_wall(&braced);
        assert!(soft > 0.5 && soft < 0.8 * braced, "{soft} {braced}");
        assert!(hard > 1.1 * braced, "{hard} {braced}");
        // The rope's pull tells the catches apart far less than the wall does.
        assert!(hard / soft > 1.6, "{hard} {soft}");
    }

    #[test]
    fn a_heavier_belayer_swings_the_climber_into_the_wall_faster() {
        let light = into_the_wall(&on_an_overhang(10.0, 60.0, 0.0));
        let heavy = into_the_wall(&on_an_overhang(10.0, 120.0, 0.0));
        assert!(heavy > 1.4 * light, "{heavy} {light}");
        // Their pulls on the climber differ by far less.
        let pull = |belayer| run(&on_an_overhang(10.0, belayer, 0.0), 4.0).peak_climber_force;
        assert!(pull(120.0) < 1.2 * pull(60.0));
    }

    #[test]
    fn pushing_off_brings_the_climber_back_harder() {
        let slipped = into_the_wall(&on_an_overhang(10.0, 85.0, 0.0));
        let pushed = into_the_wall(&on_an_overhang(10.0, 85.0, 1.0));
        assert!(pushed > 2.0 * slipped, "{pushed} {slipped}");
        // Out from the wall the rope catches them at more of a slant, and
        // so a little sooner and a little more gently.
        let (a, b) = (
            run(&on_an_overhang(10.0, 85.0, 0.0), 4.0),
            run(&on_an_overhang(10.0, 85.0, 1.0), 4.0),
        );
        assert!(b.free_fall < a.free_fall - 0.2);
        assert!(b.peak_climber_force < a.peak_climber_force);
    }

    #[test]
    fn under_a_steep_overhang_a_soft_catch_keeps_the_climber_off_the_rock() {
        let steep = on_an_overhang(20.0, 85.0, 0.0);
        let soft = run(&steep.clone().with_catch(Catch::SOFT), 4.0);
        let hard = run(&steep.with_catch(Catch::Hard), 4.0);
        assert!(soft.climber_hit_wall.is_none());
        assert!(hard.climber_hit_wall.is_some_and(|hit| hit.speed > 1.5));
    }

    #[test]
    fn the_wall_keeps_a_swinging_climber_out_and_the_swing_dies_on_it() {
        for degrees in [0.0, 10.0] {
            let fall = on_an_overhang(degrees, 85.0, 1.0);
            let slope = fall.wall_overhang.unwrap().tan();
            let o = run(&fall, 12.0);
            for s in &o.samples {
                let clear = s.climber_out - s.climber_height * slope;
                assert!(clear > CLIMBER_STANDOFF - 1e-9, "{degrees}: {clear}");
            }
            // The first meeting is the hardest, and it is over within the
            // first seconds; after that they hang, or tap the rock.
            let hit = o.climber_hit_wall.unwrap();
            assert!(hit.t < 2.0 && hit.speed > 2.0, "{degrees}: {hit:?}");
            let last = o.samples.last().unwrap();
            assert!(
                last.climber_speed.abs() < 0.3,
                "{degrees}: {}",
                last.climber_speed
            );
        }
    }

    #[test]
    fn the_swing_is_converged_in_time_step() {
        let fall = on_an_overhang(10.0, 85.0, 0.5).with_catch(Catch::Hard);
        let coarse = simulate(&fall, 2e-4, 4.0, 10).unwrap();
        let fine = simulate(&fall, 5e-5, 4.0, 10).unwrap();
        let (a, b) = (
            coarse.climber_hit_wall.unwrap(),
            fine.climber_hit_wall.unwrap(),
        );
        assert!(close(a.speed, b.speed, 0.01), "{a:?} {b:?}");
        assert!(close(
            coarse.peak_climber_force,
            fine.peak_climber_force,
            0.005
        ));
    }

    #[test]
    fn a_swing_is_refused_where_it_describes_nothing() {
        let swing = Some(Swing {
            standoff: CLIMBER_STANDOFF,
            push_off: 0.0,
        });
        let slab = LeadFall {
            wall_overhang: Some(-0.2),
            climber_swing: swing,
            ..LeadFall::example()
        };
        assert!(simulate(&slab, DT, 1.0, 10).is_err());
        let bare = LeadFall {
            draws: Vec::new(),
            climber_swing: swing,
            ..LeadFall::example()
        };
        assert!(simulate(&bare, DT, 1.0, 10).is_err());
        let backwards = LeadFall {
            climber_swing: Some(Swing {
                standoff: CLIMBER_STANDOFF,
                push_off: -1.0,
            }),
            ..LeadFall::example()
        };
        assert!(simulate(&backwards, DT, 1.0, 10).is_err());
    }

    fn outline(points: &[(f64, f64)]) -> Vec<Point> {
        points.iter().map(|&(x, y)| Point::new(x, y)).collect()
    }

    fn same(a: f64, b: f64) -> bool {
        (a - b).abs() <= 1e-9 * a.abs().max(1.0)
    }

    #[test]
    fn an_outline_of_one_straight_section_is_the_plane() {
        // Swinging climbers on overhangs, hard catches so that they meet it.
        for degrees in [0.0, 10.0, 30.0, 45.0] {
            let plane = LeadFall {
                climber_swing: Some(Swing {
                    standoff: CLIMBER_STANDOFF,
                    push_off: 0.5,
                }),
                ..on_an_overhang(degrees, 85.0, 0.5)
            }
            .with_catch(Catch::Hard);
            let tilt = plane.wall_overhang.unwrap();
            let rock = LeadFall {
                wall_overhang: None,
                wall_profile: outline(&[(0.0, 0.0), (30.0 * tilt.tan(), 30.0)]),
                ..plane.clone()
            };
            let (a, b) = (run(&plane, 3.0), run(&rock, 3.0));
            // The same but for the rounding in the rope's way, which the
            // rope answers with a force.
            let same = |a: f64, b: f64| close(a, b, 1e-6);
            assert!(
                same(a.peak_climber_force, b.peak_climber_force),
                "{degrees}"
            );
            assert!(
                same(a.peak_belayer_force, b.peak_belayer_force),
                "{degrees}"
            );
            assert!(same(a.fall_distance, b.fall_distance), "{degrees}");
            let (x, y) = (a.climber_hit_wall.unwrap(), b.climber_hit_wall.unwrap());
            assert!(
                x.t == y.t && same(x.speed, y.speed),
                "{degrees}: {x:?} {y:?}"
            );
            assert!(b.climber_swings);
        }
        // A belayer dragged into a slab, as in the test of the plane.
        let tilt = -15.0_f64.to_radians();
        let slab = LeadFall {
            belay: Point::new(2.5, 1.0),
            belayer_mass: Some(50.0),
            climber_mass: 90.0,
            draws: (0..6)
                .map(|i| {
                    let y = 3.0 + 2.0 * i as f64;
                    Point::new(y * tilt.tan(), y)
                })
                .collect(),
            wall_overhang: Some(tilt),
            ..LeadFall::example()
        };
        let rock = LeadFall {
            wall_overhang: None,
            wall_profile: outline(&[(0.0, 0.0), (20.0 * tilt.tan(), 20.0)]),
            ..slab.clone()
        };
        let (a, b) = (run(&slab, 3.0), run(&rock, 3.0));
        // On both the quickdraws lie on the slab, not in it.
        let face = [[0.0, 0.0], [20.0 * tilt.tan(), 20.0]];
        let swung = |fall: &LeadFall| quickdraws_in_rock(&Route::new(fall).unwrap(), &face);
        assert!(!swung(&slab) && !swung(&rock));
        assert!(close(
            b.belayer_hit_wall.unwrap(),
            a.belayer_hit_wall.unwrap(),
            0.002
        ));
        assert!(close(b.belayer_lift, a.belayer_lift, 0.002));
        assert!(close(b.belayer_dragged, a.belayer_dragged, 0.002));
        assert!(close(b.peak_climber_force, a.peak_climber_force, 0.002));
    }

    #[test]
    fn a_belayer_lifted_under_a_roof_meets_it_above_them() {
        // A roof 2.2 m up over the belayer, and the first quickdraw above
        // its lip: the rope lifts them up into it.
        let roof = LeadFall {
            climber_mass: 95.0,
            belay: Point::new(0.9, 1.0),
            belayer_mass: Some(50.0),
            draws: outline(&[(1.2, 3.5), (1.2, 5.5), (1.2, 7.5), (1.2, 9.5)]),
            wall_profile: outline(&[(0.0, 0.0), (0.0, 2.2), (1.2, 2.2), (1.2, 20.0)]),
            ..LeadFall::example()
        };
        let open = LeadFall {
            wall_profile: Vec::new(),
            ..roof.clone()
        };
        let (under, free) = (run(&roof, 3.0), run(&open, 3.0));
        // The rope runs over the lip and draws them toward it, not straight
        // up into the roof: under it the harness stays a standoff below...
        let under_roof = |s: &&Sample| 0.9 + s.belayer_along < 1.2;
        let highest = under
            .samples
            .iter()
            .filter(under_roof)
            .map(|s| s.belayer_up)
            .fold(0.0, f64::max);
        assert!(
            highest > 0.5 && highest <= 2.2 - WALL_STANDOFF - 1.0 + 1e-6,
            "{highest}"
        );
        let highest_free = free
            .samples
            .iter()
            .map(|s| s.belayer_up)
            .fold(0.0, f64::max);
        assert!(highest_free > 1.5);
        // ...and how fast it went up into the rock at the lip is recorded.
        assert!(under.belayer_hit_wall.is_some_and(|speed| speed > 2.0));
        assert!(free.belayer_hit_wall.is_none());
        // The rope pulls them out along the roof, past its lip and up beside
        // the wall above it, never closer to it than the standoff.
        assert!(under.samples.iter().any(|s| s.belayer_up > 1.5));
        for s in under.samples.iter().filter(|s| s.belayer_up > 1.2 + 1e-9) {
            assert!(0.9 + s.belayer_along >= 1.2 + WALL_STANDOFF - 1e-6);
        }
    }

    /// A belayer who stands behind the first bolt, nearer the wall under an
    /// overhang of 40°, is pulled out from the wall. Lifted, they swing out
    /// past the bolt's plumb line and back, and only the rock keeps them off
    /// it.
    #[test]
    fn a_belayer_behind_the_first_bolt_swings_out_past_it_and_back() {
        let tilt = 40f64.to_radians();
        let top = [18.5 * tilt.tan(), 18.5];
        let bolts: Vec<(f64, f64)> = (0..8)
            .map(|i| {
                let s = 3.3 + 2.0 * i as f64;
                (s * tilt.sin(), s * tilt.cos())
            })
            .collect();
        let fall = LeadFall {
            belay: Point::new(1.6, 1.0),
            draws: outline(&bolts),
            wall_profile: outline(&[(0.0, 0.0), (top[0], top[1])]),
            ..LeadFall::example()
        };
        let o = run(&fall, 3.0);
        let out = |s: &Sample| fall.belay.x + s.belayer_along - bolts[0].0;
        let farthest = o
            .samples
            .iter()
            .max_by(|a, b| out(a).total_cmp(&out(b)))
            .unwrap();
        assert!(out(&o.samples[0]) < -0.5, "{}", out(&o.samples[0]));
        assert!(
            out(farthest) > 0.1 && farthest.belayer_up > 0.5,
            "{}",
            out(farthest)
        );
        assert!(o.samples.iter().any(|s| s.t > farthest.t && out(s) < 0.0));
        let face = Face::new(&[[0.0, 0.0], top]).unwrap();
        for s in &o.samples {
            let at = [fall.belay.x + s.belayer_along, fall.belay.y + s.belayer_up];
            if let Some(near) = face.nearest(at) {
                assert!(near.gap >= near.clearance(WALL_STANDOFF) - 1e-6, "{at:?}");
            }
        }
    }

    /// A light belayer is pulled up and against a slab that leans back 30°.
    /// The rock is smooth: it takes the speed into it and leaves the speed
    /// along it, so they slide on up the slab as fast as they were going
    /// that way. (Pushed level, as until December 2026, they lost 1.4 m/s
    /// along the face at the touch, and five times the energy.)
    #[test]
    fn a_slab_takes_from_a_lifted_belayer_only_the_speed_into_it() {
        let lean = -30f64.to_radians();
        let fall = LeadFall {
            climber_mass: 95.0,
            belay: Point::new(0.2, 1.0),
            belayer_mass: Some(50.0),
            draws: [6.0f64, 8.0, 10.0, 12.0]
                .iter()
                .map(|&up| Point::new(up * lean.tan(), up))
                .collect(),
            height_above_last_draw: 2.0,
            slack: 0.5,
            wall_overhang: Some(lean),
            ..LeadFall::example()
        };
        let o = run(&fall, 3.0);
        assert!(o.belayer_hit_wall.is_some());
        // out from the foot of the face and up, at each recorded instant
        let at = |s: &Sample| (0.2 - s.belayer_along, 1.0 + s.belayer_up);
        let gap = |s: &Sample| {
            let (out, up) = at(s);
            out - up * lean.tan()
        };
        let touch = o
            .samples
            .iter()
            .position(|s| gap(s) < WALL_STANDOFF + 1e-6)
            .expect("the belayer should reach the slab");
        assert!(o.samples[touch].belayer_up > 0.3, "lifted before the touch");
        let step = o.samples[1].t - o.samples[0].t;
        let along_face = |from: usize| {
            let (a, b) = (at(&o.samples[from]), at(&o.samples[from + 1]));
            let (out, up) = ((b.0 - a.0) / step, (b.1 - a.1) / step);
            (out * lean.sin() + up * lean.cos(), out, up)
        };
        let (before, ..) = along_face(touch - 3);
        let (after, out, up) = along_face(touch + 2);
        assert!(before > 3.0, "{before}");
        assert!(
            (after - before).abs() < 0.3,
            "{before} m/s, then {after} m/s"
        );
        // and afterwards they move along the face, not into it or off it
        let into = out * lean.cos() - up * lean.sin();
        assert!(into.abs() < 0.05, "{into}");
    }

    #[test]
    fn a_belayer_dragged_in_meets_the_rock_at_harness_height() {
        // The foot of the wall leans out to 0.6 m at 1.2 m up: the rock at
        // the belayer's harness is half a metre out from the foot.
        let leaning = LeadFall {
            climber_mass: 90.0,
            belay: Point::new(3.0, 1.0),
            belayer_mass: Some(50.0),
            draws: outline(&[(0.6, 2.0), (0.6, 4.0), (0.6, 6.0), (0.6, 8.0), (0.6, 10.0)]),
            wall_profile: outline(&[(0.0, 0.0), (0.6, 1.2), (0.6, 20.0)]),
            ..LeadFall::example()
        };
        let open = LeadFall {
            wall_profile: Vec::new(),
            ..leaning.clone()
        };
        let face = Face::new(&[[0.0, 0.0], [0.6, 1.2], [0.6, 20.0]]).unwrap();
        let (walled, free) = (run(&leaning, 3.0), run(&open, 3.0));
        for s in &walled.samples {
            if let Some(near) = face.nearest([3.0 - s.belayer_along, 1.0 + s.belayer_up]) {
                assert!(near.gap >= near.clearance(WALL_STANDOFF) - 1e-9, "{s:?}");
            }
        }
        assert!(walled.belayer_hit_wall.is_some_and(|speed| speed > 1.0));
        assert!(walled.belayer_dragged < free.belayer_dragged - 0.2);
    }

    /// Up 8 m, a 2 m roof, then up to 20 m; quickdraws below it, on it and
    /// above it, and a climber who swings.
    #[test]
    fn rock_beside_a_belayer_who_stands_off_to_the_side_does_not_throw_them() {
        // The belayer stands nearly six metres along the wall from under the
        // first quickdraw, in front of a tooth of the rock, and sits down
        // into the catch, closer to the tooth than they may come. Along the
        // ground they move along the wall: no step that way takes them out
        // of the rock, and none may be made of it.
        let teeth = [
            (0.0, 0.0),
            (1.629, 0.772),
            (0.016, 1.443),
            (1.192, 2.063),
            (-0.052, 2.636),
            (1.586, 3.294),
            (0.354, 3.837),
            (1.68, 4.571),
            (0.365, 5.254),
            (1.832, 6.056),
            (0.481, 6.699),
            (1.73, 7.252),
            (0.334, 8.03),
            (1.791, 8.72),
            (0.591, 9.258),
            (2.504, 25.598),
        ];
        let fall = LeadFall {
            rope: Rope::joker(),
            climber_mass: 69.0,
            belay: Point::at(1.8, 1.0, 5.79),
            belayer_mass: Some(104.0),
            draws: outline(&[
                (1.8102, 19.6718),
                (1.8334, 19.8704),
                (1.8567, 20.069),
                (1.88, 20.2677),
            ]),
            draw_lengths: vec![0.51, 1.2, 0.55, 0.29],
            height_above_last_draw: 2.44,
            slack: 3.0,
            friction: 0.05,
            ground_friction: 0.2,
            wall_profile: outline(&teeth),
            climber_swing: Some(Swing {
                standoff: 0.34,
                push_off: 0.5,
            }),
            ..LeadFall::example()
        };
        for catch in [Catch::Braced, Catch::Hard] {
            let o = simulate(&fall.clone().with_catch(catch), 1e-4, 3.0, 100).unwrap();
            assert!(
                o.peak_climber_force < 8000.0 && o.peak_belayer_force < 8000.0,
                "{catch:?}: {} {}",
                o.peak_climber_force,
                o.peak_belayer_force
            );
            // Lifted off the little grip they have, they swing along the
            // wall to under the quickdraws and past: no farther than a swing
            // from where they stood can take them.
            assert!(
                o.belayer_travel < 2.0 * 5.79,
                "{catch:?}: {}",
                o.belayer_travel
            );
        }
    }

    #[test]
    fn a_belayer_dragged_at_a_slant_to_the_wall_is_stopped_at_it() {
        // Four metres along the wall from under the first quickdraw and
        // little more than half a metre out from it: dragged toward the
        // quickdraw they come to the rock slowly, and stop there.
        for outlined in [false, true] {
            let fall = LeadFall {
                climber_mass: 95.0,
                belay: Point::at(0.6, 1.0, 4.0),
                belayer_mass: Some(50.0),
                draws: outline(&[(0.0, 3.0), (0.0, 5.0), (0.0, 7.0), (0.0, 9.0)]),
                ground_friction: 0.2,
                height_above_last_draw: 2.0,
                wall_overhang: (!outlined).then_some(0.0),
                wall_profile: if outlined {
                    outline(&[(0.0, 0.0), (0.0, 30.0)])
                } else {
                    Vec::new()
                },
                ..LeadFall::example()
            };
            let o = simulate(&fall, 1e-4, 3.0, 100).unwrap();
            let heading = -0.6 / 0.6_f64.hypot(4.0);
            let nearest = o
                .samples
                .iter()
                .map(|s| 0.6 + heading * s.belayer_along)
                .fold(f64::INFINITY, f64::min);
            assert!(
                (nearest - WALL_STANDOFF).abs() < 1e-3,
                "outlined {outlined}: {nearest}"
            );
            assert!(o.peak_climber_force < 6000.0, "{}", o.peak_climber_force);
        }
    }

    fn under_a_roof() -> LeadFall {
        LeadFall {
            climber_mass: 75.0,
            belay: Point::new(1.5, 1.0),
            belayer_mass: Some(85.0),
            draws: outline(&[
                (0.0, 3.0),
                (0.0, 5.0),
                (0.0, 7.0),
                (1.0, 8.0),
                (2.0, 9.5),
                (2.0, 11.5),
            ]),
            wall_profile: outline(&[(0.0, 0.0), (0.0, 8.0), (2.0, 8.0), (2.0, 20.0)]),
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            climber_swing: Some(Swing {
                standoff: CLIMBER_STANDOFF,
                push_off: 0.5,
            }),
            ..LeadFall::example()
        }
    }

    #[test]
    fn rock_that_pushes_a_falling_climber_out_does_not_stretch_the_rope() {
        // A climber who starts against a slab is pushed out by it, past
        // the rope's length: the rope comes taut on its circle, not past it.
        let face = Face::new(&[[3.0, 0.0], [3.0, 5.0], [2.0, 10.0], [2.0, 20.0]]).unwrap();
        let swing = Swing {
            standoff: 0.25,
            push_off: 0.0,
        };
        let (top, material) = ([2.0, 11.0, 0.0], 2.02);
        let flight = fly(&face, [2.0, 9.0], swing, 0.4, 9.81, |x, y| RopeTo {
            left: material - hyp(x - top[0], top[1] - y),
            top,
            stays: f64::INFINITY,
            swing: 0.0,
        })
        .unwrap();
        let length = hyp(flight.taut.x - top[0], top[1] - (9.0 - flight.drop));
        assert!((length - material).abs() < 1e-9, "{length}");
    }

    #[test]
    fn rope_on_a_stretch_of_rock_holds_more_than_on_one_sharp_edge() {
        // One sharp edge, the lip of the roof: the rock's own coefficient,
        // on the little rope a rounded edge has under it.
        let lip = survey(&under_a_roof()).unwrap().rock[0];
        assert!(same(lip.friction, DEFAULT_ROCK_FRICTION), "{lip:?}");
        assert!(same(lip.length, ROCK_ROUNDING * lip.turn_angle), "{lip:?}");
        // A bulge of three edges between two quickdraws: the rope lies over
        // them and the rock between them, which is one place, and holds with
        // a higher coefficient, the same at each edge of it.
        let bulge = LeadFall {
            draws: outline(&[(0.0, 3.0), (0.0, 7.0), (0.7, 11.0), (0.7, 13.0)]),
            wall_profile: outline(&[
                (0.0, 0.0),
                (0.0, 8.0),
                (0.3, 8.3),
                (0.6, 8.9),
                (0.7, 9.6),
                (0.7, 20.0),
            ]),
            wall_friction: 0.4,
            ..under_a_roof()
        };
        let rock = survey(&bulge).unwrap().rock;
        assert!(rock.len() >= 2, "{rock:?}");
        let between: f64 = rock
            .windows(2)
            .map(|pair| {
                assert_eq!(pair[1].corner, pair[0].corner + 1);
                assert_eq!((pair[1].before, pair[1].place), (2, rock[0].corner));
                assert!(
                    same(pair[1].friction, pair[0].friction) && pair[1].length == pair[0].length
                );
                (pair[1].at.x - pair[0].at.x).hypot(pair[1].at.y - pair[0].at.y)
            })
            .sum();
        let turn: f64 = rock.iter().map(|edge| edge.turn_angle).sum();
        let length = rock[0].length;
        // (The rope lies a hair out of each edge, so its own way from one
        // to the next is that much longer than the rock between them.)
        assert!(
            length >= ROCK_ROUNDING * turn + between - 1e-6,
            "{length} {between}"
        );
        let radius = (length / turn).min(ROCK_ROUNDING_MOST);
        assert!(radius > 2.0 * ROCK_ROUNDING, "{radius}");
        assert!(
            same(
                rock[0].friction,
                0.4 * (radius / ROCK_ROUNDING).powf(DEFAULT_FRICTION_LOAD_EXPONENT)
            ),
            "{rock:?}"
        );
        // And never more than the longest stretch counted gives.
        assert!(rock[0].friction <= 0.4 * 20.0_f64.powf(DEFAULT_FRICTION_LOAD_EXPONENT) + 1e-12);
        // A point put on the straight rock between two of those edges bends
        // nothing: the place is the same, whether the rope counts as
        // touching that point or not.
        let mut more = bulge.clone();
        more.wall_profile.insert(4, Point::new(0.65, 9.25));
        let again = survey(&more).unwrap().rock;
        let (first, last) = (again[0], again[again.len() - 1]);
        assert_eq!((first.place, last.place), (3, 3), "{again:?}");
        assert!(
            close(first.length, length, 1e-5) && close(first.friction, rock[0].friction, 1e-5),
            "{again:?}"
        );
        // The fall is caught with it.
        let o = run(&bulge, 3.0);
        assert!(o.solver.unsettled_steps == 0 && o.peak_climber_force > 1000.0);
        assert!(
            o.rock_loads
                .iter()
                .any(|load| load.before == 2 && load.peak_load > 100.0),
            "{:?}",
            o.rock_loads
        );
    }

    #[test]
    fn the_rope_over_a_lip_is_reported_with_its_way_and_its_load() {
        // The rope from the third quickdraw to the fourth, above the roof,
        // runs over the roof's lip: the outline's point 2, at (2, 8).
        let fall = under_a_roof();
        let found = survey(&fall).unwrap().rock;
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!((found[0].corner, found[0].before), (2, 4));
        let o = run(&fall, 3.0);
        // In the fall it lies there at every recorded instant, between the
        // fourth point of the route and the fifth; and once the climber
        // hangs below the roof, the rope down to them lies on the lip again.
        assert_eq!(o.way_counts.len(), o.samples.len());
        let mut way = o.way_samples.as_chunks::<2>().0.iter();
        let mut under = 0;
        for &contacts in &o.way_counts {
            let what: Vec<f64> = way.by_ref().take(contacts).map(|c| c[0]).collect();
            assert_eq!(what[..7], [0.0, 1.0, 2.0, 3.0, -3.0, 4.0, 5.0]);
            assert!(what[7..].is_empty() || what[7..] == [-3.0], "{what:?}");
            under += what.len() - 7;
        }
        assert!(under > 0 && under < o.samples.len(), "{under}");
        // It presses on the lip with the two strands that bend over it, as
        // they would on a carabiner there: with less than the climber's
        // peak in them, after the friction of two quickdraws on the way.
        // The second time over is listed for itself.
        assert_eq!(o.rock_loads.len(), 2, "{:?}", o.rock_loads);
        assert_eq!((o.rock_loads[1].corner, o.rock_loads[1].before), (2, 6));
        let lip = o.rock_loads[0];
        assert_eq!((lip.corner, lip.before), (2, 4));
        // A hair out of the rock, where the rope's way keeps it.
        assert!(
            (lip.at.x - 2.0).abs() < 1e-6 && (lip.at.y - 8.0).abs() < 1e-6,
            "{lip:?}"
        );
        assert!(lip.turn_angle > 0.3 && lip.turn_angle < 2.0, "{lip:?}");
        let chord = 2.0 * (0.5 * lip.turn_angle).sin();
        assert!(
            lip.peak_load > 0.5 * chord * o.peak_climber_force
                && lip.peak_load < chord * o.peak_climber_force,
            "{lip:?} {}",
            o.peak_climber_force
        );
    }

    #[test]
    fn a_swinging_climber_keeps_clear_of_every_section_and_corner() {
        let fall = under_a_roof().with_catch(Catch::Hard);
        // They start the standoff out from the face above the roof.
        let start = survey(&fall).unwrap().climber_start_out.unwrap();
        assert!(same(start, 2.0 + CLIMBER_STANDOFF), "{start}");
        let o = run(&fall, 4.0);
        assert!(o.climber_swings);
        let face = Face::new(&[[0.0, 0.0], [0.0, 8.0], [2.0, 8.0], [2.0, 20.0]]).unwrap();
        // Late in the fall they hang under the lip, where the pushes off a
        // corner leave them within a micrometre of the clearance.
        for s in &o.samples {
            if let Some(near) = face.nearest([s.climber_out, s.climber_height]) {
                assert!(near.gap >= near.clearance(CLIMBER_STANDOFF) - 1e-6, "{s:?}");
            }
        }
        // The quickdraws above the roof hang on the face, not in the rock,
        // so the swing back meets it gently.
        assert!(o
            .climber_hit_wall
            .is_some_and(|hit| hit.t > 0.0 && hit.speed > 0.1));
        // A soft catch keeps them off it.
        assert!(run(&under_a_roof().with_catch(Catch::SOFT), 4.0)
            .climber_hit_wall
            .is_none());
    }

    /// Whether any quickdraw of `route` lies in the rock of `outline`.
    fn quickdraws_in_rock(route: &Route, outline: &[[f64; 2]]) -> bool {
        let rock = Outline::new(outline);
        (0..route.grips.len()).any(|i| {
            let c = route.path.carabiner(i);
            rock.nearest([c[0], c[1]]).gap < -1e-3
        })
    }

    #[test]
    fn a_quickdraw_stops_at_the_rock_instead_of_swinging_into_it() {
        let rock = [[0.0, 0.0], [0.0, 8.0], [2.0, 8.0], [2.0, 20.0]];
        let free = Route::new(&LeadFall {
            wall_profile: Vec::new(),
            climber_swing: None,
            ..under_a_roof()
        })
        .unwrap();
        // Swinging freely, the quickdraws above the roof end in it.
        assert!(quickdraws_in_rock(&free, &rock));
        let route = Route::new(&under_a_roof()).unwrap();
        assert!(!quickdraws_in_rock(&route, &rock));
        // They lie on the face above the lip, at their full length, the
        // rope through them a carabiner's half width off the rock.
        let bolts = under_a_roof().draws;
        for i in [4, 5] {
            // The last one is drawn a little farther out by the rope to
            // the climber.
            let c = route.path.carabiner(i);
            let off = c[0] - 2.0;
            let most = if i == 4 { 1.0 } else { 3.0 } * crate::path::CARABINER_CLEARANCE;
            assert!(off > 0.0 && off <= most, "{c:?}");
            let sling = norm(sub(c, [bolts[i].x, bolts[i].y, bolts[i].z]));
            assert!(close(sling, 0.25, 1e-2), "{sling}");
        }
        // The one under the roof hangs clear of it, as it did.
        assert!(route.path.carabiner(3)[1] < 8.0);
        // While the belayer is pulled in, they follow without entering it;
        // swinging freely they would.
        let (mut stopped, mut swung) = (route, free);
        for k in 1..=40 {
            let at = [1.5 - 0.03 * k as f64, 1.0 + 0.02 * k as f64, 0.0];
            stopped.settle(at, stopped.climber);
            swung.settle(at, swung.climber);
            assert!(!quickdraws_in_rock(&stopped, &rock), "{k}");
        }
        assert!(quickdraws_in_rock(&swung, &rock));
    }

    #[test]
    fn quickdraws_clear_of_the_rock_swing_as_without_an_outline() {
        // A vertical wall the rope runs out from: nothing is stopped, and
        // the route and the fall come out to the last bit.
        let open = LeadFall {
            belay: Point::new(1.5, 1.0),
            belayer_mass: Some(85.0),
            draws: outline(&[(0.0, 3.0), (0.0, 5.0), (0.0, 7.0), (0.0, 9.0)]),
            ..LeadFall::example()
        };
        let walled = LeadFall {
            wall_profile: outline(&[(0.0, 0.0), (0.0, 20.0)]),
            ..open.clone()
        };
        let (a, b) = (Route::new(&open).unwrap(), Route::new(&walled).unwrap());
        for i in 0..4 {
            // But for the carabiner's half width that the rock keeps the
            // rope off it.
            let apart = norm(sub(a.path.carabiner(i), b.path.carabiner(i)));
            assert!(
                apart <= 1.5 * crate::path::CARABINER_CLEARANCE,
                "{i}: {apart}"
            );
        }
        let (a, b) = (run(&open, 2.0), run(&walled, 2.0));
        assert!(close(a.peak_climber_force, b.peak_climber_force, 0.01));
        assert!(close(a.peak_belayer_force, b.peak_belayer_force, 0.01));
        assert!(close(a.fall_distance, b.fall_distance, 0.01));
    }

    fn on_a_slab(lean_degrees: f64, friction: f64) -> LeadFall {
        // A slab from the ground up, bolts on it every 2 m, the climber 3 m
        // above the last with 1 m of slack.
        let lean = lean_degrees.to_radians().tan();
        LeadFall {
            draws: (0..5)
                .map(|i| {
                    let y = 3.0 + 2.0 * i as f64;
                    Point::new(-y * lean, y)
                })
                .collect(),
            height_above_last_draw: 3.0,
            slack: 1.0,
            wall_profile: outline(&[(0.0, 0.0), (-30.0 * lean, 30.0)]),
            climber_swing: Some(Swing {
                standoff: 0.34,
                push_off: 0.5,
            }),
            climber_rock_friction: friction,
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            ..LeadFall::example()
        }
    }

    #[test]
    fn on_a_slab_the_climber_slides_down_the_rock_and_stays_out_of_it() {
        for lean in [10.0, 30.0, 45.0] {
            let slab = on_a_slab(lean, DEFAULT_CLIMBER_ROCK_FRICTION);
            let plumb = LeadFall {
                climber_swing: None,
                ..slab.clone()
            };
            let (a, b) = (run(&slab, 3.0), run(&plumb, 3.0));
            assert!(a.climber_swings && survey(&slab).unwrap().climber_start_out.is_some());
            // Never closer to the rock than the standoff allows, before the
            // rope comes taut or after.
            let face = Face::new(&[[0.0, 0.0], [-30.0 * lean.to_radians().tan(), 30.0]]).unwrap();
            let clear = |x: f64, y: f64| {
                let near = face.nearest([x, y]).unwrap();
                near.gap - near.clearance(0.34)
            };
            assert!(a.flight.len() > 50);
            for p in &a.flight {
                assert!(clear(p[1], p[2]) > -0.01, "{lean}: {p:?}");
            }
            for s in &a.samples {
                assert!(
                    clear(s.climber_out, s.climber_height) > -0.01,
                    "{lean}: {s:?}"
                );
            }
            // Sliding is slower than falling: the rope comes taut later and
            // softer, and the climber stops higher.
            let flown = a.flight.last().unwrap()[0];
            assert!(flown > (2.0 * b.free_fall / G).sqrt(), "{lean}");
            assert!(a.impact_speed < b.impact_speed && a.peak_climber_force < b.peak_climber_force);
            assert!(a.fall_distance < b.fall_distance);
        }
    }

    #[test]
    fn rock_flat_enough_to_stand_on_is_no_ledge_for_a_climber_sliding_on_it() {
        // Within 30° of level, but steeper than friction 0.4 holds: they
        // slide down it until the rope comes taut.
        let a = run(&on_a_slab(65.0, DEFAULT_CLIMBER_ROCK_FRICTION), 3.0);
        assert!(a.ground_hit.is_none() && !a.climber_rest && a.peak_climber_force > 0.0);
        assert!(a.climber_slid > 1.0 && a.climber_hit_wall.is_none_or(|hit| hit.speed < 0.3));
        // Flatter: friction holds them where they are, or after the little
        // hop of letting go. Nothing is caught and nothing hits.
        for push_off in [0.0, 0.5] {
            let mut slab = on_a_slab(75.0, DEFAULT_CLIMBER_ROCK_FRICTION);
            slab.climber_swing = Some(Swing {
                standoff: 0.34,
                push_off,
            });
            let b = run(&slab, 3.0);
            assert!(b.climber_rest && b.ground_hit.is_none(), "{push_off}");
            assert!(
                b.peak_climber_force == 0.0 && b.climber_slid < 0.5,
                "{push_off}"
            );
            assert!(survey(&slab).unwrap().climber_rest_height.is_some());
        }
    }

    #[test]
    fn friction_holds_back_a_climber_on_a_slab() {
        let speed = |mu: f64| run(&on_a_slab(45.0, mu), 3.0);
        let (none, some, more) = (speed(0.0), speed(0.4), speed(0.6));
        assert!(none.impact_speed > some.impact_speed && some.impact_speed > more.impact_speed);
        // Without friction only the landing on the rock costs speed, which
        // is small here: nearly the speed of falling the same height.
        let flown = none.flight.last().unwrap();
        let dropped = none.flight[0][2] - flown[2];
        let falling = (2.0 * G * dropped).sqrt();
        assert!(
            (none.impact_speed / falling - 1.0).abs() < 0.03,
            "{} {falling}",
            none.impact_speed
        );
        assert!(Route::new(&LeadFall {
            climber_rock_friction: -0.1,
            ..on_a_slab(45.0, 0.4)
        })
        .is_err());
    }

    #[test]
    fn a_ledge_under_the_climber_is_ground() {
        // Up 5 m, a ledge 1.5 m deep, then up; the route starts above it.
        let ledge = |slack: f64, swing: bool| LeadFall {
            climber_mass: 75.0,
            belay: Point::new(1.5, 1.0),
            belayer_mass: Some(85.0),
            draws: outline(&[
                (0.0, 3.0),
                (-1.5, 6.5),
                (-1.5, 8.5),
                (-1.5, 10.5),
                (-1.5, 12.5),
            ]),
            wall_profile: outline(&[(0.0, 0.0), (0.0, 5.0), (-1.5, 5.0), (-1.5, 20.0)]),
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            climber_swing: swing.then_some(Swing {
                standoff: CLIMBER_STANDOFF,
                push_off: 0.5,
            }),
            slack,
            ..LeadFall::example()
        };
        for swing in [true, false] {
            // Caught above it.
            let o = run(&ledge(0.5, swing), 3.0);
            assert!(o.ground_hit.is_none() && o.lowest_height > 6.5);
            // Caught too late: the harness comes within a metre of it.
            let o = run(&ledge(3.0, swing), 3.0);
            let hit = o.ground_hit.unwrap();
            assert_eq!(o.ledge_hit, Some(5.0), "{swing}");
            assert!(hit.t > 0.0 && hit.speed > 8.0, "{hit:?}");
            assert!(same(o.lowest_height, 6.0));
            // Not caught at all before it: the landing is in free fall.
            let o = run(&ledge(6.0, swing), 3.0);
            assert_eq!(o.ledge_hit, Some(5.0));
            assert!(o.ground_hit.unwrap().t < 0.0 && same(o.lowest_height, 6.0));
            assert_eq!(o.samples.len(), 1);
        }
        // The same fall with the rock as a plain wall reaches lower.
        let plain = LeadFall {
            wall_profile: outline(&[(0.0, 0.0), (0.0, 20.0)]),
            ..ledge(3.0, false)
        };
        assert!(run(&plain, 3.0).lowest_height < 5.5);
    }

    #[test]
    fn rock_over_the_ground_does_not_push_the_belayer_into_it() {
        // Dragged in under rock that leans out over the ground, the belayer
        // stays on the ground and out of the rock. 6.1 s takes in their
        // slide along the ground to a stop.
        let fall = LeadFall {
            climber_mass: 70.0,
            belayer_mass: Some(118.0),
            belay: Point::new(27.3, 1.0),
            draws: vec![Point::new(-0.042, 34.509)],
            draw_length: 0.25,
            friction: 0.06,
            height_above_last_draw: 0.4,
            slack: 0.5,
            climber_rock_friction: DEFAULT_CLIMBER_ROCK_FRICTION,
            wall_friction: DEFAULT_ROCK_FRICTION,
            wall_profile: outline(&[(0.0, 0.0), (1.428, 1.213), (-0.042, 34.509)]),
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            climber_swing: Some(Swing {
                standoff: 0.34,
                push_off: 0.5,
            }),
            ..LeadFall::example()
        }
        .with_catch(Catch::Hard);
        let o = simulate(&fall, 1e-4, 6.1, 100).unwrap();
        let floor = -fall.sit_depth - fall.ledge_height;
        let face = Face::new(&[[0.0, 0.0], [1.428, 1.213], [-0.042, 34.509]]).unwrap();
        for s in &o.samples {
            assert!(s.belayer_up >= floor - 1e-9, "{} at {}", s.belayer_up, s.t);
            let at = [27.3 - s.belayer_along, 1.0 + s.belayer_up];
            assert!(
                face.nearest(at).is_none_or(|near| near.gap > 0.0),
                "{at:?} at {}",
                s.t
            );
        }
    }

    #[test]
    fn quickdraws_that_come_to_one_point_are_one_point_to_the_rope() {
        // Two long quickdraws on bolts close together settle at one point.
        let fall = LeadFall {
            belay: Point::new(3.0, 1.0),
            draws: vec![
                Point::new(0.0, 2.0),
                Point::new(0.0, 2.6),
                Point::new(0.0, 10.0),
            ],
            draw_length: 1.2,
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            ..LeadFall::example()
        };
        let o = simulate(&fall, 1e-4, 2.5, 100).unwrap();
        assert_eq!(o.solver.unsettled_steps, 0);
        assert!(o.peak_climber_force > 3000.0, "{}", o.peak_climber_force);
        // One row per quickdraw, each with its share of the load.
        assert_eq!(o.peak_draw_loads.len(), 3);
        assert!(o.peak_draw_loads.iter().all(|&load| load > 0.0));
        assert_eq!(o.span_tension_samples.len(), o.samples.len() * 4);
    }

    #[test]
    fn of_two_carabiners_pressed_together_the_one_on_a_taut_sling_holds_the_fall() {
        // The last two bolts are 20 cm apart and their slings as long as
        // each other, so the last carabiner hangs 20 cm above the one
        // before, which the rope lifts off its sling and up against it.
        // Whichever of the two the rope bends over, it is the last bolt
        // that holds the fall.
        let fall = LeadFall {
            draws: vec![
                Point::new(0.0, 3.0),
                Point::new(0.0, 6.0),
                Point::new(0.0, 10.0),
                Point::new(0.0, 10.2),
            ],
            draw_length: 0.6,
            ..LeadFall::example()
        };
        let o = simulate(&fall, 1e-4, 2.5, 100).unwrap();
        assert_eq!(o.solver.unsettled_steps, 0);
        let (before, last) = (o.peak_draw_loads[2], o.peak_draw_loads[3]);
        assert!(last > 1.5 * o.peak_climber_force, "{:?}", o.peak_draw_loads);
        assert!(before < 0.1 * last, "{:?}", o.peak_draw_loads);
        let top = o
            .samples
            .iter()
            .map(|s| s.top_draw_load)
            .fold(0.0, f64::max);
        assert!(close(top, last, 0.02), "{top} {last}");
    }

    #[test]
    fn outlines_that_cannot_be_simulated_are_refused() {
        let message = |fall: LeadFall| simulate(&fall, DT, 1.0, 10).unwrap_err().to_string();
        let both = LeadFall {
            wall_overhang: Some(0.1),
            wall_profile: outline(&[(0.0, 0.0), (0.0, 20.0)]),
            ..LeadFall::example()
        };
        assert!(message(both).contains("both"));
        let short = LeadFall {
            wall_profile: outline(&[(0.0, 0.0), (0.0, 6.0)]),
            ..LeadFall::example()
        };
        assert!(message(short).contains("10 to 100 m"));
        let crossing = LeadFall {
            wall_profile: outline(&[
                (0.0, 0.0),
                (0.0, 5.0),
                (2.0, 5.0),
                (-1.0, 2.0),
                (-1.0, 20.0),
            ]),
            ..LeadFall::example()
        };
        assert!(message(crossing).contains("cross"));
    }

    #[test]
    fn a_rescue_run_stops_at_the_rock_behind_the_belayer() {
        // On a 30 degree overhang the first quickdraw is farther out than a
        // belayer 1 m out, so running back from it is running into the rock.
        // Put inside it, they would be pushed out and the rope could not be
        // solved for the rest of the fall.
        let tilt = 30.0_f64.to_radians();
        let fall = LeadFall {
            climber_mass: 50.0,
            belayer_mass: Some(120.0),
            belay: Point::new(1.0, 1.0),
            draws: (0..10)
                .map(|i| {
                    let d = 2.3 + 2.0 * i as f64;
                    Point::new(d * tilt.sin(), d * tilt.cos())
                })
                .collect(),
            wall_overhang: Some(tilt),
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            climber_swing: Some(Swing {
                standoff: 0.34,
                push_off: 0.5,
            }),
            ..LeadFall::example()
        }
        .with_rescue(DEFAULT_REACTION, 0.0);
        // They get as far as the rock lets them, and stand there.
        let room = 1.0 - tilt.tan() - WALL_STANDOFF;
        assert!(
            same(fall.belayer_head_start, room),
            "{}",
            fall.belayer_head_start
        );
        assert!(fall.belayer_start_speed == 0.0);
        let o = run(&fall, 2.5);
        assert!(o.peak_climber_force > 1500.0, "{}", o.peak_climber_force);
        // The same with an outline of the rock.
        let outlined = LeadFall {
            wall_overhang: None,
            wall_profile: outline(&[(0.0, 0.0), (30.0 * tilt.tan(), 30.0)]),
            ..fall.clone()
        };
        let o = run(&outlined.with_rescue(DEFAULT_REACTION, 0.0), 2.5);
        assert!(o.peak_climber_force > 1500.0, "{}", o.peak_climber_force);
    }
}
