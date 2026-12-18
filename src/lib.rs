//! whipper: climbing fall simulation built on Leuthäusser's rope model.
//!
//! * [`rope`]: the rope as a material.
//! * [`mod@drop`]: one mass on a rope tied to a fixed anchor, the paper's drop test.
//! * [`lead`]: a lead fall, with quickdraws, a belayer and a belay device.

mod draws;
pub mod drop;
pub mod lead;
pub mod rope;
mod spans;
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
        if past(middle) {
            high = middle;
        } else {
            low = middle;
        }
    }
    (low, high)
}
