//! The rope as a material: how tension depends on strain and strain rate.
//!
//! This is the final model of U. Leuthäusser, "The physics of a climbing rope
//! under a heavy dynamic load", Proc. IMechE Part P 231(2), 2017: a linear
//! and a cubic stiffness, plus internal friction that only acts once the rope
//! has started to contract.
//!
//! ```text
//!   T(ε, ε') = EA1 ε + EA3 ε³ + η ε' Φ        ε: strain, Φ: friction switch
//! ```
//!
//! The paper quotes its parameters for one test (80 kg on 2.6 m of rope). They
//! are stored here per unit strain, so the same law applies to any length of
//! rope. Writing the cubic term in strain means its stiffness falls with 1/L³.
//! That is what a uniform rope must do, but the paper only tested L = 2.6 m,
//! so any other length is an extrapolation of the fit.

/// Standard gravity, m/s².
pub const G: f64 = 9.81;

/// Mass and rope length of the test the paper's parameters were fitted to.
pub const FIT_MASS: f64 = 80.0;
pub const FIT_LENGTH: f64 = 2.6;

/// Material description of a rope, independent of its length and of the load.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rope {
    pub name: &'static str,
    /// Linear stiffness EA1 in N: tension per unit strain.
    pub ea1: f64,
    /// Cubic stiffness EA3 in N: tension per unit strain cubed.
    pub ea3: f64,
    /// Internal friction η in N·s: tension per unit strain rate, once switched on.
    pub eta: f64,
}

impl Rope {
    /// Build a rope from the paper's fitted values.
    ///
    /// `omega1` in 1/s, `omega3` in 1/(m·s), `delta` in 1/s, all for
    /// [`FIT_MASS`] on [`FIT_LENGTH`].
    pub fn from_paper_fit(name: &'static str, omega1: f64, omega3: f64, delta: f64) -> Self {
        let (m, l) = (FIT_MASS, FIT_LENGTH);
        Rope {
            name,
            ea1: m * omega1 * omega1 * l,
            ea3: m * omega3 * omega3 * l * l * l,
            eta: 2.0 * m * delta * l,
        }
    }

    /// Edelrid Cobra 10.3 mm, as fitted in the paper.
    pub fn cobra() -> Self {
        Self::from_paper_fit("Edelrid Cobra 10.3 mm", 8.6, 4.5, 8.6)
    }

    /// Beal Joker 9.1 mm, as fitted in the paper.
    pub fn joker() -> Self {
        Self::from_paper_fit("Beal Joker 9.1 mm", 7.1, 3.7, 7.4)
    }

    /// Elastic part of the tension at a given strain, in N.
    pub fn elastic_tension(&self, strain: f64) -> f64 {
        self.ea1 * strain + self.ea3 * strain * strain * strain
    }

    /// Slope of [`Rope::elastic_tension`] at a given strain, in N.
    pub fn elastic_stiffness(&self, strain: f64) -> f64 {
        self.ea1 + 3.0 * self.ea3 * strain * strain
    }

    /// Strain at which the rope holds `load` newtons at rest.
    pub fn static_strain(&self, load: f64) -> f64 {
        // Newton iteration on EA1 ε + EA3 ε³ = load; the function is monotone.
        let mut e = load / self.ea1;
        for _ in 0..50 {
            let f = self.elastic_tension(e) - load;
            let df = self.ea1 + 3.0 * self.ea3 * e * e;
            let step = f / df;
            e -= step;
            if step.abs() < 1e-15 {
                break;
            }
        }
        e
    }
}
