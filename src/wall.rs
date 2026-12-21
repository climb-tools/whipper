//! The rock as a line of straight sections in the side view, the same at
//! every distance along the wall: slabs, overhangs, level roofs, hanging
//! lips and ledges. See [`crate::lead::LeadFall::wall_profile`].
//!
//! The outline runs from the foot of the wall, on the ground, to the top.
//! Walking up it the rock is on the left: a section going up has rock at
//! smaller `x`, one going out (`+x`) is a roof with rock above, one going in
//! is a ledge with rock below. Below the foot and above the top the first
//! and the last section go on as straight lines, so a single section is the
//! same rock as the plane of [`crate::lead::LeadFall::wall_overhang`].
//!
//! How close something may come to the rock is measured the way the plane
//! measured it, level, against rock steeper than 45°, and plumb against
//! flatter rock: a clearance `c` becomes `c · max(|out x|, |out y|)` square
//! to the rock, `out` being the direction out of it. Up to 45° of overhang
//! or slab a single section therefore keeps people exactly where the plane
//! kept them; under a roof the clearance is kept below it. A push back out
//! is level from steep rock and plumb from flat rock, as the plane's was.
//!
//! Crate-private: the rest of the crate asks [`Face::nearest`] and
//! [`Face::ledge_under`], once per step at most, and only when an outline
//! is given.

use crate::hyp;
/// Rock that faces up and lies within this many degrees of level counts as
/// ground for a falling climber: a ledge, the top of a roof. A guess: on
/// steeper rock a person slides or tumbles rather than stands.
pub const LEDGE_SLOPE_DEGREES: f64 = 30.0;

/// Limits of an outline, as the page draws them.
pub const MAX_POINTS: usize = 32;
pub const MIN_SECTION: f64 = 0.1;
pub const MIN_HEIGHT: f64 = 10.0;
pub const MAX_HEIGHT: f64 = 100.0;

const CROSSING: &str = "the wall's outline cannot cross itself or fold back";

/// Sections farther than this from a point, in m, are not looked at when
/// looking for the rock nearest to it. Larger than any clearance.
const NEAR: f64 = 1.0;

/// A harness that has gone this far through a ledge in one step still
/// lands on it, in m.
const THROUGH: f64 = 0.1;

#[derive(Debug, Clone)]
struct Section {
    start: [f64; 2],
    /// Unit vector up the outline.
    along: [f64; 2],
    length: f64,
    /// Unit vector out of the rock: `along` turned clockwise.
    out: [f64; 2],
    /// Whether the corner at the upper end turns toward the rock (an edge,
    /// a lip: the air wraps around it) or away from it (an inside corner).
    convex_end: bool,
    /// Box around the section, widened by [`NEAR`].
    low: [f64; 2],
    high: [f64; 2],
}

/// Where a point is against the rock: its distance from the nearest rock,
/// negative inside it, and the direction out of the rock there.
#[derive(Debug, Clone, Copy)]
pub struct Near {
    pub gap: f64,
    pub out: [f64; 2],
}

impl Near {
    /// How much of a clearance measured level (against steep rock) or plumb
    /// (against flat rock) this rock needs, square to it.
    pub fn clearance(&self, level: f64) -> f64 {
        level * self.out[0].abs().max(self.out[1].abs())
    }

    /// Steep rock is pushed away from level, flat rock plumb.
    pub fn steep(&self) -> bool {
        self.out[0].abs() >= self.out[1].abs()
    }
}

#[derive(Debug, Clone)]
pub struct Face {
    sections: Vec<Section>,
    /// The sections that count as ground, as (left x, right x, height at
    /// the left, rise per metre).
    ledges: Vec<(f64, f64, f64, f64)>,
}

impl Face {
    /// The rock along `points` (x, y), from the foot up, or why it cannot be.
    pub fn new(points: &[[f64; 2]]) -> Result<Face, String> {
        if !(2..=MAX_POINTS).contains(&points.len()) {
            return Err(format!(
                "the wall's outline needs from 2 to {MAX_POINTS} points"
            ));
        }
        if points.iter().flatten().any(|v| !v.is_finite()) {
            return Err(
                "every point of the wall's outline needs a height and a distance out".into(),
            );
        }
        if points[0][1].abs() > 1e-6 {
            return Err("the wall's outline must start on the ground".into());
        }
        if points.iter().any(|p| p[1] < -1e-6) {
            return Err("the wall's outline cannot go below the ground".into());
        }
        let top = points.iter().map(|p| p[1]).fold(0.0, f64::max);
        if !(MIN_HEIGHT - 1e-6..=MAX_HEIGHT + 1e-6).contains(&top) {
            return Err(format!(
                "the wall must be from {MIN_HEIGHT} to {MAX_HEIGHT} m high"
            ));
        }
        let mut sections = Vec::with_capacity(points.len() - 1);
        for pair in points.windows(2) {
            let (a, b) = (pair[0], pair[1]);
            let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
            let length = hyp(dx, dy);
            if length < MIN_SECTION - 1e-9 {
                return Err(format!(
                    "every section of the wall must be at least {:.0} cm long",
                    MIN_SECTION * 100.0
                ));
            }
            let along = [dx / length, dy / length];
            sections.push(Section {
                start: a,
                along,
                length,
                out: [along[1], -along[0]],
                convex_end: false,
                low: [a[0].min(b[0]) - NEAR, a[1].min(b[1]) - NEAR],
                high: [a[0].max(b[0]) + NEAR, a[1].max(b[1]) + NEAR],
            });
        }
        let n = sections.len();
        for i in 0..n.saturating_sub(1) {
            let (u, v) = (sections[i].along, sections[i + 1].along);
            if u[0] * v[0] + u[1] * v[1] < -0.9999 {
                return Err(CROSSING.into());
            }
            // Turning left, toward the rock, is an edge.
            sections[i].convex_end = u[0] * v[1] - u[1] * v[0] > 0.0;
        }
        let end = |s: &Section| {
            [
                s.start[0] + s.length * s.along[0],
                s.start[1] + s.length * s.along[1],
            ]
        };
        for i in 0..n {
            for j in i + 2..n {
                if crosses(
                    sections[i].start,
                    end(&sections[i]),
                    sections[j].start,
                    end(&sections[j]),
                ) {
                    return Err(CROSSING.into());
                }
            }
        }
        let level = LEDGE_SLOPE_DEGREES.to_radians().cos();
        let ledges = sections
            .iter()
            .filter(|s| s.out[1] >= level)
            .map(|s| {
                let b = end(s);
                let (left, right) = if s.start[0] <= b[0] {
                    (s.start, b)
                } else {
                    (b, s.start)
                };
                (
                    left[0],
                    right[0],
                    left[1],
                    (right[1] - left[1]) / (right[0] - left[0]),
                )
            })
            .collect();
        Ok(Face { sections, ledges })
    }

    /// The rock nearest to `p` (x, y), if any is within [`NEAR`] of it.
    pub fn nearest(&self, p: [f64; 2]) -> Option<Near> {
        let last = self.sections.len() - 1;
        let mut best_squared = f64::INFINITY;
        let mut best = None;
        for (i, s) in self.sections.iter().enumerate() {
            // The first and the last section go on as straight lines.
            if i != 0
                && i != last
                && (p[0] < s.low[0] || p[0] > s.high[0] || p[1] < s.low[1] || p[1] > s.high[1])
            {
                continue;
            }
            let r = [p[0] - s.start[0], p[1] - s.start[1]];
            let t = r[0] * s.along[0] + r[1] * s.along[1];
            if t <= 0.0 && i != 0 {
                // The corner below is the section before's.
                continue;
            }
            if t >= s.length && i != last {
                let v = [r[0] - s.length * s.along[0], r[1] - s.length * s.along[1]];
                let squared = v[0] * v[0] + v[1] * v[1];
                if squared < best_squared {
                    best_squared = squared;
                    // Round an edge from the air, an inside corner from the rock.
                    let sign = if s.convex_end { 1.0 } else { -1.0 };
                    let d = squared.sqrt();
                    best = Some(Near {
                        gap: sign * d,
                        out: if d > 1e-12 {
                            [sign * v[0] / d, sign * v[1] / d]
                        } else {
                            s.out
                        },
                    });
                }
                continue;
            }
            let across = r[0] * s.out[0] + r[1] * s.out[1];
            if across * across < best_squared {
                best_squared = across * across;
                best = Some(Near {
                    gap: across,
                    out: s.out,
                });
            }
        }
        if best_squared > NEAR * NEAR {
            return None;
        }
        best
    }

    /// Where a level line at height `y` leaves the rock farthest out.
    pub fn face_at(&self, y: f64) -> Option<f64> {
        let last = self.sections.len() - 1;
        let mut found: Option<f64> = None;
        for (i, s) in self.sections.iter().enumerate() {
            if s.along[1] == 0.0 {
                continue;
            }
            let t = (y - s.start[1]) / s.along[1];
            if (t < 0.0 && i != 0) || (t > s.length && i != last) {
                continue;
            }
            let x = s.start[0] + t * s.along[0];
            if found.is_none_or(|best| x > best) {
                found = Some(x);
            }
        }
        found
    }

    /// Where a climber at height `y` hangs `standoff` clear of the rock:
    /// that far out, level, from where the line at their height leaves the
    /// rock, and farther if other rock is closer (a roof just above them,
    /// or a slab flatter than 45°, where the clearance is measured plumb).
    pub fn start_out(&self, y: f64, standoff: f64) -> Option<f64> {
        let face = self.face_at(y)?;
        let clear = |x: f64| {
            self.nearest([x, y])
                .is_none_or(|n| n.gap >= n.clearance(standoff) - 1e-9)
        };
        let mut x = face + standoff;
        if clear(x) {
            return Some(x);
        }
        let mut inside = x;
        while !clear(x) {
            inside = x;
            x += 0.01;
            if x > face + 2.0 * NEAR + 100.0 {
                return None;
            }
        }
        Some(crate::bisect(inside, x, 40, clear).1)
    }

    /// The highest rock that counts as ground under `x`, if a harness at
    /// height `y` is within `reach` above it (or just through it).
    pub fn ledge_under(&self, x: f64, y: f64, reach: f64) -> Option<f64> {
        self.ledge_and_out_under(x, y, reach)
            .map(|(surface, _)| surface)
    }

    /// [`Face::ledge_under`], with the direction out of that rock (up).
    pub fn ledge_and_out_under(&self, x: f64, y: f64, reach: f64) -> Option<(f64, [f64; 2])> {
        let mut found: Option<(f64, [f64; 2])> = None;
        for &(left, right, height, rise) in &self.ledges {
            if x < left || x > right {
                continue;
            }
            let surface = height + rise * (x - left);
            let above = y - surface;
            if (-THROUGH..=reach).contains(&above) && found.is_none_or(|(f, _)| surface > f) {
                let norm = hyp(rise, 1.0);
                found = Some((surface, [-rise / norm, 1.0 / norm]));
            }
        }
        found
    }

    /// The height of the highest point of any ledge.
    pub fn highest_ledge(&self) -> f64 {
        self.ledges
            .iter()
            .map(|&(left, right, height, rise)| height.max(height + rise * (right - left)))
            .fold(f64::NEG_INFINITY, f64::max)
    }

    /// Whether there is any rock that counts as ground.
    pub fn has_ledges(&self) -> bool {
        !self.ledges.is_empty()
    }
}

/// Whether two segments touch.
fn crosses(a: [f64; 2], b: [f64; 2], c: [f64; 2], d: [f64; 2]) -> bool {
    let side = |p: [f64; 2], q: [f64; 2], r: [f64; 2]| {
        (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    };
    let (d1, d2) = (side(c, d, a), side(c, d, b));
    let (d3, d4) = (side(a, b, c), side(a, b, d));
    if ((d1 > 0.0 && d2 < 0.0) || (d1 < 0.0 && d2 > 0.0))
        && ((d3 > 0.0 && d4 < 0.0) || (d3 < 0.0 && d4 > 0.0))
    {
        return true;
    }
    let on = |p: [f64; 2], q: [f64; 2], r: [f64; 2], s: f64| {
        s.abs() < 1e-12
            && r[0] >= p[0].min(q[0])
            && r[0] <= p[0].max(q[0])
            && r[1] >= p[1].min(q[1])
            && r[1] <= p[1].max(q[1])
    };
    on(c, d, a, d1) || on(c, d, b, d2) || on(a, b, c, d3) || on(a, b, d, d4)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roof() -> Face {
        // Vertical to 5 m, a 3 m level roof, vertical again to 15 m.
        Face::new(&[[0.0, 0.0], [0.0, 5.0], [3.0, 5.0], [3.0, 15.0]]).unwrap()
    }

    #[test]
    fn the_nearest_rock_is_a_face_an_edge_or_an_inside_corner() {
        let f = roof();
        // In front of the lower wall.
        let n = f.nearest([0.4, 2.0]).unwrap();
        assert!((n.gap - 0.4).abs() < 1e-12 && n.out == [1.0, 0.0]);
        // Under the roof.
        let n = f.nearest([1.5, 4.6]).unwrap();
        assert!((n.gap - 0.4).abs() < 1e-12 && n.out == [0.0, -1.0], "{n:?}");
        // Round the lip, down and out from it.
        let n = f.nearest([3.3, 4.6]).unwrap();
        assert!((n.gap - 0.5).abs() < 1e-12 && n.out[0] > 0.0 && n.out[1] < 0.0);
        // Inside the rock behind the inside corner.
        let n = f.nearest([-0.3, 5.4]).unwrap();
        assert!(n.gap < 0.0, "{n:?}");
        // Far out: nothing.
        assert!(f.nearest([6.0, 2.0]).is_none());
        // The level line at 10 m leaves the rock at the upper wall.
        assert_eq!(f.face_at(10.0), Some(3.0));
        assert_eq!(f.face_at(2.0), Some(0.0));
    }

    #[test]
    fn a_ledge_counts_as_ground_and_a_roof_does_not() {
        // Up 4 m, a ledge 1.5 m in, then up.
        let f = Face::new(&[[0.0, 0.0], [0.0, 4.0], [-1.5, 4.0], [-1.5, 12.0]]).unwrap();
        assert!(f.has_ledges());
        assert_eq!(f.ledge_under(-0.5, 4.8, 1.0), Some(4.0));
        assert_eq!(f.ledge_under(-0.5, 5.2, 1.0), None);
        assert_eq!(f.ledge_under(0.3, 4.8, 1.0), None);
        assert!(!roof().has_ledges());
    }

    #[test]
    fn outlines_the_page_cannot_draw_are_refused() {
        assert!(Face::new(&[[0.0, 0.0]]).is_err());
        assert!(Face::new(&[[0.0, 1.0], [0.0, 12.0]]).is_err());
        assert!(Face::new(&[[0.0, 0.0], [0.0, 8.0]]).is_err());
        assert!(Face::new(&[[0.0, 0.0], [0.0, 120.0]]).is_err());
        assert!(Face::new(&[[0.0, 0.0], [0.0, 5.0], [0.0, 5.05], [0.0, 12.0]]).is_err());
        assert!(Face::new(&[[0.0, 0.0], [0.0, 6.0], [0.0, 3.0], [0.0, 12.0]]).is_err());
        // A zigzag that crosses its own lower part.
        assert!(Face::new(&[
            [0.0, 0.0],
            [0.0, 5.0],
            [2.0, 5.0],
            [-1.0, 2.0],
            [-1.0, 12.0]
        ])
        .is_err());
        assert!(Face::new(&[[0.0, 0.0], [0.0, f64::NAN], [0.0, 12.0]]).is_err());
    }
}
