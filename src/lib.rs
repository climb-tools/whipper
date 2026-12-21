//! whipper: climbing fall simulation built on Leuthäusser's rope model.
//!
//! * [`rope`]: the rope as a material.
//! * [`mod@drop`]: one mass on a rope tied to a fixed anchor, the paper's drop test.
//! * [`lead`]: a lead fall, with quickdraws, a belayer and a belay device.

mod chain;
pub mod drop;
pub mod lead;
mod path;
pub mod rope;
mod taut;
mod wall;
pub mod wasm;

pub use rope::{Rope, G};

/// Halve `[low, high]` `times` times toward where `past` turns true, taking
/// it to be false at `low` and true at `high`. Returns the last bracket.
pub(crate) fn bisect(
    mut low: f64,
    mut high: f64,
    times: usize,
    mut past: impl FnMut(f64) -> bool,
) -> (f64, f64) {
    for _ in 0..times {
        let middle = 0.5 * (low + high);
        if middle <= low || middle >= high {
            // As narrow as numbers get.
            break;
        }
        if past(middle) {
            high = middle;
        } else {
            low = middle;
        }
    }
    (low, high)
}

/// Where `value` turns from negative to not, between `low` and `high`, to
/// within `narrow`: the last bracket, `value` negative at its lower end and
/// not at its upper. For a `value` that costs much to work out and mostly
/// runs smoothly: the place is guessed from the values at the bracket's
/// ends (an end that stays put counts half as much each time, so the
/// guesses come from both sides), and every fourth guess is the middle, so
/// a jump in `value` cannot stall it. If `value` is negative at `high` the
/// bracket is (`high`, `high`), and if it is not negative at `low`,
/// (`low`, `low`).
pub(crate) fn crossing(
    mut low: f64,
    mut high: f64,
    narrow: f64,
    mut value: impl FnMut(f64) -> f64,
) -> (f64, f64) {
    let (mut below, mut above) = (value(low), value(high));
    if above < 0.0 {
        return (high, high);
    }
    if below >= 0.0 || low >= high {
        return (low, low);
    }
    // Whether the last guess became the lower end.
    let mut lower = None;
    for guess in 0..CROSSING_GUESSES {
        if high - low <= narrow {
            break;
        }
        let middle = 0.5 * (low + high);
        let at = if guess % 4 == 3 {
            middle
        } else {
            // Where a straight line through the ends crosses, and a little
            // past it on the side of the end that is farther off, so that
            // the bracket closes to `narrow` from both sides.
            let straight = (low * above - high * below) / (above - below);
            let past = if straight < middle {
                straight + 0.5 * narrow
            } else {
                straight - 0.5 * narrow
            };
            past.clamp(low + 0.25 * narrow, high - 0.25 * narrow)
        };
        if !(at > low && at < high) {
            // As narrow as numbers get.
            break;
        }
        let here = value(at);
        if here < 0.0 {
            (low, below) = (at, here);
            if lower == Some(true) {
                above *= 0.5;
            }
            lower = Some(true);
        } else {
            (high, above) = (at, here);
            if lower == Some(false) {
                below *= 0.5;
            }
            lower = Some(false);
        }
    }
    (low, high)
}

/// The most guesses [`crossing`] makes: twice what halving alone takes to
/// narrow a bracket a million million times.
const CROSSING_GUESSES: usize = 80;

/// The length of the vector (x, y). Lengths here are metres and the like,
/// far from where the squares would overflow, which is what the library's
/// own `hypot` spends most of its time guarding against.
#[inline]
pub(crate) fn hyp(x: f64, y: f64) -> f64 {
    (x * x + y * y).sqrt()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_crossing_is_found_in_a_few_guesses_also_past_a_jump() {
        let mut asked = 0;
        let (low, high) = crossing(0.0, 2.0, 1e-9, |t| {
            asked += 1;
            0.5 * 9.81 * t * t - (3.0 - 0.4 * t)
        });
        let root = (-0.4 + (0.16_f64 + 4.0 * 0.5 * 9.81 * 3.0).sqrt()) / 9.81;
        assert!(
            low <= root && root <= high && high - low <= 1e-9,
            "{low} {high} {root}"
        );
        assert!(asked <= 16, "{asked}");
        // A value that jumps over zero, and one that never gets there.
        let (low, high) = crossing(0.0, 1.0, 1e-9, |t| if t < 0.3 { t - 5.0 } else { t });
        assert!(
            low < 0.3 && high >= 0.3 && high - low <= 1e-9,
            "{low} {high}"
        );
        assert_eq!(crossing(0.0, 1.0, 1e-9, |t| t - 2.0), (1.0, 1.0));
        assert_eq!(crossing(0.0, 1.0, 1e-9, |t| t + 2.0), (0.0, 0.0));
    }
}
