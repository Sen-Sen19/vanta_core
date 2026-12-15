// BEAR#012123 art - "The Backpack Bear" (tribute to the bear from Super Bear Adventure).
// Same shared ragdoll (body.js): same skeleton, springs, hitbox (30x52), hurt / air / attack poses. Nothing in body.js, arena.js or main.js is changed.
// Only the LOOK is custom: short chubby body, big rounded-square head, small round ears, tan muzzle + belly, SHICKA (yellow bird) strapped to his back (no backpack).
//
// DOUBLE JUMP = FRONT FLIP: the 2nd (air) jump is detected from an upward velocity kick while already airborne (and not hurt / attacking). The body is drawn tucked and
// rotated forward one full turn (FLIP_D s) around its middle. Visual only: position, physics and hitbox are never touched. A normal (first) jump stays the shared jump.
//
// SKILL II (Super Jump & Shicka Toss): while it runs, Shicka is off the backpack (f.shGone = thrown / on cooldown, f.shk.sh = in his hand). attack() poses the whole skill from f.shk (via A.shk), front() draws Shicka in his hand + the aim line, shot() draws the flying Shicka.
// Hooks used: draw() = wraps the normal ragdoll (front flip only), body (sizes), colors, pose() = idle / walk / run / landing squash / flip tuck, torso() = chubby body + belly + strap,
//             behind() = Shicka, front() = square head, ears, face, landing dust.
//
// SHICKA IS PURELY DECORATIVE: it is drawn in the torso's own space (translate to the pelvis, rotate by the torso lean) on its own (no backpack),
// so it moves and rotates with the upper body in every animation. No hitbox, no physics, no state, no animation of its own.
//
// ULTIMATE GIANT SHICKA (ride mode, state = f.gsr from arena.js gsrStep): draw() paints a big SEE-THROUGH Shicka (drawGiantRide) and Bear lies on his stomach on his head (the normal ragdoll in the RIDE_PRONE pose, turned a quarter turn forward, see PRONE, a copy of the fighter
//   with g.rideB set). Spin = Shicka turns round and round with his arms spread wide; hop / walk / summon are drawn from f.gsr, f.vy and f.vx. Looks only: nothing here changes physics or hitboxes.
//   TUNE: GR.alpha (how see-through), GR.ry (how much the spinning arms swing in depth), GR.lift (how high Bear sits above the floor), GR.rev (turns per spin).
// Layer order (back to front): behind(): Shicka  ->  body.js: far arm, far leg, torso()  ->  near leg, near arm  ->  front(): head (+ near arm again if it is raised over the head)
// Drawing space for behind / front: origin = feet, x = forward (auto-flipped), y = down.
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;

  // ---------- PALETTE (matches the reference sheet) ----------
  const OUT = '#2a140a';                                     // dark brown outline
  const FUR = '#a65a2e', FUR_D = '#84451f', FUR_L = '#c2723f', FEET = '#7a3f1d';
  const TAN = '#e2ad72', TAN_D = '#c98f54';
  const BLUE = '#4a8fd8', BLUE_D = '#2f68ae', BLUE_L = '#6fb0f2';
  const YEL = '#ffd21f', YEL_D = '#e3a800', BEAK = '#ff9a0a', BLK = '#0a0a0a';

  // ---------- SIZES (visual only) ----------
  const T = 7, SH = 6.5;                                     // thigh + shin length (short legs)
  const HW = 10.6, HH = 9.4;                                  // half width / half height of the square head
  const TORSO_L = 8, TORSO_W = 16;                          // chubby torso
  const STAND_Y = 13.2;
  const FLIP_D = .52;                                        // front flip length in seconds (a double jump stays in the air about .68 s)
  const FIST_R = 9;                                          // radius of the big fist at full punch (normal hand = 3.4)
  const FLIP_KICK = 300;                                     // upward speed gained in one frame (px/s) that counts as a jump while already in the air                                      // ankle height (below the hip) when standing

  // knee angle that puts the ankle at height Y for thigh angle th, so BOTH feet stay on the same ground height
  const legK = (th, Y) => { const a = Math.acos(clamp((Y - T * Math.cos(th)) / SH, -1, 1)); const k = th - a; return k > .05 ? k : th + a; };

  // ---------- LANDING STATE (kept on the fighter, drawing only) ----------
  // air -> ground is detected from f.gr. amp = how hard the fall was (0.35..1), landT = when it happened.
  const state = f => f.fxState || (f.fxState = {air:false, pvy:0, landT:-9, amp:0, tt:-1, flipT:-9});
  function track(f, t){
    const s = state(f);
    if(s.tt === t) return s;                                 // one update per frame
    s.tt = t;
    if(!f.gr){
      if(s.air && !(f.stun > 0) && !(t - (f.bncT ?? -9) < .2) && f.vy < -FLIP_KICK && f.vy < s.pvy - FLIP_KICK) s.flipT = t;   // (a bounce after a landing shockwave is not a double jump)      // jumped again in the air = double jump
      s.air = true; s.pvy = f.vy;
    }
    else if(s.air){ s.air = false; s.landT = t; s.amp = clamp(s.pvy / 520, .35, 1); s.flipT = -9; }
    return s;
  }
  // squash value: > 0 = squashed (just landed), < 0 = stretched (rebound, or flying up / falling fast), 0 = normal
  function squash(f, t){
    const s = state(f);
    if(f.tuck || f.belly) return 0;
    if(!f.gr) return -clamp(Math.abs(f.vy) / 700, 0, 1) * .6;
    const tau = t - s.landT;
    if(tau < 0 || tau > .6) return 0;
    return s.amp * Math.exp(-7 * tau) * Math.cos(15 * tau);  // dip, small bounce back up, settle
  }

  // ---------- SMALL DRAWING HELPERS ----------
  function rrPath(cx, x, y, w, h, r){
    r = Math.min(r, w / 2, h / 2);
    cx.beginPath(); cx.moveTo(x + r, y); cx.lineTo(x + w - r, y); cx.arcTo(x + w, y, x + w, y + r, r);
    cx.lineTo(x + w, y + h - r); cx.arcTo(x + w, y + h, x + w - r, y + h, r); cx.lineTo(x + r, y + h); cx.arcTo(x, y + h, x, y + h - r, r);
    cx.lineTo(x, y + r); cx.arcTo(x, y, x + r, y, r); cx.closePath();
  }
  function box(cx, x, y, w, h, r, fill, lw){                 // filled rounded rect with outline (lw = 0: no outline)
    rrPath(cx, x, y, w, h, r);
    cx.fillStyle = fill; cx.fill();
    if(lw){ cx.lineJoin = 'round'; cx.lineWidth = lw; cx.strokeStyle = OUT; cx.stroke(); }
  }
  function disc(cx, x, y, r, fill, lw){
    cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = fill; cx.fill();
    if(lw){ cx.lineWidth = lw; cx.strokeStyle = OUT; cx.stroke(); }
  }
  function cap(cx, a, b, w, fill, ow){                       // outlined round limb
    Body.capsule(cx, a, b, w + ow * 2, OUT); Body.capsule(cx, a, b, w, fill);
  }

  // ---------- SHICKA: small yellow blocky creature in SIDE VIEW (+x = forward). Shared by backpack + held/flying poses. ----------
  function drawShicka(cx, white, strapped){
    const Y = white ? '#fff' : YEL, YD = white ? '#fff' : YEL_D;
    // far leg + far ear + far arm (behind)
    box(cx, -.6, 4.8, 2.3, 3.2, 1.0, YD, 1.1);
    box(cx, .4, -10.3, 2.6, 2.9, 1.0, YD, 1.1);
    box(cx, 1.0, .1, 2.8, 2.0, .9, YD, 1.1);
    // narrow body + blue belly on the front (+x) side
    box(cx, -2.9, -.8, 5.8, 6.4, 1.8, Y, 1.3);
    if(!white) box(cx, .1, -.2, 2.6, 4.8, 1.0, BLUE, 0);
    // near leg
    box(cx, -2.2, 5.0, 2.4, 3.2, 1.0, Y, 1.2);
    // blue backpack strap across the waist when strapped to Bear's back
    if(strapped) box(cx, -3.3, 1.6, 6.6, 2.0, .7, white ? '#fff' : BLUE, 1);
    // near arm
    box(cx, -1.2, .3, 3.0, 2.1, 1.0, Y, 1.2);
    // boxy head + near ear
    box(cx, -3.8, -8.2, 7.6, 7.6, 2.1, Y, 1.4);
    box(cx, -2.4, -10.5, 2.8, 3.0, 1.0, Y, 1.2);
    // muzzle + eye + nose on the front (+x)
    box(cx, 1.6, -3.4, 3.1, 2.5, .9, white ? '#fff' : BEAK, 1.0);
    if(!white){
      cx.fillStyle = BLK;
      rrPath(cx, 1.2, -6.2, 1.5, 2.5, .6); cx.fill();                // side eye
      rrPath(cx, 3.4, -3.2, 1.2, 1.0, .4); cx.fill();                // tiny nose
    }
  }
  function shicka(cx, white){
    cx.save(); cx.translate(-14.5, -18.5); cx.scale(-1, 1);          // strapped to Bear's back, facing outward (-x)
    drawShicka(cx, white, true);
    cx.restore();
  }

  // ---------- SHICKA, standalone (in Bear's hand / flying): origin = its centre. Same look as the backpack Shicka, without the strap. ----------
  function shickaBig(cx, x, y, rot, white, sc){
    cx.save(); cx.translate(x, y); cx.rotate(rot); cx.scale(sc || 1, sc || 1);
    drawShicka(cx, white, false);
    cx.restore();
  }

  // ---------- HEAD: big rounded square, small round ears, tan muzzle, black eyes + nose ----------
  function head(cx, S, f, t, white){
    const hj = f.rig ? f.rig.j.head.a : 0;
    const k = squash(f, t);
    cx.save();
    cx.translate(S.head.x, S.head.y);
    cx.rotate(S.lean + hj);
    cx.translate(0, HH); cx.scale(1 + .12 * k, 1 - .12 * k); cx.translate(0, -HH);      // squash & stretch (anchored at the chin)
    const F = white ? '#fff' : FUR, M = white ? '#fff' : TAN;
    // far ear (behind the head)
    disc(cx, 4.2, -HH + .2, 3.1, F, 1.5);
    if(!white) disc(cx, 4.4, -HH + .5, 1.5, TAN, 0);
    // head box
    box(cx, -HW, -HH, HW * 2, HH * 2, 3.6, F, 1.6);
    if(!white){
      cx.save(); rrPath(cx, -HW, -HH, HW * 2, HH * 2, 3.6); cx.clip();
      cx.fillStyle = FUR_L; cx.fillRect(-HW, -HH, HW * 2, 3.2);                         // light top face
      cx.fillStyle = FUR_D; cx.fillRect(-HW, -HH, 3, HH * 2);                           // darker back of the head
      cx.restore();
    }
    // near ear
    disc(cx, -5.6, -HH + .4, 3.4, F, 1.5);
    if(!white) disc(cx, -5.2, -HH + .8, 1.7, TAN, 0);
    // muzzle (sticks out a little in front), eyes, nose
    box(cx, 2.6, .8, 8.6, 6.2, 2.8, M, 1.3);
    if(!white){
      cx.fillStyle = BLK;
      rrPath(cx, .6, -4.2, 2.4, 4.6, .9); cx.fill();                                    // eye (back)
      rrPath(cx, 5.8, -4.2, 2.4, 4.6, .9); cx.fill();                                   // eye (front)
      rrPath(cx, 7.2, 1.2, 3.3, 2.3, 1.1); cx.fill();                                   // nose
    }
    cx.restore();
  }

  // near arm drawn again over the head when it is raised (jump, hit, skills later), so the head never hides it
  function armOver(cx, S, white){
    const a = S.aN;
    if(a.hand.y > S.sh.y - 6) return;
    const col = white ? '#fff' : FUR;
    cap(cx, a.s, a.el, 5.4, col, 1.5); cap(cx, a.el, a.hand, 5, col, 1.5);
    disc(cx, a.hand.x, a.hand.y, 3.3, col, 1.5);
  }

  // BIG FISTS (like the real game): while punching, the fist swells as the arm drives out and shrinks back on the recovery. Drawn over the normal small hand,
  // so the picture matches the hit box (a rounded SQUARE, like his head) (skills.js reach). Punches (steps 0-3) = the hitting arm only, dive (step 4) = both fists.
  function fistScale(p, dive){
    const k = dive ? [[0,0],[.3,0],[.46,1],[.88,1],[1,0]] : [[0,0],[.25,.2],[.42,1],[.8,1],[.95,0]];
    if(p <= k[0][0]) return k[0][1];
    for(let i = 1; i < k.length; i++) if(p <= k[i][0]){ const a = k[i - 1], b = k[i], u = (p - a[0]) / (b[0] - a[0]); const e = u * u * (3 - 2 * u); return a[1] + (b[1] - a[1]) * e; }
    return k[k.length - 1][1];
  }
  function bigFists(cx, S, f, white){
    const A = f.A;
    if(!(f.atk > 0) || !A || A.skill || A.step == null || f.stun > 0) return;
    const p = clamp(1 - f.atk / A.time, 0, 1), dive = A.step === 4, sc = fistScale(p, dive);
    if(sc <= .02) return;
    const r = lerp(3.4, FIST_R, sc), hands = dive ? [S.aF.hand, S.aN.hand] : [A.step % 2 === 0 ? S.aN.hand : S.aF.hand];
    const q = r * .92;                                                                                                   // half side of the square fist
    for(const h of hands){
      box(cx, h.x - q, h.y - q, q * 2, q * 2, q * .38, white ? '#fff' : FUR, 1.6);                                      // rounded square, like Bear's head
      if(!white){
        box(cx, h.x - q * .78, h.y - q * .78, q * 1.56, q * .5, q * .22, FUR_L, 0);                                      // light top face
        cx.strokeStyle = FUR_D; cx.lineWidth = 1; cx.lineCap = 'round';                                                  // knuckle lines on the front of the fist
        for(const k of [-.4, .15, .7]){ cx.beginPath(); cx.moveTo(h.x + q * .5, h.y + q * k); cx.lineTo(h.x + q * .88, h.y + q * k); cx.stroke(); }
      }
    }
  }

  // RED QUAD BIKE, two layers: the far side behind Bear, the near body + wheels in front of his legs.
  function quad(cx, f, bob, front){
    const roll = f.atv.roll * f.face;
    cx.save(); cx.translate(f.x, f.y); cx.scale(f.face, 1); cx.lineJoin = 'round'; cx.lineCap = 'round';
    const poly = (pts, col) => { cx.fillStyle = col; cx.strokeStyle = '#2a0b0b'; cx.lineWidth = 1.6; cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1] + bob) : cx.moveTo(q[0], q[1] + bob)); cx.closePath(); cx.fill(); cx.stroke(); };
    const dot = (x, y, r, col) => { cx.fillStyle = col; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill(); };
    const wheel = (x, r) => { dot(x, -r, r, '#17171a'); dot(x, -r, r * .55, '#c9cdd3'); cx.strokeStyle = '#5b6068'; cx.lineWidth = 2; for(let i = 0; i < 3; i++){ const a = roll + i * 2.094; cx.beginPath(); cx.moveTo(x, -r); cx.lineTo(x + Math.cos(a) * r * .5, -r + Math.sin(a) * r * .5); cx.stroke(); } dot(x, -r, 2, '#2a2d31'); };
    if(!front){
      cx.globalAlpha *= .9; wheel(-18, 9); wheel(28, 9);
      cx.strokeStyle = '#23252a'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(15, -24 + bob); cx.lineTo(11, -37 + bob); cx.stroke(); dot(11, -37 + bob, 3, '#23252a');   // handlebar
    }else{
      poly([[-31, -17], [-28, -27], [-12, -28], [-7, -22], [9, -22], [16, -29], [30, -25], [35, -17], [25, -13], [-20, -13]], '#d8232a');
      poly([[-15, -28], [6, -28], [4, -23], [-10, -23]], '#23252a');            // seat
      poly([[-10, -18], [13, -18], [11, -7], [-8, -7]], '#3a3d44');             // engine
      poly([[31, -23], [36, -21], [36, -17], [31, -18]], '#ffe27a');            // headlight
      wheel(-23, 11); wheel(24, 11);
      poly([[-36, -18], [-30, -27], [-15, -27], [-10, -18], [-16, -21], [-30, -21]], '#f0353b');   // fenders
      poly([[11, -18], [17, -28], [31, -26], [37, -17], [30, -21], [18, -22]], '#f0353b');
    }
    cx.restore();
  }

  // WHITE HAND TRAILS (looks only, never synced). front() notes where the hands really are on screen (also while he is flipping / belly-down), draw() paints the streaks.
  //   TUNE: TRAIL_T (length, s), TRAIL_W (thickness), TRAIL_A (opacity 0-1).
  const TRAILS = new WeakMap(), TRAIL_T = .5, TRAIL_W = 8, TRAIL_A = .28;
  let handNow = null;   // [screen point, screen point] from the last front()
  function handTrail(cx, f, t, base){
    if(!handNow) return;
    let T = TRAILS.get(f); if(!T) TRAILS.set(f, T = [[], []]);
    const inv = base.inverse();
    handNow.forEach((h, n) => {
      const L = T[n], w = inv.transformPoint(h), last = L[L.length - 1];
      if(last && (t < last.t || Math.hypot(w.x - last.x, w.y - last.y) > 180)) L.length = 0;   // new match / respawn / teleport
      if(!L.length || t > L[L.length - 1].t) L.push({x:w.x, y:w.y, t});
      while(L.length && t - L[0].t > TRAIL_T) L.shift();
      if(L.length < 2) return;
      const up = [], down = [];   // one tapered ribbon (a single fill, so the see-through parts never stack into beads)
      L.forEach((q, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], m = Math.hypot(b.x - a.x, b.y - a.y) || 1, r = TRAIL_W / 2 * Math.max(0, 1 - (t - q.t) / TRAIL_T), nx = -(b.y - a.y) / m * r, ny = (b.x - a.x) / m * r;
        up.push([q.x + nx, q.y + ny]); down.push([q.x - nx, q.y - ny]); });
      cx.save(); cx.globalAlpha *= TRAIL_A; cx.fillStyle = '#ffffff'; cx.beginPath();
      up.concat(down.reverse()).forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.fill(); cx.restore();
    });
    handNow = null;
  }

  // ---------- SUPER JUMP & SHICKA TOSS poses (S = f.shk, e = aim elevation: 0 level, + up). Joint angles: 0 = hangs down, + = forward, so a level arm = 1.57 and straight up = 3.14. ----------
  function shkPose(tg, S, K){
    const e = S.e || 0, set = o => KEYS.forEach(k => { if(o[k] !== undefined) tg[k] = o[k]; });
    const stand = (th, a) => ({tN:th, kN:legK(th, STAND_Y - a), tF:-th, kF:legK(-th, STAND_Y - a)});
    if(S.ph === 'crouch'){                                   // deep crouch, arms swung back
      const k = clamp(S.t / S.T0, 0, 1);
      set({lean:lerp(.1, .32, k), head:.1 * k, aN:lerp(.1, -.9, k), eN:lerp(.4, .8, k), aF:lerp(.1, -.7, k), eF:lerp(.4, .8, k), tN:lerp(.2, .55, k), kN:lerp(.3, 1.7, k), tF:lerp(-.2, -.2, k), kF:lerp(.3, 1.2, k)});
    }else if(S.ph === 'jump'){                               // launched: arms straight up, legs tucked
      set({lean:-.08, head:-.15, aN:2.9, eN:.15, aF:2.7, eF:.2, tN:.65, kN:1.25, tF:-.3, kF:.95});
    }else if(S.ph === 'grab'){                               // lands, reaches back over the shoulder, pulls Shicka off, brings it forward
      const p = clamp(S.t / S.Tg, 0, 1);
      set({lean:K(p, [[0,.16],[.45,-.04],[1,.12]]), head:K(p, [[0,-.05],[.45,.1],[1,-.1]]),
           aN:K(p, [[0,.5],[.4,-2.7],[.55,-2.7],[1,1.57 + e]]), eN:K(p, [[0,.4],[.4,1.0],[.55,1.0],[1,.1]]),
           aF:K(p, [[0,.3],[1,.9 + e * .5]]), eF:K(p, [[0,.5],[1,.8]]), ...stand(.34, .4)});
    }else if(S.ph === 'aim'){                                // planted, Shicka held out along the aim, the other hand steadies it
      const w = Math.sin(S.t * 11) * .012;
      set({lean:.1 - e * .06, head:-.1 + e * .05, aN:1.57 + e + w, eN:.08, aF:1.2 + e * .75, eF:.95, ...stand(.36, .4)});
    }else{                                                   // 'throw': follow-through
      const p = clamp(S.t / S.Tt, 0, 1);
      set({lean:K(p, [[0,.12],[.25,.42],[1,.08]]), head:-.1 * (1 - p),
           aN:K(p, [[0,1.57 + e],[.3,1.9 + e * .5],[1,.3]]), eN:K(p, [[0,.08],[.3,.05],[1,.9]]),
           aF:K(p, [[0,1.2 + e * .75],[.3,.4],[1,.5]]), eF:K(p, [[0,.95],[.3,1.7],[1,1.6]]), ...stand(.36, .4)});
    }
  }

  // ---------- TRAMPOLINE BOUNCE poses (S = f.tb). ph 'crouch' squat -> 'hop' flying forward, arms out -> 'squash' pressed flat on the enemy -> 'launch' stretched straight up, arms and legs long. ----------
  function tbPose(tg, S, K){
    const set = o => KEYS.forEach(k => { if(o[k] !== undefined) tg[k] = o[k]; });
    if(S.ph === 'crouch'){
      const k = clamp(S.t / S.T0, 0, 1);
      set({lean:lerp(.1, .34, k), head:.1 * k, aN:lerp(.1, -.9, k), eN:lerp(.4, .8, k), aF:lerp(.1, -.7, k), eF:lerp(.4, .8, k), tN:lerp(.2, .6, k), kN:lerp(.3, 1.8, k), tF:lerp(-.2, -.3, k), kF:lerp(.3, 1.4, k)});
    }else if(S.ph === 'hop'){
      set({lean:.28, head:-.12, aN:1.95, eN:.25, aF:1.75, eF:.3, tN:.55, kN:1.05, tF:-.25, kF:.9});
    }else if(S.ph === 'squash'){
      const k = clamp(S.t / .1, 0, 1), sh = Math.sin(S.t * 90) * .03;   // pressed flat, trembling like a spring about to let go
      set({lean:.5 + sh, head:.25, aN:lerp(1.2, -.5, k), eN:.9, aF:lerp(1.1, -.4, k), eF:.9, tN:1.0, kN:2.05, tF:-.55, kF:1.95});
    }else{
      const k = clamp(S.t / .18, 0, 1);   // 'launch': the body snaps long
      set({lean:lerp(.2, -.06, k), head:lerp(.1, -.18, k), aN:lerp(1.5, 2.95, k), eN:.1, aF:lerp(1.4, 2.8, k), eF:.12, tN:lerp(.4, .08, k), kN:lerp(1.2, .08, k), tF:lerp(-.3, -.08, k), kF:lerp(1.0, .1, k)});
    }
  }

  // ---------- GIANT SHICKA RIDE (ultimate) ----------
  // Shicka is drawn FRONT-ON (so the arms can spread wide, "naka dipa") on a small offscreen canvas first and then pasted at GR.alpha, so his overlapping parts never show through each other.
  // yaw = how far he is turned (0 = facing us, +-PI/2 = side view). Every part is placed from yaw, so the spin is a real turn: the arms swing round the body, the face goes to the back and comes round again.
  const GR = {alpha:.28, armLen:42, ry:.3, lift:120, rev:2, top:124};
  const GCAN = new WeakMap();
  // JUICE (looks only). TUNE: dust / rings / sparks on or off, how hard he lands, how much he sways when he walks.
  const JUICE = {on:true, squash:.28, sway:.035, step:9, dust:1, sparks:1, wind:1};
  const rnd = (a, b) => a + Math.random() * (b - a);
  function gDust(P, x, y, n, sp, r, up){ if(!JUICE.dust) return; for(let i = 0; i < n * JUICE.dust; i++) P.push({k:'dust', x:x + rnd(-8, 8), y:y - rnd(0, 4), vx:rnd(-1, 1) * sp, vy:-rnd(5, 40) * (up || 1), r:rnd(.6, 1) * r, life:rnd(.35, .6), t:0}); }
  function gRing(P, x, y, r, life){ P.push({k:'ring', x, y, r, life, t:0}); }
  function gSpark(P, x, y, n){ if(!JUICE.sparks) return; for(let i = 0; i < n * JUICE.sparks; i++) P.push({k:'spark', x:x + rnd(-14, 14), y:y + rnd(-10, 10), vx:rnd(-30, 30), vy:-rnd(30, 90), r:rnd(2.5, 5), life:rnd(.5, .9), t:0}); }
  function gStep(P, dt){                                                  // move + age every particle, drop the dead ones
    for(let i = P.length - 1; i >= 0; i--){ const q = P[i]; q.t += dt; if(q.t >= q.life){ P.splice(i, 1); continue; } q.x += (q.vx || 0) * dt; q.y += (q.vy || 0) * dt; if(q.k === 'dust') q.vx *= Math.pow(.05, dt); }
  }
  function gDraw(cx, P, t){
    cx.save();
    for(const q of P){
      const u = q.t / q.life;
      if(q.k === 'dust'){ cx.globalAlpha = .5 * (1 - u); cx.fillStyle = '#fff3c4'; cx.beginPath(); cx.arc(q.x, q.y, q.r * (1 + 1.5 * u), 0, 7); cx.fill(); }
      else if(q.k === 'ring'){ const rr = q.r * (1 - (1 - u) * (1 - u)); cx.globalAlpha = .75 * (1 - u); cx.strokeStyle = '#ffe27a'; cx.lineWidth = 1 + 5 * (1 - u); cx.beginPath(); cx.ellipse(q.x, q.y - 1, rr, rr * .2, 0, 0, 7); cx.stroke(); }
      else if(q.k === 'spark'){ const r = q.r * (1 - u * .6) * (.7 + .3 * Math.sin(t * 30 + q.x)); cx.globalAlpha = 1 - u; cx.fillStyle = '#fff7b0'; cx.beginPath(); cx.moveTo(q.x, q.y - r * 1.8); cx.lineTo(q.x + r * .45, q.y - r * .45); cx.lineTo(q.x + r * 1.8, q.y); cx.lineTo(q.x + r * .45, q.y + r * .45); cx.lineTo(q.x, q.y + r * 1.8); cx.lineTo(q.x - r * .45, q.y + r * .45); cx.lineTo(q.x - r * 1.8, q.y); cx.lineTo(q.x - r * .45, q.y - r * .45); cx.closePath(); cx.fill(); }
    }
    cx.restore();
  }
  const ease3 = e => e * e * (3 - 2 * e);
  function giantBody(c, yaw, armK, d, white, wk){
    const Y = white ? '#fff' : YEL, YD = white ? '#fff' : YEL_D, cs = Math.cos(yaw), sn = Math.sin(yaw), ac = Math.abs(cs), as = Math.abs(sn);
    const wd = w => w * (ac + .8 * as), SY = -64, L = GR.armLen * (.45 + .55 * armK), ang = armK * (Math.PI / 2 - .06);   // arms are short and hang at his sides, and STRETCH out wide (naka dipa) when he spins
    c.lineJoin = 'round';
    const WK = wk || {ph:0, amt:0}, wa = WK.amt;                                  // walk cycle: ph = step phase, amt = 0 (standing) .. 1 (walking)
    const arm = g => {                                        // g = +1 / -1: the two arms sit on the left-right axis of his body
      const ax = cs * g, ad = -sn * g, sd = 26 * ad, hd = sd + L * Math.sin(ang) * ad, aw = Math.sin(WK.ph + (g > 0 ? Math.PI : 0)) * 12 * wa * (1 - armK) * sn;   // arms swing forward / back against the legs
      return {s:{x:26 * ax, y:SY + GR.ry * sd}, h:{x:26 * ax + L * Math.sin(ang) * ax + aw, y:SY + L * Math.cos(ang) + GR.ry * hd - Math.abs(aw) * .25}, depth:hd};
    };
    const drawArm = a => {                                      // short stubby sleeve: normal dark outline, yellow, one thin blue band (cuff) near the end
      cap(c, a.s, a.h, 20, Y, 3.2);
      if(!white){
        const dx = a.h.x - a.s.x, dy = a.h.y - a.s.y, len = Math.hypot(dx, dy) || 1;
        c.save(); c.translate(a.h.x, a.h.y); c.rotate(Math.atan2(dy, dx)); c.fillStyle = BLUE; c.fillRect(-2, -9.5, 6, 19); c.restore();
      }
    };
    const arms = [arm(1), arm(-1)].sort((p, q) => p.depth - q.depth);
    if(arms[0].depth < 0) drawArm(arms[0]);                     // the far arm first (behind the body)
    const FOOT = white ? '#fff' : '#ff9a0a';
    for(const g of [-1, 1]){                                                     // legs step one after the other: the lifted foot swings forward, the planted one pushes back
      const p2 = WK.ph + (g > 0 ? 0 : Math.PI), lf = Math.max(0, Math.sin(p2)) * 12 * wa, fw = Math.cos(p2) * 10 * wa * sn - sn * 4 * Math.max(0, Math.sin(p2)) * wa;
      box(c, g * 12 * cs - wd(8) / 2 + fw, -20 - lf, wd(8), 14, 3, FOOT, 2.6); box(c, g * 12 * cs - wd(20) / 2 + sn * 3 + fw, -8 - lf, wd(20), 8, 4, FOOT, 3);
    }   // thin orange legs + flat feet
    box(c, -wd(40) / 2, -66, wd(40), 56, 13, cs < -.05 ? YD : Y, 3.4);                                           // narrow body
    if(!white && cs > .05){ const bx = sn * 8, bw2 = wd(26) * ac; box(c, bx - bw2 / 2, -62, bw2, 48, 8, BLUE_L, 0); box(c, bx - bw2 / 2, -62, bw2, 48, 8, 'rgba(0,0,0,0)', 2); c.fillStyle = BLUE; rrPath(c, bx - bw2 / 2, -62, Math.max(2, bw2 * .18), 48, 3); c.fill(); }   // light blue vest on the front
    if(!white && cs < -.05){ c.fillStyle = YEL_D; for(const g of [-1, 1]) rrPath(c, g * 8 * cs - 5, -56, 10, 20, 4), c.fill(); }   // back feathers
    {                                                           // yellow hair tuft with blue tips (3 little feathers)
      c.save(); c.lineCap = 'round';
      for(const [ox, lx, ly] of [[-9, -17, -28], [0, 2, -36], [9, 17, -27]]){
        const x0 = ox * cs, x1 = x0 + lx * cs * .55 + sn * 6 + Math.sin(WK.ph * 2 + ox) * 4 * wa, y1 = -126 + ly, qx = x0 + lx * .15 * cs, qy = -126 + ly * .55;
        const P = u => ({x:(1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * qx + u * u * x1, y:(1 - u) * (1 - u) * -122 + 2 * (1 - u) * u * qy + u * u * y1});
        const path = (u0, u1) => { c.beginPath(); for(let i = 0; i <= 8; i++){ const q = P(u0 + (u1 - u0) * i / 8); i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y); } };
        path(0, 1); c.strokeStyle = OUT; c.lineWidth = 11; c.stroke();
        path(0, 1); c.strokeStyle = Y; c.lineWidth = 6.5; c.stroke();
        if(!white){ path(.68, 1); c.strokeStyle = BLUE; c.lineWidth = 6.5; c.stroke(); }
      }
      c.restore();
    }
    box(c, -wd(74) / 2, -128, wd(74), 66, 14, Y, 3.4);                                                           // big cube head
    if(cs > -.05){                                                                                              // face: only while it is turned towards us
      const fx = sn * 29;
      if(!white){
        for(const g of [-1, 1]){                                                                                // round black button eyes
          const ex = fx + g * 19 * cs, er = 11.5, sx = Math.max(.4, cs);
          c.save(); c.translate(ex, -100); c.scale(sx, 1); c.fillStyle = BLK; c.beginPath(); c.arc(0, 0, er, 0, 7); c.fill();
          c.fillStyle = '#5a5a5a'; for(const [px, py] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]){ c.beginPath(); c.arc(px, py, 1.8, 0, 7); c.fill(); } c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.arc(-4.5, -5.5, 2, 0, 7); c.fill(); c.restore();
        }
      }
      const bw = 24 * Math.max(.4, cs) + 14 * as;
      box(c, sn * 33 - bw / 2 + sn * 3 * as, -86, bw, 15, 6, white ? '#fff' : BEAK, 2.8);                       // small beak
    }
    if(arms[1].depth >= 0) drawArm(arms[1]);                    // the near arm last (in front of the body)
    return arms;
  }
  function giantRide(cx, f, t){
    const Z = f.gsr, d = Z.d, s = state(f), white = f.flash > 0;
    const dt = clamp(t - (s.gT ?? t), 0, .1); s.gT = t;
    const k = Z.ph === 'summon' ? ease3(clamp(Z.k, 0, 1)) : 1, sp = Z.sp ?? -1, spinning = sp >= 0, moving = f.gr && Math.abs(f.vx) > 25;
    // walk cycle: phase only runs while he walks on the floor; amt eases in / out
    const wkT = moving && !spinning ? 1 : 0; s.gWk = (s.gWk ?? 0) + (wkT - (s.gWk ?? 0)) * Math.min(1, dt * 10); s.gPh = (s.gPh ?? 0) + dt * JUICE.step * wkT;
    // facing / spin angle (yaw) and how wide the arms are
    const tgt = f.face * (moving ? .95 : .6);
    s.gy = s.gy === undefined ? tgt : s.gy + (tgt - s.gy) * Math.min(1, dt * 10);
    if(spinning) s.gl = t;
    const e = spinning ? sp - Math.sin(sp * 6.2832) * .6 / 6.2832 : 0, yaw = s.gy + f.face * 6.2832 * GR.rev * e;
    const aT = spinning || t - (s.gl ?? -9) < .5 ? 1 : .2;                          // arms stay spread between spammed spins, then drop
    s.ga = s.ga === undefined ? aT : s.ga + (aT - s.ga) * Math.min(1, dt * 14);
    // ---------- JUICE: events -> particles (looks only) ----------
    const P = s.gp || (s.gp = []); let q = 0;
    if(JUICE.on){
      if(t - (s.gLast ?? -9) > .3){ s.gLand = -9; s.gAir = false; s.gPvy = 0; s.gStp = 0; s.gSpk = 0; s.gWw = 0; P.length = 0;          // a fresh ride: summon burst
        gRing(P, f.x, f.y, 130, .6); gRing(P, f.x, f.y, 80, .45); gDust(P, f.x, f.y, 16, 150, 9); gDust(P, f.x, f.y, 8, 70, 12, 2); gSpark(P, f.x, f.y - 60, 12); }
      s.gLast = t;
      if(!f.gr){ if(!s.gAir){ s.gAir = true; gDust(P, f.x, f.y, 7, 110, 7); gRing(P, f.x, f.y, 38, .3); } s.gPvy = Math.max(s.gPvy, f.vy); }       // jumped
      else if(s.gAir){ s.gAir = false; const am = clamp(s.gPvy / 800, .35, 1); s.gLand = t; s.gAmp = am; s.gPvy = 0;                        // landed: heavy thud
        gRing(P, f.x, f.y, 70 + 70 * am, .45); gDust(P, f.x - 20, f.y, 7, 160 * am, 8); gDust(P, f.x + 20, f.y, 7, 160 * am, 8); gSpark(P, f.x, f.y - 8, 4); }
      const tau = t - s.gLand; if(tau >= 0 && tau < .6) q = (s.gAmp || 0) * Math.exp(-8 * tau) * Math.cos(17 * tau);                          // squash value (> 0 = squashed)
      if(k > .9 && moving && !spinning){ const st = Math.floor(s.gPh / Math.PI); if(st !== s.gStp){ s.gStp = st; gDust(P, f.x + f.face * -8, f.y, 3, 60, 6); s.gStomp = t; } }  // heavy footsteps
      if(spinning && sp > .05 && sp < .95 && f.gr && t - s.gWw > .045){ s.gWw = t; const sd = Math.random() < .5 ? -1 : 1; gDust(P, f.x + sd * rnd(30, 55), f.y, 2, 90, 6); }  // spin kicks up dust
      if(k > .6 && t - s.gSpk > .12){ s.gSpk = t; gSpark(P, f.x + rnd(-30, 30), f.y - rnd(20, 150), 1); }                                       // little sparkles float off him
      gStep(P, dt);
    }
    // ground shadow
    cx.save(); cx.translate(f.x, f.y); cx.fillStyle = 'rgba(0,0,0,' + (.28 * k).toFixed(2) + ')'; cx.beginPath(); cx.ellipse(0, 1, 46 * k + 10, 8 * k + 2, 0, 0, 7); cx.fill(); cx.restore();
    // the giant, drawn at full strength on a small canvas and pasted see-through
    const m = cx.getTransform(), sc = Math.max(1, Math.hypot(m.a, m.b)), CW = Math.ceil((d.reach + 70) * 2), CH = 200;
    let g = GCAN.get(f); if(!g){ g = document.createElement('canvas'); GCAN.set(f, g); }
    const pw = Math.ceil(CW * sc), ph = Math.ceil(CH * sc); if(g.width !== pw || g.height !== ph){ g.width = pw; g.height = ph; }
    const c = g.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, pw, ph); c.setTransform(sc, 0, 0, sc, CW * sc / 2, (CH - 8) * sc);
    giantBody(c, yaw, s.ga, d, white, {ph:s.gPh, amt:s.gWk});
    const stretch = clamp(-f.vy / 3200, -.07, .1), bob = moving && !Z.hop ? Math.abs(Math.sin(s.gPh)) * 6 * s.gWk : 0;
    let a = GR.alpha * Math.min(1, k * 1.8); if(Z.ph === 'ride' && d.dur - Z.t < 1.4) a *= .7 + .3 * Math.sin(t * 34);   // about to fade: flickers
    const stomp = Math.max(0, 1 - (t - (s.gStomp ?? -9)) / .12), sq = q * JUICE.squash + stomp * .03, sway = moving && !spinning ? Math.sin(s.gPh) * JUICE.sway * 1.4 * s.gWk : 0, breathe = 1 + Math.sin(t * 2.4) * .01 * (1 - s.gWk);
    cx.save(); cx.translate(f.x, f.y - bob + stomp * 2); cx.rotate(sway); cx.scale((.55 + .45 * k) * (1 - stretch * .6) * (1 + sq * .8), k * (1 + stretch) * (.9 + .1 * k) * (1 - sq) * breathe);
    cx.globalAlpha = clamp(a, 0, 1); cx.shadowColor = 'rgba(255,226,120,.95)'; cx.shadowBlur = 16 + (spinning ? 10 : 0);
    cx.drawImage(g, -CW / 2, -(CH - 8), CW, CH); cx.restore();
    // spin streaks: a bright ribbon behind each fist
    if(spinning && sp > .04 && sp < .98){
      const R = 26 + d.reach - 34, N = 14; cx.save(); cx.translate(f.x, f.y - bob); cx.lineCap = 'round'; cx.lineJoin = 'round';
      for(const gg of [-1, 1]) for(let i = 1; i <= N; i++){
        const p0 = yaw - f.face * (i - 1) / N * 1.5, p1 = yaw - f.face * i / N * 1.5, al = (1 - i / N) * .5 * Math.sin(sp * 3.1416);
        cx.strokeStyle = 'rgba(255,248,200,' + al.toFixed(3) + ')'; cx.lineWidth = 17 * (1 - i / N) + 3;
        cx.beginPath(); cx.moveTo(gg * Math.cos(p0) * R, -64 + GR.ry * -gg * Math.sin(p0) * R + 1.6 * R * 0); cx.lineTo(gg * Math.cos(p1) * R, -64 + GR.ry * -gg * Math.sin(p1) * R); cx.stroke();
      }
      cx.restore();
    }
    // wind rings while spinning + dust / rings / sparks
    if(JUICE.on && JUICE.wind && spinning && sp > .03 && sp < .97){
      const w = Math.sin(sp * 3.1416); cx.save(); cx.translate(f.x, f.y - bob); cx.lineCap = 'round'; cx.strokeStyle = '#fffbe0';
      for(const [yy, rr, ds] of [[-28, 1, 1], [-70, .85, -1], [-112, .65, 1]]){ cx.globalAlpha = .38 * w; cx.lineWidth = 3; cx.setLineDash([26, 40]); cx.lineDashOffset = -t * 520 * ds * f.face; cx.beginPath(); cx.ellipse(0, yy, (d.reach - 20) * rr, 12 * rr, 0, 0, 7); cx.stroke(); }
      cx.setLineDash([]); cx.restore();
    }
    if(JUICE.on) gDraw(cx, P, t);
    // Bear on his head: the normal ragdoll, sitting, drawn through a copy of the fighter (same trick as the quad / flip)
    const lift = (GR.lift) * k, hv = f.vy < -60 || (!f.gr && Z.hop);
    const b = Object.create(f); b.gr = true; b.vx = 0; b.vy = 0; b.atk = 0; b.stun = 0; b.frz = 0; b.rideB = {spin:spinning, hop:hv};
    const ctx = new Proxy(cx, {
      get: (c2, kk) => { const v = c2[kk]; if(kk === 'ellipse') return (...q) => { if(!(q[0] === 0 && q[1] === 1 && q[2] === 14 && q[3] === 3)) c2.ellipse(...q); }; return typeof v === 'function' ? v.bind(c2) : v; },
      set: (c2, kk, v) => { c2[kk] = v; return true; }
    });
    cx.save(); cx.translate(-7 * f.face + (spinning ? Math.sin(sp * 6.2832 * 2) * 3 : 0), -lift * (1 - sq) - bob + (hv ? -4 : 0)); cx.translate(f.x, f.y); cx.rotate(spinning ? Math.sin(sp * 6.2832 * GR.rev) * .09 : 0); cx.translate(-f.x, -f.y);
    const pa = (Math.PI / 2 - PRONE.tilt - (hv ? .12 : 0) + Math.sin(t * 2.6) * .02) * f.face;                  // lying on his stomach: a quarter turn forward around the middle of his body
    cx.translate(f.x, f.y - 26 + PRONE.dy); cx.rotate(pa); cx.translate(-f.x, -(f.y - 26));
    PRONE_ON = true; if(BREF) BREF.torso.len = TORSO_L + PRONE.torso;                      // lying down: a longer body = the head + arms sit at the front and the hips (legs) at the back
    try{ Body.draw(ctx, b, t); }finally{ PRONE_ON = false; if(BREF) BREF.torso.len = TORSO_L; } cx.restore();
    // time left (only while riding)
    if(Z.ph === 'ride'){
      const left = clamp(1 - Z.t / d.dur, 0, 1), bw = 54, by = f.y - GR.top - 76;
      cx.save(); cx.globalAlpha = .85; cx.fillStyle = 'rgba(0,0,0,.55)'; box(cx, f.x - bw / 2 - 2, by - 2, bw + 4, 8, 3, 'rgba(0,0,0,.55)', 0);
      box(cx, f.x - bw / 2, by, Math.max(2, bw * left), 4, 2, left < .25 ? '#ff7a4a' : '#ffd21f', 0); cx.restore();
    }
  }

  // ---------- ANIMATION ----------
  // key: lean/head/aN/eN/aF/eF/tN/kN/tF/kF (see body.js). 0 = hangs down, + = forward.
  function walkPose(ph, rn){                                 // rn: 0 = short bouncy walk, 1 = energetic run
    const s = Math.sin(ph), c = Math.cos(ph), bn = .5 - .5 * Math.cos(2 * ph);   // bn = body bounce on every step
    const amp = lerp(.58, .95, rn), sw = lerp(.7, 1.05, rn), kb = lerp(.8, 1.1, rn);
    return {lean:lerp(.1, .25, rn), head:-.03 - .04 * rn + Math.sin(2 * ph) * .035,
            aN:-s * sw, eN:lerp(.5, 1.1, rn) + .25 * c, aF:s * sw, eF:lerp(.5, 1.1, rn) - .25 * c,
            tN:s * amp + .1, kN:.25 + kb * Math.max(0, c) + bn * .14,
            tF:-s * amp + .1, kF:.25 + kb * Math.max(0, -c) + bn * .14};
  }
  const KEYS = ['lean','head','aN','eN','aF','eF','tN','kN','tF','kF'];
  const BELLY = {lean:0, head:-.05, aN:2.95, eN:.12, aF:2.8, eF:.15, tN:.04, kN:.08, tF:-.04, kF:.08};   // upright, arms straight up, legs straight down: drawn turned a quarter turn forward = belly-down dive, arms out front, legs behind
  const TUCK = {lean:.6, head:.3, aN:1.0, eN:2.1, aF:.8, eF:2.1, tN:1.4, kN:2.2, tF:1.15, kF:2.1};   // curled ball: knees up, arms hugging them
  const SIT = {lean:.15, head:0, aN:1.15, eN:.45, aF:1.05, eF:.45, tN:1.45, kN:1.5, tF:1.35, kF:1.4};   // sitting, hands on the handlebar
  const RIDE = {lean:.05, head:0, aN:1.0, eN:.5, aF:.9, eF:.5, tN:1.4, kN:1.55, tF:1.3, kF:1.5};   // sitting on Giant Shicka's head, hands on his knees, legs dangling
  // LYING ON HIS STOMACH on Giant Shicka's head: the whole body is turned a quarter turn forward (belly down, see giantRide) and these joint angles are in that turned space.
  // Torso straight, head tipped back so he looks at the enemy, arms reach forward over the edge, legs stretched out behind and kicking a little. TUNE: PRONE.* below.
  let PRONE_ON = false, BREF = null;                                                // true only while Bear is drawn lying on Giant Shicka (torso() shortens the body's back end so the legs come out BEHIND it, not out of his belly)
  const PRONE = {hipUp:4, torso:9, tilt:.22, dy:10, head:-.85, kick:.1, legDrop:.5};   // legDrop = leg swing sideways in the lying pose: NEGATIVE = legs trail straight back and tip up away from his stomach (never use + here, that folds the legs under his belly)
  const RIDE_PRONE = {lean:0, head:PRONE.head, aN:2.35, eN:.25, aF:2.15, eF:.3, tN:PRONE.legDrop, kN:.2, tF:PRONE.legDrop - .12, kF:.25};
  const RIDE_SPIN = {lean:.12, head:-.12, aN:2.9, eN:.25, aF:2.6, eF:.3, tN:1.5, kN:1.2, tF:1.2, kF:1.1};   // whee: both arms up
  const RIDE_HOP = {lean:.25, head:-.1, aN:2.3, eN:.3, aF:2.2, eF:.3, tN:1.2, kN:1.0, tF:1.0, kF:.9};      // holding on during a hop
  const blend = (a, b, w) => { KEYS.forEach(k => a[k] = lerp(a[k], b[k], w)); };

  Characters.art('bear', {
    body: {head:{r:8}, torso:{len:TORSO_L, w:TORSO_W}, uArm:{len:6.5, w:5.6}, fArm:{len:6, w:5.2}, hand:{r:3.4},
           thigh:{len:T, w:7.8}, shin:{len:SH, w:6.8}, foot:{len:8.5, w:5},
           headSink:0, shN:.5, shF:-4.5, belt:.1, noRings:true, outline:OUT, outlineW:1.5},
    colors: {shirt:FUR, limb:FUR, far:FUR_D, head:FUR, dark:FEET, hand:FUR, legs:FUR, legsFar:FUR_D},

    // FRONT FLIP (double jump). body.js treats art.draw as 'replace the ragdoll', so the normal ragdoll is drawn from here: step aside (art.draw removed for that one call),
    // then call Body.draw as usual. During the flip it is drawn through a copy of the fighter that stands in tuck pose (f.tuck) and rotated around its middle.
    draw(cx, f, t){
      const A = Characters.artOf('bear'), self = A.draw, s = (track(f, t), state(f));
      const p = (t - s.flipT) / FLIP_D;
      const flip = p >= 0 && p < 1 && !f.gr && !(f.stun > 0) && !(f.atk > 0) && !f.capturedBy;
      const belly = (f.bst || (f.bsLandT != null && t - f.bsLandT < .22 && !f.gr)) && !(f.stun > 0) && !f.capturedBy;   // BELLY STOMP: dive + the first moment of the bounce
      const base = cx.getTransform();                                          // the arena's own transform (before any flip)
      handNow = null;
      delete A.draw;
      try{
        if(f.gsr){ giantRide(cx, f, t); }
        else if(f.atv){
          const g = Object.create(f); g.gr = false; g.seat = true; g.vx = 0; g.vy = 0; g.atk = 0;
          const bob = Math.sin(t * 38) * 1.2;
          quad(cx, f, bob, false);
          cx.save(); cx.translate(-4 * f.face, -11 + bob); Body.draw(cx, g, t); cx.restore();
          quad(cx, f, bob, true);
        }
        else if(belly){
          const g = Object.create(f); g.gr = true; g.belly = true; g.vx = 0; g.atk = 0;                                 // same trick as the flip: a copy of the fighter drawn in the belly pose
          const ang = Math.PI / 2 * f.face, py = (f.rig ? f.rig.py : -9) - 9, lift = -26 - py;                             // a quarter turn forward (head first, belly down), pivot = middle of the body
          const ctx = new Proxy(cx, {
            get: (c, k) => { const v = c[k]; if(k === 'ellipse') return (...a) => { if(!(a[0] === 0 && a[1] === 1 && a[2] === 14 && a[3] === 3)) c.ellipse(...a); }; return typeof v === 'function' ? v.bind(c) : v; },
            set: (c, k, v) => { c[k] = v; return true; }
          });
          cx.save();
          cx.translate(0, lift); cx.translate(f.x, f.y + py); cx.rotate(ang); cx.translate(-f.x, -(f.y + py));
          Body.draw(ctx, g, t);
          cx.restore();
        }
        else if(!flip) Body.draw(cx, f, t);
        else {
          const g = Object.create(f); g.gr = true; g.tuck = true; g.vx = 0;                   // copy of the fighter: same rig / state, drawn in the tuck pose
          const e = p * p * (3 - 2 * p), ang = Math.PI * 2 * (e * .6 + p * .4) * f.face;       // one full forward turn (almost even speed)
          const py = (f.rig ? f.rig.py : -9) - 9, env = Math.min(1, p * 7, (1 - p) * 7), lift = (-26 - py) * env;   // pivot = middle of the curled body, kept at jump height
          const ctx = new Proxy(cx, {
            get: (c, k) => { const v = c[k]; if(k === 'ellipse') return (...a) => { if(!(a[0] === 0 && a[1] === 1 && a[2] === 14 && a[3] === 3)) c.ellipse(...a); }; return typeof v === 'function' ? v.bind(c) : v; },   // skip the ground shadow while airborne
            set: (c, k, v) => { c[k] = v; return true; }
          });
          cx.save();
          cx.translate(0, lift); cx.translate(f.x, f.y + py); cx.rotate(ang); cx.translate(-f.x, -(f.y + py));
          Body.draw(ctx, g, t);
          cx.restore();
        }
      } finally { A.draw = self; }
      handTrail(cx, f, t, base);
    },

    // idle / walk / run / landing. body.js only calls this on the ground and not while hurt, so the shared air + hurt poses stay untouched.
    pose(tg, f, t, run, K){
      if(f.rideB){                                              // on Giant Shicka's head: sits, hands up while it spins / hops
        const R = f.rideB, bb = Math.sin(t * 2.6), P = {...RIDE_PRONE, head:RIDE_PRONE.head + bb * .04};
        const kk = Math.sin(t * (R.spin ? 16 : R.hop ? 9 : 4.5)) * PRONE.kick * (R.spin ? 2.2 : 1);          // feet kick up and down while he lies there
        P.tN += kk; P.tF -= kk; P.kN += Math.max(0, -kk) * .5; P.kF += Math.max(0, kk) * .5; P.tN = Math.max(P.tN, .2); P.tF = Math.max(P.tF, .1);   // the feet swing up and down a little, but the legs always hang down from the hips
        if(R.hop){ P.aN = 2.9; P.aF = 2.8; P.eN = .15; P.eF = .2; P.tN -= .15; P.tF -= .15; }                  // hop: arms stretched out front, legs trail behind
        else if(R.spin){ P.aN = 2.2; P.aF = 2.6; P.eN = .8; P.eF = .3; }                                      // spin: one arm waves
        KEYS.forEach(j => tg[j] = P[j]); return;
      }
      if(f.seat){ KEYS.forEach(j => tg[j] = SIT[j]); return; }   // on the quad
      if(f.belly){ KEYS.forEach(j => tg[j] = BELLY[j]); return; }   // Belly Stomp
      if(f.tuck){ KEYS.forEach(j => tg[j] = TUCK[j]); return; }   // front flip: curled up
      track(f, t);
      const b = Math.sin(t * 2.2), ph = (f.rig && f.rig.phase) || 0;
      const th = .17;
      const IDLE = {lean:.06 + b * .015, head:Math.sin(t * 2.2 + .8) * .035,        // relaxed, gently breathing
                    aN:-.04 + b * .03, eN:.2, aF:-.16 - b * .03, eF:.26,
                    tN:th, kN:legK(th, STAND_Y), tF:-th, kF:legK(-th, STAND_Y)};
      const mv = clamp(run / .4, 0, 1), rn = clamp((run - .5) / .5, 0, 1);
      const P = IDLE;
      if(mv > 0) blend(P, walkPose(ph, rn), mv);
      // landing: knees bend + body dips, then a small bounce back up (k > 0 = squashed)
      const k = squash(f, t);
      if(k > 0 && f.gr){
        const kk = clamp(k, 0, 1), Y = lerp(STAND_Y, 10.6, kk), tn = .2 + .42 * kk, tf = -.2 - .16 * kk;
        blend(P, {lean:.16, head:-.06, aN:.6, eN:.3, aF:-.5, eF:.3, tN:tn, kN:legK(tn, Y), tF:tf, kF:legK(tf, Y)}, clamp(kk * 2.2, 0, 1) * (1 - mv * .6));
      }
      KEYS.forEach(j => tg[j] = P[j]);
    },

    // far arm (hits 2 + 4) and both arms (dive) are drawn OVER the body while punching, so the big fist is never hidden behind the torso
    farFront(f){ return f.atk > 0 && !!f.A && !f.A.skill && (f.A.step === 1 || f.A.step === 3 || f.A.step === 4); },

    // BASIC COMBO poses (skills.js combo): steps 0-3 = punches, left / right / left / right (near arm, far arm, near arm, far arm), step 4 = DIVE.
    // p = 0 -> 1 across the swing. Punch: arm winds back, drives straight forward, comes back; the other fist guards at the chin; small step in.
    // Dive: crouch, spring up with both arms swinging forward, body tipped head first, arms out front, legs trailing, then the landing squash comes from the shared landing code above.
    attack(tg, p, A, K){
      if(A.skill === 'trampoline' && A.tb){ tbPose(tg, A.tb, K); return; }   // Skill II poses itself from f.tb (not from p)
      if(A.skill === 'superjump' && A.shk){ shkPose(tg, A.shk, K); return; }   // Skill II poses itself from f.shk (not from p)
      const st = A.step || 0;
      if(st === 4){
        tg.lean = K(p, [[0,-.12],[.22,-.2],[.34,.9],[.5,1.4],[.85,1.45],[1,.5]]);
        tg.head = K(p, [[0,0],[.3,.1],[.5,-.25],[.85,-.25],[1,0]]);
        tg.aN = K(p, [[0,-.9],[.22,-1.1],[.34,2.4],[.5,1.85],[.85,1.75],[1,.4]]); tg.eN = K(p, [[0,.8],[.22,1.2],[.34,.2],[.5,.12],[.85,.15],[1,.9]]);
        tg.aF = K(p, [[0,-.7],[.22,-.9],[.34,2.5],[.5,1.95],[.85,1.85],[1,.4]]); tg.eF = K(p, [[0,.8],[.22,1.2],[.34,.2],[.5,.12],[.85,.15],[1,.9]]);
        const th = K(p, [[0,.5],[.22,.55],[.34,-.5],[.5,-1.0],[.85,-1.1],[1,.2]]), tf = K(p, [[0,-.15],[.22,-.1],[.34,-.7],[.5,-1.25],[.85,-1.3],[1,-.2]]);
        tg.tN = th; tg.kN = K(p, [[0,1.6],[.22,1.8],[.34,.8],[.5,.35],[.85,.3],[1,.5]]);
        tg.tF = tf; tg.kF = K(p, [[0,1.0],[.22,1.2],[.34,.8],[.5,.3],[.85,.25],[1,.5]]);
        return;
      }
      const hit = st % 2 === 0 ? 'N' : 'F', guard = hit === 'N' ? 'F' : 'N', big = st >= 2 ? 1 : 0;       // hits 1 + 3 = near arm, 2 + 4 = far arm; 3 + 4 a bit bigger
      tg['a' + hit] = K(p, [[0,.3],[.22,-.7 - .15 * big],[.45,1.55],[.7,1.5],[1,.3]]); tg['e' + hit] = K(p, [[0,1],[.22,2],[.45,.2],[.7,.25],[1,1]]);
      tg['a' + guard] = K(p, [[0,.5],[.25,.95],[.5,.55],[1,.45]]); tg['e' + guard] = K(p, [[0,1.6],[.25,2.1],[.5,2.0],[1,1.6]]);
      tg.lean = K(p, [[0,.08],[.22,-.12 - .04 * big],[.45,.32 + .06 * big],[.7,.26],[1,.08]]); tg.head = -tg.lean * .4;
      const a = K(p, [[0,.17],[.22,.05],[.45,.5],[.7,.45],[1,.17]]), b = K(p, [[0,-.17],[.22,-.38],[.45,-.5],[.7,-.45],[1,-.17]]);   // front leg steps in, back leg pushes off (both feet stay on the ground)
      tg.tN = a; tg.kN = legK(a, STAND_Y); tg.tF = b; tg.kF = legK(b, STAND_Y);
    },

    // chubby torso: round body + tan belly + the near backpack strap
    torso(cx, S, B, P, white){
      BREF = B; const L = B.torso.len, W = B.torso.w;
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean);
      cap(cx, {x:0, y:PRONE_ON ? -(W / 2 - PRONE.hipUp) : 0}, {x:0, y:-L}, W, white ? '#fff' : FUR, B.outlineW);
      if(!white){
        cx.fillStyle = TAN; cx.beginPath(); cx.ellipse(4.7, PRONE_ON ? -((W / 2 - PRONE.hipUp) + L) / 2 - .3 : -L / 2 - .3, 3.5, PRONE_ON ? (L - (W / 2 - PRONE.hipUp)) / 2 + 4.6 : L / 2 + 4.6, 0, 0, 7); cx.fill();   // belly (lying down the body is longer and starts AT the hips, so the legs leave from behind it)
        if(!PRONE_ON) cap(cx, {x:1.4, y:-L - 5}, {x:5.6, y:-L + 3.6}, 2.6, BLUE, 1);                                          // strap over the shoulder
      }
      cx.restore();
    },

    // SHICKA: same frame as the torso (pelvis origin, rotated by the lean) = they follow the upper body in every pose
    behind(cx, f, t, S, P){
      track(f, t);
      if(f.rideB) return;                                   // Giant Shicka is under him: no backpack bird
      const white = f.flash > 0;
      cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean);
      cx.translate(3, 9);                                   // Shicka sits on the back itself (it used to perch on top of the backpack)
      if(!(f.shGone || (f.shk && f.shk.sh))) shicka(cx, white);   // Skill II: gone while he holds it / after the throw, until the cooldown ends
    },

    // SHICKA FLYING (Skill II): a straight line, beak first, with a short yellow streak behind it. (s = {x, y, vx, vy, age, kind}; Bear has no other projectile.)
    shot(cx, s, t){
      if(s.kind !== 'shicka') return;
      const a = Math.atan2(s.vy || 0, s.vx || 1), ca = Math.cos(a), sa = Math.sin(a);
      cx.lineCap = 'round';
      for(let i = 1; i <= 4; i++){
        const k = i * 12; cx.globalAlpha = .42 - i * .08; cx.strokeStyle = i % 2 ? YEL : BEAK; cx.lineWidth = 10 - i * 1.8;
        cx.beginPath(); cx.moveTo(s.x - ca * k, s.y - sa * k); cx.lineTo(s.x - ca * (k + 9), s.y - sa * (k + 9)); cx.stroke();
      }
      cx.globalAlpha = 1; cx.translate(s.x, s.y); cx.rotate(a); if(ca < 0) cx.scale(1, -1);   // (flying left: mirror so Shicka is not upside down)
      shickaBig(cx, 0, 0, 0, false, 1.3);
    },

    front(cx, f, t, S, P){
      const white = f.flash > 0, s = state(f), tau = t - s.landT;
      head(cx, S, f, t, white);
      armOver(cx, S, white);
      const K = f.shk;                                                      
      if(K && K.sh && !K.thrown){
        const h = S.aN.hand, e = K.e || 0, ca = Math.cos(e), sa = Math.sin(e);
        if(K.ph === 'aim'){
          const L = K.d.shot.speed * K.d.shot.life, pu = .55 + .45 * Math.sin(t * 12), x0 = h.x + ca * 12, y0 = h.y - sa * 12;
          cx.save(); cx.lineCap = 'round'; cx.setLineDash([9, 8]); cx.lineWidth = 2.5;
          const g = cx.createLinearGradient(x0, y0, x0 + ca * L, y0 - sa * L); g.addColorStop(0, 'rgba(255,200,40,.9)'); g.addColorStop(.5, 'rgba(255,170,60,.45)'); g.addColorStop(1, 'rgba(255,170,60,0)');
          cx.strokeStyle = g; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x0 + ca * L, y0 - sa * L); cx.stroke(); cx.setLineDash([]);
          cx.globalAlpha = pu; cx.strokeStyle = '#ffd21f'; cx.lineWidth = 2; cx.beginPath(); cx.arc(h.x + ca * 8, h.y - sa * 8, 11, 0, 7); cx.stroke();
          cx.restore();
        }
        shickaBig(cx, h.x + ca * 7, h.y - sa * 7, -e, white, 1);
      }
      { const m = cx.getTransform(); handNow = [S.aF.hand, S.aN.hand].map(h => m.transformPoint({x:h.x, y:h.y})); }   // for the hand trails
      bigFists(cx, S, f, white);
      if(f.gr && tau >= 0 && tau < .3 && s.amp){                                      // landing dust ticks
        const a = (1 - tau / .3) * .85;
        cx.lineCap = 'round'; cx.strokeStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')'; cx.lineWidth = 1.5;
        for(const g of [-1, 1]){ cx.beginPath(); cx.moveTo(g * (11 + 26 * tau), -1.5); cx.lineTo(g * (15 + 26 * tau), -5.5); cx.stroke(); }
      }
    }
  });
})();