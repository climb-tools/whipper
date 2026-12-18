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
            let length = dx.hypot(dy);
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
                let norm = rise.hypot(1.0);
                found = Some((surface, [-rise / norm, 1.0 / norm]));
            }
        }
        found
    }

    /// Whether there is any rock that counts as ground.
    pub fn has_ledges(&self) -> bool {
        !self.ledges.is_empty()
    }

    /// The rock a quickdraw `reach` long on `bolt` could meet, for
    /// [`Face::holds_back`].
    pub fn mount(&self, bolt: [f64; 2], reach: f64) -> Mount {
        let mut on = Vec::new();
        let mut near = Vec::new();
        for (i, s) in self.sections.iter().enumerate() {
            let r = [bolt[0] - s.start[0], bolt[1] - s.start[1]];
            let t = (r[0] * s.along[0] + r[1] * s.along[1]).clamp(0.0, s.length);
            let distance = (r[0] - t * s.along[0]).hypot(r[1] - t * s.along[1]);
            if distance < ON {
                on.push(i);
            } else if distance <= reach + ON {
                near.push(i);
            }
        }
        // On one section, or at the corner of two.
        let on = match *on.as_slice() {
            [i] => On::Face(i),
            [i, j] if j == i + 1 => On::Corner(i, j),
            _ => On::Off,
        };
        // Lying along a face it hangs from, or passing a corner.
        let mut corners = Vec::new();
        let faces = match on {
            On::Face(i) => [Some(i), None],
            On::Corner(i, j) => [Some(i), Some(j)],
            On::Off => [None, None],
        };
        for i in faces.into_iter().flatten() {
            let a = self.sections[i].along;
            corners.push((a[1].atan2(a[0]), 0.0));
            corners.push(((-a[1]).atan2(-a[0]), 0.0));
        }
        for &i in &near {
            let s = &self.sections[i];
            for p in [s.start, self.end(i)] {
                let (dx, dy) = (p[0] - bolt[0], p[1] - bolt[1]);
                corners.push((dy.atan2(dx), dx.hypot(dy)));
            }
        }
        Mount {
            bolt,
            on,
            near,
            corners,
        }
    }

    /// The upper end of section `i`.
    fn end(&self, i: usize) -> [f64; 2] {
        let s = &self.sections[i];
        [
            s.start[0] + s.length * s.along[0],
            s.start[1] + s.length * s.along[1],
        ]
    }

    /// Whether a quickdraw on `mount` to its carabiner at `end`, taken as
    /// straight, lies in the rock: it leaves the bolt into the rock, or
    /// crosses the outline anywhere but at the bolt. Lying on the surface
    /// or touching a corner is not lying in it. A bolt that is not on the
    /// outline holds nothing back.
    pub fn holds_back(&self, mount: &Mount, end: [f64; 2]) -> bool {
        let bolt = mount.bolt;
        let d = [end[0] - bolt[0], end[1] - bolt[1]];
        let into = |i: usize| {
            let out = self.sections[i].out;
            d[0] * out[0] + d[1] * out[1] < -TOUCH
        };
        match mount.on {
            On::Face(i) => into(i) || mount.near.iter().any(|&k| self.cuts(k, bolt, end)),
            On::Corner(i, j) => {
                // At an edge the rock is between both faces, at an inside
                // corner behind either.
                let starts_in = if self.sections[i].convex_end {
                    into(i) && into(j)
                } else {
                    into(i) || into(j)
                };
                starts_in || mount.near.iter().any(|&k| self.cuts(k, bolt, end))
            }
            // A bolt off the outline is not where the rock says: its
            // quickdraw is not held back.
            On::Off => false,
        }
    }

    /// The angles (side view, from the bolt, counterclockwise from out)
    /// at which a quickdraw on `mount` reaching `reach` out can start or
    /// stop lying in the rock ([`Face::holds_back`]): lying along a face it
    /// hangs from, passing a corner, its carabiner on a face. Into `angles`.
    pub fn swing_limits(&self, mount: &Mount, reach: f64, angles: &mut Vec<f64>) {
        let b = mount.bolt;
        angles.extend(
            mount
                .corners
                .iter()
                .filter(|&&(_, distance)| distance <= reach)
                .map(|&(angle, _)| angle),
        );
        for &i in &mount.near {
            // Where the carabiner's circle meets the section.
            let s = &self.sections[i];
            let r = [s.start[0] - b[0], s.start[1] - b[1]];
            let half = r[0] * s.along[0] + r[1] * s.along[1];
            let c = r[0] * r[0] + r[1] * r[1] - reach * reach;
            let root = half * half - c;
            if root >= 0.0 {
                for t in [-half - root.sqrt(), -half + root.sqrt()] {
                    if (0.0..=s.length).contains(&t) {
                        angles.push((r[1] + t * s.along[1]).atan2(r[0] + t * s.along[0]));
                    }
                }
            }
        }
    }

    /// The rock that a quickdraw on `mount` touches with its carabiner at
    /// `end`, on the edge of where it can go (where [`Face::holds_back`]
    /// turns true): as a straight line through `end` that the carabiner may
    /// not cross, with the side it is free on. Close to that line the rock
    /// is the line; `None` if `end` touches nothing.
    pub fn touch(&self, mount: &Mount, end: [f64; 2]) -> Option<Stop> {
        let bolt = mount.bolt;
        let d = [end[0] - bolt[0], end[1] - bolt[1]];
        let reach = d[0].hypot(d[1]);
        if reach < ON {
            return None;
        }
        let line = |normal: [f64; 2], touch: Touch| Stop {
            normal,
            offset: normal[0] * end[0] + normal[1] * end[1],
            touch,
        };
        // Lying along a face it hangs from.
        let own = match mount.on {
            On::Face(i) => [Some(i), None],
            On::Corner(i, j) => [Some(i), Some(j)],
            On::Off => [None, None],
        };
        for i in own.into_iter().flatten() {
            let out = self.sections[i].out;
            if (d[0] * out[0] + d[1] * out[1]).abs() <= ALONG * reach {
                return Some(line(out, Touch::Own(i)));
            }
        }
        // Its carabiner on a section.
        for &k in &mount.near {
            let s = &self.sections[k];
            let r = [end[0] - s.start[0], end[1] - s.start[1]];
            let across = r[0] * s.out[0] + r[1] * s.out[1];
            let t = r[0] * s.along[0] + r[1] * s.along[1];
            if across.abs() <= ALONG * reach.max(1.0) && (-ALONG..=s.length + ALONG).contains(&t) {
                let side = (bolt[0] - s.start[0]) * s.out[0] + (bolt[1] - s.start[1]) * s.out[1];
                let normal = if side >= 0.0 {
                    s.out
                } else {
                    [-s.out[0], -s.out[1]]
                };
                return Some(line(normal, Touch::On(k)));
            }
        }
        // Its sling over a corner: free on the side where turning it a
        // hair leaves it clear.
        for &k in &mount.near {
            for q in [self.sections[k].start, self.end(k)] {
                let v = [q[0] - bolt[0], q[1] - bolt[1]];
                let to = v[0].hypot(v[1]);
                let cross = v[0] * d[1] - v[1] * d[0];
                let ahead = (v[0] * d[0] + v[1] * d[1]) / (reach * reach);
                if cross.abs() > ALONG * reach * to || ahead <= 0.0 || ahead > 1.0 + ALONG {
                    continue;
                }
                if let Some(normal) = self.free_side(mount, end, q) {
                    return Some(line(normal, Touch::Over(q)));
                }
            }
        }
        None
    }

    /// Whether `stop` still holds a carabiner at `end` on `mount`: a
    /// carabiner past the end of the section it lay on has come round the
    /// corner there and is held by the line over that corner, and a sling
    /// that no longer reaches past its corner is held by nothing there.
    pub fn still(&self, mount: &Mount, stop: &Stop, end: [f64; 2]) -> Still {
        let bolt = mount.bolt;
        match stop.touch {
            Touch::Own(_) => Still::Holds,
            Touch::On(k) => {
                let s = &self.sections[k];
                let t = (end[0] - s.start[0]) * s.along[0] + (end[1] - s.start[1]) * s.along[1];
                if (-ALONG..=s.length + ALONG).contains(&t) {
                    return Still::Holds;
                }
                let q = if t < 0.0 { s.start } else { self.end(k) };
                // The line from the bolt over that corner, free on the side
                // away from the section.
                let v = [q[0] - bolt[0], q[1] - bolt[1]];
                let to = v[0].hypot(v[1]);
                if to < ON {
                    return Still::Gone;
                }
                let middle = [
                    s.start[0] + 0.5 * s.length * s.along[0] - bolt[0],
                    s.start[1] + 0.5 * s.length * s.along[1] - bolt[1],
                ];
                let mut normal = [-v[1] / to, v[0] / to];
                if normal[0] * middle[0] + normal[1] * middle[1] > 0.0 {
                    normal = [-normal[0], -normal[1]];
                }
                Still::Becomes(Stop {
                    normal,
                    offset: normal[0] * q[0] + normal[1] * q[1],
                    touch: Touch::Over(q),
                })
            }
            Touch::Over(q) => {
                let v = [q[0] - bolt[0], q[1] - bolt[1]];
                let ahead = v[0] * (end[0] - bolt[0]) + v[1] * (end[1] - bolt[1]);
                if ahead >= (v[0] * v[0] + v[1] * v[1]) * (1.0 - ALONG) {
                    Still::Holds
                } else {
                    Still::Gone
                }
            }
        }
    }

    /// The unit normal to the sling from `mount` to `end`, which runs over
    /// the corner `q`, toward the side it can turn to without lying in
    /// the rock.
    fn free_side(&self, mount: &Mount, end: [f64; 2], q: [f64; 2]) -> Option<[f64; 2]> {
        let bolt = mount.bolt;
        let d = [end[0] - bolt[0], end[1] - bolt[1]];
        let reach = d[0].hypot(d[1]);
        let normal = [-d[1] / reach, d[0] / reach];
        // Turned a hair about the bolt, as far as the corner's distance
        // allows to tell.
        let hair = 1e-6 * reach.min((q[0] - bolt[0]).hypot(q[1] - bolt[1])).max(ON);
        let turned = |sign: f64| {
            [
                end[0] + sign * hair * normal[0],
                end[1] + sign * hair * normal[1],
            ]
        };
        match (
            self.holds_back(mount, turned(1.0)),
            self.holds_back(mount, turned(-1.0)),
        ) {
            (false, true) => Some(normal),
            (true, false) => Some([-normal[0], -normal[1]]),
            _ => None,
        }
    }

    /// Whether the straight line from `a` to `b` crosses section `i`
    /// between its ends, from one side well to the other.
    fn cuts(&self, i: usize, a: [f64; 2], b: [f64; 2]) -> bool {
        let s = &self.sections[i];
        // How far the two ends are out of the section's line.
        let da = (a[0] - s.start[0]) * s.out[0] + (a[1] - s.start[1]) * s.out[1];
        let db = (b[0] - s.start[0]) * s.out[0] + (b[1] - s.start[1]) * s.out[1];
        if !((da > TOUCH && db < -TOUCH) || (da < -TOUCH && db > TOUCH)) {
            return false;
        }
        let k = da / (da - db);
        let p = [
            a[0] + k * (b[0] - a[0]) - s.start[0],
            a[1] + k * (b[1] - a[1]) - s.start[1],
        ];
        let t = p[0] * s.along[0] + p[1] * s.along[1];
        t > 0.0 && t < s.length
    }
}

/// A bolt and the rock around it: see [`Face::mount`].
#[derive(Debug, Clone)]
pub struct Mount {
    bolt: [f64; 2],
    on: On,
    /// The other sections within the quickdraw's reach.
    near: Vec<usize>,
    /// The angles of the faces it hangs from (both ways along them, at no
    /// distance) and of the corners of `near`, with their distance.
    corners: Vec<(f64, f64)>,
}

/// The rock a quickdraw touches, as [`Face::touch`] finds it: the straight
/// line through its carabiner that it may not cross, as the unit normal
/// toward the side it is free on and the normal's product with any point
/// of the line.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Stop {
    pub normal: [f64; 2],
    pub offset: f64,
    pub touch: Touch,
}

/// What a quickdraw touches.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Touch {
    /// It lies along section `i`, which its bolt is on.
    Own(usize),
    /// Its carabiner lies on section `k`.
    On(usize),
    /// Its sling runs over the corner at this point.
    Over([f64; 2]),
}

/// Whether a [`Stop`] still holds a carabiner: see [`Face::still`].
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Still {
    Holds,
    Becomes(Stop),
    Gone,
}

/// A carabiner this close to a line, as a fraction of its sling's reach,
/// lies on it: rounding, as where [`stop_at_rock`](crate::draws) leaves it.
const ALONG: f64 = 1e-7;

/// Where a bolt lies on the outline.
#[derive(Debug, Clone, Copy)]
enum On {
    /// On a section.
    Face(usize),
    /// At the corner of two.
    Corner(usize, usize),
    /// Off it, or where it touches it twice.
    Off,
}

/// Closer to a section than this, in m, a bolt lies on it.
const ON: f64 = 1e-6;

/// Closer to the rock than this, in m, is on it: a bolt lies on the outline
/// only to rounding.
const TOUCH: f64 = 1e-9;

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
    fn a_quickdraw_lies_in_the_rock_only_past_its_surface() {
        let f = roof();
        // Under the roof, 0.2 m in from the lip: hanging is free, swinging
        // up into the roof is not, lying along it is.
        let m = f.mount([2.8, 5.0], 0.25);
        assert!(!f.holds_back(&m, [2.8, 4.75]));
        assert!(f.holds_back(&m, [2.65, 5.2]));
        assert!(!f.holds_back(&m, [2.55, 5.0]));
        // Round the lip and up the face above: the carabiner is in the air,
        // the quickdraw goes through the corner of rock.
        assert!(f.holds_back(&m, [3.05, 5.06]));
        assert!(!f.holds_back(&m, [3.05, 4.95]));
        // On the face above the lip: lying down it is free, round under
        // the roof only while clear of the lip.
        let m = f.mount([3.0, 5.1], 0.25);
        assert!(!f.holds_back(&m, [3.0, 4.85]));
        assert!(f.holds_back(&m, [2.8, 4.95]));
        assert!(f.holds_back(&m, [2.9, 5.2]));
        // At the inside corner the rock lies behind either face.
        let m = f.mount([0.0, 5.0], 0.25);
        assert!(!f.holds_back(&m, [0.15, 4.8]));
        assert!(f.holds_back(&m, [-0.1, 4.8]) && f.holds_back(&m, [0.1, 5.1]));
        // A bolt off the outline holds nothing back.
        let m = f.mount([-1.0, 3.0], 0.25);
        assert!(!f.holds_back(&m, [-1.0, 2.75]));
        // Every limit of a swing is an angle it can stop at: along the
        // faces, at the lip, where the circle meets the face above.
        let m = f.mount([2.8, 5.0], 0.25);
        let mut limits = Vec::new();
        f.swing_limits(&m, 0.25, &mut limits);
        let has = |a: f64| limits.iter().any(|&l| (l - a).abs() < 1e-12);
        assert!(
            has(0.0)
                && limits
                    .iter()
                    .any(|&l| (l.abs() - std::f64::consts::PI).abs() < 1e-12)
        );
        assert!(has((0.25_f64.powi(2) - 0.04).sqrt().atan2(0.2)));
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
