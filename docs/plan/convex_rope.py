"""Prototype: the rope step as ONE convex minimisation.

Massless rope through fixed contacts with capstan friction. Per time step the
unknowns are the flows f[k] of unstretched rope through contact k (toward the
climber positive). Claim to test: the stick/slip capstan conditions are the
optimality conditions of

    F(f) = sum_i G_i(m_i0 + f_i - f_{i+1}) + sum_k b_k |f_k| + rho/2 sum f_k^2
    G_i'(m) = -psi(T_i(m)),   psi(T) = ln(T + a)         (plain capstan)
                              psi(T) = ((T + a)/T0)^q / q (mu ~ T^-q)
    b_k = mu_k * theta_k

G_i is convex because tension falls as a span gets more rope, so F is convex
and has one minimum; any descent method with a line search finds it. The
minimiser here is an active-set Newton method with a line search on F's
directional derivative (monotone along any line, so bisection is safe).

Compared with whipper main (the numbers are in engine-plan.md): fixed belay, carabiners on
the bolts, rigid masses, velocity Verlet for the climber.
"""
import math
import sys
import time

G = 9.81


class Rope:
    def __init__(self, omega1, omega3, delta, m=80.0, l=2.6):
        self.ea1 = m * omega1**2 * l
        self.ea3 = m * omega3**2 * l**3
        self.eta = 2.0 * m * delta * l


COBRA = Rope(8.6, 4.5, 8.6)


def route(side):
    """main's example route: belay (1,1), six bolts, climber 1.5 m above, 0.5 m slack."""
    offs = [0.0, 0.2, -0.1, 0.25, 0.0, 0.15]
    pts = [(1.0, 1.0)] + [(x * side, 3.0 + 2.0 * i) for i, x in enumerate(offs)]
    lengths, dirs = [], []
    for p, q in zip(pts, pts[1:]):
        d = (q[0] - p[0], q[1] - p[1])
        n = math.hypot(*d)
        lengths.append(n)
        dirs.append((d[0] / n, d[1] / n))
    dirs.append((0.0, -1.0))  # from the last carabiner straight down to the climber
    thetas = [math.acos(max(-1.0, min(1.0, a[0] * b[0] + a[1] * b[1]))) for a, b in zip(dirs, dirs[1:])]
    return lengths, thetas


class Chain:
    def __init__(self, rope, lengths, thetas, mu, q=0.0, a=1.0, t0=2000.0, rho=1.0):
        self.rope, self.q, self.a, self.t0, self.rho = rope, q, a, t0, rho
        self.L = list(lengths) + [2.0]         # last span: 1.5 m above + 0.5 m slack, just taut
        self.m = list(self.L)                  # unstretched rope per span
        self.eps = [0.0] * len(self.L)         # strain at the end of the last step
        self.T = [0.0] * len(self.L)
        self.b = [0.0] + [mu * th for th in thetas]   # contact k sits between span k-1 and k
        self.n = len(self.L)
        self.f = [0.0] * self.n                # f[0] is the device: locked here
        self.newton_iters = 0
        self.solves = 0
        self.fallbacks = 0
        self.worst_kkt = 0.0

    # --- material law -----------------------------------------------------
    def tension(self, i, m, visc):
        """Tension of span i holding m of rope, and -dT/dm (>= 0)."""
        r = self.rope
        e = self.L[i] / m - 1.0
        de = e - self.eps[i]
        t = r.ea1 * e + r.ea3 * e**3
        k = r.ea1 + 3.0 * r.ea3 * e * e
        if de < 0.0:                           # internal friction only while contracting
            t += visc * de
            k += visc
        if t <= 0.0:
            return 0.0, 0.0
        return t, k * self.L[i] / (m * m)

    def psi(self, t):
        x = t + self.a
        if self.q == 0.0:
            return math.log(x), 1.0 / x
        return (x / self.t0) ** self.q / self.q, (x / self.t0) ** (self.q - 1.0) / self.t0

    # --- F's gradient and curvature at flows f ------------------------------
    def evaluate(self, f, visc):
        n = self.n
        ps, w, ts = [0.0] * n, [0.0] * n, [0.0] * n
        for i in range(n):
            m = self.m[i] + f[i] - (f[i + 1] if i + 1 < n else 0.0)
            t, s = self.tension(i, m, visc)
            p, dp = self.psi(t)
            ps[i], w[i], ts[i] = p, dp * s, t
        g = [0.0] * n
        for k in range(1, n):
            g[k] = -ps[k] + ps[k - 1] + self.rho * f[k]
        return g, w, ts

    def kkt(self, f, g):
        worst = 0.0
        for k in range(1, self.n):
            if f[k] > 0.0:
                v = abs(g[k] + self.b[k])
            elif f[k] < 0.0:
                v = abs(g[k] - self.b[k])
            else:
                v = max(0.0, abs(g[k]) - self.b[k])
            worst = max(worst, v)
        return worst

    def room(self, f, d):
        """Largest step along d that leaves every span at least 30 % of its rope."""
        t = 1.0
        for i in range(self.n):
            m = self.m[i] + f[i] - (f[i + 1] if i + 1 < self.n else 0.0)
            dm = d[i] - (d[i + 1] if i + 1 < self.n else 0.0)
            if dm < 0.0:
                t = min(t, 0.7 * m / -dm)
        return t

    def solve(self, visc, tol=1e-9):
        # tol is in log-tension: a billionth of the tension. Tighter than about 2e-11 cannot be
        # reached at 0.1 ms steps, where a contracting span is so stiff that rounding decides.
        n = self.n
        f = list(self.f)                        # warm start: last step's flows
        f[0] = 0.0
        if self.room([0.0] * n, f) < 1.0:
            f = [0.0] * n
        self.solves += 1
        self.active = getattr(self, 'active', 0)
        counted = False
        for it in range(60):
            g, w, ts = self.evaluate(f, visc)
            if self.kkt(f, g) <= tol:
                break
            self.newton_iters += 1
            if not counted:
                self.active += 1
                counted = True
            # active set and residual
            s = [0] * n
            r = [0.0] * n
            for k in range(1, n):
                if f[k] > 0.0 or (f[k] == 0.0 and g[k] < -self.b[k]):
                    s[k] = 1
                elif f[k] < 0.0 or (f[k] == 0.0 and g[k] > self.b[k]):
                    s[k] = -1
                r[k] = g[k] + s[k] * self.b[k] if s[k] else 0.0
            # Newton direction: tridiagonal, stuck contacts held (Thomas algorithm)
            diag = [1.0] * n
            low = [0.0] * n
            up = [0.0] * n
            rhs = [0.0] * n
            for k in range(1, n):
                if s[k]:
                    diag[k] = w[k] + w[k - 1] + self.rho
                    rhs[k] = -r[k]
                    if k + 1 < n and s[k + 1]:
                        up[k] = -w[k]
                    if k - 1 >= 1 and s[k - 1]:
                        low[k] = -w[k - 1]
            for k in range(1, n):
                fac = low[k] / diag[k - 1]
                diag[k] -= fac * up[k - 1]
                rhs[k] -= fac * rhs[k - 1]
            d = [0.0] * n
            d[n - 1] = rhs[n - 1] / diag[n - 1]
            for k in range(n - 2, 0, -1):
                d[k] = (rhs[k] - up[k] * d[k + 1]) / diag[k]
            # how far: not past a contact's reversal, not past the minimum along d
            t = self.room(f, d)
            hit = -1
            for k in range(1, n):
                if s[k] and f[k] != 0.0 and (f[k] + t * d[k]) * s[k] < 0.0:
                    tk = -f[k] / d[k]
                    if tk < t:
                        t, hit = tk, k
                if s[k] and f[k] == 0.0 and d[k] * s[k] < 0.0:
                    d[k] = 0.0

            def slope(tt):
                ff = [f[k] + tt * d[k] for k in range(n)]
                gg, _, _ = self.evaluate(ff, visc)
                return sum((gg[k] + s[k] * self.b[k]) * d[k] for k in range(1, n) if s[k])

            if slope(t) > 0.0:                  # overshoot: the minimum lies before t
                lo, hi = 0.0, t
                for _ in range(60):
                    mid = 0.5 * (lo + hi)
                    if slope(mid) > 0.0:
                        hi = mid
                    else:
                        lo = mid
                    if hi - lo < 1e-14 * t:
                        break
                t, hit = lo if lo > 0.0 else hi, -1
            f = [f[k] + t * d[k] for k in range(n)]
            if hit >= 0:
                f[hit] = 0.0
        else:
            self.fallbacks += 1
            f = self.coordinate_descent(f, visc, tol)
        g, w, ts = self.evaluate(f, visc)
        self.worst_kkt = max(self.worst_kkt, self.kkt(f, g))
        self.f = f
        return f, ts

    def coordinate_descent(self, f, visc, tol):
        """Guaranteed fallback: exact minimisation over one flow at a time."""
        n = self.n
        for _ in range(20000):
            for k in range(1, n):
                def gk(x):
                    ff = list(f)
                    ff[k] = x
                    return self.evaluate(ff, visc)[0][k]
                g0 = gk(0.0)
                if abs(g0) <= self.b[k]:
                    f[k] = 0.0
                    continue
                sgn = 1.0 if g0 < -self.b[k] else -1.0
                lim_lo = self.m[k - 1] + f[k - 1]            # rope span k-1 can give
                lim_hi = self.m[k] - (f[k + 1] if k + 1 < n else 0.0)
                hi = 0.7 * (lim_lo if sgn > 0 else lim_hi)
                lo = 0.0
                for _ in range(80):
                    mid = 0.5 * (lo + hi)
                    if (gk(sgn * mid) + sgn * self.b[k]) * sgn < 0.0:
                        lo = mid
                    else:
                        hi = mid
                f[k] = sgn * 0.5 * (lo + hi)
            if self.kkt(f, self.evaluate(f, visc)[0]) <= tol:
                break
        return f

    def commit(self, f, ts):
        n = self.n
        for i in range(n):
            self.m[i] += f[i] - (f[i + 1] if i + 1 < n else 0.0)
            self.eps[i] = max(self.L[i] / self.m[i] - 1.0, -0.999) if ts[i] > 0.0 else min(self.L[i] / self.m[i] - 1.0, self.eps[i])
            self.eps[i] = self.L[i] / self.m[i] - 1.0
        self.T = ts


def fall(dt, mu, q, side, t_end=3.0, mass=80.0, a=1.0):
    lengths, thetas = route(side)
    # the trace of slip drag that settles slack rope: 0.01 N s/m against a kilonewton, as in main
    c = Chain(COBRA, lengths, thetas, mu, q=q, a=a, rho=1e-5 / dt)
    below, speed = 2.0, math.sqrt(2.0 * G * 3.5)
    visc = COBRA.eta / dt
    peak_c = peak_b = t_peak = 0.0
    lowest = below
    steps = round(t_end / dt)
    trace = {}
    start = time.perf_counter()
    for step in range(steps):
        acc = G - c.T[-1] / mass
        below += speed * dt + 0.5 * acc * dt * dt
        c.L[-1] = below
        f, ts = c.solve(visc)
        c.commit(f, ts)
        speed += 0.5 * (acc + G - ts[-1] / mass) * dt
        t = (step + 1) * dt
        if ts[-1] > peak_c:
            peak_c, t_peak = ts[-1], t
            at_peak = list(ts)
        peak_b = max(peak_b, ts[0])
        lowest = max(lowest, below)
        key = round(t * 10)
        if abs(t * 10 - key) < 1e-9:
            trace[key] = (ts[-1], ts[0])
    secs = time.perf_counter() - start
    return dict(dt=dt, climber=peak_c, t_peak=t_peak, belay=peak_b, fall=3.5 + lowest - 2.0, at_peak=at_peak,
                m_end=list(c.m), iters=c.newton_iters / c.solves, active_iters=c.newton_iters / max(1, c.active), fallbacks=c.fallbacks, kkt=c.worst_kkt,
                trace=trace, secs=secs)


if __name__ == "__main__":
    cases = [(0.17, 0.0, 1.0), (0.17, 0.0, 4.0), (0.35, 0.0, 4.0), (0.17, 0.22, 4.0)]
    for mu, q, side in cases:
        print(f"== mu {mu} exponent {q} sideways x{side}")
        for dt in (1e-4, 1e-3, 5e-3):
            r = fall(dt, mu, q, side)
            print(f"dt {dt:.0e}: climber {r['climber']:.2f} N at {r['t_peak']:.4f} s, belay {r['belay']:.2f} N, "
                  f"fall {r['fall']:.4f} m, Newton steps per step that slips {r['active_iters']:.2f}, "
                  f"fallbacks {r['fallbacks']}, worst misfit {r['kkt']:.1e}, {r['secs']:.1f} s in Python")
            if dt == 1e-3:
                print("   tensions at peak", [round(x, 1) for x in r["at_peak"]])
                print("   materials at end", [round(x, 5) for x in r["m_end"]])
                print("   trace", " ".join(f"[{k/10:.2f} {v[0]:.1f} {v[1]:.1f}]" for k, v in sorted(r["trace"].items()) if k % 1 == 0 and k <= 16))
        sys.stdout.flush()
