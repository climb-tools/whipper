//! Where the rope runs: from the belay device through the carabiners to the
//! climber, past the rock.
//!
//! The rope has no weight here and is pulled tight, so between two things
//! that hold it it runs straight. Three kinds of thing hold it:
//!
//! * the two ends, which the belayer and the climber carry about;
//! * a carabiner, which hangs from its bolt by a sling. A sling only pulls:
//!   a carabiner is wherever the pulls on it balance, those of the two
//!   strands of rope through it (each with its own tension), of its sling
//!   once that is stretched to its length, of its own weight, of the rock
//!   it lies against and of a neighbouring carabiner it touches. With a
//!   slack sling it rides on the rope, and one pulled up against the next
//!   pushes it along;
//! * a corner of the rock the rope bends over ([`crate::taut`]). The rope
//!   comes to lie on one and lifts off it as the things around it move.
//!
//! Finding the carabiners is one question for all of them at once, since
//! each pulls on its neighbours through the rope: the place of least
//! `sum of tension × length` over the strands, plus the energy of the
//! stretched slings and of what presses on rock, plus weight × height. With
//! the tensions given that has one answer and no dead ends, and Newton's
//! method with a line search finds it ([`Path::balance`]). The lead model
//! gives every strand the same tension (`Route::settle` in `src/lead.rs`
//! says why the tensions of the step before will not do), so a carabiner
//! sits where a rope that pulls the same on both sides holds it, a few
//! degrees off where the real, unequal pulls would. The rope's own solver
//! ([`crate::chain`]) comes after, with the lengths found here; a slack
//! strand counts as pulling with at least [`SLACK_PULL`].
//!
//! The rock is the same at every distance sideways (`z`), so a rope that
//! runs sideways as well bends over the same corners as in the side view and
//! crosses each of them at the `z` a straight line would.

use crate::hyp;
use crate::taut::{from_piece, Bend, Change, Outline, AIRED};

pub(crate) type V3 = [f64; 3];
type M3 = [[f64; 3]; 3];

/// What a strand of rope pulls with at least where a carabiner's place is
/// worked out, in N, on top of its tension.
///
/// A slack rope pulls at nothing, and the carabiners would hang plumb until
/// it came tight, then swing into line within a newton or two: a jump in the
/// rope's length at the worst moment for a solver that takes its tensions
/// from the step before. With this floor the carabiners already sit where
/// the rope will hold them when it comes tight, as the model always had
/// them. Guess; anything from 10 to 200 N gives the same falls.
pub(crate) const SLACK_PULL: f64 = 50.0;

/// Stiffness of a sling once it is stretched to its length, in N/m. A sewn
/// sling of a quickdraw stretches a few millimetres under a hard fall. Guess.
pub(crate) const SLING_STIFFNESS: f64 = 2e6;

/// Stiffness with which a neighbouring carabiner and the climber's knot push
/// back, in N/m.
const PUSH_STIFFNESS: f64 = 1e6;

/// Stiffness with which the rock pushes back, in N/m, from the clearance on:
/// a carabiner pulled onto the rock with 10 kN is a millimetre closer to it.
const ROCK_STIFFNESS: f64 = 1e7;

/// Stiffness with which the belayer's end pushes the first carabiner ahead,
/// in N/m: enough to move a carabiner that rides on the rope, and far less
/// than its sling's, which is what stops it.
const BELAYER_PUSH: f64 = 1e4;

/// A sling that would have to be this much longer than it is, in m, to reach
/// its carabiner past the rock has its carabiner in a place it cannot be,
/// which a long first step of the search can leave it in. Far more than any
/// load stretches a sling.
const OVERREACH: f64 = 0.05;

/// How close the last carabiner can come to the climber's end of the rope,
/// in m: the knot and the tie-in loop. Guess.
pub(crate) const KNOT: f64 = 0.1;

/// Two things on the rope are watched for touching from this much farther
/// apart than they can come, in m: what an iteration of the balance moves
/// them by at most, once they are near their places.
const IN_REACH: f64 = 0.05;

/// How far from the rock a carabiner holds the rope, in m: from here on the
/// rock pushes back.
pub(crate) const CARABINER_CLEARANCE: f64 = 0.02;

/// How close two neighbouring carabiners can come along the rope, in m.
pub(crate) const TOUCH: f64 = 0.01;

/// A rope does not bend from point to point over a few centimetres: it is
/// about one thick. Where the points it runs through are closer together
/// than this, in m (carabiners pushed into each other, [`TOUCH`] apart, or
/// one that lies [`CARABINER_CLEARANCE`] off the rock next to an edge the
/// rope is on), the way zigzags between them by those allowances, which
/// says nothing of the rope. So the direction of a span shorter than this
/// is taken over this much of the way around its middle, each span
/// counting by its length in it, and the angle at a contact is that between
/// the directions on either side of it. A bunch of points then turns the
/// rope by what it turns from coming to the bunch to leaving it, shared out
/// among them, and a span this long or longer has its own direction.
pub(crate) const BEND_SPAN: f64 = 0.06;

/// Weight of a carabiner and its share of the sling, in N. Guess: it only
/// decides where a carabiner goes that nothing else holds.
pub(crate) const DRAW_WEIGHT: f64 = 0.5;

/// Added to the stiffness in every direction when a step is worked out, in
/// N/m: a carabiner on a slack sling on a straight rope has none along the
/// rope. It changes the way to the answer, not the answer.
const DAMPING: f64 = 1e-3;

/// The farthest any carabiner moves in one iteration, in m.
const LONGEST_MOVE: f64 = 0.25;

/// A whole Newton step shorter than this for every carabiner ends the
/// search, in m: the next would be shorter by orders.
const SETTLED: f64 = 1e-7;

/// How many steps are taken on trust before one ten times as long as
/// [`SETTLED`] is good enough.
const PATIENCE: usize = 6;

/// A step shorter than this, in m, is taken without asking the cost whether
/// it leads down: the cost cannot tell places that close apart.
const TRUSTED: f64 = 1e-5;

/// Newton iterations for one set of bends, and rounds of bends and balance.
const ITERATIONS: usize = 80;
const ROUNDS: usize = 8;

/// What holds the rope between two of its spans.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Contact {
    /// The carabiner of this quickdraw.
    Carabiner(usize),
    /// This corner of the rock's outline.
    Rock(usize),
}

/// What happened to the rope's spans since they were last asked for, for the
/// rope's solver to follow. Spans are counted from the belayer, contacts
/// like the span above them.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Splice {
    /// The rope came to lie on a corner within this span, this fraction of
    /// its length from its lower end.
    Split { span: usize, fraction: f64 },
    /// The rope lifted off the corner that was this contact.
    Join { contact: usize },
}

/// How the search for the carabiners has gone so far.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct PathStats {
    /// Times the rope's way was worked out.
    pub settles: u64,
    /// Newton iterations in all.
    pub iterations: u64,
    /// Times it was left short of its tolerance.
    pub unsettled: u64,
}

/// A straight piece of rope or sling as it was when it was last looked at
/// for rock in its way, and how far it then was from any: while neither end
/// has moved that far, it is still in the air, and need not be looked at.
#[derive(Debug, Clone, Copy, Default)]
struct Checked {
    from: [f64; 2],
    to: [f64; 2],
    room: f64,
}

impl Checked {
    /// Whether the piece from `from` to `to` is one that is known to be in
    /// the air.
    fn clears(&self, from: [f64; 2], to: [f64; 2]) -> bool {
        // Short of the whole room, for the rounding.
        let room = 0.9 * self.room;
        hyp(from[0] - self.from[0], from[1] - self.from[1]) < room
            && hyp(to[0] - self.to[0], to[1] - self.to[1]) < room
    }
}

/// A point as it was when it was last looked at for rock around it, and how
/// far it then was from any.
#[derive(Debug, Clone, Copy, Default)]
struct Clear {
    at: [f64; 2],
    room: f64,
}

/// `p`, or if it is in the rock or on it, the place in the air nearest to
/// it. `gap` tells how far from the rock `p` is, and is only asked when `p`
/// has moved farther than it was `known` to be from any.
fn in_air(rock: &Outline, known: &mut Clear, p: [f64; 2], gap: impl FnOnce() -> f64) -> [f64; 2] {
    if hyp(p[0] - known.at[0], p[1] - known.at[1]) < known.room {
        return p;
    }
    let gap = gap();
    if gap < AIRED {
        known.room = 0.0;
        return rock.aired(p);
    }
    *known = Clear {
        at: p,
        room: 0.9 * (gap - AIRED),
    };
    p
}

/// The side view of where a quickdraw's rope is, in the air.
fn aired(rock: &Outline, draw: &mut Draw) -> [f64; 2] {
    if draw.sling == 0.0 {
        return draw.anchor;
    }
    let (at, near) = (flat(draw.at), &draw.near);
    in_air(rock, &mut draw.clear, at, || {
        // The sections that are not among those the carabiner can reach
        // are farther than this from wherever it is.
        rock.near(at, near.iter().copied())
            .map_or(BEYOND_REACH, |near| near.gap.min(BEYOND_REACH))
    })
}

/// How far the rock is from a carabiner at least, in m, if it is none of
/// the rock the carabiner can reach ([`Draw::near`]).
const BEYOND_REACH: f64 = 0.05;

/// No piece needs to know of more room around it than this, in m.
const ROOM: f64 = 0.5;

/// A bolt is on the sections of the outline that are this close to it, in m.
const ON_BOLT: f64 = 1e-5;

struct Draw {
    bolt: V3,
    /// The bolt in the side view, a hair out of the rock: where its sling
    /// starts on its way past the rock.
    anchor: [f64; 2],
    /// Length of the sling; zero pins the rope at the bolt.
    sling: f64,
    /// Where the carabiner is.
    at: V3,
    /// Corners of the rock the sling bends over.
    wraps: Vec<Bend>,
    /// The sections of the outline the carabiner can reach, and those the
    /// bolt is on.
    near: Vec<usize>,
    home: Vec<usize>,
    /// The sling when it was last looked at for rock in its way, and the
    /// carabiner when it was last looked at for rock around it.
    checked: Checked,
    clear: Clear,
    /// Where the sling's last straight piece starts, and how long it is:
    /// the bolt and the whole sling unless it bends over rock.
    hold: V3,
    reach: f64,
    /// Which point of the rope's way the carabiner is.
    place: usize,
}

/// The rope's way from the belayer to the climber.
pub(crate) struct Path {
    rock: Option<Outline>,
    draws: Vec<Draw>,
    /// The quickdraws that can move, by number.
    free: Vec<usize>,
    /// Corners the rope bends over between belayer and first carabiner, then
    /// between each carabiner and the next, last between the last carabiner
    /// and the climber.
    bends: Vec<Vec<Bend>>,
    /// Each of those pieces when it was last looked at for rock in its way.
    checked: Vec<Checked>,
    /// The belayer's end and the climber's, and each when it was last
    /// looked at for rock around it.
    ends: [V3; 2],
    clear: [Clear; 2],
    /// How far each end moved between the last two times the way was
    /// worked out, and each free carabiner with them.
    moves: [V3; 2],
    drift: Vec<V3>,
    /// How close the belayer's end can come to the first carabiner.
    keep_off: f64,

    /// Every point of the way, the two ends included.
    points: Vec<V3>,
    /// What is at every point between the ends.
    contacts: Vec<Contact>,
    /// What every span pulls with.
    pulls: Vec<f64>,
    lengths: Vec<f64>,
    /// Cosine of the angle the rope turns through at every contact.
    cosines: Vec<f64>,
    /// The direction of every span; nothing for one of no length.
    along: Vec<V3>,
    splices: Vec<Splice>,

    // Workspace.
    slope: Vec<V3>,
    diagonal: Vec<M3>,
    /// The block that ties each free carabiner to the next free one.
    coupling: Vec<Option<M3>>,
    inverse: Vec<M3>,
    step: Vec<V3>,
    was: Vec<V3>,
    /// The slopes before the solve reduced them, and where the carabiners
    /// were when the balance was begun.
    kept: Vec<V3>,
    first: Vec<V3>,
    /// The way the rope runs past each carabiner and the next, for two that
    /// touch, and past the belayer's end and the first.
    onward: Vec<Option<V3>>,
    /// For each free carabiner whose sling is stretched: the direction of
    /// the sling's last straight piece and its stretch, where the iteration
    /// began.
    taut: Vec<Option<(V3, f64)>>,
    stats: PathStats,
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/// `a + k b`.
fn add(a: V3, b: V3, k: f64) -> V3 {
    [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn norm(a: V3) -> f64 {
    dot(a, a).sqrt()
}

fn flat(p: V3) -> [f64; 2] {
    [p[0], p[1]]
}

fn apply(m: &M3, v: V3) -> V3 {
    [dot(m[0], v), dot(m[1], v), dot(m[2], v)]
}

fn times(a: &M3, b: &M3) -> M3 {
    let mut out = [[0.0; 3]; 3];
    for (i, row) in out.iter_mut().enumerate() {
        for (j, cell) in row.iter_mut().enumerate() {
            *cell = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
        }
    }
    out
}

/// Add `along * u uᵀ + across * (1 - u uᵀ)` to `m`: a stiffness along the
/// unit vector `u` and another across it.
fn stiffen(m: &mut M3, u: V3, along: f64, across: f64) {
    for i in 0..3 {
        for j in 0..3 {
            m[i][j] += (along - across) * u[i] * u[j];
        }
        m[i][i] += across;
    }
}

/// The inverse of a symmetric matrix, if it is positive definite.
fn inverse(m: &M3) -> Option<M3> {
    let c00 = m[1][1] * m[2][2] - m[1][2] * m[1][2];
    let c01 = m[0][2] * m[1][2] - m[0][1] * m[2][2];
    let c02 = m[0][1] * m[1][2] - m[0][2] * m[1][1];
    let det = m[0][0] * c00 + m[0][1] * c01 + m[0][2] * c02;
    let minor = m[0][0] * m[1][1] - m[0][1] * m[0][1];
    if !(m[0][0] > 0.0 && minor > 0.0 && det > 0.0) {
        return None;
    }
    let c11 = m[0][0] * m[2][2] - m[0][2] * m[0][2];
    let c12 = m[0][1] * m[0][2] - m[0][0] * m[1][2];
    let c22 = minor;
    let r = 1.0 / det;
    Some([
        [c00 * r, c01 * r, c02 * r],
        [c01 * r, c11 * r, c12 * r],
        [c02 * r, c12 * r, c22 * r],
    ])
}

impl Path {
    /// The rope's way past quickdraws on `bolts` with slings of the lengths
    /// `slings` (zero pins the rope at the bolt), in the order the rope
    /// runs through them, past `rock` if there is any. `keep_off` is how
    /// close the belayer's end can come to the first carabiner: closer, it
    /// pushes the carabiner ahead.
    ///
    /// Every carabiner is at its bolt until [`Path::settle`] is called: from
    /// there the rope draws each to its place in the order they are clipped
    /// in, also where two bolts are closer together than their slings are
    /// long.
    pub(crate) fn new(rock: Option<Outline>, bolts: &[V3], slings: &[f64], keep_off: f64) -> Path {
        assert_eq!(bolts.len(), slings.len());
        let draws: Vec<Draw> = bolts
            .iter()
            .zip(slings)
            .map(|(&bolt, &sling)| {
                let anchor = rock
                    .as_ref()
                    .map_or(flat(bolt), |rock| rock.aired(flat(bolt)));
                // The carabiner stays within its sling of the bolt, and the
                // rock pushes from the clearance on.
                let within = sling + CARABINER_CLEARANCE + BEYOND_REACH;
                let near = rock.as_ref().map_or_else(Vec::new, |rock| {
                    // With the sections next to them, so that every corner
                    // in reach has both its faces.
                    let close = |i: usize| {
                        let (from, to) = rock.section(i);
                        from_piece(anchor, from, to) <= within
                    };
                    let count = rock.sections();
                    (0..count)
                        .filter(|&i| {
                            close(i) || (i > 0 && close(i - 1)) || (i + 1 < count && close(i + 1))
                        })
                        .collect()
                });
                let home = rock.as_ref().map_or_else(Vec::new, |rock| {
                    (0..rock.sections())
                        .filter(|&i| {
                            let (from, to) = rock.section(i);
                            from_piece(anchor, from, to) < ON_BOLT
                        })
                        .collect()
                });
                Draw {
                    bolt,
                    anchor,
                    sling,
                    at: [anchor[0], anchor[1], bolt[2]],
                    wraps: Vec::new(),
                    near,
                    home,
                    checked: Checked::default(),
                    clear: Clear::default(),
                    hold: bolt,
                    reach: sling,
                    place: 0,
                }
            })
            .collect();
        let free: Vec<usize> = (0..draws.len()).filter(|&i| draws[i].sling > 0.0).collect();
        let n = free.len();
        let mut path = Path {
            rock,
            bends: vec![Vec::new(); draws.len() + 1],
            checked: vec![Checked::default(); draws.len() + 1],
            draws,
            free,
            ends: [[0.0; 3]; 2],
            clear: [Clear::default(); 2],
            moves: [[0.0; 3]; 2],
            drift: vec![[0.0; 3]; n],
            keep_off,
            points: Vec::new(),
            contacts: Vec::new(),
            pulls: Vec::new(),
            lengths: Vec::new(),
            cosines: Vec::new(),
            along: Vec::new(),
            splices: Vec::new(),
            slope: vec![[0.0; 3]; n],
            diagonal: vec![[[0.0; 3]; 3]; n],
            coupling: vec![None; n],
            inverse: vec![[[0.0; 3]; 3]; n],
            step: vec![[0.0; 3]; n],
            was: vec![[0.0; 3]; n],
            kept: vec![[0.0; 3]; n],
            first: vec![[0.0; 3]; n],
            onward: Vec::new(),
            taut: vec![None; n],
            stats: PathStats::default(),
        };
        path.pulls = vec![SLACK_PULL; path.draws.len() + 1];
        path
    }

    /// Work out the rope's way with its ends at `belayer` and `climber`.
    ///
    /// `tensions` is the tension in every span as the spans were after the
    /// last call, or empty for a rope that pulls the same all along.
    /// Returns whether the carabiners were found to tolerance.
    pub(crate) fn settle(&mut self, belayer: V3, climber: V3, tensions: &[f64]) -> bool {
        // Ends that move on as they did the time before take the carabiners
        // on as they went then, nearly: the search starts from there. (In a
        // fall every step is such a one; a search for the moment the rope
        // comes taut goes back and forth, and starts from where it is.)
        let moves = [sub(belayer, self.ends[0]), sub(climber, self.ends[1])];
        let alike = |now: V3, before: V3| norm(sub(now, before)) <= 0.25 * norm(before);
        let farthest = norm(moves[0]).max(norm(moves[1]));
        let onward = alike(moves[0], self.moves[0]) && alike(moves[1], self.moves[1]);
        for (f, &i) in self.free.iter().enumerate() {
            let at = self.draws[i].at;
            // Not one that went farther than the ends could have taken it:
            // that was a bend that came or went.
            if onward && norm(self.drift[f]) <= 4.0 * farthest {
                self.draws[i].at = [
                    at[0] + self.drift[f][0],
                    at[1] + self.drift[f][1],
                    at[2] + self.drift[f][2],
                ];
            }
            self.drift[f] = at;
        }
        self.moves = moves;
        self.ends = [belayer, climber];
        if tensions.len() == self.pulls.len() {
            for (pull, tension) in self.pulls.iter_mut().zip(tensions) {
                *pull = tension.max(0.0) + SLACK_PULL;
            }
        } else {
            debug_assert!(tensions.is_empty());
            self.pulls.fill(SLACK_PULL);
        }
        self.stats.settles += 1;
        let mut settled = true;
        for round in 0..ROUNDS {
            let changed = self.tighten();
            self.lay();
            if round > 0 && !changed {
                break;
            }
            let (found, moved) = self.balance();
            settled = found;
            if moved == 0.0 || (round > 0 && moved < TRUSTED) {
                // Nothing moved, or by so little that the bends before and
                // after are the same to the rope: one of them has no angle.
                break;
            }
            if round + 1 == ROUNDS {
                // The bends are those of the carabiners before their last
                // move.
                settled = false;
                self.lay();
            }
        }
        if !settled {
            self.stats.unsettled += 1;
        }
        for (f, &i) in self.free.iter().enumerate() {
            self.drift[f] = sub(self.draws[i].at, self.drift[f]);
        }
        self.measure();
        settled
    }

    /// Put the bends of rope and slings right for where everything is.
    /// Returns whether any changed.
    fn tighten(&mut self) -> bool {
        let Some(rock) = &self.rock else {
            return false;
        };
        let n = self.draws.len();
        let mut changed = false;
        // The slings first: one that would have to be longer than it is to
        // reach its carabiner past the rock takes the carabiner back.
        for draw in &mut self.draws {
            if draw.sling == 0.0 {
                continue;
            }
            let to = aired(rock, draw);
            // A straight sling whose carabiner has not moved as far as the
            // sling was from the rock is still straight. The rock its bolt
            // is on is not counted: the sling starts there, and leaves it
            // for as long as the carabiner is on the air's side of it.
            let straight = draw.wraps.is_empty()
                && draw.checked.clears(draw.anchor, to)
                && draw.home.iter().all(|&h| rock.on_air_side(h, to));
            if !straight {
                changed |= rock.tighten(draw.anchor, to, &mut draw.wraps, |_| {});
                draw.checked.room = 0.0;
                if draw.wraps.is_empty() {
                    let home = &draw.home;
                    draw.checked = Checked {
                        from: draw.anchor,
                        to,
                        room: rock.room(draw.anchor, to, ROOM, |i| home.contains(&i)),
                    };
                }
            }
            if rock.length(draw.anchor, to, &draw.wraps) > draw.sling + OVERREACH {
                // Along the sling's way as far as the sling goes.
                let mut left = draw.sling;
                let mut from = draw.anchor;
                let mut kept = draw.wraps.len();
                let mut end = to;
                for (k, bend) in draw.wraps.iter().enumerate() {
                    let at = rock.at(bend);
                    let piece = hyp(at[0] - from[0], at[1] - from[1]);
                    if left <= piece {
                        (kept, end) = (k, at);
                        break;
                    }
                    left -= piece;
                    from = at;
                }
                let piece = hyp(end[0] - from[0], end[1] - from[1]);
                let share = if piece > 0.0 {
                    (left / piece).min(1.0)
                } else {
                    0.0
                };
                draw.wraps.truncate(kept);
                draw.checked.room = 0.0;
                draw.clear.room = 0.0;
                draw.at = [
                    from[0] + share * (end[0] - from[0]),
                    from[1] + share * (end[1] - from[1]),
                    draw.at[2],
                ];
                changed = true;
            }
        }
        let mut base = 0;
        let end = |known: &mut Clear, p: V3| {
            let p = flat(p);
            in_air(rock, known, p, || rock.nearest(p).gap)
        };
        let mut from = end(&mut self.clear[0], self.ends[0]);
        for s in 0..=n {
            let to = if s < n {
                aired(rock, &mut self.draws[s])
            } else {
                end(&mut self.clear[1], self.ends[1])
            };
            // A piece whose ends have not moved as far as it was from the
            // rock is still in the air all the way. One that bends over
            // rock touches it there, which is not counted: its strands
            // leave the first and the last of its bends through the air,
            // and it keeps its bends while it turns around the rock at each.
            let bends = &self.bends[s];
            let still = self.checked[s].clears(from, to)
                && match (bends.first(), bends.last()) {
                    (Some(&first), Some(&last)) => {
                        rock.leaves_in_air(first, from)
                            && rock.leaves_in_air(last, to)
                            && rock.lifts(from, to, bends).is_none()
                    }
                    _ => true,
                };
            if still {
                base += bends.len() + 1;
                from = to;
                continue;
            }
            let (pulls, splices) = (&mut self.pulls, &mut self.splices);
            changed |= rock.tighten(from, to, &mut self.bends[s], |change| match change {
                Change::Laid { at, fraction } => {
                    let span = base + at;
                    pulls.insert(span, pulls[span]);
                    splices.push(Splice::Split { span, fraction });
                }
                Change::Lifted { at } => {
                    let contact = base + at + 1;
                    pulls[contact - 1] = 0.5 * (pulls[contact - 1] + pulls[contact]);
                    pulls.remove(contact);
                    splices.push(Splice::Join { contact });
                }
            });
            let bends = &self.bends[s];
            let room = match (bends.first(), bends.last()) {
                (Some(&first), Some(&last)) => {
                    let beside = |bend: Bend| move |i: usize| i + 1 == bend || i == bend;
                    rock.room(from, rock.at(&first), ROOM, beside(first))
                        .min(rock.room(rock.at(&last), to, ROOM, beside(last)))
                }
                _ => rock.room(from, to, ROOM, |_| false),
            };
            self.checked[s] = Checked { from, to, room };
            base += self.bends[s].len() + 1;
            from = to;
        }
        changed
    }

    /// Lay out the points of the rope's way and what holds it at each, and
    /// where every sling's last straight piece starts.
    fn lay(&mut self) {
        let n = self.draws.len();
        self.points.clear();
        self.contacts.clear();
        self.points.push(self.ends[0]);
        for s in 0..=n {
            let from = *self.points.last().expect("the belayer's end");
            let to = if s < n {
                self.draws[s].at
            } else {
                self.ends[1]
            };
            if let (Some(rock), false) = (&self.rock, self.bends[s].is_empty()) {
                // The rope crosses each corner at the height sideways that a
                // straight line from end to end would.
                let bends = &self.bends[s];
                let whole = rock.length(flat(from), flat(to), bends);
                let mut run = 0.0;
                let mut last = flat(from);
                for bend in bends {
                    let at = rock.at(bend);
                    run += hyp(at[0] - last[0], at[1] - last[1]);
                    last = at;
                    let z = from[2] + (to[2] - from[2]) * run / whole;
                    self.points.push([at[0], at[1], z]);
                    self.contacts.push(Contact::Rock(*bend));
                }
            }
            if s < n {
                self.draws[s].place = self.points.len();
                self.contacts.push(Contact::Carabiner(s));
            }
            self.points.push(to);
        }
        debug_assert_eq!(self.pulls.len() + 1, self.points.len());
        if let Some(rock) = &self.rock {
            for draw in &mut self.draws {
                match draw.wraps.last() {
                    Some(last) => {
                        let at = rock.at(last);
                        let used =
                            rock.length(draw.anchor, at, &draw.wraps[..draw.wraps.len() - 1]);
                        draw.hold = [at[0], at[1], draw.bolt[2]];
                        draw.reach = (draw.sling - used).max(1e-6);
                    }
                    None => {
                        draw.hold = draw.bolt;
                        draw.reach = draw.sling;
                    }
                }
            }
        }
    }

    /// Whether quickdraws `i` and `i + 1` are neighbours on the rope with no
    /// rock between them.
    fn neighbours(&self, i: usize) -> bool {
        i + 1 < self.draws.len() && self.draws[i + 1].place == self.draws[i].place + 1
    }

    /// Which way things on the rope that touch are kept apart: entry `i + 1`
    /// is for carabiners `i` and `i + 1`, entry 0 for the belayer's end and
    /// the first carabiner, and the last entry for the last carabiner and
    /// the climber's end. `None` for two that are not within [`IN_REACH`] of
    /// touching.
    ///
    /// They are kept apart along the line from one to the other as it is
    /// now, and that direction is fixed for one iteration of the balance,
    /// which keeps each iteration a question with one answer. Whether they
    /// touch is asked anew at every place the iteration tries. Two at the
    /// same place are kept apart the way their bolts are.
    fn look_onward(&mut self) {
        let n = self.draws.len();
        self.onward.clear();
        self.onward.resize(n + 1, None);
        if n == 0 {
            return;
        }
        let toward = |from: V3, to: V3| {
            let way = sub(to, from);
            let r = norm(way);
            (r > 1e-9).then(|| [way[0] / r, way[1] / r, way[2] / r])
        };
        let (first, last) = (&self.draws[0], &self.draws[n - 1]);
        if first.place == 1
            && first.sling > 0.0
            && norm(sub(first.at, self.ends[0])) < self.keep_off + IN_REACH
        {
            self.onward[0] = toward(self.ends[0], first.at).or(Some([0.0, 1.0, 0.0]));
        }
        if last.place + 2 == self.points.len()
            && last.sling > 0.0
            && norm(sub(self.ends[1], last.at)) < KNOT + IN_REACH
        {
            self.onward[n] = toward(last.at, self.ends[1]).or(Some([0.0, -1.0, 0.0]));
        }
        for i in 0..n - 1 {
            let (a, b) = (&self.draws[i], &self.draws[i + 1]);
            if self.neighbours(i)
                && (a.sling > 0.0 || b.sling > 0.0)
                && norm(sub(b.at, a.at)) < TOUCH + IN_REACH
            {
                self.onward[i + 1] = toward(a.at, b.at)
                    .or(toward(a.bolt, b.bolt))
                    .or(Some([0.0, 1.0, 0.0]));
            }
        }
    }

    /// If carabiners `i` and `i + 1` touch: the direction they are kept
    /// apart along, and how far the second is along it from the first.
    fn to_next(&self, i: usize) -> Option<(V3, f64)> {
        if i + 1 >= self.draws.len() {
            return None;
        }
        let way = (*self.onward.get(i + 1)?)?;
        Some((way, dot(sub(self.draws[i + 1].at, self.draws[i].at), way)))
    }

    /// If the first carabiner is closer to the belayer's end than it can
    /// be: the direction it is pushed, and by how much it is too close.
    fn short_of_belayer(&self) -> Option<(V3, f64)> {
        let way = (*self.onward.first()?)?;
        let ahead = dot(sub(self.draws[0].at, self.ends[0]), way);
        (ahead < self.keep_off).then_some((way, self.keep_off - ahead))
    }

    /// If the last carabiner is closer to the climber's end than it can be:
    /// the direction from it to there, and by how much it is too close.
    fn short_of_climber(&self) -> Option<(V3, f64)> {
        let n = self.draws.len();
        let way = (*self.onward.get(n).filter(|_| n > 0)?)?;
        let ahead = dot(sub(self.ends[1], self.draws[n - 1].at), way);
        (ahead < KNOT).then_some((way, KNOT - ahead))
    }

    /// What the carabiners' places cost: tension times length of the rope,
    /// the stretch of the slings, what presses on rock and on each other,
    /// and weight times height.
    fn cost(&self) -> f64 {
        let mut cost = 0.0;
        for (j, pull) in self.pulls.iter().enumerate() {
            cost += pull * norm(sub(self.points[j + 1], self.points[j]));
        }
        for (i, draw) in self.draws.iter().enumerate() {
            if draw.sling > 0.0 {
                let stretch = norm(sub(draw.at, draw.hold)) - draw.reach;
                if stretch > 0.0 {
                    cost += 0.5 * SLING_STIFFNESS * stretch * stretch;
                }
                cost += DRAW_WEIGHT * draw.at[1];
                if let Some(rock) = &self.rock {
                    rock.pushes(
                        flat(draw.at),
                        draw.near.iter().copied(),
                        CARABINER_CLEARANCE,
                        |short, _| cost += 0.5 * ROCK_STIFFNESS * short * short,
                    );
                }
            }
            if let Some((_, apart)) = self.to_next(i) {
                if apart < TOUCH {
                    cost += 0.5 * PUSH_STIFFNESS * (TOUCH - apart) * (TOUCH - apart);
                }
            }
        }
        if let Some(short) = self.short_of_belayer() {
            cost += 0.5 * BELAYER_PUSH * short.1 * short.1;
        }
        if let Some(short) = self.short_of_climber() {
            cost += 0.5 * PUSH_STIFFNESS * short.1 * short.1;
        }
        cost
    }

    /// Slope and curvature of [`Path::cost`] with the places of the free
    /// carabiners.
    fn weigh(&mut self) {
        for f in 0..self.free.len() {
            let i = self.free[f];
            let draw = &self.draws[i];
            let at = draw.at;
            let mut slope = [0.0, DRAW_WEIGHT, 0.0];
            let mut curve = [[0.0; 3]; 3];
            let mut tie = None;
            for (d, row) in curve.iter_mut().enumerate() {
                row[d] = DAMPING;
            }
            // The two strands of rope.
            for (other, span) in [
                (draw.place - 1, draw.place - 1),
                (draw.place + 1, draw.place),
            ] {
                let apart = sub(at, self.points[other]);
                let r = norm(apart);
                if r > 1e-12 {
                    let u = [apart[0] / r, apart[1] / r, apart[2] / r];
                    let pull = self.pulls[span];
                    for d in 0..3 {
                        slope[d] += pull * u[d];
                    }
                    stiffen(&mut curve, u, 0.0, pull / r);
                    if other > draw.place && self.neighbours(i) && self.draws[i + 1].sling > 0.0 {
                        let mut block = [[0.0; 3]; 3];
                        stiffen(&mut block, u, 0.0, -pull / r);
                        tie = Some(block);
                    }
                }
            }
            // The sling, once it is stretched.
            let apart = sub(at, draw.hold);
            let r = norm(apart);
            let stretch = r - draw.reach;
            let mut taut = None;
            if stretch > 0.0 && r > 1e-12 {
                let u = [apart[0] / r, apart[1] / r, apart[2] / r];
                taut = Some((u, stretch));
                for d in 0..3 {
                    slope[d] += SLING_STIFFNESS * stretch * u[d];
                }
                stiffen(
                    &mut curve,
                    u,
                    SLING_STIFFNESS,
                    SLING_STIFFNESS * stretch / r,
                );
            }
            // The rock.
            if let Some(rock) = &self.rock {
                rock.pushes(
                    flat(at),
                    draw.near.iter().copied(),
                    CARABINER_CLEARANCE,
                    |short, out| {
                        let out = [out[0], out[1], 0.0];
                        for d in 0..3 {
                            slope[d] -= ROCK_STIFFNESS * short * out[d];
                        }
                        stiffen(&mut curve, out, ROCK_STIFFNESS, 0.0);
                    },
                );
            }
            // The carabiners next to it.
            if let Some((u, r)) = self.to_next(i) {
                if r < TOUCH {
                    for d in 0..3 {
                        slope[d] += PUSH_STIFFNESS * (TOUCH - r) * u[d];
                    }
                    stiffen(&mut curve, u, PUSH_STIFFNESS, 0.0);
                    if self.draws[i + 1].sling > 0.0 {
                        let block = tie.get_or_insert([[0.0; 3]; 3]);
                        stiffen(block, u, -PUSH_STIFFNESS, 0.0);
                    }
                }
            }
            if let Some((u, r)) = i.checked_sub(1).and_then(|below| self.to_next(below)) {
                if r < TOUCH {
                    for d in 0..3 {
                        slope[d] -= PUSH_STIFFNESS * (TOUCH - r) * u[d];
                    }
                    stiffen(&mut curve, u, PUSH_STIFFNESS, 0.0);
                }
            }
            if i == 0 {
                if let Some((u, short)) = self.short_of_belayer() {
                    for d in 0..3 {
                        slope[d] -= BELAYER_PUSH * short * u[d];
                    }
                    stiffen(&mut curve, u, BELAYER_PUSH, 0.0);
                }
            }
            if i + 1 == self.draws.len() {
                if let Some((u, short)) = self.short_of_climber() {
                    for d in 0..3 {
                        slope[d] += PUSH_STIFFNESS * short * u[d];
                    }
                    stiffen(&mut curve, u, PUSH_STIFFNESS, 0.0);
                }
            }
            self.slope[f] = slope;
            self.diagonal[f] = curve;
            self.coupling[f] = tie;
            self.taut[f] = taut;
        }
    }

    /// Newton's step for the free carabiners from slope and curvature, into
    /// `self.step`. Returns false if rounding has left the curvature without
    /// an inverse.
    fn newton_step(&mut self, damping: f64) -> bool {
        let n = self.free.len();
        // Down the chain: each block less what the one before takes of it.
        for f in 0..n {
            let mut block = self.diagonal[f];
            for (d, row) in block.iter_mut().enumerate() {
                row[d] += damping;
            }
            let mut slope = self.kept[f];
            if f > 0 {
                if let Some(tie) = self.coupling[f - 1] {
                    // The tie is symmetric, as every block here is.
                    let through = times(&tie, &self.inverse[f - 1]);
                    let taken = times(&through, &tie);
                    let carried = apply(&through, self.slope[f - 1]);
                    // (`self.slope` holds the reduced slopes of the blocks
                    // before, `self.kept` the slopes as they were.)
                    for i in 0..3 {
                        for j in 0..3 {
                            block[i][j] -= taken[i][j];
                        }
                        slope[i] -= carried[i];
                    }
                }
            }
            let Some(inv) = inverse(&block) else {
                return false;
            };
            self.inverse[f] = inv;
            self.slope[f] = slope;
        }
        // And back up.
        for f in (0..n).rev() {
            let mut rhs = [-self.slope[f][0], -self.slope[f][1], -self.slope[f][2]];
            if f + 1 < n {
                if let Some(tie) = self.coupling[f] {
                    let pulled = apply(&tie, self.step[f + 1]);
                    for d in 0..3 {
                        rhs[d] -= pulled[d];
                    }
                }
            }
            self.step[f] = apply(&self.inverse[f], rhs);
        }
        true
    }

    /// How much of the step can be taken before a sling that is slack comes
    /// taut or two things that are apart touch: at most all of it, and a
    /// hair more than brings the first of them about.
    ///
    /// The step is worked out for the slings that are taut and the things
    /// that touch where it starts, and knows nothing of the others. Taken
    /// whole it would run far past the first of them, the cost would say no,
    /// and the search would back off to just short of it, time after time.
    /// Stopped a hair inside, the next step knows of it.
    fn until_first_touch(&self) -> f64 {
        const INSIDE: f64 = 1e-5;
        let n = self.draws.len();
        let mut fraction = 1.0_f64;
        // Whatever closes a gap of `room` at `rate` per whole step.
        let mut closes = |room: f64, rate: f64| {
            if room >= 0.0 && rate > 0.0 && room + INSIDE < rate * fraction {
                fraction = (room + INSIDE) / rate;
            }
        };
        let step_of = |i: usize| {
            self.free
                .binary_search(&i)
                .map_or([0.0; 3], |f| self.step[f])
        };
        for (f, &i) in self.free.iter().enumerate() {
            let draw = &self.draws[i];
            let from_hold = sub(draw.at, draw.hold);
            let r = norm(from_hold);
            if r > 1e-12 {
                closes(draw.reach - r, dot(from_hold, self.step[f]) / r);
            }
        }
        if let Some(way) = self.onward.first().copied().flatten() {
            let apart = dot(sub(self.draws[0].at, self.ends[0]), way);
            closes(apart - self.keep_off, -dot(step_of(0), way));
        }
        if let Some(way) = self.onward.get(n).copied().flatten().filter(|_| n > 0) {
            let apart = dot(sub(self.ends[1], self.draws[n - 1].at), way);
            closes(apart - KNOT, dot(step_of(n - 1), way));
        }
        for i in 0..n.saturating_sub(1) {
            if let Some((way, apart)) = self.to_next(i) {
                let closing = dot(sub(step_of(i), step_of(i + 1)), way);
                closes(apart - TOUCH, closing);
            }
        }
        fraction
    }

    /// Move the free carabiners to `was + fraction * step`.
    ///
    /// One on a stretched sling moves around the end of the sling, not
    /// straight: it goes in the direction the step takes it, as far from the
    /// sling's hold as the step meant it to be. A straight step along a taut
    /// sling's sphere would leave the sphere, which the stiff sling answers
    /// with a cost that hides whatever the step gained, so that only tiny
    /// steps would pass.
    fn move_to(&mut self, fraction: f64) {
        for f in 0..self.free.len() {
            let draw = &mut self.draws[self.free[f]];
            for d in 0..3 {
                draw.at[d] = self.was[f][d] + fraction * self.step[f][d];
            }
            if let Some((along, stretch)) = self.taut[f] {
                let meant = stretch + fraction * dot(along, self.step[f]);
                let from_hold = sub(draw.at, draw.hold);
                let r = norm(from_hold);
                if meant > 0.0 && r > 1e-12 {
                    let scale = (draw.reach + meant) / r;
                    for d in 0..3 {
                        draw.at[d] = draw.hold[d] + scale * from_hold[d];
                    }
                }
            }
            self.points[draw.place] = draw.at;
        }
    }

    /// Find where the pulls on every free carabiner balance, with the bends
    /// as they are. Returns whether it was found, and how far the carabiner
    /// that moved most has moved.
    fn balance(&mut self) -> (bool, f64) {
        let n = self.free.len();
        if n == 0 {
            return (true, 0.0);
        }
        for f in 0..n {
            self.first[f] = self.draws[self.free[f]].at;
        }
        let moved = |path: &Path| {
            path.free
                .iter()
                .zip(&path.first)
                .map(|(&i, &s)| norm(sub(path.draws[i].at, s)))
                .fold(0.0, f64::max)
        };
        let mut trusted = 0;
        for _ in 0..ITERATIONS {
            self.stats.iterations += 1;
            self.look_onward();
            self.weigh();
            // The slope along the step, before the solve changes the slopes.
            self.kept.copy_from_slice(&self.slope);
            // Rounding can leave the curvature without an inverse: more
            // damping gives it one, and a shorter step.
            let mut damping = 0.0;
            while !self.newton_step(damping) {
                damping = (damping * 1e3).max(1.0);
                if damping > 1e12 {
                    return (false, moved(self));
                }
            }
            let mut longest = self.step.iter().map(|&s| norm(s)).fold(0.0, f64::max);
            if !longest.is_finite() {
                return (false, moved(self));
            }
            if longest > LONGEST_MOVE {
                let scale = LONGEST_MOVE / longest;
                for step in &mut self.step {
                    for d in step.iter_mut() {
                        *d *= scale;
                    }
                }
                longest = LONGEST_MOVE;
            }
            for f in 0..n {
                self.was[f] = self.draws[self.free[f]].at;
            }
            if longest < TRUSTED && damping == 0.0 {
                // So close that the cost cannot tell the places apart: the
                // step is taken as it is, and the next is shorter by far.
                self.move_to(1.0);
                trusted += 1;
                // Where two things just touch, the steps can go on changing
                // their minds about it, each as short as the last.
                if longest < SETTLED || (trusted > PATIENCE && longest < 10.0 * SETTLED) {
                    return (true, moved(self));
                }
                continue;
            }
            let down: f64 = self
                .kept
                .iter()
                .zip(&self.step)
                .map(|(&g, &s)| dot(g, s))
                .sum();
            let before = self.cost();
            let mut fraction = self.until_first_touch();
            loop {
                self.move_to(fraction);
                if self.cost() <= before + 1e-4 * fraction * down {
                    break;
                }
                fraction *= 0.5;
                if fraction * longest < 1e-4 * TRUSTED {
                    // No way down that the cost can see: as good as there.
                    self.move_to(0.0);
                    // Rounding hides the last of the way down from the
                    // cost, never more than this.
                    return (longest < 10.0 * TRUSTED, moved(self));
                }
            }
        }
        (false, moved(self))
    }

    /// Length of every span and the turn at every contact.
    fn measure(&mut self) {
        let spans = self.points.len() - 1;
        self.lengths.clear();
        self.cosines.clear();
        self.along.clear();
        let mut short = false;
        for j in 0..spans {
            let piece = sub(self.points[j + 1], self.points[j]);
            let length = norm(piece);
            self.lengths.push(length);
            // A span of no length has no direction.
            self.along.push(if length > 1e-12 {
                [piece[0] / length, piece[1] / length, piece[2] / length]
            } else {
                [0.0; 3]
            });
            short |= length < BEND_SPAN;
        }
        if !short {
            for j in 1..spans {
                self.cosines
                    .push(dot(self.along[j - 1], self.along[j]).clamp(-1.0, 1.0));
            }
            return;
        }
        // The direction of the rope on either side of each contact: that of
        // the span, or around a short span's middle ([`BEND_SPAN`]).
        let mut before = self.direction(0);
        for j in 1..spans {
            let after = self.direction(j);
            self.cosines.push(match (before, after) {
                (Some(a), Some(b)) => dot(a, b).clamp(-1.0, 1.0),
                _ => 1.0,
            });
            // The rope turns from the last direction there was.
            before = after.or(before);
        }
    }

    /// The direction of the rope at the middle of span `j`, over
    /// [`BEND_SPAN`] of its way; `None` if it has none there.
    fn direction(&self, j: usize) -> Option<V3> {
        let length = self.lengths[j];
        if length >= BEND_SPAN {
            return Some(self.along[j]);
        }
        let reach = 0.5 * (BEND_SPAN - length);
        let mut sum = add([0.0; 3], self.along[j], length);
        let (mut left, mut k) = (reach, j);
        while left > 0.0 && k > 0 {
            k -= 1;
            let part = self.lengths[k].min(left);
            sum = add(sum, self.along[k], part);
            left -= part;
        }
        (left, k) = (reach, j);
        while left > 0.0 && k + 1 < self.lengths.len() {
            k += 1;
            let part = self.lengths[k].min(left);
            sum = add(sum, self.along[k], part);
            left -= part;
        }
        let size = norm(sum);
        (size > 1e-12).then(|| add([0.0; 3], sum, 1.0 / size))
    }

    /// How many spans the rope has.
    pub(crate) fn spans(&self) -> usize {
        self.lengths.len()
    }

    /// Length of every span, from the belayer's.
    pub(crate) fn lengths(&self) -> &[f64] {
        &self.lengths
    }

    /// What holds the rope between spans `j` and `j + 1`, for every `j`.
    pub(crate) fn contacts(&self) -> &[Contact] {
        &self.contacts
    }

    /// Cosine of the angle the rope turns through at every contact.
    pub(crate) fn cosines(&self) -> &[f64] {
        &self.cosines
    }

    /// Every point of the rope's way, from the belayer's end to the
    /// climber's.
    pub(crate) fn points(&self) -> &[V3] {
        &self.points
    }

    /// Where the carabiner of quickdraw `i` is.
    pub(crate) fn carabiner(&self, i: usize) -> V3 {
        self.draws[i].at
    }

    /// Which point of the rope's way the carabiner of quickdraw `i` is.
    pub(crate) fn place(&self, i: usize) -> usize {
        self.draws[i].place
    }

    /// How far the sling of quickdraw `i` is stretched past its length, in
    /// m: nothing for one that hangs slack. What its bolt holds grows with
    /// it.
    pub(crate) fn sling_stretch(&self, i: usize) -> f64 {
        let draw = &self.draws[i];
        (norm(sub(draw.at, draw.hold)) - draw.reach).max(0.0)
    }

    /// Whether the carabiners of quickdraws `i` and `i + 1` press on each
    /// other: the rope has pushed one along itself into the other.
    pub(crate) fn pressed_together(&self, i: usize) -> bool {
        self.to_next(i).is_some_and(|(_, apart)| apart < TOUCH)
    }

    /// How far the climber's end can move from where it is with no rock
    /// coming into the way between it and the point the rope runs to it
    /// from, and the length of the sling that point hangs on (zero if it is
    /// no carabiner on a sling). The first is zero where the rope bends over
    /// rock on its way to the climber, and where nothing is known.
    pub(crate) fn last_stays(&self) -> (f64, f64) {
        let last = self.draws.len();
        let swing = match self.contacts.last() {
            Some(&Contact::Carabiner(i)) => self.draws[i].sling,
            _ => 0.0,
        };
        if self.rock.is_none() {
            return (f64::INFINITY, swing);
        }
        if !self.bends[last].is_empty() {
            return (0.0, swing);
        }
        // What was left around the piece when it was last looked at, less
        // how far its ends have moved since.
        let checked = &self.checked[last];
        let from = flat(self.points[self.points.len() - 2]);
        let to = flat(self.ends[1]);
        let moved = hyp(from[0] - checked.from[0], from[1] - checked.from[1])
            .max(hyp(to[0] - checked.to[0], to[1] - checked.to[1]));
        ((0.9 * checked.room - moved).max(0.0), swing)
    }

    /// The rock's outline, if there is one.
    pub(crate) fn outline(&self) -> Option<&Outline> {
        self.rock.as_ref()
    }

    /// What has happened to the spans since this was last asked, in order.
    pub(crate) fn take_splices(&mut self, into: &mut Vec<Splice>) {
        into.clear();
        into.append(&mut self.splices);
    }

    /// How long the shortest way through the air from `a` to `b` is, past
    /// the rock if there is any.
    pub(crate) fn way_between(&self, a: V3, b: V3) -> f64 {
        let Some(rock) = &self.rock else {
            return norm(sub(b, a));
        };
        let (from, to) = (rock.aired(flat(a)), rock.aired(flat(b)));
        let mut bends = Vec::new();
        rock.tighten(from, to, &mut bends, |_| {});
        hyp(rock.length(from, to, &bends), b[2] - a[2])
    }

    /// How the search for the carabiners has gone so far.
    pub(crate) fn stats(&self) -> PathStats {
        self.stats
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::taut::tests::{random_wall, Random};

    fn unit(v: V3) -> V3 {
        let r = norm(v);
        [v[0] / r, v[1] / r, v[2] / r]
    }

    /// The pulls on quickdraw `i`'s carabiner that are not its sling's,
    /// added up: the two strands, its weight, and the rock if `rock`.
    fn pull_on(path: &Path, i: usize) -> V3 {
        let draw = &path.draws[i];
        let mut sum = [0.0, -DRAW_WEIGHT, 0.0];
        for (other, span) in [
            (draw.place - 1, draw.place - 1),
            (draw.place + 1, draw.place),
        ] {
            let u = unit(sub(path.points[other], draw.at));
            for d in 0..3 {
                sum[d] += path.pulls[span] * u[d];
            }
        }
        sum
    }

    #[test]
    fn a_sling_points_along_the_sum_of_the_pulls_on_its_carabiner() {
        let (belayer, climber) = ([1.5, 1.0, 0.0], [0.6, 3.0, 0.4]);
        let mut path = Path::new(None, &[[0.0, 5.0, 0.0]], &[0.25], 0.0);
        // The same pull both sides, then twice the pull on the climber's.
        for tensions in [vec![], vec![1000.0, 2000.0]] {
            assert!(path.settle(belayer, climber, &tensions));
            let draw = &path.draws[0];
            let sling = sub(draw.at, draw.bolt);
            // Stretched, by the pull over the stiffness.
            let pull = pull_on(&path, 0);
            let stretch = norm(sling) - 0.25;
            assert!(
                (stretch - norm(pull) / SLING_STIFFNESS).abs() < 1e-9,
                "{stretch}"
            );
            let (along, pulled) = (unit(sling), unit(pull));
            for d in 0..3 {
                assert!((along[d] - pulled[d]).abs() < 1e-6, "{along:?} {pulled:?}");
            }
        }
        // Two spans, one turn.
        assert_eq!(path.spans(), 2);
        assert_eq!(path.contacts(), &[Contact::Carabiner(0)]);
        let lengths = path.lengths();
        let c = path.carabiner(0);
        assert!((lengths[0] - norm(sub(c, belayer))).abs() < 1e-12);
        assert!((lengths[1] - norm(sub(c, climber))).abs() < 1e-12);
    }

    #[test]
    fn a_carabiner_on_a_slack_sling_rides_on_the_rope() {
        // The rope runs straight past the bolt, well within the sling's reach.
        let (belayer, climber) = ([1.0, 1.0, 0.0], [1.0, 9.0, 0.0]);
        let mut path = Path::new(None, &[[0.6, 5.0, 0.0]], &[0.8], 0.0);
        assert!(path.settle(belayer, climber, &[5000.0, 5000.0]));
        let c = path.carabiner(0);
        // On the rope, and slid down it as far as the sling lets it.
        assert!((c[0] - 1.0).abs() < 1e-3, "{c:?}");
        assert!(c[1] < 5.0);
        let sling = norm(sub(c, [0.6, 5.0, 0.0]));
        assert!((sling - 0.8).abs() < 1e-4, "{sling}");
        // The rope is as long as without the quickdraw.
        assert!((path.lengths().iter().sum::<f64>() - 8.0).abs() < 1e-6);
        assert!(path.cosines()[0] > 1.0 - 1e-6);
    }

    #[test]
    fn carabiners_that_touch_push_each_other_along_the_rope() {
        // Two quickdraws on slack slings on a straight rope. The lower
        // slides down the rope until its sling holds it. The upper has the
        // longer sling and would slide past, but comes to rest on the lower.
        let bolts = [[0.6, 5.0, 0.0], [0.6, 5.05, 0.0]];
        let (belayer, climber) = ([1.0, 1.0, 0.0], [1.0, 9.0, 0.0]);
        let mut path = Path::new(None, &bolts, &[0.8, 1.2], 0.0);
        assert!(path.settle(belayer, climber, &[5000.0; 3]));
        let (lower, upper) = (path.carabiner(0), path.carabiner(1));
        assert!((norm(sub(lower, bolts[0])) - 0.8).abs() < 1e-4);
        assert!(norm(sub(upper, bolts[1])) < 1.2 - 0.05);
        let apart = norm(sub(upper, lower));
        assert!(apart > TOUCH - 1e-4 && apart < TOUCH + 1e-6, "{apart}");
        assert!(upper[1] > lower[1]);
        // Alone, the upper one slides down as far as its own sling lets it.
        let mut alone = Path::new(None, &bolts[1..], &[1.2], 0.0);
        assert!(alone.settle(belayer, climber, &[5000.0; 2]));
        assert!(alone.carabiner(0)[1] < lower[1] - 0.2);
    }

    #[test]
    fn points_in_a_bunch_turn_the_rope_once_between_them() {
        // The rope comes level along a roof, runs over three points within
        // centimetres of each other at its lip (the lip, a carabiner that
        // lies on the rock there, one pushed against that), and goes down
        // to the climber. The way between the three points wherever they
        // happen to lie: it does not count as bends of its own.
        let mut path = Path::new(None, &[[0.0; 3]; 3], &[0.5; 3], 0.0);
        let bunch = [
            [3.703, 34.081, 0.0],
            [3.728, 34.086, 0.0],
            [3.737, 34.09, 0.0],
        ];
        let (from, to) = ([1.33, 34.143, 0.0], [3.888, 33.568, 0.0]);
        path.points = vec![from, bunch[0], bunch[1], bunch[2], to];
        path.measure();
        let turn = |a: V3, b: V3| dot(unit(a), unit(b)).clamp(-1.0, 1.0).acos();
        let whole = turn(sub(bunch[0], from), sub(to, bunch[2]));
        let told: f64 = path.cosines().iter().map(|c| c.acos()).sum();
        assert!(told < whole + 0.12, "{told} {whole}");
        assert!(told > whole - 1e-9, "{told} {whole}");
        // Counted from point to point it would be over half as much again.
        let each: f64 = path
            .points
            .windows(3)
            .map(|p| turn(sub(p[1], p[0]), sub(p[2], p[1])))
            .sum();
        assert!(each > 1.5 * whole, "{each} {whole}");
        // Moved apart, the points are measured as ever.
        let wide = [[3.0, 34.2, 0.0], [3.4, 34.4, 0.0], [3.7, 34.3, 0.0]];
        path.points = vec![from, wide[0], wide[1], wide[2], to];
        path.measure();
        let each: f64 = path
            .points
            .windows(3)
            .map(|p| turn(sub(p[1], p[0]), sub(p[2], p[1])))
            .sum();
        let told: f64 = path.cosines().iter().map(|c| c.acos()).sum();
        assert!((told - each).abs() < 1e-9, "{told} {each}");
    }

    #[test]
    fn the_belayer_pushes_a_first_carabiner_ahead_until_its_sling_is_taut() {
        let bolt = [0.0, 3.0, 0.0];
        let climber = [0.1, 6.0, 0.0];
        let mut path = Path::new(None, &[bolt], &[0.3], 0.3);
        // Lifted to just under the carabiner: it is pushed up the rope.
        assert!(path.settle([0.05, 2.9, 0.0], climber, &[]));
        let c = path.carabiner(0);
        let apart = norm(sub(c, [0.05, 2.9, 0.0]));
        assert!(apart > 0.3 - 1e-3, "{apart}");
        assert!(c[1] > 3.0, "{c:?}");
        // Higher still, the sling comes taut above the bolt and the
        // carabiner stops. (The belayer is stopped there, too: that is the
        // business of whoever moves them.)
        for step in 1..=12 {
            assert!(path.settle([0.05, 2.9 + 0.01 * step as f64, 0.0], climber, &[]));
        }
        let c = path.carabiner(0);
        assert!(norm(sub(c, bolt)) < 0.3 + 1e-3);
        assert!(c[1] > 3.29, "{c:?}");
        assert!(norm(sub(c, [0.05, 3.02, 0.0])) < 0.3 - 5e-3, "{c:?}");
    }

    #[test]
    fn the_rope_bends_over_a_roof_and_its_spans_follow() {
        // A wall with a roof at 10 m, 2 m deep; a quickdraw under the roof
        // and the climber above its lip.
        let rock = Outline::new(&[[0.0, 0.0], [0.0, 10.0], [2.0, 10.0], [2.0, 20.0]]);
        let mut path = Path::new(Some(rock), &[[0.0, 9.0, 0.0]], &[0.2], 0.0);
        let belayer = [1.0, 1.0, 0.0];
        let mut splices = Vec::new();
        assert!(path.settle(belayer, [2.4, 12.0, 0.5], &[]));
        assert_eq!(path.contacts(), &[Contact::Carabiner(0), Contact::Rock(2)]);
        path.take_splices(&mut splices);
        assert_eq!(splices.len(), 1);
        assert!(matches!(splices[0], Splice::Split { span: 1, .. }));
        // The corner is crossed at the height sideways of a straight line.
        let (c, lip, end) = (path.points()[1], path.points()[2], path.points()[3]);
        let (first, second) = (
            hyp(lip[0] - c[0], lip[1] - c[1]),
            hyp(end[0] - lip[0], end[1] - lip[1]),
        );
        let across = c[2] + (0.5 - c[2]) * first / (first + second);
        assert!((lip[2] - across).abs() < 1e-9);
        // The climber falls past the lip and on down: the rope lifts off.
        assert!(path.settle(belayer, [2.4, 7.0, 0.5], &[1.0, 1.0, 1.0]));
        assert_eq!(path.contacts(), &[Contact::Carabiner(0)]);
        path.take_splices(&mut splices);
        assert_eq!(splices, vec![Splice::Join { contact: 2 }]);
    }

    #[test]
    fn a_carabiner_pulled_onto_the_rock_lies_on_it_and_not_in_it() {
        // A wall with a ledge that slopes back from its edge at 10 m. The
        // bolt is on the ledge, belayer and climber are below the edge: both
        // strands run over the edge and pull the carabiner along the ledge.
        let rock = Outline::new(&[[0.0, 0.0], [0.0, 10.0], [-3.0, 11.0], [-3.0, 30.0]]);
        let mut path = Path::new(Some(rock), &[[-1.5, 10.5, 0.0]], &[0.3], 0.0);
        assert!(path.settle([1.0, 1.0, 0.0], [0.5, 8.0, 0.0], &[300.0, 300.0]));
        assert_eq!(
            path.contacts(),
            &[Contact::Rock(1), Contact::Carabiner(0), Contact::Rock(1)]
        );
        let c = path.carabiner(0);
        let gap = path.rock.as_ref().unwrap().nearest([c[0], c[1]]).gap;
        assert!(
            gap > CARABINER_CLEARANCE - 1e-3 && gap <= CARABINER_CLEARANCE,
            "{gap}"
        );
        // Toward the edge, at the end of its sling.
        assert!(c[0] > -1.5 + 0.25, "{c:?}");
    }

    /// A route on a random wall, moved about as a fall moves it.
    fn wander(seed: u64) -> (PathStats, usize) {
        let mut random = Random(seed | 1);
        let wall = loop {
            let wall = random_wall(&mut random);
            // Not one that crosses itself.
            let n = wall.len();
            let crosses = (0..n - 1).any(|i| {
                (i + 2..n - 1).any(|j| {
                    let d = |a: [f64; 2], b: [f64; 2], c: [f64; 2]| {
                        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
                    };
                    let (p, q, r, s) = (wall[i], wall[i + 1], wall[j], wall[j + 1]);
                    d(p, q, r) * d(p, q, s) <= 0.0 && d(r, s, p) * d(r, s, q) <= 0.0
                })
            });
            if !crosses {
                break wall;
            }
        };
        let rock = Outline::new(&wall);
        // Bolts along the wall, from low to high.
        let mut along: Vec<f64> = (0..1 + (random.next() * 7.0) as usize)
            .map(|_| random.between(0.05, 0.95))
            .collect();
        along.sort_by(f64::total_cmp);
        let whole: f64 = wall
            .windows(2)
            .map(|s| hyp(s[1][0] - s[0][0], s[1][1] - s[0][1]))
            .sum();
        let bolts: Vec<V3> = along
            .iter()
            .map(|&share| {
                let mut left = share * whole;
                for s in wall.windows(2) {
                    let length = hyp(s[1][0] - s[0][0], s[1][1] - s[0][1]);
                    if left <= length {
                        let t = left / length;
                        return [
                            s[0][0] + t * (s[1][0] - s[0][0]),
                            s[0][1] + t * (s[1][1] - s[0][1]),
                            random.between(-0.3, 0.3),
                        ];
                    }
                    left -= length;
                }
                unreachable!()
            })
            .collect();
        let slings: Vec<f64> = bolts
            .iter()
            .map(|_| {
                if random.next() < 0.15 {
                    0.0
                } else {
                    random.between(0.1, 0.8)
                }
            })
            .collect();
        let top = wall.iter().map(|p| p[1]).fold(0.0, f64::max);
        let right = wall.iter().map(|p| p[0]).fold(0.0, f64::max);
        let place = |random: &mut Random, low: f64, high: f64| loop {
            let p = [random.between(-1.0, right + 2.0), random.between(low, high)];
            if rock.nearest(p).gap > 0.2 {
                return [p[0], p[1], random.between(-0.5, 0.5)];
            }
        };
        let mut belayer = place(&mut random, 0.5, 1.5);
        let mut climber = place(&mut random, 0.5, top + 1.0);
        let mut path = Path::new(Some(rock.clone()), &bolts, &slings, 0.3);
        let mut tensions: Vec<f64> = Vec::new();
        let mut splices = Vec::new();
        let mut ids: Vec<u32> = (0..=bolts.len() as u32).collect();
        let mut next_id = ids.len() as u32;
        let mut bent = 0;
        for step in 0..400 {
            for (end, reach) in [(&mut belayer, 0.02), (&mut climber, 0.06)] {
                let to = [
                    end[0] + random.between(-reach, reach),
                    end[1] + random.between(-reach, reach),
                    end[2] + random.between(-0.01, 0.01),
                ];
                if rock.nearest([to[0], to[1]]).gap > 0.2 && to[1] > 0.3 {
                    *end = to;
                }
            }
            let settled = path.settle(belayer, climber, &tensions);
            // The spans follow what is reported.
            path.take_splices(&mut splices);
            for splice in &splices {
                match *splice {
                    Splice::Split { span, fraction } => {
                        assert!((0.0..=1.0).contains(&fraction));
                        ids.insert(span + 1, next_id);
                        next_id += 1;
                    }
                    Splice::Join { contact } => {
                        ids.remove(contact);
                    }
                }
            }
            assert_eq!(ids.len(), path.spans(), "seed {seed} step {step}");
            bent += usize::from(
                path.contacts()
                    .iter()
                    .any(|c| matches!(c, Contact::Rock(_))),
            );
            if settled {
                let points = path.points();
                // No piece of the rope through rock.
                for pair in points.windows(2) {
                    let (a, b) = (rock.aired(flat(pair[0])), rock.aired(flat(pair[1])));
                    let mut none = Vec::new();
                    assert!(
                        !rock.tighten(a, b, &mut none, |_| {}),
                        "seed {seed} step {step}: {a:?} to {b:?} through rock\nwall {wall:?}"
                    );
                }
                for (i, draw) in path.draws.iter().enumerate() {
                    if draw.sling == 0.0 {
                        continue;
                    }
                    // No carabiner in the rock, none past its sling.
                    let gap = rock.nearest(flat(draw.at)).gap;
                    assert!(
                        gap > 0.0,
                        "seed {seed} step {step}: carabiner {i} {gap} in rock; at {:?} bolt {:?} sling {} wraps {:?} hold {:?} near {:?} pulls {:?} points {:?}\nwall {wall:?}",
                        draw.at, draw.bolt, draw.sling, draw.wraps, draw.hold, draw.near, path.pulls, points
                    );
                    let sling = norm(sub(draw.at, draw.hold));
                    let most =
                        (path.pulls[draw.place - 1] + path.pulls[draw.place]) / SLING_STIFFNESS;
                    assert!(
                        // (And what the belayer or a neighbour pushes with.)
                        sling < draw.reach + most + 5e-3,
                        "seed {seed} step {step}: quickdraw {i}: sling {sling} of {} (whole {}) wraps {:?} anchor {:?} at {:?} hold {:?} near {:?}\nwall {wall:?}",
                        draw.reach, draw.sling, draw.wraps, draw.anchor, draw.at, draw.hold, draw.near
                    );
                }
            }
            // The tensions of a rope that holds at every contact, anew now
            // and then.
            if step % 25 == 0 {
                let mut tension = random.between(0.0, 3000.0);
                tensions = (0..path.spans())
                    .map(|_| {
                        tension *= random.between(1.0, 1.25);
                        tension
                    })
                    .collect();
            } else if tensions.len() != path.spans() {
                tensions = vec![tensions.first().copied().unwrap_or(0.0); path.spans()];
            }
        }
        (path.stats(), bent)
    }

    #[test]
    fn routes_on_random_walls_moved_about_keep_the_rope_out_of_the_rock() {
        let mut all = PathStats::default();
        let mut bent = 0;
        for seed in 0..300 {
            let (stats, with_rock) = wander(0x9E37_79B9 + 7919 * seed);
            all.settles += stats.settles;
            all.iterations += stats.iterations;
            all.unsettled += stats.unsettled;
            bent += with_rock;
        }
        eprintln!(
            "{} settles, {:.2} iterations each, {} unsettled, {} with the rope on rock",
            all.settles,
            all.iterations as f64 / all.settles as f64,
            all.unsettled,
            bent
        );
        assert!(bent * 20 > all.settles as usize);
        // Moved about far more roughly than a fall moves anything, a few
        // searches run out of iterations just short of their tolerance.
        assert!(
            all.unsettled * 5000 <= all.settles,
            "{} unsettled",
            all.unsettled
        );
    }
}
