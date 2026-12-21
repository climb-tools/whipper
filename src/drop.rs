//! A single mass falling onto a rope tied to a fixed anchor.
//!
//! This is the setup of the paper's drop tests, and of its equation 6.5:
//!
//! ```text
//!   y'' + 2 δ Φ(-y') y' + ω1² y + ω3² y³ = g,    y(0) = 0,  y'(0) = √(2 g h)
//! ```
//!
//! `y` is the rope stretch and `Φ` is a sharp step: the friction acts while
//! the rope contracts (`y' < 0`) and not while it stretches. It therefore
//! comes on at `t1`, the moment `y'` first reaches zero, and goes off again
//! whenever the mass loads the rope anew.
//!
//! One thing goes beyond the paper. On the rebound its equation asks the rope
//! to push (the tension dips to about -0.5 kN). [`SlackModel::Unilateral`]
//! forbids that: the mass separates and flies freely while the rope relaxes
//! on its own, until the mass loads it again. Peak force and maximum stretch
//! are the same in both models; only the rebound differs.

use crate::rope::{Rope, G};

/// One fall: a mass drops freely for `fall_height`, then loads the rope.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Fall {
    /// Falling mass in kg.
    pub mass: f64,
    /// Unstretched rope between anchor and mass, in m.
    pub rope_length: f64,
    /// Free fall before the rope comes taut, in m.
    pub fall_height: f64,
    /// Gravity in m/s².
    pub g: f64,
}

impl Fall {
    /// The UIAA drop used in the paper: 80 kg, 4.6 m of free fall, 2.6 m of rope.
    pub fn uiaa() -> Self {
        Fall {
            mass: 80.0,
            rope_length: 2.6,
            fall_height: 4.6,
            g: G,
        }
    }

    pub fn fall_factor(&self) -> f64 {
        self.fall_height / self.rope_length
    }

    /// Speed at the moment the rope comes taut, in m/s.
    pub fn impact_speed(&self) -> f64 {
        (2.0 * self.g * self.fall_height).sqrt()
    }
}

/// What happens when the equation asks the rope for a negative tension.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SlackModel {
    /// The paper's equation as written. The tension may go negative.
    PaperExact,
    /// A rope cannot push. The mass separates and the rope relaxes by itself.
    Unilateral,
}

/// State of the rope at one instant.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    /// Taut and stretching: no friction.
    Loading,
    /// Taut and contracting: friction acts.
    Taut,
    /// Rope carries no load; the mass is in free flight.
    Slack,
}

/// One recorded instant of a simulation.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sample {
    /// Time since the rope came taut, in s.
    pub t: f64,
    /// Position of the mass below the point where the rope came taut, in m.
    pub position: f64,
    /// Downward speed of the mass in m/s.
    pub velocity: f64,
    /// Stretch of the rope itself in m. Equals `position` unless slack.
    pub stretch: f64,
    /// Rope tension in N.
    pub tension: f64,
    pub phase: Phase,
}

/// Result of a simulation.
#[derive(Debug, Clone)]
pub struct Outcome {
    pub samples: Vec<Sample>,
    /// Largest rope tension in N, and when it occurred.
    pub peak_force: f64,
    pub t_peak: f64,
    /// Largest rope stretch in m.
    pub max_stretch: f64,
    /// When the mass first stopped and friction switched on. `None` if the run
    /// ended before that.
    pub t_friction_on: Option<f64>,
    /// Lowest tension after friction switched on, in N.
    pub min_tension_after_peak: f64,
    /// Total time the rope spent slack, in s.
    pub time_slack: f64,
    /// Stretch at which the mass finally hangs at rest, in m.
    pub static_stretch: f64,
}

/// `y`: mass position, `v`: mass velocity, `r`: rope stretch.
#[derive(Clone, Copy)]
struct State {
    y: f64,
    v: f64,
    r: f64,
}

/// Time derivative of a [`State`].
#[derive(Clone, Copy)]
struct Rate {
    dy: f64,
    dv: f64,
    dr: f64,
}

impl State {
    /// This state after moving at `rate` for a time `h`.
    fn moved(self, rate: Rate, h: f64) -> State {
        State {
            y: self.y + h * rate.dy,
            v: self.v + h * rate.dv,
            r: self.r + h * rate.dr,
        }
    }
}

/// One fall reduced to the constants the inner loop needs.
///
/// Stiffness and friction are expressed per metre of stretch for this rope
/// length, and every division is done once here, so that a force evaluation
/// is a handful of multiplications and additions.
struct Sim {
    model: SlackModel,
    g: f64,
    inv_mass: f64,
    /// Linear stiffness in N/m.
    k1: f64,
    /// Cubic stiffness in N/m³.
    k3: f64,
    /// Friction in N·s/m, and its reciprocal.
    c: f64,
    inv_c: f64,
}

impl Sim {
    fn new(rope: &Rope, fall: &Fall, model: SlackModel) -> Self {
        let l = fall.rope_length;
        Sim {
            model,
            g: fall.g,
            inv_mass: 1.0 / fall.mass,
            k1: rope.ea1 / l,
            k3: rope.ea3 / (l * l * l),
            c: rope.eta / l,
            inv_c: l / rope.eta,
        }
    }

    /// Elastic tension at a given stretch: k1 x + k3 x³.
    ///
    /// Grouped as (k3 x)(x x) so the two products are independent and the
    /// processor can compute them at the same time.
    fn elastic(&self, stretch: f64) -> f64 {
        self.k1 * stretch + (self.k3 * stretch) * (stretch * stretch)
    }

    fn tension(&self, phase: Phase, s: State) -> f64 {
        match phase {
            Phase::Loading => self.elastic(s.y),
            Phase::Taut => self.elastic(s.y) + self.c * s.v,
            Phase::Slack => 0.0,
        }
    }

    /// Rate of change of `s`, given the tension at `s`.
    fn rate(&self, phase: Phase, s: State, tension: f64) -> Rate {
        let dv = self.g - tension * self.inv_mass;
        let dr = match phase {
            // Taut: the rope end moves with the mass.
            Phase::Loading | Phase::Taut => s.v,
            // Slack: zero tension means the friction term balances the elastic
            // one, c r' = -(k1 r + k3 r³), so the rope creeps back by itself.
            Phase::Slack => -self.elastic(s.r) * self.inv_c,
        };
        Rate { dy: s.v, dv, dr }
    }

    /// One classical Runge-Kutta step of size `h`.
    ///
    /// `tension` is the tension at `s`. The caller already has it, which saves
    /// one of the four force evaluations.
    fn step(&self, phase: Phase, s: State, tension: f64, h: f64) -> State {
        let rate_at = |s: State| self.rate(phase, s, self.tension(phase, s));
        let k1 = self.rate(phase, s, tension);
        let k2 = rate_at(s.moved(k1, 0.5 * h));
        let k3 = rate_at(s.moved(k2, 0.5 * h));
        let k4 = rate_at(s.moved(k3, h));
        // Weighted mean of the four rates. Multiplying by a constant sixth is
        // several times cheaper than dividing by six.
        const SIXTH: f64 = 1.0 / 6.0;
        let mean = Rate {
            dy: (k1.dy + 2.0 * (k2.dy + k3.dy) + k4.dy) * SIXTH,
            dv: (k1.dv + 2.0 * (k2.dv + k3.dv) + k4.dv) * SIXTH,
            dr: (k1.dr + 2.0 * (k2.dr + k3.dr) + k4.dr) * SIXTH,
        };
        let mut next = s.moved(mean, h);
        if phase != Phase::Slack {
            next.r = next.y;
        }
        next
    }

    /// The phase to switch to, if state `s` has left the validity of `phase`.
    fn transition(&self, phase: Phase, s: State, tension: f64) -> Option<Phase> {
        match phase {
            // The mass has stopped: friction switches on.
            Phase::Loading if s.v <= 0.0 => Some(Phase::Taut),
            // The rope stretches again: friction switches off.
            Phase::Taut if s.v > 0.0 => Some(Phase::Loading),
            // The rope would have to push: let go.
            Phase::Taut if self.model == SlackModel::Unilateral && tension < 0.0 => {
                Some(Phase::Slack)
            }
            // The mass has caught up with the rope end: load it again.
            Phase::Slack if s.y > s.r => Some(if s.v > 0.0 {
                Phase::Loading
            } else {
                Phase::Taut
            }),
            _ => None,
        }
    }
}

/// Simulate a fall from the moment the rope comes taut.
///
/// `dt` is the integration step and `t_end` the simulated duration, both in
/// seconds. Every `sample_every`-th step is recorded; every phase change is
/// recorded as well, at the exact instant it happens.
///
/// A step of 1e-4 s is already far finer than the model needs: the peak force
/// is converged to better than 1e-8 at 5e-3 s.
pub fn simulate(
    rope: &Rope,
    fall: &Fall,
    model: SlackModel,
    dt: f64,
    t_end: f64,
    sample_every: usize,
) -> Outcome {
    assert!(dt > 0.0 && t_end > 0.0 && sample_every > 0);
    let sim = Sim::new(rope, fall, model);
    let steps = (t_end / dt).round() as usize;

    let mut out = Outcome {
        samples: Vec::with_capacity(steps / sample_every + 8),
        peak_force: 0.0,
        t_peak: 0.0,
        max_stretch: 0.0,
        t_friction_on: None,
        min_tension_after_peak: f64::INFINITY,
        time_slack: 0.0,
        static_stretch: rope.static_strain(fall.mass * fall.g) * fall.rope_length,
    };

    // Bookkeeping for one instant. It takes the tension as an argument so that
    // the value computed for the next step is not computed twice.
    let observe = |out: &mut Outcome, t: f64, phase: Phase, s: State, tension: f64, keep: bool| {
        if tension > out.peak_force {
            out.peak_force = tension;
            out.t_peak = t;
        }
        if out.t_friction_on.is_some() || phase != Phase::Loading {
            out.min_tension_after_peak = out.min_tension_after_peak.min(tension);
        }
        out.max_stretch = out.max_stretch.max(s.r);
        if keep {
            out.samples.push(Sample {
                t,
                position: s.y,
                velocity: s.v,
                stretch: s.r,
                tension,
                phase,
            });
        }
    };

    let mut phase = Phase::Loading;
    let mut s = State {
        y: 0.0,
        v: fall.impact_speed(),
        r: 0.0,
    };
    let mut tension = sim.tension(phase, s);
    let mut steps_until_sample = sample_every;
    observe(&mut out, 0.0, phase, s, tension, true);

    for i in 0..steps {
        let t0 = i as f64 * dt;
        let mut done = 0.0;

        // Advance by dt. Almost every step takes the first branch below once.
        // A phase change inside the step is located by bisection, so the switch
        // happens at the event and not up to one step late. The bound only
        // guards against chattering.
        for _ in 0..16 {
            let left = dt - done;
            let next = sim.step(phase, s, tension, left);
            let next_tension = sim.tension(phase, next);
            let Some(new_phase) = sim.transition(phase, next, next_tension) else {
                if phase == Phase::Slack {
                    out.time_slack += left;
                }
                (s, tension) = (next, next_tension);
                break;
            };

            let ends_within = |h: f64| {
                let n = sim.step(phase, s, tension, h);
                sim.transition(phase, n, sim.tension(phase, n)).is_some()
            };
            let (mut lo, mut hi) = (0.0, left);
            for _ in 0..60 {
                let mid = 0.5 * (lo + hi);
                if ends_within(mid) {
                    hi = mid;
                } else {
                    lo = mid;
                }
            }
            s = sim.step(phase, s, tension, hi);
            if phase == Phase::Slack {
                out.time_slack += hi;
                s.r = s.y;
            }
            done += hi;
            if phase == Phase::Loading {
                out.t_friction_on.get_or_insert(t0 + done);
            }
            phase = new_phase;
            tension = sim.tension(phase, s);
            observe(&mut out, t0 + done, phase, s, tension, true);
            if dt - done <= 0.0 {
                break;
            }
        }

        steps_until_sample -= 1;
        let keep = steps_until_sample == 0;
        if keep {
            steps_until_sample = sample_every;
        }
        observe(&mut out, (i + 1) as f64 * dt, phase, s, tension, keep);
    }
    out
}

/// How much further a rope hangs out under the drop test's 80 kg than its
/// static elongation says, which is measured after a preload: 1.0 to 1.4
/// times in the four drop tests of `data/cases/ift-en892-drops.json`.
pub const HANGING_OVER_STATIC: f64 = 1.2;

/// A rope of the paper's law from its standard drop test: the impact force
/// in N and how far the rope stretched from where it came taut, in m.
///
/// In the paper's law the rope's friction acts only while the rope draws
/// together, so on the way down the rope is its two springs, and force and
/// stretch at the lowest point give the two stiffnesses in closed form:
/// the force there, and the work done on the way to it, which is the
/// weight times the whole way fallen. Built so, the paper's two ropes come
/// back to four digits. The friction is the paper's share of the linear
/// frequency (1.00 and 1.04 times it in its two ropes).
///
/// Not every pair is a rope of this law: its curve bends upward, so the
/// work is between a quarter and a half of force times stretch. A stretch
/// outside that is taken at the nearer end, and the rope then has the
/// force and not the stretch. Ropes are measured that stretch less than
/// the plain spring with their impact force (one of the four in
/// `data/cases/ift-en892-drops.json`).
pub fn rope_from_drop_test(impact_force: f64, stretch: f64) -> Rope {
    let fall = Fall::uiaa();
    let (weight, length) = (fall.mass * fall.g, fall.rope_length);
    // the stretch of a plain spring and of a purely cubic one with that force
    let plain = 2.0 * weight * fall.fall_height / (impact_force - 2.0 * weight);
    let cubic = 4.0 * weight * fall.fall_height / (impact_force - 4.0 * weight);
    let stretch = stretch.clamp(plain, plain + 0.9 * (cubic - plain));
    let strain = stretch / length;
    let work = weight * (fall.fall_height + stretch);
    let ea3 = (0.5 * impact_force * stretch - work).max(0.0) * 4.0 / (stretch * strain.powi(3));
    let ea1 = (impact_force - ea3 * strain.powi(3)) / strain;
    Rope {
        name: "from its data sheet",
        ea1,
        ea3,
        eta: 2.0 * 1.02 * (ea1 * fall.mass * length).sqrt(),
    }
}

/// A rope of the paper's law from the three numbers on its data sheet:
/// impact force in kN, dynamic and static elongation in percent.
///
/// The dynamic elongation of EN 892 counts from where the rope hangs under
/// the 80 kg, as a share of that length; the stretch from where the rope
/// comes taut is more by how far it hangs out, which is
/// [`HANGING_OVER_STATIC`] times the static elongation. Then
/// [`rope_from_drop_test`]. It is for simulating measured falls on a rope
/// the paper did not fit; from their data sheets the paper's own two ropes
/// come out with 4 % more stretch (Cobra) and 9 % less (Joker) than
/// measured.
pub fn rope_from_data_sheet(
    impact_force_kn: f64,
    dynamic_percent: f64,
    static_percent: f64,
) -> Rope {
    let length = Fall::uiaa().rope_length;
    let hangs = HANGING_OVER_STATIC * static_percent / 100.0 * length;
    let stretch = dynamic_percent / 100.0 * (length + hangs) + hangs;
    rope_from_drop_test(impact_force_kn * 1e3, stretch)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_rope_from_its_drop_test_is_the_papers_and_has_that_force_and_stretch() {
        let fall = Fall::uiaa();
        for paper in [Rope::cobra(), Rope::joker()] {
            let measured = simulate(&paper, &fall, SlackModel::Unilateral, 1e-4, 1.5, 1000);
            let rope = rope_from_drop_test(measured.peak_force, measured.max_stretch);
            assert!(
                (rope.ea1 / paper.ea1 - 1.0).abs() < 2e-3,
                "{} {}",
                rope.ea1,
                paper.ea1
            );
            assert!(
                (rope.ea3 / paper.ea3 - 1.0).abs() < 2e-3,
                "{} {}",
                rope.ea3,
                paper.ea3
            );
            assert!(
                (rope.eta / paper.eta - 1.0).abs() < 0.03,
                "{} {}",
                rope.eta,
                paper.eta
            );
        }
        // a rope that stretches less than a plain spring with its force: the
        // plain spring, which has the force
        let stiff = rope_from_drop_test(8270.0, 0.888);
        assert_eq!(stiff.ea3, 0.0);
        let out = simulate(&stiff, &fall, SlackModel::Unilateral, 1e-4, 1.5, 1000);
        assert!((out.peak_force - 8270.0).abs() < 5.0, "{}", out.peak_force);
        // and from a data sheet, about the stretch that was measured
        let sheet = rope_from_data_sheet(8.35, 32.03, 6.0);
        let out = simulate(&sheet, &fall, SlackModel::Unilateral, 1e-4, 1.5, 1000);
        assert!((out.peak_force - 8350.0).abs() < 5.0, "{}", out.peak_force);
        assert!(
            (out.max_stretch - 1.118).abs() < 0.08,
            "{}",
            out.max_stretch
        );
    }
    use SlackModel::{PaperExact, Unilateral};

    const DT: f64 = 1e-5;

    fn close(actual: f64, expected: f64, rel: f64) -> bool {
        (actual - expected).abs() <= rel * expected.abs()
    }

    #[test]
    fn cobra_matches_paper() {
        // Measured in the paper: Fmax = 9.2 kN after about 160 ms, ymax = 1.14 m.
        for model in [PaperExact, Unilateral] {
            let o = simulate(&Rope::cobra(), &Fall::uiaa(), model, DT, 1.5, 100);
            assert!(close(o.peak_force, 9200.0, 0.02), "Fmax = {}", o.peak_force);
            assert!(close(o.max_stretch, 1.14, 0.01), "ymax = {}", o.max_stretch);
            // The paper states no peak time for the fitted model, only the
            // measured "about 160 ms". The model peaks at 173 ms, 8 % later, so
            // this is a loose check against the measurement.
            assert!(close(o.t_peak, 0.160, 0.10), "t_peak = {}", o.t_peak);
        }
    }

    #[test]
    fn joker_matches_paper() {
        // Measured in the paper: Fmax = 8.1 kN, ymax = 1.36 m.
        for model in [PaperExact, Unilateral] {
            let o = simulate(&Rope::joker(), &Fall::uiaa(), model, DT, 1.5, 100);
            assert!(close(o.peak_force, 8100.0, 0.02), "Fmax = {}", o.peak_force);
            assert!(close(o.max_stretch, 1.36, 0.01), "ymax = {}", o.max_stretch);
        }
    }

    #[test]
    fn cobra_static_elongation_is_about_five_percent() {
        // Paper: static elongation from the fitted ω1 is about 5 % of L.
        let fall = Fall::uiaa();
        let strain = Rope::cobra().static_strain(fall.mass * fall.g);
        assert!(close(strain, 0.05, 0.05), "static strain = {strain}");
    }

    #[test]
    fn peak_coincides_with_friction_switch() {
        let o = simulate(&Rope::cobra(), &Fall::uiaa(), Unilateral, DT, 1.5, 100);
        assert_eq!(Some(o.t_peak), o.t_friction_on);
    }

    #[test]
    fn slack_model_does_not_change_the_peak() {
        let a = simulate(&Rope::cobra(), &Fall::uiaa(), PaperExact, DT, 1.5, 100);
        let b = simulate(&Rope::cobra(), &Fall::uiaa(), Unilateral, DT, 1.5, 100);
        assert_eq!(a.peak_force, b.peak_force);
        assert_eq!(a.max_stretch, b.max_stretch);
        assert_eq!(a.t_peak, b.t_peak);
    }

    #[test]
    fn paper_equation_pushes_on_the_rebound_and_unilateral_does_not() {
        let a = simulate(&Rope::cobra(), &Fall::uiaa(), PaperExact, DT, 1.5, 1);
        assert!(
            a.min_tension_after_peak < -400.0,
            "min = {}",
            a.min_tension_after_peak
        );
        assert_eq!(a.time_slack, 0.0);

        let b = simulate(&Rope::cobra(), &Fall::uiaa(), Unilateral, DT, 1.5, 1);
        assert!(b.samples.iter().all(|s| s.tension >= 0.0));
        assert!(b.time_slack > 0.0);
    }

    #[test]
    fn slack_rope_is_never_shorter_than_the_gap_it_spans() {
        let o = simulate(&Rope::cobra(), &Fall::uiaa(), Unilateral, DT, 1.5, 1);
        for s in &o.samples {
            match s.phase {
                Phase::Slack => assert!(s.position <= s.stretch + 1e-12, "t = {}", s.t),
                _ => assert_eq!(s.position, s.stretch),
            }
        }
    }

    #[test]
    fn energy_is_conserved_until_friction_switches_on() {
        let (rope, fall) = (Rope::cobra(), Fall::uiaa());
        let o = simulate(&rope, &fall, Unilateral, DT, 1.5, 1);
        let l = fall.rope_length;
        let energy = |s: &Sample| {
            let e = s.stretch / l;
            0.5 * fall.mass * s.velocity * s.velocity - fall.mass * fall.g * s.position
                + l * (0.5 * rope.ea1 * e * e + 0.25 * rope.ea3 * e.powi(4))
        };
        let e0 = energy(&o.samples[0]);
        let t1 = o.t_friction_on.unwrap();
        for s in o.samples.iter().filter(|s| s.t <= t1) {
            assert_eq!(s.phase == Phase::Loading, s.t < t1);
            assert!(close(energy(s), e0, 1e-9), "energy drift at t = {}", s.t);
        }
        // Friction only ever takes energy out, and none while the rope is
        // stretched again.
        let mut before = e0;
        for pair in o.samples.windows(2) {
            let now = energy(&pair[1]);
            assert!(
                now <= before + 1e-9 * e0.abs(),
                "energy rose at t = {}",
                pair[1].t
            );
            if pair[0].phase == Phase::Loading && pair[1].phase == Phase::Loading {
                assert!(
                    close(now, before, 1e-9),
                    "loss while stretching at t = {}",
                    pair[1].t
                );
            }
            before = now;
        }
    }

    #[test]
    fn result_is_converged_in_time_step() {
        let (rope, fall) = (Rope::cobra(), Fall::uiaa());
        for model in [PaperExact, Unilateral] {
            let coarse = simulate(&rope, &fall, model, 1e-4, 1.5, 1000);
            let fine = simulate(&rope, &fall, model, 1e-5, 1.5, 10000);
            assert!(close(coarse.peak_force, fine.peak_force, 1e-7));
            assert!(close(coarse.max_stretch, fine.max_stretch, 1e-7));
            assert!((coarse.time_slack - fine.time_slack).abs() < 1e-6);
            let (a, b) = (coarse.samples.last().unwrap(), fine.samples.last().unwrap());
            assert!((a.position - b.position).abs() < 1e-6, "{model:?}");
        }
    }

    #[test]
    fn mass_comes_to_rest_at_static_stretch() {
        for model in [PaperExact, Unilateral] {
            let o = simulate(&Rope::cobra(), &Fall::uiaa(), model, DT, 4.0, 100);
            let last = o.samples.last().unwrap();
            assert!(
                (last.position - o.static_stretch).abs() < 1e-4,
                "y = {}",
                last.position
            );
            assert!(last.velocity.abs() < 1e-4);
            assert!(close(last.tension, 80.0 * G, 1e-3));
        }
    }
}
