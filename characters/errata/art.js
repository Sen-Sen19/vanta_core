// ERRATA art - The Glitch in the Matrix (REWORK).
// A human woman (NOT a shadow figure): visible face, black hair with a cyan glitch streak, black futuristic jacket / bodysuit / boots,
// and glitch effects all over her: an RGB-split ghost of her whole body, scan-line tears, pixel dropouts, rising data bits and a stepped,
// pixelated coat hem. The glitch gets stronger when she attacks, gets hit, rewinds, blinks and during SYSTEM OVERRIDE.
// WEAPON: the NULL EDGE = TWO white, glitchy, semi-long DAGGERS, one in each hand, always held (idle too) (drawDagger): faint RGB-split fringe, jagged flicker, glitch slices, pixels dropping off, and a sweep ribbon behind the near one while she attacks.
// Poses (see skills.js): DAGGER combo (right hack / left backhand / double slam / cross skip), NULL SLASH (hold: raise + load, then cut), Skip Frame, Access Violation, SYSTEM OVERRIDE (arms up, legs keep running so she can move while she casts).
// Uses the shared ragdoll (body.js) through hooks only: body, colors, torso, foot, behind, front, pose, air, hurt, spring, attack, shot.
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const fr = x => x - Math.floor(x);
  const hash = n => fr(Math.sin(n * 127.1 + 311.7) * 43758.5453);
  const GG = () => (typeof G !== 'undefined' && G) ? G : null;
  const now = () => { const g = GG(); return g ? g.t : performance.now() / 1000; };
  const state = f => f.erState || (f.erState = {air:false, vy:0, pvy:0, landT:-9, dip:0});
  const PAL = {ink:'#0a0a11', cloth:'#12121b', cloth2:'#1b1b2a', out:'#10283d', cyan:'#00f0ff', mag:'#ff3cd2', white:'#e9f7ff',
               skin:'#f0cdb6', skinSh:'#c99a82', lip:'#c2185b', hair:'#07070c', hairHi:'#182636'};
  const G0 = {lean:.08, aN:.22, eN:.46, aF:-.12, eF:.48, tN:.22, kN:.20, tF:-.18, kF:.20};   // ready stance (the base of every pose below)
  let CUR = null;                                                                               // this fighter's visual state, set in behind() and read by the torso hook

  // glitch event strength 0..1 for one slot (seed). Rarer / shorter at low intensity gi, a pure function of time (no allocation, no Math.random).
  function gAmt(t, seed, gi){
    const per = 1.15 - .75 * gi, len = .09 + .07 * gi, x = t / per + seed * .37, k = Math.floor(x), ph = (x - k) * per;
    if(hash(k * 3.1 + seed) > .5 + .45 * gi) return 0;
    return ph < len ? 1 - ph / len * .5 : 0;
  }
  const gSgn = (t, seed) => hash(Math.floor(t * 9) + seed) > .5 ? 1 : -1;

  function vis(f, t, dt){   // per-fighter smoothed glitch intensity
    const v = f.erVis || (f.erVis = {gi:.2, white:false}), g = GG(), A = f.A;
    let tg = .2 + clamp(Math.abs(f.vx || 0) / 400, 0, .25);
    if(f.atk > 0 && A) tg = .75;
    if((A && A.skill === 'sysoverride') || (g && g.sov && g.sov.src === f)) tg = 1;
    if(f.stun > 0) tg = 1;
    if(f.rw) tg = Math.max(tg, .7);
    if(f.pk) tg = Math.max(tg, .85);
    if(f.blinkT != null && t - f.blinkT < .3) tg = 1;
    v.gi += (tg - v.gi) * clamp(dt * 8, 0, 1);
    v.white = f.flash > 0;
    return v;
  }

  const rc = (cx, x, y, w, h, col, a) => { cx.globalAlpha = a == null ? 1 : a; cx.fillStyle = col; cx.fillRect(x, y, w, h); cx.globalAlpha = 1; };
  const ln = (cx, x0, y0, x1, y1, col, w, a) => { cx.globalAlpha = a == null ? 1 : a; cx.strokeStyle = col; cx.lineWidth = w; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke(); cx.globalAlpha = 1; };
  function poly(cx, pts, fill, stroke, sw, a){   // pts = [x, y, x, y, ...]
    cx.globalAlpha = a == null ? 1 : a; cx.beginPath(); cx.moveTo(pts[0], pts[1]);
    for(let i = 2; i < pts.length; i += 2) cx.lineTo(pts[i], pts[i + 1]);
    cx.closePath(); if(fill){ cx.fillStyle = fill; cx.fill(); } if(stroke){ cx.strokeStyle = stroke; cx.lineWidth = sw || 1; cx.lineJoin = 'round'; cx.stroke(); }
    cx.globalAlpha = 1;
  }

  // the whole skeleton as flat capsules in one colour: used for the RGB-split ghosts and the Frame Skip afterimages
  function ghost(cx, S, ox, oy, col, a){
    cx.save(); cx.translate(ox, oy); cx.globalAlpha = a;
    const cap = (p, q, w) => Body.capsule(cx, p, q, w, col);
    cap(S.pel, S.sh, 8.6); cap(S.aN.s, S.aN.el, 3.6); cap(S.aN.el, S.aN.hand, 3.2); cap(S.aF.s, S.aF.el, 3.4); cap(S.aF.el, S.aF.hand, 3);
    cap(S.lN.hip, S.lN.knee, 5); cap(S.lN.knee, S.lN.ankle, 4.2); cap(S.lF.hip, S.lF.knee, 4.6); cap(S.lF.knee, S.lF.ankle, 3.8);
    cx.fillStyle = col; cx.beginPath(); cx.arc(S.head.x, S.head.y, 6, 0, 7); cx.fill();
    cx.restore();
  }

  // long black hair behind the head: sharp, stepped ends, a cyan glitch layer underneath, a little sway
  function hairBack(cx, f, S, v, t){
    const rot = S.lean + (f.rig && f.rig.j && f.rig.j.head ? f.rig.j.head.a : 0);
    const sway = Math.sin(t * 2.1) * .9 - clamp((f.vx || 0) * f.face, -320, 320) * .014 - (f.gr ? 0 : clamp(f.vy || 0, -400, 400) * -.004);
    const X = (x, y) => x + sway * clamp((y - 3) / 10, 0, 1.6);
    const P = [[-2, -6.4], [-7.2, -4.5], [-9.6, 0], [-10.8, 7], [-9.6, 12.5], [-7.6, 11], [-6.6, 16.5], [-4.6, 12.8], [-3, 15], [-2, 8], [1, 4]];
    cx.save(); cx.translate(S.head.x, S.head.y); cx.rotate(rot);
    const flat = []; P.forEach(p => { flat.push(X(p[0], p[1]), p[1]); });
    poly(cx, flat, v.white ? '#fff' : PAL.hair, null);
    const Q = [[-6, 2], [-8.4, 9], [-7.2, 14], [-5.4, 8.5]], q2 = []; Q.forEach(p => { q2.push(X(p[0], p[1]), p[1]); });
    if(!v.white) poly(cx, q2, PAL.cyan, null, 0, .85);
    cx.restore();
  }

  // face + hair cap + fringe + headset, drawn over the default head (it covers the default visor)
  function headFront(cx, S, rot, v, t){
    const W = v.white, ga = gAmt(t, 5, v.gi), r = 5.6;
    cx.save(); cx.translate(S.head.x, S.head.y); cx.rotate(rot);
    cx.fillStyle = W ? '#fff' : PAL.skin; cx.beginPath(); cx.arc(0, 0, r + .2, 0, 7); cx.fill();
    cx.strokeStyle = PAL.out; cx.lineWidth = 1.1; cx.beginPath(); cx.arc(0, 0, r + .2, 0, 7); cx.stroke();
    if(!W){
      cx.fillStyle = PAL.skinSh; cx.globalAlpha = .45; cx.beginPath(); cx.ellipse(1.2, 3.8, 4.2, 1.8, 0, 0, 7); cx.fill(); cx.globalAlpha = 1;   // soft jaw shadow
      rc(cx, 1.4, 1.5, 1.2, 1.2, PAL.cyan, .9); rc(cx, 2.6, 2.4, 1, 1, PAL.mag, .8);                                                           // two "digital freckles"
      ln(cx, 5.3, .6, 5.9, 1.7, PAL.skinSh, .9, .9);                                                                                          // nose
      ln(cx, 3.5, 3.1, 5, 3, PAL.lip, 1.2);                                                                                                    // lips
      ln(cx, 1.2, -1.9, 4.1, -1.6, PAL.hair, 1);                                                                                               // brow
      rc(cx, 2, -.9, 2.8, 1.6, '#0b1a24');                                                                                                     // eye
      const sp = ga > .4 ? gSgn(t, 5) * .9 : 0;
      rc(cx, 2.9 + sp, -.8, 1.6, 1.3, ga > .4 ? PAL.mag : PAL.cyan); rc(cx, 3.9, -.8, .8, .6, '#fff', .95);                                  // glowing iris (flashes magenta on a glitch)
      cx.fillStyle = PAL.cloth2; cx.beginPath(); cx.arc(-1.2, 1.1, 1.5, 0, 7); cx.fill(); rc(cx, -1.6, .7, 1, 1, PAL.cyan, .95);              // headset ear module + LED
    }
    // hair cap + side-swept fringe
    poly(cx, [4.9, -1.5, 3.6, -5.6, -.5, -7.1, -5.4, -5.8, -7.2, -1, -6.2, 3.8, -3.2, .4, 0, -2.4, 2.8, -2.1], W ? '#fff' : PAL.hair, null);
    if(!W){
      ln(cx, 3.9, -4.9, -1.2, -6.3, PAL.cyan, 1, .9); ln(cx, 4.6, -2.6, 2.4, -3.2, PAL.mag, .8, .8);
      if(ga > .3) rc(cx, -2, -6.6 + gSgn(t, 8) * .6, 6, 1.1, PAL.cyan, .8);                                                                      // the hair tears sideways on a glitch
    }
    cx.restore();
  }

  // near arm gear (over the sleeve): cyan stripe, magenta wrist band, black glove with knuckle LEDs, angular shoulder plate
  function armGear(cx, A, v, plate){
    if(v.white) return;
    const s = A.s, e = A.el, h = A.hand, fx = h.x - e.x, fy = h.y - e.y, fl = Math.hypot(fx, fy) || 1, nx = -fy / fl, ny = fx / fl;
    ln(cx, e.x + fx * .22 + nx * 1.3, e.y + fy * .22 + ny * 1.3, e.x + fx * .72 + nx * 1.3, e.y + fy * .72 + ny * 1.3, PAL.cyan, .9, .85);
    ln(cx, e.x + fx * .74 - nx * 1.8, e.y + fy * .74 - ny * 1.8, e.x + fx * .74 + nx * 1.8, e.y + fy * .74 + ny * 1.8, PAL.mag, 1.2, .95);
    cx.fillStyle = PAL.cloth; cx.beginPath(); cx.arc(h.x, h.y, 2.7, 0, 7); cx.fill();
    rc(cx, h.x - 1.2, h.y - 1.8, 1, 1, PAL.cyan, .95); rc(cx, h.x + .3, h.y - 1.9, 1, 1, PAL.cyan, .95);
    if(plate) poly(cx, [s.x - 4.2, s.y - 1.4, s.x + .8, s.y - 4, s.x + 5.2, s.y - 1.4, s.x + 3.8, s.y + 2.2, s.x - 2.4, s.y + 3], PAL.cloth2, PAL.cyan, .7, 1);
  }

  const farFrontOf = f => { const A = f.A; return !!(f.atk > 0 && A && ((!A.skill || A.skill === 'packet' || A.skill === 'rewind' || A.skill === 'nullslash' || A.skill === 'accessviol'))); };

  // ---- THE NULL EDGE: a blade of unstable data in her near hand ----
  const bladeOn = f => { const A = f.A; return !!(f.atk > 0 && A && ((!A.skill && !A.isEcho) || A.skill === 'nullslash')); };
  // TWO DAGGERS (white, glitchy, semi long): one in each hand, ALWAYS held (idle too). Attacking only makes them longer and adds the sweep ribbon of the near one.
  function drawDagger(cx, f, S, t, which){
    const near = which === 'N', arm = near ? S.aN : S.aF, dt = f._erDt || .016, on = bladeOn(f), key = near ? 'erAtk' : 'erAtkF';
    f[key] = clamp((f[key] || 0) + (on ? dt * 14 : -dt * 5), 0, 1);                        // 0 = idle grip, 1 = attacking
    const at = f[key], tk = near ? 'erTr' : 'erTrF', tr = f[tk] || (f[tk] = []);
    while(tr.length && t - tr[0].t > .2) tr.shift();
    const h = arm.hand, e = arm.el; let dx = h.x - e.x, dy = h.y - e.y; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const th = -.6 * (1 - at), co = Math.cos(th), si = Math.sin(th), rx = dx * co - dy * si, ry = dx * si + dy * co; dx = rx; dy = ry;   // idle grip: the dagger points forward, not along the dangling forearm
    const nx = -dy, ny = dx, k = near && f.ov && f.A && f.A.skill === 'nullslash' ? (f.ov.k || 0) : 0, Lb = (near ? 24 + 12 * at : 21 + 9 * at) + 16 * k;
    const bx = h.x + dx * 2, by = h.y + dy * 2, tx = h.x + dx * (2 + Lb), ty = h.y + dy * (2 + Lb);
    {
      if(on && (!tr.length || tr[tr.length - 1].t !== t)){ tr.push({t, tx: f.x + tx * f.face, ty: f.y + ty, bx: f.x + (h.x + dx * 12) * f.face, by: f.y + h.y + dy * 12}); if(tr.length > 18) tr.shift(); }
      // ribbon: the surface the dagger swept (white core, faint cyan / magenta fringe), only while she attacks
      if(tr.length > 1){
        cx.save(); cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
        const L = (x, y) => [(x - f.x) * f.face, y - f.y], strong = f.A && f.A.skill === 'nullslash' ? 1.25 : 1;
        for(let i = 1; i < tr.length; i++){
          const a1 = tr[i - 1], b1 = tr[i], al = (1 - clamp((t - b1.t) / .2, 0, 1)) * strong;
          if(Math.abs(b1.tx - a1.tx) + Math.abs(b1.ty - a1.ty) > 170) continue;
          const A1 = L(a1.bx, a1.by), A2 = L(a1.tx, a1.ty), B1 = L(b1.bx, b1.by), B2 = L(b1.tx, b1.ty);
          cx.fillStyle = 'rgba(255,255,255,' + (al * .2) + ')'; cx.beginPath(); cx.moveTo(A1[0], A1[1]); cx.lineTo(A2[0], A2[1]); cx.lineTo(B2[0], B2[1]); cx.lineTo(B1[0], B1[1]); cx.closePath(); cx.fill();
          cx.strokeStyle = 'rgba(255,60,210,' + (al * .55) + ')'; cx.lineWidth = 2 * al + .4; cx.beginPath(); cx.moveTo(A2[0] + 1.5, A2[1]); cx.lineTo(B2[0] + 1.5, B2[1]); cx.stroke();
          cx.strokeStyle = 'rgba(0,240,255,' + (al * .55) + ')'; cx.lineWidth = 2 * al + .4; cx.beginPath(); cx.moveTo(A2[0] - 1.5, A2[1]); cx.lineTo(B2[0] - 1.5, B2[1]); cx.stroke();
          cx.strokeStyle = 'rgba(255,255,255,' + (al * .95) + ')'; cx.lineWidth = 1.4; cx.beginPath(); cx.moveTo(A2[0], A2[1]); cx.lineTo(B2[0], B2[1]); cx.stroke();
        }
        cx.restore();
      }
    }
    const sd = near ? 0 : 50, jig = Math.floor(t * 22) + sd, M = 6;
    const poly = (ox, oy, col, al, wk) => {   // the dagger: a short guard end and a pointed tip, with a jagged flickering edge
      cx.fillStyle = col; cx.globalAlpha = al; cx.beginPath();
      for(let j = 0; j <= M; j++){ const u = j / M, hw = (2.7 * (1 - Math.pow(u, 1.7)) + .25) * wk * (1 + (hash(jig + j * 1.7) - .5) * .5); cx[j ? 'lineTo' : 'moveTo'](bx + dx * Lb * u + ox + nx * hw, by + dy * Lb * u + oy + ny * hw); }
      for(let j = M; j >= 0; j--){ const u = j / M, hw = (2.7 * (1 - Math.pow(u, 1.7)) + .25) * wk * (1 + (hash(jig + j * 2.9 + 40) - .5) * .5); cx.lineTo(bx + dx * Lb * u + ox - nx * hw, by + dy * Lb * u + oy - ny * hw); }
      cx.closePath(); cx.fill(); cx.globalAlpha = 1;
    };
    cx.save(); cx.globalCompositeOperation = 'lighter';
    const gr = 6 + 10 * k + 3 * at, g = cx.createRadialGradient(tx, ty, 0, tx, ty, gr); g.addColorStop(0, 'rgba(255,255,255,' + (.3 + .35 * at + .3 * k) + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(tx, ty, gr, 0, 7); cx.fill();                  // soft white glow at the tip
    poly(1.3, .7, '#ff3cd2', .4, 1.1); poly(-1.3, -.7, '#00f0ff', .4, 1.1);                  // RGB-split fringe (faint, so the dagger still reads WHITE)
    cx.restore();
    poly(0, 0, '#ffffff', .97, .85);                                                          // the white blade
    ln(cx, bx + dx * 2, by + dy * 2, bx + dx * Lb * .85, by + dy * Lb * .85, 'rgba(190,225,255,1)', .6, .55);   // faint steel-blue spine
    if(hash(Math.floor(t * 9) + sd + 3.1) > .7){   // GLITCH SLICE: a piece of the dagger jumps sideways for a moment
      const u0 = .2 + hash(Math.floor(t * 9) + sd) * .4, u1 = u0 + .28, o = (hash(Math.floor(t * 9) + sd + 7) > .5 ? 1 : -1) * 3;
      ln(cx, bx + dx * Lb * u0 + nx * o, by + dy * Lb * u0 + ny * o, bx + dx * Lb * u1 + nx * o, by + dy * Lb * u1 + ny * o, '#ffffff', 1.5, .85);
      ln(cx, bx + dx * Lb * u0 + nx * o * 1.8, by + dy * Lb * u0 + ny * o * 1.8, bx + dx * Lb * u1 + nx * o * 1.8, by + dy * Lb * u1 + ny * o * 1.8, o > 0 ? PAL.cyan : PAL.mag, 1, .6);
    }
    ln(cx, bx - nx * 3, by - ny * 3, bx + nx * 3, by + ny * 3, '#ffffff', 1.5, .95);          // small crossguard
    for(let i = 0; i < 3; i++){                                                              // white pixels dropping off the edge
      const ph = fr(t * 2.2 + i * .33 + sd), u = hash(i * 3.3 + Math.floor(t * 2.2 + i * .33 + sd)), sg = i % 2 ? 1 : -1;
      rc(cx, bx + dx * Lb * u + nx * ph * 7 * sg - .7, by + dy * Lb * u + ny * ph * 7 * sg - .7 + ph * 5, 1.5, 1.5, i === 1 ? PAL.cyan : '#ffffff', (1 - ph) * .8);
    }
  }
  Characters.art('errata', {
    body: {
      head: {r: 5.6}, torso: {len: 15, w: 8}, uArm: {len: 11, w: 3.6}, fArm: {len: 11, w: 3.2}, hand: {r: 2.5},
      thigh: {len: 12, w: 4.8}, shin: {len: 12, w: 4.0}, foot: {len: 7, w: 3}, belt: 3,
      outline: PAL.out, outlineW: 1.1     // a deep blue-steel rim keeps the black outfit readable on dark stages
    },
    colors: {shirt: PAL.ink, limb: PAL.cloth, far: '#09090f', head: PAL.skin, dark: '#0a0a10', hand: PAL.cloth, legs: '#101018', legsFar: '#08080e'},

    // far arm (her RIGHT) is drawn in front while it is the striking / supporting one
    farFront: farFrontOf,

    // TORSO: bodysuit + cropped black tech jacket, high collar, glitching cyan seam, belt, and a two-piece coat hem with a stepped pixel edge
    torso(cx, S, B, P, white){
      const v = CUR || {gi:.2, white}, W = white, t = now(), ga = gAmt(t, 3, v.gi), d = ga > .3 ? gSgn(t, 3) * 1.4 : 0;
      Body.capsule(cx, S.pel, S.sh, B.torso.w + B.outlineW * 2, B.outline); Body.capsule(cx, S.pel, S.sh, B.torso.w, W ? '#fff' : PAL.ink);
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean);
      const sway = Math.sin(t * 2.2) * .7;
      // coat hem: two angular tails hanging over the hips, the bottom edge falls apart into pixel steps
      poly(cx, [-4.4, -3, -.4, -3, -.4 + sway * .3, 3, -1.4 + sway * .5, 3, -1.4 + sway * .6, 6.5, -2.8 + sway * .7, 6.5, -2.8 + sway * .8, 10, -5 + sway, 10, -5, 4], W ? '#fff' : PAL.cloth, PAL.out, .8);
      poly(cx, [.4, -3, 4.8, -3, 5.2 + sway * .3, 2, 4 + sway * .5, 2, 4 + sway * .6, 5.5, 2.4 + sway * .7, 5.5, 2.4 + sway * .7, 8], W ? '#fff' : PAL.cloth2, PAL.out, .8);
      if(!W){
        ln(cx, -4.6, 4, -5, 10, PAL.cyan, .8, .8);
        const k = Math.floor(t * 7);
        for(let i = 0; i < 3; i++) rc(cx, -6 + hash(k + i * 3) * 8, 9 + hash(k + i * 5) * 5, 1.6, 1.6, i % 2 ? PAL.mag : PAL.cyan, .55 * (1 - i * .2));   // pixels falling off the hem
      }
      // jacket
      poly(cx, [-4.7, -14.6, 5, -14.6, 5.6, -8, 4.8, -3, -4.2, -3, -5, -8], W ? '#fff' : PAL.cloth, PAL.out, .8);
      if(!W){
        poly(cx, [-1.6, -12.8, 3.6, -12.8, 3.2, -8.6, -1.2, -9.6], PAL.cloth2, null);
        ln(cx, -1.6, -9.6, 3.2, -8.6, PAL.mag, .8, .85);
        ln(cx, 2.4 + d, -14.2, 2.1 + d, -11.4, PAL.cyan, 1, .95); ln(cx, 1.9 - d, -9.6, 1.7 - d, -6.8, PAL.cyan, 1, .9); ln(cx, 1.6 + d, -5.2, 1.5 + d, -3.4, PAL.cyan, 1, .85);   // seam, broken into glitching segments
        ln(cx, -4.7, -14.4, 5, -14.4, PAL.out, 1);
        poly(cx, [-3.2, -14.4, 3.8, -14.4, 3, -18.2, -2.4, -17.2], PAL.ink, PAL.cyan, .6, .55);                                   // high angular collar
        rc(cx, -4.8, -3.3, 10, 2.4, '#07070c'); rc(cx, 1, -3, 2.8, 1.8, PAL.cyan, .95);                                        // belt + buckle
        if(ga > .3){ const y = -12 + hash(Math.floor(t * 20)) * 8; rc(cx, -6 + d * 2, y, 12, 1.6, PAL.cyan, .7); rc(cx, -5 - d * 2, y + 2.4, 12, 1.2, PAL.mag, .6); }       // a scan line tears the jacket
      }
      cx.restore();
    },

    // BOOTS: black, angular, glowing cyan sole line
    foot(cx, leg, P, white, f, far){
      const phi = leg.planted ? 0 : clamp(-leg.sa * .5, -.8, .8), lift = leg.planted ? clamp((leg.hip.x - leg.ankle.x - 2) * .12, 0, 3.5) : 0;
      const a = {x: leg.ankle.x - 1.5, y: leg.ankle.y - lift}, b = {x: leg.ankle.x + 5.6 * Math.cos(phi), y: leg.ankle.y + 5.6 * Math.sin(phi)};
      const m = {x: a.x + (leg.knee.x - a.x) * .55, y: a.y + (leg.knee.y - a.y) * .55}, col = white ? '#fff' : (far ? '#07070c' : '#0c0c14');
      Body.capsule(cx, m, a, 5.2 + 2.2, PAL.out); Body.capsule(cx, m, a, 5.2, col);
      Body.capsule(cx, a, b, 4.4 + 2.2, PAL.out); Body.capsule(cx, a, b, 4.4, col);
      if(!white){
        ln(cx, a.x - 1, a.y + 2.1, b.x + 1, b.y + 2.1, PAL.cyan, 1, .95);                                  // sole light
        ln(cx, m.x - 2.4, m.y, m.x + 2.4, m.y, PAL.mag, 1, .8);                                              // cuff light
        const v = CUR; if(v && gAmt(now(), far ? 61 : 62, v.gi) > .35) rc(cx, b.x - 2, b.y - 2.4, 4, 1.3, PAL.cyan, .9);   // toe flicker
      }
    },

    // MOVEMENT personality (idle, run, air, knockback): light, slightly tilted, long strides
    pose(tg, f, t, run, K){
      const s = state(f);
      const ph = (f.rig && f.rig.phase) || 0;
      const sn = Math.sin(ph), cs = Math.cos(ph);
      const b = Math.sin(t * 1.8);

      if(s.air){ s.air = false; s.landT = t; s.dip = clamp(Math.abs(s.vy) / 600, .2, .6); }

      // IDLE: Slightly tilted posture (delicate tilt of head and torso, light resting arms)
      const IDLE = {
        lean: .08 + b * .015,
        head: -.07 + Math.sin(t * 1.8 + .5) * .03,
        aN: .18 + b * .03, eN: .42,
        aF: -.12 - b * .03, eF: .45,
        tN: .22, kN: .20 + (.5 + .5 * Math.sin(t * 3.6)) * .04,
        tF: -.18, kF: .20 + (.5 + .5 * Math.sin(t * 3.6 + 1.6)) * .04
      };

      // RUN: Lean forward with quick steps, long light strides
      const RUN = {
        lean: .36 + .03 * Math.cos(2 * ph),
        head: -.04,
        aN: -sn * .85, eN: .85 + .25 * cs,
        aF: sn * .85, eF: .85 - .25 * cs,
        tN: sn * 1.05 + .08, kN: .22 + 1.05 * Math.max(0, cs),
        tF: -sn * 1.05 + .08, kF: .22 + 1.05 * Math.max(0, -cs)
      };

      for(const k in IDLE) tg[k] = lerp(IDLE[k], RUN[k], run);

      // Light landing recovery
      const q = (t - s.landT) / .26;
      if(q < 1 && K){
        const d = K(q, [[0, 0], [.2, 1], [1, 0]]) * s.dip;
        tg.kN += .35 * d; tg.kF += .35 * d; tg.lean += .16 * d;
        return {k: 220, d: 20};
      }

      return {k: 160, d: 15};
    },

    // Air: Lightweight takeoff, flexible limbs in the fall
    air(tg, f, t){
      const s = state(f);
      s.air = true; s.vy = f.vy; s.pvy = f.vy;
      const m = clamp((f.vy + 240) / 480, 0, 1);
      tg.lean = lerp(.12, .04, m);
      tg.head = -.06;
      tg.aN = lerp(1.9, 1.2, m); tg.eN = .38;
      tg.aF = lerp(1.5, -0.7, m); tg.eF = .42;
      tg.tN = lerp(.60, .28, m); tg.kN = lerp(.85, .32, m);
      tg.tF = lerp(-.2, -.32, m); tg.kF = lerp(.55, .24, m);
      return {k: 140, d: 13};
    },

    // Knockback: Noticeable displacement due to low mass, quick re-stabilization
    hurt(tg, f, t){
      const hs = f.vx * f.face >= 0 ? 1 : -1;
      const q = clamp(f.stun / .26, 0, 1), r = 1 - q;
      tg.lean = .6 * hs * q + .08 * r;
      tg.head = -.45 * hs * q;
      tg.aN = -1.8 * hs * q + .3 * r; tg.eN = .5;
      tg.aF = -1.3 * hs * q + .2 * r; tg.eF = .6;
      tg.tN = -.6 * hs * q + .35 * r; tg.kN = .45;
      tg.tF = .6 * hs * q - .2 * r;   tg.kF = .45;
      return {k: 80 + 100 * r, d: 7 + 8 * r};
    },

    // SPRING per phase: snappy on the strike, slower on the wind-up
    spring(p, A){
      if(A.skill === 'sysoverride') return p > .55 ? {k:1000, d:50} : {k:240, d:24};   // (unchanged) slow raise, hard snap out
      if(A.skill === 'rewind') return p > .6 ? {k:1100, d:55} : {k:300, d:26};
      if(A.skill === 'corruptedsector') return p > .45 && p < .78 ? {k:1000, d:55} : {k:280, d:26};
      if(A.skill === 'packet' || A.skill === 'accessviol') return {k:420, d:30};
      if(A.skill === 'nullslash') return A.ovrec ? {k:1100, d:54} : {k:380, d:28};
      if(A.skill === 'skipframe') return {k:900, d:46};
      return p > .2 && p < .78 ? {k:1100, d:58} : {k:300, d:26};
    },

    // ATTACK POSES. angles: 0 = hanging down, ~1.57 = forward, ~2.1 = up-forward. N = near arm / leg = her LEFT, F = far = her RIGHT.
    attack(tg, p, A, K){
      // ULTIMATE - SYSTEM OVERRIDE (unchanged): both arms rise overhead, hold, then snap wide open
      if(A.skill === 'sysoverride'){
        tg.aN = K(p, [[0, G0.aN], [.45, 2.95], [.65, 3.0], [.8, 1.7], [1, G0.aN]]); tg.eN = K(p, [[0, G0.eN], [.45, .15], [.65, .12], [.8, .1], [1, G0.eN]]);
        tg.aF = K(p, [[0, G0.aF], [.45, 2.75], [.65, 2.85], [.8, 1.5], [1, G0.aF]]); tg.eF = K(p, [[0, G0.eF], [.45, .2], [.65, .15], [.8, .1], [1, G0.eF]]);
        tg.lean = K(p, [[0, G0.lean], [.45, -.25], [.65, -.3], [.8, .15], [1, G0.lean]]); tg.head = -tg.lean * .4;
        return;   // (legs are left alone on purpose: she can WALK and JUMP while she casts, so the run / air legs keep playing)
      }
      // SKILL I - REWIND: arms cross over the chest while she records, then snap open as reality rewinds
      if(A.skill === 'rewind'){
        tg.aN = K(p, [[0, G0.aN], [.35, .9], [.6, .9], [.85, -.6], [1, G0.aN]]); tg.eN = K(p, [[0, G0.eN], [.35, 2.3], [.6, 2.3], [.85, .2], [1, G0.eN]]);
        tg.aF = K(p, [[0, G0.aF], [.35, .75], [.6, .75], [.85, -1.0], [1, G0.aF]]); tg.eF = K(p, [[0, G0.eF], [.35, 2.2], [.6, 2.2], [.85, .3], [1, G0.eF]]);
        tg.lean = K(p, [[0, G0.lean], [.35, .26], [.6, .26], [.85, -.14], [1, G0.lean]]); tg.head = K(p, [[0, 0], [.35, -.1], [.6, -.1], [.85, .25], [1, 0]]);
        tg.tN = K(p, [[0, G0.tN], [.35, .4], [.85, .2], [1, G0.tN]]); tg.kN = K(p, [[0, G0.kN], [.35, .7], [.85, .25], [1, G0.kN]]); tg.tF = -.3; tg.kF = .35;
        return;
      }
      // SKILL II - CORRUPTED SECTOR: the near hand rises, then slams down toward the ground target in a crouch
      if(A.skill === 'corruptedsector'){
        tg.aN = K(p, [[0, G0.aN], [.3, 2.5], [.5, 2.6], [.7, .8], [1, G0.aN]]); tg.eN = K(p, [[0, G0.eN], [.3, .3], [.5, .2], [.7, .1], [1, G0.eN]]);
        tg.aF = K(p, [[0, G0.aF], [.5, -.5], [.7, .4], [1, G0.aF]]); tg.eF = K(p, [[0, G0.eF], [.5, 1.2], [1, G0.eF]]);
        tg.lean = K(p, [[0, G0.lean], [.3, -.2], [.5, -.25], [.7, .46], [1, G0.lean]]); tg.head = -tg.lean * .3;
        tg.tN = K(p, [[0, G0.tN], [.5, .3], [.7, .7], [1, G0.tN]]); tg.kN = K(p, [[0, G0.kN], [.5, .4], [.7, 1.0], [1, G0.kN]]);
        tg.tF = K(p, [[0, G0.tF], [.7, -.5], [1, G0.tF]]); tg.kF = K(p, [[0, G0.kF], [.7, .5], [1, G0.kF]]);
        return;
      }
      // HELD KEY - NULL SLASH: the blade is raised overhead and loaded (she leans back and bends her knees deeper the fuller it is), then it comes DOWN in a hard forward cut
      if(A.skill === 'nullslash'){
        const k = A.ovk || 0, up = clamp(1.55 + (A.aimEl || 0), .35, 2.95);   // up = the arm angle that points along the AIM (any direction)
        if(A.ovrec){ tg.aN = clamp(up + .1, .3, 3.05); tg.eN = .05; tg.aF = -.5; tg.eF = .9; tg.lean = .4; tg.head = -.15; tg.tN = .9; tg.kN = .5; tg.tF = -.7; tg.kF = .3; return; }   // the blade ends on the cut line
        tg.aN = clamp(up + .7 + .2 * k, .4, 3.05); tg.eN = .45; tg.aF = .75; tg.eF = 1.9; tg.lean = -.1 - .14 * k; tg.head = .08; tg.tN = .45 + .25 * k; tg.kN = .55 + .45 * k; tg.tF = -.4; tg.kF = .5 + .3 * k;   // blade cocked back over the aim line
        return;
      }
      // SKILL I - SKIP FRAME: a low forward dash, arms swept back
      if(A.skill === 'skipframe'){
        tg.aN = -.9; tg.eN = .5; tg.aF = -.7; tg.eF = .6; tg.lean = .5; tg.head = -.2; tg.tN = 1.1; tg.kN = .3; tg.tF = -.9; tg.kF = .9;
        return;
      }
      if(A.skill === 'packet' || A.skill === 'accessviol'){   // two-handed aim along f.A.aimEl (Access Violation sets it when it fires; Packet Burst's arena code did too)
        const up = clamp(1.55 + (A.aimEl || 0), .4, 2.9);
        tg.aN = up; tg.eN = .1; tg.aF = up * .85; tg.eF = .9;
        tg.lean = .2; tg.head = -.1; tg.tN = .5; tg.kN = .3; tg.tF = -.45; tg.kF = .25;
        return;
      }
      if(A.skill) return;   // any other skill: keep the pose the movement code gives
      // BASIC - NULL EDGE COMBO: the blade is the near arm's forearm line (angles: 0 = hanging down, 1.57 = forward, 3 = overhead)
      const step = A.step || 0;
      if(step === 0){          // HIT 1 - RIGHT DAGGER HACK: the arm goes all the way up and back, the whole body winds up, then the dagger is thrown down and across in one huge diagonal and she throws her weight into it
        tg.aN = K(p, [[0, G0.aN], [.14, 2.7], [.26, 3.1], [.34, 1.5], [.44, .5], [.56, .15], [.8, .35], [1, G0.aN]]); tg.eN = K(p, [[0, G0.eN], [.26, .2], [.34, .05], [.56, .1], [1, G0.eN]]);
        tg.aF = K(p, [[0, G0.aF], [.26, .9], [.44, -.7], [1, G0.aF]]); tg.eF = K(p, [[0, G0.eF], [.26, 1.4], [.44, .5], [1, G0.eF]]);
        tg.lean = K(p, [[0, G0.lean], [.22, -.32], [.34, .1], [.44, .62], [.7, .5], [1, G0.lean]]);
        tg.tN = K(p, [[0, G0.tN], [.26, 0], [.4, .9], [.7, .7], [1, G0.tN]]); tg.kN = K(p, [[0, G0.kN], [.26, .35], [.4, .9], [.7, .6], [1, G0.kN]]);
        tg.tF = K(p, [[0, G0.tF], [.26, -.4], [.4, -.75], [.7, -.55], [1, G0.tF]]); tg.kF = K(p, [[0, G0.kF], [.4, .4], [1, G0.kF]]);
      }else if(step === 1){    // HIT 2 - LEFT DAGGER BACKHAND: the far arm is thrown far back, then rips forward and up through the enemy; the right arm swings back to balance it
        tg.aF = K(p, [[0, G0.aF], [.14, -.9], [.26, -1.4], [.34, .8], [.44, 1.9], [.56, 2.4], [.8, 1.2], [1, G0.aF]]); tg.eF = K(p, [[0, G0.eF], [.26, .6], [.34, .15], [.56, .1], [1, G0.eF]]);
        tg.aN = K(p, [[0, G0.aN], [.26, 1.2], [.5, -.5], [1, G0.aN]]); tg.eN = K(p, [[0, G0.eN], [.26, 1.4], [.5, .6], [1, G0.eN]]);
        tg.lean = K(p, [[0, G0.lean], [.26, .3], [.38, -.12], [.56, -.2], [1, G0.lean]]);
        tg.tN = K(p, [[0, G0.tN], [.26, .5], [.4, .3], [1, G0.tN]]); tg.kN = K(p, [[0, G0.kN], [.26, .8], [.4, .35], [1, G0.kN]]);
        tg.tF = K(p, [[0, G0.tF], [.26, -.5], [.4, -.3], [1, G0.tF]]); tg.kF = K(p, [[0, G0.kF], [.26, .5], [1, G0.kF]]);
      }else if(step === 2){    // HIT 3 - DOUBLE SLAM: both daggers go high overhead, she hangs there for a beat, then crouches and brings both down together in an X
        tg.aN = K(p, [[0, G0.aN], [.2, 2.9], [.34, 3.1], [.44, 1.3], [.52, .6], [.8, .5], [1, G0.aN]]); tg.eN = K(p, [[0, G0.eN], [.34, .15], [.44, .05], [.8, .2], [1, G0.eN]]);
        tg.aF = K(p, [[0, G0.aF], [.2, 2.7], [.34, 3.0], [.44, 1.2], [.52, .5], [.8, .4], [1, G0.aF]]); tg.eF = K(p, [[0, G0.eF], [.34, .15], [.44, .05], [.8, .2], [1, G0.eF]]);
        tg.lean = K(p, [[0, G0.lean], [.34, -.4], [.46, .7], [.8, .6], [1, G0.lean]]);
        tg.tN = K(p, [[0, G0.tN], [.34, .1], [.46, 1.0], [.8, .85], [1, G0.tN]]); tg.kN = K(p, [[0, G0.kN], [.34, .2], [.46, 1.1], [.8, .9], [1, G0.kN]]);
        tg.tF = K(p, [[0, G0.tF], [.34, -.3], [.46, -.7], [.8, -.6], [1, G0.tF]]); tg.kF = K(p, [[0, G0.kF], [.46, .5], [1, G0.kF]]);
      }else{                   // CROSS SKIP: crouch with the blade low behind, skip forward in a rising cut, then chop down through the same spot (an X)
        tg.aN = K(p, [[0, G0.aN], [.2, -.5], [.38, -.75], [.5, 2.6], [.6, 3.0], [.72, .55], [.85, .75], [1, G0.aN]]); tg.eN = K(p, [[0, G0.eN], [.38, .9], [.5, .1], [.6, .25], [.72, .1], [1, G0.eN]]);
        tg.aF = K(p, [[0, G0.aF], [.38, -.8], [.5, .5], [1, G0.aF]]); tg.eF = K(p, [[0, G0.eF], [.5, 1.2], [1, G0.eF]]);
        tg.lean = K(p, [[0, G0.lean], [.38, .0], [.5, .5], [.72, .62], [.85, .42], [1, G0.lean]]);
        tg.tN = K(p, [[0, G0.tN], [.38, .5], [.5, .9], [.75, .8], [1, G0.tN]]); tg.kN = K(p, [[0, G0.kN], [.38, .9], [.5, .5], [.75, .5], [1, G0.kN]]);
        tg.tF = K(p, [[0, G0.tF], [.38, -.4], [.5, -.7], [.75, -.6], [1, G0.tF]]); tg.kF = K(p, [[0, G0.kF], [.5, .15], [1, G0.kF]]);
      }
      tg.head = -tg.lean * .35;
    },

    // BEHIND: ghosts, afterimages, blink streak, hair, data bits (all behind the body)
    behind(cx, f, t, S, P){
      const dt = f._erT != null ? clamp(t - f._erT, 0, .05) : .016; f._erT = t; f._erDt = dt;
      f._erHand = {N:{x: f.x + S.aN.hand.x * f.face, y: f.y + S.aN.hand.y}, F:{x: f.x + S.aF.hand.x * f.face, y: f.y + S.aF.hand.y}};   // arena.js (Packet Burst) fires from here
      const v = vis(f, t, dt), gi = v.gi; CUR = v;
      const ga = Math.max(gAmt(t, 1, gi), gAmt(t, 2, gi) * .8), sg = gSgn(t, 1);
      // RGB-split ghost of her whole body: always a faint fringe, much stronger and wider during a glitch event
      if(!v.white){
        const dx = (1.0 + 3.8 * ga * gi) * sg, a = .12 + .5 * ga;
        ghost(cx, S, dx, 0, 'rgba(0,240,255,1)', a); ghost(cx, S, -dx, ga > .5 ? -.8 : 0, 'rgba(255,60,210,1)', a * .9);
      }
      // FRAME SKIP afterimages trail behind her during the skip
      const A = f.A;
      if(f.atk > 0 && A && !A.skill && A.step === 3){
        const p = clamp(1 - f.atk / A.time, 0, 1), q = clamp((p - .46) / .1, 0, 1) * (1 - clamp((p - .78) / .17, 0, 1));
        if(q > 0) for(let k = 1; k <= 3; k++) ghost(cx, S, -k * 17 * q, 0, k % 2 ? 'rgba(0,240,255,1)' : 'rgba(255,60,210,1)', .18 / k * q);
      }
      // blink streak (Rewind snap, Frame Skip): horizontal bars from where she was
      if(f.blinkT != null && t - f.blinkT < .3 && f.blinkDx){
        const k = 1 - (t - f.blinkT) / .3, lx = f.blinkDx * f.face;
        for(let i = 0; i < 7; i++){ const y = -8 - i * 6.5 + (hash(i * 7 + Math.floor(t * 30)) - .5) * 3; rc(cx, Math.min(0, lx), y, Math.abs(lx), 1.6, i % 2 ? PAL.mag : PAL.cyan, .55 * k); }
      }
      hairBack(cx, f, S, v, t);
      if(!farFrontOf(f)) drawDagger(cx, f, S, t, 'F');   // the far-hand dagger while her far arm is behind her body (the near one is drawn in front())
      // data bits drifting up behind her back (tiny binary digits drawn as pixels, a pure function of time)
      if(!v.white) for(let i = 0; i < 6; i++){
        const ph = fr(t * .55 + i / 6), x = S.pel.x - 8 - (i % 3) * 3.4 + Math.sin(t * 2 + i) * 1.2, y = S.pel.y - 2 - ph * 44, al = Math.sin(Math.PI * ph) * (.35 + .35 * gi), col = i % 3 === 0 ? PAL.mag : PAL.cyan;
        if(hash(Math.floor(t * 3) + i * 4.3) > .5) rc(cx, x, y, 1, 4, col, al);
        else{ rc(cx, x, y, 3, 1, col, al); rc(cx, x, y + 3, 3, 1, col, al); rc(cx, x, y, 1, 4, col, al); rc(cx, x + 2, y, 1, 4, col, al); }
      }
    },

    // FRONT: face + hair, arm gear, leg light strips, pixel dropouts, scan tears, Packet Burst aim line, Rewind ring
    front(cx, f, t, S, P){
      const v = f.erVis || CUR; if(!v) return;
      const W = v.white, gi = v.gi, rot = S.lean + (f.rig && f.rig.j && f.rig.j.head ? f.rig.j.head.a : 0);
      headFront(cx, S, rot, v, t);
      armGear(cx, S.aN, v, true);
      if(farFrontOf(f)) armGear(cx, S.aF, v, false);
      if(!W){
        ln(cx, S.lN.hip.x + 1.5, S.lN.hip.y + 1, S.lN.knee.x + 1.5, S.lN.knee.y, PAL.cyan, .8, .55); ln(cx, S.lN.knee.x + 1.5, S.lN.knee.y, S.lN.ankle.x + 1.5, S.lN.ankle.y - 3, PAL.mag, .8, .5);
        const ga = Math.max(gAmt(t, 9, gi), gAmt(t, 10, gi) * .8);
        if(ga > 0){   // pixel dropouts around the body + scan-line tears across the legs and torso
          const k = Math.floor(t * 18);
          for(let i = 0; i < 8; i++){ const x = S.pel.x + (hash(k + i * 5.1) - .5) * 28, y = S.pel.y - 40 + hash(k + i * 9.7) * 50, z = 1.4 + hash(k + i * 2.3) * 2.2; rc(cx, x, y, z, z, i % 3 === 0 ? '#fff' : i % 2 ? PAL.cyan : PAL.mag, .85 * ga); }
          const y1 = S.pel.y - 4 + hash(k * 3.7) * 22, sg = gSgn(t, 11);
          rc(cx, S.pel.x - 9 + sg * 3, y1, 18, 1.6, PAL.cyan, .55 * ga); rc(cx, S.pel.x - 8 - sg * 3, y1 + 2.4, 16, 1.2, PAL.mag, .5 * ga);
        }
      }
      // PACKET BURST: muzzle glow + dotted aim line along the aim
      if(f.pk && f.erAim){
        const h = S.aN.hand, ax = f.erAim.x * f.face, ay = f.erAim.y, pu = .6 + .4 * Math.sin(t * 40);
        const g = cx.createRadialGradient(h.x, h.y, 0, h.x, h.y, 9); g.addColorStop(0, 'rgba(233,247,255,' + (.9 * pu) + ')'); g.addColorStop(.5, 'rgba(0,240,255,.5)'); g.addColorStop(1, 'rgba(0,240,255,0)');
        cx.fillStyle = g; cx.beginPath(); cx.arc(h.x, h.y, 9, 0, 7); cx.fill();
        cx.save(); cx.setLineDash([5, 6]); cx.lineDashOffset = -t * 60; cx.strokeStyle = 'rgba(0,240,255,.35)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(h.x, h.y); cx.lineTo(h.x + ax * 190, h.y + ay * 190); cx.stroke(); cx.restore();
      }
      // THE NULL EDGE (basic combo + held key): blade, sweep ribbon, pixels
      if(farFrontOf(f)) drawDagger(cx, f, S, t, 'F');   // far dagger in front while that arm is drawn in front
      drawDagger(cx, f, S, t, 'N');   // the near dagger
      // NULL SLASH loading: a box in front of her shows exactly where the cut will land (it grows with the charge); at a full charge it flashes white / magenta and turns into an X
      if(f.ov && f.A && f.A.skill === 'nullslash' && !f.A.ovrec && f.K && f.K.hold){
        const d = f.K.hold, k = f.ov.k || 0, full = k >= 1, pu = .5 + .5 * Math.sin(t * 30), reach = d.r0 + (d.r1 - d.r0) * k, hh = d.h0 + (d.h1 - d.h0) * k, y0 = -26;
        cx.save(); cx.globalCompositeOperation = 'lighter';
        const ea = f.erAim, la = ea ? Math.atan2(ea.y, ea.x * f.face) : 0; cx.translate(0, y0); cx.rotate(la); cx.translate(0, -y0);   // the box turns to the aim (local space is flipped by face, so x is multiplied by it)
        cx.fillStyle = full ? 'rgba(255,60,210,' + (.07 + .06 * pu) + ')' : 'rgba(0,240,255,' + (.04 + .07 * k) + ')'; cx.fillRect(0, y0 - hh, reach, hh * 2);
        cx.setLineDash([5, 5]); cx.lineDashOffset = -t * 50; cx.lineWidth = 1.3; cx.strokeStyle = full ? (pu > .5 ? '#ffffff' : PAL.mag) : 'rgba(0,240,255,' + (.35 + .45 * k) + ')'; cx.strokeRect(.5, y0 - hh, reach, hh * 2);
        cx.setLineDash([]); cx.strokeStyle = full ? '#ffffff' : 'rgba(255,60,210,' + (.4 + .5 * k) + ')'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(reach, y0 - hh); cx.lineTo(reach, y0 + hh); cx.stroke();   // the far edge: where the cut ends
        if(full){ cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(reach * .35, y0 - hh); cx.lineTo(reach, y0 + hh); cx.moveTo(reach * .35, y0 + hh); cx.lineTo(reach, y0 - hh); cx.stroke(); }
        cx.restore();
        const bx = S.pel.x - 12, by = S.pel.y - 56, n = 8;                                  // the load bar over her head
        rc(cx, bx - 1, by - 1, n * 3 + 1, 5, '#000', .55);
        for(let i = 0; i < n; i++) if(i < Math.floor(k * n + .001) || full) rc(cx, bx + i * 3, by, 2, 3, full ? (pu > .5 ? '#fff' : PAL.mag) : (i % 2 ? PAL.cyan : PAL.mag), .95);
      }
      // REWIND recording: a thin ring of tick marks turns around her chest while the mark is set
      if(f.rw){
        const cxp = S.pel.x + 2, cyp = S.pel.y - 10, a0 = t * 3;
        cx.save(); cx.globalAlpha = .55; cx.strokeStyle = PAL.cyan; cx.lineWidth = 1.4; cx.setLineDash([3, 5]); cx.lineDashOffset = -t * 30;
        cx.beginPath(); cx.ellipse(cxp, cyp, 14, 20, 0, a0, a0 + 5.2); cx.stroke(); cx.restore();
      }
    },

    // PACKET BURST bolt: a white core with a cyan and a magenta channel slightly out of line
    shot(cx, s, t){
      if(s.kind === 'accessviol'){            // ACCESS VIOLATION: a small error window (magenta title bar, white X) with RGB-split echoes
        const a = Math.atan2(s.vy || 0, s.vx || 1), j = Math.sin(t * 70 + s.x * .1) * 1.6;
        cx.save(); cx.translate(s.x, s.y); cx.rotate(a * .15);
        cx.fillStyle = 'rgba(0,240,255,.55)'; cx.fillRect(-9 - j, -7, 18, 14); cx.fillStyle = 'rgba(255,60,210,.55)'; cx.fillRect(-9 + j, -7, 18, 14);
        cx.fillStyle = '#1a0620'; cx.fillRect(-8, -6, 16, 12); cx.fillStyle = '#ff3cd2'; cx.fillRect(-8, -6, 16, 4);
        cx.strokeStyle = '#ffffff'; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(-3, 0); cx.lineTo(3, 5); cx.moveTo(3, 0); cx.lineTo(-3, 5); cx.stroke();
        cx.fillStyle = 'rgba(255,60,210,.5)'; cx.fillRect(-26, -1.5 + j, 16, 3); cx.fillStyle = 'rgba(0,240,255,.5)'; cx.fillRect(-22, -.5 - j, 12, 2);
        cx.restore(); return;
      }
      const a = Math.atan2(s.vy || 0, s.vx || 1), j = Math.sin(t * 90 + s.x * .1) * 1.2;
      cx.save(); cx.translate(s.x, s.y); cx.rotate(a);
      cx.fillStyle = 'rgba(255,60,210,.65)'; cx.fillRect(-17, -2.2 + j, 17, 3);
      cx.fillStyle = 'rgba(0,240,255,.8)'; cx.fillRect(-15, -1.4 - j, 16, 3);
      cx.fillStyle = '#ffffff'; cx.fillRect(-4, -1.2, 10, 2.4);
      cx.restore();
    },
    shotHit(s, o, Gm){ for(let i = 0; i < 6; i++) Gm.parts.push({x:s.x, y:s.y, vx:(Math.random() - .5) * 320, vy:(Math.random() - .5) * 320, life:.25, col:i % 2 ? '#00f0ff' : '#ff3cd2'}); },
    shotTrail(s, dt, Gm){ if(Math.random() < dt * 30) Gm.parts.push({x:s.x - (s.vx > 0 ? 8 : -8), y:s.y + (Math.random() - .5) * 4, vx:0, vy:(Math.random() - .5) * 40, life:.18, col:Math.random() < .5 ? '#00f0ff' : '#ff3cd2'}); }
  });
})();