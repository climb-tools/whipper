//! ropefall: climbing fall simulation built on Leuthäusser's rope model.
//!
//! * [`rope`]: the rope as a material.
//! * [`mod@drop`]: one mass on a rope tied to a fixed anchor, the paper's drop test.
//! * [`lead`]: a lead fall, with quickdraws, a belayer and a belay device.

pub mod drop;
pub mod lead;
pub mod rope;
mod spans;
mod wall;
pub mod wasm;

pub use rope::{Rope, G};
