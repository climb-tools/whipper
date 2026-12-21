# Literature survey: dynamic climbing-rope constitutive models, fall-arrest dynamics, measured data

Prepared for the "whipper" engine (Rust; rope law after Leuthäusser 2017: T = EA1·ε + EA3·ε³ + η·ε̇·Φ(−ε̇), massless rope).
Local copies: `data/external/literature/papers_rope/` (PDF + `pdftotext -layout` .txt).
Status tags: READ IN FULL / ABSTRACT ONLY / SEARCH SNIPPET ONLY. UNVERIFIED = could not confirm from a primary source.
Notation: k = EA/L (spring constant of a rope length L), ε = y/L, f = h/L fall factor, v0 = sqrt(2gh), ρ = e^{μα} (capstan ratio at a runner).

---------------------------------------------------------------------------------------------------

## A. Leuthäusser (sigmadewe.com) — all papers read in full

Site index (`www.sigmadewe.com/bergsportphysik.html`) lists: Part 1 "Physics of a climbing rope" (= SEILPHYSIK.pdf, English, Dec 2015, the preprint of the 2017 IMechE paper), Part 2 "impact forces, fall factors and rope drag", Part 3 "inner and outer friction, rope control and experiments" (German 2012; English version archived 2021), Part 4 "fracture" (2018, = IMechE 2019 paper), "belayer who can be lifted" (2021, = IMechE 2021 paper), "Two simple formulas" (2022), "Die allgegenwärtige Fangstoßformel" (2015), "Frictional mechanics of knots" (2023/24, Arch. Appl. Mech.; not relevant to rope law), plus an older 2010 "Viscoelastic theory of climbing ropes" (archived as Physics_of_climbing_ropes.pdf). Nothing newer than 2022 on ropes/falls was found on the site (checked Dec 2026).

The published IMechE papers themselves (doi 10.1177/1754337116651184, 10.1177/1754337118813408, 10.1177/1754337121992616) are closed access (OpenAlex: oa_status closed, no repository copy); sagepub blocks bots. The sigmadewe PDFs are the author's preprints; the site states that the 2017 paper is "a more detailed form" of SEILPHYSIK.pdf. Any differences in the fitted numbers between preprint and journal version are UNVERIFIED.

### A1. Leuthäusser U., "The Physics of a Climbing Rope", preprint Dec 2015 (journal: "The physics of a climbing rope under a heavy dynamic load", Proc IMechE Part P 231(2):125-135, 2017, first online 16 Jun 2016)
- Copy: https://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/SEILPHYSIK.pdf → `papers_rope/LEU_SEILPHYSIK.pdf/.txt`. READ IN FULL (preprint; journal version not accessible).
- Data: UIAA drop tests by IFT, Universität Stuttgart (2012), force sampled every 0.5 ms. Edelrid Cobra 10.3 mm: Fmax = 9.2 kN at t1 ≈ 160 ms after rope engagement; ymax = 1.14 m (integrated from F(t) via m·ÿ = mg − F, v0 = sqrt(2g·4.6)). Beal Joker 9.1: Fmax = 8.1 kN, ymax = 1.36 m. UIAA: m = 80 kg, free fall 4.6 m, L = 2.6 m, f = 1.77.
- Key observations: (i) F(y) rises linearly at first and has POSITIVE curvature almost up to Fmax (any viscous model with damping from t=0 gives negative curvature, eq. 3.11: F ≈ H0·y − Ḣ0·y²/(2v0)); (ii) the lag between force max and elongation max is tiny (Δt/t1 = 0.157); (iii) frictionless HO for t<t1 + Kelvin model for t>t1 fits much better than SLS, Kelvin or HO alone. Interpretation: adiabatic (entropy-elastic) stretching, heat released only after the force maximum, "Otto cycle" hysteresis.
- Final model (eq. 6.5): ÿ + 2δ·ẏ·Φ(−ẏ) + ω1²·y + ω3²·y³ = g, rope tension F = k1·y + k3·y³ + 2mδ·ẏ·Φ(−ẏ), k1 = mω1², k3 = mω3², c = 2mδ. Φ is the Heaviside step; damping acts only while the rope contracts (ẏ<0). He notes Φ could be smoothed (removes small cusp at t1) but judged unnecessary.
- Fitted parameters (m = 80 kg, L = 2.6 m; table p.17):

| rope | ω1 [1/s] | ω3 [1/(m·s)] | δ [1/s] | ω3/ω1 [1/m] |
|---|---|---|---|---|
| Edelrid Cobra 10.3 | 8.6 | 4.5 | 8.6 | 0.523 |
| Beal Joker 9.1 | 7.1 | 3.7 | 7.4 | 0.521 |

  Converted by me (k1 = mω1², k3 = mω3², c = 2mδ; EA1 = k1·L, EA3 = k3·L³, η = c·L):
  Cobra: k1 = 5917 N/m, EA1 = 15.4 kN; k3 = 1620 N/m³, EA3 = 28.5 kN; c = 1376 N·s/m, η = 3.58 kN·s.
  Joker: k1 = 4033 N/m, EA1 = 10.5 kN; k3 = 1095 N/m³, EA3 = 19.2 kN; c = 1184 N·s/m, η = 3.08 kN·s.
  Note: δ = ω1 for Cobra → exactly critical damping on the return stroke (for the linear part).
  Static elongation predicted g/ω1² = 5 % of L (Cobra) vs ~7 % observed — the model's static stiffness is too high (fast-load stiffness used for slow load).
- Scaling with L and m: he treats E1, E3, η as material constants (k ∝ 1/L for linear term; the cubic term in strain: F = EA1·ε + EA3·ε³, so k3 = EA3/L³). With the cubic term Fmax/m is no longer a function of f/m only (eq. 6.11): Fmax ≈ mg + sqrt(m²v0²Ω² + g²m²) with Ω² = ω1² + (3/2)(ω3²v0²/ω1²) + 4gω3²v0/ω1³. Validated against C. Weber "What heavy climbers need to know" (safeclimbing.org) drop tests with m = 80, 91, 102, 114, 125, 137 kg and varied f (Fig. 6.6, agreement shown graphically only; the linear HO formula fails because data do not collapse onto f/m). Approximation error < 8 %.
- Rope mass / waves (ch. 7): lumped chain → wave equation ü − c_s²u'' = g, c_s = sqrt(E/ρ), with end condition ü(L) + (EQ/m)u'(L) = g. Eigen-equation κL·tan(κL) = m_rope/m. Mode 1 = the ordinary HO (ω1 = sqrt(EQ/(mL))); mode 2 ω2 ≈ (π/L)·sqrt(E/ρ), ratio ω2/ω1 = π·sqrt(m/m_rope). With m_rope = 177 g (2.6 m Cobra): predicted ω2 = 574 1/s vs measured 580 1/s early in the fall; near Fmax measured 740 1/s (+27.5 %, explained by the cubic stiffening, predicted +29 %). Small-m_rope result: ü(L,t) ≈ −v0ω1 sin(ω1t) − (3/π)·v0ω1·sqrt(m_rope/m)·sin(πω1·sqrt(m/m_rope)·t); he states the amplitude ratio ≈ 0.045 (consistent with the data). So the second-mode ripple is ~5 % of the main acceleration amplitude. Conclusion: rope mass only produces a small high-frequency ripple; massless rope is fine for peak force in the UIAA test. He gives no criterion for when the massless assumption fails; from his formulas the correction scales with m_rope/m (for 60 m of 62 g/m rope, m_rope/m ≈ 0.05 → still small for the end mass, but wave transit time L/c_s becomes comparable to the loading time, see section C).
- Appendix: exact SLS at critical point (k1 = k2/8, γ = ω/3) gives Fmax = 0.672·m·v0²/ymax and dissipates 38 % of the energy before Fmax — cannot fit the measured curve.
- Limits: two ropes, one drop configuration each (plus Weber's Fmax-only data); no rope-out longer than 2.6 m; fixed anchor (no belayer, no runner friction); fitted, not derived from EN 892 numbers; static elongation not reproduced.

### A2. Leuthäusser U., "Viscoelastic Theory of Climbing Ropes", Version 2, 1 Dec 2010 (archived as Physics_of_climbing_ropes.pdf)
- Copy: https://web.archive.org/web/20120325084143id_/http://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/Physics_of_climbing_ropes.pdf → `papers_rope/LEU_arch_Physics_of_climbing_ropes_2012.pdf/.txt`. READ IN FULL (key sections).
- Model: SLS = spring k2 in series with Kelvin element (k1 ∥ η). Equation: τ(m·y''' + k2·ẏ) + (m·ÿ + K·y) = mg, K = k1k2/(k1+k2), τ = η/(k1+k2). Static elongation mg/K, instantaneous stiffness k2. Relaxation kernel G(t) = K + (k2 − K)e^{−t/τ}.
- **Only source found that inverts the three EN 892 catalogue numbers (impact force, dynamic elongation, static elongation) into a full rope model.** Table p.17 for 16 commercial single ropes (all at UIAA conditions, L = 2.6 m, m = 80 kg); example rows and the mean:

| Fimpact [N] | dyn. el. | stat. el. | k2 [N/m] | k1 [N/m] | K [N/m] | η [kg/s] | κ [1/s] | t(Fmax) [s] | t(ymax) [s] | E_diss(t_ymax)/E0 |
|---|---|---|---|---|---|---|---|---|---|---|
| 7100 | 38.0 % | 9.7 % | 11960 | 4206 | 3112 | 1640 | 3.65 | 0.123 | 0.170 | 0.63 |
| 8000 | 34.0 % | 7.4 % | 14140 | 5733 | 4079 | 2040 | 3.47 | 0.114 | 0.151 | 0.565 |
| 8800 | 31.1 % | 7.6 % | 16140 | 5268 | 3972 | 2580 | 3.13 | 0.107 | 0.137 | 0.539 |
| 9500 | 29.0 % | 7.0 % | 17980 | 5673 | 4312 | 3060 | 2.94 | 0.101 | 0.127 | 0.498 |
| mean (16 ropes) 8532 | 33 % | 8.0 % | 15081 | 5167 | 3842 | 2590 | 3.02 | 0.11 | 0.14 | 0.53 |

  k2/k1 ≈ 2.9 for all ropes (regression k2 = 2.92·k1, correlation 0.83); η uncorrelated with k. "Generic rope": ystat/L = 0.08, k2 = 14000 N/m, η = 2500 kg/s → k1 = 5165, τ = 0.13 s, K = 3773.
- Equation of state including friction: Fmax·(1 + (1/3)·v0Δt/(ymax − v0Δt)) = 2mg + m·v0²/ymax, Δt = m/η = phase lag between Fmax and ymax.
- Scaling: η ∝ 1/L, κ independent of L, κ/ω2 ∝ sqrt(L): at constant f a longer rope gives LOWER impact force (scale invariance of the HO formula broken by damping) — graph for f = 2, L = 0–25 m: Fmax falls from ~8.5 kN to ~6 kN (read off figure, approximate).
- Later superseded by A1 (he concluded damping from t = 0 is inconsistent with the measured curve shape). But the SLS-from-catalogue inversion remains the only published recipe of its kind.

### A3. Leuthäusser U., "Physics of climbing ropes: impact forces, fall factors and rope drag", Version 3, 12 Jul 2016 (Part 2)
- Copy: https://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/Physics_of_climbing_ropes_Part_2.pdf → `papers_rope/LEU_Physics_of_climbing_ropes_Part_2.*`. READ IN FULL.
- Massless linear rope, n−1 runners with capstan friction ρi = e^{μαi}, quasi-static force balance at every runner during loading: k_{i+1}(x_{i+1}−x_i)·e^{−μα_i} = k_i(x_i − x_{i−1}). Result: m·ẍn + k_eff(xn − x0) = mg with 1/k_eff = Σ, i.e. **k_eff = EA/l_eff, l_eff = l_n + l_{n−1}/ρ_{n−1} + l_{n−2}/(ρ_{n−1}ρ_{n−2}) + … + l_1/(ρ_1…ρ_{n−1})** (segments below a runner count less, by the product of capstan ratios above them). Effective fall factor f_eff = h/l_eff. Impact force formula unchanged with k_eff.
- Belay force: F_B,max = F_max·exp(−μΣα_i). Force on last runner: F_LPP,max = F_max(1 + e^{−μα_{n−1}}) = 1.46·F_max for μ = 0.25, α = π (his numbers). UIAA: runner friction changes k by only ~6 % (l1 = 0.3 m).
- Rope drag: F_D = γ Σ l_i cos β_i Π_{j≥i} ρ_j (exponential in total deflection).
- Appendix A: with one runner and Coulomb friction, sticking/sliding analysis (x1 stays constant (stick) between the turn-around of the climber side and a later time; then jumps to v1 = k2 v2/(ρk1+k2)). Direction-dependent friction is omitted in the main text ("only valid for short times" up to the force maximum).
- Limits: no validation data in this part; massless rope, linear, fixed belayer; μ = 0.25 assumed.

### A4. Leuthäusser U., "Seilphysik 3: innere und äußere Reibung, Seilkontrolle und Experimente", Version 1, 28 Mar 2012 (English version "Physics of climbing ropes Part 3" archived 2021)
- Copies: https://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/Seilphysik_Teil_3.pdf → `papers_rope/LEU_Seilphysik_Teil_3.*` (READ IN FULL); English archived copy `papers_rope/LEU_arch_Physics_of_climbing_ropes_Part_3_engl.*` (same content, not re-read).
- **The only Leuthäusser paper with a full lead-fall system (rope both sides of a runner, internal damping, Coulomb/capstan friction at the runner, belayer slip input y0(t)) validated against time histories of all three forces.**
- Model: SLS on each side of the runner with length-scaled parameters k_ij = qE_i/L_j, η_j = qη/L_j; optional small rope mass m_f at the runner (< 0.06 kg, set to 0 — results identical for y22, v22, a22 but m_f introduces stiff oscillations). Dissipation function includes the runner term ẏ21(ρ−1)·min(F_S, F_R) → friction R = −sgn(ẏ21)(ρ−1)·min(F_S,F_R). With m_f = 0 the runner position y21 follows three branches: sliding toward belayer (F_R = ρF_S), sticking (ẏ21 = 0, between t1 and t2), sliding back (F_S = ρF_R). Climber-side tension F_R ("Fangstoß"), belay side F_S, runner F_U = F_R + F_S.
- Short-time result: with a runner, the belay-side parameters are effectively multiplied by ρ (k'11 = ρk11, k'21 = ρk21, η'1 = ρη1) — runner friction acts as if the rope below it were stiffer and more viscous.
- **Validation: DAV Sicherheitsforschung drop tests (Chris Semmel, Garmisch 2011)**: m = 82 kg, v0 = 9.185 m/s (≈ 4.3 m free fall), L1 = 6.95 m (belay→runner), L2 = 3.4 m (runner→mass), L = 10.35 m, ρ = 1.46 (μ ≈ 0.12 for α = π). One parameter set fits all tests: k2 = 3.2·10³ N/m, k1 = 1.8·10³ N/m, η = 0.8·10³ N·s/m (values for the whole 10.35 m) ↔ E2 = 0.42 GPa, E1 = 0.24 GPa, η = 0.1 GPa·s. Test 3 (≈ no slip): measured and calculated F_R, F_S, F_U vs time agree (figure; peaks read from the plot ≈ F_U 7.5 kN, F_R ≈ 4.5–5 kN, F_S ≈ 3 kN — read off a figure, approximate). Measured F_R/F_S = ρ before velocity reversal, 1/ρ after — confirms capstan model. Tests 29, 19, 11, 24 with rope slip through the belay device of 0.44, 0.51, 0.72, 0.91 m: theory with the measured slip as input reproduces F_R, F_S (peaks ≈ 3–3.5 kN). 27 tests total: impact-force reduction vs slip s scatters 0.6–1.0, always above the theoretical optimum curve.
- Notable: here a LINEAR SLS with damping from t = 0 fits a f ≈ 0.4 lead-type fall well — in conflict with the 2015/2017 claim that damping must be delayed (that claim was derived from the f = 1.77 UIAA test). The same rope's E2 (0.42 GPa) is close to the UIAA-derived dynamic modulus estimate.
- Energy split: external (runner) friction dissipates ~1/3 of the energy in this configuration.
- Belay control (section 6): optimal slip program (start t0, stop te, constant speed u) for HO; analytic approximation F_R,max(s) ≈ [mg + sqrt(m²v0²ω² + m²g²)]·(1 − (0.87·ω/v0 − 1.12·g/v0²)·s); reductions saturate beyond s ≈ 1 m; optimal stop near the force maximum (te ≈ π/(2ω)). Body belay: F = m_red·2g + sqrt(m_red²Ω²(v0−u)² + (2g m_red)²), m_red = m m0/(m+m0), Ω² = k/m_red (u = belayer jump speed).
- Slack (eq. 6.12): F with slack δ: f → f + (1−f)·δ/L, slack reduces Fmax only for f > 1.

### A5. Leuthäusser U., "The mechanics of a climbing fall with a belayer who can be lifted", Jan 2021 (Proc IMechE P, 2021, doi 10.1177/1754337121992616)
- Copy: https://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/The_mechanics_of_a_climbing_fall_with_a_belayer_who_can_be_lifted.pdf → `papers_rope/LEU_The_mechanics_of_a_climbing_fall_with_a_belayer_who_can_be_lifted.*`. READ IN FULL (some symbols lost in pdftotext; formulas below re-derived where marked).
- Linear massless rope, climber m1, belayer m0 free to move up but constrained x0 ≥ 0 (ground). Relative coordinate d = x1 − x0 obeys d̈ + Ω²d = 2g, Ω² = k/m_r, m_r = m0m1/(m0+m1); centre of mass is an Atwood machine. Exact piecewise solution: belayer takes off at t0 when k·x1 = m0g (t0 ≈ m0g/(k·v1(0))); no take-off if m0 > m1·sqrt(1 + v1²Ω²/(2g)²)-type bound (garbled in text).
- Unconstrained max force: F_max^u = 2m_r g + sqrt((2m_r g)² + 2g m_r·EQ·f·…) (eq. 6b: F = 2m_r g + sqrt((2g m_r)² + 2g m_r EQ f)); excellent approximation (< 2.6 % error for 0.5 < m1/m0 < 1.5). Large falls: F/F_fp ≈ sqrt(m_r/m1) = 1/sqrt(1 + m1/m0) → 0.71 for equal masses.
- With top-runner friction (κ = e^{−μθ}): segment stiffnesses k0 = kL/(L − h/2), k1 = kL/(h/2); my re-derivation of the garbled eq. (20): k_κ = k0k1/(k0 + κk1), Ω² = k_κ(m0 + κm1)/(m0m1); F_C,max = F̂ + m1g-type expressions (eqs. 22). Ratio F/F_fp ≈ 1/sqrt(1 + κ m1/m0) (eq. 23). Stopping: belayer lifted s_max = h·κm1²/(m0² − κ²m1²) (my reading of eq. 26), fall held only if m0 > κ·m1; allowed fall factors f < (1 − …)·… (eq. 27, uses static stretch λ ≈ 6–8 %).
- Angle α of belayer to runner: replace g by g(1 + cos α)/… and m0 by m0 cos α (correction small).
- Body stiffness estimate: k_body ≥ ~2·10⁶ N/m vs rope ~10⁴ N/m → body stores ~1 % of energy (neglected).
- **Validation vs Petzl "Forces at work in a real fall" (Sep 2020)** — Table 1 (m0 = m1 = 80 kg, EQ = 12.7 kN chosen for all, μ = 0.125 → κ = 0.7 (tests 1,2), 0.55 (test 3)):

| | test 1 | test 2 | test 3 |
|---|---|---|---|
| rope out L [m] | 6.9 | 3 | 3.6 |
| fall height h [m] | 2 | 2 | 3.6 |
| f | 0.29 | 0.67 | 1 |
| angle belayer–first runner | ~18° | ~27° | ~34° |
| measured max force climber [kN] | ~2.5 | ~3 | ~4 |
| measured max force belayer [kN] | ~1.5 | ~2 | ~2 |
| calc. climber [kN] | 2.40 | 3.19 | 4.21 |
| calc. belayer [kN] | 1.49 | 2.13 | 2.09 |
| calc. rope tension max [kN] | 3.19 | 3.97 | 4.99 |
| calc. climber, fixed belay [kN] | 2.88 | 4.15 | 5.13 |

  Tests 2 and 3 used a belayer lanyard (multi-pitch); test 3 needed higher friction. Agreement within a few % for test 1, but EQ and μ were chosen, not measured, and Petzl's values are approximate ("~"). Note EQ = 12.7 kN is lower than A1's EA1 = 15.4 kN (Cobra) — different rope (UNVERIFIED which rope Petzl used).

### A6. Leuthäusser U., "Two simple formulas for climbing fall forces for static and dynamic belays", July 2022
- Copy: https://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/Two_simple_formulas_for_climbing_fall_forces_for_static_and_dynamic_belays.pdf → `papers_rope/LEU_Two_simple_formulas_*`. READ IN FULL.
- Fixed point: Fmax = m1g + sqrt(2m1g·f·EA + (m1g)²). EA from the catalogue impact force: EA = (F_norm/f_norm)·(F_norm/(2g m_norm) − 1) → 16.1–26.5 kN for F_norm 7.6–9.5 kN. These EA give static elongation 3–5 %, much lower than the observed 6–8 % (dynamic vs static modulus).
- Moving belayer: F̂ = 2m_r g + sqrt(2m_r g·f·EA + (2m_r g)²); large falls F̂/F = sqrt(m0/(m0+m1)); belayer jump with v0(0): multiply the sqrt term's f by (1 − v0(0)/v1(0))²; e.g. 2.5 m/s jump for a 2 m fall gives a further ~40 % reduction (theory only).
- Belayer offset angle α: m0 → m0 cos α.

### A7. Leuthäusser U., "Die allgegenwärtige Fangstoßformel für ein Kletterseil", Sep 2015 (German; English version archived 2021)
- Copy: https://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/Die_allgegenw%C3%A4rtige_Fangsto%C3%9Fformel_f%C3%BCr_ein_Kletterseil.pdf → `papers_rope/LEU_Die_allgegenw_rtige_*`. READ IN FULL.
- Collection of closed forms: (6) HO impact formula; EA ≈ 18.5 kN for 8 kN impact force, HO predicts ymax/L ≈ 43 % vs measured ~35 %; static ~8 % gives EA ≈ 9.8 kN ("one modulus cannot describe both"). Slack s: f → (h+s)/(L+s). One runner with friction: f_eff = ρf/(1 + (ρ−1)f/2); F_U = (1 + 1/ρ)F; F_S = F/ρ; energy dissipated at runner up to max stretch E_diss/mgh = (2−f)(ρ−1)/(ρ(2 + f(ρ−1)))-type (eq. 16'), vanishes at f = 2 (why runner friction is negligible in the UIAA test) and can exceed the stored elastic energy at small f. Maxwell model: Fmax ≈ mg + sqrt(2mgEA·f·e^{−π/(2Q)} + m²g²), Q = ω/(2κ); typical Q ~ 2. Maxwell element as a dynamic brake: slip distance S = m v0/c; reduction ≈ exp(−(π/4)(S/h)(F0/mg)). Oblique fall: Fmax ≤ straight-fall value for θ0 ≤ 30°; pure traverse fall 2mg ≤ F ≤ 3mg.
- Uses μ ≈ 0.35 steel–nylon in this text (vs 0.12–0.13 fitted in A4/A5).

### A8. Leuthäusser U., "The fracture of a climbing rope: a phenomenological approach", Sept 2018 (Proc IMechE P 2019, doi 10.1177/1754337118813408)
- Copy: https://www.sigmadewe.com/fileadmin/user_upload/pdf-Dateien/Physics_of_climbing_ropes_-_part_4.pdf → `papers_rope/LEU_Physics_of_climbing_ropes_-_part_4.*`. READ IN FULL.
- Elastic law in terms of z = x/Le (Le = maximum elastic elongation ∝ L): F = a1·z + a3·z³ (cubic truncation of the inverse Langevin function; a3/a1 = 3/5 from Taylor or ≈ 4/3 from a least-squares fit on [0, 0.8Le]); maximum force a1 + a3, storage capacity U = ½Le(a1 + a3/2).
- **A second, different parameter set for the same two ropes (IFT Stuttgart repeated UIAA falls, Table 1):**

| rope | Q [m²] | a1 [kN] | a3 [kN] | a3/a1 | Le1 [m] (L = 2.6 m) | Le1/L | F_max,capacity [kN] | U [kJ] | U/U_fall | yield stress / σmax | falls held |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Cobra 10.3 | 8.33e-5 | 7.3 | 9.1 | 1.25 | 1.38 | 0.531 | 16.4 | 8.19 | 1.90 | 0.45 | 8 (breaks 9th) |
| Joker 9.1 | 6.50e-5 | 5.2 | 7.0 | 1.35 | 1.39 | 0.535 | 12.2 | 6.08 | 1.41 | 0.44 | 4 |

  In whipper's strain form (my conversion, ε = x/L, z = ε·L/Le): Cobra EA1 = a1·L/Le = 13.8 kN, EA3 = a3(L/Le)³ = 60.9 kN; Joker EA1 = 9.7 kN, EA3 = 45.8 kN. Compare A1: Cobra EA1 15.4 / EA3 28.5 kN. **The cubic coefficient differs by a factor ~2 between the two papers for the same data source** — the 2018 fit is over the whole loading branch of the first fall in force–deformation space, the 2015 fit is a regression in time up to t1. Which set is in the 2017 journal paper is UNVERIFIED.
- Repeated falls: plastic strain per fall Δε_p = (σ̂ − σ_y)/η_p (Bingham), hardening rule σ_y,n = σ̂_{n−1}; Le,n+1/Le,1 = 1 − ε_p,n; force–deformation curves of successive falls collapse onto F(x/Le,n). Data: Cobra loses ~30 % of its energy capacity in the first few falls, spring constant rises ~40 % before saturating; yield stress ≈ 45 % of fracture stress. Number of falls to failure n* = ⌈(1/(μλ))((U_e∞/U_fall)^{…} − 1)⌉ with Weibull λ = 2.5, damage μ = 0.09; Palmgren–Miner rule follows.
- Implication for the engine: a rope that has already held hard falls is substantially stiffer (+~40 % k after several UIAA falls); no recovery-time model.

---------------------------------------------------------------------------------------------------

## B. Other rope constitutive models

### B1. Bedogni V., Manes A., "A constitutive equation for the behaviour of a mountaineering rope under stretching during a climber's fall", Procedia Engineering 10 (2011) 3353–3358, doi 10.1016/j.proeng.2011.04.553 — READ IN FULL
Copy: https://theuiaa.org/documents/safety/sdarticle.pdf → papers_rope/BedogniManes2011_sdarticle.pdf/.txt
- Data: CAI-CSMT guided drop rig, rope clamped (no knots), mass displacement measured by laser, force at 1 kHz; 4 specimens of one commercial rope, fall factors 2, 1.5, 1, 0.5. The reference case: M = 80 kg, L = 2.384 m, H = 3.521 m (ff ≈ 1.5).
- Model (modified Hunt–Crossley; the exponents are garbled in the PDF text layer, so this is my reconstruction of eqs. 3–5):
  - loading: F = c1(ε−ε_res)^c2 + c3(ε−ε_res)^c4 · ε̇^(1−c5·ε̇)
  - unloading: F = c1(ε−ε_res)^c2 + c6(ε−ε_res)^c7 · sign(ε̇)|ε̇|^(1−c8·ε̇)
  - residual strain: ε_res = ε̇_res·(t − t_unload). It is linear in time, and the recovery rate is the mean measured during unload phases. It allows zero force at non-zero strain (slack between bounces).
- **The 8 coefficient values are not printed.**
- Fit: Nelder–Mead on force using measured ε and ε̇ over three load–unload sequences, then a Simulink replay of ff 1.5.
- Quality per the authors:
  - The outer loop is good.
  - The computed energy loss is larger than measured.
  - The inner loops are worse because of the constant recovery-rate assumption.
  - A "mild discrepancy" in peak force.
- Limits: one rope, coefficients not published, no static elongation check, no rate law transferable to other lengths shown.
- Takeaway: the authors argue that Maxwell/Kelvin combinations do not capture the rope; they put the separate loading and unloading branches and the time-dependent residual strain at the centre of the model.

### B2. Pavier M., "Experimental and theoretical simulations of climbing falls", Sports Engineering 1 (1998) 79–91, doi 10.1046/j.1460-2687.1999.00010.x; and Pavier M., "Derivation of a rope behaviour model for the analysis of forces developed during a rock climbing leader fall", in Haake (ed.) The Engineering of Sport, 1996 (T&F chapter 10.1201/9781003078098-46) — ABSTRACT/SECONDARY ONLY (both closed; numbers via MIT ES.255 slides, B8)
- Standard linear solid in series form: spring K1 = 35 kN in series with (K2 = 20 kN ∥ dashpot c = 3 kN·s), all per unit strain. The static modulus is K1K2/(K1+K2) = 12.7 kN. This is the same "EQ = 12.7 kN" that Leuthäusser used to reproduce the Petzl tests in A5.
- Pavier compared it with drop tests including lead-type falls over a karabiner (details UNVERIFIED; paper not obtained).
- Spörri (B4) and the M-FF-M project (D2) use it as the reference SLS.

### B3. Emri I., Nikonov A., Zupančič B., Florjančič U. et al. (Univ. Ljubljana), "Time-dependent behavior of ropes under impact loading: a dynamic analysis", Sports Technology 1(4–5) 2008, doi 10.1080/19346182.2008.9648475; plus related 2007 Springer proceedings paper doi 10.1007/978-1-4020-6239-1_320 and "Impact of Technology on Sport II" (2008) pp. 695–700 — SEARCH SNIPPET/ABSTRACT ONLY
- A falling-weight method that separates stored, retrieved and dissipated energy and the stiffness change within each cycle (viscoelasto-plastic description).
- Main result in the abstract: most of the change happens in the first 3–4 drops, and the rope partially recovers with rest time (recovery kinetics UNVERIFIED).
- No equations or parameters obtained.

### B4. Spörri J. et al., Sports Engineering 17(1) (2014) 61–72, doi 10.1007/s12283-013-0128-9 — ABSTRACT ONLY
- A numerical lead-fall simulation with a three-parameter viscoelastic (Pavier-type) rope calibrated from product data. The calibration procedure from the EN 892 numbers is UNVERIFIED: Springer blocks curl with a JS challenge.

### B5. Harutyunyan, Milton, Dick, Boyer, "On ideal dynamic climbing ropes", arXiv 1611.04327 (= Proc IMechE P 231(2) 2017, doi 10.1177/1754337116653539) — READ (main text)
Copy: papers_rope/Harutyunyan_arXiv1611.04327.pdf/.txt
- A massless rope with a general nonlinear (possibly hysteretic) force–strain law. For a given maximum allowed force, the law that minimises elongation (or maximises absorbed energy) is a constant-force plateau, analogous to shape-memory/superelastic loading.
- Hysteresis lets the rope dissipate rather than return energy. A carabiner with friction is treated as well.
- An optimisation/design paper, not a fitted model of real ropes. It shows that any monotone loading law is bounded by the chord argument (cf. D2 App. E.2).

### B6. Spierings A.B., Henkel O., Schmid M., "Water absorption and the effects of moisture on the dynamic properties of synthetic mountaineering ropes", Int. J. Impact Engineering (2005/2007), doi 10.1016/j.ijimpeng.2005.08.008 — SECONDARY ONLY (MIT slides)
- Wet ropes: impact force changes and the number of falls held drops markedly. The figures were not obtained (UNVERIFIED).

### B7. McLaren A.J., "Design and performance of ropes for climbing and sailing", Proc IMechE L 220 (2006), doi 10.1243/14644207JMDA75 — ABSTRACT ONLY (strathprints copy blocked)
- A review of rope construction and EN 892 behaviour.

### B8. Custer D., MIT OCW ES.255 "Physics of Rock Climbing" 2006, lectures "Rope behaviour" — READ IN FULL
Copies: papers_rope/MIT_ES255_rope_behav.txt, MIT_ES255_sp255ropbehv.txt (https://ocw.mit.edu/courses/es-255-physics-of-rock-climbing-spring-2006/)
- Wexler 1950 equation F = mg + sqrt((mg)² + 2mg·M·f), with M the rope modulus (force per unit strain).
- Example "GROMF": 80 kg, M = 24 kN, L = 30 m, h = 2 m → y_max = 3.2 m, a_max ≈ 30 m/s², ω ≈ 3.2 s⁻¹.
- Pavier SLS (B2) parameters.
- Mägdefrau data: anchor load scales roughly with sqrt(f).
- CAI/Zanantoni fixed-point vs slip data quoted from UIAA minutes 2005.
- Spierings humidity effects.
- Notes that friction over the top karabiner makes the rope effectively stiffer.

### B9. Other items located but not obtained
All ABSTRACT/SNIPPET ONLY:
- Reali & Stefanini, Eur J Phys 17:348 (1996), an elementary rope/fall-factor treatment.
- "Fatigue monitoring of climbing ropes", Proc IMechE P (2020), doi 10.1177/1754337120905674.
- "Impact behavior of nylon kernmantle ropes for high-altitude fall protection", J. Engineered Fibers & Fabrics (2023), doi 10.1177/15589250231167401. It is open access, but sagepub is blocked.
- "Experimental Analysis of the Mechanics of Sport Climbing Falls", JERR (2023), doi 10.9734/jerr/2023/v24i2800 (host blocked).
- "Feasibility of knots to reduce the maximum dynamic arresting load" (2015, Springer).
- Vogel B.E.W., "Determination of the redistribution shock load in climbing double rope systems", Engineering Failure Analysis (cited by B1).
- Vogwell & Minguez 2007, Jenkins, and Attaway 1996 "Rope System Analysis" (lamountaineers.org: approval required). The Attaway abstract says it models dynamic stiffness, friction, rope condition and the belay device.
- Beverly & Attaway, "Complex evaluation of dynamic rope properties", ITRS 2006 (itrsonline lists "full text unavailable").
- Politecnico di Torino theses with a "Bedogni–Manes model" Simulink implementation (webthesis.biblio.polito.it/21734, /24430, /19653; all blocked).
- EWU MSc thesis 2025 (dc.ewu.edu/theses/972; approval required): mass–spring–damper, nonlinear stiffness, capstan friction at runners.
- Bedogni V., "Computer mathematical models in belaying techniques", Proc. "Nylon and Ropes for Mountaineering and Caving", Torino, 8–9 March 2002. This full citation comes from B1's reference list; no online copy found.

## C. Rope mass and longitudinal waves

### C1. Leuthäusser SEILPHYSIK §7 — READ IN FULL (see A1)
- This is the only climbing-specific continuum treatment found.
- Wave equation for a rope of mass m_rope fixed at the top with the mass m at the bottom. The eigenvalue condition is κL·tan(κL) = m_rope/m.
- For m_rope ≪ m the second mode has ω2/ω1 ≈ π·sqrt(m/m_rope).
- Acceleration of the mass: ü(L,t) ≈ −v0ω1 sin(ω1t) − (3/π)·v0ω1·sqrt(m_rope/m)·sin(ω2 t).
- Check against the IFT test: ripple amplitude ratio ≈ 0.045, ω2 = 574 s⁻¹ predicted vs 580 s⁻¹ measured, rising to about 740 s⁻¹ near Fmax because of cubic stiffening.
- He concludes that the massless rope is adequate for the UIAA test.
- My extrapolation of his formula, UNVERIFIED in any publication:
  - 30 m of rope out at about 62 g/m gives m_rope ≈ 1.9 kg against an 80 kg climber.
  - Ripple ratio ≈ (3/π)·sqrt(0.023) ≈ 0.15, at ω2/ω1 ≈ 20.
  - So with long rope out, a 10–15 % high-frequency force ripple at the climber would be expected before internal damping. Rope internal damping at ω2 is not quantified anywhere I found.
  - The mean peak force is barely affected. The wave transit time L/c, with c = sqrt(EA/μ_lin), is about 30 m / (sqrt(15 kN / 0.062 kg/m) ≈ 490 m/s) ≈ 60 ms. That is not negligible against a 0.3–0.6 s catch on long rope, and it delays force arrival at the belayer.
  - No published measurement of climber-vs-belayer timing with long rope out was found.

### C2. Industrial and snap-load literature
- "Experimental snap loading of synthetic ropes" (core.ac.uk/download/357571303.pdf). The download returned an HTML error page, so this is SEARCH SNIPPET only.
  - Drop-tower snap loads with a rope-force model in the mass displacement and velocity.
  - Cites Liu's lumped-mass cable model, in which segment springs go to zero stiffness when slack.
- No climbing- or EN 892-specific lumped-mass wave paper was found. The HSE and DGUV searches were not completed: not done, for lack of time.
- The M-FF-M simulator (D2) uses a segmented rope with remeshing at carabiners. It reports that a sudden force drop in some UIAA falls needed adaptive time steps when a loaded segment splits at a carabiner (README v2.1.0). That is numerical, not physical, evidence.

## D. Complete lead-fall system models and open-source simulators

### D1. Leuthäusser system models — see A3 (several runners: l_eff, capstan, rope drag), A4 (SLS each side of top runner + stick/slip + device slip; validated vs DAV 2011), A5 (lifted belayer; validated vs Petzl), A6/A7 closed forms.
These are the only published system models I found validated against measured lead-type falls with numbers.

### D2. M-FF-M, "Climbing Fall Simulation" (GitHub M-FF-M/climbing-fall-simulation, MIT licence, JS + Rust/WASM, active Dec 2026) — READ: README, measurements/drop_fit/README.md, rope-model selection report (rope-models.pdf), in large part
Copies: papers_rope/gh/mffm_README.md, mffm_dropfit_README.md, mffm_rope-models.pdf/.txt, mffm_rope-physics.pdf/.txt, mffm_ARCHITECTURE.md
- **This is the most directly relevant find for whipper. It is a Rust lead-fall engine that has already compared Leuthäusser's "shortening-only Duffing" against measured EN 892 time histories.**
- Data: four IFT Stuttgart EN 892 single-rope first drops. Force is sampled at 0.5 ms, unfiltered and filtered; displacement comes from frame height. The CSVs are in the repo ("provided by IFT Stuttgart"), copied to papers_rope/ift_data/. See E1.
- Selected law ("rebound-sensitive power law with recovery"). A nonlinear instantaneous spring sits in series with a Kelvin element (spring k_r ∥ dashpot):
  - T = k·max(x − z, 0)^p
  - ż = (T/k_r − z)·M/τ
  - M = 1 + β·max(−v, 0) while taut, M = 1 when slack
  - p = 1.25 is common to all ropes
  - Strain form: T = K·max(ε−ζ,0)^p, ζ̇ = (T/K_r − ζ)M/τ; segment constants K/ℓ^p, K_r/ℓ, b/ℓ.
- Whole-record fits per drop (k in kN/m^1.25, k_r in kN/m, τ in s, β in s/m):

  | Drop | k | k_r | τ | β |
  |---|---|---|---|---|
  | 1 | 6.54 | 1.34 | 2.64 | 2.97 |
  | 2 | 8.65 | 1.82 | 2.38 | 2.75 |
  | 3 | 8.29 | 1.82 | 3.57 | 5.14 |
  | 4 | 14.96 | 2.20 | 1.12 | 0.51 |

  - First peak, model vs measured: 7.03/7.17, 7.88/8.10, 8.14/8.37, 8.34/8.27 kN.
  - Second peak: overpredicted by 0.10–0.27 kN.
- Model comparison on drop 1 (rope-models.pdf, table p.10), first-pulse force RMSE:

  | Model | First-pulse force RMSE | Peak, measured 7.167 kN | Second peak, measured 2.468 kN |
  |---|---|---|---|
  | Signed SLS | 1.03 kN | 5.65 kN | 1.16 kN |
  | Plain series | 0.96 kN | — | — |
  | Linear + recovery | 0.227 kN | — | — |
  | Power law | 0.150 kN | — | — |
  | **Leuthäusser Duffing** | **0.157 kN** | 7.33 kN | **1.20 kN** |

  - Across all four drops (mean abs. error, catalogue-calibrated predictions):

    | Model | Second peak | Rest height |
    |---|---|---|
    | Duffing | 0.79 kN (drops 2–4) | 47.9 cm |
    | Power law | 0.31 kN | 2.7 cm |

- **Key findings about Leuthäusser's law (rope-models.pdf App. E):**
  - (i) With damping acting only on shortening, the force peak necessarily coincides with the bottom of travel. The measured force peaks 10–27 ms *before* maximum extension.
  - (ii) Drop 4: a hardening spring lies below its chord, so it can store at most P·x/2 = 3.67 kJ. The measured descent delivered 4.07 kJ, so no conservative hardening spring reproduces that catch.
  - (iii) Proof (App. E.2): with the nominal EN 892 rig and rating definitions, the Duffing law cannot match both rated impact force and rated dynamic elongation for any K1, K3 ≥ 0 and any shortening viscosity. The least achievable dynamic elongation at the rated P is 41.8/36.9/35.7/35.8 % vs rated 34.7/33.2/32.0/27.1 %. With the static rating also imposed it is 47.2/42.1/40.5/38.4 %.
  - (iv) Trajectory-fitted Duffing gives static elongation 5.3/4.2/4.5/2.8 % vs rated 8.7/6.7/6.0/4.7 %. This is the same static deficit Leuthäusser reports himself (5 % vs 7 %, A1).
  - (v) Duffing underpredicts the second peak by 0.43–1.26 kN.
- Catalogue calibration (3 numbers → 6 coefficients):
  - The static rating is solved algebraically through a split parameter u. Then u and τ are refined in a short virtual EN 892 drop (15–24 forward runs).
  - An "impact-softening" switch raises the retarded compliance once T first exceeds 2W (ρ = 0.430 of the dynamic extension remains as set after the drop).
  - Population defaults: p = 1.25, τ starts at 2.51 s, b = max(0, 4.810τ − 4.292 s).
  - Leave-one-rope-out result: first-pulse RMSE 0.45 kN, second peak +0.28 kN on average, timing of the second peak within 16 ms, returned work 21.4 % vs 21.5 % measured.
  - Example: 8.10 kN / 33.24 % / 6.70 % → K = 27.76 kN, K_r = 45.68 kN, then 4.59 kN after softening, τ = 2.96 s, b = 9.93 s.
  - Rounding the catalogue inputs alone (±0.05 kN, ±0.5 pp, ±0.05 pp) moves the predicted second peak by 2.74–3.47 kN for drop 4.
- Literature verdict by the author: the SLS is the best-established simple reference. Several nonlinear laws are supported. **No law, including theirs, is a consensus model.** Transfer to other fall factors, light catches and repeated drops "still needs independent measurements".
- Simulator scope (README):
  - Segmented rope through quickdraws with capstan friction (coefficient; the karabiner diameter does not affect friction), bending, slings.
  - Moving belayer with optional tether.
  - Ground, wall, slack settling.
  - Belay-device slip and body models are proposals only (docs/physics/climbers-and-belaying.md).
- Limits: four first drops of four different ropes, all at f ≈ 1.77. No soft-fall validation.

### D3. Londopy/ropesim (GitHub, Rust + PyO3) — README/docs READ
- Linear Kelvin–Voigt (δ̈ = g − (kδ + cδ̇)/m, ζ 0.05–0.25). k is back-calculated from the impact force through the Wexler formula.
- Multiplicative "modifiers": wet +12 %, belay device friction fraction 0.33–0.70, wear +20 %, dynamic belayer ×0.55–1.0, "Pavier 1998".
- Not validated; of no value as a reference beyond the Wexler inversion.

### D4. Vantage report 2004 (Svenska Klätterförbundet), appendices A–B (Nilsson) — READ IN FULL
Copy: papers_rope/Vantage_Report_2004.pdf/.txt
- Appendix A, closed form:
  - Rope stiffness from the static elongation: c = 80g/ε80.
  - Frictionless bound F ≤ (G0/4)(1 + sqrt(1 + 16fc/G0)), G0 = 8Mg.
  - Top-runner friction: F_belay = (1−µ)F_climber with µ ≈ 0.3.
- Appendix B, simulation:
  - MathCAD forward-Euler DAE, 2000 steps / 2.4 s.
  - Climber 100 kg, belayer 90 kg (can only move up), runner at 12.9 m, Coulomb stick/slip at the runner.
- Conclusions:
  - Accident ropes behaved as if static elongation was ≤1.8–5 %.
  - A typical device slips at a belay-side force of 2–3 kN.
  - F_belay ≈ 0.7·F_climber.
- No measured time histories.

### D5. Manin L., Mahfoudh F., Jauffrès D., Richard M., "Modeling the climber fall arrest dynamics", ASME IDETC 2005 (5th Multibody conf.); Manin et al., "Rock climbing belay device analysis, experiments and modeling", Engineering of Sport 6 (2006) vol. 2, doi 10.1007/978-0-387-46050-5_13 — CITATION/SNIPPET ONLY
- HAL copies hal-00378100 and hal-00506647 sit behind a bot wall; Springer has a JS challenge.
- Six devices were tested by measuring rope slip in the brake and the load on the last runner (search snippet). Equations not obtained.

### D6. CAI CSMT (Zanantoni, Bedogni, Melchiorri, Bressan) — see E5 and B1
- Zanantoni 2000 mentions "a computer model is being used to evaluate the results" and "experimental results, confirmed by computer simulations".
- Model details are only in Bedogni 2002 (not found online).

## E. Measured data

### E1. IFT Stuttgart EN 892 drop tests, 4 single ropes (open data in M-FF-M repo) — DATA DOWNLOADED, headers read
Files: papers_rope/ift_data/{1..4}_Report_EN892_Einfachseil_d*.csv
- Columns: time s; force unfiltered kN; force filtered kN; drop no.; displacement mm. Sampling 0.5 ms. Decimal commas, ';' separators.
- Rig: 80 kg. Per the M-FF-M analysis, an effective 2.60 m (2.30 m to the orifice + 0.30 m fixed side). Engagement speed 9.35–9.47 m/s. Dynamic elongation = (Hmax−H0)/(H0+0.30).

| Drop | Ø | F filt / unfilt (kN) | Dyn. elong. | Static elong. | H0 / Hmax (mm) | First peak (smoothed) | Peak time from onset | Max extension from engagement | Work in / returned | Second peak |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 9.2 mm | 7.18 / 7.54 | 34.74 % | 8.70 % | −2581 / −3582 | 7.17 kN | 175 ms | 1.281 m | 4.37 / 0.88 kJ (20.1 %) | 2.47 kN |
| 2 | 8.7 mm | 8.10 / 8.27 | 33.24 % | 6.70 % | −2483 / −3408 | 8.10 kN | 161 ms | 1.103 m | 4.29 / 1.02 kJ (23.8 %) | 2.95 kN |
| 3 | 9.8 mm | 8.35 / 8.71 | 32.03 % | 6.00 % | −2504 / −3402 | 8.37 kN | 155 ms | 1.118 m | 4.25 / 1.01 kJ (23.6 %) | 3.05 kN |
| 4 | 8.9 mm | 8.33 / 8.50 | 27.09 % | 4.70 % | −2439 / −3181 | 8.27 kN | 123 ms | 0.888 m | 4.07 / 0.75 kJ (18.6 %) | 2.92 kN |

- Mass settles 0.317–0.456 m below its pre-drop hanging position (set/creep).
- Measured work is 2.3–4.9 % short of the ideal energy input.
- Rope makes are not named in the files.

### E2. Leuthäusser's IFT UIAA curves (A1)
- Edelrid Cobra 10.3: Fmax 9.2 kN at about 160 ms, y_max 1.14 m.
- Edelrid Joker 9.1: 8.1 kN, 1.36 m.
- 80 kg, f = 1.77, 0.5 ms sampling.
- C. Weber heavy-mass tests 80–137 kg are used for mass scaling (A1).

### E3. DAV Sicherheitsforschung lead-fall tests 2011 (Semmel), via Leuthäusser Seilphysik 3 (A4)
- 82 kg, v0 = 9.185 m/s, L1 = 6.95 m climber side, L2 = 3.4 m belayer side, ρ = 1.46 at the top runner.
- Peaks read from his figure (APPROXIMATE): climber about 7.5 kN, runner about 4.5–5 kN, belay about 3 kN.
- Slip tests at 0.44 / 0.51 / 0.72 / 0.91 m slip; 27 tests in total.

### E4. Petzl, "Forces at work in a real fall" and "Fall comparison with rigid/human mass" (petzl.com) — SEARCH SNIPPETS (pages are JavaScript-rendered) + Leuthäusser's reproduction (A5)
- 80 kg climber, 80 kg belayer, GRIGRI 2. The rope is reportedly 9.2 mm (VOLTA? UNVERIFIED). Values ±0.3 kN, rounded.

| Test | Rope out | Fall | f | Climber | Belayer | Anchor/top runner |
|---|---|---|---|---|---|---|
| 1 (1st draw unclipped) | 6.9 m | 2 m | 0.29 | 2.5 kN | 1.5 kN | about 4 kN |
| 2 | 3 m | 2 m | 0.67 | 3 kN | 2 kN | n/a |
| 3 | 3.6 m | 3.6 m | 1.0 | 4 kN | 2 kN | 5–6 kN (inconsistent on page) |

- Rigid vs human-like mass: up to 70 % higher climber force with a rigid mass (GRIGRI fixed to the anchor, f 0.3 and 0.7).
- Petzl/Bath summary ratio climber : anchor : belayer ≈ 8.2 : 5.2 : 3 (with GRIGRI).

### E5. Zanantoni C., "Analysis of belaying techniques: a typical UIAA activity", UIAA Journal 3/2000 pp. 7–11 — READ IN FULL
Copy: https://www.theuiaa.org/documents/safety/Analysis_of_Belaying_Techniques.pdf → papers_rope/UIAA_Zanantoni_Analysis_of_Belaying_Techniques.pdf/.txt
- Qualitative only, no force numbers.
- 1979 Padova wall: free falls of 80 kg up to 45 m; a 30 m free fall held on Munter (MB) with about 15 m of slip through a gloved hand.
- "Slip ratio" (slip length / free fall height) is the CMT characteristic parameter of a device.
- 1980 Padova tower: 16 m, guided steel mass.
- Statement: with dynamic belay, the maximum and average braking forces (and so the last-runner load) are practically independent of the free-fall height.
- 1999 Passo Rolle: 80 kg steel mass, 2 m above the last runner over an overhang (4 m free fall), runners up to 12 m, about 100 cases, peak forces and later full force histories at 2–3 points. **Not published here.**
- Twin/half ropes clipped alternately cut the last-runner load by 30–40 %, mostly through hand slip, at most about 10 % from extra rope deformation.
- Body belay: a first "inertial" phase, then a "frictional" phase. Belayer inertia can *raise* the last-runner peak compared with a device at the stance. A larger belayer mass can lower or raise the runner load depending on circumstances; less runner friction can raise the load.

### E6. DeBruin D., "Comparison of fall forces between fixed-point and redirected belays", Weber State, 2018 rev. 2019 — READ IN FULL
Copy: https://staff.weber.edu/derekdebruin/research/FixedPointBelay.pdf → papers_rope/deBruin_FixedPointBelay.pdf/.txt
- Rig: Petzl Technical Institute tower (Salt Lake City). Soft 80 kg masses (haul bags with "limb" coils). Free fall about 2.4 m (mass 1.2 m above the anchor). Munter hitch locked with a slip hitch (cases 1–2). Used Sterling 10.1 mm rope; peak forces only.

| Case | Setup | Rope in system | f | Anchor | Climber | Belayer |
|---|---|---|---|---|---|---|
| 1 | Redirected body belay, 80 kg belayer mass about 1 m below the redirect, 5 drops on the same rope | about 1.6 m | ≈1.5 | 7.2, 7.8, 8.2, 8.2, 8.6 kN (mean 8.0) | 4.2, 4.8, 4.7, 5.1, 5.0 kN (mean 4.76) | 3.2, 3.5, 3.7, 3.7, 3.8 kN (mean 3.58) |
| 2 | Fixed-point Munter, locked | about 1.2 m | ≈2 | mean 7.94 kN | 7.0, 8.3, 8.0, 7.3, 8.5 kN (mean 7.82) | — |
| 3 | Fixed-point Munter with slip, 20 kg mass on the brake strand 0.9 m beyond the hitch (simulated hand) | — | — | — | 7.74 (calib.), 6.06, 5.66, 4.06, 5.88, 5.80, 4.90, 7.50 kN (mean 5.39 excluding #1 and #8) | — |

- Case 1: anchor load rises with successive drops on the same rope (rope stiffening).
- Case 3 ropes: 9.8 mm Sterling used, 10.3 mm Petzl new.
- Belayer grip measured at 0.20–0.25 kN.
- Climber/belayer ratio about 1.4 at f ≈ 1.5, vs Petzl's about 2 at f = 1.

### E7. Janotte J., Berker, Fritz, Krabatsch, Fuss (DAV Sicherheitsforschung + Univ. Bayreuth), "Gewichtsausgleich beim Klettern", bergundsteigen #132 (2025) — READ IN FULL
Copy: papers_rope/BuS132_Gewichtsausgleich_2025.pdf/.txt
- Drop rig with brake assistants (Edelrid Ohm/Ohm 2, Ohmega, Zaed, Assist, Espressi, Zorro). First quickdraw at 3.10 m, belayer 1 m from the wall, rope angle at the first draw 165°.
- Ropes: Edelrid Swift 48 Pro Dry 8.9 mm and Tower 10.5 mm. Belay mass 80 kg (and 40 kg). Fall mass raised in 5 kg steps.
- Table 1, mass excess of the faller that the device compensates (passive 8.9 mm / passive 10.5 mm / active): Espressi lite 10/10/10 kg; Espressi basic, Zorro 10/15/10; Zaed St.1 0–5/10/0; St.2 10/10–15/0; St.3 15/25/0; Ohmega St.1 10–15/20–25/10; St.2 20–25/35/20; St.3 30/>40/20; Ohm 2 25/40/>40; Assist 20/35/>50; Assist Boost 30/50/>50 kg.
- Abb. 7 (90 kg falling, 80 kg belay mass, 10.5 mm rope; fall height not stated in the text):

| Device | Belayer lift (m) | ß = F2/F1 | F1 after device (kN) | F2 belayer (kN) | F3 climber (kN) | F4 runner (kN) |
|---|---|---|---|---|---|---|
| Ohmega St.1 | 1.42 | 1.12 | 2.5 | 2.23 | 3.52 | 6.02 |
| Ohmega St.2 | 0.24 | 1.61 | 2.74 | 1.7 | 3.8 | 6.54 |
| Ohmega St.3 | 0.11 | 2.1 | 3.19 | 1.52 | 4.4 | 7.58 |
| Ohm | 0.42 | 1.72 | 3.11 | 1.81 | 4.3 | 7.34 |
| Espressi lite | 1.29 | 1.19 | 2.59 | 2.17 | 3.54 | 6.08 |
| Espressi basic | 1.12 | 1.19 | 2.45 | 2.06 | 3.4 | 5.76 |
| Zorro | 1.15 | 1.17 | 2.42 | 2.06 | 3.42 | 5.72 |
| Zaed St.1 | 1.53 | 1.06 | 2.35 | 2.22 | 3.48 | 5.84 |
| Zaed St.2 | 1.12 | 1.07 | 2.41 | 2.25 | 3.46 | 5.82 |
| Zaed St.3 | 0.71 | 1.22 | 2.54 | 2.08 | 3.6 | 6.14 |
| Assist Boost | 0.275 | 1.88 | 3.18 | 1.69 | 4.8 | 6.88 |
| Assist Exe | 0.459 | 1.89 | 3.44 | 1.82 | 4.32 | 7.5 |

- Correlation between ß and belayer lift: r = −0.91.
- Consistency: F4 ≈ F1 + F3 in every row (e.g. 2.35 + 3.48 = 5.83 vs 5.84). The effective climber/belay-side ratio over the top quickdraw F3/F1 is 1.26–1.51 across rows (my arithmetic); this includes the 165° deflection at the first draw.
- Brake assistants do not engage at 180°; Zaed works fully only at 145–165°.
- Abb. 11: runner force–time curve (Ohm 2, passive vs active) about 2 s long, peak < 5 kN, no numbers printed.

### E8. Helfrich, Janotte, Hellberg, "Schwerer? Und wenn ja, wie viele?", DAV Panorama 6/2016 pp. 52–55 — READ IN FULL
Copy: papers_rope/DAV_Panorama_6_2016_Gewichtsunterschied.pdf/.txt
- Hall tests with a semi-automatic device and no slack. Fall mass ("Reifen") 0–45 kg heavier than the belayer. Fall height 100–150 cm above the 9th quickdraw. Belayers 54–100 kg, passive, 1 m from the wall. Rope 9.5 mm (also 11 and 8.9 mm). First draw at 280 cm.
- Pass criterion: the device must stop at ≤250 cm.
- Results:
  - Up to a 5 kg difference all falls passed.
  - From 10 kg on, only with countermeasures; thinner rope is worse.
  - "Reibungsclip" (extra draw) cut the belayer force during lowering by 75 % vs 50 % from the deflection alone.
  - Bauer device: 80–100 kg belayers held 45 kg heavier masses.
- Only pass/fail and qualitative results; no forces. Optimum difference ±5 kg.

### E9. DAV Panorama 3/2014 "Sichern am Stand" — READ (text)
- Fig. 4 prints three anchor/top forces, 4.4 kN / 5.7 kN / 5.8 kN, for active body belay vs fixed-point variants at a hanging stance.
- The exact setup (mass, fall height) is not in the text layer, so the assignment to variants is UNVERIFIED (figure only).
- DAV Panorama 2/2018 "Kompetent sichern": no quantitative data.

### E10. EN 892 / UIAA 101 test definition
Copy: UIAA 101 v9.1 (2025), papers_rope/UIAA_101_2025.pdf/.txt — READ (relevant parts)
- UIAA 101 defers the drop test to EN 892:2012+A3:2023 §5.6. It adds an "energy absorbed before rupture" test:
  - 100 kg, L_ref = 2.30 m over a 0.75 mm-radius steel edge, unfiltered force.
  - S(t) is double-integrated from (gM − F)/M with v_tens = sqrt(2g·2L_ref).
  - E_u = ∫F dS / L_ref, example 1.72 kJ/m for a single rope.
- EN 892 itself (from the M-FF-M analysis; standard text not read):
  - 80 kg (55 kg half rope), first-fall impact force (filtered) ≤ 12 kN single, ≤ 8 kN half.
  - Dynamic elongation ≤ 40 %, static elongation (5 → 80 kg) ≤ 10 % single, ≤ 12 % half. These limits are from general knowledge, UNVERIFIED here.
  - f ≈ 1.77; the A3 amendment redefines the elongation datum (hanging reference H0+0.30 m).
- Typical catalogue values for single ropes, from the IFT headers above: 7.2–8.4 kN, 27–35 % dynamic, 4.7–8.7 % static.

### E11. Data not found / not obtainable
- "Schad, University of Alabama belayer-mass study": not found. The only Schad hit is R. Schad, "Analysis of climbing accidents", Accident Analysis & Prevention 32(3) (2000) 391–396. A snippet describes an unnamed study of real lead falls with series varying fall height and belayer mass, finding that belayer acceleration and karabiner friction are the main dissipation; authors UNVERIFIED.
- HowNOT2, BD QC Lab, ENSA: not searched (time).
- Wexler 1950, AAJ "The theory of belaying": the AAC link redirects to americanalpineclub.org, which is not on the allow list; formula known via B8.
- No zenodo dataset found. The only open force–time data found are E1.

---------------------------------------------------------------------------------------------------

## What this means for the engine's rope model

1. **Leuthäusser's cubic + shortening-only damping is not the state of the art, and it has measurable defects.** The literature contains no consensus law. The three published families are:
   - SLS / three-parameter viscoelastic: Pavier 1996/98, Spörri 2014, Leuthäusser 2010 and his 2012 lead-fall validation.
   - Nonlinear Hunt–Crossley with recovering residual strain: Bedogni & Manes 2011.
   - Hardening Duffing with delayed one-sided friction: Leuthäusser 2015/17.
   
   Defects of the cubic + one-sided law, shown on open IFT data (D2, E1):
   - (a) The force peak is forced to the bottom of travel. The measured peak comes 10–27 ms earlier.
   - (b) It cannot hit rated impact force and dynamic elongation together under the EN 892 geometry, and with the static constraint it misses dynamic elongation by 8–12 percentage points.
   - (c) Static elongation comes out about 40 % too low (5 % vs 7 % in Leuthäusser's own fit; 2.8–5.3 % vs 4.7–8.7 % in D2).
   - (d) Second peak about half the measured value (1.2 vs 2.5 kN).
   - (e) Its two published Cobra parameter sets differ by about 2× in EA3 (A1 vs A8).
   
   For the first peak alone it is fine: 0.157 kN RMSE, as good as the best law.
2. **The static/dynamic gap is the crux for soft falls.** With long rope out and f = 0.2–0.5, the catch lasts 0.4–1 s and the force stays at 1.5–3 kN. That is the regime where the slowly responding branch (τ ≈ 1–3.6 s in D2) decides the stiffness. A purely elastic + one-sided damper law calibrated at f = 1.77 will be too stiff at low load if it misses static elongation. In whipper that is the case: EA1 = 15.4 kN gives 5 % at 80 kg, against a typical 6–9 %.
3. **Recommended rope law (primary).** A strain-based series network: nonlinear instantaneous spring (power law p ≈ 1.25, or keep cubic EA1/EA3 if preferred) in series with a Kelvin element (K_r ∥ η_r, τ = η_r/K_r ≈ 1–3.5 s), tension-only, with:
   - the optional rebound-sensitive mobility M = 1 + b·max(−ε̇, 0) (it replaces Leuthäusser's one-sided damper and keeps his insight that unloading is lossier);
   - an optional "impact softening" or permanent-set state after the first hard load.
   
   Calibrate from the three EN 892 numbers with D2's procedure (algebraic static solve + a 2-parameter virtual EN 892 drop), and validate against E1. It has one internal state per segment (ζ), cheap in Rust; segment constants scale as K/ℓ^p, K_r/ℓ, η/ℓ.
4. **Alternatives:**
   - (i) Plain SLS (Pavier 35 kN − (20 kN ∥ 3 kN·s); or Leuthäusser 2010 catalogue inversion k2, k1, η) is the simplest defensible model. It matches static elongation by construction and was the model Leuthäusser himself validated on lead falls (A4) and the Petzl tests (A5, with a static EQ = 12.7 kN). Its peak timing and second bounces are poor (D2: drop-1 peak 5.65 vs 7.17 kN, second peak 1.16 vs 2.47 kN, fitted to the first excursion).
   - (ii) Keep the current cubic law but add a series Maxwell/Kelvin branch so static elongation is right. That is the minimal change.
   - (iii) Bedogni–Manes: richer, but 8 unpublished coefficients for one rope and no catalogue inversion.
5. **Repeated falls:** +~40 % stiffness and −30 % energy capacity after a few hard falls (A8, B3; DeBruin's anchor force rises 7.2 → 8.6 kN over 5 drops on one rope). Expose this as a "rope state" parameter rather than modelling recovery: recovery kinetics are not published quantitatively.
6. **Rope mass:** the massless rope is justified for the UIAA test (ripple about 4.5 %, A1/C1). With 30–60 m out, Leuthäusser's own formula implies a 10–15 % high-frequency ripple and about 60 ms wave transit to the far end (my extrapolation, unvalidated, damping unknown). Keep massless as the default, and offer a lumped-mass option for timing studies, not peak-force accuracy.
7. **Soft-fall validation is the gap.** No published study validates any rope law alone at f = 0.2–0.5. The only soft-fall data (Petzl, bergundsteigen #132, DAV 2011) are system tests where belayer motion, device slip and the top-runner capstan dominate. Leuthäusser reproduced Petzl within 0.2 kN with a *linear* static-equivalent rope. So soft-fall accuracy will be limited by the belayer/friction models more than by the rope law. The rope law mainly needs the correct low-rate stiffness (static elongation).

## Validation cases the engine should reproduce

| # | Source | Setup and inputs | Measured outputs |
|---|---|---|---|
| V1 | IFT drops 1–4 (E1), raw force–time CSVs | 80 kg, EN 892 rig, effective L ≈ 2.60 m, engagement 9.35–9.47 m/s; catalogue triples 7.18/34.74/8.70, 8.10/33.24/6.70, 8.35/32.03/6.00, 8.33/27.09/4.70 (kN/%/%) | first peak 7.17/8.10/8.37/8.27 kN at 175/161/155/123 ms; max extension 1.281/1.103/1.118/0.888 m; peak 10–27 ms before the bottom; returned work 18.6–23.8 %; second peak 2.47/2.95/3.05/2.92 kN; settled 0.32–0.46 m below the pre-drop hang |
| V2 | Leuthäusser A1 (IFT UIAA) | 80 kg, f = 1.77, L 2.6 m; Cobra 10.3, Joker 9.1 | 9.2 kN at about 160 ms, y_max 1.14 m; 8.1 kN, 1.36 m; second-mode ripple 574–740 s⁻¹ (Cobra) |
| V3 | Bedogni & Manes (B1) | 80 kg, L 2.384 m, H 3.521 m, ff 1.5 (also ff 2, 1, 0.5), clamped rope | full curves in figures only; no peak values printed (I did not read numbers off the figures) |
| V4 | DAV 2011 via Leuthäusser A4 | 82 kg, v0 9.185 m/s, L1 6.95 m climber side, L2 3.4 m belay side, top runner ρ = 1.46 | climber about 7.5, runner about 4.5–5, belay about 3 kN (read off figure); slip 0.44–0.91 m in the slip series |
| V5 | Petzl real fall (E4, A5) | 80/80 kg, GRIGRI 2, 9.x mm rope | f 0.29 (6.9 m out, 2 m fall): 2.5/1.5 kN climber/belayer, anchor about 4 kN; f 0.67 (3 m, 2 m): 3/2 kN; f 1.0 (3.6 m, 3.6 m): 4/2 kN, anchor 5–6 kN (±0.3 kN) |
| V6 | Petzl rigid vs human mass (E4) | GRIGRI fixed to the anchor, f 0.3 and 0.7 | rigid mass up to +70 % climber force |
| V7 | bergundsteigen #132 Abb. 7 (E7) | 90 kg faller, 80 kg belay mass, 10.5 mm Edelrid Tower, first draw 3.10 m, belayer 1 m from wall, 165°; fall height NOT stated | per device: lift 0.11–1.53 m, F1 2.35–3.44, F2 1.52–2.25, F3 3.40–4.80, F4 5.72–7.58 kN (full table E7) |
| V8 | DeBruin (E6) | 80 kg soft mass, 2.4 m free fall, 10.1 mm rope, locked Munter | redirect (f ≈ 1.5, 1.6 m rope, 80 kg belay mass): anchor 8.0 / climber 4.76 / belayer 3.58 kN mean; fixed point (f ≈ 2, 1.2 m): 7.82 kN climber; with slip (20 kg brake mass): 5.39 kN mean |
| V9 | DAV Panorama 6/2016 (E8) | belayer 54–100 kg, faller 0–45 kg heavier, 1–1.5 m above the 9th draw, first draw 2.80 m, no slack, 9.5 mm | pass (device stops ≤ 2.50 m) for ≤ 5 kg difference; fails from 10 kg without measures |
| V10 | Closed-form checks | Wexler/HO formula; Leuthäusser reduced-mass F̂ = 2m_r g + sqrt(2m_r g f EA + (2m_r g)²) (A6); l_eff and capstan (A3) | analytic |

## Hosts still blocked
archive.org
api.archives-ouvertes.fr
journaljerr.com
theses.hal.science
webthesis.biblio.polito.it
iris.polito.it
strathprints.strath.ac.uk
dergipark.org.tr
cdn.shopify.com
cyberleninka.org
www.bigel-labs.de
www.openaccessrepository.it
www.alpenverein.at
www.lamountaineers.org
dc.ewu.edu
www.planetmountain.com
americanalpineclub.org

(Allowed but unusable from this sandbox:)
- hal.science: Anubis bot wall.
- link.springer.com: JS challenge for curl.
- www.petzl.com: content is JS-rendered.
- web.archive.org: intermittently "temporarily offline".
- core.ac.uk/download/357571303.pdf: returned an HTML page.
- journals.sagepub.com, www.sciencedirect.com, www.researchgate.net: 403, as stated in the brief.

## Top 10 to read in full
All paths are under data/external/literature/papers_rope/
1. gh/mffm_rope-models.pdf: the model comparison on IFT data, incl. the Duffing critique (App. E).
2. gh/mffm_dropfit_README.md + ift_data/*.csv: catalogue-to-model calibration and the raw 0.5 ms force/displacement data.
3. LEU_SEILPHYSIK.pdf: the 2017 paper preprint, parameters, rope mass/wave section.
4. LEU_Seilphysik_Teil_3.pdf: the lead-fall system with a runner, validated against DAV 2011.
5. LEU_The_mechanics_of_a_climbing_fall_with_a_belayer_who_can_be_lifted.pdf: belayer mass, the Petzl comparison.
6. BedogniManes2011_sdarticle.pdf: the alternative constitutive law with residual strain.
7. LEU_arch_Physics_of_climbing_ropes_2012.pdf: SLS and the inversion from catalogue values (16 ropes).
8. LEU_Physics_of_climbing_ropes_-_part_4.pdf: fracture, cubic re-fit, stiffening after repeated falls.
9. BuS132_Gewichtsausgleich_2025.pdf: the most complete recent multi-point force table.
10. deBruin_FixedPointBelay.pdf: anchor/climber/belayer peaks for high-f falls.

Also useful:
- LEU_Physics_of_climbing_ropes_Part_2.pdf (several runners, rope drag)
- Vantage_Report_2004.pdf (system DAE)
- Harutyunyan_arXiv1611.04327.pdf
- UIAA_Zanantoni_Analysis_of_Belaying_Techniques.pdf
