// NETHROS art - "The Eternal Dread". Faceless GRIM REAPER under a draped black hood. NO LEGS: the ragdoll ends at the waist, black smoke is his lower body.
// Same shared ragdoll (body.js). Nothing in arena.js / body.js / main.js is changed. Hitbox is still 30x52 (visual only).
// Monochrome only: matte black, charcoal, ash gray.
//
// LAYER ORDER (back to front) - this is the layout:
//   1. behind():  aura, smoke column, ash, back cloak
//   2. torso():   REAR arm = skeleton aN (always, behind the robe) -> robe -> front drape -> capelet
//   3. body.js:   head circle (invisible, covered by the hood)
//   4. front():   HOOD -> FRONT arm = skeleton aF (on top of the body and the hood) -> dark energy
//   So the rear arm is always behind the body + head, and the front arm is always in front of them.
//
// POSES: idle = both sleeves hang in front, hands low and together at the waist (classic reaper).
//        raised skills = arms spread into a "Y" (near arm up-forward, far arm up-back) so the hood stays visible between them.
//
// HOW THE LEGS ARE HIDDEN: legs are width .01 / transparent / no foot. They only decide how high the waist floats (T + SH, HOVER).
//   Do not change outline / outlineW / thigh.w / shin.w.
// ATTACK = DARK SOUL: skills.js basic: {hitFrom:0, hitTo:0, shot:{p:.5, hand:'B', ...}}  <- shot.p MUST equal C below (.5).
// SETTINGS: FLOAT = bob amount (0 = none)   SMOKE = how much smoke (0 = none, 1 = default, 2 = a lot)
// FALLEN DESCENT (ultimate): while f.descent.ph is ascend / vanish / descend he is a WHITE ANGEL (S._ang = 1: white palette, glowing face, halo, two feathered wings, white plume instead of smoke).
//   At the crash (ph 'recover') he is the black reaper again: black wings fall apart, a BLACK AURA (flames + smoke) burns around him, and f.dkUntil lets it fade out after the move. Wings: wing(). Aura: darkAura().
(() => {
  let nethSmoke = null, nethBillow = null;
  const getSmoke = () => {
    if(!nethSmoke){ nethSmoke = document.createElement('canvas'); nethSmoke.width = nethSmoke.height = 64;
      const c2 = nethSmoke.getContext('2d'), g = c2.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(5,5,6,1)'); g.addColorStop(.45, 'rgba(8,8,9,.55)'); g.addColorStop(1, 'rgba(8,8,9,0)');
      c2.fillStyle = g; c2.fillRect(0, 0, 64, 64); }
    return nethSmoke;
  };
  const getBillowSmoke = () => {
    if(!nethBillow){ nethBillow = document.createElement('canvas'); nethBillow.width = nethBillow.height = 96;
      const c2 = nethBillow.getContext('2d');
      const puffs = [
        [48, 48, 30, 'rgba(4,4,5,.92)', 'rgba(8,8,10,.45)'],
        [34, 42, 22, 'rgba(6,6,8,.82)', 'rgba(12,12,14,.35)'],
        [61, 44, 21, 'rgba(5,5,7,.85)', 'rgba(10,10,12,.38)'],
        [45, 32, 20, 'rgba(10,10,13,.75)', 'rgba(18,18,22,.3)'],
        [52, 60, 22, 'rgba(3,3,4,.88)', 'rgba(8,8,10,.4)'],
        [38, 56, 17, 'rgba(22,22,26,.42)', 'rgba(58,58,64,.12)']
      ];
      puffs.forEach(([px, py, pr, col0, col1]) => {
        const g = c2.createRadialGradient(px, py, pr * .08, px, py, pr);
        g.addColorStop(0, col0); g.addColorStop(.52, col1); g.addColorStop(1, 'rgba(6,6,8,0)');
        c2.fillStyle = g; c2.beginPath(); c2.arc(px, py, pr, 0, 7); c2.fill();
      });
    }
    return nethBillow;
  };
  const FLOAT = 1, SMOKE = 1;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const C = .5;                                    // moment the soul leaves the hands = shot.p in skills.js
  const T = 13, SH = 12.5;                         // invisible thigh + shin (must match body below)
  const HOVER = 23.5;
  const SPAN = 26;
  const YMAX = .985 * (T + SH);

  const legK = (th, Y) => { const a = Math.acos(clamp((Y - T * Math.cos(th)) / SH, -1, 1)); const k = th - a; return k > .05 ? k : th + a; };
  const legs = (tg, Y) => { tg.tN = .04; tg.tF = -.04; Y = Math.min(Y, YMAX); tg.kN = legK(tg.tN, Y); tg.kF = legK(tg.tF, Y); };

  // SOUL THROWS (skills.js basic.combo, picked by A.step): every step throws in its own way. All of them release at C (= shot.p).
  //   0 = quick flick from the REAR hand        1 = FRONT hand, forearm snaps out of the chest (backhand)
  //   2 = both arms flung wide, then thrust together (TWIN souls)        3 = both hands raised high, then slammed down (BIG soul)
  const IDLE_F = [[0,.28],[1,.28]], IDLE_N = [[0,-.3],[1,-.3]], ZERO = [[0,0],[1,0]];
  const ATKS = [
    {aN:[[0,.3],[.14,.05],[.34,-.55],[.46,-.6],[.5,1.45],[.62,1.5],[.82,.95],[1,.3]],
     eN:[[0,.35],[.34,1.4],[.46,1.45],[.5,.1],[.62,.08],[.82,.6],[1,.35]],
     aF:IDLE_F, eF:ZERO,
     lean:[[0,.22],[.34,.06],[.46,.04],[.5,.4],[.62,.44],[.82,.3],[1,.22]], head:[[0,.2],[.34,.3],[.5,.24],[.7,.14],[1,.2]], Y:[[0,23.5],[.4,22.4],[.5,24],[1,23.5]]},
    {aN:IDLE_N, eN:ZERO,
     aF:[[0,.28],[.3,.15],[.46,.1],[.5,1.55],[.64,1.6],[.84,1.0],[1,.28]],
     eF:[[0,0],[.3,1.7],[.46,1.8],[.5,.05],[.64,.04],[.84,.5],[1,0]],
     lean:[[0,.22],[.3,.12],[.46,.1],[.5,.38],[.64,.4],[.84,.3],[1,.22]], head:[[0,.2],[.4,.26],[.5,.2],[.7,.14],[1,.2]], Y:[[0,23.5],[.4,23],[.5,24.2],[1,23.5]]},
    {aN:[[0,-.3],[.3,-1.35],[.46,-1.45],[.5,1.2],[.66,1.3],[.86,.7],[1,-.3]],
     eN:[[0,0],[.3,.5],[.46,.55],[.5,.1],[.66,.1],[.86,.4],[1,0]],
     aF:[[0,.28],[.3,-1.2],[.46,-1.3],[.5,1.15],[.66,1.25],[.86,.65],[1,.28]],
     eF:[[0,0],[.3,.5],[.46,.55],[.5,.1],[.66,.1],[.86,.4],[1,0]],
     lean:[[0,.22],[.3,-.12],[.46,-.16],[.5,.46],[.66,.5],[.86,.3],[1,.22]], head:[[0,.2],[.4,.08],[.5,.28],[.7,.14],[1,.2]], Y:[[0,23.5],[.4,25.5],[.5,23],[1,23.5]]},
    {aN:[[0,-.3],[.42,2.85],[.48,2.9],[.5,1.15],[.7,1.2],[.9,.7],[1,-.3]],
     eN:[[0,0],[.42,.25],[.48,.2],[.5,.12],[.7,.12],[.9,.4],[1,0]],
     aF:[[0,.28],[.42,2.65],[.48,2.7],[.5,1.1],[.7,1.15],[.9,.7],[1,.28]],
     eF:[[0,0],[.42,.25],[.48,.2],[.5,.12],[.7,.12],[.9,.4],[1,0]],
     lean:[[0,.22],[.42,-.34],[.48,-.38],[.5,.62],[.7,.66],[.9,.4],[1,.22]], head:[[0,.2],[.42,-.05],[.5,.34],[.8,.18],[1,.2]], Y:[[0,23.5],[.42,27],[.5,21],[.7,21.5],[1,23.5]]}
  ];

  // BASIC SCYTHE STRING (skills.js basic.near, A.scy 0..3): W = wind-up ends, H = the swing ends (share of the swing). a1 = shaft angle at the end of the wind-up, a2 = at the end of the swing (0 = forward, -PI/2 = up).
  //   w / e = arm pose [aF, eF, aN, eN, lean, head] at the end of the wind-up / of the swing. flat = the blade turns edge-on while it travels. sgn = -1 flips the blade (backhand).
  //   cr = the light crescent drawn behind the blade {rot, dir, rx, ry, ox, oy}.
  const SCYB = [
    {W:.3,  H:.58, a1:-2.9, a2:.25,  flat:1, sgn:1,  w:[-1.25,-.25,-.95,-.2,-.24,-.16], e:[1.5,.15,.8,.1,.5,.3],      cr:{rot:-.1, dir:1,  rx:66, ry:15, ox:8,  oy:4}},   // horizontal slash
    {W:.3,  H:.58, a1:.5,   a2:-2.7, flat:1, sgn:-1, w:[1.2,.1,.6,.1,.3,.2],       e:[-1.1,-.2,-.9,-.2,-.26,-.14],  cr:{rot:-.1, dir:-1, rx:66, ry:15, ox:8,  oy:4}},   // backhand return
    {W:.34, H:.6,  a1:1.35, a2:-1.2, flat:0, sgn:1,  w:[1.35,.2,.9,.15,.45,.3],    e:[-.7,.1,-.3,.1,-.2,-.12],      cr:{rot:.8,  dir:-1, rx:64, ry:20, ox:12, oy:-2}},  // rising diagonal cut
    {W:.5,  H:.7,  a1:-2.25, a2:1.15, flat:0, sgn:1, w:[-2.3,-.2,-1.8,-.2,-.4,-.3], e:[1.35,.1,1.05,.1,.62,.4],     cr:{rot:1.35, dir:1, rx:62, ry:22, ox:16, oy:-14}}   // overhead slam
  ];

  function poly(cx, pts, fill, stroke, lw){
    cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.closePath();
    if(fill){ cx.fillStyle = fill; cx.fill(); }
    if(stroke){ cx.strokeStyle = stroke; cx.lineWidth = lw || 1; cx.lineJoin = 'round'; cx.stroke(); }
  }

  let EDGE = 'rgba(150,150,156,.4)', INK = 'rgba(2,2,3,.92)', FOLD = 'rgba(140,140,146,.26)', DEEP = 'rgba(0,0,0,.6)', RIB0 = '28,28,32', RIB1 = '40,40,45';
  // setPal(1) = the white ANGEL palette (Fallen Descent), setPal(0) = the black reaper. Called at the start of behind() / torso() / front() so two Nethros in one match cannot mix them up.
  const setPal = a => { if(a){ EDGE = 'rgba(255,232,150,.9)'; INK = 'rgba(118,132,172,.85)'; FOLD = 'rgba(150,165,205,.45)'; DEEP = 'rgba(135,150,190,.5)'; RIB0 = '255,255,255'; RIB1 = '236,241,250'; }
                        else { EDGE = 'rgba(150,150,156,.4)'; INK = 'rgba(2,2,3,.92)'; FOLD = 'rgba(140,140,146,.26)'; DEEP = 'rgba(0,0,0,.6)'; RIB0 = '28,28,32'; RIB1 = '40,40,45'; } };

  // ---- ANGEL WINGS (Fallen Descent) ----
  // One wing = a bowed bone from the shoulder (bx, by) out along angle `an` for `len` px, hung with two rows of feathers on the side `sd` (+1 / -1). u = how far it is unfurled (0..1), pal = colours.
  // fray (0..1) = the wing is falling apart (black, ragged: some feathers are shorter / missing). Drawn from behind().
  function wing(cx, bx, by, an, len, sd, u, t, ph, pal, fray){
    const L = len * (.22 + .78 * u), N = 9;
    cx.save(); cx.translate(bx, by); cx.rotate(an); cx.scale(1, sd); cx.lineJoin = 'round'; cx.lineCap = 'round';
    for(let row = 0; row < 2; row++){
      for(let i = N - 1; i >= 0; i--){
        const sp = (i + .5) / N, bow = -.4 * L * sp * (1 - sp), px = L * (.05 + .9 * sp), py = bow;
        const miss = fray > 0 && ((i * 7 + row * 3) % 5) / 5 < fray * .9;
        const phi = (1.28 - 1.16 * Math.pow(sp, .8)) + Math.sin(t * 2.3 + i * .55 + ph) * (.035 + .05 * (1 - u)) + (row ? .06 : 0) + fray * .35 * sp;
        const ln = L * (row ? .3 : .52) * (.5 + .5 * Math.sin(Math.PI * Math.min(1, sp * .85 + .13))) * (miss ? .45 : 1) * (1 - fray * .25 * (i % 3) / 2), w = L * (row ? .07 : .085);
        if(ln < 2) continue;
        cx.save(); cx.translate(px, py); cx.rotate(phi);
        cx.beginPath(); cx.moveTo(0, -w * .5); cx.quadraticCurveTo(ln * .62, -w * 1.05, ln, 0); cx.quadraticCurveTo(ln * .62, w * 1.05, 0, w * .5); cx.closePath();
        const g = cx.createLinearGradient(0, 0, ln, 0); g.addColorStop(0, pal.a); g.addColorStop(1, pal.b);
        cx.fillStyle = g; cx.fill(); cx.strokeStyle = pal.edge; cx.lineWidth = .7; cx.stroke();
        cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(ln * .9, 0); cx.strokeStyle = pal.quill; cx.lineWidth = .5; cx.stroke();
        cx.restore();
      }
    }
    // leading edge (the bone) + shoulder bulge
    cx.beginPath(); cx.moveTo(0, 0); cx.quadraticCurveTo(L * .5, -L * .2, L, 0);
    cx.strokeStyle = pal.edge; cx.lineWidth = 3.4; cx.stroke(); cx.strokeStyle = pal.a; cx.lineWidth = 2; cx.stroke();
    cx.beginPath(); cx.ellipse(L * .05, 0, L * .12, L * .075, 0, 0, 7); cx.fillStyle = pal.a; cx.fill(); cx.strokeStyle = pal.edge; cx.lineWidth = .7; cx.stroke();
    cx.restore();
  }
  const WING_WHITE = {a:'#ffffff', b:'#d6dfef', edge:'rgba(135,150,190,.8)', quill:'rgba(150,165,205,.6)'};
  const WING_BLACK = {a:'#2b2b31', b:'#050506', edge:'rgba(170,170,184,.6)', quill:'rgba(120,120,134,.5)'};

  // ---- BLACK AURA (after the crash): black flames + smoke rising off the reaper. k = strength 1..0 ----
  function darkAura(cx, px, py, t, k){
    if(k <= .01) return;
    const spr = getSmoke();
    const g = cx.createRadialGradient(px, py - 14, 3, px, py - 14, 62); g.addColorStop(0, 'rgba(0,0,0,' + (.6 * k) + ')'); g.addColorStop(.5, 'rgba(8,8,12,' + (.34 * k) + ')'); g.addColorStop(.85, 'rgba(120,105,170,' + (.16 * k) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g; cx.fillRect(px - 70, py - 80, 140, 140);
    for(let i = 0; i < 13; i++){
      const bx = px + (i - 6) * 3.3 + Math.sin(t * 3 + i) * 1.2, by = py + 8 - (i % 3) * 2, fl = .5 + .5 * Math.sin(t * 9 + i * 1.7), h = (16 + 22 * fl + (i % 4) * 4) * k * (1 - Math.abs(i - 6) / 11), w = 2.8 + (i % 3) * .8, sw = Math.sin(t * 5 + i * 2.1) * 3;
      if(h < 2) continue;
      cx.beginPath(); cx.moveTo(bx - w, by); cx.quadraticCurveTo(bx - w * 1.3 + sw * .4, by - h * .5, bx + sw, by - h); cx.quadraticCurveTo(bx + w * 1.3 + sw * .4, by - h * .5, bx + w, by); cx.closePath();
      cx.fillStyle = 'rgba(3,3,5,' + (.92 * k) + ')'; cx.fill(); cx.strokeStyle = 'rgba(160,150,205,' + (.35 * k) + ')'; cx.lineWidth = 3.2; cx.stroke(); cx.strokeStyle = 'rgba(215,210,240,' + (.8 * k) + ')'; cx.lineWidth = .9; cx.stroke();   // pale violet rim so the black flames read on dark maps
    }
    for(let i = 0; i < 9; i++){
      const kk = (t * .75 + i / 9) % 1, sz = 9 + kk * 15;
      cx.globalAlpha = Math.min(1, (1 - kk) * .75 * k); cx.drawImage(spr, px + Math.sin(i * 2.3 + t * 1.4) * 12 - sz, py - 4 - kk * 56 - sz, sz * 2, sz * 2);
    }
    cx.globalAlpha = 1;
  }


  function hemPts(bx, by, tips, tr, t, sway, k){
    tips = tips.map(([d, l]) => [d, l * (k || 1.05)]);
    const o = [], X = (dx, len, i) => bx + dx * (.62 - len * .009) - tr * (len / 19) * .9 + Math.sin(t * 1.1 + i * 1.3) * (len / 19) * 1.5 * sway;
    tips.forEach(([dx, len], i) => {
      const x = X(dx, len, i);
      if(i){ const [pd, pl] = tips[i - 1]; o.push([(X(pd, pl, i - 1) + x) / 2 + (i % 2 ? .6 : -.6), by + Math.min(len, pl) * .52 + (i % 3) * .8]); }
      o.push([x, by + len]);
    });
    return o;
  }

  function ribbon(cx, x, y, len, ph, t, tr, a0){
    len = Math.min(len, -2 - y); if(len < 2.5) return;
    const n = 8, Lp = [], Rp = [];
    for(let k = 0; k <= n; k++){
      const f = k / n, cxp = x + Math.sin(ph + t * .8 + f * 3.2) * (.8 + f * 3.4) - tr * f * f * .6, w = 1.5 * (1 - f * .9) + .15;
      Lp.push([cxp - w, y + len * f]); Rp.push([cxp + w, y + len * f]);
    }
    const g = cx.createLinearGradient(0, y, 0, y + len); g.addColorStop(0, 'rgba(' + RIB0 + ',' + a0 + ')'); g.addColorStop(1, 'rgba(' + RIB1 + ',0)');
    poly(cx, Lp.concat(Rp.reverse()), g, null);
  }

  // SLEEVE over one arm (A = {s, el, hand}). Starts AT the shoulder (a small round shoulder cap hides the joint), narrow at the top, flaring to a wide torn cuff.
  function sleeve(cx, A, white, t, tr, c0, c1){
    const s = {x: A.s.x, y: A.s.y + 1.5}, e = A.el, h = A.hand, d1 =
       Math.hypot(e.x - s.x, e.y - s.y) || 1, d2 = Math.hypot(h.x - e.x, h.y - e.y) || 1;
    const vx = (e.x - s.x) / d1, vy = (e.y - s.y) / d1, ux = (h.x - e.x) / d2, uy = (h.y - e.y) / d2;
    const wr = {x: h.x - ux * 3, y: h.y - uy * 3}, n1 = [-vy, vx], n2 = [-uy, ux];
    let nm = [n1[0] + n2[0], n1[1] + n2[1]]; const nl = Math.hypot(nm[0], nm[1]) || 1; nm = [nm[0] / nl, nm[1] / nl];
    const w0 = 3, w1 = 3.8, w2 = 6.4;
    const L = [[s.x + n1[0] * w0, s.y + n1[1] * w0], [e.x + nm[0] * w1, e.y + nm[1] * w1], [wr.x + n2[0] * w2, wr.y + n2[1] * w2]];
    const R = [[s.x - n1[0] * w0, s.y - n1[1] * w0], [e.x - nm[0] * w1, e.y - nm[1] * w1], [wr.x - n2[0] * w2, wr.y - n2[1] * w2]];
const cuff = [], ln = [3, 13, 4, 11, 3];
    ln.forEach((len, i) => {
      const k = i / 4, x = L[2][0] + (R[2][0] - L[2][0]) * k, y = L[2][1] + (R[2][1] - L[2][1]) * k, sw = Math.sin(t * 1.3 + i * 1.7) * .6;
      cuff.push([x + ux * len * .5 + sw - tr * .04 * len, y + uy * len * .5 + len * .8]);
    });
    const pts = [[s.x - vx * 2, s.y - vy * 2]].concat(L, cuff, R.reverse());
    let fill = '#fff';
    if(!white){ fill = cx.createLinearGradient(s.x, s.y, wr.x, wr.y); fill.addColorStop(0, c0); fill.addColorStop(1, c1); }
    poly(cx, pts, fill, white ? null : INK, .6);
    // shoulder cap
    if(white) return;
       cx.lineCap = 'round';
    cx.strokeStyle = DEEP; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(lerp(s.x, wr.x, .25), lerp(s.y, wr.y, .25)); cx.lineTo(wr.x, wr.y); cx.stroke();
    cx.strokeStyle = EDGE; cx.lineWidth = .5; cx.beginPath(); L.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke();
    cx.strokeStyle = FOLD; cx.lineWidth = .5; cx.beginPath(); cx.moveTo(e.x + nm[0] * 1.8, e.y + nm[1] * 1.8); cx.lineTo(wr.x + n2[0] * 3.4, wr.y + n2[1] * 3.4); cx.stroke();
  }

  // SKELETAL hand: small bony palm + 4 long thin crooked fingers (3 phalanges, knuckles) + short thumb. Rare slow twitch.
  

  // one whole arm = sleeve + hand
  // ROOT_K: the skeleton's shoulder sits up at the neck, right under the hood's face. The sleeve ROOT is moved this fraction of the way
  // down the torso (0 = neck, 1 = waist) so the arms come out of the middle of the robe and not out of the face. The elbow follows
  // half as far; the hand stays exactly where the pose puts it (so the dark soul still leaves the drawn hands).
  const ROOT_K = .3;   // sleeve starts a little below the neck, tucked under the capelet (0 = neck)
  const arm = (cx, A, white, t, tr, near, S) => {
    const s = {x:A.s.x + (S.pel.x - A.s.x) * ROOT_K, y:A.s.y + (S.pel.y - A.s.y) * ROOT_K}, h = A.hand;
    // elbow exactly on the shoulder->hand line = perfectly straight sleeve
    A = {s, el:{x:(s.x + h.x) / 2, y:(s.y + h.y) / 2}, hand:h};
    if(S._ang) sleeve(cx, A, white, t, tr, '#ffffff', near ? '#dde4f2' : '#d2dbed'); else sleeve(cx, A, white, t, tr, near ? '#2e2e32' : '#242427', near ? '#161618' : '#121214');
  };

  // ---- THE SCYTHE: he always carries one. In the hand (idle / run / REAPING RIP) or floating behind his back while he casts something else (souls, ritual, summon, dive). ----
  const eas = k => k * k * (3 - 2 * k);
  const SC_W = .34, SC_H = .5;                      // REAPING RIP phases (share of the cast): wind-up ends at SC_W, the sweep ends at SC_H (hit window is in skills.js: p .4 - .5)
  // x, y = the point the shaft is gripped at, phi = shaft angle (0 = forward, -PI/2 = up), bk = blade side / squash (1 = blade on the front side, -1 = flipped, ~0 = edge-on = "flat")
  const drawScythe = (cx, x, y, phi, bk, o) => {   // slim reaper's scythe: thin dark shaft, a long narrow blade that tapers to a needle point, a bright cutting edge, a tattered rag at the collar
    o = o || {};
    const white = !!o.white, al = o.alpha == null ? 1 : o.alpha, tt = Date.now() / 1000;
    cx.save(); cx.globalAlpha *= al; cx.translate(x, y); cx.rotate(phi);
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    cx.strokeStyle = white ? '#fff' : '#050507'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(-22, 0); cx.lineTo(60, 0); cx.stroke();            // shaft outline
    cx.strokeStyle = white ? '#fff' : '#1f1f25'; cx.lineWidth = 1.7; cx.beginPath(); cx.moveTo(-22, 0); cx.lineTo(60, 0); cx.stroke();          // shaft (thin)
    cx.strokeStyle = white ? '#fff' : 'rgba(140,140,152,.45)'; cx.lineWidth = .5; cx.beginPath(); cx.moveTo(-20, -.5); cx.lineTo(58, -.5); cx.stroke();
    cx.fillStyle = white ? '#fff' : '#8a8a96'; cx.beginPath(); cx.moveTo(-22, 0); cx.lineTo(-29, -1); cx.lineTo(-29, 1); cx.closePath(); cx.fill();   // butt spike
    cx.fillStyle = white ? '#fff' : '#050507'; cx.beginPath(); cx.moveTo(60, -1.4); cx.lineTo(70, 0); cx.lineTo(60, 1.4); cx.closePath(); cx.fill();   // finial spike above the blade
    cx.strokeStyle = white ? '#fff' : '#0a0a0d'; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(52, 0); cx.lineTo(52, 0); cx.stroke();
    if(!white){   // tattered rag tied under the blade, flutters
      const fw = Math.sin(tt * 5 + x * .05) * 3;
      cx.fillStyle = 'rgba(8,8,10,.92)'; cx.beginPath(); cx.moveTo(48, 0); cx.quadraticCurveTo(40, 4 + fw * .3, 30 + fw, 8 + fw * .5); cx.lineTo(34 + fw, 4); cx.lineTo(26 + fw * 1.3, 5 + fw * .4); cx.quadraticCurveTo(38, -1, 48, 0); cx.fill();
    }
    cx.save(); cx.translate(56, 0); cx.scale(1, bk);                                                                                             // the blade hangs off the top of the shaft
    if(!white){ cx.shadowColor = 'rgba(170,170,200,.4)'; cx.shadowBlur = o.glow === 0 ? 0 : 4; }
    const g = cx.createLinearGradient(0, 0, 0, 48); g.addColorStop(0, white ? '#fff' : '#16161b'); g.addColorStop(.5, white ? '#fff' : '#5c5c68'); g.addColorStop(1, white ? '#fff' : '#d4d4de');
    cx.beginPath(); cx.moveTo(2, -1.6); cx.bezierCurveTo(24, -2, 34, 18, 6, 50); cx.bezierCurveTo(21, 26, 16, 7, 0, 3.4); cx.closePath();
    cx.fillStyle = g; cx.fill(); cx.shadowBlur = 0; cx.strokeStyle = white ? '#fff' : '#050507'; cx.lineWidth = 1; cx.stroke();
    cx.strokeStyle = white ? '#fff' : 'rgba(246,246,255,.95)'; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(3, -1.4); cx.bezierCurveTo(24, -1.8, 33, 17, 7, 49); cx.stroke();   // bright cutting edge
    cx.fillStyle = white ? '#fff' : '#2a2a31'; cx.fillRect(-2.5, -2.6, 4, 6);                                                                    // small socket where blade meets shaft
    cx.restore(); cx.restore();
  };
  // Where the scythe is this frame (smoothly moves between "in the hand" and "behind his back"). Called once per frame from behind(); front() draws it when it is in the hand.
  const scythePose = (f, S, t) => {
    const A = f.A || {}, atk = f.atk > 0 && A.time, p = atk ? clamp(1 - f.atk / A.time, 0, 1) : -1, sb = atk && A.scy != null ? SCYB[A.scy] : null, slash = atk && (A.skill === 'reapslash' || !!sb);
    const sW = sb ? sb.W : SC_W, sH = sb ? sb.H : SC_H, a1 = sb ? sb.a1 : -2.9, a2 = sb ? sb.a2 : .25, flat = sb ? sb.flat : 1, sg = sb ? sb.sgn : 1;
    const up = !!(atk && (A.skill === 'damned' || A.skill === 'ritual' || A.skill === 'gravebound')), stow = !!(atk && !slash && !up), dt = clamp(t - (f._scT == null ? t : f._scT), 0, .05); f._scT = t;
    f._sy = clamp((f._sy == null ? 1 : f._sy) + ((stow ? 0 : 1) - (f._sy == null ? 1 : f._sy)) * Math.min(1, dt * 9), 0, 1);
    const run = clamp(Math.abs(f.vx || 0) / 220, 0, 1), hand = S.aF.hand;
    let phi = lerp(-1.4, -1.95, run) + Math.sin(t * 1.3) * .025, bk = 1, trail = 0;
    if(up) phi = -1.57 + Math.sin(t * 2.2) * .06;   // arms raised (Rise of the Damned etc.): the scythe stands upright in the hand
    if(slash){
      if(p < sW){ const k = eas(p / sW); phi = lerp(-1.4, a1, k); bk = sg; }
      else if(p < sH){ const k = eas((p - sW) / (sH - sW)); phi = lerp(a1, a2, k); bk = sg * (1 - (flat ? .85 : .25) * Math.sin(k * Math.PI)); trail = k; }   // the blade turns edge-on while it travels = a flat, horizontal sweep
      else { const k = eas(clamp((p - sH) / (1 - sH), 0, 1)); phi = lerp(a2, -1.4, k); bk = lerp(sg, 1, k); }
    }
    const s = f._sy, bx = S.sh.x - 5, by = S.sh.y + 9;
    return {x:lerp(bx, hand.x, s), y:lerp(by, hand.y, s), phi:lerp(-2.2, phi, s), bk:lerp(-1, bk, s), layer:s > .5 ? 'front' : 'back', p, slash, trail, hx:hand.x, hy:hand.y, s, sb, W:sW, H:sH, dir:Math.sign(a2 - a1) || 1};
  };

  Characters.art('nethros', {
    // shN / shF = shoulder offsets (near / far). Moved in from 4.8 / -5.6 so the arms come out of the capelet, not out past it.
    body: {head:{r:5.6}, torso:{len:19, w:11}, uArm:{len:12.5, w:.01}, fArm:{len:12.5, w:.01}, hand:{r:.01},
           thigh:{len:T, w:.01}, shin:{len:SH, w:.01}, foot:{len:1, w:.01},
           headSink:3, shN:4.2, shF:-5, belt:.1, noRings:true, outline:'rgba(0,0,0,0)', outlineW:0},
    colors: {shirt:'#0c0c0e', limb:'#1c1c1f', far:'#121214', head:'#050506', dark:'#050506', hand:'rgba(0,0,0,0)', legs:'rgba(0,0,0,0)', legsFar:'rgba(0,0,0,0)'},

    foot(){},
    farFront: () => false,                                          // the rear arm is ALWAYS behind the body (drawn in torso(), before the robe)

    spring(p, A){
      if(A.skill === 'fallendescent') return {k:380, d:26};
      if(A.scy != null){ const q = SCYB[A.scy]; return p < q.W ? {k:130, d:15} : p < q.H + .04 ? {k:620, d:36} : {k:150, d:17}; }
      if(A.skill === 'reapslash') return p < SC_W ? {k:130, d:15} : p < SC_H + .04 ? {k:620, d:36} : {k:150, d:17};
      if(A.skill === 'damned') return {k:160, d:18};
      if(A.skill === 'ritual') return {k:120, d:15};
      if(A.skill === 'gravebound') return p < (A.at || .5) ? {k:100, d:13} : {k:420, d:30};
      if(p < C - .08) return {k:90, d:11};
      if(p < C + .1) return {k:450, d:32};
      return {k:150, d:17};
    },

    attack(tg, p, A, K){
      if(A.scy != null){   // BASIC SCYTHE STRING: wind-up pose -> swing pose -> back to rest (arms follow SCYB)
        const q = SCYB[A.scy], R = [.28, 0, -.3, 0, 0, 0], set = (a, b, k) => { tg.aF = lerp(a[0], b[0], k); tg.eF = lerp(a[1], b[1], k); tg.aN = lerp(a[2], b[2], k); tg.eN = lerp(a[3], b[3], k); tg.lean = lerp(a[4], b[4], k); tg.head = lerp(a[5], b[5], k); };
        if(p < q.W){ const k = eas(p / q.W); set(R, q.w, k); legs(tg, HOVER + k * 1.2); }
        else if(p < q.H){ const k = eas((p - q.W) / (q.H - q.W)); set(q.w, q.e, k); legs(tg, HOVER + 1.2 - 3 * k); }
        else { const k = eas(clamp((p - q.H) / (1 - q.H), 0, 1)); set(q.e, R, k); legs(tg, HOVER - 1.8 + k * 1.8); }
        return;
      }
      if(A.skill === 'reapslash'){   // REAPING RIP: both arms haul the scythe back, then sweep it across, then it settles
        if(p < SC_W){ const k = eas(p / SC_W); tg.aF = lerp(.28, -1.25, k); tg.eF = lerp(0, -.25, k); tg.aN = lerp(-.3, -.95, k); tg.eN = lerp(0, -.2, k); tg.lean = lerp(0, -.24, k); tg.head = lerp(0, -.16, k); legs(tg, HOVER + k * 1.2); }
        else if(p < SC_H){ const k = eas((p - SC_W) / (SC_H - SC_W)); tg.aF = lerp(-1.25, 1.5, k); tg.eF = lerp(-.25, .15, k); tg.aN = lerp(-.95, .8, k); tg.eN = lerp(-.2, .1, k); tg.lean = lerp(-.24, .5, k); tg.head = lerp(-.16, .3, k); legs(tg, HOVER + 1.2 - 3 * k); }
        else { const k = eas(clamp((p - SC_H) / (1 - SC_H), 0, 1)); tg.aF = lerp(1.5, .28, k); tg.eF = lerp(.15, 0, k); tg.aN = lerp(.8, -.3, k); tg.eN = lerp(.1, 0, k); tg.lean = lerp(.5, 0, k); tg.head = lerp(.3, 0, k); legs(tg, HOVER - 1.8 + k * 1.8); }
        return;
      }
      if(A.skill === 'damned'){   // RISE OF THE DAMNED: arms spread into a Y, hood stays visible between them
        const w = Math.sin(Date.now() / 1000 * 4);
        tg.aN = 2.45 + w * .06; tg.eN = .45; tg.aF = -2.35 - w * .06; tg.eF = -.45; tg.lean = -.14; tg.head = -.25;
        legs(tg, HOVER + 3);
        return;
      }
      if(A.skill === 'fallendescent'){   // launch: arms thrown up and open (the wings unfurl) -> sky -> FALL: arms spread wide like an angel -> LAND: a crouch that slowly rises (the black reaper)
        const f0 = A.f0 || .22, f1 = A.f1 || .42, f2 = A.f2 || .64;
        if(p < f0){
          const k = clamp(p / f0, 0, 1);
          tg.aN = lerp(.6, 2.5, k); tg.eN = .1; tg.aF = lerp(-.6, -2.4, k); tg.eF = -.1; tg.lean = -.12; tg.head = -.3; legs(tg, HOVER + 4);
        } else if(p < f1){
          tg.aN = 2.3; tg.eN = .1; tg.aF = -2.2; tg.eF = -.1; tg.lean = -.1; tg.head = -.25; legs(tg, HOVER + 3);
        } else if(p < f2){
          tg.aN = 1.85; tg.eN = .05; tg.aF = -1.85; tg.eF = -.05; tg.lean = .22; tg.head = .08; legs(tg, HOVER - 3);
        } else {
          const rec = clamp((p - f2) / (1 - f2), 0, 1);
          tg.aN = lerp(1.1, .45, rec); tg.eN = lerp(.95, .5, rec); tg.aF = lerp(.7, .2, rec); tg.eF = lerp(.9, .6, rec);
          tg.lean = lerp(.55, .2, rec); tg.head = lerp(.45, .1, rec); legs(tg, HOVER - 8 + rec * 8);
        }
        return;
      }
      if(A.skill === 'ritual'){   // DREAD RITUAL: arms raised and spread (Y), slow sway
        const w = Math.sin(Date.now() / 1000 * 2.2);
        tg.aN = 2.2 + w * .1; tg.eN = .3; tg.aF = -2.1 - w * .1; tg.eF = -.3; tg.lean = -.1; tg.head = -.2;
        legs(tg, HOVER + 2 + w * 1.2);
        return;
      }
      if(A.skill === 'gravebound'){   // GRAVEBOUND HANDS: Y raise, then both sweep down and forward
        const up = p < (A.at || .5) - .04, w = Math.sin(Date.now() / 1000 * 3);
        if(up){ tg.aN = 2.5 + w * .08; tg.eN = .25; tg.aF = -2.3 - w * .08; tg.eF = -.25; tg.lean = -.18; tg.head = -.3; }
        else  { tg.aN = .85; tg.eN = .15; tg.aF = .55; tg.eF = .1; tg.lean = .32; tg.head = .25; }
        legs(tg, HOVER + (up ? 3 : 0));
        return;
      }
      const AT = ATKS[clamp(A.step || 0, 0, ATKS.length - 1)];   // each soul throw has its own arms
      ['aN', 'eN', 'aF', 'eF', 'lean', 'head'].forEach(j => tg[j] = K(p, AT[j]));
      legs(tg, K(p, AT.Y));
    },

    // Idle: almost motionless, both sleeves hang in front, forearms folded so the hands rest low near the waist. Running: arms trail behind.
    pose(tg, f, t, run, K){
      const idle = 1 - run, b = Math.sin(t * 1.3), b2 = Math.sin(t * 1.3 - .9), b3 = Math.sin(t * 1.0 + 1.4);
       tg.aF = idle * (.28 + b2 * .01) + run * -.4;   tg.eF = 0;   // FRONT arm: straight, hangs in front of the robe
      tg.aN = idle * (-.3 - b3 * .01) + run * -1.0;  tg.eN = 0;   // REAR arm: straight, hangs behind the robe
      legs(tg, HOVER + b * .9 * FLOAT);
    },

    behind(cx, f, t, S, P){
      const white = f.flash > 0;
      const px = S.pel.x, py = S.pel.y, trail = clamp(f.vx * f.face * .05, -6, 12);
      const span = SPAN + clamp(-(f.vy || 0) * .012, -5, 5);
      S._trail = trail;
      const D = f.descent, ph = D ? D.ph : '', ANG = ph === 'ascend' || ph === 'vanish' || ph === 'descend';
      const rec = ph === 'recover' ? clamp((D.t - (D.T_up + D.T_van + D.T_down)) / D.T_rec, 0, 1) : -1;
      const lk = rec >= 0 ? 1 - rec * .45 : (f.dkUntil && !D ? clamp((f.dkUntil - G.t) / 1.6, 0, 1) * .55 : 0);   // black aura strength
      S._ang = ANG ? 1 : 0; setPal(ANG);
      const SCY = scythePose(f, S, t); f._sc = SCY;
      if(!ANG && SCY.layer === 'back') drawScythe(cx, SCY.x, SCY.y, SCY.phi, SCY.bk, {white, alpha:.55 + .45 * SCY.s});

      if(f.gr){
        for(let i = 0; i < 7; i++){
          const ph = t * .6 + i * 1.9, a = (.15 - i * .016) * Math.min(1, SMOKE + .2);
          cx.fillStyle = 'rgba(6,6,8,' + a + ')';
          cx.beginPath(); cx.ellipse(-2 - i * 4.6 - trail * (.4 + i * .12) + Math.sin(ph) * 2.5, -1.4 + Math.cos(ph) * .5, 7.5 - i * .5, 1.7, 0, 0, 7); cx.fill();
          if(i % 2 === 0){ cx.fillStyle = 'rgba(70,70,76,' + a * .3 + ')'; cx.beginPath(); cx.ellipse(-4 - i * 4.4 - trail * (.4 + i * .12) + Math.sin(ph) * 2.5, -2.1, 5, 1.2, 0, 0, 7); cx.fill(); }
        }
      }

      const drawWings = () => {   // ANGEL: golden-white glow + two white wings (flying: drawn outside the floor clip). After the crash: the BLACK wings falling apart (inside the clip, they cannot sink into the floor)
        if(ANG){
          const ag = cx.createRadialGradient(S.sh.x - 5, S.sh.y + 6, 4, S.sh.x - 5, S.sh.y + 6, 96);
          ag.addColorStop(0, 'rgba(255,250,225,.85)'); ag.addColorStop(.45, 'rgba(255,238,170,.32)'); ag.addColorStop(1, 'rgba(255,238,170,0)');
          cx.fillStyle = ag; cx.beginPath(); cx.arc(S.sh.x - 5, S.sh.y + 6, 96, 0, 7); cx.fill();
        }
        const un = ANG ? (ph === 'ascend' ? clamp(D.t / (D.T_up * .75), 0, 1) : 1) : 1, fr = ANG ? 0 : rec, al = ANG ? 1 : Math.max(0, 1 - rec * 1.15);
        if(al <= .02) return;
        const fl = ANG ? Math.sin(t * (ph === 'ascend' ? 12 : 3.2)) * (ph === 'ascend' ? .16 : .05) : 0, drop = ANG ? 0 : rec * .9, pal = ANG ? WING_WHITE : WING_BLACK;
        cx.save(); cx.globalAlpha = al;
        wing(cx, S.sh.x - 3, S.sh.y + 3, -2.45 + fl + drop, 78, -1, un, t, 0, pal, fr);     // back wing: up and back, the big one
        wing(cx, S.sh.x + 1, S.sh.y + 3, -.8 - fl * .8 - drop, 62, 1, un, t, 2, pal, fr);    // front wing: up and forward
        cx.restore();
      };
      if(ANG) drawWings();

      cx.save(); cx.beginPath(); cx.rect(-400, -800, 800, 800.5); cx.clip();

      if(!ANG){
        const au = cx.createRadialGradient(px - 1, py - 14, 4, px - 1, py - 14, 36);
        au.addColorStop(0, 'rgba(0,0,0,.16)'); au.addColorStop(1, 'rgba(0,0,0,0)');
        cx.fillStyle = au; cx.fillRect(px - 42, py - 54, 84, 84);
      }
      if(!ANG && rec >= 0) drawWings();
      if(lk > 0) darkAura(cx, px, py, t, lk);   // BLACK AURA (the reaper after the crash, fading out afterwards)

      if(SMOKE > 0 && !ANG){
        const g = cx.createLinearGradient(0, py, 0, py + span);
        g.addColorStop(0, 'rgba(4,4,5,.98)'); g.addColorStop(.6, 'rgba(6,6,8,.8)'); g.addColorStop(1, 'rgba(6,6,8,.4)');
        const sw = Math.sin(t * 1.2) * 1.2;
        cx.beginPath(); cx.moveTo(px - 5.5, py - 5);
        cx.quadraticCurveTo(px - 7 - trail * .15, py + span * .42, px - 4.2 - trail * .8 + sw, py + span * .97);
        cx.lineTo(px + 3.6 - trail * .8 + sw, py + span * .97);
        cx.quadraticCurveTo(px + 6.4 - trail * .15, py + span * .42, px + 5.5, py - 5);
        cx.closePath(); cx.fillStyle = g; cx.fill();
        const N = Math.round(28 * SMOKE);
        for(let i = 0; i < N; i++){
          const k = (t * (.34 + (i % 3) * .06) + i / N) % 1, wob = Math.sin(t * 1.0 + i * 2.1);
          const r = (4.4 + Math.sin(Math.PI * k) * 3.2 - k * 1.4) * (.8 + (i % 4) * .1), x = px + wob * (2 + k * 5.5) - trail * k * k * .9 - k * 1.5, y = Math.min(py - 2 + k * (span + 2), -r - .5), a = Math.min(.9, (1 - k * .8) * .85);
          cx.fillStyle = 'rgba(8,8,10,' + a + ')'; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
          cx.strokeStyle = 'rgba(115,115,121,' + a * .5 + ')'; cx.lineWidth = .8; cx.beginPath(); cx.arc(x, y, r, .6 + wob, 2.6 + wob); cx.stroke();
          if(i % 3 === 0){ cx.fillStyle = 'rgba(52,52,58,' + a * .32 + ')'; cx.beginPath(); cx.arc(x + 1, y - 1, r * .62, 0, 7); cx.fill(); }
        }
        cx.lineCap = 'round';
        for(let i = 0; i < 4; i++){
          const k = (t * .4 + i / 4) % 1, x = px + Math.sin(t * 1.0 + i * 1.6) * (3 + k * 5) - trail * k * k * .9, y = py + 2 + k * span * .9, a = (1 - k) * .6;
          cx.strokeStyle = 'rgba(88,88,94,' + a + ')'; cx.lineWidth = 1; cx.beginPath(); cx.arc(x, y, 2.5 + k * 3, t * 2.6 + i, t * 2.6 + i + 2); cx.stroke();
        }
      }

      if(ANG){   // white plume instead of the black smoke: his lower body is light
        const sp = Math.max(8, Math.min(SPAN + 4, -py - 2));
        const pg = cx.createLinearGradient(0, py - 4, 0, py + sp); pg.addColorStop(0, 'rgba(255,255,255,.95)'); pg.addColorStop(.6, 'rgba(245,248,255,.6)'); pg.addColorStop(1, 'rgba(245,248,255,0)');
        cx.beginPath(); cx.moveTo(px - 6, py - 5); cx.quadraticCurveTo(px - 8 - trail * .15, py + sp * .45, px - 3 - trail * .8, py + sp); cx.lineTo(px + 3 - trail * .8, py + sp); cx.quadraticCurveTo(px + 7 - trail * .15, py + sp * .45, px + 6, py - 5); cx.closePath(); cx.fillStyle = pg; cx.fill();
        for(let i = 0; i < 12; i++){ const kk = (t * (.5 + (i % 3) * .1) + i / 12) % 1, r = 3 + Math.sin(Math.PI * kk) * 3.2; cx.fillStyle = 'rgba(255,255,255,' + (.7 * (1 - kk)) + ')'; cx.beginPath(); cx.arc(px + Math.sin(t * 2 + i * 2.1) * (2 + kk * 5) - trail * kk * kk, Math.min(py + kk * sp, -r - .5), r, 0, 7); cx.fill(); }
      }
      for(let i = 0; i < 14; i++){
        const k = (t * (.1 + (i % 4) * .025) + i * .137) % 1, x = px + Math.sin(i * 12.9 + t * .35) * (13 + (i % 5) * 3) - trail * k, y = py - 52 + k * 78;
        cx.fillStyle = 'rgba(' + (ANG ? '255,236,170' : '170,170,176') + ',' + (.5 * Math.sin(Math.PI * k)) + ')'; cx.fillRect(x, y, 1 + (i % 3) * .3, 1 + (i % 3) * .3);
      }

      // BACK CLOAK
      {
        S._farFront = false;
        const sx = S.sh.x, sy = S.sh.y, hx = S.head.x, hy = S.head.y, by = py + 1, F = c => white ? '#fff' : c;
            const hem = hemPts(px - 2, by, [[-18, 20], [-15, 25], [-12, 21], [-9, 26], [-6, 22], [-3, 26], [0, 21], [3, 25], [6, 21], [9, 20]], trail, t, 1.1, 1.7);
        const g = cx.createLinearGradient(0, sy, 0, by + 24), wf = clamp((py - sy) / (by + 24 - sy), .2, .85);
        if(ANG){ g.addColorStop(0, '#ffffff'); g.addColorStop(wf * .55, '#eef2fa'); g.addColorStop(wf, '#dfe6f3'); g.addColorStop(wf + (1 - wf) * .65, 'rgba(228,234,246,.75)'); g.addColorStop(1, 'rgba(228,234,246,0)'); }
        else{ g.addColorStop(0, '#29292d'); g.addColorStop(wf * .55, '#18181b'); g.addColorStop(wf, '#101012'); g.addColorStop(wf + (1 - wf) * .65, 'rgba(10,10,12,.75)'); g.addColorStop(1, 'rgba(10,10,12,0)'); }
        const gi = cx.createLinearGradient(0, sy, 0, by + 24); gi.addColorStop(0, INK); gi.addColorStop(wf, INK); gi.addColorStop(1, 'rgba(2,2,3,0)');
        const back = [[sx + 3, sy - 2.5], [hx - 4, hy + 3], [sx - 10, sy], [px - 10 - trail * .3, py - 6], [px - 12 - trail * .5, by + 6]].concat(hem, [[px + 6, by + 6], [sx + 7, sy + 11]]);
        poly(cx, back, F(g), white ? null : gi, .6);
        if(!white){
          cx.strokeStyle = EDGE; cx.lineWidth = .6; cx.lineCap = 'round'; cx.beginPath(); back.slice(2, 5).forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke();
          for(let i = 0; i < 4; i++){
            const q = hem[1 + i * 2];
            cx.strokeStyle = i % 2 ? DEEP : FOLD; cx.lineWidth = .7;
            cx.beginPath(); cx.moveTo(sx - 6 + i * 2.6, sy + 2); cx.quadraticCurveTo(lerp(sx - 6 + i * 2.6, q[0], .4) - 1.6, lerp(sy, q[1], .5), q[0], q[1] - 3); cx.stroke();
          }
          for(let i = 0; i < hem.length; i += 4) ribbon(cx, hem[i][0], hem[i][1] - 1, 9 + (i % 3) * 3, i * 1.7, t, trail, .28);
        }
      }
      cx.restore();

    },

    // ---- ON TOP. Order: far arm (attacks only) -> HOOD -> near arm -> dark energy ----
    front(cx, f, t, S, P){
      const white = f.flash > 0, tr = S._trail || 0, K = !!S._ang; setPal(K);
      f.handW = {N:{x:f.x + f.face * S.aN.hand.x, y:f.y + S.aN.hand.y}, F:{x:f.x + f.face * S.aF.hand.x, y:f.y + S.aF.hand.y}};

      // 1) (the rear arm is drawn in torso(), behind the robe, in every pose)

      // 2) HOOD
      const h = S.head, ang = Math.atan2(h.x - S.sh.x, -(h.y - S.sh.y)), A = f.A || {};
      const p = f.atk > 0 && A.time ? clamp(1 - f.atk / A.time, 0, 1) : -1;
      cx.save(); cx.translate(h.x, h.y); cx.rotate(ang); cx.scale(.96, .96);
      const hoodPath = () => {
        cx.beginPath(); cx.moveTo(5.2, 9.2);
        cx.bezierCurveTo(9.4, 6.6, 10.8, 1, 9.4, -4.4);
        cx.bezierCurveTo(8.2, -8.6, 3, -12.4, -4.4, -16.5);
        cx.bezierCurveTo(-9, -13, -12.2, -6, -11.6, 1);
        cx.bezierCurveTo(-11.2, 6, -12.4, 10, -11.4, 14.6);
        cx.quadraticCurveTo(-9, 12.4, -7.4, 15.4);
        cx.quadraticCurveTo(-5, 12.6, -3.2, 16);
        cx.quadraticCurveTo(-1, 12.8, .8, 14.6);
        cx.quadraticCurveTo(3.2, 11.6, 5.2, 9.2);
        cx.closePath();
      };
        const facePath = () => {
        cx.beginPath(); cx.moveTo(4.4, -11.6);
        cx.bezierCurveTo(8, -9, 9.2, -3.4, 8.6, 2);
        cx.bezierCurveTo(8.2, 5.6, 7, 8, 5.4, 8.8);
        cx.lineTo(-.4, 9);
        cx.bezierCurveTo(-2, 3, -2.4, -5, -.6, -8.2);
        cx.bezierCurveTo(.6, -10, 2.4, -11, 4.4, -11.6);
        cx.closePath();
      };
      if(white){ hoodPath(); cx.fillStyle = '#fff'; cx.fill(); }
      else {
        cx.fillStyle = 'rgba(0,0,0,.4)'; cx.beginPath(); cx.ellipse(-1.4, 12.2, 9.6, 2.6, 0, 0, 7); cx.fill();
        hoodPath();
        const hg = cx.createLinearGradient(-10, -10, 8, 12); if(K){ hg.addColorStop(0, '#ffffff'); hg.addColorStop(.5, '#f1f4fb'); hg.addColorStop(1, '#d6dfef'); } else{ hg.addColorStop(0, '#1d1d21'); hg.addColorStop(.5, '#0f0f11'); hg.addColorStop(1, '#050506'); }
        cx.fillStyle = hg; cx.fill(); cx.strokeStyle = INK; cx.lineWidth = 1.1; cx.lineJoin = 'round'; cx.stroke(); cx.strokeStyle = K ? 'rgba(255,226,140,.9)' : 'rgba(140,140,146,.34)'; cx.lineWidth = .6; cx.stroke();
        cx.lineCap = 'round';
        cx.strokeStyle = DEEP; cx.lineWidth = .9;
        cx.beginPath(); cx.moveTo(-1.8, -8.6); cx.bezierCurveTo(-7, -5.6, -9, 2, -8, 11.4); cx.stroke();
        cx.beginPath(); cx.moveTo(-4.6, -9.4); cx.bezierCurveTo(-9.2, -5, -10.6, 3, -9.6, 10.6); cx.stroke();
        cx.beginPath(); cx.moveTo(.4, 8.2); cx.bezierCurveTo(-.2, 10.2, -.6, 11.6, -1.2, 13); cx.stroke();
        cx.beginPath(); cx.moveTo(-5.2, 8); cx.bezierCurveTo(-5.4, 10, -5, 11.6, -4.2, 12.8); cx.stroke();
        cx.strokeStyle = FOLD; cx.lineWidth = .6;
        cx.beginPath(); cx.moveTo(-3.4, -9.8); cx.bezierCurveTo(-8, -6.4, -10, -.6, -9.2, 6.4); cx.stroke();
        cx.beginPath(); cx.moveTo(1, -9.8); cx.bezierCurveTo(5.6, -9.2, 8.6, -6.6, 9.4, -3); cx.stroke();
        cx.beginPath(); cx.moveTo(-6.6, 7.6); cx.bezierCurveTo(-6.8, 9.6, -6.4, 11.2, -5.6, 12.2); cx.stroke();
        facePath();
        if(K){ const fg = cx.createRadialGradient(3, -1, 0, 3, -1, 11); fg.addColorStop(0, '#fffef0'); fg.addColorStop(.55, '#ffeeb0'); fg.addColorStop(1, '#f2c45a'); cx.fillStyle = fg; }   // the angel's hood is filled with light, not with the void
        else cx.fillStyle = '#000';
        cx.fill();
        cx.save(); facePath(); cx.clip();
        for(let i = 0; i < 4; i++){
          const x = 3 + Math.sin(t * .45 + i * 1.9) * 3.4, y = -2 + Math.cos(t * .38 + i * 2.6) * 4.6, r = 3.6 + (i % 2) * 1.4;
          const sg = cx.createRadialGradient(x, y, 0, x, y, r); sg.addColorStop(0, 'rgba(30,30,33,.04)');sg.addColorStop(1, 'rgba(30,30,33,0)');
          cx.fillStyle = sg; cx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        cx.restore();
        facePath(); cx.strokeStyle = K ? 'rgba(214,160,60,.85)' : 'rgba(0,0,0,.9)'; cx.lineWidth = 1.2; cx.lineJoin = 'round'; cx.stroke();
        cx.strokeStyle = 'rgba(120,120,126,.34)'; cx.lineWidth = .5; cx.beginPath(); cx.moveTo(4.4, -11.6); cx.bezierCurveTo(8, -9, 9.2, -3.4, 8.6, 2); cx.stroke();
      }
      cx.restore();
      if(K){   // HALO above the hood (follows the head tilt, floats a little)
        const hx = h.x + Math.sin(ang) * 21, hy = h.y - Math.cos(ang) * 21 + Math.sin(t * 3) * .8;
        cx.save(); cx.translate(hx, hy); cx.rotate(ang);
        cx.strokeStyle = 'rgba(255,230,140,.3)'; cx.lineWidth = 5; cx.beginPath(); cx.ellipse(0, 0, 8.6, 2.7, 0, 0, 7); cx.stroke();
        cx.strokeStyle = '#ffe28a'; cx.lineWidth = 1.8; cx.stroke(); cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = .7; cx.stroke();
        cx.restore();
      }
      // 2b) the SCYTHE in his hand (+ afterimages and the flat sweep while he rips)
      const SCY = f._sc;
      if(SCY && !K && SCY.layer === 'front'){
        if(SCY.slash && SCY.trail > 0 && SCY.p < SCY.H) for(let g = 3; g >= 1; g--) drawScythe(cx, SCY.x, SCY.y, SCY.phi - SCY.dir * g * .42 * Math.min(1, SCY.trail * 3), SCY.bk, {alpha:.16 - g * .035, glow:0});
        drawScythe(cx, SCY.x, SCY.y, SCY.phi, SCY.bk, {white});
      }
      // 3) near arm ON TOP of the hood
      arm(cx, S.aF, white, t, tr, true, S);   // FRONT arm = skeleton aF, on top of the body + hood
      if(SCY && SCY.slash && !K && SCY.p > SCY.W - .02 && SCY.p < SCY.H + .2){   // the sweep itself: a wide, flat, tapering crescent at chest height
        const cr = SCY.sb ? SCY.sb.cr : {rot:-.1, dir:1, rx:66, ry:15, ox:8, oy:4}, k = clamp((SCY.p - SCY.W) / (SCY.H - SCY.W), 0, 1), fade = SCY.p < SCY.H ? 1 : 1 - (SCY.p - SCY.H) / .2, lead = Math.PI - k * Math.PI, tail = Math.min(Math.PI, lead + 1.05 + k * .6);
        cx.save(); cx.translate(SCY.hx + cr.ox, SCY.hy + cr.oy); cx.rotate(cr.rot); cx.scale(cr.dir, 1); cx.lineCap = 'round';
        [[8, .16], [5.4, .3], [3.2, .55], [1.5, .95]].forEach(([w, a], j) => { cx.strokeStyle = 'rgba(' + (j > 1 ? '236,236,246' : '176,176,200') + ',' + (a * fade).toFixed(2) + ')'; cx.lineWidth = w; cx.beginPath(); cx.ellipse(0, 0, cr.rx - j * 2, cr.ry - j, 0, lead, tail, false); cx.stroke(); });
        cx.restore();
      }

      if(white) return;

      // 4) DARK ENERGY (both hands only)
      const hs = [S.aN.hand, S.aF.hand];
      if(K){   // angel: golden sparks around the open hands instead of dark energy
        hs.forEach((hd, hi) => { for(let i = 0; i < 4; i++){ const kk = (t * .9 + i / 4 + hi * .35) % 1; cx.fillStyle = 'rgba(255,238,170,' + (.9 * (1 - kk)) + ')'; cx.beginPath(); cx.arc(hd.x + Math.sin(t * 3 + i * 2 + hi) * 3, hd.y + 2 - kk * 12, 1 + (1 - kk) * 1.1, 0, 7); cx.fill(); } });
        return;
      }
      if(f.atk > 0 && A.time && A.skill !== 'ritual' && A.skill !== 'fallendescent' && A.skill !== 'reapslash' && A.scy == null){
        const st = A.step || 0, hu = st === 0 ? [hs[0]] : st === 1 ? [hs[1]] : hs, gs = st === 3 ? 1.5 : 1;   // single-hand throws gather in ONE hand; the last throw gathers a bigger soul
        if(p < C){
          const k = clamp(p / C, 0, 1);
          hu.forEach((hd, hi) => {
            for(let i = 0; i < 9; i++){
              const a = t * 7 + i * .7 + hi * 2, r = ((1 - k) * 20 + 3.5) * gs;
              cx.fillStyle = (i % 2 ? 'rgba(165,165,171,' : 'rgba(14,14,17,') + (.25 + .55 * k) + ')';
              cx.beginPath(); cx.arc(hd.x + Math.cos(a) * r, hd.y + Math.sin(a) * r * .75, 1 + k * 1.1, 0, 7); cx.fill();
            }
            cx.strokeStyle = 'rgba(70,70,76,' + (.4 + .5 * k) + ')'; cx.lineWidth = 1; cx.lineCap = 'round';
            for(let i = 0; i < 3; i++){ const a = t * 5 + i * 2.1 + hi; cx.beginPath(); cx.arc(hd.x, hd.y, 5 + k * 4 + i * 1.5, a, a + 1.3); cx.stroke(); }
            const gl = cx.createRadialGradient(hd.x, hd.y, 1, hd.x, hd.y, 10 + 8 * k);
            gl.addColorStop(0, 'rgba(0,0,0,' + (.5 + .3 * k) + ')'); gl.addColorStop(1, 'rgba(0,0,0,0)');
            cx.fillStyle = gl; cx.beginPath(); cx.arc(hd.x, hd.y, 10 + 8 * k, 0, 7); cx.fill();
            cx.fillStyle = '#010102'; cx.beginPath(); cx.arc(hd.x, hd.y, (1.8 + k * 4.2) * gs, 0, 7); cx.fill();
            cx.strokeStyle = 'rgba(165,165,171,' + (.35 + .45 * k) + ')'; cx.lineWidth = 1; cx.stroke();
          });
        } else if(p < C + .16){
          const k = (p - C) / .16, mx = (hu[0].x + hu[hu.length - 1].x) / 2, my = (hu[0].y + hu[hu.length - 1].y) / 2;
          cx.strokeStyle = 'rgba(170,170,176,' + (.8 * (1 - k)) + ')'; cx.lineWidth = 2 * (1 - k) + .5;
          cx.beginPath(); cx.arc(mx + 4, my, 5 + k * 22, 0, 7); cx.stroke();
          for(let i = 0; i < 7; i++){ const a = i * .9 + .2; cx.fillStyle = (i % 2 ? 'rgba(6,6,8,' : 'rgba(165,165,171,') + (1 - k) + ')'; cx.fillRect(mx + 4 + Math.cos(a) * (6 + k * 20), my + Math.sin(a) * (6 + k * 20), 2.2, 2.2); }
        }
      } else {
        hs.forEach((hd, hi) => {
          for(let i = 0; i < 3; i++){
            const k = (t * .5 + i / 3 + hi * .4) % 1;
            cx.fillStyle = 'rgba(46,46,51,' + (.42 * (1 - k)) + ')';
            cx.beginPath(); cx.arc(hd.x + Math.sin(t * 1.6 + i * 2 + hi) * 2.5, hd.y + 5 - k * 10, 1 + k * 1.2, 0, 7); cx.fill();
          }
        });
      }
    },

    // ---- TORSO: robe, front drape, capelet. Idle far arm is drawn first so it sits behind the robe. ----
    torso(cx, S, B, P, white){
      const a = S.pel, b = S.sh, dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, fx = -uy, fy = ux;
      const pt = (s, w) => [a.x + ux * L * s + fx * w, a.y + uy * L * s + fy * w];
      const Q = (arr, k) => arr.map(q => pt(q[0], q[1] * (k || 1)));
      const tt = Date.now() / 1000, tr = S._trail || 0;
      const line = (p0, p1, bend, col, lw) => {
        cx.strokeStyle = col; cx.lineWidth = lw || .6; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(p0[0], p0[1]);
        cx.quadraticCurveTo((p0[0] + p1[0]) / 2 + bend, (p0[1] + p1[1]) / 2, p1[0], p1[1]); cx.stroke();
      };
      const K = !!S._ang; setPal(K);
      if(!S._farFront) arm(cx, S.aN, white, tt, tr, false, S);   // REAR arm = skeleton aN, behind the robe

      const c0 = pt(-.05, 0), by = a.y + 2, gy0 = b.y, gy1 = a.y + 36, wf = clamp((a.y - gy0) / (gy1 - gy0), .2, .88);
      const fade = (c1, c2, c3) => { const g = cx.createLinearGradient(0, gy0, 0, gy1); g.addColorStop(0, c1); g.addColorStop(wf * .5, c2); g.addColorStop(wf, c3); g.addColorStop(wf + (1 - wf) * .6, c3.replace(/rgb\((.*)\)/, 'rgba($1,.7)')); g.addColorStop(1, c3.replace(/rgb\((.*)\)/, 'rgba($1,0)')); return g; };
      const hem = hemPts(c0[0], by, [[-14, 21], [-11.4, 24], [-8.8, 20], [-6, 24.5], [-3.2, 21], [.6, 25], [3.6, 20.5], [6.6, 24], [9.6, 20.5], [12.4, 23]], tr, tt, .6, 1.6);
      const under = hemPts(c0[0], by, [[-12, 22], [-9.4, 26], [-6.8, 21], [-4, 26], [-1.2, 22], [2.2, 26], [4.8, 21.5], [7.4, 25], [10.2, 22]], tr, tt, .6, 1.6);
      const Sb = pt(1.0, -13), Mb = pt(.5, -6.4), Wb = [c0[0] - 5.2 - tr * .2, a.y + 2], Wf = [c0[0] + 5, a.y + 2], Mf = pt(.5, 6), Sf = pt(1.0, 12), Nf = pt(1.1, 4.6), Nb = pt(1.1, -4.6);
      const robePath = () => {
        cx.beginPath(); cx.moveTo(Nb[0], Nb[1]); cx.lineTo(Sb[0], Sb[1]); cx.quadraticCurveTo(Mb[0], Mb[1], Wb[0], Wb[1]);
        hem.forEach(q => cx.lineTo(q[0], q[1])); cx.lineTo(Wf[0], Wf[1]); cx.quadraticCurveTo(Mf[0], Mf[1], Sf[0], Sf[1]); cx.lineTo(Nf[0], Nf[1]); cx.closePath();
      };
      const drape = [pt(.9, 1.5), pt(.52, 7), [c0[0] + 6.4, a.y + 2]].concat(hemPts(c0[0], by, [[10.5, 19], [8, 23], [5.5, 18.5], [3, 22], [.8, 18.5]], tr, tt, .6, 1.6), [pt(.45, 1.2)]);
      const cape = Q([[1.12,-3],[1.03,-11],[.84,-12.6],[.66,-9.2],[.76,-7.6],[.56,-6.4],[.68,-4.6],[.54,-3.2],[.66,-1.4],[.52,.2],[.66,2],[.54,3.6],[.68,5.2],[.56,6.8],[.72,8.2],[.56,9.8],[.88,10.6],[1.03,9],[1.12,3.2]], 1.08);

      if(white){ poly(cx, under, '#fff'); robePath(); cx.fillStyle = '#fff'; cx.fill(); poly(cx, drape, '#fff'); poly(cx, cape, '#fff'); return; }

      cx.save(); cx.beginPath(); cx.rect(-400, -800, 800, 800.5); cx.clip();

      poly(cx, [[c0[0] - 6, a.y], [c0[0] + 6, a.y]].concat(under.slice().reverse()), (K ? fade('#e4e9f5', '#e4e9f5', 'rgb(232,237,248)') : fade('#0a0a0b', '#0a0a0b', 'rgb(8,8,9)')), null);

const g = K ? fade('#ffffff', '#f3f6fc', 'rgb(236,241,250)') : fade('#1a1a1d', '#0e0e10', 'rgb(10,10,12)');
      robePath(); cx.fillStyle = g; cx.fill();
      const gs = cx.createLinearGradient(0, gy0, 0, gy1); gs.addColorStop(0, INK); gs.addColorStop(wf, INK); gs.addColorStop(1, 'rgba(2,2,3,0)');
      cx.strokeStyle = gs; cx.lineWidth = .7; cx.lineJoin = 'round'; cx.stroke();
      const ge = cx.createLinearGradient(0, gy0, 0, gy1); { const EG = K ? '255,226,140' : '150,150,156'; ge.addColorStop(0, 'rgba(' + EG + ',' + (K ? .9 : .4) + ')'); ge.addColorStop(wf, 'rgba(' + EG + ',' + (K ? .7 : .3) + ')'); ge.addColorStop(1, 'rgba(' + EG + ',0)'); }
      cx.strokeStyle = ge; cx.lineWidth = .55; cx.beginPath(); hem.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke();
      for(let i = 0; i < 6; i++){
        const q = hem[1 + i * 2] || hem[hem.length - 2], w0 = -5.4 + i * 2.2;
        line(pt(.62, w0 * 1.25), [q[0], lerp(a.y + 2, q[1], .55)], (i % 2 ? 1 : -1) * 1.3, i % 2 ? DEEP : FOLD, .7);
      }

      for(let i = 0; i < under.length; i += 2) ribbon(cx, under[i][0], under[i][1] - 1, 10 + (i % 3) * 2.5, i * 1.3 + 2, tt, tr, .35);
      for(let i = 0; i < hem.length; i += 4) ribbon(cx, hem[i][0], hem[i][1] - 1, 8 + (i % 3) * 2, i * 2.1, tt, tr, .28);

      poly(cx, drape, K ? fade('#ffffff', '#f0f4fb', 'rgb(232,238,248)') : fade('#323236', '#232326', 'rgb(20,20,23)'), null);
      cx.strokeStyle = gs; cx.lineWidth = .6; cx.beginPath(); drape.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke();
  
      cx.strokeStyle = ge; cx.lineWidth = .5; cx.beginPath(); drape.slice(2, drape.length - 1).forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke();
      cx.restore();

      const cg = cx.createLinearGradient(b.x, b.y, a.x, a.y + 6); if(K){ cg.addColorStop(0, '#ffffff'); cg.addColorStop(1, '#dfe6f3'); } else{ cg.addColorStop(0, '#2b2b2f'); cg.addColorStop(1, '#151517'); }
      poly(cx, cape, cg, INK, .7);
      cx.strokeStyle = K ? 'rgba(255,226,140,.95)' : EDGE; cx.lineWidth = .6; cx.lineCap = 'round';
      [[0, 3], [15, 18]].forEach(([i0, i1]) => { cx.beginPath(); cape.slice(i0, i1).forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke(); });
      line(pt(1.06, -7), pt(.6, -8.6), .6, DEEP, .7); line(pt(1.06, -1.8), pt(.58, -2.6), -.5, DEEP, .7); line(pt(1.06, 2.8), pt(.58, 3.4), .5, DEEP, .7); line(pt(1.06, 7), pt(.62, 8.4), -.6, DEEP, .7);
    },

    fxBack(cx, f, t, G){
      const R = f.rit; if(!R) return;
      const x = f.x, y = f.y - f.h / 2, r = R.r, al = R.a == null ? 1 : R.a;
      const dt = R.lt == null ? 0 : Math.min(.05, Math.max(0, t - R.lt)); R.lt = t;
      const P = R.sm || (R.sm = []), plats = (G && G.P) || [];
      const pl = f.gr ? plats.find(p => f.x >= p.x - 4 && f.x <= p.x + p.w + 4 && Math.abs(p.y - f.y) < 10) : null;
      const rate = 42 + 125 * (r / 190);
      R.acc = (R.acc || 0) + dt * rate;
      while(R.acc >= 1){ R.acc--;
        const a = Math.random() * 6.283, d = Math.pow(Math.random(), .72) * r * .8;
        const onPlat = pl && Math.random() < .34;
        let px, py, vx, vy;
        if(onPlat){
          const x0 = Math.max(pl.x + 6, x - r * .88), x1 = Math.min(pl.x + pl.w - 6, x + r * .88);
          px = x1 > x0 ? x0 + Math.random() * (x1 - x0) : x;
          py = pl.y - 6 - Math.random() * 14;
          const out = Math.sign(px - x) || (Math.random() < .5 ? 1 : -1);
          vx = out * (16 + Math.random() * 32) + (Math.random() - .5) * 18;
          vy = -14 - Math.random() * 34;
        } else {
          px = x + Math.cos(a) * d;
          py = y + Math.sin(a) * d * .88;
          if(pl && px >= pl.x && px <= pl.x + pl.w && py > pl.y - 8){ py = pl.y - 8 - Math.random() * 12; }
          const spd = 14 + Math.random() * 28;
          vx = Math.cos(a) * spd + (f.vx || 0) * .2;
          vy = Math.sin(a) * spd - (pl ? 20 : 10) + (f.vy || 0) * .12;
        }
        P.push({
          x:px, y:py, vx, vy,
          life:0, max:1.0 + Math.random() * 1.1,
          sz:12 + Math.random() * (10 + r * .13),
          rot:Math.random() * 6.283, vr:(Math.random() - .5) * 1.8,
          sd:Math.random() * 9, wisp:Math.random() < .32
        });
      }
      for(let i = P.length - 1; i >= 0; i--){
        const q = P[i]; q.life += dt; if(q.life >= q.max){ P.splice(i, 1); continue; }
        q.vx += Math.sin(t * 2.4 + q.sd + q.life * 3.2) * 28 * dt;
        q.vy -= 18 * dt;
        q.vx *= Math.max(0, 1 - dt * .65);
        q.vy *= Math.max(0, 1 - dt * .45);
        q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
        for(let j = 0; j < plats.length; j++){
          const p = plats[j];
          if(p.type === 'solid' && q.x > p.x - 4 && q.x < p.x + p.w + 4 && q.y > p.y - 4 && q.y < p.y + p.h){
            const dTop = q.y - (p.y - 4), dL = q.x - (p.x - 4), dR = (p.x + p.w + 4) - q.x;
            if(dTop <= dL && dTop <= dR && dTop < 18){ q.y = p.y - 4; if(q.vy > 0) q.vy = -10; }
            else if(dL < dR){ q.x = p.x - 4; q.vx = Math.min(q.vx, -12); }
            else { q.x = p.x + p.w + 4; q.vx = Math.max(q.vx, 12); }
          }
        }
        if(pl && q.x >= pl.x && q.x <= pl.x + pl.w && q.y > pl.y - 6 && q.y < pl.y + 18 && q.vy > -10){
          q.y = pl.y - 6; q.vy = -8 - Math.random() * 14; q.vx += (Math.sign(q.x - x) || 1) * 20 * dt;
        }
      }
      const spr = getBillowSmoke();
      cx.save();
      P.forEach(q => {
        const k = q.life / q.max, fade = Math.min(1, k / .18) * Math.pow(1 - k, .85);
        const dist = Math.hypot(q.x - x, q.y - y) / Math.max(30, r);
        const edgeFade = dist > 1.15 ? Math.max(0, 1 - (dist - 1.15) / .5) : 1;
        const a = fade * (q.wisp ? .42 : .64) * al * edgeFade;
        if(a <= .01) return;
        const s = q.sz * (.65 + k * .95);
        cx.globalAlpha = Math.min(.84, a);
        cx.save(); cx.translate(q.x, q.y); cx.rotate(q.rot);
        if(q.wisp) cx.scale(1.38, .62);
        cx.drawImage(spr, -s, -s, s * 2, s * 2);
        cx.restore();
      });
      cx.globalAlpha = 1; cx.restore();
      if(pl){
        const floor = pl.y, ry = Math.max(3, r * .075), tk = 28, spin = t * .22;
        cx.save(); cx.beginPath(); cx.rect(pl.x, floor - ry - 6, pl.w, (ry + 6) * 2); cx.clip();
        cx.lineCap = 'round';
        cx.strokeStyle = 'rgba(155,155,164,' + (.26 * al) + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.ellipse(x, floor, r, ry, 0, 0, 7); cx.stroke();
        cx.strokeStyle = 'rgba(105,105,114,' + (.15 * al) + ')'; cx.lineWidth = .8; cx.beginPath(); cx.ellipse(x, floor, r * .86, ry * .86, 0, 0, 7); cx.stroke();
        for(let i = 0; i < tk; i++){
          const a = spin + i * 6.2832 / tk, long = i % 4 === 0, ca = Math.cos(a), sa = Math.sin(a);
          cx.strokeStyle = 'rgba(155,155,164,' + ((long ? .3 : .16) * al) + ')'; cx.lineWidth = long ? 1.3 : .8;
          cx.beginPath(); cx.moveTo(x + ca * r, floor + sa * ry); cx.lineTo(x + ca * r * (long ? .8 : .9), floor + sa * ry * (long ? .8 : .9)); cx.stroke();
        }
        cx.restore();
      }
    },

    gbHands(cx, H, t){
      const dir = H.dir, Y = H.y, spr = getSmoke();
      cx.beginPath(); cx.rect(-4000, -4000, 9000, 4000 + Y + 2); cx.clip();
      cx.lineCap = 'round'; cx.lineJoin = 'round';
      H.cl.forEach(c => {
        if(c.rise <= 0.01) return;
        const e = 1 - Math.pow(1 - c.rise, 3);
        cx.fillStyle = 'rgba(0,0,0,' + (.4 * e) + ')'; cx.beginPath(); cx.ellipse(c.x, Y, c.w * .8, 4.5, 0, 0, 7); cx.fill();
        for(let i = 0; i < 2; i++){
          const ph = t * .9 + c.x * .05 + i * 3, s = 15 + 7 * Math.sin(ph * 1.7);
          cx.globalAlpha = .22 + .35 * Math.sin(Math.PI * Math.min(1, c.rise)); cx.drawImage(spr, c.x - s + Math.sin(ph) * 9, Y - s * 1.1 - 4 - i * 6, s * 2, s * 2);
        }
        cx.globalAlpha = 1;
        c.hands.slice().sort((a, b) => a.oy - b.oy).forEach(h => {
          const sz = h.sz, ph = t * 5.4 + h.sd, lunge = Math.sin(ph), bx = c.x + h.ox, by = Y + 5 + h.oy * .4;
          const hh = (22 + 6 * Math.sin(ph * .5 + 1)) * sz * e, wx = bx + dir * (8 + 4 * lunge) * sz, wy = by - hh;
          cx.strokeStyle = '#060607'; cx.lineWidth = 5.2 * sz; cx.beginPath(); cx.moveTo(bx, by + 6); cx.quadraticCurveTo(bx - dir * 3, by - hh * .55, wx, wy); cx.stroke();
          cx.strokeStyle = 'rgba(130,130,136,.34)'; cx.lineWidth = .7; cx.beginPath(); cx.moveTo(bx - dir * 1.4, by + 6); cx.quadraticCurveTo(bx - dir * 4.4, by - hh * .55, wx - dir * 1.4, wy - 1); cx.stroke();
          cx.save(); cx.translate(wx, wy); cx.scale(dir, 1);
          cx.rotate(-.25 + lunge * .18);
          cx.fillStyle = '#0a0a0b'; cx.beginPath(); cx.ellipse(1, -1, 4.6 * sz, 3.6 * sz, -.5, 0, 7); cx.fill();
          for(let i = 0; i < 5; i++){
            const open = .5 + .5 * Math.sin(ph + i * .55), a0 = i === 4 ? .5 : -1.55 + i * .36, curl = (.25 + .6 * open) * (i === 4 ? .6 : 1);
            const L1 = (i === 4 ? 4 : 6.4) * sz, L2 = (i === 4 ? 3.4 : 5.8) * sz, L3 = 3.6 * sz;
            const x1 = Math.cos(a0) * L1, y1 = Math.sin(a0) * L1, a1 = a0 + curl * 1.05, x2 = x1 + Math.cos(a1) * L2, y2 = y1 + Math.sin(a1) * L2, a2 = a1 + curl * .95, x3 = x2 + Math.cos(a2) * L3, y3 = y2 + Math.sin(a2) * L3;
            cx.strokeStyle = '#060607'; cx.lineWidth = 1.9 * sz; cx.beginPath(); cx.moveTo(1, -2); cx.lineTo(x1, y1 - 1); cx.lineTo(x2, y2 - 1); cx.stroke();
            cx.strokeStyle = 'rgba(190,190,195,.75)'; cx.lineWidth = 1.05 * sz; cx.beginPath(); cx.moveTo(x2, y2 - 1); cx.lineTo(x3, y3 - 1); cx.stroke();
          }
          cx.restore();
        });
      });
    },

    tiltShot:true,   // aimed basic shots: registry.js tilts the shot drawing along the real flight direction
    shot(cx, s, t){
      const d = s.vx > 0 ? 1 : -1, x = s.x, y = s.y, r = s.r * (1 + Math.sin(s.age * 16) * .06), big = s.kind >= 3;
      cx.save(); cx.translate(x, y); if(s.ang != null) cx.rotate(s.ang); else cx.scale(d, 1); cx.translate(-x, -y);
      if(s.kind === 'dmarrow'){                                                // the undead ARCHER's arrow: a thin bone arrow with a violet glint
        cx.strokeStyle = 'rgba(179,136,255,.35)'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x - 30, y); cx.lineTo(x - 12, y); cx.stroke();
        cx.strokeStyle = '#e9e4d8'; cx.lineWidth = 1.8; cx.beginPath(); cx.moveTo(x - 14, y); cx.lineTo(x + 8, y); cx.stroke();
        cx.fillStyle = '#f8fafc'; cx.beginPath(); cx.moveTo(x + 8, y - 3); cx.lineTo(x + 15, y); cx.lineTo(x + 8, y + 3); cx.closePath(); cx.fill();
        cx.fillStyle = '#7c3aed'; cx.beginPath(); cx.moveTo(x - 14, y); cx.lineTo(x - 19, y - 3); cx.lineTo(x - 16, y); cx.lineTo(x - 19, y + 3); cx.closePath(); cx.fill();
        cx.restore(); return;
      }
      if(s.kind === 'dmorb'){                                                  // the undead MAGE's sphere: a dark core with a violet rim, swirling rings and a smoky tail
        const R = s.r * (1 + Math.sin(s.age * 12) * .07);
        for(let i = 0; i < 10; i++){ const k = i / 10, px = x - k * R * 5, py = y + Math.sin(s.age * 12 + i) * R * .4 * k; cx.fillStyle = 'rgba(60,24,110,' + (.5 * (1 - k)) + ')'; cx.beginPath(); cx.arc(px, py, R * (.9 - .55 * k), 0, 7); cx.fill(); }
        const gg = cx.createRadialGradient(x, y, R * .3, x, y, R * 2.3); gg.addColorStop(0, 'rgba(160,100,255,.5)'); gg.addColorStop(1, 'rgba(160,100,255,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(x, y, R * 2.3, 0, 7); cx.fill();
        cx.fillStyle = '#07030f'; cx.beginPath(); cx.arc(x, y, R, 0, 7); cx.fill(); cx.strokeStyle = '#b388ff'; cx.lineWidth = 1.8; cx.stroke();
        cx.strokeStyle = 'rgba(210,180,255,.6)'; cx.lineWidth = 1; for(let i = 0; i < 3; i++){ const a = s.age * 7 + i * 2.1; cx.beginPath(); cx.arc(x, y, R * (.4 + i * .17), a, a + 1.3); cx.stroke(); }
        cx.restore(); return;
      }
      for(let i = 0; i < 12; i++){
        const k = i / 12, px = x - k * r * (big ? 8 : 6.5), py = y + Math.sin(s.age * 14 + i * .9) * r * .55 * k, pr = r * (.95 - .6 * k), a = .6 * (1 - k);
        cx.fillStyle = 'rgba(22,22,26,' + a + ')'; cx.beginPath(); cx.arc(px, py, pr, 0, 7); cx.fill();
        if(i % 2 === 0){ cx.fillStyle = 'rgba(96,96,102,' + a * .34 + ')'; cx.beginPath(); cx.arc(px + 1, py - 1, pr * .55, 0, 7); cx.fill(); }
      }
      const gl = cx.createRadialGradient(x, y, r * .4, x, y, r * 2.4);
      gl.addColorStop(0, 'rgba(0,0,0,.55)'); gl.addColorStop(.7, 'rgba(0,0,0,.14)'); gl.addColorStop(1, 'rgba(120,120,126,0)');
      cx.fillStyle = gl; cx.beginPath(); cx.arc(x, y, r * 2.4, 0, 7); cx.fill();
      cx.fillStyle = '#010102'; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
      cx.shadowColor = 'rgba(170,170,176,.55)'; cx.shadowBlur = big ? 9 : 6; cx.strokeStyle = 'rgba(170,170,176,.75)'; cx.lineWidth = big ? 1.9 : 1.3; cx.stroke(); cx.shadowBlur = 0;
      cx.strokeStyle = 'rgba(96,96,102,.5)'; cx.lineWidth = 1;
      for(let i = 0; i < 3; i++){ const a = s.age * 6 + i * 2.1; cx.beginPath(); cx.arc(x, y, r * (.45 + i * .15), a, a + 1.4); cx.stroke(); }
      for(let i = 0; i < (big ? 6 : 3); i++){
        const a = s.age * 9 + i * (6.283 / (big ? 6 : 3));
        cx.fillStyle = 'rgba(175,175,181,.75)'; cx.beginPath(); cx.arc(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.15, big ? 1.7 : 1.1, 0, 7); cx.fill();
      }
      cx.restore();
    }
  });
})();