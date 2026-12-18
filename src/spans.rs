//! Rope running through a line of quickdraws: the inner loop of the lead-fall
//! model.
//!
//! The rope is cut into spans by the quickdraws. Span 0 runs from the belay
//! device to the first quickdraw, span `n` from the last quickdraw to the
//! climber. The rope itself is treated as weightless, so the tension is the
//! same everywhere within a span and follows from how much unstretched rope
//! the span holds:
//!
//! ```text
//!   strain  = span length / unstretched rope in span - 1
//!   tension = EA1 ε + EA3 ε³ + η ε' Φ      (never negative: a rope cannot push)
//! ```
//!
//! Rope can pass from one span to the next through a quickdraw, against
//! friction. A carabiner holds a tension ratio of up to `e^(μθ)` across it
//! (the capstan equation, θ being the angle the rope turns through), so at
//! quickdraw `k`, with `R = e^(μθ)`:
//!
//! ```text
//!   stick:                    T[k] <= R T[k-1] + f   and   T[k-1] <= R T[k] + f
//!   slip toward the climber:  T[k]   = R T[k-1] + f
//!   slip toward the belayer:  T[k-1] = R T[k]   + f
//! ```
//!
//! `f` is a small constant drag (see [`DRAG_FLOOR`]), and a slipping contact
//! adds a trace of drag that grows with slip speed (see [`SLIP_DRAG`]). The
//! belay device is handled the same way: it holds until the tension reaches
//! its slip force and then pays out rope at that tension.
//!
//! Each time step, the two ends of the rope have moved and the unknowns are
//! the amounts of rope `flow[k]` that passed each contact. Sticking contacts
//! contribute `flow[k] = 0`, slipping ones their equation above. Because each
//! equation only involves the two spans next to the contact, Newton's method
//! on this system needs one tridiagonal solve per iteration, which costs a
//! few operations per quickdraw. Which contacts stick and which slip is
//! decided along the way: a sticking contact starts to slip when its limit is
//! exceeded, a slipping one sticks when its flow would reverse.
//!
//! The friction switch Φ of the paper is applied per span: internal friction
//! acts on a span while it contracts and does not resist a stretch, the
//! paper's `Φ(-y')` (but see [`TURN_RATE`]). With no quickdraws this is
//! exactly the paper's rule.
//! Every stretch therefore follows the same elastic curve, the first one
//! and any later one, as when a belayer who was lifted is stopped at the
//! first quickdraw and the rope is loaded a second time.
//!
//! The two ends of the rope may be tied to something that gives: a person in
//! a harness rather than a block of steel. Such a body is a spring and a
//! damper side by side between the mass and the rope's end, so the end span
//! is shorter than the distance to the mass by the body's give, which in
//! turn follows from the span's own tension. See [`Spans::set_bodies`].

use crate::rope::Rope;

/// Friction of a carabiner on a rope that carries no tension, in N.
///
/// The capstan equation alone gives no friction at zero tension, which leaves
/// a slack rope free to drift. A newton of drag pins it down and is far below
/// any load of interest.
pub(crate) const DRAG_FLOOR: f64 = 1.0;

/// A contact equation counts as satisfied within this many newtons, or
/// within the change in force that [`FLOW_TOLERANCE`] of rope would cause,
/// whichever is larger.
///
/// The second part matters for a span that contracts. It then resists
/// a change in strain with `η / dt`, which makes it so stiff over one step
/// that rounding in the last digit of its rope length already moves the
/// tension by more than the first tolerance.
const FORCE_TOLERANCE: f64 = 1e-7;

/// Flows are resolved to this many metres: a tenth of a picometre.
const FLOW_TOLERANCE: f64 = 1e-13;

/// Extra friction of a slipping contact per unit of slip speed, in N·s/m.
///
/// Pure dry friction leaves one case undetermined. A stretch of rope with
/// slack at both ends can slide through its quickdraws without any tension
/// changing, so if all those quickdraws slip there are more equations than
/// unknown tensions and no unique set of flows. A trace of drag that grows
/// with slip speed settles it: sliding now costs something, so the rope only
/// slides as far as it must. At 5 m/s the drag amounts to 0.05 N.
const SLIP_DRAG: f64 = 0.01;

/// No Newton step moves more rope than this through a contact, in m.
const LONGEST_STEP: f64 = 0.05;

/// Internal friction resists a contraction and not a stretch, and it changes
/// over at a strain rate of this much per second, not at zero.
///
/// The paper's step sits at zero, and so does a rope at rest. Friction
/// makes a contracting span some thousand times stiffer over one step than
/// a stretching one, so with the corner at zero a span held still would be
/// stiff against letting rope in and soft against letting it out, and
/// Newton's method, which works from the slope at the point where it
/// stands, would be standing on the corner at every step. Moved up by a
/// hair, the corner leaves a resting span stiff both ways. The price is that a stretching
/// rope carries the friction of this strain rate: a hundredth of a newton.
const TURN_RATE: f64 = 1e-6;

const MAX_ITERATIONS: usize = 60;

/// Iterations a solve has at least left once its steps stop at corners.
const CORNER_ITERATIONS: usize = 30;

/// Newton steps on which a span turns between stretching and contracting
/// are let through unchecked this many times in a solve.
const TURNS_PER_SOLVE: usize = 12;

/// A Newton step is given up once it has been cut down to this fraction.
const SMALLEST_FRACTION: f64 = 1e-6;

/// A step cut short at a span's corner ends this far past it, as a fraction
/// of the rope in the span, so that the next step sees the slope beyond: a
/// few dozen times the rounding of the arithmetic, and far less than the
/// rope that would move a contact's force by its tolerance.
const PAST_CORNER: f64 = 64.0 * f64::EPSILON;

/// Sweeps of the fallback, [`Spans::relax`], and how often between them
/// Newton's method is tried again from where the sweeps have got to.
const MAX_SWEEPS: usize = 100;
const SWEEPS_PER_NEWTON: usize = 25;

/// After failing this many steps running, the fallback is not tried again
/// until a step settles without it.
const RELAX_FAILURES: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Slip {
    Stick,
    TowardClimber,
    TowardBelayer,
}

/// The rope's law for an attempt at a step: as it is, or bent for one of
/// the later attempts of [`Spans::settle`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Law {
    Plain,
    /// The rope may push.
    Pushing,
    /// Internal friction resists a stretch too.
    BothWays,
}

/// How hard the solver had to work, for tests and benchmarks.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SolverStats {
    /// Rope solves: one per time step, two more for a second attempt.
    pub solves: u64,
    /// Newton iterations over all solves.
    pub iterations: u64,
    /// Steps the solver could not settle, taken with the rope held still in
    /// every contact. Should be zero or very few.
    pub unsettled_steps: u64,
    /// Steps that Newton's method could not settle and the fallback did.
    pub relaxed_steps: u64,
    /// Steps that needed a second attempt, and those that the fallback could
    /// not settle either and were tried with friction acting both ways: see
    /// `Spans::settle`.
    pub second_attempts: u64,
    pub third_attempts: u64,
}

/// The rope between belay device and climber, span by span.
///
/// Contacts are numbered like the spans above them: contact 0 is the belay
/// device, contact `k` is the quickdraw between spans `k - 1` and `k`.
pub(crate) struct Spans {
    rope: Rope,
    device_slip_force: f64,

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
    /// Whether either body gives at all.
    bodies_give: bool,
    /// How far each body has given, in m.
    give: [f64; 2],
    /// For this step, a body's give is `yield_per_newton * tension + carried`:
    /// the implicit Euler step of `tension = k give + c give'`.
    yield_per_newton: [f64; 2],
    carried: [f64; 2],

    // Per contact.
    /// Capstan ratio `e^(μθ)`. Entry 0 is unused.
    ratio: Vec<f64>,
    slip: Vec<Slip>,
    /// Rope that has passed the belay device, in m.
    paid_out: f64,

    // Workspace of the solver, kept here so that a step allocates nothing.
    /// Rope passing each contact toward the climber during this step, in m.
    flow: Vec<f64>,
    trial_tension: Vec<f64>,
    trial_strain: Vec<f64>,
    /// Loss of tension per metre of rope added to a span, in N/m.
    stiffness: Vec<f64>,
    lower: Vec<f64>,
    diag: Vec<f64>,
    upper: Vec<f64>,
    rhs: Vec<f64>,
    // The state a step started from, for a second attempt.
    saved_flow: Vec<f64>,
    saved_slip: Vec<Slip>,
    /// Flows the fallback had reached before trying Newton's method again.
    swept_flow: Vec<f64>,
    /// Steps running on which the fallback failed.
    relax_failures: usize,
    /// [`SLIP_DRAG`] per metre of flow in the current step, in N/m.
    drag: f64,
    /// Whether Newton's steps stop at the first corner of any span's
    /// tension law: see [`Spans::solve`].
    by_corners: bool,
    /// Where those corners are, as rope in the span, in m: where it goes
    /// slack, and where it turns between contracting and stretching.
    slack_at: Vec<f64>,
    turn_at: Vec<f64>,
    /// Each contact's tolerance at the start of the latest step, which is
    /// what [`Spans::misfit`] measures in when steps stop at corners.
    held_tolerance: Vec<f64>,
    /// Whether each span was contracting at the last evaluation, and
    /// whether any span changed that in it.
    contracting: Vec<bool>,
    turned: bool,
    /// [`TURN_RATE`] over one step.
    turn: f64,
    law: Law,

    stats: SolverStats,
    /// Tests only: the first this many solves of every step fail, and so
    /// does the fallback if `fail_relax`, to reach the later attempts.
    #[cfg(test)]
    fail_first: usize,
    #[cfg(test)]
    fail_relax: bool,
    #[cfg(test)]
    tried: usize,
}

impl Spans {
    /// A rope lying unstretched along spans of the given lengths.
    ///
    /// `ratios[k - 1]` is the capstan ratio of quickdraw `k`, so there is one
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
        let mut ratio = vec![1.0];
        ratio.extend_from_slice(ratios);
        Spans {
            rope: *rope,
            device_slip_force,
            length: lengths.to_vec(),
            material: lengths.to_vec(),
            strain: vec![0.0; spans],
            tension: vec![0.0; spans],
            body: [(0.0, 0.0); 2],
            bodies_give: false,
            give: [0.0; 2],
            yield_per_newton: [0.0; 2],
            carried: [0.0; 2],
            ratio,
            slip: vec![Slip::Stick; spans],
            paid_out: 0.0,
            flow: vec![0.0; spans],
            trial_tension: vec![0.0; spans],
            trial_strain: vec![0.0; spans],
            stiffness: vec![0.0; spans],
            lower: vec![0.0; spans],
            diag: vec![0.0; spans],
            upper: vec![0.0; spans],
            rhs: vec![0.0; spans],
            saved_flow: vec![0.0; spans],
            saved_slip: vec![Slip::Stick; spans],
            swept_flow: vec![0.0; spans],
            relax_failures: 0,
            law: Law::Plain,
            drag: 0.0,
            by_corners: false,
            slack_at: vec![0.0; spans],
            turn_at: vec![0.0; spans],
            held_tolerance: vec![0.0; spans],
            contracting: vec![false; spans],
            turned: false,
            turn: 0.0,
            stats: SolverStats::default(),
            #[cfg(test)]
            fail_first: 0,
            #[cfg(test)]
            fail_relax: false,
            #[cfg(test)]
            tried: 0,
        }
    }

    /// Tie the rope's ends to bodies that give: the belayer's at the first
    /// span, the climber's at the last. Each is `(stiffness in N/m, damping
    /// in N·s/m)`; `None` is a rigid body.
    pub(crate) fn set_bodies(&mut self, belayer: Option<(f64, f64)>, climber: Option<(f64, f64)>) {
        self.body = [belayer.unwrap_or((0.0, 0.0)), climber.unwrap_or((0.0, 0.0))];
        self.bodies_give = self.body.iter().any(|body| body.0 > 0.0);
    }

    /// Change the capstan ratio of quickdraw `k` (counted from 1), for a rope
    /// whose angle there changes because the belayer has moved.
    pub(crate) fn set_ratio(&mut self, k: usize, ratio: f64) {
        self.ratio[k] = ratio;
    }

    /// Change the distance span `i` covers, for a quickdraw that has swung.
    pub(crate) fn set_length(&mut self, i: usize, length: f64) {
        self.length[i] = length;
    }

    /// Contacts `c` and `c + 1` come together, as two carabiners that touch
    /// do: span `c` between them goes, and its rope joins the span below.
    /// Set the length of that span and the contact's ratio afterwards.
    pub(crate) fn join(&mut self, c: usize) {
        let (m, n) = (self.material[c - 1], self.material[c]);
        if m + n > 0.0 {
            self.strain[c - 1] = (m * self.strain[c - 1] + n * self.strain[c]) / (m + n);
        }
        self.material[c - 1] = m + n;
        for v in [
            &mut self.length,
            &mut self.material,
            &mut self.strain,
            &mut self.tension,
            &mut self.trial_tension,
            &mut self.trial_strain,
            &mut self.stiffness,
            &mut self.lower,
            &mut self.diag,
            &mut self.upper,
            &mut self.rhs,
            &mut self.slack_at,
            &mut self.turn_at,
            &mut self.ratio,
            &mut self.flow,
            &mut self.saved_flow,
            &mut self.swept_flow,
            &mut self.held_tolerance,
        ] {
            v.remove(c);
        }
        self.contracting.remove(c);
        self.slip.remove(c);
        self.saved_slip.remove(c);
    }

    /// Contact `c` parts in two, as two carabiners that touched do: a span
    /// `length` long between them, at the strain of the span below, takes
    /// its rope from that span. Set the contacts' ratios afterwards.
    pub(crate) fn part(&mut self, c: usize, length: f64) {
        let below = c - 1;
        let material = (length / (1.0 + self.strain[below])).min(self.material[below]);
        self.material[below] -= material;
        let copy = |v: &mut Vec<f64>| {
            let value = v[below];
            v.insert(c, value);
        };
        for v in [
            &mut self.strain,
            &mut self.tension,
            &mut self.trial_tension,
            &mut self.trial_strain,
            &mut self.stiffness,
            &mut self.lower,
            &mut self.diag,
            &mut self.upper,
            &mut self.rhs,
            &mut self.slack_at,
            &mut self.turn_at,
        ] {
            copy(v);
        }
        self.length.insert(c, length);
        self.material.insert(c, material);
        self.contracting.insert(c, self.contracting[below]);
        // The new contact is as the one it parted from was.
        for v in [
            &mut self.ratio,
            &mut self.flow,
            &mut self.saved_flow,
            &mut self.swept_flow,
            &mut self.held_tolerance,
        ] {
            let value = v[c];
            v.insert(c, value);
        }
        let (slip, saved) = (self.slip[c], self.saved_slip[c]);
        self.slip.insert(c, slip);
        self.saved_slip.insert(c, saved);
    }

    /// Tension in each span, in N.
    pub(crate) fn tensions(&self) -> &[f64] {
        &self.tension
    }

    /// Strain of the rope in each span: stretch per metre of unstretched rope.
    pub(crate) fn strains(&self) -> &[f64] {
        &self.strain
    }

    /// Unstretched rope in each span, in m. Rope that has slid through
    /// contact `k` toward the climber since the start is the rope paid out
    /// less the growth of the spans below it.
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
    /// the spans in between keep theirs unless [`Spans::set_length`] was
    /// called. With no quickdraws there is a single span and only `last` is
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

        let viscosity = self.rope.eta / dt;
        self.drag = SLIP_DRAG / dt;
        self.turn = TURN_RATE * dt;
        if self.settle(viscosity) {
            self.find_trial_strains(viscosity);
            self.law = Law::Plain;
        } else {
            // Nothing found the flows. Take the step with the rope held
            // still in every contact instead, which needs no solve.
            // Friction limits may be exceeded until the next step, which
            // starts afresh.
            self.stats.unsettled_steps += 1;
            self.slip.fill(Slip::Stick);
            self.flow.fill(0.0);
            self.evaluate(viscosity);
            self.find_trial_strains(viscosity);
        }
        self.commit();
    }

    /// Solve for the flows. Returns false if no solve converged.
    fn settle(&mut self, viscosity: f64) -> bool {
        self.saved_flow.copy_from_slice(&self.flow);
        self.saved_slip.copy_from_slice(&self.slip);
        #[cfg(test)]
        {
            self.tried = 0;
        }
        if self.solve(viscosity, false) {
            self.relax_failures = 0;
            return true;
        }
        // The solver lost its way, as it can when something stops dead (a
        // belayer running into the first quickdraw or the rock) and last step's flows
        // are a poor first guess. A contracting span is so stiff over one
        // step that a tenth of a millimetre too much rope swings its
        // tension by kilonewtons; spans then go slack left and right, and a
        // slack span tells Newton's method nothing. Solve first for a rope
        // that could push, which has no such dead ends, and start again
        // from there.
        self.stats.second_attempts += 1;
        self.flow.copy_from_slice(&self.saved_flow);
        self.slip.copy_from_slice(&self.saved_slip);
        self.law = Law::Pushing;
        let found = self.solve(viscosity, false);
        self.law = Law::Plain;
        if found && self.solve(viscosity, false) {
            self.relax_failures = 0;
            return true;
        }
        // Still lost: the fallback, slow but sure. Where it has failed
        // several steps running, the rope is in a state it cannot handle
        // (see below), and it waits until a step settles again.
        if self.relax_failures < RELAX_FAILURES {
            if self.relax(viscosity) {
                self.stats.relaxed_steps += 1;
                self.relax_failures = 0;
                return true;
            }
            self.relax_failures += 1;
        }
        // The last resorts, which change the model for this one step. The
        // fallback fails where a span would have to give up more than half
        // its rope in one step. Take this one step with friction acting
        // both ways, which makes every span stiff alike, and if that fails
        // too, with the rope held still (see `advance`).
        self.stats.third_attempts += 1;
        self.flow.copy_from_slice(&self.saved_flow);
        self.slip.copy_from_slice(&self.saved_slip);
        self.law = Law::BothWays;
        if self.solve(viscosity, false) {
            return true;
        }
        self.law = Law::Plain;
        false
    }

    /// Newton's method on the contact equations. On success the flows,
    /// `trial_tension` and `slip` describe the settled rope.
    ///
    /// It starts from the previous step's flows and from which contacts were
    /// slipping then, and almost always converges in one or two iterations.
    ///
    /// The equations have kinks: a span's tension law has three pieces,
    /// slack, contracting and stretching, which meet at zero tension and
    /// zero strain rate with slopes of 0, `η / dt` and `EA` per unit strain,
    /// some thousand times apart. And a contact changes its equation when it
    /// starts or stops slipping. A full Newton step can jump across a kink
    /// and land somewhere worse, so each step is checked: if it left the
    /// slipping contacts further from their equations than before, and
    /// outside tolerance, it is taken back.
    ///
    /// From then on each step stops just past the first corner of a span's
    /// law that it reaches, and the next step starts with that span's slope
    /// beyond the corner. The equations are smooth between corners, so
    /// Newton's method is then a piecewise-smooth active-set method: it
    /// cannot jump back and forth over a corner, where the root of a span
    /// that is about to go slack can lie in a window of a few nanometres of
    /// rope. Steps that still make things worse are halved. `by_corners`
    /// starts there.
    fn solve(&mut self, viscosity: f64, by_corners: bool) -> bool {
        self.by_corners = by_corners;
        let contacts = self.slip.len();
        self.stats.solves += 1;
        #[cfg(test)]
        {
            self.tried += 1;
            if self.tried <= self.fail_first {
                return false;
            }
        }
        // Misfit before the latest step, and how much of that step is applied.
        let mut misfit_before = f64::INFINITY;
        let mut fraction = 1.0;
        let mut turns_left = TURNS_PER_SOLVE;
        let mut iterations_left = MAX_ITERATIONS;
        if self.by_corners {
            self.find_corners(viscosity);
        }

        while iterations_left > 0 {
            iterations_left -= 1;
            self.stats.iterations += 1;
            self.turned = false;
            let mut valid = self.evaluate(viscosity);
            if !valid && !misfit_before.is_finite() {
                // Last step's flows would empty a span with this step's
                // lengths. Start from the rope held still instead, which
                // leaves every span the rope it has.
                self.flow.fill(0.0);
                self.slip.fill(Slip::Stick);
                valid = self.evaluate(viscosity);
                if !valid {
                    return false;
                }
            }
            // Before the first step there is nothing to compare with. And a
            // step on which a span turned from stretching to contracting or
            // back is let through whatever it did to the misfit: friction
            // makes a contracting span some thousand times stiffer over one
            // step, so crossing that corner looks like a step for the
            // worse, while the next step, taken with the right stiffness,
            // lands on the answer. Steps cut at corners need no such leave.
            let worse = misfit_before.is_finite()
                && !(self.turned && turns_left > 0 && !self.by_corners)
                && self.misfit() > misfit_before.max(1.0);
            if self.turned {
                turns_left = turns_left.saturating_sub(1);
            }
            if !valid || worse {
                if !self.by_corners {
                    // A step that overshoots usually jumped over a corner of
                    // some span's law. Take all of it back and go on corner
                    // by corner, with at least CORNER_ITERATIONS to go.
                    // `rhs` still holds the step that led here.
                    for k in 0..contacts {
                        self.flow[k] -= fraction * self.rhs[k];
                    }
                    fraction = 1.0;
                    misfit_before = f64::INFINITY;
                    self.by_corners = true;
                    self.find_corners(viscosity);
                    iterations_left = iterations_left.max(CORNER_ITERATIONS);
                    continue;
                }
                fraction *= 0.5;
                if fraction < SMALLEST_FRACTION || !valid && !misfit_before.is_finite() {
                    return false;
                }
                for k in 0..contacts {
                    self.flow[k] -= fraction * self.rhs[k];
                }
                continue;
            }

            let mut settled = true;
            misfit_before = 0.0;
            for k in 0..contacts {
                let (contact_settled, error) = self.update_contact(k);
                settled &= contact_settled;
                misfit_before += error * error;
                if self.by_corners {
                    self.held_tolerance[k] = self.tolerance(k);
                }
            }
            if settled {
                return true;
            }
            fraction = 1.0;
            if !self.solve_tridiagonal() {
                return false;
            }
            let longest = self.rhs.iter().fold(0.0_f64, |a, x| a.max(x.abs()));
            let mut scale = if longest > LONGEST_STEP {
                LONGEST_STEP / longest
            } else {
                1.0
            };
            if self.by_corners {
                scale *= self.to_first_corner(scale);
            }
            if scale < 1.0 {
                self.rhs.iter_mut().for_each(|x| *x *= scale);
            }
            for k in 0..contacts {
                self.flow[k] += self.rhs[k];
            }
        }
        false
    }

    /// Where each span's law has its corners this step, as rope in the span:
    /// see `slack_at` and `turn_at`. With the rope allowed to push there is
    /// no slack corner, and with friction both ways no turn.
    #[cold]
    #[inline(never)]
    fn find_corners(&mut self, viscosity: f64) {
        for i in 0..self.material.len() {
            let before = self.strain[i];
            let (yielding, carried) = if self.bodies_give {
                self.body_of(i)
            } else {
                (0.0, 0.0)
            };
            let reach = self.length[i] - carried;
            // The turn, at a strain rate of TURN_RATE. Tension is continuous
            // there, so the body's give is that of the tension at the turn.
            let turned = before + self.turn;
            let at_turn = self.rope.elastic_tension(turned) + viscosity * self.turn;
            self.turn_at[i] = if self.law == Law::BothWays {
                f64::NAN
            } else {
                (reach - yielding * at_turn.max(0.0)) / (1.0 + turned)
            };
            // Zero tension, while contracting: where internal friction
            // balances the elastic pull. If that lies past the turn, the
            // span goes slack while stretching, at the tension the turn
            // rate leaves.
            let mut slack = if before > 0.0 {
                self.relaxed_strain(before, viscosity)
            } else {
                before * viscosity / (viscosity + self.rope.ea1)
            };
            if slack - before >= self.turn && self.law != Law::BothWays {
                slack = -viscosity * self.turn / self.rope.ea1;
            }
            self.slack_at[i] = if self.law == Law::Pushing {
                f64::NAN
            } else {
                reach / (1.0 + slack)
            };
        }
    }

    /// The fraction of the step now in `rhs`, times `scale`, that takes it
    /// just past the first corner of any span's law, or 1 if it reaches
    /// none.
    fn to_first_corner(&self, scale: f64) -> f64 {
        let spans = self.material.len();
        let mut fraction = 1.0_f64;
        for i in 0..spans {
            let flow_out = if i + 1 < spans { self.flow[i + 1] } else { 0.0 };
            let step_out = if i + 1 < spans { self.rhs[i + 1] } else { 0.0 };
            let change = scale * (self.rhs[i] - step_out);
            if change == 0.0 {
                continue;
            }
            let material = self.material[i] + self.flow[i] - flow_out;
            let past = PAST_CORNER * material * change.signum();
            for corner in [self.slack_at[i], self.turn_at[i]] {
                // A corner the rope already sits on is not crossed again.
                let ahead = corner - material;
                if ahead * change > 0.0 {
                    fraction = fraction.min((ahead + past) / change);
                }
            }
        }
        fraction.min(1.0)
    }

    /// The fallback when Newton's method fails: projected nonlinear
    /// Gauss–Seidel, contact by contact.
    ///
    /// Each contact in turn gets the flow that settles it with all other
    /// flows held: none if neither side pulls past its limit, otherwise the
    /// root of its slip equation, found by bracketing and bisection. That
    /// one-unknown problem always has an answer and the bracket always finds
    /// it: rope let through a contact lowers the tension on the side it
    /// enters, raises it on the side it leaves, and costs a little slip drag
    /// besides, so a side's excess pull falls strictly as the flow grows,
    /// whatever corners the spans' laws have on the way. In the whole system
    /// each contact's equation thus falls with its own flow and rises with
    /// its neighbours': an M-function in the sense of Ortega and Rheinboldt,
    /// for which such sweeps converge. They converge slowly along a chain of
    /// stiff spans, so every [`SWEEPS_PER_NEWTON`] sweeps Newton's method,
    /// corner by corner, is tried again from where they have got to.
    #[cold]
    #[inline(never)]
    fn relax(&mut self, viscosity: f64) -> bool {
        #[cfg(test)]
        if self.fail_relax {
            return false;
        }
        let contacts = self.slip.len();
        self.flow.copy_from_slice(&self.saved_flow);
        if !self.evaluate(viscosity) {
            self.flow.fill(0.0);
            if !self.evaluate(viscosity) {
                return false;
            }
        }
        for sweep in 1..=MAX_SWEEPS {
            let mut moved = 0.0_f64;
            for k in 0..contacts {
                // A contact that cannot be settled without emptying a span
                // leaves nothing for the sweeps to find.
                let Some(flow) = self.relaxed_flow(k, viscosity) else {
                    return false;
                };
                moved = moved.max((flow - self.flow[k]).abs());
                self.flow[k] = flow;
            }
            // The state each contact is in follows from its flow.
            let mut settled = self.evaluate(viscosity);
            for k in 0..contacts {
                self.slip[k] = match self.flow[k] {
                    f if f > 0.0 => Slip::TowardClimber,
                    f if f < 0.0 => Slip::TowardBelayer,
                    _ => Slip::Stick,
                };
            }
            for k in 0..contacts {
                settled &= self.update_contact(k).0;
            }
            if settled {
                return true;
            }
            // Sweeps that have come to rest short of the tolerance get one
            // last try with Newton's method.
            let resting = moved <= FLOW_TOLERANCE;
            if resting || sweep % SWEEPS_PER_NEWTON == 0 {
                self.swept_flow.copy_from_slice(&self.flow);
                let found = self.solve(viscosity, true);
                if found || resting {
                    return found;
                }
                self.flow.copy_from_slice(&self.swept_flow);
            }
        }
        false
    }

    /// The flow through contact `k` that settles it, all other flows held:
    /// see [`Spans::relax`]. None if that would take more than half the
    /// rope a span started the step with.
    #[cold]
    #[inline(never)]
    fn relaxed_flow(&self, k: usize, viscosity: f64) -> Option<f64> {
        let spans = self.material.len();
        let tension = |i: usize, material: f64| self.span_tension(i, material, viscosity).0;
        // Rope in the span above and the span below with no flow through k.
        let flow_out = if k + 1 < spans { self.flow[k + 1] } else { 0.0 };
        let above = self.material[k] - flow_out;
        let below = if k > 0 {
            self.material[k - 1] + self.flow[k - 1]
        } else {
            0.0
        };
        let ratio = self.ratio[k];
        // Excess pull toward the climber at a flow of `f`, and toward the
        // belayer at a flow of `-f`: both fall as `f` grows.
        let up = |f: f64| {
            let held = if k == 0 {
                self.device_slip_force
            } else {
                ratio * tension(k - 1, below - f) + DRAG_FLOOR
            };
            tension(k, above + f) - held - self.drag * f
        };
        let down = |f: f64| {
            tension(k - 1, below + f) - ratio * tension(k, above - f) - DRAG_FLOOR - self.drag * f
        };
        // A flow may take no more than half the rope a span started with,
        // as in `evaluate`.
        let room = |i: usize, has: f64| (has - 0.5 * self.material[i]) * (1.0 - 1e-9);
        if up(0.0) > 0.0 {
            let most = if k > 0 {
                room(k - 1, below)
            } else {
                f64::INFINITY
            };
            root_of_falling(up, self.flow[k].abs(), most)
        } else if k > 0 && down(0.0) > 0.0 {
            root_of_falling(down, self.flow[k].abs(), room(k, above)).map(|f| -f)
        } else {
            Some(0.0)
        }
    }

    /// By how much each side of contact `k` pulls harder than friction can
    /// hold at the trial flows, in N: first toward the climber, then toward
    /// the belayer. The belay device only ever lets rope out toward the
    /// climber.
    fn pulls(&self, k: usize) -> (f64, f64) {
        let drag = self.drag * self.flow[k];
        if k == 0 {
            let excess = self.trial_tension[0] - self.device_slip_force;
            return (excess - drag, f64::NEG_INFINITY);
        }
        let (below, above) = (self.trial_tension[k - 1], self.trial_tension[k]);
        let ratio = self.ratio[k];
        (
            above - ratio * below - DRAG_FLOOR - drag,
            below - ratio * above - DRAG_FLOOR + drag,
        )
    }

    /// Decide whether contact `k` sticks or slips at the trial flows, and
    /// write its row of the Newton system. Returns whether the contact is
    /// settled (in the right state, with its equation satisfied), and the
    /// error in its equation in units of its tolerance.
    fn update_contact(&mut self, k: usize) -> (bool, f64) {
        let (pull_up, pull_down) = self.pulls(k);
        let s_above = self.stiffness[k];
        let (s_below, ratio) = match k {
            0 => (0.0, 0.0),
            _ => (self.stiffness[k - 1], self.ratio[k]),
        };
        let tolerance = self.tolerance(k);
        let slack_above = self.trial_tension[k] == 0.0;
        let slack_below = k > 0 && self.trial_tension[k - 1] == 0.0;
        let mut settled = true;

        match self.slip[k] {
            Slip::Stick if pull_up > tolerance => {
                self.slip[k] = Slip::TowardClimber;
                settled = false;
            }
            Slip::Stick if pull_down > tolerance => {
                self.slip[k] = Slip::TowardBelayer;
                settled = false;
            }
            // A slipping rope sticks when it would have to run backwards, or
            // when the side pulling it has gone slack.
            Slip::TowardClimber if self.flow[k] < 0.0 || slack_above => {
                self.slip[k] = Slip::Stick;
                settled = false;
            }
            Slip::TowardBelayer if self.flow[k] > 0.0 || slack_below => {
                self.slip[k] = Slip::Stick;
                settled = false;
            }
            _ => {}
        }

        // The row holds the contact's equation and its slopes with respect to
        // flow[k-1], flow[k] and flow[k+1]. Rope arriving in a span lowers its
        // tension by `stiffness` per metre; rope leaving raises it.
        let error = match self.slip[k] {
            Slip::Stick => {
                settled &= self.flow[k] == 0.0;
                self.set_row(k, 0.0, 1.0, 0.0, -self.flow[k]);
                0.0
            }
            Slip::TowardClimber => {
                self.set_row(
                    k,
                    ratio * s_below,
                    -s_above - ratio * s_below - self.drag,
                    s_above,
                    -pull_up,
                );
                pull_up
            }
            Slip::TowardBelayer => {
                self.set_row(
                    k,
                    -s_below,
                    s_below + ratio * s_above + self.drag,
                    -ratio * s_above,
                    -pull_down,
                );
                pull_down
            }
        };
        settled &= error.abs() <= tolerance;
        (settled, error / tolerance)
    }

    /// Error allowed in the equation of contact `k`, in N.
    fn tolerance(&self, k: usize) -> f64 {
        let stiffness = match k {
            0 => self.stiffness[0],
            _ => self.stiffness[k] + self.ratio[k] * self.stiffness[k - 1],
        };
        FORCE_TOLERANCE.max(FLOW_TOLERANCE * stiffness)
    }

    /// How far the slipping contacts are from satisfying their equations:
    /// the sum of their squared errors, each measured in units of its
    /// tolerance. Below one, every equation holds within tolerance.
    ///
    /// A contact's tolerance grows with the stiffness of its spans, which
    /// jumps a thousandfold where a span turns from stretching to
    /// contracting. When steps stop at corners, the misfit is therefore
    /// measured in the tolerances of the point the step started from, so
    /// that it does not jump as the step crosses the corner. A Newton step
    /// lowers it either way.
    fn misfit(&self) -> f64 {
        let mut sum = 0.0;
        for k in 0..self.slip.len() {
            let (pull_up, pull_down) = self.pulls(k);
            let error = match self.slip[k] {
                Slip::Stick => 0.0,
                Slip::TowardClimber => pull_up,
                Slip::TowardBelayer => pull_down,
            };
            let tolerance = if self.by_corners {
                self.held_tolerance[k]
            } else {
                self.tolerance(k)
            };
            sum += (error / tolerance).powi(2);
        }
        sum
    }

    /// Tension of span `i` if it held `material` metres of rope, in N, and
    /// its loss of tension per metre of rope added, in N/m.
    ///
    /// A slack span has no stiffness: its tension stays zero whether rope
    /// moves in or out. But it comes taut once enough rope has been taken
    /// from it, and a Newton step that knows nothing of that can take far too
    /// much; see [`Spans::solve`] for how steps stop at that corner.
    #[inline(always)]
    fn span_tension(&self, i: usize, material: f64, viscosity: f64) -> (f64, f64, bool) {
        let per_metre = 1.0 / material;
        let before = self.strain[i];
        let turn = self.turn;
        let rope = &self.rope;
        // Tension and its slope per unit strain when the span covers
        // `length`, and whether it is contracting. Internal friction
        // resists a contraction and not a stretch: see [`TURN_RATE`].
        let law = |length: f64| {
            let strain = length * per_metre - 1.0;
            let change = strain - before;
            if change < turn || self.law == Law::BothWays {
                (
                    rope.elastic_tension(strain) + viscosity * change,
                    rope.elastic_stiffness(strain) + viscosity,
                    true,
                )
            } else {
                (
                    rope.elastic_tension(strain) + viscosity * turn,
                    rope.elastic_stiffness(strain),
                    false,
                )
            }
        };
        let (tension, if_taut, contracting) = if self.bodies_give {
            let (yielding, carried) = self.body_of(i);
            let reach = self.length[i] - carried;
            let (mut tension, mut per_strain, mut contracting) = law(reach);
            let mut length = reach;
            if yielding > 0.0 && tension > 0.0 {
                // A body that gives shortens the span by `yielding * tension`,
                // which lowers the tension in turn. Newton's method on that one
                // equation, starting from the rigid value: the first step lands
                // at or below the answer and the rest climb onto it, because the
                // rope stiffens as it stretches.
                for _ in 0..8 {
                    length = reach - yielding * tension;
                    let at;
                    (at, per_strain, contracting) = law(length);
                    let step = (tension - at) / (1.0 + yielding * per_strain * per_metre);
                    tension -= step;
                    if step.abs() <= 1e-10 * tension.abs() {
                        break;
                    }
                }
                length = reach - yielding * tension;
            }
            (
                tension,
                per_strain * length * per_metre * per_metre
                    / (1.0 + yielding * per_strain * per_metre),
                contracting,
            )
        } else {
            let length = self.length[i];
            let (tension, per_strain, contracting) = law(length);
            (
                tension,
                per_strain * length * per_metre * per_metre,
                contracting,
            )
        };
        if tension > 0.0 || self.law == Law::Pushing {
            (tension, if_taut, contracting)
        } else {
            (0.0, 0.0, contracting)
        }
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

    /// Tension and stiffness of every span for the current trial flows.
    /// Returns false if the flows would empty a span.
    fn evaluate(&mut self, viscosity: f64) -> bool {
        let spans = self.material.len();
        for i in 0..spans {
            let flow_out = if i + 1 < spans { self.flow[i + 1] } else { 0.0 };
            let material = self.material[i] + self.flow[i] - flow_out;
            if material.is_nan() || material <= 0.5 * self.material[i] {
                return false;
            }
            let contracting;
            (self.trial_tension[i], self.stiffness[i], contracting) =
                self.span_tension(i, material, viscosity);
            self.turned |= contracting != self.contracting[i];
            self.contracting[i] = contracting;
        }
        true
    }

    fn set_row(&mut self, k: usize, lower: f64, diag: f64, upper: f64, rhs: f64) {
        self.lower[k] = lower;
        self.diag[k] = diag;
        self.upper[k] = upper;
        self.rhs[k] = rhs;
    }

    /// Solve the tridiagonal system in place (Thomas algorithm), leaving the
    /// solution in `rhs`. Returns false if the system is singular.
    fn solve_tridiagonal(&mut self) -> bool {
        let n = self.diag.len();
        for k in 1..n {
            let factor = self.lower[k] / self.diag[k - 1];
            self.diag[k] -= factor * self.upper[k - 1];
            self.rhs[k] -= factor * self.rhs[k - 1];
        }
        self.rhs[n - 1] /= self.diag[n - 1];
        for k in (0..n - 1).rev() {
            self.rhs[k] = (self.rhs[k] - self.upper[k] * self.rhs[k + 1]) / self.diag[k];
        }
        self.rhs.iter().all(|x| x.is_finite())
    }

    /// Strain of the rope in each span at the trial solution.
    fn find_trial_strains(&mut self, viscosity: f64) {
        let spans = self.material.len();
        for i in 0..spans {
            self.trial_strain[i] = if self.trial_tension[i] > 0.0 {
                let flow_out = if i + 1 < spans { self.flow[i + 1] } else { 0.0 };
                let mut length = self.length[i];
                if self.bodies_give {
                    let (yielding, carried) = self.body_of(i);
                    length -= carried + yielding * self.trial_tension[i];
                }
                length / (self.material[i] + self.flow[i] - flow_out) - 1.0
            } else if self.strain[i] > 0.0 {
                self.relaxed_strain(self.strain[i], viscosity)
            } else {
                0.0
            };
        }
    }

    /// Strain of a slack rope one step after it had strain `before`.
    ///
    /// With no tension, internal friction balances the elastic pull:
    /// `EA1 ε + EA3 ε³ + η ε' = 0`, here with `ε' = (ε - before) / dt`.
    fn relaxed_strain(&self, before: f64, viscosity: f64) -> f64 {
        // Newton's method from the solution of the linear part, which lies
        // above the root of this convex function, so the iteration descends
        // onto it without overshooting.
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

    /// Accept the trial solution as the new state of the rope.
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

    /// Largest amount by which any contact exceeds its friction limit, in N.
    #[cfg(test)]
    pub(crate) fn worst_violation(&self) -> f64 {
        let mut worst = self.tension[0] - self.device_slip_force;
        for k in 1..self.tension.len() {
            let (below, above) = (self.tension[k - 1], self.tension[k]);
            worst = worst
                .max(above - self.ratio[k] * below - DRAG_FLOOR)
                .max(below - self.ratio[k] * above - DRAG_FLOOR);
        }
        worst
    }
}

/// The root of `h`, a function that falls strictly from `h(0) > 0`, between
/// 0 and `most`, to [`FLOW_TOLERANCE`]: regula falsi in its Illinois form,
/// which keeps the root bracketed at every step. `guess` sets the size of
/// the first bracket tried. None if `h` is still positive at `most`.
fn root_of_falling(h: impl Fn(f64) -> f64, guess: f64, most: f64) -> Option<f64> {
    let (mut low, mut h_low) = (0.0, h(0.0));
    let mut high = guess.max(1e-6).min(most);
    let mut h_high = h(high);
    while h_high > 0.0 {
        if high >= most {
            return None;
        }
        (low, h_low) = (high, h_high);
        high = (2.0 * high).min(most);
        h_high = h(high);
    }
    // Illinois: the end that stays put twice running has its weight halved.
    let (mut w_low, mut w_high) = (h_low, h_high);
    let mut kept = 0_i8;
    for _ in 0..200 {
        if high - low <= 0.25 * FLOW_TOLERANCE || h_high == 0.0 {
            break;
        }
        let mut x = high - w_high * (high - low) / (w_high - w_low);
        if !(x > low && x < high) {
            x = 0.5 * (low + high);
        }
        let hx = h(x);
        if hx > 0.0 {
            (low, h_low, w_low) = (x, hx, hx);
            if kept == -1 {
                w_high *= 0.5;
            }
            kept = -1;
        } else {
            (high, h_high, w_high) = (x, hx, hx);
            if kept == 1 {
                w_low *= 0.5;
            }
            kept = 1;
        }
    }
    Some(if h_low < -h_high { low } else { high })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn two_spans(ratio: f64) -> Spans {
        Spans::new(&Rope::cobra(), &[5.0, 2.0], &[ratio], f64::INFINITY)
    }

    #[test]
    fn friction_resists_a_contraction_and_not_a_second_stretch() {
        let cobra = Rope::cobra();
        let mut rope = Spans::new(&cobra, &[10.0], &[], f64::INFINITY);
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
        let mut rope = Spans::new(&cobra, &[10.0], &[], f64::INFINITY);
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
        assert!((t[1] - (ratio * t[0] + DRAG_FLOOR)).abs() < 0.1, "{t:?}");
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
        assert!((t[1] - t[0] - DRAG_FLOOR).abs() < 0.1, "{t:?}");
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
        assert!(rope.worst_violation() <= FORCE_TOLERANCE);
    }

    #[test]
    fn the_belay_device_caps_the_tension_and_pays_out_rope() {
        let mut rope = Spans::new(&Rope::cobra(), &[5.0, 2.0], &[1.5], 400.0);
        for step in 1..=200 {
            rope.advance(5.0, 2.0 + 0.005 * step as f64, 1e-3);
        }
        assert!((rope.tensions()[0] - 400.0).abs() < 0.1);
        assert!(rope.paid_out() > 0.1);
        assert!((rope.total_material() - 7.0 - rope.paid_out()).abs() < 1e-12);
    }

    /// Three spans pulled at the climber's end for 100 steps, with the first
    /// `fail_first` solves of every step, and the fallback if `fail_relax`,
    /// made to fail.
    fn pulled(fail_first: usize, fail_relax: bool) -> Spans {
        let mut rope = Spans::new(&Rope::cobra(), &[5.0, 3.0, 2.0], &[1.4, 1.7], f64::INFINITY);
        (rope.fail_first, rope.fail_relax) = (fail_first, fail_relax);
        for step in 1..=100 {
            rope.advance(5.0, 2.0 + 0.002 * step as f64, 1e-3);
        }
        rope
    }

    #[test]
    fn every_later_attempt_settles_a_step_newton_could_not() {
        let plain = pulled(0, false);
        assert_eq!(plain.stats().second_attempts, 0);
        let close = |rope: &Spans| {
            rope.tensions()
                .iter()
                .zip(plain.tensions())
                .all(|(a, b)| (a - b).abs() < 1e-6 * b)
        };
        // Newton's method again, from a rope that may push.
        let second = pulled(1, false);
        let s = second.stats();
        assert!(s.second_attempts == 100 && s.relaxed_steps == 0, "{s:?}");
        assert!(s.third_attempts == 0 && s.unsettled_steps == 0, "{s:?}");
        assert!(close(&second), "{:?}", second.tensions());
        // The fallback.
        let relaxed = pulled(2, false);
        let s = relaxed.stats();
        assert!(s.relaxed_steps == 100 && s.third_attempts == 0, "{s:?}");
        assert!(close(&relaxed), "{:?}", relaxed.tensions());
        // Friction both ways for the step: settled, by another law.
        let both_ways = pulled(2, true);
        let s = both_ways.stats();
        assert!(s.third_attempts == 100 && s.unsettled_steps == 0, "{s:?}");
        assert!(both_ways.tensions()[2] > 100.0);
        // Nothing settles it: the rope is held still in every contact.
        let held = pulled(usize::MAX, true);
        let s = held.stats();
        assert!(s.unsettled_steps == 100 && s.third_attempts == 100, "{s:?}");
        assert!((held.total_material() - 10.0).abs() < 1e-12);
        assert!(held.tensions()[2] > held.tensions()[1] + 100.0);
    }

    #[test]
    fn a_slack_rope_carries_nothing_and_stays_put() {
        let mut rope = two_spans(1.7);
        rope.advance(5.0, 1.5, 1e-3);
        assert_eq!(rope.tensions(), &[0.0, 0.0]);
        assert_eq!(rope.total_material(), 7.0);
    }
}
