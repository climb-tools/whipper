//! The rope pulled tight past the rock: which corners of the outline it
//! bends over on its way from one point to the next.
//!
//! The rock is an outline in the side view with the rock on its left
//! ([`crate::wall`]), so the air to its right is one region without holes.
//! In such a region there is exactly one tight line between two points: any
//! line that runs in the air, bends only at corners of the rock and bends
//! around the rock at each of them is that line. So there is nothing to
//! search and nothing to choose: the rope's bends are kept as a list
//! ([`Bend`]), and after its ends have moved the list is put right by two
//! rules until neither applies ([`Outline::tighten`]):
//!
//! * a bend the rope no longer turns around the rock at is dropped: the
//!   rope has lifted off that corner;
//! * a straight piece that passes through rock gets a bend at the corner of
//!   that rock farthest from the piece: the rope has come to lie on it.
//!
//! A bend sits a hair out of its corner ([`CLEAR`]), in the air, so that no
//! point of the rope ever lies exactly on the outline and "passes through
//! rock" is simply "crosses the outline". The hair is also the play between
//! the two rules: a rope that just touches a corner neither gains nor loses
//! a bend there, so the list cannot flicker.

use crate::hyp;
/// How far out of its corner a bend sits, in m.
pub(crate) const CLEAR: f64 = 1e-7;

/// How far out of the rock a point is put that has to be in the air, in m
/// ([`Outline::aired`]).
pub(crate) const AIRED: f64 = 1e-6;

/// How far the first and the last section of the outline go on, in m.
const BEYOND: f64 = 1e4;

/// A corner of the rock the rope bends over: which point of the outline.
pub(crate) type Bend = usize;

/// What [`Outline::tighten`] did to a list of bends.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Change {
    /// A bend was put in at this place in the list. It cuts the straight
    /// piece it lies on in two, the first of them this fraction of the whole.
    Laid { at: usize, fraction: f64 },
    /// The bend at this place in the list was dropped.
    Lifted { at: usize },
}

/// The rock nearest to a point.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Near {
    /// How far the point is out of the rock, in m: negative inside it.
    pub gap: f64,
    /// The direction out of the rock there.
    pub out: [f64; 2],
}

/// The rock's outline, for a rope pulled tight past it.
#[derive(Debug, Clone)]
pub(crate) struct Outline {
    /// The outline's points, the first and the last moved out along their
    /// sections so that those go on as far as anything will ever be.
    points: Vec<[f64; 2]>,
    /// Where a bend over each point sits: [`CLEAR`] out of the corner, along
    /// the line that halves it. Only for edges, where the air wraps around
    /// the rock; an inside corner cannot be bent over.
    perch: Vec<Option<[f64; 2]>>,
    /// The direction out of each corner, along the line that halves it.
    out: Vec<[f64; 2]>,
    /// Box around each section.
    low: Vec<[f64; 2]>,
    high: Vec<[f64; 2]>,
}

fn sub(a: [f64; 2], b: [f64; 2]) -> [f64; 2] {
    [a[0] - b[0], a[1] - b[1]]
}

fn cross(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

fn distance(a: [f64; 2], b: [f64; 2]) -> f64 {
    hyp(a[0] - b[0], a[1] - b[1])
}

/// How far the point `p` is from the straight piece from `a` to `b`.
pub(crate) fn from_piece(p: [f64; 2], a: [f64; 2], b: [f64; 2]) -> f64 {
    let along = sub(b, a);
    let length_squared = along[0] * along[0] + along[1] * along[1];
    if length_squared == 0.0 {
        return distance(p, a);
    }
    let t = ((p[0] - a[0]) * along[0] + (p[1] - a[1]) * along[1]) / length_squared;
    let t = t.clamp(0.0, 1.0);
    hyp(p[0] - a[0] - t * along[0], p[1] - a[1] - t * along[1])
}

impl Outline {
    /// The outline through `points` (x, y) from the foot of the wall up,
    /// rock on the left. At least two points, no two the same.
    pub(crate) fn new(points: &[[f64; 2]]) -> Outline {
        assert!(points.len() >= 2);
        let mut points = points.to_vec();
        let last = points.len() - 1;
        let unit = |from: [f64; 2], to: [f64; 2]| {
            let d = sub(to, from);
            let length = hyp(d[0], d[1]);
            [d[0] / length, d[1] / length]
        };
        let down = unit(points[1], points[0]);
        points[0] = [
            points[0][0] + BEYOND * down[0],
            points[0][1] + BEYOND * down[1],
        ];
        let up = unit(points[last - 1], points[last]);
        points[last] = [
            points[last][0] + BEYOND * up[0],
            points[last][1] + BEYOND * up[1],
        ];
        let mut perch = vec![None; points.len()];
        let mut out_of = vec![[0.0; 2]; points.len()];
        for i in 1..last {
            let (before, after) = (
                unit(points[i - 1], points[i]),
                unit(points[i], points[i + 1]),
            );
            // Turning left, toward the rock, is an edge. The air is to the
            // right of both sections: out of the corner is the sum of their
            // two directions out.
            if cross(before, after) > 0.0 {
                let out = [before[1] + after[1], -before[0] - after[0]];
                let length = hyp(out[0], out[1]);
                let out = [out[0] / length, out[1] / length];
                out_of[i] = out;
                perch[i] = Some([points[i][0] + CLEAR * out[0], points[i][1] + CLEAR * out[1]]);
            }
        }
        let low = points
            .windows(2)
            .map(|s| [s[0][0].min(s[1][0]), s[0][1].min(s[1][1])])
            .collect();
        let high = points
            .windows(2)
            .map(|s| [s[0][0].max(s[1][0]), s[0][1].max(s[1][1])])
            .collect();
        Outline {
            points,
            perch,
            out: out_of,
            low,
            high,
        }
    }

    /// Where the rope is when it bends over `corner`.
    pub(crate) fn at(&self, bend: &Bend) -> [f64; 2] {
        self.perch[*bend].expect("a bend is over an edge")
    }

    /// Put `bends`, the corners a rope from `a` to `b` bends over in that
    /// order, right for where `a` and `b` are now. Both must be in the air.
    /// Returns whether the list changed.
    pub(crate) fn tighten(
        &self,
        a: [f64; 2],
        b: [f64; 2],
        bends: &mut Vec<Bend>,
        mut note: impl FnMut(Change),
    ) -> bool {
        let mut changed = false;
        // Each pass makes one change; a rope cannot need more of them than
        // a few per corner.
        let mut passes = 8 * self.points.len() + 8;
        loop {
            // First out of the rock everywhere, since a bend can only be
            // judged once the strands that leave it run in the air.
            while passes > 0 {
                let Some(change) = self.lie_on(a, b, bends) else {
                    break;
                };
                note(change);
                changed = true;
                passes -= 1;
            }
            if passes == 0 {
                return changed;
            }
            let Some(change) = self.lift_off(a, b, bends) else {
                return changed;
            };
            note(change);
            changed = true;
            passes -= 1;
        }
    }

    /// How far a straight piece from `a` to `b` that runs in the air is from
    /// the rock, at most `cap`: while neither end moves farther than that,
    /// the piece stays in the air. Sections for which `but` holds are left
    /// out.
    pub(crate) fn room(
        &self,
        a: [f64; 2],
        b: [f64; 2],
        cap: f64,
        but: impl Fn(usize) -> bool,
    ) -> f64 {
        let low = [a[0].min(b[0]), a[1].min(b[1])];
        let high = [a[0].max(b[0]), a[1].max(b[1])];
        let mut room = cap;
        for i in 0..self.points.len() - 1 {
            if self.high[i][0] < low[0] - room
                || self.low[i][0] > high[0] + room
                || self.high[i][1] < low[1] - room
                || self.low[i][1] > high[1] + room
                || but(i)
            {
                continue;
            }
            // Two pieces that do not cross are nearest at an end of one.
            let (p, q) = (self.points[i], self.points[i + 1]);
            room = room
                .min(from_piece(a, p, q))
                .min(from_piece(b, p, q))
                .min(from_piece(p, a, b))
                .min(from_piece(q, a, b));
        }
        room
    }

    /// Whether `p` is on the side of section `i`'s line that the air is on.
    pub(crate) fn on_air_side(&self, i: usize, p: [f64; 2]) -> bool {
        cross(
            sub(self.points[i + 1], self.points[i]),
            sub(p, self.points[i]),
        ) < 0.0
    }

    /// The point of the rope before bend `k` and the point after it.
    fn beside(&self, a: [f64; 2], b: [f64; 2], bends: &[Bend], k: usize) -> ([f64; 2], [f64; 2]) {
        let before = if k == 0 { a } else { self.at(&bends[k - 1]) };
        let after = if k + 1 == bends.len() {
            b
        } else {
            self.at(&bends[k + 1])
        };
        (before, after)
    }

    /// Drop the first bend the rope no longer turns around the rock at.
    ///
    /// It turns around the rock while the rock lies inside the bend: while
    /// the direction into the corner lies between the two strands that
    /// leave it, on the side they make less than a straight line.
    fn lift_off(&self, a: [f64; 2], b: [f64; 2], bends: &mut Vec<Bend>) -> Option<Change> {
        let k = self.lifts(a, b, bends)?;
        bends.remove(k);
        Some(Change::Lifted { at: k })
    }

    /// The first of `bends` that a rope from `a` to `b` no longer turns
    /// around the rock at, if there is one.
    pub(crate) fn lifts(&self, a: [f64; 2], b: [f64; 2], bends: &[Bend]) -> Option<usize> {
        (0..bends.len()).find(|&k| {
            let (before, after) = self.beside(a, b, bends, k);
            let at = self.at(&bends[k]);
            let (one, other) = (sub(before, at), sub(after, at));
            let out = self.out[bends[k]];
            let into = [-out[0], -out[1]];
            let turn = cross(one, other);
            !(turn * cross(one, into) > 0.0 && turn * cross(into, other) > 0.0)
        })
    }

    /// Whether a strand from the edge `bend` to `p` leaves the edge through
    /// the air: `p` is not behind both faces that meet there.
    pub(crate) fn leaves_in_air(&self, bend: Bend, p: [f64; 2]) -> bool {
        self.on_air_side(bend - 1, p) || self.on_air_side(bend, p)
    }

    /// Give the first straight piece that passes through rock a bend.
    fn lie_on(&self, a: [f64; 2], b: [f64; 2], bends: &mut Vec<Bend>) -> Option<Change> {
        for k in 0..=bends.len() {
            let from = if k == 0 { a } else { self.at(&bends[k - 1]) };
            let to = if k == bends.len() {
                b
            } else {
                self.at(&bends[k])
            };
            // Not the corners it already bends over at its two ends: a
            // piece that leaves a thin lip through the lip itself is put
            // right by dropping that bend, not by doubling it.
            let ends = [
                k.checked_sub(1).map(|before| bends[before]),
                bends.get(k).copied(),
            ];
            if let Some(corner) = self.corner_in_the_way(from, to, ends) {
                bends.insert(k, corner);
                let at = self.at(&corner);
                let (first, second) = (distance(from, at), distance(at, to));
                return Some(Change::Laid {
                    at: k,
                    fraction: first / (first + second),
                });
            }
        }
        None
    }

    /// Where along the straight piece from `from` to `to` (0 to 1) it
    /// crosses section `i` from one side well to the other, if it does.
    fn crossing(&self, i: usize, from: [f64; 2], to: [f64; 2]) -> Option<f64> {
        let (p, q) = (self.points[i], self.points[i + 1]);
        let along = sub(q, p);
        let (da, db) = (cross(along, sub(from, p)), cross(along, sub(to, p)));
        if !((da > 0.0 && db < 0.0) || (da < 0.0 && db > 0.0)) {
            return None;
        }
        let piece = sub(to, from);
        let (dp, dq) = (cross(piece, sub(p, from)), cross(piece, sub(q, from)));
        if !((dp > 0.0 && dq < 0.0) || (dp < 0.0 && dq > 0.0)) {
            return None;
        }
        Some(da / (da - db))
    }

    /// If the straight piece from `from` to `to`, both in the air, passes
    /// through rock: the edge of that rock farthest from the piece, which
    /// the tight rope must bend over.
    fn corner_in_the_way(
        &self,
        from: [f64; 2],
        to: [f64; 2],
        not: [Option<Bend>; 2],
    ) -> Option<usize> {
        let low = [from[0].min(to[0]), from[1].min(to[1])];
        let high = [from[0].max(to[0]), from[1].max(to[1])];
        // The two crossings nearest `from`: into the rock, and out of it.
        let (mut first, mut second) = ((f64::INFINITY, 0), (f64::INFINITY, 0));
        for i in 0..self.points.len() - 1 {
            if self.high[i][0] < low[0]
                || self.low[i][0] > high[0]
                || self.high[i][1] < low[1]
                || self.low[i][1] > high[1]
            {
                continue;
            }
            if let Some(t) = self.crossing(i, from, to) {
                if t < first.0 {
                    (second, first) = (first, (t, i));
                } else if t < second.0 {
                    second = (t, i);
                }
            }
        }
        if !second.0.is_finite() {
            // No crossing, or one alone, which is a graze at a corner that
            // rounding has made of two.
            return None;
        }
        // The rock the piece cuts off lies between the two crossings along
        // the outline, on the side the outline leaves the piece to where the
        // piece goes in. Its edge farthest from the piece is on the tight
        // line.
        let (start, end) = (first.1.min(second.1) + 1, first.1.max(second.1));
        let piece = sub(to, from);
        let leaves_to = if first.1 < second.1 { start } else { end };
        let side = cross(piece, sub(self.points[leaves_to], from)).signum();
        let mut farthest = (0.0, None);
        for corner in start..=end {
            if self.perch[corner].is_some() && !not.contains(&Some(corner)) {
                let off = side * cross(piece, sub(self.points[corner], from));
                if off > farthest.0 {
                    farthest = (off, Some(corner));
                }
            }
        }
        farthest.1
    }

    /// The rock nearest to `p` among the given sections of the outline
    /// (section `i` runs from point `i` to point `i + 1`), if there are any.
    pub(crate) fn near(&self, p: [f64; 2], sections: impl Iterator<Item = usize>) -> Option<Near> {
        let last = self.points.len() - 2;
        let mut best: Option<Near> = None;
        let mut closer = |near: Near| {
            if best.is_none_or(|b: Near| near.gap.abs() < b.gap.abs()) {
                best = Some(near);
            }
        };
        // The corner at point `i`, `r` from it: around an edge is air,
        // around an inside corner rock.
        let corner = |i: usize, r: [f64; 2], face: [f64; 2]| {
            let d = hyp(r[0], r[1]);
            let (gap, out) = if self.perch[i].is_some() {
                (
                    d,
                    if d > 0.0 {
                        [r[0] / d, r[1] / d]
                    } else {
                        self.out[i]
                    },
                )
            } else if d > 0.0 {
                (-d, [-r[0] / d, -r[1] / d])
            } else {
                (0.0, face)
            };
            Near { gap, out }
        };
        for i in sections {
            let (from, to) = (self.points[i], self.points[i + 1]);
            let along = sub(to, from);
            let length = hyp(along[0], along[1]);
            let along = [along[0] / length, along[1] / length];
            let out = [along[1], -along[0]];
            let r = sub(p, from);
            let t = r[0] * along[0] + r[1] * along[1];
            // Beyond an end of the section its corner is nearest; the first
            // section and the last go on for good.
            closer(if t >= length && i < last {
                corner(i + 1, sub(p, to), out)
            } else if t <= 0.0 && i > 0 {
                corner(i, r, out)
            } else {
                Near {
                    gap: r[0] * out[0] + r[1] * out[1],
                    out,
                }
            });
        }
        best
    }

    /// Every section of the outline among those given that `p` is closer
    /// to than `clearance`: `push` is called with how much closer and with
    /// the direction away from the nearest point of that section. For a `p`
    /// in the rock, only the nearest way out of it.
    ///
    /// Not only the nearest section: in an inside corner two faces push,
    /// and a rule that took the nearer one would switch between them along
    /// the line that halves the corner, with nowhere to settle. Every push
    /// fades to nothing where it ends, so that there is no place where a
    /// small move changes them by much.
    pub(crate) fn pushes(
        &self,
        p: [f64; 2],
        sections: impl Iterator<Item = usize> + Clone,
        clearance: f64,
        mut push: impl FnMut(f64, [f64; 2]),
    ) {
        if let Some(near) = self
            .near(p, sections.clone())
            .filter(|near| near.gap <= 0.0)
        {
            push(clearance - near.gap, near.out);
            return;
        }
        for i in sections {
            let (from, to) = (self.points[i], self.points[i + 1]);
            let along = sub(to, from);
            let r = sub(p, from);
            let t =
                (r[0] * along[0] + r[1] * along[1]) / (along[0] * along[0] + along[1] * along[1]);
            let t = t.clamp(0.0, 1.0);
            let off = [r[0] - t * along[0], r[1] - t * along[1]];
            let d = hyp(off[0], off[1]);
            if d < clearance && d > 0.0 {
                push(clearance - d, [off[0] / d, off[1] / d]);
            }
        }
    }

    /// The rock nearest to `p` of all of it.
    pub(crate) fn nearest(&self, p: [f64; 2]) -> Near {
        self.near(p, 0..self.points.len() - 1)
            .expect("an outline has a section")
    }

    /// How many points the outline has, and where point `i` is. The first
    /// and the last are far beyond where it was given.
    pub(crate) fn corners(&self) -> usize {
        self.points.len()
    }

    pub(crate) fn corner(&self, i: usize) -> [f64; 2] {
        self.points[i]
    }

    /// How many sections the outline has.
    pub(crate) fn sections(&self) -> usize {
        self.points.len() - 1
    }

    /// The two ends of section `i`.
    pub(crate) fn section(&self, i: usize) -> ([f64; 2], [f64; 2]) {
        (self.points[i], self.points[i + 1])
    }

    /// `p`, or if it is in the rock or on it, the place in the air nearest
    /// to it: [`AIRED`] out of the rock.
    pub(crate) fn aired(&self, p: [f64; 2]) -> [f64; 2] {
        let mut p = p;
        // Out of one face can be into another, at an inside corner.
        for _ in 0..4 {
            let near = self.nearest(p);
            if near.gap >= AIRED {
                break;
            }
            let short = 1.5 * AIRED - near.gap;
            p = [p[0] + short * near.out[0], p[1] + short * near.out[1]];
        }
        p
    }

    /// The length of the rope from `a` over `bends` to `b`, in the side view.
    pub(crate) fn length(&self, a: [f64; 2], b: [f64; 2], bends: &[Bend]) -> f64 {
        let mut total = 0.0;
        let mut at = a;
        for bend in bends {
            let next = self.at(bend);
            total += distance(at, next);
            at = next;
        }
        total + distance(at, b)
    }

    /// Whether the straight piece from `from` to `to` passes through rock.
    #[cfg(test)]
    fn blocked(&self, from: [f64; 2], to: [f64; 2]) -> bool {
        (0..self.points.len() - 1).any(|i| self.crossing(i, from, to).is_some())
    }

    /// The shortest way from `a` to `b` in the air by trying every way over
    /// the edges: slow, and sure. For the tests.
    #[cfg(test)]
    fn shortest(&self, a: [f64; 2], b: [f64; 2]) -> f64 {
        let mut places = vec![a, b];
        places.extend(self.perch.iter().flatten());
        let n = places.len();
        let mut best = vec![f64::INFINITY; n];
        let mut done = vec![false; n];
        best[0] = 0.0;
        loop {
            let Some(at) = (0..n)
                .filter(|&i| !done[i] && best[i].is_finite())
                .min_by(|&i, &j| best[i].total_cmp(&best[j]))
            else {
                return f64::INFINITY;
            };
            if at == 1 {
                return best[1];
            }
            done[at] = true;
            for next in 0..n {
                if !done[next] && !self.blocked(places[at], places[next]) {
                    best[next] = best[next].min(best[at] + distance(places[at], places[next]));
                }
            }
        }
    }

    /// How far `p` is out of the rock: negative inside it. For the tests.
    #[cfg(test)]
    fn gap(&self, p: [f64; 2]) -> f64 {
        // Whether inside: a line from `p` far out to the right crosses the
        // outline an odd number of times.
        let far = [p[0] + 3.0 * BEYOND, p[1] + 0.123_456];
        let crossings = (0..self.points.len() - 1)
            .filter(|&i| self.crossing(i, p, far).is_some())
            .count();
        let nearest = self
            .points
            .windows(2)
            .map(|s| {
                let along = sub(s[1], s[0]);
                let t = ((p[0] - s[0][0]) * along[0] + (p[1] - s[0][1]) * along[1])
                    / (along[0] * along[0] + along[1] * along[1]);
                let t = t.clamp(0.0, 1.0);
                distance(p, [s[0][0] + t * along[0], s[0][1] + t * along[1]])
            })
            .fold(f64::INFINITY, f64::min);
        if crossings % 2 == 1 {
            -nearest
        } else {
            nearest
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A small random number generator, so that the tests need no crate.
    pub(crate) struct Random(pub u64);

    impl Random {
        pub(crate) fn next(&mut self) -> f64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 >> 11) as f64 / (1u64 << 53) as f64
        }

        pub(crate) fn between(&mut self, low: f64, high: f64) -> f64 {
            low + (high - low) * self.next()
        }
    }

    /// A wall with a roof: up 10 m, out 2 m under the roof, up again.
    fn roof() -> Outline {
        Outline::new(&[[0.0, 0.0], [0.0, 10.0], [2.0, 10.0], [2.0, 20.0]])
    }

    #[test]
    fn a_rope_past_a_roof_bends_over_its_lip_and_lifts_off_again() {
        let rock = roof();
        let mut bends = Vec::new();
        // From under the roof to above it, close to the upper wall.
        let (low, high) = ([1.0, 8.0], [2.5, 15.0]);
        assert!(rock.tighten(low, high, &mut bends, |_| {}));
        assert_eq!(bends.len(), 1);
        assert_eq!(bends[0], 2);
        let lip = [2.0, 10.0];
        let bent = distance(low, lip) + distance(lip, high);
        assert!((rock.length(low, high, &bends) - bent).abs() < 1e-6);
        // The lower end swings out from under the roof: the rope lifts off.
        assert!(rock.tighten([3.0, 8.0], high, &mut bends, |_| {}));
        assert!(bends.is_empty());
        // And back: it lies on the lip again.
        assert!(rock.tighten(low, high, &mut bends, |_| {}));
        assert_eq!(bends.len(), 1);
        // Nothing to change the second time.
        assert!(!rock.tighten(low, high, &mut bends, |_| {}));
    }

    #[test]
    fn a_rope_that_just_touches_a_corner_neither_gains_nor_loses_a_bend() {
        let rock = roof();
        let high = [2.5, 15.0];
        // The straight line from `high` through the lip, and points a hair
        // to either side of it.
        let through = |off: f64| [2.0 - 0.5 * 0.4 + off, 10.0 - 5.0 * 0.4];
        let mut bends = Vec::new();
        rock.tighten(through(-0.01), high, &mut bends, |_| {});
        assert_eq!(bends.len(), 1);
        // Out to within less than the hair of straight: still bent.
        rock.tighten(through(-1e-9), high, &mut bends, |_| {});
        assert_eq!(bends.len(), 1);
        // Well past straight: lifted off, and it stays off back at the hair.
        rock.tighten(through(0.01), high, &mut bends, |_| {});
        assert!(bends.is_empty());
        rock.tighten(through(1e-9), high, &mut bends, |_| {});
        assert!(bends.is_empty());
    }

    /// A random wall of the kinds a route has: steps out and in, roofs,
    /// ledges, a pocket now and then.
    pub(crate) fn random_wall(random: &mut Random) -> Vec<[f64; 2]> {
        let mut points = vec![[0.0, 0.0]];
        let (mut x, mut y) = (0.0, 0.0);
        let sections = 3 + (random.next() * 12.0) as usize;
        for section in 0..sections {
            // The first and the last go up, and on for good: so far out is
            // air at every height.
            let kind = if section == 0 || section + 1 == sections {
                0.0
            } else {
                random.next()
            };
            if kind < 0.5 {
                // up, leaning either way
                y += random.between(0.5, 5.0);
                x += random.between(-1.0, 1.0);
            } else if kind < 0.7 {
                // a roof
                x += random.between(0.3, 2.5);
                y += random.between(-0.1, 0.3);
            } else if kind < 0.9 {
                // a ledge
                x -= random.between(0.3, 2.5);
                y += random.between(0.0, 0.3);
            } else {
                // a lip that hangs down
                y -= random.between(0.2, 0.8);
                x += random.between(0.05, 0.3);
            }
            points.push([x, y.max(0.2)]);
        }
        points
    }

    /// Whether the outline crosses itself, which the page refuses.
    fn crosses_itself(points: &[[f64; 2]]) -> bool {
        let rock = Outline::new(points);
        let n = rock.points.len();
        (0..n - 1).any(|i| {
            (i + 2..n - 1).any(|j| {
                rock.crossing(i, rock.points[j], rock.points[j + 1])
                    .is_some()
            })
        })
    }

    #[test]
    fn the_tight_rope_is_the_shortest_way_through_the_air() {
        let mut random = Random(0x2545_F491_4F6C_DD1D);
        let (mut walls, mut bent, mut moves) = (0, 0, 0);
        while walls < 400 {
            let points = random_wall(&mut random);
            if crosses_itself(&points) {
                continue;
            }
            walls += 1;
            let rock = Outline::new(&points);
            let (left, right) = points
                .iter()
                .fold((0.0_f64, 0.0_f64), |(l, r), p| (l.min(p[0]), r.max(p[0])));
            let top = points.iter().map(|p| p[1]).fold(0.0, f64::max);
            // A point in the air, not too close to the rock.
            let place = |random: &mut Random| loop {
                let p = [
                    random.between(left - 1.0, right + 3.0),
                    random.between(0.0, top + 2.0),
                ];
                if rock.gap(p) > 0.02 {
                    return p;
                }
            };
            let (mut a, mut b) = (place(&mut random), place(&mut random));
            let mut bends = Vec::new();
            for step in 0..60 {
                // Mostly small moves, as from one time step to the next;
                // now and then a jump.
                for end in [&mut a, &mut b] {
                    let to = if step % 20 == 19 {
                        place(&mut random)
                    } else {
                        [
                            end[0] + random.between(-0.15, 0.15),
                            end[1] + random.between(-0.15, 0.15),
                        ]
                    };
                    if rock.gap(to) > 0.02 {
                        *end = to;
                    }
                }
                // The changes it reports, made to a copy, give the same list.
                let mut copy = bends.clone();
                let mut changes = Vec::new();
                rock.tighten(a, b, &mut bends, |change| changes.push(change));
                for change in changes {
                    match change {
                        Change::Laid { at, fraction } => {
                            assert!((0.0..=1.0).contains(&fraction));
                            copy.insert(at, usize::MAX);
                        }
                        Change::Lifted { at } => {
                            copy.remove(at);
                        }
                    }
                }
                assert_eq!(copy.len(), bends.len());
                // The two ways of telling how far out of the rock a point is
                // agree.
                for p in [a, b] {
                    assert!((rock.gap(p) - rock.nearest(p).gap).abs() < 1e-9);
                }
                moves += 1;
                bent += usize::from(!bends.is_empty());
                let (tight, shortest) = (rock.length(a, b, &bends), rock.shortest(a, b));
                assert!(
                    (tight - shortest).abs() <= 1e-6,
                    "wall {points:?}\nfrom {a:?} to {b:?} over {bends:?}: {tight} against {shortest}"
                );
            }
        }
        // The test is of bent ropes, so there must have been some.
        assert!(bent * 20 > moves, "{bent} of {moves} bent");
    }
}
