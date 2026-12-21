# whipper — literature on FRICTION and the BELAYER / HUMAN side

Survey written 2026-12-19. Local copies: `data/external/literature/papers_friction/` (PDF + `pdftotext -layout` .txt).
Leuthäusser's papers were already downloaded by the rope-model agent into `data/external/literature/papers_rope/` (LEU_*.pdf/.txt) and are cited from there.

Status tags: **READ IN FULL** (whole text read), **READ (relevant parts)** (text in hand, relevant sections read), **ABSTRACT ONLY**, **SEARCH SNIPPET ONLY**. Anything not confirmed in a primary text is marked UNVERIFIED.

Notation used below: capstan ratio R = T_high/T_low (load side / belayer side); "efficiency" eta = 1/R; wrap angle theta in rad; for a single quickdraw redirect of a vertical fall theta ~ pi.

(Entries are appended section by section as they are read.)

---------------------------------------------------------------------------------------------------
## 2. Measurements specific to climbing and rope rescue (rope over carabiner / rock)

### 2.1 Swedish Climbing Federation (Svenska Klätterförbundet) 2004, "Vantage accident report" (accident analysis, 2002 Vantage WA)
- URL used: https://www.klatterforbundet.se/app/uploads/2021/07/VantageReport20040530.pdf  — local `papers_friction/vantage2004.pdf/.txt`
- Status: READ (relevant parts: sec. 1.2, 6.4.3, App. A sec. 3, App. B simulation code)
- Contributes:
  - "Due to friction in the carabiner, Fy is typically about 70% of Fx" -> load on top piece F = Fx + Fy = 1.7 Fx = 2.4 Fy. This is an ASSUMED textbook value ("we approximate the friction coefficient between rope and carabiner by a standard value of 0.3", sec. 6.4.3), not a measurement made by the authors.
  - Model: Fy = (1 - mu) Fx with mu = 0.3 (their "mu" is a loss fraction, not a Coulomb coefficient). They state that for a pi wrap their mu "is numerically mu = exp(pi*mu0)" — dimensionally inconsistent as written; the consistent reading is 1 - mu = exp(-pi*mu0) -> mu0 = -ln(0.7)/pi = 0.114.
  - Belay devices "allow the rope to slip through for loads Fy in the range 2-3 kN, except for 'static' type brakes, which may have twice this amount" (cites UIAA SafeCom working-group notes, not seen). Reverso "typically lets the rope slip through at a load of 2 kN" (cites a Bergsport magazine report, 2001).
  - App. B (Mathcad): Coulomb stick/slip at the top carabiner with direction switch: rope slips when (1-mu)Fx >= Fy; unanchored 90 kg belayer modelled as a point mass that can rise; on the way down a "belayerBehaviour" term adds +2g deceleration when below start height (i.e. legs modelled as a constant 3g landing force). Same structure as whipper's lifted point-mass belayer.
- Limits: 0.7 ratio is assumed, not measured; no speed/load dependence.

### 2.2 Leuthäusser U. — friction at the top carabiner as fitted to drop tests (sigmadewe.com)
- (a) "Seilphysik Teil 3" (2012, German). Local `papers_rope/LEU_Seilphysik_Teil_3.txt`. READ (sections 1, 2, 7).
  Capstan rho = exp(pi*mu); fitted to DAV Sicherheitsforschung 2011 drop tests (82 kg mass, v0 = 9.185 m/s, L1 = 6.95 m before / L2 = 3.4 m after the redirect, negligible rope slip): rho = 1.46 -> mu = 0.120 ("etwa 0.13" in the text). Dry friction is treated as speed-independent. Finding: the peak force on the redirect barely depends on mu, while the climber-side force rises and the belay-side force falls with mu.
- (b) "The mechanics of a climbing fall with a belayer who can be lifted" (Jan 2021). Local `papers_rope/LEU_The_mechanics_of_a_climbing_fall_with_a_belayer_who_can_be_lifted.txt`. READ IN FULL.
  - Uses Euler-Eytelwein T0 = kappa*T1, kappa = exp(-mu*phi) "for sliding friction"; "measured friction coefficients, which strongly depend on the surface coating and age of the rope, vary between 0.1 and 0.2" (no source given). For the Petzl real-fall series (80/80 kg, Volta 9.2, Grigri) he fits kappa = 0.7 (mu = 0.125 with phi = pi; the text says mu = 0.125, which gives exp(-0.125 pi) = 0.675) for tests 1-2 and kappa = 0.55 for test 3 (belayer hit short lanyard; the angle at the draw is larger).
  - Belayer: lifted when k*x1 > m0 g (take-off time t0 ~ m0 g/(k v1(0))); with no friction, Fmax/Fmax_fixpoint -> sqrt(mr/m1) = 1/sqrt(1+m1/m0) (~0.71 for equal masses); with friction 1/sqrt(1+kappa m1/m0) (~0.77 for kappa = 0.7). Belayer can stop the climber only if m0 > kappa*m1. Stopping (lift) distance s_max = h*kappa^2 m1^2/(m0^2 - kappa^2 m1^2). Belayer off-vertical by alpha: replace g by g(1+cos alpha) in the d-equation. Belayer jumping with v0 at the right moment reduces Fmax by (1 - v0/v1).
  - Petzl data table (from Petzl "Forces at work in a real fall", 2020): f = 0.29/0.67/1.0, L = 6.9/3/3.6 m, measured climber ~2.5/~3/~4 kN, belayer ~1.5/~2/~2 kN; model 2.40/3.19/4.21 and 1.49/2.13/2.09 kN with EQ = 12.7 kN; reduction vs fix-point ~16-23 %.
  - HUMAN BODY: order-of-magnitude soft-tissue stiffness k_h ~ E_h*A/L ~ 2e6 N/m (E_h ~ 8e7 Pa from a blast-FE paper), vs rope ~1e4 N/m -> energy stored in bodies ~1 % of rope energy; "small damping of the bodies ... no significant change". NOTE: this is the opposite conclusion to whipper's 10 kN/m body spring (see section "disagreements").
- (c) "Physics of climbing ropes: impact forces, fall factors and rope drag" (v3, 2016). Local `papers_rope/LEU_Physics_of_climbing_ropes_Part_2.txt`. READ (friction parts). Uses mu = 0.25, alpha = pi as a "typical" value (not measured); rope drag through n draws F_D = gamma*l*cos(beta)*(1/n)(e^{n mu alpha}-1)/(e^{mu alpha}-1); with alpha = pi/10, n = 10, mu = 1/4 the climber hauls ~35 % more; states explicitly that capstan "depends on the contact angle ... but not on the curvature of the surface".

### 2.3 DAV Sicherheitsforschung / Univ. Bayreuth (Janotte, Berker, Fritz, Krabatsch, Fuss) 2025: "Gewichtsausgleich beim Klettern — Technik, Wirkung und Praxiseinsatz von Bremsassistenten", bergundsteigen #132 (Herbst 2025)
- URL: https://assets.bergundsteigen.com/2025/09/bergundsteigen-132_Gewichtsausgleich-beim-Klettern.pdf — local `papers_friction/bus132_gewichtsausgleich.pdf/.txt`
- Status: READ IN FULL
- Setup (Abb. 6): brake assistant at 3.10 m (first-bolt height), belay mass 1 m from wall -> 165 deg angle between in- and out-running rope at the device, redirect at 6.0 m; belay masses 80 kg and 40 kg; ropes 8.9 mm (Edelrid Swift 48 Pro Dry) and 10.5 mm (Edelrid Tower); fall mass raised in 5 kg steps until the belay mass rose as high as in the 1:1 reference -> "compensation value" (kg).
- Brake factor beta = F1/F2 (rope tension before / after the device; "derived from Euler-Eytelwein"). Measured, 90 kg fall mass / 80 kg belay mass, 10.5 mm rope (Abb. 7):

  | device | belayer lift h [m] | beta = F1/F2 | F1 [kN] | F2 belayer [kN] | F3 climber [kN] | F4 redirect [kN] | F1/F3 (top redirect) |
  |---|---|---|---|---|---|---|---|
  | Ohmega St.1 | 1.42 | 1.12 | 2.50 | 2.23 | 3.52 | 6.02 | 0.71 |
  | Ohmega St.2 | 0.24 | 1.61 | 2.74 | 1.70 | 3.80 | 6.54 | 0.72 |
  | Ohmega St.3 | 0.11 | 2.10 | 3.19 | 1.52 | 4.40 | 7.58 | 0.73 |
  | Ohm (2) | 0.42 | 1.72 | 3.11 | 1.81 | 4.30 | 7.34 | 0.72 |
  | Espressi lite | 1.29 | 1.19 | 2.59 | 2.17 | 3.54 | 6.08 | 0.73 |
  | Espressi basic | 1.12 | 1.19 | 2.45 | 2.06 | 3.40 | 5.76 | 0.72 |
  | Zorro | 1.15 | 1.17 | 2.42 | 2.06 | 3.42 | 5.72 | 0.71 |
  | Zaed St.1 | 1.53 | 1.06 | 2.35 | 2.22 | 3.48 | 5.84 | 0.68 |
  | Zaed St.2 | 1.12 | 1.07 | 2.41 | 2.25 | 3.46 | 5.82 | 0.70 |
  | Zaed St.3 | 0.71 | 1.22 | 2.54 | 2.08 | 3.60 | 6.14 | 0.71 |
  | Assist Boost | 0.275 | 1.88 | 3.18 | 1.69 | 4.80 | 6.88 | 0.66 |
  | Assist (draw) | 0.459 | 1.89 | 3.44 | 1.82 | 4.32 | 7.50 | 0.80 |

  (last column computed by me from their F1 and F3: the ratio across the TOP redirect of their rig, type of redirect not stated; ~0.66-0.80, median ~0.72, i.e. capstan mu_eff ~ 0.10 for a pi wrap. F4 ~ F1 + F3 within 0.1 kN.)
  beta correlates with belayer lift (r = -0.91).
- Other findings: thick rope -> much larger compensation than thin; at 180 deg (no kink) devices do not activate; Zaed: full effect only for 145-165 deg, reduced < 145 deg, none < 125 deg; with Zaed "Sturz ins Gerät" the rope runs only round a thin bolt -> no compensation (effectively a plain draw). Bauer devices always add some friction vs a carabiner. Humidity, rope wear, zig-zag route lines mentioned as increasing friction (qualitative). Device activation needs 30-50 cm of "Umschlagweg" (flip travel) — i.e. the device is a delayed, displacement-triggered brake, not a constant ratio.
- Compensation values (Table 1, 80 kg belay mass; passive fall onto intermediate draw, 8.9 mm / 10.5 mm; fall onto device): Espressi lite 10/10/10 kg; Espressi basic & Zorro 10/15/10; Zaed St.1-3: 0-5/10/0, 10/10-15/0, 15/25/0; Ohmega St.1-3: 10-15/20-25/10, 20-25/35/20, 30/>40/20; Ohm 2: 25/40/>40; Assist (draw) 20/35/>50; Assist Boost 30/50/>50 kg.

### 2.4 DAV Panorama 6/2016 (Helfrich, Janotte, Hellberg): "Gewichtsunterschiede beim Sichern" — see also section 4
- URL: https://magazin.alpenverein.de/files/Panorama-6-2016-Sicherheitsforschung-Gewichtsunterschied-beim-Sichern_28849.pdf — local `papers_friction/dav_gewicht2016.*`. READ IN FULL.
- Friction-relevant numbers: "Reibungsclip" (rope additionally clipped into the neighbouring route's first draw, adds a kink): force on belayer during LOWERING reduced by 75 %, whereas "rein durch die Umlenkung nur 50 %" — i.e. a single top-rope redirect alone halves the force (ratio 0.5 when lowering, quasi-static, slow sliding — markedly lower than the ~0.7 seen in dynamic falls). UNVERIFIED which carabiner/anchor.

### 2.5 Zanantoni C. (CAI-CMT) 2000, "Analysis of Belaying Techniques: A Typical UIAA Activity", UIAA Journal 3/2000 pp. 7-11
- URL: https://www.theuiaa.org/documents/safety/Analysis_of_Belaying_Techniques.pdf — local `papers_friction/zanantoni2000.*`. READ IN FULL (qualitative essay, no tables).
- Contributes: "slip ratio" = rope length slipping through the belayer's hand / free-fall height, used by CMT as THE characteristic parameter of a belay device (depends also on hand strength, rope type); demo: 30 m free fall of 80 kg on a Munter (HMS) with glove, ~15 m slip (slip ratio ~0.5). "The maximum and average value of the braking forces during dynamic belay (not their duration!), and consequently the load on the last runner, are practically independent of the free fall height" -> supports a constant-slip-force device model for HMS/tube. Twin/half ropes on alternate runners reduce last-runner load 30-40 %, but mostly because the hand holds one slipping strand of two less well (rope deformation accounts for at most ~10 %). Body belay: first phase "inertial" (belayer inertia dominates), then "frictional" (device slip); belayer inertia can RAISE the peak on the last runner; lower friction along the runners can raise it too; heavier belayer can increase or decrease the runner load. 1999 Passo Rolle tests: 80 kg steel mass, 4 m free fall, ~100 cases, forces at 2-3 points. Real-rock rope friction "determinant in holding the falling climber" in most real cases (qualitative).
- Limits: no numbers for forces; promised full publication not found.

### 2.6 Kane B.C. 2007, "Friction coefficients for arborist ropes passing through cambium saver rings", Arboriculture & Urban Forestry 33(1):31-42, doi 10.48044/jauf.2007.004
- URL used: https://auf.isa-arbor.com/content/isa/33/1/31.full.pdf — local `papers_friction/kane2007.pdf/.txt`
- Status: READ IN FULL
- Method: theta = pi (two parallel legs through 2 rings of a Buckingham cambium saver), dead mass 36 kg (T1 = 353 N) lifted ~1.5 m at "approximately constant velocity" (speed not given) by a hand-pulled dynamometer (0.5 s sampling, 1 kg resolution). mu_s = ln(T2_peak/T1)/pi, mu_k from the plateau. 12 arborist ropes (polyester covers, 11.1-12.7 mm, 3-, 12-, 16-, 24-strand), rings: raw aluminium (Ra 1.8 um), polished aluminium (0.4 um), steel (1.4 um). Ring cross-section diameter: not reported in text I saw (UNVERIFIED; Buckingham rings are ~ 40-60 mm OD with ~10 mm stock).
- Numbers (new ropes, Table 2): mu_s 0.21-0.29, mu_k 0.20-0.28; polished Al lowest (mu_k 0.20-0.25), steel 0.22-0.27, raw Al 0.23-0.28. mu_k/mu_s = 0.93 on average (range 0.87-0.98); mu_s - mu_k = 0.005-0.030.
  Used (2 yr, "fuzzy") ropes (Table 4): mu_s 0.25-0.34, mu_k 0.25-0.33 -> wear raises mu by ~+0.03 to +0.10 (more than ring material does); static-kinetic gap shrinks to ~0.01.
  Regressions: mu_s = 0.0215 r + 0.2203, mu_k = 0.0207 r + 0.2044 (r = ring roughness, um; R^2 0.32); mu_s = 0.1157 sigma + 0.049, mu_k = 0.1296 sigma + 0.0087 (sigma = (T1+T2)/(2 R t) contact stress, units as in paper, presumably MPa; R^2 0.72/0.82) -> across ropes mu INCREASED with contact stress (but only ONE load level was tested, so this is a between-rope correlation, not a load dependence); mu_s = -0.0017 phi + 0.314 (phi braid angle, deg).
  Literature review inside: for ropes (Albro & Liu 1985, polyester double braid on steel sheaves) and yarns (Brown & Burgoyne 1999, Kevlar on Al) mu DECREASES with load; Albro & Liu: mu inversely proportional to sliding speed; speed effects in textiles inconsistent; wire rope mu_k ~ 0.9 mu_s (Nabijou & Hobbs 1995); Slater 1977 guideline mu_k = 0.8 mu_s.
- Relevance to whipper: the only open, systematic rope-on-metal-ring static/kinetic data found. It does NOT test load dependence, so it neither supports nor refutes mu ~ T^-0.22; its kinetic values at ~0.35-0.8 kN (0.20-0.28) are higher than whipper's 0.17 at 2 kN, consistent with a decreasing mu(T) but also with polyester-vs-nylon and ring geometry differences. Static/kinetic difference is small (7 %), supporting whipper's choice to ignore it. Wear (+0.03..0.10) is a larger effect than static/kinetic.

### 2.7 Manning T.W. 2000, "Rescue System Mechanics, Interim Report" (= ITRS 2000 "Mechanics and efficiency of rope rescue systems"; Mountain Rescue Association grant report)
- URL used: https://web.archive.org/web/20091127223404id_/http://www.mra.org:80/services/grants/ManningPaper.pdf — local `papers_friction/manning_paper_mra.pdf/.txt`
- Status: READ IN FULL
- Method: STATIC coefficients, inclined-plane and modified ASTM C1028 horizontal pull-meter (floor-slip test) with 10 wraps of rope round a 4x10x1 in block, 25 lbf load -> contact pressure only 0.063 psi per strand (~430 Pa!). Ropes: PMI EZ-Bend 8/9/11 mm, PMI Max-Wear 11 mm, Bluewater and Sterling 11 mm static kernmantle (nylon), new and used, >= 20 repetitions.
- Table 1 (static mu, nylon kernmantle): sandstone 0.6-0.8; limestone 0.5-0.9; granite 0.5-0.9; Cordura nylon 0.43; canvas 0.57; stainless steel 0.7; galvanized 0.6; ALUMINIUM 0.7; HDPE 0.13-0.25; wood 0.5. "The static coefficients of friction appear to decrease as normal force increases" (pressure dependence attributed to fibre deformation). Rock spread large between samples, small within a sample.
- Bench tests (Table 2, 11 mm PMI Max-Wear, 25 lbf = 111 N load, raising over an edge, edge radius NOT given): 90 deg: sandstone avg 64 lbf (max 75), HDPE 40 (51), aluminium 53 (69), steel 55 (79), canvas 57 (80), Cordura 62 (78); 120 deg: sandstone 91 (115), HDPE 37 (43). My conversion to an effective capstan mu = ln(T2/T1)/theta from the AVERAGES: aluminium 0.48, steel 0.50, sandstone 0.60 (90 deg) and 0.62 (120 deg), HDPE 0.30; from the MAXIMA: Al 0.65, steel 0.73, sandstone 0.70. Model fit "static coefficient of friction of 0.65" (Fig. 5). Stick-slip is visible (min/max range ~ +-30 %).
- Relevance: the only systematic rope-on-ROCK numbers found — but at ~100 N load and quasi-static speed; mu here is 2-4x the values whipper uses at 2 kN. Consistent with a strongly load-dependent mu (Titt: "an amazing coefficient", attributed to the unrealistically low test pressure). Not directly usable at fall loads; usable as the low-load end.

### 2.8 Attaway S.W. 1999, "The Mechanics of Friction in Rope Rescue", ITRS 99
- URL used: https://web.archive.org/web/2010id_/http://www.jrre.org/att_frict.pdf — local `papers_friction/attaway_frict_jrre.pdf/.txt` (the NSS Nylon Highway #46 reprint at verticalsection.caves.org is behind a Cloudflare challenge and the archived copy is truncated at 1 MiB; partial text in `attaway_nh46_partial.txt` does not reach the article).
- Status: READ IN FULL
- Contributes: textbook derivation of T2 = T1 exp(mu beta); explicitly ASSUMED (not measured) mu = 0.25 rope on aluminium and mu = 0.4 rope on rock; edge example 45/90/135 deg -> 1.36/1.87/2.6 (with mu 0.4); emphasises (capstan) independence from edge radius and rope size; static > dynamic mu leads to stick-slip "bounce" in haul systems: Delta SE = L (Tb^2 - Ta^2)/(2M), bounce ~ 2 Delta SE / W. Mud/water reduce, worn sheath increases friction (qualitative).
- Limits: no measurements. Titt calls it "interesting mathematics but flawed" (ignores bending).

### 2.9 Titt J. (Bolt Products) ca. 2009 (updated later), "Part 7 — Belay Device theory", bolt-products.com
- URL used: http://www.bolt-products.com/Glue-inBoltDesign.htm (Part 7 of that long page) — local `papers_friction/titt_belay_device_theory.txt` (text) and `papers_friction/titt_img/*.jpg` (his graphs). Cited by Stronge & Thomas 2014 as "Titt J (2009) Belay device theory, testing and practice".
- Status: READ IN FULL (self-published engineering notes, not peer reviewed)
- Contributes (most relevant source found for the D/d ~ 1 question):
  - BENDING LOSS measured separately from friction: rope pulled at constant speed over needle-roller bearings of radius 4, 5, 6 mm (i.e. ~frictionless pins of carabiner size), loads 300-600 N. Graph `titt_img/ForceIncreaseCurves.jpg`: % force increase vs wrap angle — rises steeply over the first ~60-90 deg and then saturates: at 180 deg ~ +45 to +58 % for 10 mm rope (r = 4-6 mm), +43 to +52 % for 9 mm, +32 to +40 % for 4 mm cord; at 90 deg already ~ +40 to +48 % for 10 mm. First pull ~5 % higher than later ones (rope flattening). I.e. a tension ratio of ~1.45-1.6 from bending ALONE at a carabiner-size radius, at a few hundred N, essentially independent of wrap angle beyond ~90 deg (NOT exponential in theta).
  - Sticht plate with 10 mm rope: rollers-only replica 802 N vs real plate 1320 N at 300 N hand -> bending = 61 % of the braking; average over 9 plate/rope/carabiner combinations 57 %. 10 mm vs 12 mm carabiner: "no real difference in braking force".
  - Nylon dynamic mu "not a constant and varies with pressure but is relatively constant with velocity": quoted 0.4 at 0.05 N/mm^2, industry 0.28-0.3, "often quoted" 0.16 dropping to 0.10 water-lubricated; Fenz data (filled nylon bearing material on stainless): mu falls linearly from ~0.10 at 15 N/mm^2 to ~0.03 at 70 N/mm^2 (`titt_img/CoeffDia.jpg`). His working values: 0.3 at low load, 0.16 at higher load.
  - Speed: pull-test ram speed made "no discernable difference"; "above a very low limit these factors are not speed-dependent"; pull tests "compare well" with drop tests.
  - Hand force: Mauthner range 150-400 N "normal"; Randelzhofer 209 N mean; DAV drop tests used 250 N with 9.5 mm rope; Petzl simulator 400 N; Titt uses 300 N.
  - Device "power ratio" (braking force / hand force) at 300 N hand (`titt_img/BelayPlateTests.jpg`, read off graph): ATC/Sticht ~4-4.5 (9 mm), ~5.5-6 (10 mm), ~6.5-7 (11 mm); HMS ~7 (9 mm), ~8.5 (10 mm), ~10.5 (11 mm); figure-8 ~5.5-7.5; ATC with 2 carabiners ~6.2 (9 mm); 540 deg carabiner wrap ~9.5; Double HMS 24; GriGri slip load expressed as ratio 13-18 (i.e. 4-5.4 kN).
  - Ratio vs hand force for an ATC XP (`titt_img/HandForce.jpg`, read off): braking ~1.0 kN at 100 N hand (ratio ~10), ~1.7 kN at 200 N (~8.5), ~2.2 kN at 300 N (~7.5), ~2.8 kN at 420 N (~6.6) -> F_brake ~ F_hand^0.7 — the ratio is NOT constant; low hand force gives a high ratio (consistent with a decreasing mu(p) and/or bending loss).
  - Rope state: soft new rope ~20 % less braking than stiff old rope; gritty rope +20 %; water-soaked -20 %; glazed rope after pulls -20 %; dry treatment lowers both bending and friction.
  - Slip through hand: "acceptable" 0.5-1.5 m bare hand; Petzl simulator allows 1800 J before a burn warning. Runner load vs slip: for a 5 kN runner load the slip is ~1/4 of the fall length (dimensionless curve `titt_img/RopeSlip.jpg`).
- Limits: method details sparse, graphs only, rollers not truly frictionless, loads only 300-600 N for the bending graph.

### 2.10 Moyer T. 2006, "A Simulation of Climbing and Rescue Belays", ITRS 2006 (slides)
- URL used: https://web.archive.org/web/2010id_/http://www.xmission.com/~tmoyer/testing/Simulation_of_Climbing_and_Rescue_Belays.pdf — local `papers_friction/moyer_simulation_belays.pdf/.txt`
- Status: READ (relevant slides; figures are images)
- Contributes: Mauthner "gripping ability on rope in motion": min 46 N, average 209 N, max 425 N; force multiplication factors FMF: ATC ~7.5, 5-bar rack ~20, 6-bar ~25; Petzl Fall Simulator parameters: hand grip 400 N, rope-burn warning 1800 J, Reverso FMF 5.0, Munter 7.5, Grigri infinite, "carabiner efficiency = 66.6 %" (ratio 1.5); Moyer uses 66 % efficiency over a carabiner and 50 % over an edge. CMT (Zanantoni) conclusions as summarised by Moyer: hand behaves as an inertial load for the first few hundred ms (phases: inertial / muscular / hand slipping); slip distance proportional to fall height, not fall factor; peak force occurs at maximum hand acceleration, not at the lowest climber position; "only a small amount of belayer lifting is helpful (~20 cm). More lifting increases fall distance and does not decrease peak force". Moyer's model: iterative explicit integration, nonlinear rope (quadratic fits to Weber/PMI data), Pavier-type damping, knots, carabiner efficiency, device FMF with hand grip, hand mass 2.5 kg, reaction time 0.15 s, belayer lift.
- Limits: slides only; CMT data shown in figures only.

### 2.11 Petzl tech tips "Forces at work in a real fall" / "Fall comparison with rigid/human mass" (Petzl, 2020) and the older Petzl rope document R32-PE-CORDES (as summarised by Coley)
- URLs: https://www.petzl.com/INT/en/Sport/Fall-comparison-with-rigid-human-mass (HTML saved as `papers_friction/petzl_Fall-comparison-with-rigid-human-mass.html`); https://www.petzl.com/US/en/Sport/Forces-at-work-in-a-real-fall (page body is script-loaded; not readable here).
- Status: rigid-vs-human page READ (text; the numbers are in images that I could not read); real-fall numbers taken second-hand from Leuthäusser 2021 Table 1 (see 2.2b) and Coley (2.12).
- Contributes: "the force on the climber increases by up to 70% with a rigid mass" (same falls, FF 0.3 and 0.7, Grigri 2 fixed to the anchor for the rigid-mass series); attributed to "absorption of the two bodies, belayer displacement, rope slippage in the device". Real falls (80 kg climber, 80 kg belayer, Volta 9.2, Grigri 2): climber ~2.5/3/4 kN, belayer ~1.5/2/2 kN for FF 0.29/0.67/1 (via Leuthäusser). Older Petzl series (via Coley): climber : top anchor : belayer = 5.2 : 8.2 : 3 with a Grigri (belayer/climber ~0.58, anchor/climber ~1.58); Reverso data more scattered.
- Limits: the 70 % lumps belayer motion, device slip AND body compliance together — it is NOT a measurement of body compliance alone.

### 2.12 Coley D. (Univ. Bath), multipitchclimbing.com, chapter 3 "Physics"
- URL: https://people.bath.ac.uk/dac33/high/3physics.pdf — local `papers_friction/coley_physics.*`. READ (relevant parts). Popular-science.
- Contributes: "3-5-8 rule" (belayer : climber : top piece); top piece ~1.67 x climber force "due to friction"; human vs steel mass "perhaps a 10-15 % difference" ("test mass might behave more like a 90 kg human than an 80 kg one") — UNVERIFIED, no source. Beal effective-fall-factor weights (images from bealplanet.com, protocol unknown): draws slightly off-line EFF = H/(L0 + 0.63 L1 + 0.49 L2 + 0.37 L3 + 0.29 L4 + 0.225 L5); with rock rub points 0.52/0.33/0.19/0.11/0.06 — successive ratios ~0.78 per draw (consistent with exp(-mu*theta_i) with mu*theta ~ 0.25 per slightly-off-line draw).

---------------------------------------------------------------------------------------------------
## 3. Belay devices (brake/slip force, hand force, amplification, slip lengths)

### 3.1 DAV Sicherheitsforschung (Hellberg, Hummel, Steinmüller) 2015, "Halbautomaten — Wie viel hilft uns das Gerät?", DAV Panorama 5/2015 pp. 58-63
- URL: https://www.alpenverein.de/files/Halbautomaten-Test-DAV-Panorama-5-2015_26229.pdf — local `papers_friction/dav_halbautomaten2015.*`. READ IN FULL.
- Quasi-static brake force WITHOUT hand (device in blocking mode, load at which rope runs through, measured with TÜV Süd, all with the same 8.9 mm rope): Grigri 2 2.8 kN; Camp Matik 2.1 kN; Click Up 1.4 kN; Salewa Ergo 1.9 kN; Edelrid Mega Jul 0.5 kN; Jul 2 0.5 kN; Mammut Smart 0.6 kN. Strong carabiner dependence for Click Up / Ergo ("Originalkarabiner"), medium for Mega Jul, slight for Smart. Grigri: blocks even in very soft falls ("nur bei extrem weichen Stürzen ist ein Versagen denkbar"); "autotubes" (Jul, Smart): blocking assistance responds in very soft falls but "bei härteren Stürzen kann das Gerät alleine den Sturz nicht stoppen" — i.e. hands-off they slip at ~0.5 kN. Rope diameter, stiffness, surface "spielen eine große Rolle".
- Limits: static pull, one thin rope; no hand-force amplification curves.

### 3.2 Fuss F.K., Niegl G. 2010, "Understanding the mechanics of dynamic rope brakes", Procedia Engineering 2:3323-3328, doi 10.1016/j.proeng.2010.04.152 (gold OA but only on sciencedirect.com, which is blocked; RMIT repository host research-repository.rmit.edu.au also blocked)
- Status: ABSTRACT ONLY (Semantic Scholar API)
- Abstract: brake model "based on static and viscous belt friction"; contact angles measured for figure-8, ATC, HMS; "static and viscous belt friction coefficients range between 0.2-0.3 and 0.015-0.04" (viscous coefficient units UNVERIFIED — presumably per (m/s)); regimes: no slip / slip-and-stop / critical braking / continuous slip; "the window of the friction coefficients between no slip and critical braking is independent of the hand force"; smaller hand force -> needs larger coefficients; low-hand-force belayers should avoid the figure-8.
- Companion: Fuss & Niegl 2010, "Design and mechanics of belay devices and rope brakes", Sports Technology 3(3), doi 10.1080/19346182.2010.538401 — closed, no abstract obtained. NOTE: the "viscous" (speed-dependent) term conflicts with Titt's pull tests (no speed effect) and is criticised by Stronge & Thomas (per my earlier search notes; UNVERIFIED in primary text).

### 3.3 Stronge W.J., Thomas M. 2014, "Effectiveness of mountaineering manual belay/abseil devices", Sports Engineering 17:131-142, doi 10.1007/s12283-013-0147-6
- Status: SEARCH SNIPPET ONLY (closed access; the earlier pass recorded from snippets: amplification ratio 5-10; typical hand force 0.2-0.35 kN; grip range 0.074-0.368 kN; "distortion" (bending) more important than friction; gloves slightly reduce braking; COF nylon/aluminium decreases with increasing hand force (citing Titt)). All UNVERIFIED in the primary text.

### 3.4 Manin L., Richard M., Brabant J.-D., Bissuel M. 2006, "Rock climbing belay device analysis, experiments and modeling", The Engineering of Sport 6 vol. 1, pp. 69-74, doi 10.1007/978-0-387-46050-5_13 (HAL hal-00378100 / hal-00506647 behind an "Anubis" bot wall; Springer closed)
- Status: SEARCH SNIPPET ONLY. Snippet: devices characterised by "braking coefficient, the rope slip through the brake till the arrest of the fall and the impact load on the last runner"; hand force 0.16 kN used (earlier notes, UNVERIFIED).

### 3.5 DeBruin D. 2018 (rev. 2019), "Comparison of Fall Forces between Fixed-Point and Redirected Belays in Rock and Ice Climbing Systems" (Weber State Univ., drop tower at Petzl Technical Institute, Salt Lake City)
- URL: https://staff.weber.edu/derekdebruin/research/FixedPointBelay.pdf — local `papers_friction/debruin_fixedpoint.*`. READ IN FULL.
- HAND FORCE: belayers holding a brake strand behind a Munter while load increased: "Braking force provided by a belayer's grip generally ranged from 0.2kN to 0.25kN" (cites Braun-Elwert 2006, Stronge & Thomas, Titt 2017).
- Test 1, redirected body belay (80 kg soft "haul-bag" climber mass with limb simulators, 80 kg belayer mass on 30 cm tether ~1 m below the redirect bolt, Munter with slip hitch = little slip, used 10.1 mm rope, 2.4 m fall on 1.6 m rope, FF ~1.5): anchor 7.2-8.6 kN (mean 8.0), climber 4.2-5.1 (4.76), belayer 3.2-3.8 (3.58) -> belayer/climber = 0.75 over the anchor carabiner (my ratio; includes belayer inertia, belayer mass hit the redirect). Anchor ~ climber + belayer.
- Test 2, fixed-point Munter (slip-hitched), FF 2: anchor = climber = 7.0-8.5 kN (7.8).
- Test 3, fixed-point Munter with real slip, 20 kg mass on the brake strand as "inertial hand": climber 4.06-6.06 kN (mean 5.39 excl. calibration/snag) — device slip lowered peak by >= 2 kN; rope glazing/core damage common.
- Cites Titt 2017: "forces greater than approximately 2.5kN may be sufficient to cause uncontrolled slippage of rope through the belay device, and may compromise the braking assistance function of geometry-based assisted braking devices (Smart, MegaJul)". Petzl America: climber force roughly 2x belayer force at FF 1.

### 3.6 DeBruin D., Oakes N., Sohl J. 2023, "Petzl Grigri in the Belay Competency Drop Test"
- URL: https://staff.weber.edu/derekdebruin/research/GriGriBelayCompetency.pdf — local `papers_friction/debruin_grigri.*`. READ (methods, results).
- Rescue test (199.5 kg rigid mass, 1 m drop on 3 m of 9.5 mm Technora-sheath low-stretch rope): Grigri hands-off, new dry rope: Fmax median 5.4 kN, slip median ~ >100 cm (up to 133 cm); with gloved brake hand: 5.3 kN, slip 97.5 cm; brake hand + redirect carabiner on brake strand: 5.7 kN, 65.5 cm. Used dry rope: 7.6-10.2 kN, 38-73 cm (worn rope grips more). WET rope: new 6.9 kN / 92 cm; used 4.4 kN / 120 cm (and two full 2 m slips) -> wet lowers device friction, increasing slip. Force and slip inversely related (R^2 0.41, n = 49). Literature summary: the Grigri "exhibits slip at forces between 3-6 kN depending on rope diameter and type of Grigri", holds FF2 hands-off with ~2 N on the brake strand.
- Relevance: Grigri is a slip-force device (~3-6 kN), not an infinitely static lock; slip depends strongly on rope condition (wet/new vs used).

### 3.7 Titt (see 2.9) — device power ratios and hand-force dependence; Moyer (2.10) — FMF values and CMT hand phases; Vantage report (2.1) — tube slip 2-3 kN, "static" brakes ~2x; Zanantoni (2.5) — slip ratio and fall-height-independent braking force.

### 3.8 DAV 2025 brake assistants (bergundsteigen #132, see 2.3) — beta = F_in/F_out at the device 1.06-2.1; added "compensation" 0-50 kg; activation travel 30-50 cm; angle windows.


---------------------------------------------------------------------------------------------------
## 1. Capstan equation and its generalisations (theory; placed after section 2 because it was written later)

### 1.1 Euler-Eytelwein (capstan) — textbook
- T_tight / T_slack = exp(mu*theta), for an inextensible, perfectly flexible, zero-thickness belt sliding with Coulomb friction (F = mu*N) on a rigid cylinder. Independent of radius and of absolute load. Every rescue/climbing source below uses it (Attaway, Manning, Leuthäusser, Vantage, Harutyunyan et al. 2016 arXiv:1611.04327 — whose carabiner factor is exp(-(pi-alpha)k), local `papers_friction/harutyunyan.txt`).

### 1.2 Howell H.G. 1953/1954 — power-law friction of fibres/textiles; capstan form
- Howell H.G., "The laws of static friction", Nature 171:220 (1953), doi 10.1038/171220a0; Howell H.G., "The general case of friction of a string round a cylinder", J. Textile Inst. Trans. 44:T359 (1953); Howell, Mieszkis, Tabor "Friction in Textiles" (1959).
- Status: SEARCH SNIPPET ONLY (nature.com behind idp.nature.com approval wall; Textile Inst. closed). Snippet: F = a*N^n with n between 0.67 and 1 for textile fibres; for nylon n ~ 0.67 (Lincoln; UNVERIFIED).
- Derivation (mine, standard; matches Howell's "general case"): for a string of radius-of-curvature r, normal force per unit length = T/r, friction per unit length = a*(T/r)^n * (contact width factor). dT/dtheta = a * r^(1-n) * T^n  ==>  T2^(1-n) - T1^(1-n) = (1-n)*a*r^(1-n)*theta.
  Writing q = 1-n and defining mu(T0) = a*(r/T0)^q gives
     T2/T1 = (1 + q*mu*theta/(T1/T0)^q)^(1/q)
  — EXACTLY whipper's formula with q = 0.22 <=> n = 0.78, which lies within Howell's 0.67-1.0 range. Implications that whipper currently ignores: (a) effective mu scales as (r/T)^q, i.e. a SMALLER bend radius gives LESS (Coulomb) friction — about (5/10)^0.22 = 0.86 x between a 5 mm and a 10 mm radius; (b) the law is in terms of contact pressure, so a fatter/flatter rope (wider contact) shifts it.
- Limits: Howell's data are fibre-on-fibre/fibre-on-rod at low loads (mN-N); extrapolation to kN rope-on-carabiner is an assumption.

### 1.3 Stuart I.M. 1961, "Capstan equation for strings with rigidity", Brit. J. Appl. Phys. 12:559, doi 10.1088/0508-3443/12/10/309
- Status: SEARCH SNIPPET / second-hand (iopscience reachable but paywalled). Result (second-hand): with bending stiffness EI the tension ratio exceeds exp(mu*theta); bending correction negligible when the end tensions are >> EI/r^2 (quoted threshold of order 400*EI/D^2 — UNVERIFIED). For a climbing rope EI is small and hard to define (Titt treats bending as a separate, mostly non-frictional loss — see 1.6).

### 1.4 Jung J.H., Pan N., Kang T.J. 2008, "Capstan equation including bending rigidity and non-linear frictional behavior", Mechanism and Machine Theory 43:661-675, doi 10.1016/j.mechmachtheory.2007.06.005; Gao X., Wang L., Hao X. 2015, "An improved capstan equation including power-law friction and bending rigidity for high performance yarn", Mech. Mach. Theory 90:84-94 (authors UNVERIFIED)
- Status: ABSTRACT ONLY / SEARCH SNIPPET (sciencedirect blocked). Both combine Howell power-law friction with bending rigidity; Jung et al. show the ratio depends on the cylinder radius and on the absolute tension (not only on mu*theta), consistent with 1.2. No numbers usable for kN climbing ropes obtained.

### 1.5 Grandgeorge P., Sano T.G., Reis P.M. 2022, "An elastic rod in frictional contact with a rigid cylinder", J. Mech. Phys. Solids 164:104885 (EPFL); companion PNAS/PMC9581844
- URL: open copy (EPFL infoscience / arXiv); local `papers_friction/grandgeorge_jmps.txt` and render of Fig. 15 at `scripts_friction/gg_p21-21.png`. READ in large part.
- Set-up: VPS (silicone elastomer) rods, diameter H = 5 mm, rod-cylinder mu = 0.35 +/- 0.02 measured independently at U = 3 mm/s; cylinders D = 5-50 mm; wrap pi; dimensionless load f0 = F0/(EA).
- Classic capstan predicts T2/T1 = exp(0.35*pi) = 3.0. Measured (Fig. 15, read off the plot):
    d = D/H = 1:  1.6-2.0
    d = 2:        1.7-2.2
    d = 5:        1.8-2.55
    d = 10:       up to ~2.7 (approaches 3 only at large d and suitable load)
  Ratio is NON-MONOTONIC in load: minimum at the transition from point-like contact (rod spanning, two contact points) to extended wrap contact. FE (with full 3D cross-section) reproduces it; 1D elastica fails below d ~ 5 because of cross-section flattening.
  Conclusion quoted: classical capstan "overestimates" the force ratio, "especially for decreasing cylinder diameters". At d ~ 1 (carabiner rod ~10-12 mm vs 9-10 mm rope: d ~ 1-1.3) the effective mu is ~0.45-0.65 x the true mu.
- Limits: homogeneous elastomer rod, not a braided kernmantle rope; quasi-static; sliding regime only. Direction of the effect (lower effective mu at small D/d for a given material mu) is robust; magnitude for rope UNVERIFIED.

### 1.6 Titt S. (bolt-products.com) "Glue-in bolts / belay device theory" Part 7 — bending losses (see also 2.9)
- URL: http://www.bolt-products.com/Glue-inBoltDesign.htm (local `papers_friction/bolt_glue_fulltext.txt`, `titt_belay_device_theory.txt`, images in `titt_img/`). READ IN FULL (relevant parts).
- Measured bending ("non-frictional") loss by pulling rope over needle-roller bearings (no sliding friction) of radius 4-6 mm at 300-600 N: force increase +45-58 % at 180 deg for a 10 mm rope (+40-48 % already at 90 deg), 9 mm rope +43-52 %. The loss SATURATES after ~90 deg wrap (it is spent bending the rope on and off the radius) — it is NOT exponential in theta. In belay plates the bending part is ~57-61 % of total braking at the tested loads.
- Material mu (nylon on aluminium) falls with contact pressure: ~0.4 at 0.05 N/mm^2; 0.28-0.30 (industry), 0.16 often quoted, ~0.10 wet; Fenz data 0.10 -> 0.03 between 15 and 70 N/mm^2. Titt: dynamic mu "speed independent" over the tested range.
- Implication: at a carabiner the loss is roughly  T2 = T1*exp(mu_eff*theta) + B(theta, T1)  or  T2 = (1+b)*T1*exp(mu_eff*theta) with b ~ 0.1-0.5 relative at LOW load and decaying relative to T at high load (bending work per length ~ constant x EI/r^2 + internal friction of strands). This is a likely physical reason for an apparent load-dependent mu that is high at 100 N and low at kN — the same trend whipper encodes via q = 0.22.
- Limits: self-published engineering notes, small sample sizes, quasi-static (pull speed few cm/s).

### 1.7 Singh et al. 2022 (arXiv; local `papers_friction/singh2022.txt`) — ABSTRACT/INTRO READ: a rod with bending stiffness can support unequal end tensions over a cylinder even WITHOUT friction (geometric contribution), i.e. part of the "capstan" ratio at small D/d is friction-independent. Qualitative support for 1.5/1.6.

### 1.8 Speed dependence, static vs kinetic, wet, worn
- Static vs kinetic: Kane 2007 (2.6) mu_k/mu_s = 0.93 (new ropes, Al and steel rings, pi wrap, 353 N). Manning 2000 gives only static. Small effect.
- Speed: Titt — none measurable for nylon/Al; Fuss & Niegl 2010 (3.2) fit a "viscous" coefficient 0.015-0.04 in the device; Grandgeorge measured mu at 3 mm/s only. No source measured rope-over-carabiner mu at fall speeds (several m/s) — GAP.
- Wet: Titt ~-20 % braking in plates, mu ~0.10 wet; deBruin 2023 (3.6) Grigri slips more on wet rope; Kane: no wet data. Petzl/DAV not found.
- Worn/used ropes: Kane — used ropes mu 0.25-0.34 vs new 0.20-0.29 (+20-25 %); deBruin 2023 — used rope gives higher Grigri hold force; Titt — glazed -20 %, gritty +20 %, soft new rope -20 %. Grooved carabiners: no friction data found (only strength: researchsquare rs-7942642 2025, not read).

### 3.9 EN 15151-1:2012 (devices with manually assisted locking) / EN 15151-2:2012 (manual braking devices)
- Status: TABLE OF CONTENTS ONLY (din.de / evs.ee / iteh previews). 15151-1 contains "5.2 Blocking load" and "5.4 Dynamic performance when belaying"; 15151-2 "static strength when used as belay anchor". The required braking/hand-force values were NOT obtained (paywalled) — UNVERIFIED. No standard gives a "slip force" usable for simulation.

### 3.10 Trango "Belay device tests" (local `papers_friction/trango_belaydevicetests.txt`) — skimmed: stopping power in "beer bottles" of hand weight, qualitative; not usable.

---------------------------------------------------------------------------------------------------
## 4. Belayer motion and biomechanics

### 4.1 Leuthäusser U. 2021 (sigmadewe.com) "The belayer is lifted" — see 2.2. READ IN FULL. The only analytical model of a movable belayer found: belayer = point mass m0 coupled through the top carabiner with kappa = exp(-mu*phi) (phi ~ pi). Holding (not lifted) iff m0 > kappa*m1 (static) — dynamically lifted whenever kappa*F_climber > m0*g. Peak force reduction vs fixed belay: Fmax_movable/Fmax_fixed = 1/sqrt(1 + kappa*m1/m0) (for the lifted phase, rope as linear spring). Fitted kappa = 0.7 (Petzl FF 0.29 and 0.67 falls), 0.55 (FF 1). Body compliance negligible (k_h ~ 2e6 N/m; ~1 % of energy). => whipper's point-mass belayer + capstan coupling is the same structure.

### 4.2 DAV Sicherheitsforschung 2016, "Gewichtsunterschiede beim Sichern", DAV Panorama 6/2016 pp. 52-55
- URL: alpenverein.de (local `papers_friction/dav_gewicht2016.txt`). READ IN FULL.
- Test: indoor, falling ring 0-45 kg heavier than belayer; falls 100-150 cm above the 9th draw; belayers 54-100 kg, NO active dynamic belay, semi-automatic devices, 9.5 mm rope (also 11 and 8.9 mm), belayer 1 m from wall; first draw at 280 cm; "safe" = device stopped below 250 cm (i.e. belayer lifted < ~1.5 m and not into draw 1).
- Results: up to 5 kg heavier climber: all falls safe; from 10 kg only with extra measures; thinner rope worsens it; "the faster the belayer braces the feet against the wall (~90 deg to the torso) the less he is pulled up" -> sturdy shoes important. Heavy belayers sometimes had more trouble holding an equally heavy load than light ones with a light load (absolute kg difference matters more than ratio — but DAV keeps the ratio rule: lead max 1.3x, top rope 1.5x).
- Measures table (allowed extra climber weight): skipping a low first draw ('Verzicht auf niedrige 1. Exe') up to ~15 kg; ballast bag ~5 kg; tether to tree up to 150 %; friction clip (neighbour route's first draw) 10-30 kg; Ohm 10-20 kg; "Bauer" 20-45 kg. Friction clip reduced lowering force on the belayer by 75 %, redirect alone 50 %.
- Limits: magazine article, no per-test table, lift height not tabulated.

### 4.3 bergundsteigen #132 (2025) brake assistants (see 2.3) — belayer lift h per test tabulated there (READ IN FULL). Gives belayer lift vs climber/belayer mass with and without Ohm/Zaed/Raed etc.

### 4.4 Schad N.F., Schad Y.F., Garret C., Voris A., Schad H., Schad R. 2023, "Experimental Analysis of the Mechanics of Sport Climbing Falls", J. Eng. Res. Rep. 24(2):28-?, doi 10.9734/jerr/2023/v24i2800 (also hal-03961479, SSRN 4094000)
- Status: ABSTRACT ONLY (journaljerr.com needs approval; hal.science Anubis wall; author site pages.physics.ua.edu 403).
- Abstract: field falls with accelerometers; "major mechanisms to dissipate the energy are the energy losses when accelerating the belayer off the ground and the friction force in the loaded carabiner"; lighter belayers -> longer falls. Draft manuscript (search snippet, UNVERIFIED): belayer 9 % lighter than climber -> ~40 % longer fall (~25 % from rope stretch alone); belayers lighter than ~80 % of climber mass get lifted.

### 4.5 Moyer 2006 (2.10) CMT conclusions: only ~20 cm of belayer lift helps reduce force; the hand acts as an inertial load for the first few hundred ms. Zanantoni 2000 (2.5): belayer inertia can RAISE the peak (inertial phase before the frictional phase). DAV Panorama 3/2014 "Standplatz" (local `dav_stand2014.txt`, READ): multi-pitch body belay (active) 4.4 kN vs 5.7-5.8 kN for others; short tether jerks belayer.

### 4.6 Pulling strength / shoe-floor friction (ergonomics)
- Kroemer K.H.E., Robinson D.E. 1971, "Horizontal static forces exerted by men standing in common working positions on surfaces of various tractions", AMRL-TR-70-114 (DTIC AD0720252). SEARCH SNIPPET ONLY (apps.dtic.mil needs approval). Snippet: push force limited by floor traction; "body weight cannot serve as a reliable predictor for push force capability from floors of various tractions"; appendix of static COF for 19 floors x 8 sole materials (values not obtained).
- Chaffin D.B., Andres R.O., Garg A. 1983, Human Factors 25(5) — maximal push/pull postures. NOT OBTAINED.
- Fischer S.L. et al. 2013, Ergonomics doi 10.1080/00140139.2013.765601 — hand-force capacity limited by strength, balance and shoe-floor friction. SEARCH SNIPPET ONLY.
- Elkington et al. 2024, "Sticky feet: a tribological study of climbing shoe rubber", Sports Engineering, doi 10.1007/s12283-024-00474-4 (OA at eprints.whiterose.ac.uk — host needs approval; link.springer.com served a bot page). ABSTRACT ONLY: static and dynamic COF of 5 climbing rubbers on granite measured; values not obtained. Trade press (European Rubber Journal) snippet: best rubber mu ~0.68 on unpolished granite (tilt test) — UNVERIFIED.
- No study found of belayer shoes on gym floor / dirt, nor of a belayer being dragged. GAP.
- Physics note (mine, not from a source): a person pulled horizontally at harness height h ~ 0.9-1.0 m with feet at most a foot-length behind the centre of mass tips (or must step) when F*h > W*x, x ~ 0.1-0.3 m depending on lean-back => F/W ~ 0.1-0.3 before any sliding at mu ~0.6. Pulled up-and-forward by a rope from the first bolt (angle beta above horizontal), the vertical component also unloads the feet. So Coulomb sliding with mu 0.6 is rarely the governing limit for an upright belayer; stepping/stumbling toward the wall is.

---------------------------------------------------------------------------------------------------
## 5. The human body as a compliant load; injury thresholds

### 5.1 Petzl "Fall comparison with rigid/human mass" — see 2.11: rigid mass -> climber force up to +70 % (but that series also fixed the belayer/device; NOT body compliance alone).
### 5.2 Coley (2.12): "perhaps a 10-15 % difference" between human and steel mass (UNVERIFIED, no source).
### 5.3 Leuthäusser 2021 (2.2): body stiffness k_h ~ 2e6 N/m, body storage ~1 % of rope energy -> body compliance negligible for the peak force.
### 5.4 Fall-arrest industry conversion factor
- OSHA standard interpretation 1991-10-01 (osha.gov, SEARCH SNIPPET): OSHA adopted 1.4 as the rigid-weight-to-human force conversion factor (11.2 kN rigid limit vs 8 kN human limit).
- Gravitec Systems 2007 "Multiplier material testing report" (gravitec.com, SEARCH SNIPPET): measured with human-like vs rigid test weights in 6 ft free falls: 1.4 "inadequate", ~1.10 more accurate (manufacturer report).
- Pérez-Fernández? 2020, "Average force of deployment and maximum arrest force of energy absorber lanyards", PMC7589197 (READ abstract; table note): conversion factor 1.1 for rigid 140 kg mass vs human; EN 355: 6 kN max arrest force; average force Fa ~ 87.5 % of Fm.
- EN 364 torso dummy (100 kg rigid) — Loughborough AR2473 says it under-represents worker body size (snippet).
### 5.5 DGUV/IFA Aus der Arbeit des IFA Nr. 0023 (1/2015), Ottersbach, "Biomechanik beim Auffangen im persönlichen Auffangsystem"
- URL: publikationen.dguv.de (local `papers_friction/dguv_2131.txt`). READ IN FULL (2-page summary).
- Articulated dummy vs human volunteers, same falls, free fall increased from 0.25 m until tolerance; dorsal attachment; full-body harness + energy absorber. Dummy "reproduces human behaviour essentially correctly"; tolerance limit of volunteers at ~1.5 m free fall (bruises, pressure marks); accelerations well below automotive injury limits. NO force or stiffness numbers in the summary (cites Kloß, Lawrenz, Mattern 1994, Die BG 9:546-551 for detail; not obtained).
### 5.6 Baszczynski K. 2020/2021, "Effects of full body harness design on fall arrest performance", Int. J. Occup. Saf. Ergon., doi 10.1080/10803548.2020.1807720 (OA hybrid at tandfonline but returned a bot page). ABSTRACT ONLY: anthropomorphic dummy; dummy displacement in harness, buckle slip, strap tightening; recommends dummy tests in addition to rigid-mass tests. No usable numbers obtained.
### 5.7 Crawford H. 2003, "Survivable impact forces on human body constrained by full body harness", HSL/2003/09 (HSE). NOT OBTAINED (hse.gov.uk URL 404). Second-hand (Roofing Contractor article): recommends limiting arrest force to 4 kN; reviewed the 6 kN EN 355 limit for <= 4 m free fall. HSE CRR 411/2002 could not be identified (maybe CRR 451/2002 "Harness suspension", Seddon — not about impact).
### 5.8 Injury thresholds (as cited; standards not read): UIAA 101/EN 892 single rope max impact force 12 kN (80 kg, FF 1.77) — standard text not read but universally cited; EN 355 energy absorber 6 kN; Crawford/HSL 4 kN recommendation (second-hand); military/parachute literature cited by fall-arrest reviews: ~12 kN (2700 lbf) for brief harness loads (UNVERIFIED here).
### 5.9 Lumped body models from other fields (SEARCH SNIPPET): running/hopping 4-mass models (Nikooyan & Zadpoor review) springs ~6-18 kN/m, dampers ~0.3-1.9 kN s/m — similar order to whipper's 10 kN/m / 800 N s/m but for vertical foot-ground impact, not a sit-harness pull. No fitted harness-body spring-damper from fall-arrest drop tests was found. GAP.

---------------------------------------------------------------------------------------------------
## 6. Swing into the wall; landing tolerance
- No measurement or model of climber wall-impact speed vs belay softness / overhang was found in the literature (searches returned only forum posts and BMC incident reports of ankle/foot injuries after hard catches near overhangs). GAP — whipper would be ahead of the literature here.
- Landing tolerance (proxy): Niu W. et al. 2014, "Peak vertical ground reaction force during two-leg landing: a systematic review and mathematical modeling", BioMed Res. Int., PMC4160626 (PMC returned a captcha; SEARCH SNIPPET ONLY): 60 cm two-leg drop landing peak vGRF 2.38-4.91 BW across studies. Gymnast vs recreational barefoot drops (PMC314389, snippet): first peak ~15-22 N/kg at 60 cm, ~24-33 N/kg at 90 cm. Equivalent drop height h = v^2/(2g): v = 3.4 m/s <-> 0.6 m, 4.2 m/s <-> 0.9 m. Climbers hitting a wall feet-first sideways cannot use full leg flexion, so tolerable speeds are likely lower — UNVERIFIED.

---------------------------------------------------------------------------------------------------
## 7. Quickdraws and the top-anchor ("pulley") factor
- Measured top-runner / climber force ratios (dynamic falls):
    Petzl real falls via Coley: 8.2/5.2 = 1.58 (Grigri)
    deBruin 2018 redirected body belay: 8.0/4.76 = 1.68 (belayer/climber 0.75; 80 kg masses, Munter)
    Vantage 2004: F = 1.7 Fx (assumed-mu model, not measured)
    Coley rule: 1.67 ("3-5-8")
    bergundsteigen #132: F4/F3 ~ 1.7 (top draw / climber, my ratio from their table)
  => belayer-side / climber-side = 0.58-0.80 over ~180 deg; effective mu = -ln(ratio)/pi = 0.07-0.17 (median ~0.10-0.12). These dynamic ratios include belayer inertia and lift, so they are not pure friction.
- Rope drag along a route: Beal effective-fall-factor weights (via Coley): 0.63, 0.49, 0.37, 0.29, 0.225 per successive draw slightly off-line; with rock rub 0.52, 0.33, 0.19, 0.11, 0.06 (protocol unknown). Leuthäusser Seilphysik part 2: drag depends on total deflection angle, "not on curvature" (capstan). DAV 2016: friction clip in a neighbouring route's draw cuts lowering force by 75 %.
- Quickdraw alignment, sling stiffness, extended-sling drag reduction, carabiner rope-bearing radius: NO measurement found (only Petzl/Masterclass qualitative advice). EN 12275 does not specify a rope-bearing radius (UNVERIFIED). GAP.

---------------------------------------------------------------------------------------------------
## Table A. Every friction coefficient found (rope over metal / rock / devices)

| source | pair | mu | static/kinetic | load / pressure | speed | geometry | measured? |
|---|---|---|---|---|---|---|---|
| Kane 2007 | new arborist ropes / polished Al ring | 0.20-0.22 (lowest) | mu_k | T1 = 353 N | slow pull | pi wrap, ring | yes |
| Kane 2007 | new ropes / Al & steel rings, all | mu_s 0.21-0.29, mu_k 0.20-0.28 | both (k/s = 0.93) | T1 = 353 N | slow | pi | yes |
| Kane 2007 | used ropes / rings | 0.25-0.34 | both | 353 N | slow | pi | yes |
| Manning 2000 | rescue rope / rock (several) | 0.5-0.9 | static | ~430 Pa (very low) | 0 | flat | yes |
| Manning 2000 | rope / Al, stainless | 0.7, 0.7 | static | ~430 Pa | 0 | flat | yes |
| Manning 2000 | rope / HDPE | 0.13-0.25 | static | ~430 Pa | 0 | flat | yes |
| Manning 2000 | rope over 90 deg edge, Al / steel / sandstone / HDPE | 0.48 / 0.50 / 0.60 (0.62 at 120 deg) / 0.30 | effective (capstan-fitted) | 111 N | slow | 90 deg edge | yes |
| Manning 2000 | statement | "static mu decreases as normal force increases" | static | | | | yes (qualitative) |
| Attaway 1999 | rope / Al; rope / rock | 0.25; 0.4 | assumed | | | | NO |
| Titt | nylon / Al | 0.4 at 0.05 N/mm^2; 0.28-0.30; 0.16; 0.10 wet; 0.10->0.03 at 15-70 N/mm^2 (Fenz) | dynamic | pressure-dependent | "speed-independent" | | partly second-hand |
| Fuss & Niegl 2010 | rope in figure-8/ATC/HMS | 0.2-0.3 static + viscous 0.015-0.04 | fitted | | velocity term | device | yes (abstract) |
| Grandgeorge 2022 | elastomer rod / cylinder (not rope) | true 0.35; effective 0.15-0.22 at D/H = 1 | kinetic | f0 range | 3 mm/s | pi, D/H 1-10 | yes |
| DAV 2011 drop tests via Leuthäusser | rope / top carabiner | 0.12 (rho = 1.46) | dynamic fitted | peak ~kN | fall | pi | fitted |
| Petzl real falls via Leuthäusser 2021 | rope / top carabiner | 0.11 (kappa 0.70), 0.19 (kappa 0.55) | dynamic fitted | 2.5-4 kN | fall | ~pi | fitted |
| bergundsteigen #132 (my ratio) | rope / top redirect | ~0.10 (0.07-0.13) | dynamic | 3.4-4.8 kN | fall | ~pi | derived |
| deBruin 2018 (my ratio) | rope / anchor carabiner | ~0.09 (0.75) | dynamic incl. belayer inertia | 4.8 kN | fall | ~pi | derived |
| Petzl via Coley (my ratio) | rope / top draw | ~0.17 (0.58) | dynamic | 5.2 kN | fall | ~pi | derived |
| Vantage 2004 | rope / carabiner | 0.114 (Fy = 0.7 Fx) | assumed | | | | NO |
| Moyer/Petzl simulator | carabiner efficiency 66.6 % => mu ~0.13 | | assumed | | | pi | NO (model input) |
| Beal EFF weights (via Coley) | successive draws | ratio ~0.78/draw in line; ~0.6/draw with rock rub | ? | ? | ? | slightly off-line | unknown protocol |

## Table B. Recommended parameter values, spread and source

| parameter | recommended | spread | basis |
|---|---|---|---|
| mu rope-carabiner (Al, dry, new rope) at kN loads in a fall, as a pure capstan mu | 0.11-0.13 | 0.07-0.19 | dynamic fits: DAV 2011 0.12, Petzl 0.11/0.19, bus132 0.10, deBruin 0.09 |
| same at low load (100-400 N, lowering, slack-taking) | 0.20-0.25 | 0.16-0.34 | Kane 0.20-0.29 at 353 N; Titt's bending loss; Manning 0.48 at 111 N on a sharp 90 deg edge (includes bending) |
| load dependence | mu_eff ~ T^-q with q ~ 0.2-0.3 is plausible but NOT directly measured for rope on carabiners; q = 1-n with Howell n = 0.67-1 gives q = 0-0.33 | | Howell; Titt F_brake ~ F_hand^0.7 (q ~0.3 in a device); Manning qualitative |
| radius dependence | Howell form: mu_eff ~ (r/T)^q (smaller radius less Coulomb friction) but bending loss grows as radius shrinks; net effect at D/d~1 measured only for elastomer rods: effective mu ~0.5-0.65 x material mu | | Grandgeorge 2022; Titt |
| speed dependence | none (use constant) | small viscous term possible (Fuss 0.015-0.04) | Titt; Fuss & Niegl |
| static vs kinetic | mu_k = 0.93 mu_s | 0.9-1.0 | Kane 2007 |
| wet rope | x0.6-0.8 | | Titt (-20 %, mu 0.10 wet); deBruin 2023 (more Grigri slip) |
| used/dirty rope | x1.2-1.25 | | Kane; Titt (+20 % gritty, -20 % glazed) |
| mu rope-rock (edge, sliding) | 0.4-0.6 effective at low load | 0.4-0.9 (static, very low pressure) | Manning 2000 (sandstone 0.60 at 111 N); Attaway 0.4 assumed. NO rock-type data (limestone/gneiss/granite) at kN found |
| device brake force, tube/ATC | F = FMF * F_hand, FMF ~5-7.5 (10 mm rope); F ~ F_hand^0.7 | 1-3 kN for hand 0.1-0.42 kN; "slips at 2-3 kN" | Titt; Moyer; Vantage |
| device, Munter/HMS | FMF ~7.5-8.5 | 1.5-3.5 kN | Titt; Moyer; Zanantoni (slip ~ constant, fall-height independent) |
| device, figure-8 | FMF 5.5-7.5 | | Titt |
| Grigri (locked, slipping) | slips at 3-6 kN depending on rope; 2.8 kN quasi-static with 8.9 mm hands-off | 2.8-10 kN (used rope) | DAV 2015; deBruin 2023; Titt 4-5.4 kN |
| Click-Up / Matik / Ergo hands-off | 1.4 / 2.1 / 1.9 kN | carabiner-dependent | DAV 2015 |
| Jul2 / Mega Jul / Smart hands-off | 0.5 / 0.5 / 0.6 kN (rely on hand; >2.5 kN uncontrolled slip possible) | | DAV 2015; Titt via deBruin |
| hand grip force on brake strand | 0.2-0.25 kN | 0.07-0.42 kN | deBruin; Stronge & Thomas (snippet 0.074-0.368); Titt 150-400 N; Mauthner 46/209/425 N |
| shoe-ground mu | 0.6 dry rubber (plausible, UNVERIFIED for gym floor); but tipping governs: F/W ~0.1-0.3 for upright belayer | | no belayer-specific source; physics |
| body: rigid-vs-human force ratio (body alone) | 1.0-1.15 | 1.1 (Gravitec, EN 355 practice) to 1.4 (OSHA); Petzl's 1.7 includes belayer/device | Leuthäusser (negligible), Coley 10-15 %, Gravitec 1.10 |
| body spring between harness and CoM | stiff (Leuthäusser ~2e6 N/m); no harness-body k/c fitted to drop tests found | whipper 10 kN/m is ~200x softer | Leuthäusser 2021 |
| top-anchor force / climber force | 1.6-1.7 | 1.58-1.75 | Petzl 1.58, deBruin 1.68, Coley 1.67, bus132 ~1.7, Vantage 1.7 |
| belayer/climber force (single redirect, dynamic) | 0.6-0.75 | 0.55-0.80 | same sources |
| injury limits | 12 kN (UIAA rope max), 6 kN (EN 355 arrest), 4 kN (HSL recommendation, second-hand) | | standards (not read) |

---------------------------------------------------------------------------------------------------
## Where the current model disagrees with the literature

1. Load exponent q = 0.22 (mu ~ T^-0.22). The FORM is exactly Howell's power-law capstan (n = 0.78, inside Howell's 0.67-1.0), so it is theoretically respectable. But no source measured rope-over-carabiner friction at several loads: Kane 2007 used one load (353 N); Manning only states qualitatively that mu falls with normal force; Titt's evidence is device braking ~F_hand^0.7 and pressure-dependent nylon/Al mu. The exponent is therefore plausible, not supported. Note that the same apparent load dependence is produced by a load-independent bending loss added to a constant-mu capstan (Titt: +40-58 % at 300-600 N that saturates after 90 deg) — a different functional form (additive, angle-saturating) with the same trend. The cap at 0.33 below 100 N is consistent with Kane's used-rope values (0.25-0.34) but has no direct source.

2. mu = 0.17 at 2 kN. Dynamic fits at the top carabiner cluster at 0.10-0.12 (DAV 2011 0.12; Leuthäusser/Petzl 0.11; bergundsteigen #132 ~0.10; deBruin ~0.09), with one outlier 0.17-0.19 (Petzl FF 1). With q = 0.22 whipper gives ~0.14 at 4.5 kN, i.e. 20-40 % above the median of the drop-test fits. Probably biased high for falls; about right for slow (lowering/hanging) loads.

3. Plain capstan at D/d ~ 1. Grandgeorge 2022 shows the capstan law overestimates the force ratio by up to a factor ~1.5-1.9 at D/H = 1 for a given material mu, and the ratio is non-monotonic in load. Titt shows a sizeable non-exponential bending loss. Both effects push in opposite directions (less Coulomb friction, more bending loss), which is presumably why fitted mu_eff ~0.1 works. Using exp(mu*theta) with a FITTED mu_eff is defensible; using a material mu (0.2-0.35) in exp(mu*theta) would not be. The model has no radius dependence; Howell's own form would predict one.

4. No speed dependence / no static-kinetic difference. Supported: mu_k/mu_s = 0.93 (Kane), Titt sees no speed effect. Fuss & Niegl's viscous term is the only counter-evidence. Fine as is; a 7 % stick-slip difference could matter only for stick-slip "bounce" of a hanging climber (Attaway).

5. Rock friction 0.30/0.38/0.45 by rock type "at 2 kN", growing with contact length. NOT found anywhere: no source gives rock-type-specific rope friction, and no source gives a contact-length dependence. Manning's measured values are higher (sandstone edge 0.60 at 111 N; static on rock 0.5-0.9 at very low pressure). With a load exponent, 0.30-0.45 at 2 kN corresponds to ~0.5-0.7 at 100 N — compatible with Manning, but this is extrapolation. Wet and edge-radius effects (Attaway edge ratios) are missing.

6. Belay device as constant lock/slip force. Partly supported: Zanantoni (HMS braking force independent of fall height), Vantage (tube slips at 2-3 kN), Grigri slips at 3-6 kN. But (a) for manual devices the slip force = FMF x hand force (5-8.5 x 0.15-0.4 kN) and scales ~F_hand^0.7, and depends on rope diameter, wetness, wear (+/-20-50 %); (b) the hand is an inertial load during the first few hundred ms (CMT/Moyer; Zanantoni's inertial phase) — a constant slip threshold misses the early force spike/plateau; (c) assisted tubes (Jul, Smart) need 30-50 cm of rope travel/flip before locking and are only 0.5 kN hands-off; (d) Grigri hold force varies 5-10 kN with rope condition. A "constant slip force by device type x rope factor", plus a short travel/delay before engagement for assisted tubes, would match the literature better than a single number.

7. Point-mass belayer lifted when the pull exceeds the weight. Same structure as Leuthäusser 2021, which fits Petzl data well; supported. Missing: belayer bracing feet on the wall (DAV 2016: the faster the bracing, the less lift), active jumping (soft catch), and the delay of belayer reaction. The DAV 2016/bus132 lift data (lift heights vs mass difference and brake assistants) are the best available validation set.

8. Ground drag with Coulomb shoe friction 0.6 (0.3 when running). No literature on belayer sliding found. Physically an upright person pulled at harness height tips/steps at F/W ~0.1-0.3, long before sliding at 0.6; the realistic limit is a stepping/stumbling motion toward the wall, not sliding. Treating the belayer as a sliding point mass with mu 0.6 overstates horizontal resistance unless the belayer is braced/leaning back. No measured shoe-floor COF for gym floors/dirt was obtained (Kroemer & Robinson 1971 has them but was not reachable).

9. Body as spring 10 kN/m + damper 800 N s/m. Leuthäusser estimates the body as nearly rigid (~2e6 N/m, ~1 % of energy). Fall-arrest practice uses rigid-to-human factors of 1.1 (Gravitec, EN 355 practice) up to 1.4 (OSHA legacy). Petzl's "up to 70 %" includes belayer movement and device slip, so fitting a body spring to Petzl's comparison would attribute belayer/device effects to the body. A 10 kN/m body spring in series with a rope of ~5-20 kN/m (short rope in a fall) absorbs a large share of the energy and changes the peak noticeably; this conflicts with Leuthäusser and with the 1.1 factor. Check whether the three Petzl falls can be fitted equally well with a stiffer body (k >= 50-100 kN/m) and more belayer/device compliance. No harness-body spring-damper fitted to drop tests exists in the literature found.

10. Top-anchor factor. Whipper should reproduce 1.6-1.7 with a single redirect at peak; that is a good built-in validation check (Petzl 1.58, deBruin 1.68, bus132 1.7).

---------------------------------------------------------------------------------------------------
## Hosts still blocked
idp.nature.com
research-repository.rmit.edu.au
joa.isa-arbor.com
www.itrsonline.org
archive.org
journaljerr.com
idp.springer.com
www.ebi.ac.uk
apps.dtic.mil
eprints.whiterose.ac.uk
dspace.zcu.cz
yadda.icm.edu.pl
pages.physics.ua.edu
(bot walls / captcha, not firewall: hal.science, verticalsection.caves.org, core.ac.uk, pmc.ncbi.nlm.nih.gov (reCAPTCHA late in the session), www.tandfonline.com (PDF), link.springer.com (PDF); www.hse.gov.uk reachable but the HSL/CRR PDF URLs return 404)

---------------------------------------------------------------------------------------------------
## Top 10 to read in full (local copies; directory data/external/literature/papers_friction/)
1. bus132_gewichtsausgleich.pdf — 2025 DAV/Bayreuth brake-assistant drop tests: F1-F4, belayer lift, beta (best validation set for redirect friction + belayer lift).
2. grandgeorge_jmps.pdf — capstan at D/H = 1-10; Fig. 15 (p. 21).
3. bolt_glue_fulltext.txt + titt_belay_device_theory.txt + titt_img/ — bending loss, nylon mu vs pressure, device power ratios, hand force.
4. kane2007.pdf — static/kinetic mu of ropes over Al/steel rings, new vs used.
5. manning_paper_mra.pdf — rope on rock/metal edges, static mu, edge tests.
6. zanantoni2000.pdf — UIAA/CAI belay dynamics: slip, inertial vs frictional phase, last-runner load.
7. debruin_fixedpoint.pdf and debruin_grigri.pdf — anchor/climber/belayer force triplets; hand force; Grigri slip vs rope condition.
8. vantage2004.pdf — Swedish model with stick-slip device, unanchored belayer.
9. dav_halbautomaten2015.pdf and dav_gewicht2016.pdf — device hands-off brake forces; lift vs weight difference.
10. moyer_simulation_belays.pdf — hand-force data, FMF table, CMT hand-phase conclusions.
(Also Leuthäusser LEU_*.txt in ../papers_rope/ — the movable-belayer theory.)
