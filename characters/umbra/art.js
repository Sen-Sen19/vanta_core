// UMBRA art - THE COSMIC VOID. A colossal cosmic humanoid: not a man in dark clothes, but darkness itself in a body.
// Same shared ragdoll (body.js): only sizes, colors, poses and drawing hooks. Nothing in arena.js / body.js / main.js is changed. Hitbox is still 30x52 (visual only: he is drawn taller).
//
// LOOK (visual inspiration: the cosmic / gravitational feel of Enigma - nothing copied)
//   Body      very broad shoulders, massive thick chest, normal-sized head and arms/hands. One continuous silhouette (torso() hook): chest -> waist -> a long floating TAPER. No legs, no feet.
//   Surface   deep black with violet nebula + tiny stars UNDER the skin (two drifting texture layers clipped to the body, so it does not look like a printed costume).
//             Gravity: stars are stretched along curved lines around the chest, nebula arcs curve around invisible centers, particles orbit shoulders / chest / elbows, space is warped around him.
//   Fractures irregular dimensional cracks (deep violet light) on shoulders, chest, upper torso, forearms and the lower taper.
//   Face      smooth, featureless. Only two pupil-less pure-white eyes (the brightest permanent thing on him). No mouth / nose / ears / hood.
//   Lower     the taper narrows to a tip just above the ground; wispy shadow tendrils trail behind and dissolve into particles. The invisible ragdoll legs only decide the waist height (see below).
//   Power     f._ui (0..1, smoothed, set in behind()) = how active he is: skills, charge and casts raise it -> more distortion, particles, brighter fractures and eyes.
//
// HOW THE LEGS ARE HIDDEN (same trick as Nethros - do not change thigh.w / shin.w / foot / outline in `body`)
//   The ragdoll always has legs. Here they are invisible. They only decide how high the waist floats (H0). T + SH = leg length, YS = H0 / 21 rescales the old pose heights (Y) to the new waist height.
//
// REDESIGN (flat ink look): the old purple nebula texture, stretched star dashes, scratchy cracks and glow haze are gone. See `LOOK` near the entity code below.
// Hooks used: body, colors, foot (none), pose() = float + glide, attack() + spring() = the 3 sphere casts + the charge, torso() = the whole cosmic body + head,
//             behind() = lensing, tendrils, back particles, front() = arm textures, hands, eyes, cast glow, shot() = flying sphere, fxBack()/fx() = claw / rift / hand.
// SETTINGS: FLOAT = how much he sways in idle (0 = none)   LAG = how late the head follows the body (0 = none)   COSMIC = strength of the nebula / stars / distortion (0 = plain black, 1 = default)
(() => {
  const FLOAT = 1, LAG = 1, COSMIC = 1;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smoothU = u => u * u * (3 - 2 * u);
  const CP = .3;                                 // charge freeze point = chargeP in skills.js
  const T = 15, SH = 14.5;                       // invisible thigh + shin length (must match body below)
  const H0 = 28, YS = H0 / 21;                   // waist height above the ground, and the scale from the old pose heights (21) to it
  const LT = 20;                                 // torso length (must match body.torso.len)

  // ---- BASIC ATTACK: 3 casts. Every cast = COIL (slow + soft: hand pulls back, void gathers) then RELEASE (fast + stiff: hand thrusts, sphere leaves) ----
  // p = 0..1 over the swing. C = release = shot.p in skills.js (keep them the same).
  //   1 LEFT  (near arm) - low coil, hand scoops back, then pushes the sphere out straight.        C = .50
  //   2 RIGHT (far arm)  - hand goes HIGH behind his head, then throws the sphere down-forward.     C = .50
  //   3 BOTH arms        - deep crouch, arms spread wide gathering, then both hands slam together in front = big sphere.  C = .525
  const C = [.5, .5, .525];
  const STEP = [
    { // 1 LEFT
      aN:[[0,.3],[.12,-.2],[.3,-.8],[.42,-.8],[.5,1.5],[.6,1.56],[.8,1.2],[1,.3]],
      eN:[[0,.55],[.3,2.0],[.42,2.0],[.5,.1],[.6,.06],[.8,.5],[1,.55]],
      aF:[[0,-.1],[.3,-.7],[.5,.2],[1,-.1]], eF:[[0,.5],[.3,1.3],[.5,.7],[1,.5]],
      lean:[[0,.05],[.3,-.3],[.42,-.3],[.5,.38],[.6,.42],[.8,.26],[1,.05]],
      head:[[0,0],[.3,.25],[.5,.12],[.64,-.3],[.82,-.1],[1,0]],                 // head arrives LATE (ghost feel)
      tN:[[0,.26],[.3,-.2],[.5,.6],[.8,.5],[1,.26]], tF:[[0,-.2],[.3,-.55],[.5,-.7],[.8,-.45],[1,-.2]],
      Y:[[0,21],[.3,18.5],[.42,18.5],[.5,19.5],[1,21]]
    },
    { // 2 RIGHT
      aF:[[0,-.1],[.3,2.85],[.42,2.95],[.5,1.35],[.62,1.1],[.8,.5],[1,-.1]],
      eF:[[0,.5],[.3,.9],[.42,.9],[.5,.15],[.62,.2],[1,.5]],
      aN:[[0,.3],[.3,-.9],[.5,-1.1],[.8,-.4],[1,.3]], eN:[[0,.55],[.5,.7],[1,.55]],
      lean:[[0,.05],[.3,-.38],[.42,-.42],[.5,.32],[.62,.48],[.8,.28],[1,.05]],
      head:[[0,0],[.3,.2],[.5,.2],[.66,-.35],[.84,-.1],[1,0]],
      tN:[[0,.26],[.3,.45],[.5,.15],[.8,.2],[1,.26]], tF:[[0,-.2],[.3,-.35],[.5,-.75],[.8,-.4],[1,-.2]],
      Y:[[0,21],[.3,19],[.42,19],[.5,20],[1,21]]
    },
    { // 3 BOTH
      aN:[[0,.3],[.1,-.3],[.3,-1.0],[.45,-1.0],[.525,1.45],[.66,1.5],[.85,1.0],[1,.3]],
      eN:[[0,.55],[.3,1.9],[.45,1.9],[.525,.12],[.66,.1],[.85,.5],[1,.55]],
      aF:[[0,-.1],[.1,-.4],[.3,-1.15],[.45,-1.15],[.525,1.45],[.66,1.5],[.85,1.0],[1,-.1]],
      eF:[[0,.5],[.3,1.9],[.45,1.9],[.525,.12],[.66,.1],[.85,.5],[1,.5]],
      lean:[[0,.05],[.1,.2],[.3,-.42],[.45,-.45],[.525,.34],[.66,.42],[.85,.2],[1,.05]],
      head:[[0,0],[.3,.3],[.525,.2],[.7,-.35],[.9,-.1],[1,0]],
      tN:[[0,.26],[.3,.3],[.525,.5],[.85,.4],[1,.26]], tF:[[0,-.2],[.3,-.5],[.525,-.55],[.85,-.4],[1,-.2]],
      Y:[[0,21],[.1,18],[.3,16.5],[.45,16.5],[.525,19.5],[1,21]]
    }
  ];
  // CHARGED THROW (after letting go): arms drop from over the head down + forward, body whips forward. Throw moment = chargeShot.p (.5) in skills.js.
  const THROW = {
    aN:[[CP,2.6],[.42,2.45],[.5,1.4],[.62,1.2],[.85,.8],[1,.3]],  eN:[[CP,.55],[.5,.2],[.62,.15],[1,.55]],
    aF:[[CP,2.45],[.42,2.3],[.5,1.35],[.62,1.15],[.85,.7],[1,-.1]], eF:[[CP,.7],[.5,.2],[.62,.15],[1,.5]],
    lean:[[CP,-.25],[.42,-.4],[.5,.45],[.62,.52],[.85,.25],[1,.05]], head:[[CP,.3],[.5,.2],[.68,-.35],[.88,-.1],[1,0]],
    tN:[[CP,.3],[.5,.7],[1,.26]], tF:[[CP,-.3],[.5,-.72],[1,-.2]], Y:[[CP,20],[.42,17.5],[.5,19.5],[1,21]]
  };
  // knee angle that puts the ankle at height Y for thigh angle th, so BOTH (invisible) feet stay on the same height and the waist is exactly where we want it
  const legK = (th, Y) => { const a = Math.acos(clamp((Y - T * Math.cos(th)) / SH, -1, 1)); const k = th - a; return k > .05 ? k : th + a; };
  // pose a skill from keyframes (same format as the basic casts). Y keyframes are the old heights: they are rescaled by YS.
  const keyPose = (tg, p, s, K) => {
    ['aN', 'eN', 'aF', 'eF', 'lean', 'head', 'tN', 'tF'].forEach(j => tg[j] = K(p, s[j]));
    const Y = Math.min(K(p, s.Y) * YS, .97 * (T + SH) * Math.min(Math.cos(tg.tN), Math.cos(tg.tF)));
    tg.kN = legK(tg.tN, Y); tg.kF = legK(tg.tF, Y);
  };
  const setLegs = (tg, Y) => { const m = .97 * (T + SH) * Math.min(Math.cos(tg.tN), Math.cos(tg.tF)); tg.kN = legK(tg.tN, Math.min(Y, m)); tg.kF = legK(tg.tF, Math.min(Y, m)); };

  // SINGULARITY cast (A.skill 'singularity', p over `cast` + .25 s): the near arm winds back, then BOTH arms thrust out toward the marked spot and hold, channeling
  const SINGP = {
    aN:[[0,.3],[.2,-.4],[.5,1.55],[1,1.6]], eN:[[0,.55],[.2,1.5],[.5,.1],[1,.1]],
    aF:[[0,-.1],[.25,-.3],[.55,1.3],[1,1.35]], eF:[[0,.5],[.25,1.2],[.55,.2],[1,.2]],
    lean:[[0,.05],[.2,-.2],[.5,.3],[1,.3]], head:[[0,0],[.5,.15],[1,.15]],
    tN:[[0,.26],[.5,.5],[1,.45]], tF:[[0,-.2],[.5,-.5],[1,-.4]], Y:[[0,21],[.5,19.5],[1,19.5]]
  };
  // ABYSSAL CARESS (A.skill 'caress'; A.ph 0 rift / 1 rise / 2 lift / 3 strokes / 4 press / 5 slam / 6 sink; A.pp = progress, A.sp = progress of the current stroke). He MIRRORS the entity:
  // the near hand is held out palm-up (it holds the enemy up), the far hand sweeps slowly down and back up (it strokes).
  const ultPose = (tg, A) => {
    const ph = A.ph || 0, pp = A.pp || 0, e = pp * pp * (3 - 2 * pp), lp = (a, b, k) => a + (b - a) * k;
    let P;
    if(ph === 0) P = {aN:lp(.4, .9, e), aF:lp(.2, .7, e), eN:.5, eF:.5, lean:.12, head:0};                       // arms low, pointing at the rift
    else if(ph === 1) P = {aN:lp(.9, 1.7, e), aF:lp(.7, 2.3, e), eN:lp(.5, .25, e), eF:lp(.5, .9, e), lean:lp(.1, -.1, e), head:.2};   // arms rise like a conductor's
    else if(ph === 2) P = {aN:lp(1.7, 1.85, e), aF:2.3, eN:.25, eF:.9, lean:-.1, head:.25};                       // holding up
    else if(ph === 3) P = {aN:lp(1.85, 1.45, e), eN:.25, aF:lp(2.45, 2.85, e), eF:lp(.5, .1, e), lean:lp(-.12, -.32, e), head:lp(.25, .45, e)};   // the far hand grips up high and pulls, he leans back with the strain
    else if(ph === 4) P = {aN:lp(1.45, 1.85, e), eN:.25, aF:lp(2.85, 1.6, e), eF:lp(.1, .5, e), lean:lp(-.32, .35, e), head:lp(.45, -.1, e)};   // the snap
    else if(ph === 5) P = {aN:.5, aF:.4, eN:.2, eF:.2, lean:.5, head:-.2};                                       // thrown
    else P = {aN:lp(.5, .3, e), aF:lp(.4, -.1, e), eN:.5, eF:.5, lean:lp(.5, .05, e), head:lp(-.2, 0, e)};
    Object.assign(tg, P, {tN:.3, tF:-.3}); setLegs(tg, (ph === 5 ? 18.5 : 20) * YS);
  };
  // ---- the ENTITY (Abyssal Caress). A colossal cosmic figure: Umbra's own shape, but huge, rising out of the rift BEHIND the enemy. Same look as him: black body, violet rim, stars under the skin, two white eyes, no mouth. ----
  // two-bone arm: shoulder (sx, sy) -> hand (tx, ty). side = which way the elbow bends (+1 / -1 x facing). Returns the elbow + where the hand really ends (clamped to the arm's reach).
  const ik = (sx, sy, tx, ty, l1, l2, side) => {
    const dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy) || 1, dm = Math.min(d, l1 + l2 - .5), ux = dx / d, uy = dy / d;
    const a = (l1 * l1 - l2 * l2 + dm * dm) / (2 * dm), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    return {ex:sx + ux * a - uy * h * side, ey:sy + uy * a + ux * h * side, hx:sx + ux * dm, hy:sy + uy * dm};
  };
  // ---- LOOK (redesign): ink-black surface and ONE crisp pale rim on the lit (front) edge. No glow haze, no nebula smear. The only light on him: the rim, a few still stars,
  //      the void core in his chest, the eclipse ring around his head and the two white eyes. Violet is a single accent (under the cracks, the black hole). ----
  const INK = '#050408';
  const RIMC = a => 'rgba(232,226,250,' + a + ')';
  const VIOC = a => 'rgba(122,92,230,' + a + ')';
  // a tapered capsule (round ends, w0 -> w1) as a filled shape
  const taper = (cx, x0, y0, x1, y1, w0, w1, fill) => {
    const an = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(an), ny = Math.cos(an), r0 = w0 / 2, r1 = w1 / 2;
    cx.beginPath(); cx.moveTo(x0 + nx * r0, y0 + ny * r0); cx.lineTo(x1 + nx * r1, y1 + ny * r1); cx.arc(x1, y1, r1, an + Math.PI / 2, an - Math.PI / 2, true);
    cx.lineTo(x0 - nx * r0, y0 - ny * r0); cx.arc(x0, y0, r0, an - Math.PI / 2, an + Math.PI / 2, true); cx.closePath(); cx.fillStyle = fill; cx.fill();
  };
  // the entity's arm: shoulder (sx, sy) -> elbow -> wrist, thick at the shoulder and thin at the wrist, pale rim, ink inside, a few still stars
  const armDraw = (cx, sx, sy, k, t, fx) => {
    const W0 = 27, W1 = 17, W2 = 9.5, R = 2.8;
    taper(cx, sx, sy, k.ex, k.ey, W0 + R, W1 + R, RIMC(.5)); taper(cx, k.ex, k.ey, k.hx, k.hy, W1 + R, W2 + R, RIMC(.5));
    taper(cx, sx, sy, k.ex, k.ey, W0, W1, INK); taper(cx, k.ex, k.ey, k.hx, k.hy, W1, W2, INK);
    for(let i = 0; i < 7; i++){
      const u = .1 + i * .13, up = u < .5, a = up ? [sx, sy, k.ex, k.ey, u * 2] : [k.ex, k.ey, k.hx, k.hy, (u - .5) * 2];
      const px = lerp(a[0], a[2], a[4]) + ((i * 7) % 5 - 2) * 1.8, py = lerp(a[1], a[3], a[4]) + ((i * 3) % 5 - 2) * 1.6;
      cx.fillStyle = RIMC(.22 + .4 * (.5 + .5 * Math.sin(t * 1.4 + i * 2.1 + fx))); cx.beginPath(); cx.arc(px, py, .85, 0, 7); cx.fill();
    }
  };
  // one long finger: 3 bones that taper, each bending `bend` more than the one before; rim pass then ink pass
  const finger = (cx, x, y, a0, len, bend, w) => {
    const seg = [.46, .32, .22]; let a = a0, px = x, py = y; const pts = [[x, y, w]];
    for(let i = 0; i < 3; i++){ px += Math.cos(a) * len * seg[i]; py += Math.sin(a) * len * seg[i]; a += bend; pts.push([px, py, w * (1 - .22 * (i + 1))]); }
    for(let pass = 0; pass < 2; pass++) for(let i = 0; i < 3; i++) taper(cx, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], pts[i][2] + (pass ? 0 : 2.4), pts[i + 1][2] + (pass ? 0 : 2.4), pass ? INK : RIMC(.6));
  };
  // the STROKING hand. (x, y) = wrist, fingers point along `rot`. spread = how far the fingers fan, curl = how much they bend, sway = slow ghostly wave of the fingers
  const caressHand = (cx, x, y, rot, s, spread, curl, sway, t) => {
    cx.save(); cx.translate(x, y); cx.rotate(rot);
    cx.beginPath(); cx.ellipse(11 * s, 0, 14 * s, 11.5 * s, 0, 0, 7); cx.fillStyle = INK; cx.fill(); cx.strokeStyle = RIMC(.55); cx.lineWidth = 1.5; cx.stroke();
    const L = [27, 34, 37, 32, 22];
    for(let i = 0; i < 5; i++){
      const k = i - 2, a = k * spread + (i === 4 ? .5 : 0), b = curl * .5 + Math.sin(t * 2.2 + i * 1.1) * sway;
      finger(cx, 21 * s, k * 4.6 * s * (i === 4 ? 1.3 : 1), a, L[i] * s, b, 7 * s);
    }
    cx.restore();
  };
  // the HOLDING hand, in two parts so the enemy can sit in it: 'back' = the palm under their feet, 'front' = the fingers curling up around them. curl 0 = open flat .. 1 = closed around them.
  const holdHand = (cx, x, y, b, curl, t, part) => {   // (x, y) = middle of the palm, b = which side the entity is on (+1 / -1)
    if(part === 'back'){
      cx.fillStyle = INK; cx.strokeStyle = RIMC(.6); cx.lineWidth = 2;
      cx.beginPath(); cx.ellipse(x, y, 34, 8.5, 0, 0, 7); cx.fill(); cx.stroke();
      cx.strokeStyle = RIMC(.16); cx.lineWidth = 1; cx.beginPath(); cx.ellipse(x, y, 20, 4.5, 0, 0, 7); cx.stroke();
      return;
    }
    for(let i = 0; i < 4; i++){                                                                                   // four fingers wrap the front of the enemy, thumb is out of sight behind them
      const bx = x - b * (13 + i * 6.5), by = y + 2 - i * .8, hh = (18 + 11 * curl) + (i % 2) * 5, out = (1 - curl) * 9;
      const tx = bx - b * (out + 2 - 6 * curl), ty = by - hh;
      cx.beginPath(); cx.moveTo(bx, by); cx.quadraticCurveTo(bx - b * (7 + 3 * (1 - curl)), by - hh * .55, tx, ty);
      cx.strokeStyle = RIMC(.6); cx.lineWidth = 10; cx.lineCap = 'round'; cx.stroke(); cx.strokeStyle = INK; cx.lineWidth = 7.6; cx.stroke();
    }
  };
  // the entity's body + head (no arms). (EX, SY) = middle of its shoulders, gy = the ground it rises from (the column tapers down into the rift), fd = which way it faces, lk = how closely it looks at the enemy (0..1)
  const entBody = (cx, EX, SY, gy, fd, t, lk, pw) => {
    const Lc = Math.max(110, gy - SY), P = new Path2D();
    P.moveTo(EX - 54, SY + 10); P.quadraticCurveTo(EX - 50, SY - 8, EX - 14, SY - 9); P.lineTo(EX + 14, SY - 9); P.quadraticCurveTo(EX + 50, SY - 8, EX + 54, SY + 10);
    P.bezierCurveTo(EX + 55, SY + 38, EX + 25, SY + 58, EX + 13, SY + 82); P.bezierCurveTo(EX + 11, SY + Lc * .5, EX + 6, SY + Lc * .8, EX + 2, SY + Lc);
    P.lineTo(EX - 2, SY + Lc); P.bezierCurveTo(EX - 6, SY + Lc * .8, EX - 11, SY + Lc * .5, EX - 13, SY + 82); P.bezierCurveTo(EX - 25, SY + 58, EX - 55, SY + 38, EX - 54, SY + 10); P.closePath();
    const g = cx.createLinearGradient(0, SY - 10, 0, SY + Lc); g.addColorStop(0, INK); g.addColorStop(.55, 'rgba(5,4,8,.97)'); g.addColorStop(1, 'rgba(5,4,8,.08)');
    cx.fillStyle = g; cx.fill(P);
    cx.save(); cx.clip(P);
    const lg = cx.createLinearGradient(EX + fd * 58, 0, EX + fd * 28, 0); lg.addColorStop(0, RIMC(.36)); lg.addColorStop(1, RIMC(0));       // the lit side faces the enemy
    cx.fillStyle = lg; cx.fillRect(EX - 70, SY - 12, 140, Lc + 14);
    const r = rng(777);                                                                                          // a few still stars under the skin (dots, nothing smeared)
    for(let i = 0; i < 28; i++){ const sx = EX + (r() - .5) * 96, sy = SY + r() * Lc * .62, tw = .5 + .5 * Math.sin(t * (.7 + r() * 1.5) + r() * 6), big = r() > .86; cx.fillStyle = RIMC((big ? .7 : .4) * (.4 + .6 * tw)); cx.beginPath(); cx.arc(sx, sy, big ? 1.2 : .75, 0, 7); cx.fill(); }
    const cX = EX, cY = SY + 30, cr = 9.5 + 2 * pw;                                                             // the VOID CORE: a hole in the chest, a thin ring, a tilted disk
    for(let j = 0; j < 2; j++){ const rr = cr + 8 + j * 8, a0 = t * (.4 + .15 * j) * (j ? -1 : 1) + j * 2.4; cx.strokeStyle = RIMC(.1 + .12 * pw); cx.lineWidth = 1; cx.beginPath(); cx.arc(cX, cY, rr, a0, a0 + 1.5); cx.stroke(); }
    const gl = .6 + .35 * pw;
    [[[0, -1], [-6, -18], [4, -31], [-3, -46], [-12, -58]], [[8, 3], [14, 20], [9, 36], [16, 52]], [[-9, 3], [-18, 16], [-13, 30], [-20, 44]]].forEach(c => strokeCrack(cx, c.map(q => ({x:cX + q[0] * (q[1] < 0 ? 1 : 1), y:cY + q[1] + (q[1] < 0 ? -cr : cr * .6)})), gl));
    cx.fillStyle = '#000'; cx.beginPath(); cx.arc(cX, cY, cr, 0, 7); cx.fill(); cx.strokeStyle = RIMC(.85); cx.lineWidth = 1.6; cx.stroke();
    cx.strokeStyle = RIMC(.45); cx.lineWidth = 1; cx.beginPath(); cx.ellipse(cX, cY, cr * 2.5, cr * .6, -.3, 0, 7); cx.stroke();
    cx.restore();
    cx.strokeStyle = RIMC(.26); cx.lineWidth = 1.2; cx.stroke(P);
    // head: turns toward the enemy while it strokes (lk), a slow tilt; an ECLIPSE ring around it, bright crescent on the lit side; two white slit eyes
    const hx = EX + fd * (4 + 5 * lk) + Math.sin(t * .8) * 1.5, hy = SY - 38 + Math.sin(t * 1.1) * 1.6 + 3 * lk, hr = 17, ro = hr + 8;
    cx.strokeStyle = RIMC(.14 + .1 * pw); cx.lineWidth = 1; cx.beginPath(); cx.arc(hx, hy, ro, 0, 7); cx.stroke();
    cx.strokeStyle = VIOC(.5); cx.lineWidth = 3; cx.lineCap = 'round'; const ca = fd > 0 ? 0 : Math.PI; cx.beginPath(); cx.arc(hx, hy, ro, ca - .95, ca + .95); cx.stroke();
    cx.strokeStyle = RIMC(.8); cx.lineWidth = 1.6; cx.beginPath(); cx.arc(hx, hy, ro, ca - .8, ca + .8); cx.stroke();
    cx.fillStyle = INK; cx.beginPath(); cx.moveTo(hx - 9, hy + hr - 3); cx.lineTo(EX - 12, SY - 4); cx.lineTo(EX + 12, SY - 4); cx.lineTo(hx + 9, hy + hr - 3); cx.fill();   // neck
    cx.beginPath(); cx.arc(hx, hy, hr, 0, 7); cx.fill(); cx.strokeStyle = RIMC(.34); cx.lineWidth = 1.2; cx.stroke();
    const sh = cx.createLinearGradient(hx + fd * hr, 0, hx + fd * (hr - 7), 0); sh.addColorStop(0, RIMC(.3)); sh.addColorStop(1, RIMC(0));
    cx.save(); cx.beginPath(); cx.arc(hx, hy, hr, 0, 7); cx.clip(); cx.fillStyle = sh; cx.fillRect(hx - hr, hy - hr, hr * 2, hr * 2); cx.restore();
    const e1 = {x:hx + fd * 4.2, y:hy - 2.6}, e2 = {x:hx + fd * 11.5, y:hy - 3.1};
    [[e1, 5.4, 1.9, 12], [e2, 3.4, 1.5, 8]].forEach(([e, rx, ry, gr]) => {
      const gg = cx.createRadialGradient(e.x, e.y, 0, e.x, e.y, gr); gg.addColorStop(0, 'rgba(255,255,255,' + (.2 + .15 * pw) + ')'); gg.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(e.x, e.y, gr, 0, 7); cx.fill();
      cx.fillStyle = '#fff'; cx.beginPath(); cx.ellipse(e.x, e.y, rx, ry, fd * -.3, 0, 7); cx.fill();
    });
    return {hx, hy};
  };
  // where everything of the entity is this frame (shared by fxBack = body + holding arm and fx = stroking arm + fingers). null = not on screen.
  const entGeo = (f, S) => {
    const o = S.target, d = S.d; if(!o || S.alpha <= 0 || S.rise <= 0) return null;
    const b = S.b || 1, fd = -b, ex = S.x, ec = o.y - o.h / 2, EX = ex + b * 62, dy = (1 - S.rise) * 205, SY = ec - 100 + dy, gy = S.hasGround ? S.gy : S.y0 + 2;
    const sp = S.sp || 0, ph = (f.A && f.A.ph) || 0;
    const top = ec - o.h * .5 - 24 + dy, bot = ec + o.h * .25 + dy, hdY = ec - o.h * .35 + dy;
    let hx = ex - b * 4, hy = top - 14 + Math.sin(S.t * 2.1) * 3, curl = .15, spread = .22, sway = .2, rot = Math.PI / 2 - b * .25, press = S.press || 0;
    if(ph >= 3 && ph <= 4){                                                                                    // the hand clamps the head of the STRETCHED enemy and rides its top as it grows / snaps back
      const sy = o.capSY || 1; hy = o.y - o.h * sy - 23; hx = ex; curl = .95; spread = .1; sway = .02; rot = Math.PI / 2;
    }
    const hold = {x:ex, y:o.y + 5 + dy};                                                                       // palm under the enemy's feet
    const sh1 = {x:EX + fd * 12, y:SY + 8}, sh2 = {x:EX - fd * 12, y:SY + 8};
    const kH = ik(sh1.x, sh1.y, hold.x + b * 22, hold.y, 78, 78, fd), kS = ik(sh2.x, sh2.y, hx - Math.cos(rot) * 22, hy - Math.sin(rot) * 22, 84, 84, fd);
    return {o, b, fd, ex, ec, EX, SY, gy, dy, hold, sh1, sh2, kH, kS, hx:kS.hx, hy:kS.hy, rot, curl, spread, sway, ph, sp, pw:S.t >= S.c2 ? 1 : .5};
  };

  // ================= COSMIC HELPERS =================
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const interp = (tb, x) => { if(x <= tb[0][0]) return tb[0][1]; for(let i = 1; i < tb.length; i++) if(x <= tb[i][0]) return lerp(tb[i - 1][1], tb[i][1], (x - tb[i - 1][0]) / (tb[i][0] - tb[i - 1][0])); return tb[tb.length - 1][1]; };
  // body half-width. Upper body: by distance a (px) up from the waist. Lower taper: by fraction of its length.
  const UP = [[0, 7.2], [LT * .25, 9.1], [LT * .55, 11.5], [LT - 4, 12.7], [LT + 1.5, 12.3], [LT + 5.5, 8.1], [LT + 8.5, 3.6]];
  const LOW = [[0, 7.2], [.25, 6.1], [.55, 4.4], [.8, 2.6], [1, .5]];
  const HW = (a, D) => a >= 0 ? interp(UP, a) : interp(LOW, clamp(-a / D, 0, 1));

  // (the old nebula texture / cosmic() layers are gone: the surface is flat ink now)
  // smooth closed shape through points [{x,y}...]
  const smoothClosed = (cx, P) => {
    const n = P.length, m = (a, b) => ({x:(a.x + b.x) / 2, y:(a.y + b.y) / 2}); cx.beginPath(); const s = m(P[n - 1], P[0]); cx.moveTo(s.x, s.y);
    for(let i = 0; i < n; i++){ const q = P[i], e = m(q, P[(i + 1) % n]); cx.quadraticCurveTo(q.x, q.y, e.x, e.y); }
    cx.closePath();
  };
  // capsule (same shape as the ragdoll limb stroke) as a path
  const capPath = (cx, a, b, w) => {
    const r = w / 2, an = Math.atan2(b.y - a.y, b.x - a.x), nx = -Math.sin(an) * r, ny = Math.cos(an) * r;
    cx.beginPath(); cx.moveTo(a.x + nx, a.y + ny); cx.lineTo(b.x + nx, b.y + ny); cx.arc(b.x, b.y, r, an + Math.PI / 2, an - Math.PI / 2, true); cx.lineTo(a.x - nx, a.y - ny); cx.arc(a.x, a.y, r, an - Math.PI / 2, an + Math.PI / 2, true); cx.closePath();
  };

  // ---- STARS: fixed dots on the body with a slow twinkle. Nothing is stretched or smeared. ----
  const STAR_U = [], STAR_L = [], STAR_A = [];
  { const r = rng(913); for(let i = 0; i < 26; i++) STAR_U.push({a:r() * (LT + 9) - 1, v:r() * 1.8 - .9, ph:r() * 6.28, b:r()});
    for(let i = 0; i < 9; i++) STAR_L.push({a:-(r() * .8 + .08), v:r() * 1.6 - .8, ph:r() * 6.28, b:r()});
    for(let i = 0; i < 8; i++) STAR_A.push({u:r(), v:r() * 1.6 - .8, ph:r() * 6.28, b:r()}); }
  const star = (cx, x, y, gc, ph, b, t, I) => {
    const tw = .5 + .5 * Math.sin(t * 1.3 + ph), big = b > .88;
    cx.fillStyle = RIMC(Math.min(1, (big ? .6 : .32) * (.45 + .55 * tw) + .1 * I)); cx.beginPath(); cx.arc(x, y, big ? .75 : .5, 0, 7); cx.fill();
  };

  // ---- FRACTURES: only a few, and they all start at the void core in his chest (like an impact). Points are [along, side]: torso = (px from the waist, -1..1 of the half width), lower taper = (-fraction of the taper, side), limbs = (0..1 along, -1..1 across). ----
  const crack = (r, c0, v0, dir, n, sc, sv, br) => {
    const pts = [[c0, v0]]; let c = c0, v = v0;
    for(let i = 0; i < n; i++){ c += dir * sc * (.55 + .9 * r()); v = clamp(v + (r() - .5) * sv, -.96, .96); pts.push([c, v]); }
    const out = [pts];
    if(br) for(let k = 0; k < br; k++){ const i = 2 + Math.floor(r() * (n - 3)); out.push(...crack(r, pts[i][0], pts[i][1], dir * (r() < .3 ? -1 : 1), Math.max(2, Math.round(n * .45)), sc * .8, sv * 1.1, 0)); }
    return out;
  };
  const CR_T = [], CR_L = [], CR_NF = [], CR_FF = [], CR_NU = [];
  { const r = rng(4417);
    CR_T.push(...crack(r, LT * .5, .1, 1, 5, 2.3, .26, 1));          // from the core up to the front shoulder
    CR_T.push(...crack(r, LT * .5, .0, -1, 4, 2.2, .22, 1));         // down the belly
    CR_T.push(...crack(r, LT * .5, -.2, 1, 4, 2.1, .3, 0));          // up and back
    CR_T.forEach(p => p.forEach(q => { q[0] = Math.max(q[0], 1.2); }));
    CR_L.push(...crack(r, -.05, .2, -1, 5, .12, .22, 0));            // one on the lower taper
    CR_NF.push(...crack(r, .12, .1, 1, 4, .16, .32, 0));             // near forearm
    CR_FF.push(...crack(r, .15, -.1, 1, 4, .15, .32, 0)); }          // far forearm
  const strokeCrack = (cx, P, glow) => {                              // one hairline: a thin violet underlay, a crisp pale line on top. No blur.
    cx.lineJoin = 'round'; cx.lineCap = 'round';
    const path = () => { cx.beginPath(); P.forEach((q, i) => i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y)); };
    path(); cx.strokeStyle = VIOC(.22 * glow); cx.lineWidth = 2.4; cx.stroke();
    path(); cx.strokeStyle = RIMC(Math.min(1, .62 * glow)); cx.lineWidth = .7; cx.stroke();
  };

  // ---- ORBITING PARTICLES (centers: 0 near shoulder, 1 far shoulder, 2 chest, 3 near elbow, 4 far elbow, 5 above the head) ----
  const ORB = [];
  { const r = rng(77); for(let i = 0; i < 16; i++) ORB.push({c:i % 6, rx:9 + r() * 13, ry:5 + r() * 10, sp:(.7 + r() * 1.1) * (r() < .5 ? -1 : 1), ph:r() * 6.28, sz:.7 + r() * .9, tilt:(r() - .5) * 1.2, vis:r()}); }
  const orbDraw = (cx, F, front) => {
    return;
    const S = F.S, t = F.t, I = F.I, cs = [S.aN.s, S.aF.s, F.at(F.L * .5, 0), S.aN.el, S.aF.el, F.at(F.L + 14, 0)];
    ORB.slice(0, 7).forEach(o => {
      const ph = (t * .17 + o.vis) % 1, thr = .5 + .4 * I; if(ph >= thr) return;
      const al = Math.min(1, ph * 8, (thr - ph) * 8) * ((I - .3) / .7) * .8, a = o.ph + t * o.sp * (1 + I * 1.3), k = 1 + I * .35;
      const z = Math.sin(a); if((z >= 0) !== front) return;
      const ex = Math.cos(a) * o.rx * k, ey = Math.sin(a) * o.ry * k, ct = Math.cos(o.tilt), st = Math.sin(o.tilt), c = cs[o.c];
      const x = c.x + ex * ct - ey * st - F.trail * .5, y = c.y + ex * st + ey * ct;
      cx.fillStyle = 'rgba(205,182,255,' + (al * .35) + ')'; cx.beginPath(); cx.arc(x - Math.sin(a) * -1.4 * o.sp * .6, y, o.sz * .8, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(214,194,255,' + al + ')'; cx.beginPath(); cx.arc(x, y, o.sz * (1 + I * .4), 0, 7); cx.fill();
    });
  };

  // ---- per-frame geometry. at(a, b): a = px up the torso from the waist (negative = down the taper), b = px forward (+) / back (-). ----
  const power = (f, t) => {
    let tg = 0; const A = f.A;
    if(f.atk > 0 && A){ if(A.skill) tg = 1; else if(A.chg > 0 || f.charging) tg = .55 + .4 * clamp((f.chg || 0) / 1.2, 0, 1); else tg = .3; }
    else if(f.charging) tg = .5 + .4 * clamp((f.chg || 0) / 1.2, 0, 1);
    if(f.sing && f.sing.d && f.sing.t < (f.sing.d.cast || .4) + (f.sing.d.form || .3) + (f.sing.d.pull || .9) + .3) tg = Math.max(tg, .85);
    if(f.uent && f.uent.t < f.uent.total) tg = Math.max(tg, .9);
    if(f.afterimg) tg = Math.max(tg, .6);
    const last = f._ut == null ? t : f._ut, dt = clamp(t - last, 0, .05); f._ut = t;
    const cur = f._ui || 0; return f._ui = cur + (tg - cur) * Math.min(1, dt * (tg > cur ? 9 : 3.5));
  };
  const frame = (S, f, t) => {
    const pel = S.pel, sh = S.sh, L = Math.hypot(sh.x - pel.x, sh.y - pel.y) || LT;
    const u = {x:(sh.x - pel.x) / L, y:(sh.y - pel.y) / L}, p = {x:-u.y, y:u.x};
    const D = Math.max(10, -pel.y - 3), trail = clamp(f.vx * f.face * .05, -6, 12);
    const F = {S, f, t, pel, sh, L, u, p, D, trail, I:f._ui || 0};
    F.at = (a, b) => {
      if(a >= 0) return {x:pel.x + u.x * a + p.x * b, y:pel.y + u.y * a + p.y * b};
      const d = -a, k = clamp(d / D, 0, 1.2);
      return {x:pel.x + b - trail * .7 * Math.pow(k, 1.6) + Math.sin(t * 1.5 + d * .12) * 1.2 * k, y:pel.y + d};
    };
    F.atv = (a, v) => { const aa = a < 0 && a > -1.001 ? -a * D * -1 : a; return F.at(aa, v * HW(aa, D)); };   // v = -1..1 of the half width. a in (-1, 0) = fraction of the taper
    return F;
  };
  const crackMap = (F, pts) => pts.map(q => F.atv(q[0], q[1]));
  const limbMap = (a, b, w, pts) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l; return pts.map(q => ({x:a.x + dx * q[0] + nx * q[1] * w * .5, y:a.y + dy * q[0] + ny * q[1] * w * .5})); };

  // fingers: normal-sized, small. They fan out from the hand along the forearm direction.
  const fingers = (cx, el, h) => {
    const a = Math.atan2(h.y - el.y, h.x - el.x);
    [-.55, -.18, .2, .56].forEach((o, i) => {
      const L = [2.8, 3.8, 3.6, 2.6][i], aa = a + o * .9, sx = h.x + Math.cos(a) * 1.1, sy = h.y + Math.sin(a) * 1.1, ex = sx + Math.cos(aa) * L, ey = sy + Math.sin(aa) * L;
      taper(cx, sx, sy, ex, ey, 2.7, 1.5, RIMC(.5)); taper(cx, sx, sy, ex, ey, 1.5, .8, INK);
    });
  };
  // one arm: both segments filled ink (clipped to the same capsules the ragdoll draws), a pale rim on the lit side, a few still stars, hairline cracks, small hand + fingers
  const armCosmic = (cx, F, A, uw, fw, hr, crU, crF, seed) => {
    const I = F.I, t = F.t;
    [[A.s, A.el, uw, crU, 0], [A.el, A.hand, fw, crF, 1]].forEach(([a, b, w, cr, k]) => {
      cx.save(); capPath(cx, a, b, w); cx.clip();
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; let nx = -dy / l, ny = dx / l; if(nx < 0){ nx = -nx; ny = -ny; }   // the lit side = the side that faces forward
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, lg = cx.createLinearGradient(mx + nx * w * .5, my + ny * w * .5, mx - nx * w * .1, my - ny * w * .1);
      cx.fillStyle = INK; cx.fillRect(Math.min(a.x, b.x) - 12, Math.min(a.y, b.y) - 12, Math.abs(dx) + 24, Math.abs(dy) + 24);
      lg.addColorStop(0, RIMC(.4)); lg.addColorStop(1, RIMC(0)); cx.fillStyle = lg; cx.fillRect(Math.min(a.x, b.x) - 12, Math.min(a.y, b.y) - 12, Math.abs(dx) + 24, Math.abs(dy) + 24);
      STAR_A.forEach((s, i) => { if(i % 2 === k) star(cx, lerp(a.x, b.x, s.u) + (-dy / 11) * s.v * w * .08, lerp(a.y, b.y, s.u) + (dx / 11) * s.v * w * .08, null, s.ph + seed, s.b, t, I); });
      if(cr && COSMIC > 0) cr.forEach(c => strokeCrack(cx, limbMap(a, b, w, c), clamp(.6 + .15 * Math.sin(t * 1.7 + seed) + .4 * I, 0, 1.2)));
      cx.restore();
      cx.save(); capPath(cx, a, b, w); cx.strokeStyle = RIMC(.2); cx.lineWidth = .8; cx.stroke(); cx.restore();
    });
    const h = A.hand; cx.fillStyle = INK; cx.beginPath(); cx.arc(h.x, h.y, hr, 0, 7); cx.fill();
    cx.strokeStyle = RIMC(.3); cx.lineWidth = .8; cx.stroke();
    fingers(cx, A.el, h);
  };
  const ARM = {uw:6.4, fw:5.6, hr:3.2};                                    // must match body below

  // ---- the shadow tendrils of the lower body. Each is a ribbon that trails back, ends in dissolving particles. front = the 2 short ones drawn over the taper. ----
  const tendrils = (cx, F, front) => {
    const f = F.f, t = F.t, I = F.I, trail = F.trail, lift = clamp((f.vy || 0) * .02, -8, 8);
    (front ? [7, 8] : [0, 1, 2, 3, 4, 5, 6]).forEach(i => {
      const aa = -(.08 + i * .075) * F.D, base = F.at(aa, (i % 2 ? -.55 : .55) * HW(aa, F.D)), reach = (front ? 9 : 11 + (i % 4) * 3.5 + i * .8) * (1 + I * .25), drop = 5 + (i % 3) * 4, M = 10, pts = [];
      for(let m = 0; m <= M; m++){
        const s = m / M;
        const x = base.x - s * reach - trail * s * s * 1.2 * (front ? .6 : 1) + Math.sin(t * 1.3 + i * 1.7 + s * 3) * 1.2 * s;
        let y = base.y + s * drop + Math.sin(t * 1.6 + i * 1.9 + s * 3.4) * (.8 + 3.2 * s) * (1 + I * .3) - lift * s;
        y = Math.min(y, -.8);
        pts.push({x, y, s});
      }
      const wd = (3.4 - (i % 3) * .6) * (front ? .8 : 1), L = [], R = [];
      pts.forEach((q, m) => { const a = pts[Math.max(0, m - 1)], b = pts[Math.min(M, m + 1)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, w = wd * Math.pow(1 - q.s, .85) + .25; L.push({x:q.x - dy / l * w, y:q.y + dx / l * w}); R.push({x:q.x + dy / l * w, y:q.y - dx / l * w}); });
      const g = cx.createLinearGradient(base.x, 0, base.x - reach, 0);
      g.addColorStop(0, 'rgba(5,4,8,' + (front ? .55 : .96) + ')'); g.addColorStop(.6, 'rgba(10,8,20,' + (front ? .35 : .62) + ')'); g.addColorStop(1, 'rgba(24,18,52,0)');
      cx.beginPath(); L.forEach((q, m) => m ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y)); for(let m = M; m >= 0; m--) cx.lineTo(R[m].x, R[m].y); cx.closePath(); cx.fillStyle = g; cx.fill();
      if(!front){
        cx.beginPath(); L.forEach((q, m) => m ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y)); cx.strokeStyle = RIMC(.24); cx.lineWidth = .7; cx.stroke();
        const tip = pts[M];
        for(let k = 0; k < 2; k++){ const u = (t * .5 + i * .13 + k / 2) % 1; cx.fillStyle = RIMC((1 - u) * .4); cx.beginPath(); cx.arc(tip.x - u * 14 - trail * u + Math.sin(t * 2 + i + k) * 1.4, tip.y - u * 6 - Math.abs(Math.sin(i + k)) * 3 * u, (.8 - u * .4), 0, 7); cx.fill(); }   // dissolves into particles
      }
    });
  };

  // a dark shadow copy of him (the Shadow Step afterimage): same colossal silhouette
  const ghost = (cx, x, y, face, a, t) => {
    const P = [[-1, -3], [4.5, -12], [7, -22], [11, -32], [12.5, -43], [8, -52.5], [0, -54.5], [-8, -52.5], [-12.5, -43], [-11, -32], [-7.5, -22], [-5, -12]].map(q => ({x:q[0], y:q[1]}));
    cx.save(); cx.translate(x, y); cx.scale(face, 1); cx.globalAlpha = a;
    for(let i = 0; i < 5; i++){ cx.fillStyle = 'rgba(60,46,140,' + (.22 - i * .04) + ')'; cx.beginPath(); cx.ellipse(-6 - i * 5, -18 + Math.sin(t * 3 + i) * 4 - i * 2, 7 - i, 3.4, .3, 0, 7); cx.fill(); }
    smoothClosed(cx, P); cx.fillStyle = INK; cx.strokeStyle = RIMC(.65); cx.lineWidth = 1.1; cx.fill(); cx.stroke();
    cx.fillStyle = INK; cx.beginPath(); cx.arc(2, -58.8, 6.8, 0, 7); cx.fill(); cx.stroke();
    cx.fillStyle = '#fff'; cx.beginPath(); cx.ellipse(2.6, -59.8, 2.4, 1.3, -.15, 0, 7); cx.fill(); cx.beginPath(); cx.ellipse(6.4, -60, 1.4, 1.1, -.15, 0, 7); cx.fill();
    cx.restore();
  };

  Characters.art('umbra', {
    // COLOSSAL: broad shoulders + massive chest (torso 22 wide), normal head and normal arms / hands, about 30% taller than the others. Legs are invisible (see the top of this file).
    body: {head:{r:6.8}, torso:{len:LT, w:22}, uArm:{len:11.5, w:ARM.uw}, fArm:{len:11, w:ARM.fw}, hand:{r:ARM.hr},
           thigh:{len:T, w:.01}, shin:{len:SH, w:.01}, foot:{len:1, w:.01},
           headSink:3, shN:6, shF:-7, belt:.1, noRings:true, outline:'rgba(0,0,0,0)', outlineW:0},
    colors: {shirt:'rgba(0,0,0,0)', limb:'#0b0616', far:'#07030f', head:'rgba(0,0,0,0)', dark:'rgba(0,0,0,0)', hand:'#08040f', legs:'rgba(0,0,0,0)', legsFar:'rgba(0,0,0,0)'},

    foot(){},                                                       // no feet
    // cast 2 uses the FAR (right) arm: draw it on top of the body so you can see it. Cast 3 uses both.
    farFront: f => false,                                           // the far arm is ALWAYS drawn behind the body (never on his chest)

    // soft while he coils (floppy, ghost-like), very stiff at the release (snap), medium after
    spring(p, A){
      if(A.skill) return (A.skill === 'caress' && A.ph === 5) ? {k:600, d:36} : {k:240, d:22};   // Umbra's skills: smooth, the ultimate throw snaps
      if(A.chg > 0){
        if(p <= CP + .004) return {k:130, d:14};                       // holding the charge: soft, heavy
        if(A.cl > 0 && p > .38 && p < .62) return {k:460, d:30};       // throw: snap
      }
      const c = C[A.step || 0];
      if(p < c - .1) return {k:95, d:9};
      if(p < c + .1) return {k:440, d:30};
      return {k:150, d:17};
    },

    attack(tg, p, A, K){
      if(A.skill === 'singularity'){ keyPose(tg, p, SINGP, K); return; }
      if(A.skill === 'caress'){ ultPose(tg, A); return; }
      if(A.chg > 0 && p <= CP + .004){                                  // CHARGE HOLD: both hands above the head, leaning back, looking up at the sphere. Deeper the longer you hold.
        const L = A.cl || 0;
        Object.assign(tg, {aN:2.6, eN:.55, aF:2.45, eF:.7, lean:-.15 - .12 * L, head:.28 + .1 * L, tN:.3, tF:-.3});
        const Y = Math.min((20.5 - 1.8 * L) * YS, .97 * (T + SH) * Math.min(Math.cos(tg.tN), Math.cos(tg.tF)));
        tg.kN = legK(tg.tN, Y); tg.kF = legK(tg.tF, Y); return;
      }
      const s = A.chg > 0 && A.cl > 0 ? THROW : STEP[A.step || 0];      // released with enough charge = the big throw, else the normal cast
      keyPose(tg, p, s, K);
    },

    // idle = slow float, almost still. moving = he GLIDES (no steps): leans in, arms trail behind. The head and arms arrive a bit late (LAG). The waist height is held (legs are invisible).
    pose(tg, f, t, run, K){
      const s = Math.sin(t * 1.3) * FLOAT, s2 = Math.sin(t * 1.3 - .9 * LAG) * FLOAT, idle = 1 - run;
      tg.lean = .05 + idle * s * .05 + run * .15;
      tg.head = idle * s2 * .09 - run * .1 * LAG;
      tg.aN = idle * (.15 + s2 * .1) + run * -.45;   tg.eN = idle * .7 + run * .35;
      tg.aF = idle * (-.1 - s2 * .1) + run * -.8;    tg.eF = idle * .7 + run * .3;
      tg.tN = .04; tg.tF = -.04;
      const Y = Math.min(H0 + s * 1.3, .985 * (T + SH)); tg.kN = legK(tg.tN, Y); tg.kF = legK(tg.tF, Y);
    },

    // BEHIND the body: while powered, the back half of a thin tilted ring around his chest; the shadow tendrils. Also builds this frame's geometry + power for torso() / front().
    behind(cx, f, t, S, P){
      power(f, t); const F = S._F = frame(S, f, t), I = F.I;
      if(f.flash > 0) return;
      if(COSMIC > 0 && I > .1){
        const c = F.at(F.L * .52, 0);
        cx.save(); cx.translate(c.x, c.y); cx.rotate(-.34 + Math.sin(t * .9) * .06);
        cx.strokeStyle = RIMC(.32 * I); cx.lineWidth = .8; cx.beginPath(); cx.ellipse(0, 0, 19 + 6 * I, 4.6 + 1.2 * I, 0, Math.PI, 7); cx.stroke();
        cx.restore();
      }
      tendrils(cx, F, false);
      orbDraw(cx, F, false);
    },

    // THE WHOLE BODY: far arm (when it is behind), one continuous silhouette chest -> waist -> taper in flat ink, a pale rim on the front edge, a few still stars, hairline cracks that start at the void core, then the head with its eclipse ring.
    torso(cx, S, B, P, white){
      const F = S._F; if(!F) return;
      const f = F.f, t = F.t, I = F.I, D = F.D, L = F.L;
      if(!white){     // far arm: always behind the body
        armCosmic(cx, F, S.aN, ARM.uw, ARM.fw, ARM.hr, null, CR_NF, 3);      // REAR arm = aN (swapped: it is the one behind the body)
      }
      const fr = [-.8 * D, -.55 * D, -.28 * D, 0, L * .25, L * .55, L - 4, L + 1.5, L + 5.5];
      const front = fr.map(a => F.at(a, HW(a, D))), back = fr.map(a => F.at(a, -HW(a, D) * 1.04)).reverse();
      const pts = [F.at(-.97 * D, 0)].concat(front, [F.at(L + 8.5, 0)], back);
      smoothClosed(cx, pts);
      if(white){ cx.fillStyle = '#fff'; cx.fill(); }
      else {
        cx.fillStyle = INK; cx.fill();
        cx.save(); cx.clip();
        const m = L * .5, e0 = F.at(m, HW(m, D) + 1), e1 = F.at(m, HW(m, D) - 9.5), lg = cx.createLinearGradient(e0.x, e0.y, e1.x, e1.y);   // the lit edge: a flat pale rim on the FRONT side only
        lg.addColorStop(0, RIMC(.36)); lg.addColorStop(1, RIMC(0)); cx.fillStyle = lg; cx.fillRect(F.pel.x - 70, F.pel.y - 140, 140, 170);
        if(COSMIC > 0){
          STAR_U.forEach(s => { const q = F.atv(s.a, s.v); star(cx, q.x, q.y, null, s.ph, s.b, t, I); });
          STAR_L.forEach(s => { const q = F.atv(s.a, s.v); star(cx, q.x, q.y, null, s.ph, s.b, t, I); });
          const gl = .6 + .1 * Math.sin(t * 1.7) + .4 * I;                                                   // hairline cracks, a little brighter when powered
          CR_T.forEach((c, i) => strokeCrack(cx, crackMap(F, c), clamp(gl + Math.sin(t * 2.3 + i) * .08, 0, 1.2)));
          CR_L.forEach((c, i) => strokeCrack(cx, crackMap(F, c), clamp(gl - .1, 0, 1.2)));
          const cc = F.at(m, 1.2), cr = 3.1 + .9 * I;                                                      // the VOID CORE: a black hole in his chest with a thin ring
          for(let j = 0; j < 2; j++){ const rr = cr + 4.4 + j * 4.2 + I * 2, a0 = t * (.45 + .2 * j) * (j ? -1 : 1) + j * 2.4; cx.strokeStyle = RIMC(.1 + .16 * I); cx.lineWidth = .9; cx.beginPath(); cx.arc(cc.x, cc.y, rr, a0, a0 + 1.5); cx.stroke(); }
          cx.fillStyle = '#000'; cx.beginPath(); cx.arc(cc.x, cc.y, cr, 0, 7); cx.fill(); cx.strokeStyle = RIMC(.6 + .3 * I); cx.lineWidth = .9; cx.stroke();
        }
        cx.restore();
        smoothClosed(cx, pts); cx.strokeStyle = RIMC(.16); cx.lineWidth = .9; cx.stroke();      // a faint outline so the silhouette never disappears into a dark background
      }
      // HEAD: smooth, featureless. A thin ECLIPSE ring around it with a bright crescent on the front. (The default head that body.js draws after this is transparent, white only on a hit flash.)
      const h = S.head, hr = B.head.r;
      if(white){ cx.beginPath(); cx.arc(h.x, h.y, hr, 0, 7); cx.fillStyle = '#fff'; cx.fill(); }
      else {
        const ro = hr + 3.7;
        cx.strokeStyle = RIMC(.14 + .1 * I); cx.lineWidth = .8; cx.beginPath(); cx.arc(h.x, h.y, ro, 0, 7); cx.stroke();
        cx.lineCap = 'round'; cx.strokeStyle = VIOC(.35); cx.lineWidth = 1.7; cx.beginPath(); cx.arc(h.x, h.y, ro, -.8, .8); cx.stroke();
        cx.strokeStyle = RIMC(.75); cx.lineWidth = .9; cx.beginPath(); cx.arc(h.x, h.y, ro, -.78, .78); cx.stroke();
        cx.fillStyle = INK; cx.beginPath(); cx.arc(h.x, h.y, hr, 0, 7); cx.fill();
        const hg = cx.createLinearGradient(h.x + hr, h.y, h.x + hr - 3.5, h.y); hg.addColorStop(0, RIMC(.34)); hg.addColorStop(1, RIMC(0));
        cx.save(); cx.beginPath(); cx.arc(h.x, h.y, hr, 0, 7); cx.clip(); cx.fillStyle = hg; cx.fillRect(h.x - hr, h.y - hr, hr * 2, hr * 2); cx.restore();
        cx.strokeStyle = RIMC(.22); cx.lineWidth = .8; cx.beginPath(); cx.arc(h.x, h.y, hr, 0, 7); cx.stroke();
      }
    },

    // ON TOP: arm textures + hands, front particles / wisps, the two white EYES, then the cast glow and the charge sphere.
    front(cx, f, t, S, P){
      // tell arena.js where the hands are in the world, so the sphere leaves the real hand
      f.handW = {N:{x:f.x + f.face * S.aN.hand.x, y:f.y + S.aN.hand.y}, F:{x:f.x + f.face * S.aF.hand.x, y:f.y + S.aF.hand.y}};
      const F = S._F, I = f._ui || 0;
      if(F && !(f.flash > 0)){
        const farFront = false;
        tendrils(cx, F, true);
        if(farFront) armCosmic(cx, F, S.aN, ARM.uw, ARM.fw, ARM.hr, null, CR_NF, 3);
        armCosmic(cx, F, S.aF, ARM.uw, ARM.fw, ARM.hr, CR_NU, CR_FF, 1);      // FRONT arm = aF (swapped)
        { const h = S.aN.hand; cx.fillStyle = INK; cx.beginPath(); cx.arc(h.x, h.y, ARM.hr, 0, 7); cx.fill(); cx.strokeStyle = RIMC(.3); cx.lineWidth = .8; cx.stroke(); fingers(cx, S.aN.el, h); }   // only the far HAND is drawn on top, so it never disappears behind his head / chest
        orbDraw(cx, F, true);

        // ---- the FRONT half of the power ring (only while powered), then the EYES: two pupil-less white slits on a black face (3/4 view: near eye bigger, far eye narrower). Brighter when powered up. ----
        if(COSMIC > 0 && I > .1){
          const c = F.at(F.L * .52, 0);
          cx.save(); cx.translate(c.x, c.y); cx.rotate(-.34 + Math.sin(t * .9) * .06);
          cx.strokeStyle = RIMC(.6 * I); cx.lineWidth = .9; cx.beginPath(); cx.ellipse(0, 0, 19 + 6 * I, 4.6 + 1.2 * I, 0, 0, Math.PI); cx.stroke();
          const oa = t * 2.4; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(Math.cos(oa) * (19 + 6 * I), Math.sin(oa) * (4.6 + 1.2 * I), .9, 0, 7); cx.fill();   // one bright body circling it
          cx.restore();
        }
        const h = S.head, ha = S.lean + (f.rig ? f.rig.j.head.a : 0), ca = Math.cos(ha), sa = Math.sin(ha);
        const at = (x, y) => ({x:h.x + x * ca - y * sa, y:h.y + x * sa + y * ca});
        const e1 = at(-.5, -.9), e2 = at(4.5, -1.1), br = .5 + .5 * I;
        const trail = Math.min(12, 3 + Math.abs(f.vx) * .04);                                         // a faint light streak behind the eyes when he moves
        const gt = cx.createLinearGradient(e1.x, e1.y, e1.x - trail, e1.y - 1); gt.addColorStop(0, 'rgba(235,225,255,' + (.5 * Math.min(1, Math.abs(f.vx) / 80)) + ')'); gt.addColorStop(1, 'rgba(235,225,255,0)');
        cx.fillStyle = gt; cx.beginPath(); cx.moveTo(e1.x, e1.y - 1.2); cx.lineTo(e1.x - trail, e1.y - 2); cx.lineTo(e1.x - trail, e1.y); cx.lineTo(e1.x, e1.y + 1.2); cx.fill();
        [[e1, 2.3, .9, 5], [e2, 1.4, .75, 3.6]].forEach(([e, rx, ry, glowR]) => {
          const g = cx.createRadialGradient(e.x, e.y, 0, e.x, e.y, glowR * (1 + .4 * I)); g.addColorStop(0, 'rgba(255,255,255,' + (.2 + .14 * br) + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
          cx.fillStyle = g; cx.beginPath(); cx.arc(e.x, e.y, glowR * (1 + .4 * I), 0, 7); cx.fill();
          cx.fillStyle = '#ffffff'; cx.beginPath(); cx.ellipse(e.x, e.y, rx * (1 + .1 * I), ry * (1 + .15 * I), ha - .3, 0, 7); cx.fill();
        });
      }

      // ---- cast glow + charge ----
      if(f.atk > 0 && f.A && f.A.skill){   // Singularity / Abyssal Caress: both hands glow violet
        [S.aN.hand, S.aF.hand].forEach(hd => { const g = cx.createRadialGradient(hd.x, hd.y, 1, hd.x, hd.y, 11); g.addColorStop(0, 'rgba(236,230,255,.32)'); g.addColorStop(1, 'rgba(236,230,255,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(hd.x, hd.y, 11, 0, 7); cx.fill(); });
      }
      if(f.atk > 0 && f.A && !f.A.skill){
        const A = f.A, st = A.step || 0, p = clamp(1 - f.atk / A.time, 0, 1), cs = A.chargeShot;
        const charged = A.chg > 0 && A.cl > 0 && cs;                    // released with enough charge = the big throw
        const hold = A.chg > 0 && cs && (f.charging || (charged && p < cs.p));   // sphere floats above the head until it is thrown
        const hands = st === 0 ? [S.aN.hand] : st === 1 ? [S.aF.hand] : [S.aN.hand, S.aF.hand];
        if(hold){
          const lo = A.chargeMin ?? .2, hi = A.chargeMax ?? 1.2, cl = clamp(((f.chg || 0) - lo) / (hi - lo), 0, 1);
          const r = f.chg < lo ? 5 + (cs.rMin - 5) * clamp(f.chg / lo, 0, 1) : cs.rMin + (cs.rMax - cs.rMin) * cl;   // same size formula as the thrown sphere
          const mx = (S.aN.hand.x + S.aF.hand.x) / 2, my = (S.aN.hand.y + S.aF.hand.y) / 2 - r * .8 - 2;
          for(let i = 0; i < 9; i++){                                   // motes get pulled in
            const k = (t * 1.7 + i / 9) % 1, a = t * 6 + i * .7, rr = r + 4 + (1 - k) * 26;
            cx.fillStyle = 'rgba(232,226,250,' + (.15 + .6 * k) + ')'; cx.beginPath(); cx.arc(mx + Math.cos(a) * rr, my + Math.sin(a) * rr * .8, 1 + k, 0, 7); cx.fill();
          }
          const gl = cx.createRadialGradient(mx, my, r * .3, mx, my, r * 2.4);
          gl.addColorStop(0, 'rgba(70,52,170,' + (.22 + .22 * cl) + ')'); gl.addColorStop(1, 'rgba(70,52,170,0)');
          cx.fillStyle = gl; cx.beginPath(); cx.arc(mx, my, r * 2.4, 0, 7); cx.fill();
          cx.fillStyle = '#07030f'; cx.beginPath(); cx.arc(mx, my, r * (1 + Math.sin(t * 20) * .03), 0, 7); cx.fill();
          cx.strokeStyle = 'rgba(232,226,250,.2)'; cx.lineWidth = 4 + 3 * cl; cx.stroke(); cx.strokeStyle = 'rgba(240,236,255,.95)'; cx.lineWidth = 1.6 + 1.2 * cl; cx.stroke();
          if(cl >= 1){ cx.strokeStyle = 'rgba(230,210,255,' + (.4 + .4 * Math.sin(t * 22)) + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(mx, my, r + 5 + Math.sin(t * 22) * 2, 0, 7); cx.stroke(); }   // FULL: pulsing ring
        } else {
          const c = charged ? cs.p : C[st], big = st === 2 || charged, rMax = A.shot ? A.shot.r : 9;
          const hs = charged ? [S.aN.hand, S.aF.hand] : hands;
          if(p < c){                                           // COIL: motes spiral in, a small dark core grows in each hand
            const k = clamp(p / c, 0, 1);
            hs.forEach(hd => {
              for(let i = 0; i < 7; i++){
                const a = t * 8 + i * .9, r = (1 - k) * (big ? 20 : 14) + 3;
                cx.fillStyle = 'rgba(232,226,250,' + (.2 + .6 * k) + ')';
                cx.beginPath(); cx.arc(hd.x + Math.cos(a) * r, hd.y + Math.sin(a) * r * .7, 1 + k * .8, 0, 7); cx.fill();
              }
              cx.fillStyle = '#0a0614'; cx.beginPath(); cx.arc(hd.x, hd.y, 1.5 + k * rMax * (big ? .4 : .55), 0, 7); cx.fill();
              cx.strokeStyle = 'rgba(232,226,250,' + (.4 + .5 * k) + ')'; cx.lineWidth = 1.2; cx.stroke();
            });
          } else if(p < c + .14){                              // RELEASE: a quick flash ring where the sphere left
            const k = (p - c) / .14, hd = hs.length > 1 ? {x:(hs[0].x + hs[1].x) / 2, y:(hs[0].y + hs[1].y) / 2} : hs[0];
            cx.strokeStyle = 'rgba(236,230,255,' + (1 - k) + ')'; cx.lineWidth = 2 * (1 - k) + .5;
            cx.beginPath(); cx.arc(hd.x + 4, hd.y, 4 + k * (charged ? 34 : big ? 20 : 11), 0, 7); cx.stroke();
          }
        }
      }
    },

    // EFFECTS UNDER the bodies (arena.js calls fxBack(cx, f, t) for every fighter of this hero): Shadow Step afterimage, Singularity ground mark, Abyssal Caress rift + the entity's body and holding hand
    fxBack(cx, f, t){
      const ai = f.afterimg; if(ai) ghost(cx, ai.x, ai.y, ai.face, (1 - ai.t / ai.life) * .8, t);
      const C = f.sing;
      if(C){                                                           // SINGULARITY: the marked spot, then the ground swirling in toward the hole
        const d = C.d, tc = d.cast || .4, tf = tc + (d.form || .3), tcol = tf + (d.pull || .9);
        if(C.t < tcol){
          const k = Math.min(1, C.t / tc), pu = .6 + .4 * Math.sin(t * 22), R = d.radius * (C.t < tc ? .5 + .5 * k : 1), al = C.t < tc ? .35 + .3 * k : .5;
          cx.fillStyle = 'rgba(14,9,34,' + al + ')'; cx.strokeStyle = 'rgba(236,230,255,' + pu + ')'; cx.lineWidth = 2.5;
          cx.beginPath(); cx.ellipse(C.x, C.gy - 2, d.blastR * (.7 + .3 * k), d.blastR * (.7 + .3 * k) * .26, 0, 0, 7); cx.fill(); cx.stroke();
          if(C.t >= tc){                                               // the pull zone: arcs of light sliding inward along the ground
            cx.strokeStyle = 'rgba(236,230,255,.28)'; cx.lineWidth = 1.5; cx.beginPath(); cx.ellipse(C.x, C.gy - 2, R, R * .26, 0, 0, 7); cx.stroke();
            for(let i = 0; i < 9; i++){ const u = (t * 1.6 + i / 9) % 1, rr = R * (1 - u) + 6, a = i * 2.4 + u * 2.5; cx.strokeStyle = 'rgba(232,226,250,' + (.55 * Math.sin(u * 3.14)) + ')'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(C.x, C.gy - 2, rr, rr * .26, 0, a, a + .7); cx.stroke(); }
          }
        }
      }
      const S = f.uent;
      if(S && S.riftK > 0){
        const rx = 112 * S.riftK, ry = 27 * S.riftK, X = S.x, Y = S.gy;
        const g = cx.createRadialGradient(X, Y, 4, X, Y, rx); g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(.7, 'rgba(14,9,34,.88)'); g.addColorStop(1, 'rgba(40,30,100,0)');
        cx.fillStyle = g; cx.beginPath(); cx.ellipse(X, Y, rx, ry, 0, 0, 7); cx.fill();
        cx.strokeStyle = 'rgba(236,230,255,' + (.6 + .3 * Math.sin(t * 12)) + ')'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(X, Y, rx * .92, ry * .92, 0, 0, 7); cx.stroke();
        cx.strokeStyle = 'rgba(232,226,250,.45)'; cx.lineWidth = 1.6; for(let i = 0; i < 3; i++){ cx.beginPath(); cx.ellipse(X, Y, rx * (.3 + .2 * i), ry * (.3 + .2 * i), 0, t * 3 + i * 2, t * 3 + i * 2 + 2.2); cx.stroke(); }
        const G2 = entGeo(f, S);
        if(G2){                                                        // the entity: body + head + holding arm + the palm under the enemy. Clipped at the ground, so it RISES out of the rift.
          cx.save(); cx.beginPath(); cx.rect(X - 260, -900, 520, Y + 5 + 900); cx.clip();
          cx.globalAlpha = S.alpha;
          const I = G2.ph >= 3 && G2.ph <= 4 ? 1 : .5;
          armDraw(cx, G2.sh1.x, G2.sh1.y, G2.kH, t, 0);                  // the holding arm is the FAR one: drawn BEHIND the body, so the chest covers its shoulder
          entBody(cx, G2.EX, G2.SY, G2.gy, G2.fd, t, G2.ph === 3 ? 1 : G2.ph === 4 ? .6 : 0, I);
          holdHand(cx, G2.hold.x, G2.hold.y, G2.b, 0, t, 'back');
          cx.restore();
          cx.fillStyle = 'rgba(8,6,16,.97)'; cx.beginPath(); cx.ellipse(X, Y, rx * .95, ry * .95, 0, 0, Math.PI); cx.fill();     // the near lip of the rift covers the base of the column
          cx.strokeStyle = 'rgba(236,230,255,.85)'; cx.lineWidth = 2.2; cx.beginPath(); cx.ellipse(X, Y, rx * .95, ry * .95, 0, 0, Math.PI); cx.stroke();
        }
      }
    },
    // EFFECTS OVER the bodies: the black hole of the Singularity, and the entity's two hands on the enemy (the fingers closed around them + the stroking arm)
    fx(cx, f, t){
      const C = f.sing;
      if(C){
        const d = C.d, tc = d.cast || .4, tf = tc + (d.form || .3), tcol = tf + (d.pull || .9);
        if(C.t >= tc && C.t < tcol + .4){
          const x = C.x, y = C.cy + Math.sin(t * 6) * 1.5;
          const grow = clamp((C.t - tc) / (d.form || .3), 0, 1), col = C.t >= tcol ? clamp((C.t - tcol) / .3, 0, 1) : 0;   // grows, then (after the collapse) the flash
          if(col > 0){                                                 // COLLAPSE: a white-violet flash and a ring racing outward
            const R = d.blastR * (.4 + col * .9), g = cx.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, 'rgba(255,255,255,' + (.9 * (1 - col)) + ')'); g.addColorStop(.4, 'rgba(160,110,255,' + (.6 * (1 - col)) + ')'); g.addColorStop(1, 'rgba(100,50,240,0)');
            cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, R, 0, 7); cx.fill();
          }else{
            const pull = clamp((C.t - tf) / (d.pull || .9), 0, 1), r = (8 + 9 * pull) * smoothU(grow);
            const gl = cx.createRadialGradient(x, y, r * .5, x, y, r * 4.2); gl.addColorStop(0, 'rgba(70,52,170,.3)'); gl.addColorStop(1, 'rgba(70,52,170,0)'); cx.fillStyle = gl; cx.beginPath(); cx.arc(x, y, r * 4.2, 0, 7); cx.fill();
            for(let i = 0; i < 16; i++){                               // motes spiral in; the closer, the faster and brighter
              const u = (t * (1.1 + pull) + i / 16) % 1, rr = (d.radius * .8 * (1 - u) + r * 1.4) * (.4 + .6 * grow), a = t * 5 + i * 1.7 + u * 4;
              cx.fillStyle = 'rgba(232,226,250,' + (.7 * Math.sin(u * 3.14) * grow) + ')'; cx.beginPath(); cx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr * .45, 1 + 1.2 * u, 0, 7); cx.fill();
            }
            cx.save(); cx.translate(x, y); cx.rotate(-.28);            // accretion disk: back half, the hole, front half
            cx.strokeStyle = 'rgba(236,230,255,.85)'; cx.lineWidth = 2.2; cx.beginPath(); cx.ellipse(0, 0, r * 2.5, r * .6, 0, Math.PI, 7); cx.stroke();
            cx.fillStyle = '#020104'; cx.beginPath(); cx.arc(0, 0, r, 0, 7); cx.fill(); cx.strokeStyle = 'rgba(210,185,255,.9)'; cx.lineWidth = 1.6; cx.stroke();
            cx.strokeStyle = 'rgba(235,220,255,.95)'; cx.lineWidth = 2.6; cx.beginPath(); cx.ellipse(0, 0, r * 2.5, r * .6, 0, 0, Math.PI); cx.stroke();
            cx.restore();
          }
        }
      }
      const S = f.uent;
      if(S && S.t >= S.c1 && S.alpha > 0){
        const G2 = entGeo(f, S);
        if(G2){
          cx.save(); cx.beginPath(); cx.rect(S.x - 300, -900, 600, G2.gy + 5 + 900); cx.clip(); cx.globalAlpha = S.alpha;
          holdHand(cx, G2.hold.x, G2.hold.y, G2.b, clamp(S.t < S.c2 ? 0 : S.t < S.c3 ? (S.t - S.c2) / (S.d.lift) : 1, 0, 1) * (G2.ph >= 5 ? clamp(1 - (G2.ph === 5 ? (f.A.pp || 0) * 3 : 1), 0, 1) : 1), t, 'front');
          if(G2.ph === 3 || (G2.ph === 4 && (f.A.pp || 0) < .7)){        // strain: flickering threads of void between the two hands, brighter as they are pulled apart
            const o2 = G2.o, sy = o2.capSY || 1, str = clamp((sy - 1) / (S.d.stretch || .9), 0, 1), yb = o2.y, yt = o2.y - o2.h * sy;
            for(let i = 0; i < 4; i++){ const xx = G2.ex + (i - 1.5) * 7 + Math.sin(t * 40 + i * 2) * 1.5; cx.strokeStyle = 'rgba(236,230,255,' + ((.25 + .5 * Math.abs(Math.sin(t * 17 + i))) * str) + ')'; cx.lineWidth = 1.4; cx.beginPath(); cx.moveTo(xx, yb); cx.lineTo(xx + Math.sin(t * 30 + i) * 2, yt); cx.stroke(); }
          }
          armDraw(cx, G2.sh2.x, G2.sh2.y, G2.kS, t, .5);
          caressHand(cx, G2.hx, G2.hy, G2.rot, 1, G2.spread, G2.curl, G2.sway, t);
          cx.restore(); cx.globalAlpha = 1;
        }
      }
    },

    // the flying sphere (arena.js calls this; s = {x, y, r, vx, age, kind}). Dark core, bright violet rim, tail, orbiting motes. Bigger for the combined cast.
    tiltShot:true,   // aimed basic shots: registry.js tilts the shot drawing along the real flight direction
    shot(cx, s, t){
      const d = s.vx > 0 ? 1 : -1, big = s.kind >= 2, pulse = 1 + Math.sin(s.age * 18) * .06;
      const r = s.r * pulse, tail = r * (big ? 4.5 : 3.5);
      const g = cx.createLinearGradient(s.x, s.y, s.x - d * tail, s.y);
      g.addColorStop(0, 'rgba(46,34,110,.5)'); g.addColorStop(1, 'rgba(46,34,110,0)');
      cx.fillStyle = g; cx.beginPath(); cx.moveTo(s.x, s.y - r * .9); cx.lineTo(s.x - d * tail, s.y); cx.lineTo(s.x, s.y + r * .9); cx.closePath(); cx.fill();   // tail
      const glow = cx.createRadialGradient(s.x, s.y, r * .4, s.x, s.y, r * 2.2);
      glow.addColorStop(0, 'rgba(70,52,170,.26)'); glow.addColorStop(1, 'rgba(70,52,170,0)');
      cx.fillStyle = glow; cx.beginPath(); cx.arc(s.x, s.y, r * 2.2, 0, 7); cx.fill();                                                                          // glow
      cx.fillStyle = '#07030f'; cx.beginPath(); cx.arc(s.x, s.y, r, 0, 7); cx.fill();                                                                           // dark core
      cx.strokeStyle = 'rgba(232,226,250,.2)'; cx.lineWidth = big ? 6 : 4; cx.stroke(); cx.strokeStyle = 'rgba(240,236,255,.95)'; cx.lineWidth = big ? 2.4 : 1.6; cx.stroke();      // rim
      if(s.kind === 3){ cx.strokeStyle = 'rgba(236,230,255,.35)'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(s.x, s.y, r * (1.5 + Math.sin(s.age * 14) * .08), 0, 7); cx.stroke(); }   // charged: extra outer ring
      for(let i = 0; i < (big ? 6 : 3); i++){                                                                                                                  // orbiting motes
        const a = s.age * 9 + i * (6.283 / (big ? 6 : 3));
        cx.fillStyle = 'rgba(236,230,255,.85)'; cx.beginPath(); cx.arc(s.x + Math.cos(a) * r * 1.45, s.y + Math.sin(a) * r * 1.1, big ? 2 : 1.3, 0, 7); cx.fill();
      }
    }
  });
})();