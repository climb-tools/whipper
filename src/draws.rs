//! Where the rope holds the quickdraws.
//!
//! The loaded rope runs taut from the belay device through the carabiners
//! and leaves the last one straight down to the climber, pulling with the
//! same tension all along: the friction that makes the two strands at a
//! carabiner differ is left out here. Each carabiner hangs from its bolt on
//! a sling, which only pulls: it may be slack, and the carabiner then rides
//! on the rope where the rope puts it. Two carabiners that come together
//! are one bend to the rope until the forces on them part them again; the
//! lower one pushes the higher ahead of it, and they never pass each other.
//! The rock stops a quickdraw where its sling meets it, and the belay device
//! pushes the first carabiner ahead of it.
//!
//! The carabiners come to rest where the rope is shortest, counting each
//! quickdraw's own weight as a pull of [`DRAW_WEIGHT`](crate::lead) times
//! the rope's tension:
//!
//! ```text
//!   Φ = Σ |c[j] − c[j−1]|  +  y(last)  +  w Σ y[j]
//! ```
//!
//! with `c[−1]` the belay device and the last term of the sum the rope's
//! pull straight down from the last carabiner. Every term is convex and so
//! is every limit (a ball for a sling, a half-space for the rock and for the
//! device), so this minimum is the only one, and at it the pulls on every
//! carabiner balance. Carabiners that have come together share one place,
//! and while they do the rope between them is a span of no length, whose
//! pull can hold them together with up to the rope's tension in any
//! direction.
//!
//! Newton's method finds the minimum, projected onto the limits: each
//! carabiner moves only along the limits that hold it (those it touches
//! and that push back), the Hessian couples each one to its neighbours
//! only, and one block-tridiagonal solve gives the step. The step is put
//! back within every limit it crosses and halved until it shortens the
//! rope, so every step makes progress. The search ends when the pulls
//! balance to [`BALANCE`] of the tension.

use crate::lead::{along, dot, norm, sub, DOWN, V3};
use crate::wall::{Face, Mount, Still, Stop, Touch};

type M3 = [[f64; 3]; 3];

const UP: V3 = [0.0, 1.0, 0.0];

/// The pulls on every carabiner balance to this fraction of the rope's
/// tension, and no limit pulls by more than that.
pub(crate) const BALANCE: f64 = 1e-10;

/// A carabiner this close to a limit, in m, is on it: rounding.
const TOUCH: f64 = 1e-12;

/// Stiffness added to every carabiner against moving, per m of rope: far
/// below anything rope or sling gives, but enough to keep a Newton step
/// finite along a direction nothing holds, such as a slack carabiner on
/// straight rope. The step then runs to whatever stops it.
const FLOOR: f64 = 1e-9;

/// How far apart two carabiners that part are set to start, in m: room to
/// tell the direction of the rope between them, and no more.
const PARTING: f64 = 1e-7;

/// A span that a step would shrink to this fraction of its length or less
/// brings its two carabiners together.
const MEETING: f64 = 1e-3;

/// A step must shorten the rope by at least this fraction of what it
/// promises (Armijo's condition).
const ARMIJO: f64 = 1e-4;

fn scale(a: V3, k: f64) -> V3 {
    along([0.0; 3], a, k)
}

/// A limit a carabiner is held by: its sling, a line of rock, the device.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Sling,
    Rock,
    Push,
}

#[derive(Debug, Clone, Copy)]
struct Con {
    kind: Kind,
    node: usize,
    /// Rock: which of the node's lines.
    index: usize,
    /// Sling: its bolt. Rock: the unit normal toward the free side. Device:
    /// where it is.
    point: V3,
    /// Sling: its length. Rock: the free side is `point · c >= size`.
    /// Device: how far it stays from the carabiner.
    size: f64,
    /// Device: the direction across the plane the belayer moves in, which
    /// it measures nothing along.
    axis: V3,
    /// Whether it holds the carabiner: touching it, and pushing back.
    active: bool,
    /// The force it holds the carabiner with, per unit of rope tension.
    force: f64,
}

impl Con {
    /// How far `p` is past the limit: negative inside.
    fn excess(&self, p: V3) -> f64 {
        match self.kind {
            Kind::Sling => norm(sub(p, self.point)) - self.size,
            Kind::Rock => self.size - dot(self.point, p),
            Kind::Push => self.size - norm(self.across(p)),
        }
    }

    /// Device: from it to `p`, in the plane the belayer moves in.
    fn across(&self, p: V3) -> V3 {
        let w = sub(p, self.point);
        along(w, self.axis, -dot(w, self.axis))
    }

    /// The unit normal at `p` pointing out of the free side.
    fn outward(&self, p: V3) -> V3 {
        match self.kind {
            Kind::Sling => {
                let d = sub(p, self.point);
                let l = norm(d);
                if l > 0.0 {
                    scale(d, 1.0 / l)
                } else {
                    UP
                }
            }
            Kind::Rock => scale(self.point, -1.0),
            Kind::Push => {
                let w = self.across(p);
                let l = norm(w);
                if l > 0.0 {
                    scale(w, -1.0 / l)
                } else {
                    DOWN
                }
            }
        }
    }
}

/// A line of rock that holds a carabiner, from [`Face::touch`].
#[derive(Debug, Clone, Copy)]
struct Line {
    stop: Stop,
    active: bool,
}

/// What holds a group of carabiners in place.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Hold {
    Free,
    /// One of them is a bolt without a sling, or rock.
    Bolt,
    /// The belay device has pushed it as far as it goes.
    Pushed,
}

/// How hard the search had to work, for tests and benchmarks.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ChainStats {
    pub solves: u64,
    pub iterations: u64,
    /// Searches that stopped where no step shortened the rope any more
    /// before the pulls balanced to [`BALANCE`]. Should be none.
    pub unbalanced: u64,
}

/// The carabiners on their bolts, and where the rope puts them.
pub(crate) struct Chain {
    bolts: Vec<V3>,
    lengths: Vec<f64>,
    weight: f64,
    /// Where each carabiner is.
    pub(crate) at: Vec<V3>,
    /// Whether carabiner `i` has come together with `i - 1`.
    pub(crate) joined: Vec<bool>,
    /// Each carabiner's share of the load on the place it shares with
    /// others, by the pull of its sling: one for a carabiner on its own.
    pub(crate) shares: Vec<f64>,
    lines: Vec<Vec<Line>>,
    /// Whether the device had pushed the first carabiner as far as its
    /// sling lets it at the end of the last solve. Pressed together, they
    /// do not slide on each other: it stays until the device lets go.
    pinned: bool,
    pub(crate) stats: ChainStats,

    // One solve.
    from: V3,
    skip: usize,
    push: Option<(V3, f64)>,
    start: Vec<V3>,
    /// The joints that parted in this solve. One parts once a solve: if the
    /// pulls bring its carabiners back together, they stay together until
    /// the next solve looks again.
    parted: Vec<bool>,
    let_go: Vec<(usize, Touch)>,
    limits: Vec<f64>,

    // Groups of carabiners at one place, from the belayer up.
    first: Vec<usize>,
    hold: Vec<Hold>,
    weights: Vec<f64>,
    cons: Vec<Con>,
    con_first: Vec<usize>,
    pos: Vec<V3>,
    /// The span into each group: length and unit direction.
    len: Vec<f64>,
    dir: Vec<V3>,
    phi: f64,

    // Newton's method, per group.
    dof: Vec<usize>,
    basis: Vec<[V3; 3]>,
    grad: Vec<V3>,
    curve: Vec<f64>,
    ain: Vec<[f64; 3]>,
    aout: Vec<[f64; 3]>,
    rhs: Vec<[f64; 3]>,
    forward: Vec<[f64; 3]>,
    inv: Vec<M3>,
    cross: Vec<M3>,
    coupled: Vec<bool>,
    step: Vec<V3>,
    trial: Vec<V3>,
    trial_len: Vec<f64>,
    trial_dir: Vec<V3>,
}

impl Chain {
    /// Quickdraws of the given lengths on `bolts`, hanging straight down;
    /// zero length is a bolt or rock the rope runs over directly. `weight`
    /// is a quickdraw's weight over the rope's tension.
    pub(crate) fn new(bolts: &[V3], lengths: &[f64], weight: f64) -> Chain {
        let n = bolts.len();
        Chain {
            bolts: bolts.to_vec(),
            lengths: lengths.to_vec(),
            weight,
            at: bolts
                .iter()
                .zip(lengths)
                .map(|(&b, &l)| along(b, DOWN, l))
                .collect(),
            joined: vec![false; n],
            shares: vec![1.0; n],
            lines: vec![Vec::new(); n],
            pinned: false,
            stats: ChainStats::default(),
            from: [0.0; 3],
            skip: 0,
            push: None,
            start: vec![[0.0; 3]; n],
            parted: vec![false; n],
            let_go: Vec::new(),
            limits: Vec::new(),
            first: Vec::with_capacity(n + 1),
            hold: Vec::new(),
            weights: Vec::new(),
            cons: Vec::new(),
            con_first: Vec::new(),
            pos: Vec::new(),
            len: Vec::new(),
            dir: Vec::new(),
            phi: 0.0,
            dof: Vec::new(),
            basis: Vec::new(),
            grad: Vec::new(),
            curve: Vec::new(),
            ain: Vec::new(),
            aout: Vec::new(),
            rhs: Vec::new(),
            forward: Vec::new(),
            inv: Vec::new(),
            cross: Vec::new(),
            coupled: Vec::new(),
            step: Vec::new(),
            trial: Vec::new(),
            trial_len: Vec::new(),
            trial_dir: Vec::new(),
        }
    }

    /// Put the carabiners where the rope holds them, with the rope coming
    /// from the belay device at `from` straight to point `skip` (rock below
    /// that it lifts off from takes no part). `push`, for a first quickdraw
    /// the device can reach: the direction across the plane the belayer
    /// moves in, and how far in that plane the device stays from the
    /// carabiner. `rock` is the outline with the rock around every bolt.
    /// Returns whether the device has reached the first carabiner and it
    /// goes no farther.
    pub(crate) fn solve(
        &mut self,
        from: V3,
        skip: usize,
        push: Option<(V3, f64)>,
        rock: Option<(&Face, &[Mount])>,
    ) -> bool {
        self.stats.solves += 1;
        self.from = from;
        self.skip = skip;
        self.push = push.filter(|_| self.lengths.get(skip).is_some_and(|&l| l > 0.0));
        self.start.copy_from_slice(&self.at);
        // Rock the rope runs straight past is apart from what is above it.
        for joined in self.joined.iter_mut().take(skip + 1) {
            *joined = false;
        }
        self.parted.fill(false);
        self.let_go.clear();
        self.build();
        let pushed = self.meet_push();
        let mut dbg_k = 0;
        loop {
            self.newton();
            dbg_k += 1;
            if dbg_k > 3 && dbg_k < 8 { eprintln!("DBGL after newton first {:?} pos {:?}", self.first, &self.pos[..self.groups()]); }
            if self.part() {
                if dbg_k > 3 && dbg_k < 8 { eprintln!("DBGL parted first {:?}", self.first); }
                continue;
            }
            if let Some((face, mounts)) = rock {
                self.store();
                if self.rock(face, mounts) {
                    if dbg_k > 3 && dbg_k < 8 { eprintln!("DBGL rock first {:?} at {:?} lines {:?}", self.first, &self.at[..4], self.lines.iter().take(4).map(|l| l.len()).collect::<Vec<_>>()); }
                    continue;
                }
            }
            if dbg_k == 9 { panic!("DBG"); }
            break;
        }
        self.share();
        self.store();
        for lines in &mut self.lines {
            lines.retain(|line| line.active);
        }
        // The device has pushed the first carabiner as far as its sling
        // lets it: pinned between the two.
        self.pinned = pushed;
        pushed
    }

    /// Group the carabiners from what is kept per carabiner.
    fn build(&mut self) {
        let n = self.bolts.len();
        self.first.clear();
        self.hold.clear();
        self.weights.clear();
        self.cons.clear();
        self.con_first.clear();
        self.pos.clear();
        for i in self.skip..n {
            if i == self.skip || !self.joined[i] {
                self.first.push(i);
            }
        }
        self.first.push(n);
        let groups = self.first.len() - 1;
        for g in 0..groups {
            let (a, b) = (self.first[g], self.first[g + 1]);
            self.con_first.push(self.cons.len());
            let (mut hold, mut p, mut slings) = (Hold::Free, self.at[a], 0);
            for i in a..b {
                if self.lengths[i] == 0.0 {
                    hold = Hold::Bolt;
                    p = self.bolts[i];
                    continue;
                }
                slings += 1;
                let con = |kind, index, point, size, active| Con {
                    kind,
                    node: i,
                    index,
                    point,
                    size,
                    axis: [0.0; 3],
                    active,
                    force: 0.0,
                };
                self.cons
                    .push(con(Kind::Sling, 0, self.bolts[i], self.lengths[i], false));
                for (k, line) in self.lines[i].iter().enumerate() {
                    let n = line.stop.normal;
                    let normal = [n[0], n[1], 0.0];
                    self.cons
                        .push(con(Kind::Rock, k, normal, line.stop.offset, line.active));
                }
                if let (true, Some((axis, short))) = (i == self.skip, self.push) {
                    let device = con(Kind::Push, 0, self.from, short, false);
                    self.cons.push(Con { axis, ..device });
                }
            }
            self.hold.push(hold);
            self.weights.push(self.weight * slings as f64);
            self.pos.push(p);
        }
        self.con_first.push(self.cons.len());
        self.len.resize(groups, 0.0);
        self.trial_len.resize(groups, 0.0);
        for v in [
            &mut self.dir,
            &mut self.trial_dir,
            &mut self.trial,
            &mut self.step,
            &mut self.grad,
        ] {
            v.resize(groups, [0.0; 3]);
        }
        for v in [
            &mut self.ain,
            &mut self.aout,
            &mut self.rhs,
            &mut self.forward,
        ] {
            v.resize(groups, [0.0; 3]);
        }
        for v in [&mut self.inv, &mut self.cross] {
            v.resize(groups, [[0.0; 3]; 3]);
        }
        self.dof.resize(groups, 0);
        self.basis.resize(groups, [[0.0; 3]; 3]);
        self.curve.resize(groups, 0.0);
        self.coupled.resize(groups, false);
    }

    /// Keep the groups' places, and which lines of rock hold, per carabiner.
    fn store(&mut self) {
        for g in 0..self.pos.len() {
            for i in self.first[g]..self.first[g + 1] {
                self.at[i] = self.pos[g];
            }
        }
        for c in &self.cons {
            if c.kind == Kind::Rock {
                self.lines[c.node][c.index].active = c.active;
            }
        }
    }

    fn groups(&self) -> usize {
        self.pos.len()
    }

    /// Lengths and directions of the spans into each group at `pos`, and Φ.
    fn measure(&self, pos: &[V3], len: &mut [f64], dir: &mut [V3]) -> f64 {
        let mut previous = self.from;
        let mut phi = 0.0;
        for (g, &p) in pos.iter().enumerate() {
            let d = sub(p, previous);
            let l = norm(d);
            len[g] = l;
            dir[g] = if l > 0.0 { scale(d, 1.0 / l) } else { UP };
            phi += l + self.weights[g] * p[1];
            previous = p;
        }
        phi + previous[1]
    }

    fn remeasure(&mut self) {
        let (mut len, mut dir) = (std::mem::take(&mut self.len), std::mem::take(&mut self.dir));
        self.phi = self.measure(&self.pos, &mut len, &mut dir);
        (self.len, self.dir) = (len, dir);
    }

    /// The first carabiner, if the device reaches past it, is pushed
    /// straight ahead of it, out of its reach or as far as its other limits
    /// let it: pressed together, they do not slide on each other. One the
    /// device cannot push out of its reach is pinned between them and stays
    /// until the device lets go. Whether the device has reached it and it
    /// goes no farther.
    fn meet_push(&mut self) -> bool {
        let was_pinned = std::mem::take(&mut self.pinned);
        let range = self.con_first[0]..self.con_first[1];
        let Some(c) = range.clone().find(|&c| self.cons[c].kind == Kind::Push) else {
            return false;
        };
        let p = self.pos[0];
        let device = self.cons[c];
        let reach = device.excess(p);
        if reach < -TOUCH || !was_pinned && reach <= TOUCH && self.hold[0] == Hold::Free {
            return false;
        }
        if was_pinned || self.hold[0] != Hold::Free {
            self.hold[0] = Hold::Pushed;
            return true;
        }
        // How far ahead its other limits let it go.
        let e = scale(device.outward(p), -1.0);
        let mut room = reach;
        for con in &self.cons[range] {
            let at = match con.kind {
                Kind::Push => continue,
                Kind::Sling => {
                    let w = sub(p, con.point);
                    let (half, c0) = (dot(w, e), dot(w, w) - con.size * con.size);
                    -half + (half * half - c0).max(0.0).sqrt()
                }
                Kind::Rock => {
                    let out = dot(con.outward(p), e);
                    if out <= 0.0 {
                        continue;
                    }
                    -con.excess(p) / out
                }
            };
            room = room.min(at.max(0.0));
        }
        self.pos[0] = along(p, e, room);
        if room < reach {
            self.hold[0] = Hold::Pushed;
            return true;
        }
        false
    }

    /// For group `g` at `p` pulled along `-gradient`, held by the limits
    /// that hold it now: their forces by least squares; a basis of the
    /// directions it can move in and their number; the curvature its slings
    /// add along them; how far it is from balance; and the first of them,
    /// in their order, that pulls instead of pushing.
    fn reduce(
        &mut self,
        g: usize,
        p: V3,
        gradient: V3,
    ) -> ([V3; 3], usize, f64, f64, Option<usize>) {
        let mut normals = [[0.0; 3]; 6];
        let mut ids = [0usize; 6];
        let mut count = 0;
        for c in self.con_first[g]..self.con_first[g + 1] {
            self.cons[c].force = 0.0;
            if self.cons[c].active && count < 6 {
                normals[count] = self.cons[c].outward(p);
                ids[count] = c;
                count += 1;
            }
        }
        let forces = multipliers(&normals[..count], gradient);
        let (basis, k) = complement(&normals[..count]);
        let mut residual = 0.0_f64;
        for q in &basis[..k] {
            residual = residual.max(dot(*q, gradient).abs());
        }
        let mut curve = 0.0;
        let mut pulling = None;
        for j in 0..count {
            let con = &mut self.cons[ids[j]];
            con.force = forces[j];
            if con.kind == Kind::Sling {
                curve += forces[j].max(0.0) / con.size;
            }
            if forces[j] < -BALANCE && pulling.is_none() {
                pulling = Some(ids[j]);
            }
        }
        (basis, k, curve, residual, pulling)
    }

    /// Newton's method on the groups as they are, held by the limits they
    /// touch (an active set): until the pulls balance on those, then let go
    /// of one that pulls, if any does, and on again. Ends when they balance
    /// and every limit pushes, or no step shortens the rope.
    ///
    /// Between changes of the limits that hold, the rope gets shorter, so no
    /// set of them comes back, except where a step is stopped at once by a
    /// limit it already touches (a carabiner on its sling and on the device
    /// at once). Against cycling there, the limit let go of and the limit
    /// met are always the first in their order (Bland's rule). And a step
    /// after letting go of a limit leads away from it, by its pull (the
    /// gradient times the step is that pull times the step's way out of
    /// it); one that is stopped by it at once shows its pull to be rounding:
    /// the pulls balance.
    fn newton(&mut self) {
        let mut g = 0;
        while g < self.groups() {
            let range = self.con_first[g]..self.con_first[g + 1];
            let free = self.hold[g] == Hold::Free;
            if free {
                // Within every limit: a carabiner parted from another, or
                // stopped at the rock, is put back onto the limits it
                // crossed by a hair. Carabiners that no one place holds
                // within all their limits (one has met the rock) are not
                // one: they come apart, and the search starts again. A
                // carabiner no place holds is out of its limits, which
                // counts against the search ([`ChainStats`]).
                match self.feasible(range.clone(), self.pos[g], true) {
                    Some(p) => self.pos[g] = p,
                    None if self.first[g + 1] - self.first[g] > 1 => {
                        eprintln!("DBGS split g {g} first {:?} pos {:?}", self.first, self.pos[g]);
                        self.store();
                        self.joined[self.first[g] + 1..self.first[g + 1]].fill(false);
                        self.regroup();
                        g = 0;
                        continue;
                    }
                    None => self.stats.unbalanced += 1,
                }
            }
            let p = self.pos[g];
            for con in &mut self.cons[range] {
                con.active = free && con.excess(p) > -TOUCH;
            }
            g += 1;
        }
        self.remeasure();
        let mut let_go = None;
        loop {
            self.stats.iterations += 1;
            // Carabiners at one place are one.
            if let Some(s) = (1..self.groups()).find(|&s| self.len[s] == 0.0) {
                if self.join(s) {
                    self.remeasure();
                    continue;
                }
            }
            let mut worst = 0.0_f64;
            let mut pulling = None;
            for g in 0..self.groups() {
                if self.hold[g] == Hold::Free {
                    let (residual, pulls) = self.prepare(g);
                    worst = worst.max(residual);
                    pulling = pulling.or(pulls);
                } else {
                    self.dof[g] = 0;
                }
            }
            if worst <= BALANCE {
                let Some(c) = pulling else {
                    return;
                };
                self.cons[c].active = false;
                let_go = Some(c);
                continue;
            }
            let mut damping = FLOOR;
            let slope = loop {
                if let Some(slope) = self.newton_step(damping) {
                    break slope;
                }
                damping *= 1e3;
            };
            match self.line_search(slope) {
                Some(met) if met.is_some() && met == let_go => return,
                Some(_) => let_go = None,
                None if self.join_shortest() => let_go = None,
                None => {
                    self.stats.unbalanced += 1;
                    return;
                }
            }
        }
    }

    /// Gradient, basis and right-hand side of group `g`; returns how far it
    /// is from balance and its first limit that pulls ([`Chain::reduce`]).
    fn prepare(&mut self, g: usize) -> (f64, Option<usize>) {
        let last = g + 1 == self.groups();
        let mut gradient = along(self.dir[g], UP, self.weights[g]);
        gradient = if last {
            along(gradient, UP, 1.0)
        } else {
            sub(gradient, self.dir[g + 1])
        };
        self.grad[g] = gradient;
        let (basis, k, curve, residual, pulling) = self.reduce(g, self.pos[g], gradient);
        self.basis[g] = basis;
        self.dof[g] = k;
        self.curve[g] = curve;
        for j in 0..k {
            self.rhs[g][j] = -dot(basis[j], gradient);
            self.ain[g][j] = dot(basis[j], self.dir[g]);
            self.aout[g][j] = if last {
                0.0
            } else {
                dot(basis[j], self.dir[g + 1])
            };
        }
        (residual, pulling)
    }

    /// One block-tridiagonal solve for the Newton step of every group, with
    /// `damping` added to the diagonal. Returns the step's slope (the
    /// gradient times the step), or `None` if a block is not positive
    /// definite at this damping.
    fn newton_step(&mut self, damping: f64) -> Option<f64> {
        let groups = self.groups();
        let mut previous = false;
        for g in 0..groups {
            self.coupled[g] = false;
            let k = self.dof[g];
            if k == 0 {
                previous = false;
                continue;
            }
            let inward = 1.0 / self.len[g].max(f64::MIN_POSITIVE);
            let outward = if g + 1 < groups {
                1.0 / self.len[g + 1].max(f64::MIN_POSITIVE)
            } else {
                0.0
            };
            let diagonal = inward + outward + self.curve[g] + damping;
            let (ain, aout) = (self.ain[g], self.aout[g]);
            let mut s = [[0.0; 3]; 3];
            for a in 0..k {
                for b in 0..k {
                    s[a][b] = -inward * ain[a] * ain[b] - outward * aout[a] * aout[b];
                }
                s[a][a] += diagonal;
            }
            let mut r = self.rhs[g];
            if previous {
                // S -= Bᵀ X and r -= Xᵀ y, with B the block from the group
                // below and X = S⁻¹ B there.
                let p = g - 1;
                let kp = self.dof[p];
                let off = self.off_block(p);
                for a in 0..k {
                    for b in 0..k {
                        for c in 0..kp {
                            s[a][b] -= off[c][a] * self.cross[p][c][b];
                        }
                    }
                    for c in 0..kp {
                        r[a] -= self.cross[p][c][a] * self.forward[p][c];
                    }
                }
            }
            self.inv[g] = invert(&s, k)?;
            self.forward[g] = r;
            previous = g + 1 < groups && self.dof[g + 1] > 0;
            if previous {
                let off = self.off_block(g);
                let mut x = [[0.0; 3]; 3];
                for a in 0..k {
                    for b in 0..self.dof[g + 1] {
                        for c in 0..k {
                            x[a][b] += self.inv[g][a][c] * off[c][b];
                        }
                    }
                }
                self.cross[g] = x;
                self.coupled[g] = true;
            }
        }
        let mut slope = 0.0;
        let mut next = [0.0; 3];
        for g in (0..groups).rev() {
            let k = self.dof[g];
            let mut z = [0.0; 3];
            for a in 0..k {
                for b in 0..k {
                    z[a] += self.inv[g][a][b] * self.forward[g][b];
                }
                if self.coupled[g] {
                    for b in 0..self.dof[g + 1] {
                        z[a] -= self.cross[g][a][b] * next[b];
                    }
                }
            }
            let mut d = [0.0; 3];
            for a in 0..k {
                d = along(d, self.basis[g][a], z[a]);
            }
            self.step[g] = d;
            slope += dot(self.grad[g], d);
            next = z;
        }
        Some(slope)
    }

    /// The Hessian's block from group `g` to `g + 1`, in their bases: the
    /// span between them resists turning.
    fn off_block(&self, g: usize) -> M3 {
        let stiffness = 1.0 / self.len[g + 1].max(f64::MIN_POSITIVE);
        let mut off = [[0.0; 3]; 3];
        for a in 0..self.dof[g] {
            for b in 0..self.dof[g + 1] {
                off[a][b] = -stiffness
                    * (dot(self.basis[g][a], self.basis[g + 1][b])
                        - self.aout[g][a] * self.ain[g + 1][b]);
            }
        }
        off
    }

    /// Take as much of the Newton step as shortens the rope enough: no
    /// further than the first limit it meets, which then holds, and than
    /// where it brings two carabiners together, which become one if close
    /// enough. `None` if no step did; else the limit it was stopped by at
    /// once, if it was.
    fn line_search(&mut self, slope: f64) -> Option<Option<usize>> {
        let groups = self.groups();
        let mut alpha = 1.0_f64;
        let mut meets = None;
        for g in 0..groups {
            if self.dof[g] == 0 {
                continue;
            }
            let (p, d) = (self.pos[g], self.step[g]);
            let range = self.con_first[g]..self.con_first[g + 1];
            for (c, con) in self
                .cons
                .iter()
                .enumerate()
                .take(range.end)
                .skip(range.start)
            {
                if con.active {
                    continue;
                }
                // Where the step meets it; at once if it touches it and
                // the step leads out.
                let out = dot(con.outward(p), d);
                let at = if con.excess(p) > -TOUCH {
                    if out <= 0.0 {
                        continue;
                    }
                    0.0
                } else if con.kind == Kind::Sling {
                    let w = sub(p, con.point);
                    let (a, half) = (dot(d, d), dot(w, d));
                    let c0 = dot(w, w) - con.size * con.size;
                    (-half + (half * half - a * c0).max(0.0).sqrt()) / a
                } else if con.kind == Kind::Push {
                    // Into the device's reach from outside it.
                    let w = con.across(p);
                    let v = along(d, con.axis, -dot(d, con.axis));
                    let (a, half) = (dot(v, v), dot(w, v));
                    let c0 = dot(w, w) - con.size * con.size;
                    let root = half * half - a * c0;
                    if half >= 0.0 || root < 0.0 {
                        continue;
                    }
                    (-half - root.sqrt()) / a
                } else {
                    if out <= 0.0 {
                        continue;
                    }
                    -con.excess(p) / out
                };
                // The first in their order of those met first.
                if at < alpha {
                    alpha = at;
                    meets = Some(c);
                }
            }
        }
        let mut closes = None;
        for s in 1..groups {
            let delta = sub(self.step[s], self.step[s - 1]);
            let closing = self.len[s] * dot(self.dir[s], delta);
            if closing >= 0.0 {
                continue;
            }
            let squared = dot(delta, delta);
            let at = -closing / squared;
            let left = (self.len[s] * self.len[s] - closing * closing / squared).max(0.0);
            if at < alpha && left < 0.25 * self.len[s] * self.len[s] {
                // Together if the step would pass within a sliver of the
                // span, or the span is a sliver of the step.
                let meet =
                    left.sqrt() <= MEETING * self.len[s] || self.len[s] <= MEETING * squared.sqrt();
                alpha = at;
                meets = None;
                closes = Some((s, meet));
            }
        }
        let longest = self.step.iter().map(|&d| norm(d)).fold(0.0, f64::max);
        let noise = 4.0 * f64::EPSILON * (self.len.iter().sum::<f64>() + self.phi.abs());
        let mut trial = std::mem::take(&mut self.trial);
        let (mut trial_len, mut trial_dir) = (
            std::mem::take(&mut self.trial_len),
            std::mem::take(&mut self.trial_dir),
        );
        let found = loop {
            let mut within = true;
            for g in 0..groups {
                trial[g] = self.pos[g];
                if self.dof[g] > 0 {
                    match self.retract(g, along(self.pos[g], self.step[g], alpha), meets) {
                        Some(q) => trial[g] = q,
                        None => within = false,
                    }
                }
            }
            let phi = self.measure(&trial, &mut trial_len, &mut trial_dir);
            if within && phi <= self.phi + ARMIJO * alpha * slope + noise {
                break true;
            }
            alpha *= 0.5;
            (meets, closes) = (None, None);
            if alpha * longest <= f64::EPSILON * (1.0 + self.phi.abs()) {
                break false;
            }
        };
        if found {
            std::mem::swap(&mut self.pos, &mut trial);
            std::mem::swap(&mut self.len, &mut trial_len);
            std::mem::swap(&mut self.dir, &mut trial_dir);
            self.phi = self.measure(&self.pos, &mut trial_len, &mut trial_dir);
            if let Some(c) = meets {
                self.cons[c].active = true;
            }
        }
        (self.trial, self.trial_len, self.trial_dir) = (trial, trial_len, trial_dir);
        if let Some((s, true)) = closes {
            if self.join(s) {
                self.remeasure();
            }
        }
        found.then_some(meets.filter(|_| alpha == 0.0))
    }

    /// Group `g` at `q`, put back onto the limits that hold it and onto
    /// `meets` if that is one of its own; `None` if that breaks another.
    fn retract(&self, g: usize, q: V3, meets: Option<usize>) -> Option<V3> {
        let range = self.con_first[g]..self.con_first[g + 1];
        let mut on = [0usize; 6];
        let mut count = 0;
        for c in range.clone() {
            if (self.cons[c].active || meets == Some(c)) && count < 6 {
                on[count] = c;
                count += 1;
            }
        }
        let q = if count > 0 {
            self.onto(&on[..count], q)?
        } else {
            q
        };
        range
            .clone()
            .all(|c| on[..count].contains(&c) || self.cons[c].excess(q) <= TOUCH)
            .then_some(q)
    }

    /// The place nearest `p` within the limits `range`, the device's only if
    /// `device`: onto the most broken limit, then onto it and the next most
    /// broken, and so on until none is broken.
    fn feasible(&self, range: std::ops::Range<usize>, p: V3, device: bool) -> Option<V3> {
        let mut on = [0usize; 6];
        let mut count = 0;
        let mut q = p;
        loop {
            let broken = range
                .clone()
                .filter(|&c| {
                    (device || self.cons[c].kind != Kind::Push) && !on[..count].contains(&c)
                })
                .map(|c| (c, self.cons[c].excess(q)))
                .filter(|&(_, excess)| excess > 0.0)
                .max_by(|a, b| a.1.total_cmp(&b.1));
            let Some((c, _)) = broken else {
                return Some(q);
            };
            if count == 6 {
                return None;
            }
            on[count] = c;
            count += 1;
            q = self.onto(&on[..count], p)?;
        }
    }

    /// The place nearest `p` on all the limits `on` at once: Gauss-Newton,
    /// for as long as that brings it closer; `None` if that is not onto
    /// them. (From nearer, it is.)
    fn onto(&self, on: &[usize], p: V3) -> Option<V3> {
        if let [c] = on {
            let con = &self.cons[*c];
            return Some(match con.kind {
                Kind::Sling => {
                    let d = sub(p, con.point);
                    let l = norm(d);
                    if l > 0.0 {
                        along(con.point, d, con.size / l)
                    } else {
                        p
                    }
                }
                Kind::Rock => along(p, con.point, con.size - dot(con.point, p)),
                Kind::Push => {
                    let w = con.across(p);
                    let l = norm(w);
                    if l > 0.0 {
                        along(p, w, con.size / l - 1.0)
                    } else {
                        p
                    }
                }
            });
        }
        let mut q = p;
        let mut last = f64::INFINITY;
        loop {
            let mut normals = [[0.0; 3]; 6];
            let mut excess = [0.0; 6];
            let mut worst = 0.0_f64;
            for (j, &c) in on.iter().enumerate() {
                normals[j] = self.cons[c].outward(q);
                excess[j] = self.cons[c].excess(q);
                worst = worst.max(excess[j].abs());
            }
            if worst <= 0.01 * TOUCH || worst >= last {
                return (worst <= TOUCH).then_some(q);
            }
            last = worst;
            let lambda = solve_gram(&normals[..on.len()], &excess[..on.len()]);
            for j in 0..on.len() {
                q = along(q, normals[j], -lambda[j]);
            }
        }
    }

    /// Where no step shortens the rope, two carabiners have come so close
    /// that the rope between them, turning ever faster as it shortens, is
    /// what keeps Newton's steps from shortening it further: bring together
    /// the two with the shortest span between them that one place holds.
    /// Wrongly so, they part again ([`Chain::part`]), in the next solve if
    /// they parted in this one. Whether any came together.
    fn join_shortest(&mut self) -> bool {
        let shortest = (1..self.groups())
            .filter(|&s| self.meeting_place(s).is_some())
            .min_by(|&a, &b| self.len[a].total_cmp(&self.len[b]));
        match shortest {
            Some(s) if self.join(s) => {
                self.remeasure();
                true
            }
            _ => false,
        }
    }

    /// One place for groups `s - 1` and `s` within all their limits, if
    /// there is one where they are.
    fn meeting_place(&self, s: usize) -> Option<V3> {
        let (g0, g1) = (s - 1, s);
        let range = self.con_first[g0]..self.con_first[g1 + 1];
        let q = match (self.hold[g0], self.hold[g1]) {
            (Hold::Free, Hold::Free) => {
                let middle = scale(along(self.pos[g0], self.pos[g1], 1.0), 0.5);
                self.feasible(range.clone(), middle, true)?
            }
            (Hold::Free, _) => self.pos[g1],
            _ => self.pos[g0],
        };
        (!range.clone().any(|c| self.cons[c].excess(q) > 1e3 * TOUCH)).then_some(q)
    }

    /// Bring groups `s - 1` and `s` together into one, if one place holds
    /// both within all their limits. Whether it did.
    fn join(&mut self, s: usize) -> bool {
        let (g0, g1) = (s - 1, s);
        let Some(q) = self.meeting_place(s) else {
            return false;
        };
        self.pos[g0] = q;
        self.pos[g1] = q;
        self.store();
        self.joined[self.first[g1]] = true;
        self.regroup();
        true
    }

    /// Group the carabiners anew from what is kept per carabiner. One the
    /// device has pushed stays where it pushed it.
    fn regroup(&mut self) {
        let pushed = self.hold.first() == Some(&Hold::Pushed);
        self.build();
        if pushed {
            self.hold[0] = Hold::Pushed;
        }
    }

    /// Part the two carabiners that come together, of all that do, whose
    /// joint the forces pull on hardest past holding: the rope between them
    /// holds them together with up to its tension, and the lower one pushes
    /// the higher on along the rope, so that neither passes the other. One
    /// part moves, the other stays, and the limits of the one that moves
    /// take what they can. Whether any parted.
    fn part(&mut self) -> bool {
        let groups = self.groups();
        // How far beyond holding, the joint, the carabiners that move, and
        // the direction they move in.
        let mut best: Option<(f64, usize, std::ops::Range<usize>, V3)> = None;
        for g in 0..groups {
            let (a, b) = (self.first[g], self.first[g + 1]);
            if b - a < 2 || self.hold[g] == Hold::Pushed {
                continue;
            }
            let p = self.pos[g];
            let forward = self.dir[g];
            let top = if g + 1 < groups {
                self.dir[g + 1]
            } else {
                DOWN
            };
            for j in (a + 1..b).filter(|&j| !self.parted[j]) {
                for (part, rope, contact) in [(j..b, top, -1.0), (a..j, scale(forward, -1.0), 1.0)]
                {
                    if part.clone().any(|i| self.lengths[i] == 0.0) {
                        continue;
                    }
                    let slings = part.len() as f64;
                    let pull = along(rope, DOWN, self.weight * slings);
                    let mut normals: Vec<V3> = (self.con_first[g]..self.con_first[g + 1])
                        .map(|c| &self.cons[c])
                        .filter(|c| part.contains(&c.node) && c.excess(p) > -TOUCH)
                        .map(|c| c.outward(p))
                        .collect();
                    normals.push(scale(forward, contact));
                    let left = held_rest(&normals, pull);
                    let beyond = norm(left) - 1.0;
                    if beyond > BALANCE && best.as_ref().is_none_or(|(most, ..)| beyond > *most) {
                        best = Some((beyond, j, part, scale(left, 1.0 / norm(left))));
                    }
                }
            }
        }
        let Some((_, j, moving, direction)) = best else {
            return false;
        };
        self.parted[j] = true;
        self.store();
        self.joined[j] = false;
        let there = along(self.at[j], direction, PARTING);
        self.at[moving].fill(there);
        self.regroup();
        true
    }

    /// Past an outline: let go of lines of rock that no longer hold, and
    /// stop every carabiner that has gone into the rock where its swing
    /// meets it, held there by the line it touches. Works on what is kept
    /// per carabiner; whether anything changed.
    fn rock(&mut self, face: &Face, mounts: &[Mount]) -> bool {
        let mut changed = false;
        for i in self.skip..self.bolts.len() {
            if self.lengths[i] == 0.0 {
                continue;
            }
            let p = self.at[i];
            let end = [p[0], p[1]];
            let mut k = 0;
            while k < self.lines[i].len() {
                let line = self.lines[i][k];
                let touch = line.stop.touch;
                let still = face.still(&mounts[i], &line.stop, end);
                // A line let go of once in a solve holds for the rest of it.
                if still == Still::Holds || self.let_go.contains(&(i, touch)) {
                    k += 1;
                    continue;
                }
                self.let_go.push((i, touch));
                changed = true;
                if let Still::Becomes(stop) = still {
                    self.lines[i][k] = Line {
                        stop,
                        active: false,
                    };
                    k += 1;
                } else {
                    self.lines[i].remove(k);
                }
            }
            if !face.holds_back(&mounts[i], end) {
                continue;
            }
            let (bolt, here) = (self.bolts[i], self.start[i]);
            let Some(stop) = stop_at_rock(face, &mounts[i], bolt, here, p, &mut self.limits) else {
                continue;
            };
            let Some(touch) = face.touch(&mounts[i], [stop[0], stop[1]]) else {
                continue;
            };
            self.lines[i].push(Line {
                stop: touch,
                active: true,
            });
            self.start[i] = stop;
            let (mut a, mut b) = (i, i + 1);
            while a > self.skip && self.joined[a] {
                a -= 1;
            }
            while b < self.bolts.len() && self.joined[b] {
                b += 1;
            }
            self.at[a..b].fill(stop);
            changed = true;
        }
        if changed {
            self.regroup();
        }
        changed
    }

    /// Each carabiner's share of the load where several are at one place:
    /// by the pulls of their slings, or all on the bolts among them.
    fn share(&mut self) {
        for g in 0..self.groups() {
            let (a, b) = (self.first[g], self.first[g + 1]);
            let bolts = (a..b).filter(|&i| self.lengths[i] == 0.0).count();
            for (share, &length) in self.shares[a..b].iter_mut().zip(&self.lengths[a..b]) {
                *share = if bolts > 0 && length == 0.0 { 1.0 } else { 0.0 };
            }
            if bolts == 0 {
                for c in self.con_first[g]..self.con_first[g + 1] {
                    let con = &self.cons[c];
                    if con.kind == Kind::Sling && con.active && con.force > 0.0 {
                        self.shares[con.node] = con.force;
                    }
                }
            }
            let total: f64 = self.shares[a..b].iter().sum();
            for share in &mut self.shares[a..b] {
                *share = if total > 0.0 {
                    *share / total
                } else {
                    1.0 / (b - a) as f64
                };
            }
        }
    }
}

/// The forces along unit `normals` (pointing out of what they hold) that
/// best balance a pull of `-gradient`, by least squares.
fn multipliers(normals: &[V3], gradient: V3) -> [f64; 6] {
    let mut rhs = [0.0; 6];
    for (r, n) in rhs.iter_mut().zip(normals) {
        *r = -dot(*n, gradient);
    }
    if normals.len() < 2 {
        return rhs;
    }
    solve_gram(normals, &rhs[..normals.len()])
}

/// Solve `(N Nᵀ) x = r` for the rows `N` of unit `normals`, with a hair of
/// regularisation for normals that depend on each other.
fn solve_gram(normals: &[V3], r: &[f64]) -> [f64; 6] {
    let m = normals.len();
    let mut a = [[0.0; 7]; 6];
    for i in 0..m {
        for j in 0..m {
            a[i][j] = dot(normals[i], normals[j]);
        }
        a[i][i] += 1e-14;
        a[i][6] = r[i];
    }
    // Gaussian elimination; the matrix is positive definite.
    for col in 0..m {
        for row in col + 1..m {
            let f = a[row][col] / a[col][col];
            for k in col..7 {
                a[row][k] -= f * a[col][k];
            }
        }
    }
    let mut x = [0.0; 6];
    for row in (0..m).rev() {
        let mut sum = a[row][6];
        for k in row + 1..m {
            sum -= a[row][k] * x[k];
        }
        x[row] = sum / a[row][row];
    }
    x
}

/// What is left of `pull` once limits along unit `normals` (pointing out of
/// what they hold) take what they can, each only pushing back.
fn held_rest(normals: &[V3], pull: V3) -> V3 {
    let m = normals.len().min(6);
    let mut best = pull;
    for set in 1..(1usize << m) {
        let chosen: Vec<V3> = (0..m)
            .filter(|j| set & (1 << j) != 0)
            .map(|j| normals[j])
            .collect();
        let forces = multipliers(&chosen, scale(pull, -1.0));
        if chosen.len() > 3 || forces[..chosen.len()].iter().any(|&f| f < 0.0) {
            continue;
        }
        let rest = chosen
            .iter()
            .zip(&forces)
            .fold(pull, |rest, (n, &f)| along(rest, *n, -f));
        if norm(rest) < norm(best) {
            best = rest;
        }
    }
    best
}

/// An orthonormal basis of the directions square to all `normals`, and how
/// many there are.
fn complement(normals: &[V3]) -> ([V3; 3], usize) {
    let mut found = [[0.0; 3]; 3];
    let mut count = 0;
    for &n in normals {
        let v = found[..count]
            .iter()
            .fold(n, |v, e| along(v, *e, -dot(v, *e)));
        let l = norm(v);
        if l > 1e-9 && count < 3 {
            found[count] = scale(v, 1.0 / l);
            count += 1;
        }
    }
    match count {
        0 => ([[1.0, 0.0, 0.0], UP, [0.0, 0.0, 1.0]], 3),
        1 => {
            // Duff et al., "Building an orthonormal basis, revisited" (2017).
            let n = found[0];
            let sign = 1.0_f64.copysign(n[2]);
            let a = -1.0 / (sign + n[2]);
            let b = n[0] * n[1] * a;
            (
                [
                    [1.0 + sign * n[0] * n[0] * a, sign * b, -sign * n[0]],
                    [b, sign + n[1] * n[1] * a, -n[1]],
                    [0.0; 3],
                ],
                2,
            )
        }
        2 => {
            let (a, b) = (found[0], found[1]);
            let cross = [
                a[1] * b[2] - a[2] * b[1],
                a[2] * b[0] - a[0] * b[2],
                a[0] * b[1] - a[1] * b[0],
            ];
            ([cross, [0.0; 3], [0.0; 3]], 1)
        }
        _ => ([[0.0; 3]; 3], 0),
    }
}

/// The inverse of the symmetric `k`-by-`k` matrix `s`, if it is positive
/// definite.
fn invert(s: &M3, k: usize) -> Option<M3> {
    let mut inv = [[0.0; 3]; 3];
    match k {
        1 => {
            if s[0][0] <= 0.0 {
                return None;
            }
            inv[0][0] = 1.0 / s[0][0];
        }
        2 => {
            let det = s[0][0] * s[1][1] - s[0][1] * s[1][0];
            if s[0][0] <= 0.0 || det <= 0.0 {
                return None;
            }
            inv = [
                [s[1][1] / det, -s[0][1] / det, 0.0],
                [-s[1][0] / det, s[0][0] / det, 0.0],
                [0.0; 3],
            ];
        }
        _ => {
            let c00 = s[1][1] * s[2][2] - s[1][2] * s[2][1];
            let c01 = s[1][2] * s[2][0] - s[1][0] * s[2][2];
            let c02 = s[1][0] * s[2][1] - s[1][1] * s[2][0];
            let det = s[0][0] * c00 + s[0][1] * c01 + s[0][2] * c02;
            let minor = s[0][0] * s[1][1] - s[0][1] * s[1][0];
            if s[0][0] <= 0.0 || minor <= 0.0 || det <= 0.0 {
                return None;
            }
            let f = 1.0 / det;
            inv = [
                [
                    c00 * f,
                    (s[0][2] * s[2][1] - s[0][1] * s[2][2]) * f,
                    (s[0][1] * s[1][2] - s[0][2] * s[1][1]) * f,
                ],
                [
                    c01 * f,
                    (s[0][0] * s[2][2] - s[0][2] * s[2][0]) * f,
                    (s[0][2] * s[1][0] - s[0][0] * s[1][2]) * f,
                ],
                [
                    c02 * f,
                    (s[0][1] * s[2][0] - s[0][0] * s[2][1]) * f,
                    minor * f,
                ],
            ];
        }
    }
    Some(inv)
}

/// Where a quickdraw that swings about `bolt` from `here` toward `there`
/// stops against the rock of `face`: at the first angle where it meets the
/// rock, or `None` if it meets none. It swings at the reach `there` has in
/// the side view. The rock is the same at every distance along the wall,
/// so only the swing in the side view is stopped; the quickdraw keeps the
/// sideways reach it has at `there`. One that is in the rock already
/// (hanging down a slab) is turned to the nearest angle that is not.
pub(crate) fn stop_at_rock(
    face: &Face,
    mount: &Mount,
    bolt: V3,
    here: V3,
    there: V3,
    limits: &mut Vec<f64>,
) -> Option<V3> {
    use std::f64::consts::PI;
    let blocked = |c: V3| face.holds_back(mount, [c[0], c[1]]);
    if !blocked(there) {
        return None;
    }
    let reach = (there[0] - bolt[0]).hypot(there[1] - bolt[1]);
    if reach < 1e-9 {
        return None;
    }
    let at = |angle: f64| {
        [
            bolt[0] + reach * angle.cos(),
            bolt[1] + reach * angle.sin(),
            there[2],
        ]
    };
    let to = (there[1] - bolt[1]).atan2(there[0] - bolt[0]);
    let (hx, hy) = (here[0] - bolt[0], here[1] - bolt[1]);
    let from = hy.atan2(hx);
    // `free` is an angle out of the rock, `stopped` one in it.
    let (mut free, mut stopped) = if hx.hypot(hy) > 1e-9 && !blocked(at(from)) {
        // The short way round. Whether it lies in the rock changes only at
        // the limits of its swing: the first limit on the way after which
        // it does is where it stops.
        let mut turn = to - from;
        if turn > PI {
            turn -= 2.0 * PI;
        } else if turn < -PI {
            turn += 2.0 * PI;
        }
        let progress = |angle: f64| {
            let mut p = (angle - from) * turn.signum();
            while p <= 0.0 {
                p += 2.0 * PI;
            }
            while p > 2.0 * PI {
                p -= 2.0 * PI;
            }
            p
        };
        limits.clear();
        face.swing_limits(mount, reach, limits);
        for p in limits.iter_mut() {
            *p = progress(*p);
        }
        limits.retain(|&p| p < turn.abs());
        limits.push(turn.abs());
        limits.sort_by(f64::total_cmp);
        let angle = |p: f64| from + p * turn.signum();
        let mut last = 0.0;
        let mut found = (from, to);
        for &p in limits.iter() {
            if p - last < 1e-15 {
                continue;
            }
            if blocked(at(angle(0.5 * (last + p)))) {
                found = (angle(last), angle(0.5 * (last + p)));
                break;
            }
            last = p;
        }
        // At the limit itself it touches the rock; rounding may put it a
        // hair inside, which the halving below takes out.
        if !blocked(at(found.0)) {
            return Some(at(found.0));
        }
        (from, found.1)
    } else {
        let step = PI / 90.0;
        let mut found = None;
        'search: for k in 1..=90 {
            for sign in [1.0, -1.0] {
                let angle = to + sign * step * k as f64;
                if !blocked(at(angle)) {
                    found = Some((angle, angle - sign * step));
                    break 'search;
                }
            }
        }
        found?
    };
    for _ in 0..SWING_BISECTIONS {
        if (stopped - free).abs() * reach < SWING_TOLERANCE {
            break;
        }
        let middle = 0.5 * (free + stopped);
        if blocked(at(middle)) {
            stopped = middle;
        } else {
            free = middle;
        }
    }
    Some(at(free))
}

/// Halvings that find where a quickdraw meets the rock where its limits
/// do not tell, to within a tolerance in m.
const SWING_BISECTIONS: usize = 60;
const SWING_TOLERANCE: f64 = 1e-12;

#[cfg(test)]
mod tests {
    use super::*;

    fn add(a: V3, b: V3) -> V3 {
        along(a, b, 1.0)
    }

    /// Random numbers for test routes: a linear congruential generator.
    struct Lcg(u64);

    impl Lcg {
        fn next(&mut self) -> f64 {
            self.0 = self
                .0
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            (self.0 >> 11) as f64 / (1u64 << 53) as f64
        }
    }

    /// A route up a wall with `n` bolts that wander, some without a sling,
    /// none longer than `longest`.
    fn wandering(seed: u64, n: usize, longest: f64) -> (Vec<V3>, Vec<f64>) {
        let mut r = Lcg(seed);
        let mut bolts = Vec::new();
        let mut lengths = Vec::new();
        let mut y = 1.5;
        for _ in 0..n {
            y += 0.2 + 1.2 * r.next();
            bolts.push([2.0 * r.next() - 1.0, y, 0.6 * r.next() - 0.3]);
            lengths.push(if r.next() < 0.15 {
                0.0
            } else {
                0.1 + (longest - 0.1) * r.next()
            });
        }
        lengths[0] = lengths[0].max(0.1);
        (bolts, lengths)
    }

    /// The belay device, 0.3 m from the first carabiner in the plane z = 0.
    const DEVICE: Option<(V3, f64)> = Some(([0.0, 0.0, 1.0], 0.3));

    /// The largest force, per unit of rope tension, that no limit at hand
    /// balances on any free group of carabiners, and the most any limit is
    /// broken by, in m.
    fn imbalance(chain: &Chain, from: V3, push: Option<(V3, f64)>) -> (f64, f64) {
        let n = chain.at.len();
        let mut starts: Vec<usize> = (0..n).filter(|&i| i == 0 || !chain.joined[i]).collect();
        starts.push(n);
        let mut worst = 0.0_f64;
        let mut broken = 0.0_f64;
        for w in 0..starts.len() - 1 {
            let (a, b) = (starts[w], starts[w + 1]);
            let p = chain.at[a];
            for i in a..b {
                assert_eq!(chain.at[i], p);
                broken = broken.max(norm(sub(p, chain.bolts[i])) - chain.lengths[i]);
            }
            let across = |p: V3| [p[0] - from[0], p[1] - from[1], 0.0];
            if let (0, Some((_, short))) = (a, push) {
                broken = broken.max(short - norm(across(p)));
            }
            if (a..b).any(|i| chain.lengths[i] == 0.0) {
                continue;
            }
            let below = if a == 0 { from } else { chain.at[a - 1] };
            let unit = |v: V3| scale(v, 1.0 / norm(v));
            let mut pull = unit(sub(below, p));
            pull = add(
                pull,
                if b < n {
                    unit(sub(chain.at[b], p))
                } else {
                    DOWN
                },
            );
            pull = add(pull, scale(DOWN, chain.weight * (b - a) as f64));
            let mut normals = Vec::new();
            for i in a..b {
                let d = sub(p, chain.bolts[i]);
                if norm(d) >= chain.lengths[i] - 1e-9 {
                    normals.push(unit(d));
                }
            }
            if let (0, Some((_, short))) = (a, push) {
                if norm(across(p)) <= short + 1e-9 {
                    normals.push(scale(across(p), -1.0 / norm(across(p))));
                }
            }
            worst = worst.max(norm(held_rest(&normals, pull)));
        }
        (worst, broken)
    }

    #[test]
    fn the_pulls_balance_on_a_long_wandering_route() {
        for seed in 1..=40 {
            let (bolts, lengths) = wandering(seed, 30, 1.2);
            let mut chain = Chain::new(&bolts, &lengths, 0.002);
            let from = [0.5, 1.0, 0.0];
            let push = DEVICE;
            chain.solve(from, 0, push, None);
            let (worst, broken) = imbalance(&chain, from, push);
            assert!(worst < 1e-8, "seed {seed}: unbalanced by {worst:e}");
            assert!(
                broken < 1e-9,
                "seed {seed}: a sling stretched by {broken:e}"
            );
            assert_eq!(chain.stats.unbalanced, 0, "seed {seed}");
        }
    }

    #[test]
    fn there_is_one_place_for_the_carabiners_whatever_the_start() {
        // With no two carabiners touching, the least length of rope is the
        // only balance. (Touching ones keep their order, which depends on
        // where they came from: a start that brings two together may end
        // with them together.)
        for seed in 1..=20 {
            let (bolts, lengths) = wandering(seed, 12, 0.3);
            let from = [0.5, 1.0, 0.0];
            let mut hanging = Chain::new(&bolts, &lengths, 0.002);
            hanging.solve(from, 0, None, None);
            if hanging.joined.iter().any(|&j| j) {
                continue;
            }
            // Thrown about within their slings first.
            let mut thrown = Chain::new(&bolts, &lengths, 0.002);
            let mut r = Lcg(seed + 100);
            for i in 0..bolts.len() {
                let d = [r.next() - 0.5, r.next() - 0.5, r.next() - 0.5];
                thrown.at[i] = add(bolts[i], scale(d, lengths[i] * r.next() / norm(d)));
            }
            thrown.solve(from, 0, None, None);
            if thrown.joined.iter().any(|&j| j) {
                continue;
            }
            for i in 0..bolts.len() {
                let apart = norm(sub(hanging.at[i], thrown.at[i]));
                assert!(
                    apart < 1e-6,
                    "seed {seed}, quickdraw {i}: {apart:e} m apart"
                );
            }
        }
    }

    #[test]
    fn a_carabiner_hangs_along_the_pull_on_it() {
        // One quickdraw; rope in from below and to the side, out straight
        // down to the climber. The sling lines up with the pulls.
        let bolt = [0.0, 3.0, 0.0];
        let mut chain = Chain::new(&[bolt], &[0.25], 0.0);
        let from = [2.0, 0.0, 0.5];
        chain.solve(from, 0, None, None);
        let c = chain.at[0];
        let unit = |v: V3| scale(v, 1.0 / norm(v));
        let pull = add(unit(sub(from, c)), DOWN);
        let sling = unit(sub(c, bolt));
        assert!(norm(sub(sling, unit(pull))) < 1e-9, "{sling:?} {pull:?}");
        assert!((norm(sub(c, bolt)) - 0.25).abs() < 1e-12);
    }

    #[test]
    fn the_device_pushes_a_carabiner_up_its_slack_sling() {
        // The belayer under a long quickdraw: the device 0.3 m below the
        // carabiner pushes it up, the sling goes slack, and the carabiner
        // sits on the straight rope to the bolt above.
        let bolts = [[0.0, 3.0, 0.0], [0.4, 6.0, 0.0]];
        let mut chain = Chain::new(&bolts, &[1.0, 0.0], 0.002);
        let from = [0.0, 2.5, 0.0];
        let push = DEVICE;
        assert!(!chain.solve(from, 0, push, None));
        // 0.3 m from the device, on the straight rope to the bolt above.
        let c = chain.at[0];
        let up = sub(bolts[1], from);
        let expected = along(from, up, 0.3 / norm(up));
        assert!(norm(sub(c, expected)) < 1e-3, "{c:?}");
        assert!(norm(sub(c, bolts[0])) < 1.0 - 1e-3, "the sling is slack");
        let (worst, broken) = imbalance(&chain, from, push);
        assert!(worst < 1e-8 && broken < 1e-9, "{worst:e} {broken:e}");
        // The device going on up pushes it up the rope until the sling is
        // taut above the bolt. There the carabiner is pinned between sling
        // and device, and the device stops: the belayer is told, and stays
        // told.
        let mut y = 2.5;
        let mut stopped = None;
        while y < 3.75 {
            y += 0.001;
            if chain.solve([0.0, y, 0.0], 0, push, None) {
                stopped.get_or_insert(y);
            } else {
                assert!(stopped.is_none(), "{y}");
            }
        }
        let y = stopped.expect("the device stops");
        assert!(y > 3.68 && y < 3.71, "{y}");
        let c = chain.at[0];
        assert!(
            (norm(sub(c, bolts[0])) - 1.0).abs() < 1e-9 && c[1] > 3.99,
            "{c:?}"
        );
    }

    #[test]
    fn a_carabiner_on_its_sling_and_on_the_device_at_once_is_held_by_both() {
        // The carabiner hangs at its sling's full length and the device just
        // touches it, from below and from the side: two limits touched at
        // once, the case where a step can be stopped before it starts. The
        // rope pulls it into both, so both hold it, and it stays.
        let bolts = [[0.0, 3.0, 0.0], [0.4, 6.0, 0.0]];
        for (x, y) in [
            (0.0, -0.3_f64),
            (-0.3, 0.0),
            (0.3, 0.0),
            (0.2, -0.2),
            (-0.25, -0.1),
        ] {
            let from = [x, 2.0 + y, 0.0];
            let push = Some(([0.0, 0.0, 1.0], x.hypot(y)));
            let mut chain = Chain::new(&bolts, &[1.0, 0.0], 0.002);
            chain.solve(from, 0, push, None);
            let (worst, broken) = imbalance(&chain, from, push);
            assert!(
                worst < 1e-8 && broken < 1e-9,
                "{from:?}: {worst:e} {broken:e}"
            );
            assert_eq!(chain.stats.unbalanced, 0, "{from:?}");
            // A second solve from there changes nothing.
            let before = chain.at[0];
            chain.solve(from, 0, push, None);
            assert!(norm(sub(chain.at[0], before)) < 1e-12, "{from:?}");
        }
    }

    #[test]
    fn the_lower_carabiner_pushes_the_higher_and_they_part_again() {
        // Two long quickdraws on bolts close above each other, the rope
        // bending to a third bolt off to the side.
        let bolts = [[0.0, 3.0, 0.0], [0.0, 3.3, 0.0], [1.5, 7.0, 0.0]];
        let lengths = [1.0, 1.0, 0.0];
        let mut chain = Chain::new(&bolts, &lengths, 0.002);
        let at = |y: f64| [0.0, y, 0.0];
        chain.solve(at(0.5), 0, DEVICE, None);
        assert!(!chain.joined[1]);
        let low = chain.at[1][1];
        // The device comes up under both.
        let mut lift = 0.5;
        while lift < 3.5 {
            lift += 0.01;
            chain.solve(at(lift), 0, DEVICE, None);
            let (a, b) = (chain.at[0], chain.at[1]);
            // In order along the rope: never the lower above the higher.
            assert!(a[1] <= b[1] + 1e-9, "{lift}: {a:?} {b:?}");
            let (worst, broken) = imbalance(&chain, at(lift), DEVICE);
            assert!(
                worst < 1e-8 && broken < 1e-9,
                "{lift}: {worst:e} {broken:e}"
            );
        }
        assert!(chain.joined[1], "{:?}", chain.at);
        assert!(
            chain.at[1][1] > low + 0.5,
            "the higher went up: {:?}",
            chain.at
        );
        // And back down: they part.
        while lift > 0.5 {
            lift -= 0.01;
            chain.solve(at(lift), 0, DEVICE, None);
            let (worst, broken) = imbalance(&chain, at(lift), DEVICE);
            assert!(
                worst < 1e-8 && broken < 1e-9,
                "{lift}: {worst:e} {broken:e}"
            );
        }
        assert!(!chain.joined[1], "{:?}", chain.at);
        assert!((chain.at[1][1] - low).abs() < 1e-6);
    }
}
