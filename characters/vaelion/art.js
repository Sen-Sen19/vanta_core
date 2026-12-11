// VAELION art - THE ASCENDANT SERAPH. Same shared ragdoll (body.js); only the LOOK and the wing rig live here. PHASE 2: body, wings, wing animation + feather throw / Big Flap charge poses + the feather projectile.
// Look: bare-chested athletic man, blonde swept-back hair with long straight locks, uncovered calm face, white combat trousers with gold geometric trim, gunmetal knee guards,
//       a segmented gunmetal spine on his back, and TWO mechanical angel wings (white chrome feathers, gold edges, gunmetal arm struts + actuators).
// Hooks used: body (sizes), colors, pose() = calm idle / walk stance, behind() = wing state + FAR wing + the near wing's long feathers, torso() = skin torso, spine, wing mounts + the near wing's
//             arm and covert feathers (so the near wing really grows out of his back), foot() = boots, knee guards and trouser trim (drawn at the right layer for the near and far leg),
//             front() = face, hair, near-arm gear.
// Wings: each wing = a 3-bone arm (root -> elbow -> wrist) + 19 separate mechanical feathers in 3 rows (lower = long primaries, middle = secondaries, upper = short coverts).
//        Every feather has its own anchor on the arm and its own angle, blended between a FOLDED set and a SPREAD set by one number (open 0..1). No physics: a few springs (open, elevation, bank, lean lag).
// CYCLONE ROLL (Skill II): attack() tucks him into a ball, wingState / strikePose 'R' fling both wings out as stiff blades; the SPIN of the whole body is done by arena.js (drawBody -> wrAngle), not here.
// GOLDEN TEMPEST (ultimate, state f.gt from arena.js gtStep): the feathers blend from chrome to metallic gold (PW = palette at a gold amount, a wave from the root to the tips), a glow + glints while golden,
//   gtWingT() = the wing pose of every phase (anticipation up + back, ONE huge downstroke, glide + recover, hover ruffle, gather, huge upward flap, folded dive, drooping exhaustion), gtBody() = the body reacting to it,
//   the feathers that already left are hidden in a fixed order (hiddenSlot) and f._gtP gives arena.js the world position + angle of each one, so they really leave from the wings. Projectile kind 'gt' = gtShot.
// Wing state is cosmetic only and kept in f._wg (never sent online). A wingbeat is detected from f.fly.n (counted by arena.js) so the guest sees it too.
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const DEG = Math.PI / 180;
  const KEYS = (p, k) => Body.keys(p, k);

  // ---- palette: white chrome + gold + gunmetal. Skin / hair / trousers. ----
  const OUT = '#2e3544', LINE = '#5a6479';
  const SKIN = '#edc3a3', SKIN_L = '#f8dcc4', SKIN_D = '#d3a084', SKIN_F = '#c4917a';
  const GM = '#505a6b', GM_D = '#2f3746', GM_L = '#7a8598';
  const GOLD = '#d8a63a', GOLD_L = '#ffe39a', GOLD_D = '#a07a24';
  const HAIR = '#ecd06e', HAIR_L = '#fff3bd', HAIR_D = '#b88f34', HAIR_O = '#8a6a26';
  const TROU = '#f4f6fb', TROU_F = '#c3cad8';
  const mixc = (a, b, k) => { const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16); const m = s => Math.round(lerp(A >> s & 255, B >> s & 255, k)); return 'rgb(' + m(16) + ',' + m(8) + ',' + m(0) + ')'; };
  // feather palettes: c0 (lit leading edge) -> c3 (shaded trailing edge). The far wing is the same chrome, just dimmer and cooler (it is farther from the viewer).
  const PAL = [
    {c0:'#ffffff', c1:'#eef2f8', c2:'#c8d0df', c3:'#a2adc3', line:'#56607a', gm:GM, gmd:GM_D, gold:GOLD, goldL:GOLD_L},
    {c0:mixc('#ffffff', '#6f7a96', .34), c1:mixc('#eef2f8', '#6f7a96', .34), c2:mixc('#c8d0df', '#4a5470', .38), c3:mixc('#a2adc3', '#3a4258', .4), line:'#3f485f', gm:'#3d4658', gmd:'#252c3a', gold:'#b48a2e', goldL:'#d9bd72'}
  ];

  // GOLD palettes (same keys as PAL): metallic gold feathers, bright leading edge to a dark amber trailing edge. PW(i, g) = PAL[i] blended g (0..1) of the way to gold, cached in 12 steps.
  const GP = [
    {c0:'#fff6c4', c1:'#ffe27a', c2:'#e9b52a', c3:'#a8741a', line:'#7a5210', gm:'#9a7424', gmd:'#4c3610', gold:'#fff0a0', goldL:'#fffbe6'},
    {c0:'#e8d48a', c1:'#d9b84a', c2:'#b48a22', c3:'#7a5414', line:'#5a3c0c', gm:'#6a521c', gmd:'#3a2a0c', gold:'#d8b858', goldL:'#f2dc90'}
  ];
  const rgbOf = c => { if(c[0] === '#'){ const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } const m = c.match(/\d+/g); return [+m[0], +m[1], +m[2]]; };
  const cmix = (a, b, k) => { const A = rgbOf(a), B = rgbOf(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',') + ')'; };
  const PC = {};
  function PW(i, g){ if(!(g > .01)) return PAL[i]; const q = Math.min(12, Math.round(g * 12)), key = i * 20 + q; let p = PC[key]; if(!p){ p = {}; for(const n in PAL[i]) p[n] = cmix(PAL[i][n], GP[i][n], q / 12); PC[key] = p; } return p; }
  const HORD = [3, 2, 4, 1, 5, 0];   // order the LOWER row's feathers leave in (the long middle ones first); slot s = wing (s % 2: near / far), feather HORD[s >> 1]  -> 12 feathers
  const hiddenSlot = (far, i, m) => { const k = HORD.indexOf(i); return k >= 0 && k * 2 + (far ? 1 : 0) < m; };

  // ---- body sizes (visual only; the hitbox stays 30x52). Head is tiny here because the real face is drawn in front() over it. ----
  const TL = 14, TW = 10, UW = 4.8, FW = 4.4, HR = 2.6, OW = 1.2;

  // ---- WING TABLES. Angles in degrees, canvas convention (0 = forward, 90 = down, -90 = up, -180 = straight back). Index 0 = leading (top) feather, last = trailing (bottom).
  //   aS = spread angle, aF = folded angle (feathers hang down behind the back), len = length, u0..u1 = where along the arm the feathers are anchored, lf = length factor when folded.
  const ROWS = [
    {id:'lower',  n:7, u0:.58, u1:1.0, wid:6.8, len:[37, 42, 46, 48, 46, 41, 34], aS:[-170, -184, -198, -212, -225, -238, -250], aF:[-247, -250, -253, -256, -259, -262, -265], lf:.78},
    {id:'middle', n:6, u0:.24, u1:.68, wid:7.8, len:[31, 34, 36, 35, 32, 27],       aS:[-156, -174, -192, -210, -227, -244],      aF:[-244, -247, -250, -253, -256, -259],      lf:.78},
    {id:'upper',  n:6, u0:.03, u1:.86, wid:6.0, len:[19, 21, 22, 21, 19, 16],       aS:[-140, -158, -176, -194, -211, -228],      aF:[-239, -242, -245, -248, -251, -254],      lf:.8}
  ];

  let CUR = null;   // set by behind() (it always runs first each frame): torso() / front() have no direct access to the fighter

  // ---- small helpers (local space: origin = feet, x = forward, y = down) ----
  function rr(cx, x, y, w, h, r){ cx.beginPath(); if(cx.roundRect) cx.roundRect(x, y, w, h, r); else cx.rect(x, y, w, h); }
  function cap(cx, a, b, w, col, lw, oc){   // outlined round capsule
    cx.lineCap = 'round'; cx.strokeStyle = oc || OUT; cx.lineWidth = w + (lw == null ? 1.4 : lw); cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
    cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
  }
  const lp = (a, b, k) => ({x:a.x + (b.x - a.x) * k, y:a.y + (b.y - a.y) * k});
  function disc(cx, x, y, r, col, oc, lw){ cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = col; cx.fill(); if(oc){ cx.lineWidth = lw || .7; cx.strokeStyle = oc; cx.stroke(); } }
  const safe = (name, fn) => function(){ try{ return fn.apply(this, arguments); }catch(e){ if(!safe.w[name]){ safe.w[name] = 1; console.error('[vaelion art]', name, e); } } };
  safe.w = {};

  // GOLDEN TEMPEST wing targets for each phase (p = progress of the phase): [open 0..1, elevation]. elevation: negative = raised, positive = downstroke (1.35 is the Big Flap peak, here up to ~1.95).
  function gtWingT(GT, t){
    const ph = GT.ph, p = clamp(GT.pt / Math.max(.01, GT.pd), 0, 1); let o = 1, e = .05;
    if(ph === 'morph'){ o = KEYS(p, [[0, .5], [.5, 1], [1, 1]]); e = KEYS(p, [[0, .1], [.3, -.8], [.78, -.95], [.86, -1.15], [1, .35]]); }       // spread dramatically, held high, one snap at the flash
    else if(ph === 'prep') e = KEYS(p, [[0, .15], [.65, -1], [1, -1.08]]);                                                                          // anticipation: up (+ pulled back, W.sweep)
    else if(ph === 'flap'){ e = KEYS(p, [[0, -1.05], [.3, 1.6], [1, 1]]); if(GT.pat === 'dive') o = .8; }                                         // ONE enormous downstroke
    else if(ph === 'fly'){ e = KEYS(p, [[0, .75], [.55, .2], [1, -.5]]); if(GT.pat === 'dive'){ o = KEYS(p, [[0, .75], [1, .5]]); e = .35; } }      // spread in flight, then recover (raised) for the next flap
    else if(ph === 'strike') e = Math.sin(t * 12) * .28 - .1;                                                                                       // hover: the wings ruffle as the feathers leave
    else if(ph === 'fgather') e = KEYS(p, [[0, -.2], [.4, -.95], [1, -1.1]]) + Math.sin(t * 36) * .05 * p;
    else if(ph === 'fup') e = KEYS(p, [[0, -1.1], [.1, 1.95], [.5, 1.1], [1, .6]]);                                                                 // the exceptional upward flap
    else if(ph === 'fhang'){ o = KEYS(p, [[0, 1], [.7, .1], [1, .05]]); e = KEYS(p, [[0, .4], [1, -.1]]); }                                         // folded tightly
    else if(ph === 'dive'){ o = .05; e = -.1; }
    else if(ph === 'exh'){ const k = 1 - p; o = .3 + .3 * k; e = .35 + .75 * k + Math.sin(t * 2.2) * .04; }                                         // drooping wings
    return [o, e];
  }
  // body pose of a flap flight (arena.js sets f.gt.ux / uy = the flight direction): the torso snaps into the flap, pitches with the direction, legs trail; dive = head first, arms back
  function gtBody(tg, f, t){
    const GT = f.gt, ph = GT.ph, p = clamp(GT.pt / Math.max(.01, GT.pd), 0, 1), ux = GT.ux || 0, uy = GT.uy || 0;
    const fl = clamp(.45 + Math.sin(Math.atan2(uy, Math.max(.2, Math.abs(ux)))) * .85, -.1, 1.5);   // forward lean: flat = a little, steeply down = a lot, up = upright
    const set = (lean, head, tN, kN, tF, kF, aN, eN, aF, eF) => { tg.lean = lean; tg.head = head; tg.tN = tN; tg.kN = kN; tg.tF = tF; tg.kF = kF; tg.aN = aN; tg.eN = eN; tg.aF = aF; tg.eF = eF; };
    if(ph === 'morph' || ph === 'fgather') set(0, -.12, .1, .3, -.1, .35, -1.25, .12, -1.35, .12);
    else if(ph === 'prep') set(-.05 - .15 * p, .1, .45, .9, -.4, .8, -1.5, .2, -1.6, .2);
    else if(ph === 'flap'){ const k = clamp(p * 3, 0, 1); set(lerp(-.2, fl, k), lerp(.1, -fl * .5, k), lerp(.45, -.5, k), lerp(.9, .15, k), lerp(-.4, -.7, k), lerp(.8, .1, k), lerp(-1.5, -.9, k), .1, lerp(-1.6, -1, k), .1); }
    else if(ph === 'fly'){ const l = fl * (1 - .3 * p); set(l, -l * .5, -.5, .15, -.7, .1, -.9, .1, -1, .1); }
    else if(ph === 'strike') set(.06, -.05, .1, .35, -.1, .4, .6, .3, .5, .3);
    else if(ph === 'fup') set(-.1, -.2, -.1, .1, -.1, .1, .9, .1, .8, .1);
    else if(ph === 'fhang') set(.15, -.1, -.1, .2, -.1, .2, -1.5, .05, -1.55, .05);
    else if(ph === 'dive') set(1.5, -.85, -.15, .1, -.2, .1, -1.6, .05, -1.65, .05);
    else set(.4, .35, .15, .4, .05, .4, .1, .2, .05, .2);     // exhausted (in the air after a knock)
  }

  // =====================================================================================
  // WING STATE (cosmetic springs). Read from the fighter: gr, vx, vy, face, stun, fly.n
  // =====================================================================================
  function wingState(f, t, S){
    let W = f._wg;
    if(!W) W = f._wg = {t, open:f.gr ? 0 : 1, openV:0, el:0, elV:0, bank:0, bankV:0, rot:S.lean, rotV:0, beat:-1, n:f.fly ? f.fly.n : 0, vy:f.vy || 0, vxl:0, gr:!!f.gr, face:f.face, land:0, sweep:0, ph:Math.random() * 6, hv:0};
    const dt = clamp(t - W.t, 0, .05); W.t = t;
    if(!(dt > 0)) return W;                                       // hit-stop / paused: nothing moves
    const vxl = (f.vx || 0) * f.face, vy = f.vy || 0, air = !f.gr, hurt = f.stun > 0;
    const GT = f.gt || null; W.gold = (W.gold || 0) + ((GT ? GT.gold || 0 : 0) - (W.gold || 0)) * Math.min(1, dt * 9); W.hid = GT ? Math.max(0, Math.ceil(GT.mx - GT.fe - 1e-6)) : 0;   // Golden Tempest: how golden the wings are + how many feathers are off the wings

    // ---- events ----
    const fn = f.fly ? f.fly.n : 0;
    let trig = fn !== W.n; W.n = fn;                              // arena.js counts every takeoff jump and wingbeat in f.fly.n
    if(!f.fly && air && !hurt && vy < W.vy - 260) trig = true;    // fallback when the flight sim is not running (e.g. a preview): any sudden upward kick
    const bigNow = !!(f.fly && f.fly.big != null && f.fly.big !== W.bigSeen); if(f.fly) W.bigSeen = f.fly.big;   // arena.js stamps f.fly.big when the Big Flap is released
    const atkNow = f.atk > (W.atkPrev || 0) + .002 && !!f.A && !f.A.skill && !hurt; W.atkPrev = f.atk || 0;         // a new feather throw = he flaps the wings
    W.chg = !!f.bf && !hurt;
    if(trig){ W.beat = 0; W.openV += 7; W.big = bigNow; }
    if(f.face !== W.face){ W.bankV += (air ? 6 : 2) * f.face; W.face = f.face; }   // turning around: the wings dip asymmetrically (bank) and settle
    if(f.gr && !W.gr) W.land = clamp(W.vy / 700, .35, 1);         // landing: a short flare + press-down, then fold
    W.gr = !!f.gr; W.land = Math.max(0, W.land - dt * 2.8);
    W.vy = vy;

    // ---- targets ----
    let openT, elT;
    if(!air){
      openT = W.land > .08 ? .3 * W.land : 0;                     // folded behind his back (walking, running, standing)
      elT = Math.sin(t * 1.9 + W.ph) * .05 + W.land * .8;         // very slight mechanical breathing; landing presses the wings down
    }else{
      openT = 1; elT = .08;                                       // gliding: fully extended, held a touch below level
      const dive = vy > 380 && !hurt;
      if(vy < -60) elT = .2 - clamp(-vy / 800, 0, 1) * .12;       // climbing after a beat: wings held out and slightly down
      if(Math.abs(vy) < 48 && Math.abs(vxl) < 80) elT = .02 + Math.sin(t * 2.5 + W.ph) * .12;   // hovering: small corrections
      if(dive){ openT = lerp(1, .5, clamp((vy - 380) / 320, 0, 1)); elT = -.4; }                // diving / dropping fast: wings sweep up and partly fold
      if(hurt){ openT = .9; elT = -.5 + Math.sin(t * 30) * .1; }                                // knocked: the wings flare
    }
    if(GT){ W.beat = -1; W.big = false; const r = gtWingT(GT, t); openT = r[0]; elT = r[1]; }   // GOLDEN TEMPEST: the phase drives the wings
    else if(f.atk > 0 && f.A && (f.A.skill === 'wingblast' || f.A.skill === 'wingroll') && !hurt){ openT = 1; elT = 0; W.beat = -1; }   // WING BLAST / CYCLONE ROLL: the strike pose (wingState below) drives the wings
    else if(W.chg){ const c = clamp((f.A && f.A.cl) || 0, 0, 1); openT = 1; elT = -.7 - .25 * c + Math.sin(t * 38) * .03 * c; W.beat = -1; }   // BIG FLAP charge: both wings spread and held up high, trembling more as it fills
    else if(W.beat >= 0){                                         // WINGBEAT: quick raise, hard downstroke, recover into the glide
      W.beat += dt / (W.big ? .42 : .26);                        // short, snappy flap: matches the small hop (info.js cd). The Big Flap is slower and much bigger
      if(W.beat >= 1){ W.beat = -1; W.big = false; }
      else{ elT = W.big ? KEYS(W.beat, [[0, -.95], [.18, -.95], [.42, 1.35], [.7, .5], [1, .1]]) : KEYS(W.beat, [[0, -.05], [.2, -.75], [.5, .85], [.75, .3], [1, .1]]); openT = 1; }
    }
    // ---- springs (2 small steps = stable) ----
    const gph = GT ? GT.ph : '', gStiff = gph === 'flap' || gph === 'fup' || gph === 'prep' || gph === 'strike' || gph === 'fhang', gFold = gph === 'fhang' || gph === 'dive';
    const ko = gFold ? [260, 28] : openT > W.open ? [190, 24] : [80, 15], ke = W.beat >= 0 || gStiff ? [560, 36] : [95, 13], h = dt / 2;
    const bankT = air ? clamp(-vxl / 260, -1, 1) * .7 : 0;
    for(let i = 0; i < 2; i++){
      W.openV += (ko[0] * (openT - W.open) - ko[1] * W.openV) * h; W.open += W.openV * h;
      W.elV += (ke[0] * (elT - W.el) - ke[1] * W.elV) * h; W.el += W.elV * h;
      W.bankV += (45 * (bankT - W.bank) - 7 * W.bankV) * h; W.bank += W.bankV * h;
      W.rotV += (40 * (S.lean - W.rot) - 8 * W.rotV) * h; W.rot += W.rotV * h;
    }
    W.open = clamp(W.open, 0, 1.04);
    W.sweep += ((air ? clamp(vxl / 300, -.4, 1) : clamp(vxl / 300, 0, 1) * .4) - W.sweep) * Math.min(1, dt * 6);   // flying forward: wings sweep back
    if(GT && GT.ph === 'prep') W.sweep += (.9 - W.sweep) * Math.min(1, dt * 14);                                     // Golden Tempest anticipation: the wings are pulled back
    W.hv += (vxl - W.hv) * Math.min(1, dt * 5);                                                                    // smoothed forward speed (hair)
    W.vxl = vxl;
    // ---- WING STRIKE (attack poses). Two kinds, both drive the wing arm + feathers directly from the attack progress p (0..1), see strikePose():
    //   'T' FEATHER THROW (basic): cock the wing back and up, whip it forward, feathers flare open and fly off the tips, follow through, fold. Hit 1 = near wing, hit 2 = far wing, hit 3 = both (bigger).
    //   'C' WING BLAST (Skill I): both wings sweep back and up, then SLAM forward along the aim like a huge flap, the feathers cupping the air, hold, fold.
    { const A = f.A, T = (A && A.time) || .3, roll = !!A && A.skill === 'wingroll' && f.atk > 0 && !hurt, cast = roll || (!!A && A.skill === 'wingblast' && f.atk > 0 && !hurt), thr = !cast && !!A && !A.skill && f.atk > 0 && !hurt,
            p = cast || thr ? clamp(1 - f.atk / T, 0, 1) : 0, st = (A && A.step) || 0, k = Math.min(1, dt * 30);
      const env = roll ? KEYS(p, [[0, 0], [.07, 1], [.8, 1], [1, 0]]) : cast ? KEYS(p, [[0, 0], [.1, 1], [.84, 1], [1, 0]]) : thr ? KEYS(p, [[0, 0], [.14, 1], [.74, 1], [1, 0]]) : 0;   // the pose fades in / out at both ends: nothing pops
      W.sk = roll ? 'R' : cast ? 'C' : 'T'; W.sp = p;
      W.rec = roll ? .5 + .5 * Math.sin(t * 26) : thr ? KEYS(p, [[.36, 0], [.42, 1], [.62, 0]]) : cast ? KEYS(p, [[.46, 0], [.52, 1], [.8, 0]]) : 0;   // recoil kick at the moment the feathers leave
      const aim = cast || (thr && A.aimOn) ? clamp(((A.aimEl != null ? A.aimEl : 0) / DEG), -78, 78) : 0;   // thr + A.aimOn = an AIMED feather throw (arena.js): the wing swings up / down along the aim W.aim = (W.aim == null ? aim : W.aim + (aim - W.aim) * Math.min(1, dt * 24));
      W.wN = (W.wN || 0) + (env * (thr && st === 1 ? 0 : 1) - (W.wN || 0)) * k;                                  // hit 2 = the far wing works, the near one only follows a little
      W.wF = (W.wF || 0) + (env * (thr && st === 0 ? 0 : 1) - (W.wF || 0)) * k;
      W.tri = thr && st === 2 ? 1 : 0; W.triK = (W.triK || 0) + (W.tri - (W.triK || 0)) * Math.min(1, dt * 12);   // hit 3 = both wings, bigger
      // motion-blur ghosts: the last few poses of each wing are kept and drawn as faint white silhouettes while a strike is on
      const H = W.hist || (W.hist = []); H.push({t, N:null, F:null}); while(H.length > 7) H.shift(); }
    { const glT = air && !hurt && vy > -120 && !W.chg ? Math.max(clamp(vxl / 260, 0, 1), clamp((vy - 300) / 400, 0, 1) * .9) : 0;   // how much of an elytra glide (0 = upright, 1 = fully pitched forward)
      W.gl = (W.gl || 0) + (glT - (W.gl || 0)) * Math.min(1, dt * 7); }
    const mx = f.c.fly ? f.c.fly.flaps : 0, left = f.fly && f.fly.left != null ? f.fly.left : mx;
    W.pipA = (W.pipA || 0) + ((air || left < mx ? 1 : 0) - (W.pipA || 0)) * Math.min(1, dt * 8);   // flap-energy pips fade in while he is in the air
    return W;
  }

  // =====================================================================================
  // WING GEOMETRY: arm points + every feather's anchor / angle / length for one wing
  // =====================================================================================
  // STRIKE POSE: the target arm angles + feather fan of one wing at attack progress p. Angles in degrees (0 = forward, 90 = down, -90 = up, +-180 = back).
  //   d1 / d2 = upper arm / forearm, fan = degrees between neighbouring feathers (small = a tight blade, big = a flared fan), ext = how far the wing reaches (length factor).
  function strikePose(W, far, p){
    const fo = far ? 1 : 0;
    if(W.sk === 'R'){                                                // CYCLONE ROLL: both wings flung out into stiff blades (the body spins, so they sweep round like a pinwheel). Near wing up-forward, far wing lower, so the two never overlap.
      const o = Math.sin((W.sp || 0) * 40 + fo * 1.7) * 4, a = far ? 34 : -50, b = far ? 24 : -34;
      return {
        d1:KEYS(p, [[0, -122], [.07, a], [1, a]]) + o,
        d2:KEYS(p, [[0, -160], [.07, b], [1, b]]) + o * 1.4,
        fan:KEYS(p, [[0, 22], [.07, 8], [1, 8]]),
        ext:KEYS(p, [[0, 1], [.07, 1.18], [1, 1.18]])
      };
    }
    if(W.sk === 'C'){                                                // WING BLAST: sweep back and up (winding up), slam forward along the aim, hold, fold
      const a = W.aim || 0, dl = far ? .035 : 0, q = clamp(p - dl, 0, 1);
      return {
        d1:KEYS(q, [[0, -122], [.12, -138], [.36, -152 - fo * 6], [.46, a - 36 + fo * 10], [.58, a - 22 + fo * 8], [.8, -48], [1, -100]]),
        d2:KEYS(q, [[0, -160], [.12, -172], [.36, -186], [.46, a + 4], [.58, a - 2 + fo * 4], [.8, -44], [1, -92]]),
        fan:KEYS(q, [[0, 22], [.36, 30], [.46, 6], [.52, 30], [.66, 20], [1, 24]]),
        ext:KEYS(q, [[0, 1], [.36, 1.08], [.46, 1.12], [.58, 1.04], [1, 1]])
      };
    }
    const tri = W.triK || 0, dl = far ? .02 : 0, q = clamp(p - dl, 0, 1), am = (W.aim || 0) * KEYS(q, [[0, 0], [.22, .3], [.38, 1], [.56, .85], [1, 0]]);   // FEATHER THROW (am = the aimed basic: the strike angle follows the aim, 0 for a plain tap)
    return {
      d1:KEYS(q, [[0, -122], [.22, -140 - tri * 6], [.38, -26 + fo * 8], [.56, -42], [1, -80]]) + am,
      d2:KEYS(q, [[0, -160], [.22, -180], [.38, 6 + fo * 4], [.56, -8], [1, -58]]) + am,
      fan:KEYS(q, [[0, 22], [.22, 28], [.38, 7], [.46, 24 + tri * 6], [.7, 18], [1, 22]]),   // tight blade on the strike, then the feathers burst open as they leave
      ext:KEYS(q, [[0, 1], [.22, 1.04], [.4, 1.1 + tri * .04], [.7, 1.02], [1, 1]])
    };
  }
  // shortest-way angle blend (radians)
  const aLerp = (a, b, k) => a + (((b - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * k;

  function wingGeo(S, W, far, t){
    const w = clamp((far ? W.wF : W.wN) || 0, 0, 1), rec = W.rec || 0, s = Math.max(clamp(W.open, 0, 1.04), w), lE = lerp(S.lean, W.rot, .5) * (1 - .75 * (W.gl || 0));   // (gliding: the body pitches forward but the wings stay swept back, they do not tip up with it)
    const e = W.el + (far ? -W.bank * .6 + .1 : W.bank * .6);     // asymmetric: the two wings never move exactly together
    const rotK = .3 + .7 * Math.min(1, s * 1.25);                  // a folded wing barely flaps
    const rot = (e < 0 ? -e * 40 : -e * 54) * rotK - W.sweep * 13 * Math.min(1, s * 1.2);   // + = raised, - = lowered / swept back
    const lag = clamp(W.elV * 3.4, -30, 30) * rotK;                // feather tips lag behind the stroke
    const ex = (far ? 7 : 0) + lE / DEG;                           // far wing sits a little higher so the two fans separate; everything leans with the torso
    const l = S.lean, ux = Math.sin(l), uy = -Math.cos(l), fx = Math.cos(l), fy = Math.sin(l);
    const hh = TL * .8 + (far ? 1.2 : 0), dd = -TW / 2 + (far ? -.6 : .4);
    const Rt = {x:S.pel.x + ux * hh + fx * dd, y:S.pel.y + uy * hh + fy * dd};
    const SP = w > .002 ? strikePose(W, far, W.sp || 0) : null;
    let d1 = lerp(-98, -122, s) + rot * .9 + ex, d2 = lerp(-128, -160, s) + rot * 1.1 + ex + lag * .4;
    if(SP){ d1 = lerp(d1, SP.d1 - rec * 5, w); d2 = lerp(d2, SP.d2 - rec * 9, w); }   // the strike takes the arm over: windup -> whip -> follow through
    const a1 = d1 * DEG, a2 = d2 * DEG, ext = SP ? lerp(1, SP.ext, w) : 1;
    const L1 = lerp(5, 16, s) * ext, L2 = lerp(4, 15, s) * ext;
    const E = {x:Rt.x + Math.cos(a1) * L1, y:Rt.y + Math.sin(a1) * L1}, Wp = {x:E.x + Math.cos(a2) * L2, y:E.y + Math.sin(a2) * L2};
    const onArm = u => { const d = u * (L1 + L2); return d <= L1 ? {x:Rt.x + Math.cos(a1) * d, y:Rt.y + Math.sin(a1) * d} : {x:E.x + Math.cos(a2) * (d - L1), y:E.y + Math.sin(a2) * (d - L1)}; };
    const fan = 1 - clamp(W.sweep, 0, 1) * .16 * s;
    const rows = ROWS.map((R, ri) => {
      const fe = [];
      for(let i = 0; i < R.n; i++){
        const P = onArm(R.u1 - (R.u1 - R.u0) * (i / (R.n - 1)));
        const k = R.len[i] / 48, aS = -210 + (R.aS[i] + 210) * fan;
        const flut = Math.sin(t * 1.7 + i * 1.1 + ri * 2.3 + (far ? 1.7 : 0)) * (.5 + 1.1 * s);   // subtle mechanical feather adjustments (idle, hover, glide)
        const lg = lag * (.2 + .8 * k) * (1 + ri * .3 + i * .04);                                   // the trailing / lower feathers lag a little more: the stroke ripples through the wing
        let ang = (lerp(R.aF[i], aS, s) + rot * (1 + .12 * k) + ex + lg + flut) * DEG;
        if(SP && w > .001){                                                                          // strike: every feather lines up with the forearm, then fans open by SP.fan (the lower row opens furthest)
          const tg = (d2 + (i - (R.n - 1) / 2) * SP.fan * (1 - ri * .18) + (ri - 1) * 3 + lg * .25) * DEG;
          ang = aLerp(ang, tg, w);
        }
        fe.push({x:P.x, y:P.y, a:ang, len:R.len[i] * lerp(R.lf, 1, Math.min(1, s)) * (1 + (ext - 1) * w * .9), wid:R.wid * (.92 + .08 * s), row:ri, i});
      }
      return fe;
    });
    return {R:Rt, E, W:Wp, rows, s, far, a1, a2, w, tip:{x:Wp.x + Math.cos(a2) * 36, y:Wp.y + Math.sin(a2) * 36}};
  }

  // =====================================================================================
  // DRAWING: one mechanical feather, wing arm struts
  // =====================================================================================
  function feather(cx, F, pal, white){
    const len = F.len, wid = F.wid, wl = wid * .34, wt = wid * .66;
    cx.save(); cx.translate(F.x, F.y); cx.rotate(F.a); cx.lineJoin = 'round'; cx.lineCap = 'round';
    cx.beginPath();                                                // +y = leading (narrow) edge, -y = trailing (wide) edge
    cx.moveTo(0, wl * .55);
    cx.bezierCurveTo(len * .22, wl * 1.05, len * .55, wl * .95, len * .86, wl * .34);
    cx.quadraticCurveTo(len * .98, wl * .08, len, -wid * .02);
    cx.quadraticCurveTo(len * .96, -wt * .45, len * .78, -wt * .82);
    cx.bezierCurveTo(len * .55, -wt * 1.08, len * .2, -wt * .95, 0, -wt * .5);
    cx.closePath();
    if(white) cx.fillStyle = '#fff';
    else{ const g = cx.createLinearGradient(0, wl, 0, -wt); g.addColorStop(0, pal.c0); g.addColorStop(.38, pal.c1); g.addColorStop(.78, pal.c2); g.addColorStop(1, pal.c3); cx.fillStyle = g; }
    cx.fill(); cx.lineWidth = .55; cx.strokeStyle = pal.line; cx.stroke();
    if(!white){
      cx.save(); cx.clip();                                        // everything below stays inside the vane
      cx.strokeStyle = 'rgba(255,255,255,.55)'; cx.lineWidth = .5; cx.beginPath(); cx.moveTo(len * .1, wl * .3); cx.lineTo(len * .9, wl * .1); cx.stroke();   // soft chrome highlight
      if(len > 24){ cx.strokeStyle = 'rgba(70,82,108,.42)'; cx.lineWidth = .4; cx.beginPath();
        [.42, .68].forEach(x => { cx.moveTo(len * x, wl * .9); cx.lineTo(len * x - .6, -wt * .9); }); cx.stroke(); }                                    // plate seams
      cx.restore();
      cx.strokeStyle = pal.gm; cx.lineWidth = .65; cx.beginPath(); cx.moveTo(len * .05, 0); cx.lineTo(len * .95, -.05); cx.stroke();                         // gunmetal rachis
      cx.strokeStyle = pal.gold; cx.lineWidth = .85; cx.beginPath(); cx.moveTo(len * .06, wl * .6); cx.bezierCurveTo(len * .22, wl * 1.05, len * .55, wl * .95, len * .86, wl * .34); cx.quadraticCurveTo(len * .98, wl * .08, len, -wid * .02); cx.stroke();   // gold leading edge
      cx.strokeStyle = pal.goldL; cx.lineWidth = .35; cx.beginPath(); cx.moveTo(len * .3, wl * .98); cx.bezierCurveTo(len * .4, wl * .98, len * .55, wl * .9, len * .8, wl * .4); cx.stroke();
      rr(cx, -.3, -wt * .46, len * .13, wt * .46 + wl * .55, .9); cx.fillStyle = pal.gm; cx.fill(); cx.lineWidth = .4; cx.strokeStyle = pal.gmd; cx.stroke();   // gunmetal pivot cuff
      cx.fillStyle = pal.gold; cx.fillRect(len * .1, -wt * .42, .7, wt * .42 + wl * .5);                                                                      // gold band on the cuff
      disc(cx, len * .045, 0, .75, pal.goldL, pal.gmd, .3);                                                                                                   // pivot bolt
    }
    cx.restore();
  }
  // wing arm: 3-bone gunmetal strut with gold inlay and joint discs
  function wingArm(cx, G, pal, white){
    const {R, E, W} = G;
    cap(cx, R, E, 3.3, white ? '#fff' : pal.gm, 1.1, pal.gmd); cap(cx, E, W, 2.6, white ? '#fff' : pal.gm, 1.1, pal.gmd);
    if(white) return;
    cx.strokeStyle = pal.gold; cx.lineWidth = .55; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(lp(R, E, .12).x, lp(R, E, .12).y); cx.lineTo(lp(R, E, .88).x, lp(R, E, .88).y); cx.moveTo(lp(E, W, .15).x, lp(E, W, .15).y); cx.lineTo(lp(E, W, .85).x, lp(E, W, .85).y); cx.stroke();
    disc(cx, E.x, E.y, 1.9, pal.gm, pal.gmd, .8); disc(cx, E.x, E.y, 1, pal.gold, pal.gmd, .3);                  // elbow actuator
    disc(cx, W.x, W.y, 1.6, pal.gm, pal.gmd, .8); disc(cx, W.x, W.y, .7, pal.goldL);                              // wrist
    disc(cx, R.x, R.y, 2.7, pal.gm, pal.gmd, .9); cx.beginPath(); cx.arc(R.x, R.y, 1.7, 0, 7); cx.strokeStyle = pal.gold; cx.lineWidth = .7; cx.stroke(); disc(cx, R.x, R.y, .7, pal.goldL);   // shoulder-blade joint
  }
  // trailing feather first, leading one on top. pi = palette index (0 near / 1 far); gold = how golden the wing is (a wave from the leading feathers to the trailing ones); hid = how many feathers have left (lower row only)
  function drawRow(cx, G, ri, pi, white, gold, hid){
    const fe = G.rows[ri], n = fe.length;
    for(let i = n - 1; i >= 0; i--){
      if(hid > 0 && ri === 0 && hiddenSlot(G.far, i, hid)) continue;
      feather(cx, fe[i], gold > .01 ? PW(pi, clamp(gold * 1.7 - (i / n) * .7 - ri * .08, 0, 1)) : PAL[pi], white);
    }
  }
  // MOTION BLUR: while a strike is on, the wing's last poses are drawn again as faint warm-white silhouettes (older = fainter), so the whip reads as a smear instead of a teleport.
  function ghosts(cx, W, far, white){
    return;   // disabled: the after-images read as extra wings left on his back
    const H = W.hist; if(!H || white) return;
    const wt = far ? W.wF : W.wN; if(!(wt > .25)) return;
    cx.save();
    for(const [back, al] of [[5, .1], [3, .17], [1, .26]]){
      const h = H[H.length - 1 - back], g = h && (far ? h.F : h.N); if(!g || g.w < .2) continue;
      cx.globalAlpha = al * Math.min(1, wt);
      for(let r = 0; r < 3; r++){ const fe = g.rows[r]; for(let i = fe.length - 1; i >= 0; i--) feather(cx, fe[i], PAL[0], true); }
    }
    cx.restore();
  }

  // =====================================================================================
  // BODY PIECES
  // =====================================================================================
  // arm gear (subtle, the skin stays visible): two thin gunmetal bands on the forearm with a gold LED, a band on the upper arm, a small elbow joint. The far arm's goes UNDER the torso.
  function armGear(cx, A, white, far){
    if(white) return;
    const e = A.el, h = A.hand, s = A.s, gm = far ? '#3a4254' : GM;
    const band = (p, q, k, w) => {                                    // a thin ring across the limb at k along p -> q
      const c = lp(p, q, k), dx = q.x - p.x, dy = q.y - p.y, n = Math.hypot(dx, dy) || 1, nx = -dy / n * w / 2, ny = dx / n * w / 2;
      cx.lineCap = 'round'; cx.strokeStyle = GM_D; cx.lineWidth = 2.5; cx.beginPath(); cx.moveTo(c.x - nx, c.y - ny); cx.lineTo(c.x + nx, c.y + ny); cx.stroke();
      cx.strokeStyle = gm; cx.lineWidth = 1.5; cx.stroke();
      return c;
    };
    band(s, e, .62, UW + .5); band(e, h, .5, FW + .5); const c = band(e, h, .72, FW + .5);
    disc(cx, c.x, c.y, .55, GOLD_L);
    disc(cx, e.x, e.y, 1.5, gm, GM_D, .7); disc(cx, e.x, e.y, .6, GOLD);
  }

  function torsoShape(cx){
    cx.beginPath();
    cx.moveTo(-4.3, 2.8);                                                      // pelvis, back
    cx.bezierCurveTo(-3.6, -1, -4.6, -5, -4.6, -TL * .55);                    // lower back
    cx.bezierCurveTo(-5.2, -TL * .8, -5.2, -TL + 1.8, -2.4, -TL - 1);         // upper back / trapezius to the neck
    cx.lineTo(1.6, -TL - 1);                                                   // neck base
    cx.bezierCurveTo(4.2, -TL, 5.4, -TL + 1.6, 5.9, -TL + 4.4);               // front of the shoulder, chest
    cx.bezierCurveTo(6.1, -TL + 6.8, 4.9, -TL + 8, 4.6, -6);                   // under the chest, ribs
    cx.bezierCurveTo(4.4, -4, 3.9, -3, 4, -1.6);                               // abs to the waist
    cx.lineTo(4.6, 2.8);                                                       // pelvis, front
    cx.closePath();
  }
  function torsoBody(cx, white){
    torsoShape(cx); cx.fillStyle = OUT; cx.fill(); cx.lineWidth = 2.3; cx.strokeStyle = OUT; cx.lineJoin = 'round'; cx.stroke();
    torsoShape(cx);
    if(white){ cx.fillStyle = '#fff'; cx.fill(); return; }
    const g = cx.createLinearGradient(-5, 0, 6.2, 0); g.addColorStop(0, SKIN_F); g.addColorStop(.35, SKIN_D); g.addColorStop(.75, SKIN); g.addColorStop(1, SKIN_L);
    cx.fillStyle = g; cx.fill();
    cx.save(); torsoShape(cx); cx.clip();
    cx.strokeStyle = 'rgba(140,84,66,.5)'; cx.lineWidth = .6; cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(1.2, -TL + 7.6); cx.quadraticCurveTo(4.4, -TL + 8.8, 6, -TL + 5.4); cx.stroke();                                   // lower edge of the pectoral
    cx.strokeStyle = 'rgba(140,84,66,.38)'; cx.lineWidth = .5; cx.beginPath();
    [-9.2, -6.6, -4.2].forEach(y => { cx.moveTo(2.4, y); cx.lineTo(4.9, y - .2); }); cx.stroke();                                               // abdominal ridges
    cx.fillStyle = 'rgba(255,240,225,.28)'; cx.beginPath(); cx.moveTo(2.6, -TL + 1.6); cx.quadraticCurveTo(5.4, -TL + 3.2, 5.2, -TL + 6); cx.lineTo(3.6, -TL + 5.2); cx.closePath(); cx.fill();   // chest highlight
    cx.fillStyle = 'rgba(120,70,60,.18)'; cx.fillRect(-6, -TL * .55, 4, TL * .5);                                                               // back shadow
    cx.restore();
  }
  // segmented gunmetal spine down the back, with the two wing mounts (upper back)
  function spine(cx, white){
    if(white) return;
    const x = -TW / 2 - .1;
    cx.strokeStyle = GM_D; cx.lineWidth = 1.2; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(x + .3, 1.6); cx.lineTo(x + .1, -TL + .5); cx.stroke();      // dorsal rail
    for(let j = 0; j < 6; j++){
      const y = -1.8 - j * ((TL - 5) / 5), w = 2.9 - j * .1;
      rr(cx, x - w / 2 - .2, y - 1.1, w, 2.2, .9); cx.fillStyle = j % 2 ? GM : GM_L; cx.fill(); cx.lineWidth = .5; cx.strokeStyle = GM_D; cx.stroke();
      cx.fillStyle = GOLD; cx.fillRect(x - .35, y - .25, .8, .5);
    }
  }
  // wing mount housing at the wing root (torso-local coordinates): gunmetal block + gold collar
  function mount(cx){
    const x = -TW / 2 - .1, y = -TL * .8;
    rr(cx, x - 2.2, y - 3.4, 4.8, 6.8, 1.6); cx.fillStyle = GM; cx.fill(); cx.lineWidth = .8; cx.strokeStyle = GM_D; cx.stroke();
    cx.fillStyle = GOLD; cx.fillRect(x - 2.2, y - .5, 4.8, 1); cx.fillStyle = GM_L; cx.fillRect(x - 1.8, y - 3, 1, 6);
  }
  // actuator piston: from the spine up to the middle of the wing's upper arm (shortens as the wing folds)
  function piston(cx, S, G, pal, white){
    if(white) return;
    const l = S.lean, ux = Math.sin(l), uy = -Math.cos(l), fx = Math.cos(l), fy = Math.sin(l), hh = TL * .4, dd = -TW / 2 - .2;
    const A = {x:S.pel.x + ux * hh + fx * dd, y:S.pel.y + uy * hh + fy * dd}, B = lp(G.R, G.E, .62), M = lp(A, B, .55);
    cap(cx, A, M, 2.3, GM_L, 1, GM_D); cap(cx, M, B, 1.2, GOLD_L, .9, GM_D);
    cx.strokeStyle = GOLD; cx.lineWidth = .6; const c = lp(A, B, .5), v = {x:B.x - A.x, y:B.y - A.y}, n = Math.hypot(v.x, v.y) || 1; cx.beginPath(); cx.moveTo(M.x - v.y / n * 1.4, M.y + v.x / n * 1.4); cx.lineTo(M.x + v.y / n * 1.4, M.y - v.x / n * 1.4); cx.stroke();
    disc(cx, A.x, A.y, 1.3, GM, GM_D, .6); disc(cx, B.x, B.y, 1.1, GOLD, GM_D, .5);
  }

  // =====================================================================================
  // =====================================================================================
  // WING BLAST projectile: a CONTAINED shockwave of AIR (wind, not energy). No glow, no core, no gold: a compressed pressure front (nested thin crescents, see-through),
  // a lens of faintly bent air inside it, streaks of wind racing past and a little dust / feathers dragged along. s = {x, y, vx, vy, r, age}.
  // =====================================================================================
  function blastShot(cx, s, t){
    const ang = Math.atan2(s.vy || 0, s.vx || 1), r = Math.max(14, s.r || 22), grow = Math.min(1, s.age / .08);
    cx.save(); cx.translate(s.x, s.y); cx.rotate(ang); cx.lineCap = 'round';
    let g = cx.createRadialGradient(0, 0, r * .2, 0, 0, r * 1.1 * grow);                              // faint lens: the air inside the front is slightly milky, nothing more
    g.addColorStop(0, 'rgba(235,244,255,0)'); g.addColorStop(.8, 'rgba(235,244,255,.1)'); g.addColorStop(1, 'rgba(235,244,255,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, r * 1.1 * grow, 0, 7); cx.fill();
    for(let i = 0; i < 7; i++){                                                                         // wind streaks flowing back past the front
      const y = (i - 3) * r * .34, len = r * (1.8 + ((i * 37) % 5) * .5), x0 = r * (.35 - Math.abs(i - 3) * .1) - ((s.age * 5 + i * .31) % 1) * r * .5, bend = Math.sin(s.age * 20 + i) * 1.6;
      g = cx.createLinearGradient(x0, 0, x0 - len, 0); g.addColorStop(0, 'rgba(240,247,255,.6)'); g.addColorStop(1, 'rgba(240,247,255,0)');
      cx.strokeStyle = g; cx.lineWidth = 1.1; cx.beginPath(); cx.moveTo(x0, y); cx.quadraticCurveTo(x0 - len * .5, y + bend, x0 - len, y * 1.25); cx.stroke();
    }
    for(let i = 0; i < 3; i++){                                                                         // the pressure front: nested crescents, thin and see-through
      const k = i / 2, rr = r * (1 - k * .28) * grow, back = r * (.15 + k * .75), sp = 1.1 - k * .14;
      cx.beginPath(); cx.arc(-back + rr * .55, 0, rr, -sp, sp);
      cx.strokeStyle = 'rgba(' + (i ? '215,230,248' : '248,252,255') + ',' + (.7 - i * .2) + ')'; cx.lineWidth = 2.6 - i * .7; cx.stroke();
    }
    cx.restore();
    cx.save();                                                                                           // dust motes and feathers carried by the gust
    for(let i = 0; i < 5; i++){ const ph = (s.age * 3.4 + i * .21) % 1, a = ang + Math.PI + (i - 2) * .32, d = r * (.9 + ph * 2.8), x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d;
      cx.globalAlpha = (1 - ph) * .7;
      if(i < 2){ cx.save(); cx.translate(x, y); cx.rotate(ang + (i - .5) * 1.1 + ph * 3); feather(cx, {x:0, y:0, a:0, len:8, wid:3.2, row:0, i:0}, PAL[0], false); cx.restore(); }
      else{ cx.fillStyle = i % 2 ? '#dcd6c8' : '#f4f9ff'; cx.beginPath(); cx.arc(x, y, 1.1 + (i % 3) * .4, 0, 7); cx.fill(); } }
    cx.restore();
  }
  // where the gust lands: a thin ring of displaced air, a puff of dust and a few feathers blown outward (no sparks, no glow)
  function blastHit(s, o, G){
    const sp = Math.hypot(s.vx, s.vy) || 1, nx = s.vx / sp, ny = s.vy / sp, R = (s.r || 22) * 1.9;
    G.waves.push({x:s.x, y:s.y, r:R, life:.26, max:.26, col:'#e6f1ff', fill:'#a9bfd6'});
    for(let i = 0; i < 20; i++){ const a = Math.atan2(ny, nx) + (Math.random() - .5) * 2.6, v = 110 + Math.random() * 360;
      G.parts.push({x:s.x, y:s.y, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.3 + Math.random() * .3, col:i % 3 ? '#f4f9ff' : (i % 2 ? '#d9d4c8' : '#b8c8da')}); }
  }

  // GOLDEN TEMPEST feather in flight: a sharp, radiant gold feather with a glowing trail (additive glow + gradient tail + a bright tip). s = {x, y, vx, vy, age}
  function gtShot(cx, s, t){
    const ang = Math.atan2(s.vy || 0, s.vx || 1), flip = (s.vx || 0) < 0 ? -1 : 1, len = 34, tail = 84;
    cx.save(); cx.translate(s.x, s.y); cx.rotate(ang); if(flip < 0) cx.scale(1, -1);
    cx.globalCompositeOperation = 'lighter';
    let g = cx.createRadialGradient(-len * .35, 0, 1, -len * .35, 0, 18); g.addColorStop(0, 'rgba(255,226,120,.7)'); g.addColorStop(1, 'rgba(255,190,60,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(-len * .35, 0, 18, 0, 7); cx.fill();
    g = cx.createLinearGradient(0, 0, -tail, 0); g.addColorStop(0, 'rgba(255,236,150,.85)'); g.addColorStop(.5, 'rgba(255,200,70,.3)'); g.addColorStop(1, 'rgba(255,190,50,0)');
    cx.fillStyle = g; cx.beginPath(); cx.moveTo(-len * .2, -2.4); cx.lineTo(-tail, -.3); cx.lineTo(-tail, .3); cx.lineTo(-len * .2, 2.4); cx.closePath(); cx.fill();
    cx.globalCompositeOperation = 'source-over';
    cx.rotate(Math.sin((s.age || 0) * 50 + s.x * .02) * .05);
    feather(cx, {x:-len * .6, y:0, a:0, len, wid:4.8, row:0, i:0}, PW(0, 1), false);
    cx.fillStyle = '#fffbe6'; cx.beginPath(); cx.arc(len * .38, 0, 1.4, 0, 7); cx.fill();
    cx.restore();
  }

  Characters.art('vaelion', {
    // athletic, a little taller than default. Legs keep the default lengths (the ragdoll stands on them). The head is small here (the face in front() covers it).
    body: {head:{r:3.6}, torso:{len:TL, w:TW}, uArm:{len:9, w:UW}, fArm:{len:9, w:FW}, hand:{r:HR}, thigh:{len:10, w:6.4}, shin:{len:9.5, w:5.2}, foot:{len:8, w:3.8},
           headSink:-1.8, shN:1, shF:-2.5, belt:4.4, noRings:true, outline:OUT, outlineW:OW},
    colors: {shirt:SKIN, limb:SKIN, far:SKIN_F, head:SKIN, hand:SKIN, handFar:SKIN_F, dark:TROU, legs:TROU, legsFar:TROU_F},

    // calm, upright stance: chest up, arms relaxed. Running keeps the shared run pose.
    pose(tg, f, t, run, K){
      if(f.gt && f.gt.ph === 'exh'){ tg.lean = .38; tg.head = .35; tg.aN = .12; tg.eN = .15; tg.aF = .05; tg.eF = .15; return; }   // Golden Tempest exhaustion: slumped, arms hanging
      const b = Math.sin(t * 2.2) * (1 - run);
      tg.lean = lerp(.01 + b * .012, tg.lean, run);
      tg.aN = lerp(.1 + b * .03, tg.aN, run); tg.eN = lerp(.42, tg.eN, run);
      tg.aF = lerp(-.1 - b * .03, tg.aF, run); tg.eF = lerp(.34, tg.eF, run);
      tg.head = lerp(-.02, tg.head, run);
    },

    // AIR pose = ELYTRA GLIDE: after a flap he is upright, then the body pitches forward (head first, arms back, legs trailing) the faster he flies forward or the harder he dives.
    airPose(tg, f, t, K){
      if(f.gt){ gtBody(tg, f, t); return; }   // Golden Tempest: flap / hover / dive poses
      const W = f._wg, g = W ? clamp(W.gl || 0, 0, 1) : 0, vy = f.vy || 0;
      if(g < .02) return;
      const dive = clamp((vy - 300) / 400, 0, 1), lean = lerp(tg.lean, .95 + .3 * g + dive * .2, g);
      tg.lean = lean; tg.head = lerp(tg.head, -lean * .55, g);
      tg.aN = lerp(tg.aN, -.9, g); tg.eN = lerp(tg.eN, .1, g); tg.aF = lerp(tg.aF, -1.0, g); tg.eF = lerp(tg.eF, .1, g);
      tg.tN = lerp(tg.tN, -.5, g); tg.kN = lerp(tg.kN, .15, g); tg.tF = lerp(tg.tF, -.7, g); tg.kF = lerp(tg.kF, .1, g);
    },

    // ATTACK poses. Feather throw (no A.skill): arms fling out with the flap. BIG FLAP charge (A.skill 'bigflap', A.cl = charge 0..1): he crouches, arms back, wings up.
    aimLift:false,   // his aim is done by the wings (strikePose), not by the arms
    attack(tg, p, A){
      if(A.skill === 'bigflap'){
        const c = clamp(A.cl || 0, 0, 1), w = .9, sink = .55 + .45 * c;
        tg.lean = lerp(tg.lean, .1 + .06 * c, w); tg.head = lerp(tg.head, .05, w);
        tg.tN = lerp(tg.tN, .55 * sink + .1, w); tg.kN = lerp(tg.kN, .9 * sink + .1, w); tg.tF = lerp(tg.tF, -.45 * sink, w); tg.kF = lerp(tg.kF, .8 * sink, w);
        tg.aN = lerp(tg.aN, -.9, w); tg.eN = lerp(tg.eN, .15, w); tg.aF = lerp(tg.aF, -1.05, w); tg.eF = lerp(tg.eF, .15, w);
        return;
      }
      if(A.skill === 'wingroll'){   // CYCLONE ROLL: tucked into the roll: chest down and forward, knees drawn up, arms folded in (arena.js spins the whole body)
        const env = KEYS(p, [[0, 0], [.07, 1], [.8, 1], [1, 0]]);
        tg.lean = lerp(tg.lean, 1.05, env); tg.head = lerp(tg.head, -.5, env);
        tg.tN = lerp(tg.tN, 1.0, env); tg.kN = lerp(tg.kN, 1.5, env); tg.tF = lerp(tg.tF, .85, env); tg.kF = lerp(tg.kF, 1.4, env);
        tg.aN = lerp(tg.aN, .8, env); tg.eN = lerp(tg.eN, 1.5, env); tg.aF = lerp(tg.aF, .7, env); tg.eF = lerp(tg.eF, 1.5, env);
        return;
      }
      if(A.skill === 'wingblast'){   // WING BLAST: crouch + lean back while the wings sweep up, then thrust the chest forward on the slam and plant the feet; arms flung wide with the flap
        const wind = KEYS(p, [[0, 0], [.14, 1], [.4, 1], [.48, 0]]), slam = KEYS(p, [[.4, 0], [.5, 1], [.72, .55], [1, 0]]), env = KEYS(p, [[0, 0], [.1, 1], [.86, 1], [1, 0]]), a = clamp(A.aimEl || 0, -1.3, 1.3);
        tg.lean = lerp(tg.lean, -.16 * wind + (.28 + a * .1) * slam, env); tg.head = lerp(tg.head, .1 * wind - .1 * slam, env);
        tg.tN = lerp(tg.tN, .5 * wind + .22 * slam, env); tg.kN = lerp(tg.kN, .8 * wind + .45 * slam, env); tg.tF = lerp(tg.tF, -.45 * wind - .2 * slam, env); tg.kF = lerp(tg.kF, .6 * wind + .3 * slam, env);
        tg.aN = lerp(tg.aN, -.8 * wind + 1.1 * slam, env); tg.eN = lerp(tg.eN, .2, env); tg.aF = lerp(tg.aF, -.95 * wind + .9 * slam, env); tg.eF = lerp(tg.eF, .2, env);
        return;
      }
      if(A.skill) return;
      // FEATHER THROW: a small windup (weight back, arm cocked), then the chest + arms follow the wing's whip forward
      const k = KEYS(p, [[0, 0], [.22, 1], [.6, .7], [1, 0]]), kick = KEYS(p, [[0, 0], [.2, -1], [.42, 1], [1, 0]]);
      tg.aN = lerp(tg.aN, .5, k * .5); tg.eN = lerp(tg.eN, .3, k * .5); tg.aF = lerp(tg.aF, .4, k * .5); tg.eF = lerp(tg.eF, .3, k * .5);
      tg.lean += kick * .08; tg.head += -kick * .035;
    },

    // the feather in flight (arena.js calls this; s = {x, y, vx, vy, r, age, kind}). s.x, s.y = the middle of the feather. kind 2 = the wider third fan.
    shot(cx, s, t){
      if(s.kind === 'wingblast') return blastShot(cx, s, t);
      if(s.kind === 'gt') return gtShot(cx, s, t);
      const ang = Math.atan2(s.vy || 0, s.vx), big = s.kind === 2, len = big ? 30 : 25, tail = big ? 70 : 52, flip = s.vx < 0 ? -1 : 1;
      cx.save(); cx.translate(s.x, s.y); cx.rotate(ang); if(flip < 0) cx.scale(1, -1);
      const g = cx.createLinearGradient(0, 0, -tail, 0);                                              // golden glint trail
      g.addColorStop(0, 'rgba(255,227,154,.7)'); g.addColorStop(.5, 'rgba(255,227,154,.22)'); g.addColorStop(1, 'rgba(255,227,154,0)');
      cx.fillStyle = g; cx.beginPath(); cx.moveTo(-len * .3, -1.6); cx.lineTo(-tail, -.2); cx.lineTo(-tail, .2); cx.lineTo(-len * .3, 1.6); cx.closePath(); cx.fill();
      cx.rotate(Math.sin(s.age * 40 + (s.x * .01)) * .06);                                            // a slight flutter
      feather(cx, {x:-len * .55, y:0, a:0, len, wid:big ? 8.5 : 7, row:0, i:0}, PAL[0], false);
      for(let i = 0; i < 3; i++){                                                                      // gold sparkles shed into the trail
        const ph = (s.age * 5 + i * .33) % 1; cx.globalAlpha = (1 - ph) * .8; cx.fillStyle = i % 2 ? '#ffe39a' : '#fff';
        cx.beginPath(); cx.arc(-len * .5 - ph * tail * .8, Math.sin(i * 2.7 + s.age * 9) * (1.5 + ph * 3), .9 * (1 - ph * .5), 0, 7); cx.fill();
      }
      cx.restore();
    },

    // the burst where a feather lands (arena.js calls this once per hit). G = the arena state with .parts / .waves.
    shotHit(s, o, G){
      if(s.kind === 'wingblast') return blastHit(s, o, G);
      if(s.kind === 'gt'){   // golden feather lands: a small gold burst
        for(let i = 0; i < 9; i++){ const an = Math.random() * 6.283, sp = 120 + Math.random() * 260; G.parts.push({x:s.x, y:s.y, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp - 40, life:.25 + Math.random() * .2, col:i % 3 ? '#ffe39a' : (i % 2 ? '#ffffff' : '#d8a63a')}); }
        G.waves.push({x:s.x, y:s.y, r:18, life:.16, max:.16, col:'#fff3bd', fill:'#d8a63a'});
        return;
      }
      const d = Math.sign(s.vx) || 1, n = s.kind === 2 ? 12 : 8;
      for(let i = 0; i < n; i++){ const an = (i / n) * 6.28 + Math.random() * .4, sp = 120 + Math.random() * 240;
        G.parts.push({x:s.x, y:s.y, vx:Math.cos(an) * sp + d * 50, vy:Math.sin(an) * sp - 40, life:.28 + Math.random() * .22, col:i % 3 ? '#ffffff' : (i % 2 ? '#ffe39a' : '#d8a63a')}); }
      G.waves.push({x:s.x, y:s.y, r:s.kind === 2 ? 34 : 22, life:.2, max:.2, col:'#fff3bd', fill:'#d8a63a'});
    },

    // looks only (arena.js calls it once per frame per flying shot): the wing blast sheds a thin wake of air and a few gold motes
    shotTrail(s, dt, G){
      if(s.kind === 'gt'){   // sparks of gold shed behind the feather
        s._tr = (s._tr || 0) - dt; if(s._tr > 0) return; s._tr = .02;
        G.parts.push({x:s.x + (Math.random() - .5) * 4, y:s.y + (Math.random() - .5) * 4, vx:-(s.vx || 0) * .08 + (Math.random() - .5) * 60, vy:-(s.vy || 0) * .08 - 30 + (Math.random() - .5) * 60, life:.22 + Math.random() * .18, col:Math.random() < .5 ? '#ffe39a' : (Math.random() < .5 ? '#ffd24a' : '#fff6c4')});
        return;
      }
      if(s.kind !== 'wingblast') return;
      s._tr = (s._tr || 0) - dt; if(s._tr > 0) return; s._tr = .018;
      const sp = Math.hypot(s.vx, s.vy) || 1, nx = s.vx / sp, ny = s.vy / sp, o = (Math.random() - .5) * 2 * (s.r * .9);
      G.parts.push({x:s.x - nx * 10 - ny * o, y:s.y - ny * 10 + nx * o, vx:-nx * 50 + (Math.random() - .5) * 50, vy:-ny * 50 + (Math.random() - .5) * 50, life:.22 + Math.random() * .16, col:Math.random() < .4 ? '#d9d4c8' : '#f4f9ff'});
    },

    // BEHIND the body: wing state, the FAR wing (all feathers + arm), the near wing's long feathers (lower + middle rows)
    behind: safe('behind', function(cx, f, t, S, P){
      const W = wingState(f, t, S), white = f.flash > 0;
      const near = wingGeo(S, W, false, t), far = wingGeo(S, W, true, t);
      CUR = {f, t, W, near, far, white};
      if(f.gt){   // where each feather leaves from (world position + outward angle of the 12 feathers of the lower rows, see HORD): arena.js gtFeather reads f._gtP
        const Q = f._gtP || (f._gtP = []);
        for(let s2 = 0; s2 < 12; s2++){ const g = s2 % 2 ? far : near, F = g.rows[0][HORD[s2 >> 1]], q = Q[s2] || (Q[s2] = {x:0, y:0, a:0});
          q.x = f.x + f.face * (F.x + Math.cos(F.a) * F.len * .9); q.y = f.y + F.y + Math.sin(F.a) * F.len * .9; q.a = Math.atan2(Math.sin(F.a), f.face * Math.cos(F.a)); }
      }
      if(W.gold > .02 && !white){   // golden glow around the body (pulses)
        const R = 54 + 5 * Math.sin(t * 9), g = cx.createRadialGradient(0, -26, 4, 0, -26, R);
        g.addColorStop(0, 'rgba(255,236,150,' + (.5 * W.gold) + ')'); g.addColorStop(.55, 'rgba(255,200,70,' + (.2 * W.gold) + ')'); g.addColorStop(1, 'rgba(255,190,50,0)');
        cx.save(); cx.fillStyle = g; cx.beginPath(); cx.arc(0, -26, R, 0, 7); cx.fill(); cx.restore();
      }
      { const H = W.hist, h = H && H[H.length - 1]; if(h && !h.N){ h.N = near; h.F = far; } }   // remember this frame's wing poses for the motion-blur ghosts
      { const sp = lp(near.W, S.sh, .6), fb = {x:f.x + f.face * (sp.x + 5), y:f.y + sp.y}, wd = q => ({x:f.x + f.face * q.x, y:f.y + q.y});   // arena.js: where the feathers leave = the TIP of the aiming wing (near: hit 1, far: hit 2, both: hit 3)
        f.handW = {N:W.wN > .6 ? wd(near.tip) : fb, F:W.wF > .6 ? wd(far.tip) : fb}; }
      ghosts(cx, W, true, white);
      for(let r = 0; r < 3; r++) drawRow(cx, far, r, 1, white, W.gold, W.hid);
      wingArm(cx, far, PW(1, W.gold), white);
      // (the NEAR wing is not drawn here at all: front() draws it last, in front of every body part. Only the FAR wing lives at the rear.)
    }),

    // skin torso + spine + wing mounts, then the near wing's arm + coverts over the back (so the wing visibly grows out of his spine). The far arm's gear goes under the torso.
    torso: safe('torso', function(cx, S, B, P, white){
      const C = CUR; if(!C) return;
      armGear(cx, S.aF, white, true);
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean); cx.lineJoin = 'round';
      torsoBody(cx, white);
      // trousers: waistband sits over the lower torso (the pelvis disc is drawn by body.js on top)
      rr(cx, -4.7, -3.6, 9.7, 6.8, 1.4); cx.fillStyle = white ? '#fff' : TROU; cx.fill(); cx.lineWidth = 1; cx.strokeStyle = OUT; cx.stroke();
      if(!white){ cx.fillStyle = GOLD; cx.fillRect(-4.6, -2.6, 9.5, .8); cx.fillStyle = GM; cx.fillRect(-4.6, -3.6, 9.7, .9); }
      spine(cx, white); mount(cx);
      cx.restore();
      // neck
      cap(cx, S.sh, S.head, 4, white ? '#fff' : SKIN_D, 1.3);
      // near wing: arm + actuator + covert row (drawn over the back, under the head and the near arm)
      piston(cx, S, C.near, PW(0, C.W.gold), white);
      // near wing arm + feathers: drawn in front() (last), not here
      // near shoulder joint of the arm drawn later in front()
    }),

    // boots, knee guards, gold trouser trim. Called right after each leg is drawn (far leg before the torso, near leg after it).
    foot: safe('foot', function(cx, leg, P, white, f, far){
      cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round';
      const h = leg.hip, k = leg.knee, a = leg.ankle, tv = {x:k.x - h.x, y:k.y - h.y}, tn = Math.hypot(tv.x, tv.y) || 1, sv = {x:a.x - k.x, y:a.y - k.y}, sn = Math.hypot(sv.x, sv.y) || 1;
      const tu = {x:tv.x / tn, y:tv.y / tn}, su = {x:sv.x / sn, y:sv.y / sn}, gm = far ? '#3a4254' : GM, gold = far ? '#b48a2e' : GOLD;
      if(!white){
        // gold geometric trim down the front of the thigh: a thin rail with two diamonds
        const fr = {x:tu.y * 2.2, y:-tu.x * 2.2};   // forward-facing side of the leg
        cx.strokeStyle = gold; cx.lineWidth = .6;
        cx.beginPath(); cx.moveTo(h.x + tu.x * 3.2 + fr.x, h.y + tu.y * 3.2 + fr.y); cx.lineTo(k.x - tu.x * 3.6 + fr.x, k.y - tu.y * 3.6 + fr.y); cx.stroke();
        [.46].forEach(u => { const c = {x:h.x + tv.x * u, y:h.y + tv.y * u}, n = {x:-tu.y, y:tu.x};
          cx.beginPath(); cx.moveTo(c.x + tu.x * 2.1, c.y + tu.y * 2.1); cx.lineTo(c.x + n.x * 1.4, c.y + n.y * 1.4); cx.lineTo(c.x - tu.x * 2.1, c.y - tu.y * 2.1); cx.lineTo(c.x - n.x * 1.4, c.y - n.y * 1.4); cx.closePath(); cx.stroke(); });
      }
      // reinforced knee guard: a gunmetal plate with a gold rim and bolt, aligned to the bend
      const kb = {x:tu.x + su.x, y:tu.y + su.y}, ka = Math.atan2(kb.y, kb.x) - Math.PI / 2;
      cx.save(); cx.translate(k.x, k.y); cx.rotate(ka);
      rr(cx, -2.8, -3.1, 5.6, 6, 1.7); cx.fillStyle = white ? '#fff' : gm; cx.fill(); cx.lineWidth = .9; cx.strokeStyle = OUT; cx.stroke();
      if(!white){ rr(cx, -2, -2.3, 4, 4.4, 1.1); cx.lineWidth = .55; cx.strokeStyle = gold; cx.stroke(); cx.fillStyle = far ? '#6c7488' : GM_L; cx.fillRect(-1.8, -2.1, 1, 4); disc(cx, 0, 0, .75, gold, GM_D, .3); }
      cx.restore();
      if(!white){   // ankle cuff: gunmetal band with a gold line
        const c0 = lp(k, a, .76), c1 = lp(k, a, .93);
        cap(cx, c0, c1, 5.4, gm, 1, GM_D);
        cx.strokeStyle = gold; cx.lineWidth = .55; cx.beginPath(); const m = lp(c0, c1, .5), nn = {x:-su.y * 2.5, y:su.x * 2.5}; cx.moveTo(m.x - nn.x, m.y - nn.y); cx.lineTo(m.x + nn.x, m.y + nn.y); cx.stroke();
      }
      // boot: white shell, gunmetal sole, gold toe line (same geometry as body.js's foot)
      const phi = leg.planted ? 0 : clamp(-leg.sa * .5, -.8, .8), lift = leg.planted ? clamp((leg.hip.x - leg.ankle.x - 2) * .12, 0, 3.5) : 0;
      const p0 = {x:a.x - 1.5, y:a.y - lift}, p1 = {x:a.x + (8 - 1.5) * Math.cos(phi), y:a.y + (8 - 1.5) * Math.sin(phi)};
      cap(cx, p0, p1, 3.8, white ? '#fff' : (far ? TROU_F : TROU), 2.4, OUT);
      if(!white){
        const d = {x:p1.x - p0.x, y:p1.y - p0.y}, dn = Math.hypot(d.x, d.y) || 1, nx = -d.y / dn, ny = d.x / dn;
        cx.strokeStyle = gm; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(p0.x + nx * 1.4, p0.y + ny * 1.4); cx.lineTo(p1.x + nx * 1.4, p1.y + ny * 1.4); cx.stroke();
        cx.strokeStyle = gold; cx.lineWidth = .6; const q = {x:p1.x - d.x / dn * 1.8, y:p1.y - d.y / dn * 1.8}; cx.beginPath(); cx.moveTo(q.x - nx * 1.5, q.y - ny * 1.5); cx.lineTo(q.x + nx * 1.5, q.y + ny * 1.5); cx.stroke();
      }
      cx.restore();
    }),

    // in FRONT: the real face + hair (drawn over body.js's default head and visor), the near arm again on top of the head, the near shoulder / elbow / bracer, the hip plate
    front: safe('front', function(cx, f, t, S, P){
      const C = CUR, W = C ? C.W : null, white = f.flash > 0;
      const hd = S.head, ang = Math.atan2(hd.x - S.sh.x, -(hd.y - S.sh.y));
      const vxl = (f.vx || 0) * f.face, vy = f.vy || 0, air = !f.gr;
      cx.save(); cx.translate(hd.x, hd.y); cx.rotate(ang); cx.lineJoin = 'round'; cx.lineCap = 'round';

      // ---- long straight locks behind the head (under the face). FLOWING: every lock is a tapered ribbon with a slow wave running down it, the tips trail behind him when he moves / lift when he falls, the locks have different lengths so the tips stay separate (NOT one solid sheet). Direction is in WORLD terms ----
      {
        const spd = clamp((W ? W.hv : vxl) / 300, -.3, 1), fall = air ? clamp(vy / 700, -.5, 1) : 0;
        const base = 148 + spd * 22 + (fall > 0 ? fall * 40 : fall * 22);              // world angle the locks hang at (0 = forward, 90 = down, 180 = straight back)
        const live = 1 + Math.abs(spd) * 1.1 + (air ? .7 : 0);                            // the faster / airier, the more they ripple
        const N = 9;
        //        base x, y (head space)   length  width  spread (deg)  phase
        [[-2.4, -5.8, 21, 3.1, -20, 0], [-3.8, -4.6, 17, 3, -14, 1.1], [-4.8, -3.2, 23, 3.2, -8, 2.3], [-5.3, -1.8, 19, 3, -3, 3.4], [-5.4, -.2, 24, 3.1, 3, 4.5],
         [-5, 1.3, 18, 2.8, 9, 5.6], [-4.4, 2.6, 22, 2.8, 15, 6.7], [-3.4, 3.6, 15, 2.5, 21, 7.8], [-3, -6.2, 14, 2.6, -25, 8.9]].forEach(([bx, by, len, w, da, ph], i) => {
          const pts = [];
          let x = bx, y = by;
          for(let k = 0; k <= N; k++){
            const u = k / N, wave = Math.sin(t * 1.9 * (.8 + live * .25) + ph - u * 3.4) * (2 + u * 9) * live,       // ripple travels from the roots to the tips
                  droop = (90 - (base + da)) * u * u * .16 * (1 - Math.max(0, spd) * .8),                              // a little gravity pull on the tips when standing
                  aw = (base + da + wave + droop) * DEG - ang;                                                          // back to head space (the head is rotated by ang)
            if(k){ x += Math.cos(aw) * len / N; y += Math.sin(aw) * len / N; }
            pts.push({x, y, w:Math.max(.5, w * 1.3 * (1 - u * .84))});
          }
          const Lft = [], Rgt = [];
          pts.forEach((q, k) => { const a0 = pts[Math.max(0, k - 1)], a1 = pts[Math.min(N, k + 1)], tx = a1.x - a0.x, ty = a1.y - a0.y, l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
            Lft.push([q.x + nx * q.w / 2, q.y + ny * q.w / 2]); Rgt.push([q.x - nx * q.w / 2, q.y - ny * q.w / 2]); });
          cx.beginPath(); cx.moveTo(Lft[0][0], Lft[0][1]); Lft.forEach(q => cx.lineTo(q[0], q[1])); for(let k = N; k >= 0; k--) cx.lineTo(Rgt[k][0], Rgt[k][1]); cx.closePath();
          if(white) cx.fillStyle = '#fff'; else { const e = pts[N], g = cx.createLinearGradient(bx, by, e.x, e.y); g.addColorStop(0, HAIR_D); g.addColorStop(.35, i % 2 ? HAIR : HAIR_L); g.addColorStop(1, HAIR_L); cx.fillStyle = g; }
          cx.fill(); cx.lineWidth = .5; cx.strokeStyle = HAIR_O; cx.stroke();
          if(!white){ cx.strokeStyle = 'rgba(255,246,200,.75)'; cx.lineWidth = .35; cx.beginPath(); pts.forEach((q, k) => { if(k > 0 && k < N - 1){ k === 1 ? cx.moveTo(q.x, q.y) : cx.lineTo(q.x, q.y); } }); cx.stroke(); }   // thin shine down the middle of each lock
        });
      }
      cx.scale(.94, .94);                                                                      // the face is a touch smaller than the default head covers (it only has to hide it)

      // ---- face (profile). It is drawn larger than body.js's head so the default head + visor are fully covered. ----
      const faceP = () => {
        cx.beginPath(); cx.moveTo(1.8, -5.6); cx.bezierCurveTo(5, -5.3, 5.7, -3.7, 5.6, -2.4);
        cx.lineTo(5.3, -1.1); cx.quadraticCurveTo(7.5, .5, 5.6, 1.5); cx.lineTo(5.3, 2); cx.quadraticCurveTo(5.9, 2.5, 5.2, 2.9); cx.quadraticCurveTo(5.5, 3.4, 4.9, 3.7);
        cx.quadraticCurveTo(5.5, 4.5, 4.3, 5.4); cx.lineTo(1.6, 6); cx.quadraticCurveTo(-2.4, 6.2, -4.6, 3); cx.bezierCurveTo(-7, 1.2, -6.6, -3.8, -3.2, -5.3); cx.bezierCurveTo(-1.4, -6.3, .4, -6, 1.8, -5.6); cx.closePath();
      };
      faceP(); cx.fillStyle = OUT; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = OUT; cx.stroke();
      faceP();
      if(white){ cx.fillStyle = '#fff'; cx.fill(); }
      else{
        const g = cx.createLinearGradient(0, -6, 0, 6.2); g.addColorStop(0, SKIN_L); g.addColorStop(.6, SKIN); g.addColorStop(1, SKIN_D); cx.fillStyle = g; cx.fill();
        cx.save(); faceP(); cx.clip(); cx.fillStyle = 'rgba(214,130,110,.14)'; cx.beginPath(); cx.arc(2.2, 2.2, 2.3, 0, 7); cx.fill();
        cx.fillStyle = 'rgba(120,70,60,.2)'; cx.fillRect(-7, 3.6, 12, 3); cx.restore();                                         // jaw / under-chin shade
        cx.fillStyle = SKIN_D; cx.beginPath(); cx.ellipse(-1.1, .7, 1.1, 1.7, 0, 0, 7); cx.fill(); cx.lineWidth = .5; cx.strokeStyle = '#a8785f'; cx.stroke();   // ear
        const bl = Math.sin(t * .8 + 1) > .985 ? .15 : 1;                                                                        // slow blink
        cx.fillStyle = '#f9f5ee'; cx.beginPath(); cx.ellipse(3.3, -1, 1.3, .85 * bl, 0, 0, 7); cx.fill();
        cx.fillStyle = '#4d86c8'; cx.beginPath(); cx.ellipse(3.65, -1, .66, .66 * bl, 0, 0, 7); cx.fill();
        cx.fillStyle = '#17233a'; cx.beginPath(); cx.arc(3.78, -1, .3, 0, 7); cx.fill();
        cx.strokeStyle = '#3a2c28'; cx.lineWidth = .55; cx.beginPath(); cx.moveTo(1.9, -1.6); cx.quadraticCurveTo(3.4, -2.1, 4.7, -1.5); cx.stroke();   // upper lid
        cx.strokeStyle = HAIR_D; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(1.7, -2.7); cx.lineTo(5.1, -2.4); cx.stroke();                          // calm level brow
        cx.strokeStyle = 'rgba(150,80,70,.8)'; cx.lineWidth = .5; cx.beginPath(); cx.moveTo(4.2, 3.2); cx.lineTo(5.1, 3.05); cx.stroke();             // closed, composed mouth
        cx.strokeStyle = 'rgba(150,100,80,.5)'; cx.lineWidth = .4; cx.beginPath(); cx.moveTo(5.5, -.4); cx.quadraticCurveTo(6.4, .4, 5.7, 1.2); cx.stroke();   // nose shadow
      }
      // ---- hair on top: swept back from the hairline, the face stays fully visible ----
      const cap2 = () => { cx.beginPath(); cx.moveTo(5.2, -3.7); cx.bezierCurveTo(6, -6.6, 2.6, -9.2, -1.8, -8.4); cx.bezierCurveTo(-6, -7.8, -8, -3.4, -7.2, 1.3); cx.lineTo(-4.6, 2.7);
        cx.bezierCurveTo(-5, -.6, -3.2, -2.5, -1, -2.7); cx.bezierCurveTo(1, -2.9, 2.5, -3.9, 5.2, -3.7); cx.closePath(); };
      cap2(); cx.fillStyle = HAIR_O; cx.fill(); cx.lineWidth = 1.1; cx.strokeStyle = HAIR_O; cx.stroke();
      cap2();
      if(white){ cx.fillStyle = '#fff'; cx.fill(); }
      else{
        const g = cx.createLinearGradient(5, -9, -7, 2); g.addColorStop(0, HAIR_L); g.addColorStop(.45, HAIR); g.addColorStop(1, HAIR_D); cx.fillStyle = g; cx.fill();
        cx.save(); cap2(); cx.clip(); cx.lineWidth = .55;
        [[4.8, -4.3, -.2, -8, -7.6, -4.6], [4.1, -3.9, -1.4, -6.8, -7.8, -2.6], [3, -3.5, -2.6, -5.2, -7.4, -.4], [5.2, -5.2, 1.2, -9.2, -7, -6.4], [2, -3.3, -3.6, -4, -6.2, 1.4]].forEach(([x0, y0, cxp, cyp, x1, y1], i) => {
          cx.strokeStyle = i % 2 ? 'rgba(255,246,200,.85)' : 'rgba(150,108,32,.6)'; cx.beginPath(); cx.moveTo(x0, y0); cx.quadraticCurveTo(cxp, cyp, x1, y1); cx.stroke(); });                 // swept-back strands
        cx.restore();
      }
      cx.restore();

      // ---- near arm again, over the head (body.js drew it before the head covered it) ----
      const A = S.aN, skin = white ? '#fff' : P.limb;
      cap(cx, A.s, A.el, UW, skin, OW * 2); cap(cx, A.el, A.hand, FW, skin, OW * 2);
      cx.fillStyle = OUT; cx.beginPath(); cx.arc(A.hand.x, A.hand.y, HR + OW, 0, 7); cx.fill(); cx.fillStyle = skin; cx.beginPath(); cx.arc(A.hand.x, A.hand.y, HR, 0, 7); cx.fill();
      if(!white){
        armGear(cx, A, white, false);                                                                                       // elbow joint + bracer
        disc(cx, A.s.x, A.s.y, 2.1, GM, GM_D, .8); cx.beginPath(); cx.arc(A.s.x, A.s.y, 1.3, 0, 7); cx.strokeStyle = GOLD; cx.lineWidth = .55; cx.stroke(); disc(cx, A.s.x, A.s.y, .55, GOLD_L);   // shoulder actuator cap
        // hip plate: small gold-edged gunmetal diamond on the trousers
        const l = S.lean, px = S.pel.x + Math.sin(l) * 0 + 2.4 * Math.cos(l), py = S.pel.y + 2.4 * Math.sin(l) + .4;
        cx.beginPath(); cx.moveTo(px, py - 2.6); cx.lineTo(px + 2, py); cx.lineTo(px, py + 2.6); cx.lineTo(px - 2, py); cx.closePath(); cx.fillStyle = GM; cx.fill(); cx.lineWidth = .8; cx.strokeStyle = GOLD; cx.stroke();
      }
      // ---- BIG FLAP charge: a gold ring on the floor that fills as he gathers his wings (white + pulsing when full) ----
      if(f.bf && f.A && f.A.skill === 'bigflap'){
        const c = clamp(f.A.cl || 0, 0, 1), full = c >= 1, pu = .5 + .5 * Math.sin(t * 22);
        cx.save(); cx.lineCap = 'round'; cx.translate(0, -1);
        cx.strokeStyle = 'rgba(20,26,40,.45)'; cx.lineWidth = 2.6; cx.beginPath(); cx.ellipse(0, 0, 24, 5, 0, 0, 7); cx.stroke();
        cx.strokeStyle = full ? 'rgba(255,255,255,' + (.65 + .35 * pu) + ')' : GOLD_L; cx.lineWidth = 1.8; cx.beginPath(); cx.ellipse(0, 0, 24, 5, 0, -Math.PI / 2, -Math.PI / 2 + c * 6.2832); cx.stroke();
        for(let i = 0; i < 5; i++){                                                                    // feathers / motes drawn in toward him
          const ph = (t * 1.6 + i / 5) % 1, a = i * 1.257 + t * 2, rx = (1 - ph) * 30 + 4;
          cx.globalAlpha = Math.min(1, ph * 3) * (1 - ph * .3); cx.fillStyle = i % 2 ? '#fff' : GOLD_L;
          cx.beginPath(); cx.ellipse(Math.cos(a) * rx, Math.sin(a) * rx * .22 - ph * 6, 1.6, .7, a, 0, 7); cx.fill();
        }
        cx.restore();
      }
      // ---- BIG FLAP aim: a dotted launch line with an arrowhead that follows your drag (no input = straight up). Shown while he gathers his wings. ----
      if(f.bf && f.A && f.A.skill === 'bigflap' && f.bf.ay != null){
        const ax = (f.bf.ax || 0) * f.face, ay = f.bf.ay, c = clamp(f.A.cl || 0, 0, 1), L = 26 + 34 * c, pu = .5 + .5 * Math.sin(t * 16);
        cx.save(); cx.translate(0, -26); cx.lineCap = 'round'; cx.setLineDash([2.5, 4]); cx.strokeStyle = 'rgba(255,255,255,' + (.55 + .3 * pu) + ')'; cx.lineWidth = 1.4;
        cx.beginPath(); cx.moveTo(ax * 10, ay * 10); cx.lineTo(ax * L, ay * L); cx.stroke(); cx.setLineDash([]);
        const an = Math.atan2(ay, ax); cx.fillStyle = 'rgba(255,255,255,.9)'; cx.beginPath(); cx.moveTo(ax * (L + 7), ay * (L + 7)); cx.lineTo(ax * L + Math.cos(an + 2.5) * 5, ay * L + Math.sin(an + 2.5) * 5); cx.lineTo(ax * L + Math.cos(an - 2.5) * 5, ay * L + Math.sin(an - 2.5) * 5); cx.closePath(); cx.fill();
        cx.restore();
      }
      // ---- flap energy: small gold diamonds over his head (full = a wingbeat left). Only shown in the air / while not full. ----
      if(W && W.pipA > .02 && f.c.fly){
        const mx = f.c.fly.flaps, left = f.fly && f.fly.left != null ? f.fly.left : mx, py = hd.y - 15;
        cx.save(); cx.globalAlpha = W.pipA;
        for(let i = 0; i < mx; i++){
          const x = hd.x + (i - (mx - 1) / 2) * 5.2, on = i < left;
          cx.beginPath(); cx.moveTo(x, py - 2); cx.lineTo(x + 1.6, py); cx.lineTo(x, py + 2); cx.lineTo(x - 1.6, py); cx.closePath();
          const part = !on && i === left && f.gr && f.fly ? clamp((f.fly.rc || 0) / f.c.fly.recharge, 0, 1) : 0;   // the next pip fills up while he recharges on the ground
          cx.fillStyle = on ? GOLD_L : part > 0 ? 'rgba(255,227,154,' + (.2 + part * .65) + ')' : 'rgba(20,26,40,.55)'; cx.fill(); cx.lineWidth = .7; cx.strokeStyle = on ? GOLD : 'rgba(255,255,255,.3)'; cx.stroke();
        }
        cx.restore();
      }
      // ---- NEAR WING, ALWAYS: drawn LAST = in front of every body part (head, arm, torso). The FAR wing is drawn first = at the rear, behind the whole body. ----
      if(C && W){ ghosts(cx, W, false, white); drawRow(cx, C.near, 0, 0, white, W.gold, W.hid); drawRow(cx, C.near, 1, 0, white, W.gold, W.hid); wingArm(cx, C.near, PW(0, W.gold), white); drawRow(cx, C.near, 2, 0, white, W.gold, W.hid); }
      // GOLDEN TEMPEST: glints running along the golden feathers (additive stars)
      if(C && W && W.gold > .25){
        cx.save(); cx.globalCompositeOperation = 'lighter'; cx.fillStyle = '#fff6c4';
        for(let i = 0; i < 7; i += 2){
          if(W.hid > 0 && hiddenSlot(false, i, W.hid)) continue;
          const F = C.near.rows[0][i], ph = (t * 1.3 + i * .37) % 1, k = Math.max(0, 1 - Math.abs(ph - .5) * 5); if(k <= 0) continue;
          const x = F.x + Math.cos(F.a) * F.len * (.55 + .4 * ph), y = F.y + Math.sin(F.a) * F.len * (.55 + .4 * ph);
          cx.globalAlpha = k * W.gold; cx.beginPath(); cx.moveTo(x, y - 3.2); cx.lineTo(x + .7, y - .7); cx.lineTo(x + 3.2, y); cx.lineTo(x + .7, y + .7); cx.lineTo(x, y + 3.2); cx.lineTo(x - .7, y + .7); cx.lineTo(x - 3.2, y); cx.lineTo(x - .7, y - .7); cx.closePath(); cx.fill();
        }
        cx.restore();
      }
    })
  });
})();
1