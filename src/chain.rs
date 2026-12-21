//! Rope running through a line of contacts: the inner loop of the lead-fall
//! model, each step solved as one convex minimisation.
//!
//! The rope is cut into spans by the contacts (quickdraws, rock). Span 0 runs
//! from the belay device to the first contact, span `n` from the last contact
//! to the climber. The rope is weightless, so the tension is the same
//! everywhere within a span and follows from how much unstretched rope the
//! span holds:
//!
//! ```text
//!   strain  = span length / unstretched rope in span - 1
//!   tension = EA1 ε + EA3 ε³ + η ε' Φ      (never negative: a rope cannot push)
//! ```
//!
//! Rope passes from one span to the next through a contact, against friction.
//! A contact holds a tension ratio across it, up to a limit each way. With
//! `ψ(T) = ln(T + a)`, `a` being [`DRAG_FLOOR`], contact `k` between spans
//! `k - 1` and `k`
//!
//! ```text
//!   sticks while              -down[k] <= ψ(T[k]) - ψ(T[k-1]) <= up[k]
//!   slips toward the climber  at  ψ(T[k]) - ψ(T[k-1]) =  up[k]
//!   slips toward the belayer  at  ψ(T[k]) - ψ(T[k-1]) = -down[k]
//! ```
//!
//! For a carabiner both limits are `μθ`, which is the capstan equation
//! `T[k] + a <= e^(μθ) (T[k-1] + a)`. The limits are plain numbers to this
//! module and are set afresh before every step ([`Chain::set_hold`]), so
//! what a contact holds may follow any rule of the angle, the load and the
//! contact's own state, and need not be the same both ways: a brake in the
//! first quickdraw, a carabiner with a roller.
//!
//! # Why a step always has an answer
//!
//! Each time step the two ends of the rope have moved, and the unknowns are
//! the amounts of rope `flow[k]` that passed each contact toward the climber.
//! A span's tension falls as it gets more rope. So with
//!
//! ```text
//!   F(flow) = Σ spans G_i(rope in span i) + Σ contacts (up[k] flow[k]⁺ + down[k] flow[k]⁻)
//!           + ρ/2 Σ flow[k]²,          G_i' = -ψ(T_i)
//! ```
//!
//! every `G_i` is convex, and so is `F`. The flows that minimise `F` are
//! exactly those that satisfy the three lines above at every contact:
//! sticking is the corner of `|flow|` at zero. A convex function has no
//! local minima to be caught in, and with the trace of slip drag `ρ` (see
//! [`SLIP_DRAG`]) its minimum is one point. So every step has one answer,
//! whatever the geometry, slack spans included.
//!
//! The belay device is contact 0: it holds until the tension reaches its
//! slip force and then pays rope out at that tension, never takes it in.
//!
//! # How it is found
//!
//! Newton's method on the contacts that slip, one tridiagonal solve per
//! iteration, with a line search along each step: the slope of `F` along the
//! step rises steadily, so where it crosses zero is found by bracketing, and
//! no step can make things worse. A contact whose flow would reverse stops
//! at zero and is asked again whether it sticks. Should that ever fail to
//! finish, each contact in turn is set to its own best flow with the others
//! held ([`Chain::sweep`]); every such move lowers `F`, so the sweeps cannot
//! fail, only be slow. A step is never taken with the rope held still.
//!
//! The friction switch Φ of the paper is applied per span: internal friction
//! acts on a span while it contracts and does not resist a stretch (but see
//! [`TURN_RATE`]).
//!
//! The two ends of the rope may be tied to something that gives: a person in
//! a harness rather than a block of steel. Such a body is a spring and a
//! damper side by side between the mass and the rope's end, so the end span
//! is shorter than the distance to the mass by the body's give, which in
//! turn follows from the span's own tension. See [`Chain::set_bodies`].

// Comparisons are written `!(a > b)` on purpose throughout: a number that is
// not a number then takes the careful branch.
#![allow(clippy::neg_cmp_op_on_partial_ord)]

use crate::rope::Rope;
/// How hard the solver had to work, for tests and benchmarks.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SolverStats {
    /// Rope solves: one per time step.
    pub solves: u64,
    /// Newton iterations over all solves.
    pub iterations: u64,
    /// Steps the solver could not settle, taken with the rope held still in
    /// every contact. Should be zero or very few.
    pub unsettled_steps: u64,
    /// Steps that Newton's method could not settle and the fallback did.
    pub relaxed_steps: u64,
    /// Always zero: the rope step has one way of solving, which the
    /// fallback finishes. Kept for the programs that print them.
    pub second_attempts: u64,
    pub third_attempts: u64,
}

/// Tension added to both sides of a contact before their ratio is taken, in N.
///
/// The capstan equation alone gives no friction at zero tension, which leaves
/// a slack rope free to drift. With this a contact of ratio `R` holds
/// `(R - 1)` newtons on a slack rope, far below any load of interest.
pub(crate) const DRAG_FLOOR: f64 = 1.0;

/// A contact's equation counts as satisfied within this much of `ψ`, which
/// is this fraction of the tension, or within the change that
/// [`FLOW_TOLERANCE`] of rope would cause, whichever is larger.
///
/// The second part matters for a span that contracts. It then resists a
/// change in strain with `η / dt`, which makes it so stiff over one step
/// that rounding in the last digit of its rope length already moves the
/// tension by more than the first tolerance.
const TOLERANCE: f64 = 1e-10;

/// Flows are resolved to this many metres: a tenth of a picometre.
const FLOW_TOLERANCE: f64 = 1e-13;

/// What a slipping contact holds more per unit of slip speed, as a fraction
/// of the tension per m/s.
///
/// Pure dry friction leaves one case undetermined: a stretch of rope with
/// slack at both ends can slide through its contacts without any tension
/// changing. A trace of drag that grows with slip speed settles it: sliding
/// now costs something, so the rope only slides as far as it must. At 5 m/s
/// and 1 kN it amounts to 0.05 N.
const SLIP_DRAG: f64 = 1e-5;

/// Internal friction resists a contraction and not a stretch, and it changes
/// over at a strain rate of this much per second, not at zero.
///
/// With the corner at zero a span held still would be stiff against letting
/// rope in and soft against letting it out. Moved up by a hair, the corner
/// leaves a resting span stiff both ways. The price is that a stretching
/// rope carries the friction of this strain rate: a hundredth of a newton.
pub(crate) const TURN_RATE: f64 = 1e-6;

/// No span is taken to be shorter than this, in m.
///
/// A span that covers no distance can never come taut, so the spans beside
/// it would draw its rope until none is left, and a step would have no
/// answer. Taken as a millimetre long, it comes taut with a millimetre of
/// rope left in it and then passes the pull on: its two contacts act as
/// one, which is what two carabiners that touch do.
pub(crate) const SHORTEST_SPAN: f64 = 1e-3;

/// Newton iterations before the sweeps take a turn, and how many turns each
/// gets before the step is given up as unsettled.
const NEWTON_ITERATIONS: usize = 40;
const SWEEPS_PER_TURN: usize = 20;
const TURNS: usize = 25;

/// Evaluations a line search or a one-contact search may take.
const SEARCH_EVALUATIONS: usize = 100;

/// The rope between belay device and climber, span by span.
///
/// Contacts are numbered like the spans above them: contact 0 is the belay
/// device, contact `k` is the one between spans `k - 1` and `k`.
pub(crate) struct Chain {
    rope: Rope,
    device_slip_force: f64,
    /// `ψ` of the tension the belay device holds.
    device_level: f64,

    // Per span.
    /// Distance the span covers, in m.
    length: Vec<f64>,
    /// Unstretched rope the span holds, in m.
    material: Vec<f64>,
    /// Strain of that rope. Equals `length / material - 1` unless slack.
    strain: Vec<f64>,
    tension: Vec<f64>,

    // The bodies at the two ends: belayer, then climber.
    /// Stiffness in N/m and damping in N·s/m; zero stiffness is a rigid body.
    body: [(f64, f64); 2],
    bodies_give: bool,
    /// How far each body has given, in m.
    give: [f64; 2],
    /// For this step, a body's give is `yield_per_newton * tension + carried`:
    /// the implicit Euler step of `tension = k give + c give'`.
    yield_per_newton: [f64; 2],
    carried: [f64; 2],

    // Per contact.
    /// The most `ψ(T[k]) - ψ(T[k-1])` the contact holds before rope slips
    /// toward the climber, and the most the other way before it slips toward
    /// the belayer. Entry 0 is the belay device.
    hold_up: Vec<f64>,
    hold_down: Vec<f64>,
    /// Rope that has passed the belay device, in m.
    paid_out: f64,

    // Constants of the step being solved.
    /// `η / dt`, [`SLIP_DRAG`]` / dt` and [`TURN_RATE`]` * dt`.
    viscosity: f64,
    drag: f64,
    turn: f64,

    // Workspace of the solver, kept here so that a step allocates nothing.
    /// Rope passing each contact toward the climber during this step, in m.
    flow: Vec<f64>,
    /// The step Newton's method proposes for the flows.
    direction: Vec<f64>,
    /// The flows a trial step started from.
    held_flow: Vec<f64>,
    /// Which way each contact is slipping in the current iteration: +1 toward
    /// the climber, -1 toward the belayer, 0 held.
    side: Vec<i8>,
    /// Slope of `F` with each flow, less its friction term.
    slope: Vec<f64>,
    /// Per span at the flows last evaluated: tension, `ψ` of it, and the
    /// curvature it gives `F`, which is its loss of tension per metre of rope
    /// added over `T + a`.
    trial_tension: Vec<f64>,
    level: Vec<f64>,
    weight: Vec<f64>,
    /// The curvature a span would give `F` on the stiffest branch of its law.
    firmness: Vec<f64>,
    trial_strain: Vec<f64>,
    diag: Vec<f64>,
    upper: Vec<f64>,
    lower: Vec<f64>,

    stats: SolverStats,
}

/// What a contact still lacks to satisfy its equation, and where.
struct Misfit {
    /// The largest error of any contact, in units of its tolerance. At most
    /// one when every contact is settled.
    worst: f64,
    contact: usize,
}

impl Chain {
    /// A rope lying unstretched along spans of the given lengths.
    ///
    /// `ratios[k - 1]` is the capstan ratio of contact `k`, so there is one
    /// ratio fewer than there are spans. `device_slip_force` is infinite for
    /// a device that locks.
    pub(crate) fn new(
        rope: &Rope,
        lengths: &[f64],
        ratios: &[f64],
        device_slip_force: f64,
    ) -> Self {
        let spans = lengths.len();
        assert!(spans >= 1 && ratios.len() + 1 == spans);
        let mut hold: Vec<f64> = vec![0.0];
        hold.extend(ratios.iter().map(|ratio| ratio.max(1.0).ln()));
        let mut hold_down = hold.clone();
        // The device never takes rope back in.
        hold_down[0] = f64::INFINITY;
        let zeros = vec![0.0; spans];
        Chain {
            rope: *rope,
            device_slip_force,
            device_level: (device_slip_force + DRAG_FLOOR).ln(),
            length: lengths.to_vec(),
            // A span given as shorter than a span gets holds that much rope.
            material: lengths.iter().map(|l| l.max(SHORTEST_SPAN)).collect(),
            strain: zeros.clone(),
            tension: zeros.clone(),
            body: [(0.0, 0.0); 2],
            bodies_give: false,
            give: [0.0; 2],
            yield_per_newton: [0.0; 2],
            carried: [0.0; 2],
            hold_up: hold,
            hold_down,
            paid_out: 0.0,
            viscosity: 0.0,
            drag: 0.0,
            turn: 0.0,
            flow: zeros.clone(),
            direction: zeros.clone(),
            held_flow: zeros.clone(),
            side: vec![0; spans],
            slope: zeros.clone(),
            trial_tension: zeros.clone(),
            level: zeros.clone(),
            weight: zeros.clone(),
            firmness: zeros.clone(),
            trial_strain: zeros.clone(),
            diag: zeros.clone(),
            upper: zeros.clone(),
            lower: zeros,
            stats: SolverStats::default(),
        }
    }

    /// Tie the rope's ends to bodies that give: the belayer's at the first
    /// span, the climber's at the last. Each is `(stiffness in N/m, damping
    /// in N·s/m)`; `None` is a rigid body.
    pub(crate) fn set_bodies(&mut self, belayer: Option<(f64, f64)>, climber: Option<(f64, f64)>) {
        self.body = [belayer.unwrap_or((0.0, 0.0)), climber.unwrap_or((0.0, 0.0))];
        self.bodies_give = self.body.iter().any(|body| body.0 > 0.0);
    }

    /// Change the capstan ratio of contact `k` (counted from 1): it then
    /// holds that ratio of tensions either way.
    #[cfg(test)]
    pub(crate) fn set_ratio(&mut self, k: usize, ratio: f64) {
        let hold = ratio.max(1.0).ln();
        self.set_hold(k, hold, hold);
    }

    /// Change what contact `k` (counted from 1) holds: the largest
    /// `ln((T[k] + a) / (T[k-1] + a))` before rope slips toward the climber,
    /// and the largest the other way before it slips toward the belayer.
    /// Neither may be negative.
    pub(crate) fn set_hold(&mut self, k: usize, toward_climber: f64, toward_belayer: f64) {
        debug_assert!(k >= 1 && toward_climber >= 0.0 && toward_belayer >= 0.0);
        self.hold_up[k] = toward_climber;
        self.hold_down[k] = toward_belayer;
    }

    /// Change the distance span `i` covers, for a contact that has moved.
    pub(crate) fn set_length(&mut self, i: usize, length: f64) {
        self.length[i] = length;
    }

    /// The rope has come to lie on something within span `i`, `fraction` of
    /// the span's length from its lower end: the span becomes two, with a
    /// contact between them that holds nothing until [`Chain::set_hold`]
    /// says otherwise. Spans and contacts above are counted one higher from
    /// now on.
    ///
    /// The rope is shared out as the length is, so both parts are strained
    /// as the whole was and pull as it did.
    pub(crate) fn split(&mut self, i: usize, fraction: f64) {
        let fraction = fraction.clamp(0.0, 1.0);
        let (length, material) = (self.length[i], self.material[i]);
        // Neither part without rope.
        let least = SHORTEST_SPAN.min(0.5 * material);
        let first = (fraction * material).clamp(least, material - least);
        self.length[i] = fraction * length;
        self.length.insert(i + 1, length - fraction * length);
        self.material[i] = first;
        self.material.insert(i + 1, material - first);
        for per_span in [
            &mut self.strain,
            &mut self.tension,
            &mut self.trial_tension,
            &mut self.level,
            &mut self.weight,
            &mut self.firmness,
            &mut self.trial_strain,
        ] {
            per_span.insert(i + 1, per_span[i]);
        }
        for per_contact in [
            &mut self.hold_up,
            &mut self.hold_down,
            &mut self.flow,
            &mut self.direction,
            &mut self.held_flow,
            &mut self.slope,
            &mut self.diag,
            &mut self.upper,
            &mut self.lower,
        ] {
            per_contact.insert(i + 1, 0.0);
        }
        self.side.insert(i + 1, 0);
    }

    /// The rope has lifted off contact `k` (counted from 1): the spans below
    /// and above it become one. Spans and contacts above are counted one
    /// lower from now on.
    ///
    /// The one span holds the rope of both. A contact the rope lifts off has
    /// stopped holding anything, so the two pulled alike, and so does the
    /// one.
    pub(crate) fn join(&mut self, k: usize) {
        debug_assert!(k >= 1 && k < self.length.len());
        let (below, above) = (self.material[k - 1], self.material[k]);
        let mean = |values: &[f64]| (below * values[k - 1] + above * values[k]) / (below + above);
        self.strain[k - 1] = mean(&self.strain);
        self.tension[k - 1] = mean(&self.tension);
        self.trial_tension[k - 1] = mean(&self.trial_tension);
        self.length[k - 1] += self.length[k];
        self.material[k - 1] = below + above;
        for per_span_or_contact in [
            &mut self.length,
            &mut self.material,
            &mut self.strain,
            &mut self.tension,
            &mut self.trial_tension,
            &mut self.level,
            &mut self.weight,
            &mut self.firmness,
            &mut self.trial_strain,
            &mut self.hold_up,
            &mut self.hold_down,
            &mut self.flow,
            &mut self.direction,
            &mut self.held_flow,
            &mut self.slope,
            &mut self.diag,
            &mut self.upper,
            &mut self.lower,
        ] {
            per_span_or_contact.remove(k);
        }
        self.side.remove(k);
    }

    /// How many spans the rope has.
    pub(crate) fn spans(&self) -> usize {
        self.length.len()
    }

    /// Rope tension in each span, in N.
    pub(crate) fn tensions(&self) -> &[f64] {
        &self.tension
    }

    /// Strain of the rope in each span: stretch per metre of unstretched rope.
    pub(crate) fn strains(&self) -> &[f64] {
        &self.strain
    }

    /// Unstretched rope in each span, in m.
    pub(crate) fn materials(&self) -> &[f64] {
        &self.material
    }

    pub(crate) fn paid_out(&self) -> f64 {
        self.paid_out
    }

    pub(crate) fn stats(&self) -> SolverStats {
        self.stats
    }

    /// Move the rope ends and let the rope settle.
    ///
    /// `first` and `last` are the new lengths of the first and the last span;
    /// the spans in between keep theirs unless [`Chain::set_length`] was
    /// called. With no contacts there is a single span and only `last` is
    /// used.
    pub(crate) fn advance(&mut self, first: f64, last: f64, dt: f64) {
        let end = self.length.len() - 1;
        self.length[0] = first;
        self.length[end] = last;
        for side in 0..2 {
            let (stiffness, damping) = self.body[side];
            if stiffness > 0.0 {
                let per_step = damping / dt;
                self.yield_per_newton[side] = 1.0 / (stiffness + per_step);
                self.carried[side] = per_step * self.give[side] * self.yield_per_newton[side];
            }
        }
        self.viscosity = self.rope.eta / dt;
        self.drag = SLIP_DRAG / dt;
        self.turn = TURN_RATE * dt;

        self.stats.solves += 1;
        if !self.settle() {
            // Every move so far has lowered `F`, so the flows are the best
            // found and the rope is whole; some contact holds a little more
            // than it should until the next step.
            self.stats.unsettled_steps += 1;
            if !self.evaluate(0.0, false) {
                self.flow.fill(0.0);
                self.evaluate(0.0, false);
            }
        }
        self.find_trial_strains();
        self.commit();
    }

    /// Find the flows of this step. Returns false if they are not within
    /// tolerance after every turn.
    fn settle(&mut self) -> bool {
        // Last step's flows are the first guess: a rope that slips usually
        // goes on slipping. Not where they would empty a span.
        if !self.evaluate(0.0, false) {
            self.flow.fill(0.0);
            if !self.evaluate(0.0, false) {
                return false;
            }
        }
        for turn in 0..TURNS {
            if self.newton() {
                return true;
            }
            if turn == 0 {
                self.stats.relaxed_steps += 1;
            }
            for _ in 0..SWEEPS_PER_TURN {
                self.sweep();
                self.evaluate(0.0, false);
                if self.misfit().worst <= 1.0 {
                    return true;
                }
            }
        }
        false
    }

    /// Newton's method on the slipping contacts, from the flows as they are
    /// and their evaluation. Returns whether it settled the step.
    fn newton(&mut self) -> bool {
        for _ in 0..NEWTON_ITERATIONS {
            let Misfit { worst, contact } = self.misfit();
            if worst <= 1.0 {
                return true;
            }
            self.stats.iterations += 1;
            if !self.newton_step() {
                // No way down along Newton's step: move the contact that is
                // furthest out to its own best flow, which always is one.
                self.settle_contact(contact);
                self.evaluate(0.0, false);
            }
        }
        self.misfit().worst <= 1.0
    }

    /// Decide which contacts slip, and measure how far the slipping ones are
    /// from their equations, at the flows last evaluated.
    fn misfit(&mut self) -> Misfit {
        let contacts = self.flow.len();
        let mut found = Misfit {
            worst: 0.0,
            contact: 0,
        };
        for k in 0..contacts {
            let (side, error, slope) = self.judge(k);
            self.slope[k] = slope;
            self.side[k] = side;
            // `!(<=)` so that an error that is not a number counts as the worst.
            if !(error <= found.worst) {
                found = Misfit {
                    worst: error,
                    contact: k,
                };
            }
        }
        found
    }

    /// Contact `k` at the flows last evaluated: which way it slips (+1 toward
    /// the climber, -1 toward the belayer, 0 held), how far it is from its
    /// equation in units of its tolerance, and the slope of `F` with its
    /// flow, less its friction.
    #[inline]
    fn judge(&self, k: usize) -> (i8, f64, f64) {
        let slope = self.slope_at(k);
        let tolerance = self.tolerance(k);
        let flow = self.flow[k];
        let (side, error) = if flow > 0.0 {
            (1, slope + self.hold_up[k])
        } else if flow < 0.0 {
            (-1, slope - self.hold_down[k])
        } else if slope + self.hold_up[k] < -tolerance {
            (1, slope + self.hold_up[k])
        } else if slope - self.hold_down[k] > tolerance {
            (-1, slope - self.hold_down[k])
        } else {
            (0, 0.0)
        };
        (side, (error / tolerance).abs(), slope)
    }

    /// Whether every contact is within tolerance at the flows last evaluated.
    fn settled(&self) -> bool {
        (0..self.flow.len()).all(|k| self.judge(k).1 <= 1.0)
    }

    /// Slope of `F` with `flow[k]`, less the contact's own friction: rope
    /// passing toward the climber lowers `F` while the span above pulls
    /// harder than the span below.
    #[inline]
    fn slope_at(&self, k: usize) -> f64 {
        let below = match k {
            0 => self.device_level,
            _ => self.level[k - 1],
        };
        below - self.level[k] + self.drag * self.flow[k]
    }

    /// Error allowed in the equation of contact `k`, in units of `ψ`.
    #[inline]
    fn tolerance(&self, k: usize) -> f64 {
        let below = match k {
            0 => 0.0,
            _ => self.firmness[k - 1],
        };
        TOLERANCE.max(FLOW_TOLERANCE * (below + self.firmness[k]))
    }

    /// Curvature of `F` with `flow[k]`.
    #[inline]
    fn curvature(&self, k: usize) -> f64 {
        let below = match k {
            0 => 0.0,
            _ => self.weight[k - 1],
        };
        below + self.weight[k] + self.drag
    }

    /// One step of Newton's method with its line search. Returns false if
    /// the step made no headway.
    fn newton_step(&mut self) -> bool {
        let contacts = self.flow.len();
        // The step that would settle the slipping contacts if `F` kept its
        // curvature. A contact about to start slipping must move the way it
        // is pushed; where the others would carry it the other way, it is
        // held for this iteration and the step worked out again.
        loop {
            self.solve_direction();
            let mut held = false;
            for k in 0..contacts {
                if self.side[k] != 0
                    && self.flow[k] == 0.0
                    && self.direction[k] * f64::from(self.side[k]) <= 0.0
                {
                    self.side[k] = 0;
                    held = true;
                }
            }
            if !held {
                break;
            }
        }
        let start = self.slope_along(0.0, false);
        // `!(<)`: a slope that is not a number is no way down either.
        if !(start < 0.0) {
            return false;
        }

        // How far: not past where a slipping contact's flow would reverse.
        let (mut reach, mut reverses) = (1.0, None);
        for k in 0..contacts {
            let (flow, step) = (self.flow[k], self.direction[k]);
            if flow != 0.0 && flow * step < 0.0 && -flow / step < reach {
                reach = -flow / step;
                reverses = Some(k);
            }
        }
        // And not past the lowest point of `F` along the step, where its
        // slope turns positive. The slope only ever rises, so that point is
        // bracketed between a place that still goes down and one that does
        // not, or that would empty a span.
        let far = self.slope_along(reach, true);
        let mut step = reach;
        if !(far <= 0.0) {
            // Past the lowest point. By a hair, if the whole step settles
            // every contact: then it is the answer, and rounding or the
            // rope's curvature has put it a hair too far.
            if reverses.is_none() && far.is_finite() {
                self.held_flow.copy_from_slice(&self.flow);
                for k in 0..contacts {
                    self.flow[k] += self.direction[k];
                }
                if self.settled() {
                    return true;
                }
                self.flow.copy_from_slice(&self.held_flow);
            }
            reverses = None;
            let evaluated;
            (step, evaluated) = zero_of_rising(
                |fraction| self.slope_along(fraction, true),
                (0.0, start),
                (reach, far),
                -1e-3 * start,
            );
            // No step at all is no headway. And the spans must be left as
            // they are at the step taken.
            if step == 0.0 || (!evaluated && !(self.slope_along(step, true) <= 0.0)) {
                return false;
            }
        }
        for k in 0..contacts {
            self.flow[k] += step * self.direction[k];
        }
        if let Some(k) = reverses {
            // Exactly at rest, to be asked again whether it sticks.
            self.flow[k] = 0.0;
            self.evaluate(0.0, false);
        }
        // Otherwise the evaluation at `step` is the evaluation of the new
        // flows: the same sums in the same order.
        self.direction.fill(0.0);
        true
    }

    /// Solve for Newton's step over the contacts that slip (`side` not zero):
    /// a tridiagonal system, symmetric and positive definite, by the Thomas
    /// algorithm. Held contacts get no step.
    fn solve_direction(&mut self) {
        let contacts = self.flow.len();
        for k in 0..contacts {
            if self.side[k] == 0 {
                (self.diag[k], self.lower[k], self.upper[k]) = (1.0, 0.0, 0.0);
                self.direction[k] = 0.0;
                continue;
            }
            self.diag[k] = self.curvature(k);
            self.lower[k] = if k > 0 && self.side[k - 1] != 0 {
                -self.weight[k - 1]
            } else {
                0.0
            };
            self.upper[k] = if k + 1 < contacts && self.side[k + 1] != 0 {
                -self.weight[k]
            } else {
                0.0
            };
            self.direction[k] = -(self.slope[k] + self.friction(k));
        }
        for k in 1..contacts {
            let factor = self.lower[k] / self.diag[k - 1];
            self.diag[k] -= factor * self.upper[k - 1];
            self.direction[k] -= factor * self.direction[k - 1];
        }
        self.direction[contacts - 1] /= self.diag[contacts - 1];
        for k in (0..contacts - 1).rev() {
            self.direction[k] =
                (self.direction[k] - self.upper[k] * self.direction[k + 1]) / self.diag[k];
        }
    }

    /// The friction term of contact `k` in the slope of `F`, for the way it
    /// is slipping.
    #[inline]
    fn friction(&self, k: usize) -> f64 {
        match self.side[k] {
            1 => self.hold_up[k],
            -1 => -self.hold_down[k],
            _ => 0.0,
        }
    }

    /// Slope of `F` along Newton's step, `fraction` of the way. Infinite
    /// where that would empty a span. With `evaluate`, the spans are worked
    /// out there first.
    fn slope_along(&mut self, fraction: f64, evaluate: bool) -> f64 {
        if evaluate && !self.evaluate(fraction, true) {
            return f64::INFINITY;
        }
        let mut sum = 0.0;
        for k in 0..self.flow.len() {
            if self.side[k] != 0 {
                let flow = self.flow[k] + fraction * self.direction[k];
                let below = match k {
                    0 => self.device_level,
                    _ => self.level[k - 1],
                };
                let slope = below - self.level[k] + self.drag * flow;
                sum += (slope + self.friction(k)) * self.direction[k];
            }
        }
        sum
    }

    /// Tension, `ψ` and curvature of every span at the flows plus `fraction`
    /// of Newton's step. Returns false if that would empty a span.
    fn evaluate(&mut self, fraction: f64, along: bool) -> bool {
        let spans = self.material.len();
        for i in 0..spans {
            let flow_at = |k: usize| {
                if along {
                    self.flow[k] + fraction * self.direction[k]
                } else {
                    self.flow[k]
                }
            };
            let flow_out = if i + 1 < spans { flow_at(i + 1) } else { 0.0 };
            let material = self.material[i] + flow_at(i) - flow_out;
            // `!(>)` so that a rope length that is not a number fails too.
            if !(material > 0.0) {
                return false;
            }
            let (tension, stiffness, firmest) = self.span_tension(i, material);
            if !tension.is_finite() {
                return false;
            }
            self.trial_tension[i] = tension;
            self.level[i] = (tension + DRAG_FLOOR).ln();
            self.weight[i] = stiffness / (tension + DRAG_FLOOR);
            self.firmness[i] = firmest / (tension + DRAG_FLOOR);
        }
        true
    }

    /// Set every contact in turn to the flow that suits it best with the
    /// others held: the fallback, which cannot fail. Each move lowers `F`.
    fn sweep(&mut self) {
        for k in 0..self.flow.len() {
            self.settle_contact(k);
        }
    }

    /// Set `flow[k]` to where `F` is lowest with every other flow held.
    ///
    /// Along that one flow the slope of `F` rises strictly: the span below
    /// tightens as rope leaves it, the span above eases, and the slip drag
    /// grows. So the flow is zero if the contact holds there, and otherwise
    /// the one root of the slope on the side it is pushed to.
    fn settle_contact(&mut self, k: usize) {
        if k == 0 && self.device_slip_force == f64::INFINITY {
            return;
        }
        let at_rest = self.slope_with(k, 0.0);
        let (sign, hold) = if at_rest + self.hold_up[k] < 0.0 {
            (1.0, self.hold_up[k])
        } else if at_rest - self.hold_down[k] > 0.0 {
            (-1.0, self.hold_down[k])
        } else {
            self.flow[k] = 0.0;
            return;
        };
        // How much it lacks with `amount` of rope gone that way: negative
        // while more must go, and infinite where a span would be emptied.
        let lacks = |amount: f64| sign * self.slope_with(k, sign * amount) + hold;
        // A first bracket from the curvature at rest, doubled until it holds
        // the root.
        let (mut low, mut low_lacks) = (0.0, lacks(0.0));
        let mut high = (-low_lacks / self.curvature(k)).max(FLOW_TOLERANCE);
        if !high.is_finite() {
            high = FLOW_TOLERANCE;
        }
        let mut high_lacks = lacks(high);
        let mut doublings = 0;
        while high_lacks <= 0.0 && doublings < 200 {
            (low, low_lacks) = (high, high_lacks);
            high *= 2.0;
            high_lacks = lacks(high);
            doublings += 1;
        }
        if !(high_lacks <= 0.0) {
            low = zero_of_rising(lacks, (low, low_lacks), (high, high_lacks), 0.1 * TOLERANCE).0;
        }
        // Short of the root by rounding at most, and never past it, so `F`
        // is lower there than where the contact started.
        self.flow[k] = sign * low;
    }

    /// Slope of `F` with `flow[k]` if that flow were `flow`, less the
    /// contact's own friction. Infinite toward the side that would empty a
    /// span: `+∞` for a flow that empties the span below, `-∞` the span above.
    fn slope_with(&self, k: usize, flow: f64) -> f64 {
        let spans = self.material.len();
        let flow_out = if k + 1 < spans { self.flow[k + 1] } else { 0.0 };
        let above = self.material[k] + flow - flow_out;
        if !(above > 0.0) {
            return f64::NEG_INFINITY;
        }
        let below_level = if k == 0 {
            self.device_level
        } else {
            let below = self.material[k - 1] + self.flow[k - 1] - flow;
            if !(below > 0.0) {
                return f64::INFINITY;
            }
            let (tension, ..) = self.span_tension(k - 1, below);
            if !tension.is_finite() {
                return f64::INFINITY;
            }
            (tension + DRAG_FLOOR).ln()
        };
        let (tension, ..) = self.span_tension(k, above);
        if !tension.is_finite() {
            return f64::NEG_INFINITY;
        }
        below_level - (tension + DRAG_FLOOR).ln() + self.drag * flow
    }

    /// Tension of span `i` if it held `material` metres of rope, in N, and
    /// its loss of tension per metre of rope added, in N/m.
    ///
    /// The tension never rises with more rope, which is all the solver
    /// needs of a rope law. A slack span has no stiffness: its tension
    /// stays zero whether rope moves in or out.
    ///
    /// The third number is that loss on the stiffest branch of the law, a
    /// span that contracts, whichever branch the span is on: what rounding
    /// in the rope length can do to the tension at worst, since the answer
    /// to a step may lie on the corner between two branches.
    #[inline(always)]
    fn span_tension(&self, i: usize, material: f64) -> (f64, f64, f64) {
        self.span_tension_near(i, material, self.trial_tension[i])
    }

    /// [`Chain::span_tension`], with a tension to start from where a body's
    /// give has to be solved for.
    #[inline(always)]
    fn span_tension_near(&self, i: usize, material: f64, guess: f64) -> (f64, f64, f64) {
        let per_metre = 1.0 / material;
        let before = self.strain[i];
        let (turn, viscosity) = (self.turn, self.viscosity);
        let rope = &self.rope;
        // Tension and its slope per unit strain when the span covers
        // `length`. Internal friction resists a contraction and not a
        // stretch: see [`TURN_RATE`].
        // `yields` is how much shorter each newton makes the span, which is
        // nothing once it is as short as a span gets.
        let law = |length: f64, yields: f64| {
            let (length, yields) = if length > SHORTEST_SPAN {
                (length, yields)
            } else {
                (SHORTEST_SPAN, 0.0)
            };
            let strain = length * per_metre - 1.0;
            let change = strain - before;
            let (tension, per_strain) = if change < turn {
                (
                    rope.elastic_tension(strain) + viscosity * change,
                    rope.elastic_stiffness(strain) + viscosity,
                )
            } else {
                (
                    rope.elastic_tension(strain) + viscosity * turn,
                    rope.elastic_stiffness(strain),
                )
            };
            // The tension, how fast it falls as the body gives per newton,
            // how fast as rope is added, and that at its stiffest.
            let softening = yields * per_strain * per_metre;
            let per_rope = length * per_metre * per_metre;
            (
                tension,
                softening,
                per_strain * per_rope,
                (rope.elastic_stiffness(strain) + viscosity) * per_rope,
            )
        };
        let (yielding, carried) = if self.bodies_give {
            self.body_of(i)
        } else {
            (0.0, 0.0)
        };
        let reach = self.length[i] - carried;
        let (rigid, mut softening, mut per_rope, mut firmest) = law(reach, yielding);
        if !(rigid > 0.0) {
            // `!(>)`: slack, or not a number, which the caller turns away.
            return (if rigid.is_nan() { rigid } else { 0.0 }, 0.0, firmest);
        }
        let mut tension = rigid;
        if yielding > 0.0 {
            if guess > 0.0 && guess < rigid {
                tension = guess;
            }
            // A body that gives shortens the span by `yielding * tension`,
            // which lowers the tension in turn: one equation in the tension,
            // whose two sides cross once between zero and the rigid value.
            // Newton's method, kept inside that bracket.
            let (mut low, mut high) = (0.0, rigid);
            for _ in 0..60 {
                let at;
                (at, softening, per_rope, firmest) = law(reach - yielding * tension, yielding);
                let error = tension - at;
                if error > 0.0 {
                    high = tension;
                } else {
                    low = tension;
                }
                let mut next = tension - error / (1.0 + softening);
                if !(next > low && next < high) {
                    next = 0.5 * (low + high);
                }
                let moved = (next - tension).abs();
                tension = next;
                if moved <= 1e-12 * tension || high - low <= 1e-12 * high {
                    break;
                }
            }
            if !(tension > 0.0) {
                return (0.0, 0.0, firmest);
            }
        }
        (tension, per_rope / (1.0 + softening), firmest)
    }

    /// What the bodies tied to span `i` add to it: how much shorter each
    /// newton of tension makes it, in m/N, and how much shorter it is before
    /// any tension, in m.
    #[inline]
    fn body_of(&self, i: usize) -> (f64, f64) {
        let end = self.length.len() - 1;
        let mut both = (0.0, 0.0);
        if i == 0 {
            both = (self.yield_per_newton[0], self.carried[0]);
        }
        if i == end {
            both = (both.0 + self.yield_per_newton[1], both.1 + self.carried[1]);
        }
        both
    }

    /// Strain of the rope in each span at the flows found, which are the
    /// flows last evaluated.
    fn find_trial_strains(&mut self) {
        let spans = self.material.len();
        for i in 0..spans {
            let flow_out = if i + 1 < spans { self.flow[i + 1] } else { 0.0 };
            let material = self.material[i] + self.flow[i] - flow_out;
            let tension = self.trial_tension[i];
            self.trial_strain[i] = if tension > 0.0 {
                let mut length = self.length[i];
                if self.bodies_give {
                    let (yielding, carried) = self.body_of(i);
                    length -= carried + yielding * tension;
                }
                length.max(SHORTEST_SPAN) / material - 1.0
            } else if self.strain[i] > 0.0 {
                self.relaxed_strain(self.strain[i])
            } else {
                0.0
            };
        }
    }

    /// Strain of a slack rope one step after it had strain `before`.
    ///
    /// With no tension, internal friction balances the elastic pull:
    /// `EA1 ε + EA3 ε³ + η ε' = 0`, here with `ε' = (ε - before) / dt`.
    fn relaxed_strain(&self, before: f64) -> f64 {
        // Newton's method from the solution of the linear part, which lies
        // above the root of this convex function, so the iteration descends
        // onto it without overshooting.
        let viscosity = self.viscosity;
        let mut strain = before * viscosity / (viscosity + self.rope.ea1);
        for _ in 0..20 {
            let f = self.rope.elastic_tension(strain) + viscosity * (strain - before);
            let step = f / (self.rope.elastic_stiffness(strain) + viscosity);
            strain -= step;
            if step.abs() <= 1e-16 * before {
                break;
            }
        }
        strain
    }

    /// Accept the flows found as the new state of the rope.
    fn commit(&mut self) {
        let spans = self.material.len();
        for i in 0..spans {
            let flow_out = if i + 1 < spans { self.flow[i + 1] } else { 0.0 };
            self.material[i] += self.flow[i] - flow_out;
        }
        self.strain.copy_from_slice(&self.trial_strain);
        self.tension.copy_from_slice(&self.trial_tension);
        let ends = [self.tension[0], self.tension[spans - 1]];
        for side in 0..2 {
            if self.body[side].0 > 0.0 {
                self.give[side] = self.yield_per_newton[side] * ends[side] + self.carried[side];
            }
        }
        self.paid_out += self.flow[0];
        // The flows are left in place: they are the starting guess for the
        // next step, which usually sees nearly the same slip.
    }

    /// Unstretched rope in all spans together, in m.
    #[cfg(test)]
    pub(crate) fn total_material(&self) -> f64 {
        self.material.iter().sum()
    }

    /// Largest amount by which any contact exceeds what it holds with the
    /// slip drag of the last step, in N.
    #[cfg(test)]
    pub(crate) fn worst_excess(&self) -> f64 {
        let level = |tension: f64| (tension + DRAG_FLOOR).ln();
        let over_device = level(self.tension[0]) - self.device_level - self.drag * self.flow[0];
        let mut worst = over_device * (self.tension[0] + DRAG_FLOOR);
        for k in 1..self.tension.len() {
            let rise = level(self.tension[k]) - level(self.tension[k - 1]);
            let drag = self.drag * self.flow[k].abs();
            let over = (rise - self.hold_up[k] - drag).max(-rise - self.hold_down[k] - drag);
            worst = worst.max(over * (self.tension[k].max(self.tension[k - 1]) + DRAG_FLOOR));
        }
        worst
    }

    /// Largest amount by which any contact exceeds what it holds, in N.
    #[cfg(test)]
    pub(crate) fn worst_violation(&self) -> f64 {
        let mut worst = self.tension[0] - self.device_slip_force;
        for k in 1..self.tension.len() {
            let (below, above) = (
                self.tension[k - 1] + DRAG_FLOOR,
                self.tension[k] + DRAG_FLOOR,
            );
            worst = worst
                .max(above - self.hold_up[k].exp() * below)
                .max(below - self.hold_down[k].exp() * above);
        }
        worst
    }
}

/// Narrow in on the zero of a function that only rises, known to be at most
/// zero at `low.0` (where it is `low.1`) and above zero, or infinite, at
/// `high.0`. Returns the largest place found where it is not above zero,
/// and whether that is where the function was worked out last: the search
/// stops once the function is within `near` of zero there, or the bracket
/// has closed.
///
/// Regula falsi in its Illinois form, which keeps the zero bracketed at
/// every step, and plain halving wherever a value is infinite.
fn zero_of_rising(
    mut value: impl FnMut(f64) -> f64,
    (mut low, mut at_low): (f64, f64),
    (mut high, mut at_high): (f64, f64),
    near: f64,
) -> (f64, bool) {
    // Which end stayed put at the last step: -1 the low one, 1 the high one.
    let mut stayed = 0;
    for _ in 0..SEARCH_EVALUATIONS {
        let middle = between(low, at_low, high, at_high);
        if !(middle > low && middle < high) {
            break;
        }
        let at = value(middle);
        if at <= 0.0 {
            (low, at_low) = (middle, at);
            if at >= -near {
                stayed = 1;
                break;
            }
            // An end that stays twice counts half, so that it cannot stay
            // for good.
            if stayed == 1 {
                at_high *= 0.5;
            }
            stayed = 1;
        } else {
            // Above zero, infinite, or not a number: past the zero.
            (high, at_high) = (middle, at);
            if stayed == -1 {
                at_low *= 0.5;
            }
            stayed = -1;
        }
    }
    (low, stayed == 1)
}

/// A point strictly between `low` and `high` at which to look next for the
/// zero of a rising function that is `at_low <= 0` there and `at_high > 0`
/// here: where the straight line through the two crosses zero, or the middle
/// where that is no use (a value that is infinite, or a crossing at an end).
fn between(low: f64, at_low: f64, high: f64, at_high: f64) -> f64 {
    let middle = 0.5 * (low + high);
    if !(at_low.is_finite() && at_high.is_finite()) {
        return middle;
    }
    let crossing = low - at_low * (high - low) / (at_high - at_low);
    if crossing > low && crossing < high {
        crossing
    } else {
        middle
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn two_spans(ratio: f64) -> Chain {
        Chain::new(&Rope::cobra(), &[5.0, 2.0], &[ratio], f64::INFINITY)
    }

    #[test]
    fn friction_resists_a_contraction_and_not_a_second_stretch() {
        let cobra = Rope::cobra();
        let mut rope = Chain::new(&cobra, &[10.0], &[], f64::INFINITY);
        let (dt, speed) = (1e-4, 2.0);
        let elastic = |length: f64| cobra.elastic_tension(length / 10.0 - 1.0);
        let trace = cobra.eta * TURN_RATE;
        let mut length = 10.0;
        // First stretch: the elastic curve.
        for _ in 0..3000 {
            length += speed * dt;
            rope.advance(length, length, dt);
            assert!((rope.tensions()[0] - elastic(length) - trace).abs() < 1e-6);
        }
        let peak = rope.tensions()[0];
        // Contraction: well below it, by the friction of that strain rate.
        for _ in 0..1000 {
            length -= 0.25 * speed * dt;
            rope.advance(length, length, dt);
        }
        let friction = cobra.eta * 0.25 * speed / 10.0;
        assert!(friction > 0.1 * peak);
        assert!((rope.tensions()[0] - (elastic(length) - friction)).abs() < 1e-6 * peak);
        // Second stretch: the elastic curve again, from the first step on,
        // and not the curve plus friction.
        for _ in 0..1000 {
            length += speed * dt;
            rope.advance(length, length, dt);
            assert!((rope.tensions()[0] - elastic(length) - trace).abs() < 1e-6);
        }
        assert_eq!(rope.stats().unsettled_steps, 0);
    }

    #[test]
    fn a_body_between_rope_and_mass_gives_as_a_spring_and_a_damper_would() {
        let cobra = Rope::cobra();
        let (stiffness, damping, dt) = (10_000.0, 800.0, 1e-4);
        let mut rope = Chain::new(&cobra, &[10.0], &[], f64::INFINITY);
        rope.set_bodies(None, Some((stiffness, damping)));
        // Pull the mass away at a steady speed, then hold it.
        let mut length = 10.0;
        let mut give = 0.0;
        for step in 0..20_000 {
            if step < 5000 {
                length += 1.0 * dt;
            }
            rope.advance(length, length, dt);
            let tension = rope.tensions()[0];
            // The rope's own stretch is what the body's give leaves of it.
            let strain = rope.strains()[0];
            let next = length - 10.0 * (1.0 + strain);
            // The body obeys tension = k give + c give'.
            assert!(
                (tension - (stiffness * next + damping * (next - give) / dt)).abs()
                    < 1e-6 * tension.max(1.0),
                "step {step}"
            );
            give = next;
        }
        // Held long enough, the damper has let go and the spring carries it.
        let tension = rope.tensions()[0];
        assert!((tension - stiffness * give).abs() < 1e-3 * tension);
        assert!(give > 0.05);
        assert_eq!(rope.stats().unsettled_steps, 0);
    }

    #[test]
    fn pulling_the_climber_end_loads_both_spans_at_the_capstan_ratio() {
        let ratio = 1.7;
        let mut rope = two_spans(ratio);
        for step in 1..=100 {
            rope.advance(5.0, 2.0 + 0.002 * step as f64, 1e-3);
        }
        let t = rope.tensions();
        assert!(t[1] > 100.0);
        // Exact up to the slip drag, which is a few hundredths of a newton here.
        let held = ratio * (t[0] + DRAG_FLOOR) - DRAG_FLOOR;
        assert!((t[1] - held).abs() < 0.1, "{t:?}");
        assert!((rope.total_material() - 7.0).abs() < 1e-12);
        assert_eq!(rope.stats().unsettled_steps, 0);
    }

    #[test]
    fn without_friction_both_spans_carry_the_same_tension() {
        let mut rope = two_spans(1.0);
        for step in 1..=100 {
            rope.advance(5.0, 2.0 + 0.002 * step as f64, 1e-3);
        }
        let t = rope.tensions();
        assert!((t[1] - t[0]).abs() < 0.1, "{t:?}");
        // 0.2 m of stretch spread over 7 m of rope.
        let strain = 0.2 / 7.0;
        let expected = Rope::cobra().elastic_tension(strain);
        assert!((t[1] - expected).abs() < 1.0, "{} vs {expected}", t[1]);
    }

    #[test]
    fn the_rope_sticks_while_the_ratio_stays_inside_the_friction_band() {
        let mut rope = two_spans(1.7);
        for step in 1..=100 {
            rope.advance(5.0, 2.0 + 0.002 * step as f64, 1e-3);
        }
        let held = rope.tensions()[0];
        // Ease off a little, slowly: the climber side drops, and the belayer
        // side must not notice until the ratio has swung all the way to the
        // other limit.
        let before = rope.tensions()[1];
        for step in 1..=20 {
            rope.advance(5.0, 2.2 - 1e-5 * step as f64, 1e-3);
        }
        assert!(rope.tensions()[1] < before - 5.0);
        // Held still, it only loses the trace of friction that
        // [`TURN_RATE`] leaves on a stretching rope.
        let trace = Rope::cobra().eta * TURN_RATE;
        assert!((held - rope.tensions()[0] - trace).abs() < 1e-6 * held);
        assert!(rope.worst_violation() <= 1e-6);
    }

    #[test]
    fn the_belay_device_caps_the_tension_and_pays_out_rope() {
        let mut rope = Chain::new(&Rope::cobra(), &[5.0, 2.0], &[1.5], 400.0);
        for step in 1..=200 {
            rope.advance(5.0, 2.0 + 0.005 * step as f64, 1e-3);
        }
        assert!((rope.tensions()[0] - 400.0).abs() < 0.1);
        assert!(rope.paid_out() > 0.1);
        assert!((rope.total_material() - 7.0 - rope.paid_out()).abs() < 1e-12);
        // Eased off, it does not take the rope back in.
        let paid = rope.paid_out();
        for step in 1..=200 {
            rope.advance(5.0, 3.0 - 0.005 * step as f64, 1e-3);
        }
        assert_eq!(rope.paid_out(), paid);
        assert_eq!(rope.stats().unsettled_steps, 0);
    }

    #[test]
    fn a_slack_rope_carries_nothing_and_stays_put() {
        let mut rope = two_spans(1.7);
        rope.advance(5.0, 1.5, 1e-3);
        assert_eq!(rope.tensions(), &[0.0, 0.0]);
        assert_eq!(rope.total_material(), 7.0);
        assert_eq!(rope.materials(), &[5.0, 2.0]);
    }

    #[test]
    fn a_contact_may_hold_more_one_way_than_the_other() {
        // A brake in the quickdraw: it holds a ratio of 3 against a pull
        // from the climber's side and 1.1 against one from the belayer's.
        let mut rope = two_spans(1.0);
        rope.set_hold(1, 3.0_f64.ln(), 1.1_f64.ln());
        for step in 1..=100 {
            rope.advance(5.0, 2.0 + 0.002 * step as f64, 1e-3);
        }
        let t = rope.tensions().to_vec();
        assert!(
            (t[1] + DRAG_FLOOR - 3.0 * (t[0] + DRAG_FLOOR)).abs() < 0.1,
            "{t:?}"
        );
        // Now the belayer's side is pulled and the climber's end let go.
        for step in 1..=300 {
            rope.advance(5.0 + 0.002 * step as f64, 2.2 - 0.0005 * step as f64, 1e-3);
        }
        let t = rope.tensions().to_vec();
        assert!(t[0] > 100.0);
        assert!(
            (t[0] + DRAG_FLOOR - 1.1 * (t[1] + DRAG_FLOOR)).abs() < 0.1,
            "{t:?}"
        );
        assert_eq!(rope.stats().unsettled_steps, 0);
    }

    /// A small random number generator, so that the tests need no crate.
    struct Random(u64);

    impl Random {
        fn next(&mut self) -> f64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 >> 11) as f64 / (1u64 << 53) as f64
        }

        fn between(&mut self, low: f64, high: f64) -> f64 {
            low + (high - low) * self.next()
        }
    }

    /// A chain of up to `most_spans` spans with random lengths and holds, some very
    /// short, and ends that are jerked about at random, slack included.
    fn jerked(seed: u64, dt: f64, steps: usize, most_spans: usize, fallback_only: bool) -> Chain {
        let mut random = Random(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
        let spans = 1 + (random.next() * most_spans as f64) as usize;
        let lengths: Vec<f64> = (0..spans)
            .map(|_| {
                if random.next() < 0.2 {
                    random.between(0.01, 0.05)
                } else {
                    random.between(0.3, 6.0)
                }
            })
            .collect();
        let ratios: Vec<f64> = (1..spans).map(|_| random.between(1.0, 2.5)).collect();
        let slip = if random.next() < 0.3 {
            random.between(500.0, 3000.0)
        } else {
            f64::INFINITY
        };
        let mut rope = Chain::new(&Rope::joker(), &lengths, &ratios, slip);
        if random.next() < 0.5 {
            rope.set_bodies(Some((10_000.0, 800.0)), Some((10_000.0, 800.0)));
        }
        for k in 1..spans {
            if random.next() < 0.3 {
                rope.set_hold(k, random.between(0.0, 1.0), random.between(0.0, 1.0));
            }
        }
        let (mut first, mut last) = (lengths[0], lengths[spans - 1]);
        let (mut speed_first, mut speed_last) = (0.0, 0.0);
        for step in 0..steps {
            if step % 50 == 0 {
                speed_first = random.between(-3.0, 3.0);
                speed_last = random.between(-6.0, 8.0);
            }
            first = (first + speed_first * dt).max(0.5 * lengths[0]);
            last = (last + speed_last * dt).max(0.5 * lengths[spans - 1]);
            if spans == 1 {
                first = last;
            }
            // A moving middle too: the quickdraws swing.
            for (i, &rest) in lengths.iter().enumerate().take(spans - 1).skip(1) {
                let wobble = 0.02 * (0.01 * step as f64 + i as f64).sin();
                rope.set_length(i, rest * (1.0 + wobble));
            }
            if fallback_only {
                rope.advance_by_sweeps(first, last, dt);
            } else {
                rope.advance(first, last, dt);
            }
            assert!(
                rope.tensions().iter().all(|t| t.is_finite() && *t >= 0.0),
                "seed {seed} step {step}: {:?}",
                rope.tensions()
            );
        }
        rope
    }

    impl Chain {
        /// A step settled by the sweeps alone, for a second opinion.
        fn advance_by_sweeps(&mut self, first: f64, last: f64, dt: f64) {
            let end = self.length.len() - 1;
            self.length[0] = first;
            self.length[end] = last;
            for side in 0..2 {
                let (stiffness, damping) = self.body[side];
                if stiffness > 0.0 {
                    let per_step = damping / dt;
                    self.yield_per_newton[side] = 1.0 / (stiffness + per_step);
                    self.carried[side] = per_step * self.give[side] * self.yield_per_newton[side];
                }
            }
            self.viscosity = self.rope.eta / dt;
            self.drag = SLIP_DRAG / dt;
            self.turn = TURN_RATE * dt;
            self.flow.fill(0.0);
            let mut sweeps = 0;
            loop {
                self.sweep();
                self.evaluate(0.0, false);
                sweeps += 1;
                if self.misfit().worst <= 1.0 {
                    break;
                }
                assert!(sweeps < 2_000_000, "the sweeps did not settle");
            }
            self.stats.iterations += sweeps;
            self.find_trial_strains();
            self.commit();
        }
    }

    #[test]
    fn random_chains_jerked_about_settle_every_step_and_lose_no_rope() {
        let (mut steps, mut iterations, mut relaxed) = (0, 0, 0);
        for seed in 1..=300 {
            for dt in [1e-4, 1e-3, 5e-3] {
                let rope = jerked(seed, dt, 400, 9, false);
                let stats = rope.stats();
                assert_eq!(stats.unsettled_steps, 0, "seed {seed} dt {dt}: {stats:?}");
                (steps, iterations, relaxed) = (
                    steps + stats.solves,
                    iterations + stats.iterations,
                    relaxed + stats.relaxed_steps,
                );
                assert!(
                    rope.worst_excess() < 0.01,
                    "seed {seed} dt {dt}: {}",
                    rope.worst_excess()
                );
                assert!(rope.total_material().is_finite());
            }
        }
        println!("{steps} steps, {iterations} iterations, {relaxed} steps with sweeps");
    }

    #[test]
    fn newton_and_the_sweeps_find_the_same_rope() {
        // The step has one answer, so two methods that share nothing but
        // the rope law must agree on it.
        let (mut worst, mut sweeps): (f64, u64) = (0.0, 0);
        // Short chains: the sweeps take tens of thousands of rounds a step
        // on a long one, which is why they are the fallback.
        for seed in 1..=60 {
            let by_newton = jerked(seed, 1e-3, 60, 3, false);
            let by_sweeps = jerked(seed, 1e-3, 60, 3, true);
            sweeps += by_sweeps.stats().iterations;
            for (a, b) in by_newton.tensions().iter().zip(by_sweeps.tensions()) {
                worst = worst.max((a - b).abs() / a.abs().max(1.0));
                assert!(
                    (a - b).abs() <= 1e-4 * a.abs().max(1.0),
                    "seed {seed}: {:?} against {:?}",
                    by_newton.tensions(),
                    by_sweeps.tensions()
                );
            }
        }
        println!("largest difference {worst:.1e}, {sweeps} sweeps");
    }

    #[test]
    fn a_span_cut_in_two_pulls_as_before_and_joined_again_is_as_it_was() {
        // Two spans with friction between them, loaded by pulling the
        // climber's end, and held until the rope has stopped creeping.
        let mut rope = two_spans(1.4);
        for step in 1..=3000 {
            rope.advance(5.0, 2.0 + 0.5 * (step as f64 / 500.0).min(1.0), 1e-3);
        }
        let (tensions, materials) = (rope.tensions().to_vec(), rope.materials().to_vec());
        let whole = rope.total_material();
        assert!(tensions[1] > 1000.0, "{tensions:?}");
        let same = |now: f64, before: f64| (now / before - 1.0).abs() < 1e-3;
        // The rope comes to lie on a corner 0.3 of the way up the second
        // span, with no angle yet: nothing changes.
        rope.split(1, 0.3);
        assert_eq!(rope.spans(), 3);
        assert!((rope.total_material() - whole).abs() < 1e-12);
        rope.set_length(1, 0.3 * 2.5);
        rope.advance(5.0, 0.7 * 2.5, 1e-3);
        let now = rope.tensions();
        assert!(
            same(now[0], tensions[0]) && same(now[1], tensions[1]) && same(now[2], tensions[1]),
            "{now:?} {tensions:?}"
        );
        assert!(rope.worst_excess() < 0.01);
        // It lifts off again.
        rope.join(2);
        assert_eq!(rope.spans(), 2);
        assert!((rope.total_material() - whole).abs() < 1e-12);
        rope.advance(5.0, 2.5, 1e-3);
        let now = rope.tensions();
        assert!(
            same(now[0], tensions[0]) && same(now[1], tensions[1]),
            "{now:?} {tensions:?}"
        );
        for (now, before) in rope.materials().iter().zip(&materials) {
            assert!((now - before).abs() < 1e-5, "{now} {before}");
        }
        // A corner that holds: pulled on, the part beyond it carries more.
        rope.split(1, 0.5);
        rope.set_ratio(2, 1.3);
        rope.set_length(1, 1.25);
        for step in 1..=100 {
            rope.advance(5.0, 1.25 + 0.0005 * step as f64, 1e-3);
        }
        let now = rope.tensions();
        assert!(now[2] > 1.25 * now[1] && now[2] < 1.31 * now[1], "{now:?}");
        assert!(rope.worst_excess() < 0.01);
        assert!((rope.total_material() - whole).abs() < 1e-12);
    }

    #[test]
    fn rope_is_only_ever_added_by_the_device() {
        for seed in 1..=50 {
            let mut random = Random(seed * 77 + 1);
            let lengths = [4.0, 0.02, 3.0, 2.0];
            let mut rope = Chain::new(&Rope::cobra(), &lengths, &[1.3, 1.2, 1.9], 1500.0);
            let mut last = 2.0;
            for _ in 0..2000 {
                last = (last + random.between(-0.004, 0.006)).max(1.0);
                rope.advance(4.0, last, 1e-3);
            }
            assert!((rope.total_material() - 9.02 - rope.paid_out()).abs() < 1e-9);
            assert!(rope.tensions()[0] <= 1500.0 * 1.001);
            assert_eq!(rope.stats().unsettled_steps, 0);
        }
    }
}
