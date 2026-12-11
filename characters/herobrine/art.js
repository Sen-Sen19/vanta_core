// HEROBRIAN art - Minecraft Herobrine, stance A: THE ASCENDED ONE (floats upright, arms slightly out, calm and godlike). Same shared ragdoll (body.js); the limbs are drawn as square blocks on top of the ragdoll skeleton.
// Look (from art.png): Steve body - cyan shirt, purple-blue pants, grey shoes, dark brown hair, blank WHITE glowing eyes, no pupils.
// BASIC COMBO = THE CREATOR'S TOUCH: 1 Reality Punch (fist) / 2 Spatial Impact (palm + WIND CHARGE) / 3 Block Strike (thrown GRASS block) / 4 World Collapse (TNT block slam). Numbers: skills.js.
// Hooks used: body (sizes), colors, pose/attack/spring (4 combo poses), fx (hit + summon effects), shot (the flying block), behind (far arm + far leg), torso (blocky torso), foot (hidden - the shoe is part of the leg),
//             front (head cube, near leg, near arm, charge meter).
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const OUT = '#0b0f1c', NONE = 'rgba(0,0,0,0)';
  const K = (p, k) => Body.keys(p, k);

  // palette (Steve / Herobrine)
  const SKIN = '#b98a6a', SKIN_D = '#9a7054';
  const HAIR = '#3b2614';
  const SHIRT = '#1fb0b0', SHIRT_D = '#128585';
  const PANT = '#4637a8', PANT_D = '#31267c';
  const SHOE = '#7a7a82', SHOE_D = '#55555c';
  const EYE = '#ffffff', GLOW = '#bfe3ff';
  const WHT = '#ffffff';

  // GUARD stance + punch timeline
  const GUARD = {lean:0, aN:.72, eN:.14, aF:.42, eF:.14, tN:.1, kN:.08, tF:-.08, kF:.06};   // = the floating stance (punches start and end here)
  const R = .32, C = .52, O = C + .1, S = C + .3;

  const mkPunch = arm => {
    const N = arm === 'N', a0 = N ? GUARD.aN : GUARD.aF, e0 = N ? GUARD.eN : GUARD.eF;
    return {
      arm,
      a: [[0,a0],[.08, N ? -.5 : .2],[R, N ? -.7 : -.9],[C, N ? 2.2 : 1.8],[O, N ? 2.0 : 1.6],[S, N ? 1.8 : 1.4],[1,a0]],
      e: [[0,e0],[.08, N ? .5 : .8],[R, N ? .3 : .5],[C, N ? .1 : .15],[O, N ? .15 : .2],[S, N ? .3 : .3],[1,e0]],
      lean:[[0,GUARD.lean],[.08, -.25],[R, N ? -.35 : -.4],[C, N ? .45 : .55],[O,.4],[S,.3],[1,GUARD.lean]],
      tN:[[0,GUARD.tN],[R,.55],[C,.9],[S,.7],[1,GUARD.tN]],
      kN:[[0,GUARD.kN],[R,1.2],[C,.7],[S,.6],[1,GUARD.kN]],
      tF:[[0,GUARD.tF],[R,-.55],[C,-.65],[S,-.5],[1,GUARD.tF]],
      kF:[[0,GUARD.kF],[R,.35],[C,.2],[S,.18],[1,GUARD.kF]]
    };
  };
  // 1 REALITY PUNCH: casual near-arm fist (keeps the existing JAB timeline)
  const JAB = mkPunch('N');
  // 2 SPATIAL IMPACT: far-arm open palm pushes straight out, calm body, almost no leg movement
  const PALM = {
    arm:'F',
    a:[[0,GUARD.aF],[.14,.05],[.28,.9],[R,1.05],[C,1.62],[O,1.6],[S,1.5],[1,GUARD.aF]],     // pulls the palm back first
    e:[[0,GUARD.eF],[.14,1.0],[.28,.7],[R,.55],[C,.06],[O,.08],[S,.12],[1,GUARD.eF]],
    lean:[[0,GUARD.lean],[R,-.1],[C,.1],[S,.07],[1,GUARD.lean]],
    tN:[[0,GUARD.tN],[C,.2],[1,GUARD.tN]], kN:[[0,GUARD.kN],[C,.2],[1,GUARD.kN]],
    tF:[[0,GUARD.tF],[C,-.2],[1,GUARD.tF]], kF:[[0,GUARD.kF],[C,.1],[1,GUARD.kF]]
  };
  // 3 BLOCK STRIKE: near hand lifts beside his head to conjure the block, then flicks it forward (the block leaves at p = .42, see skills.js shot.p)
  const SUMMON = {
    arm:'N',
    a:[[0,GUARD.aN],[.1,.35],[.26,1.7],[.42,2.35],[.55,2.0],[1,GUARD.aN]],     // sweeps down and back, then whips up to conjure
    e:[[0,GUARD.eN],[.1,.9],[.26,.6],[.42,.2],[.55,.3],[1,GUARD.eN]],
    ga:[[0,GUARD.aF],[.12,1.2],[.3,1.4],[.5,.9],[1,GUARD.aF]],                  // far arm opens wide like conducting
    lean:[[0,GUARD.lean],[.2,-.17],[.42,.16],[.6,.04],[1,GUARD.lean]],
    tN:[[0,GUARD.tN],[.42,.2],[1,GUARD.tN]], kN:[[0,GUARD.kN],[.42,.15],[1,GUARD.kN]],
    tF:[[0,GUARD.tF],[.42,-.15],[1,GUARD.tF]], kF:[[0,GUARD.kF],[1,GUARD.kF]]
  };
  // 4 WORLD COLLAPSE: one hand rises slightly, then chops down at p = .5 (the TNT block lands on the enemy at the same moment)
  const SLAM = {
    arm:'N',
    a:[[0,GUARD.aN],[.18,2.0],[.4,2.1],[.5,1.2],[.64,1.1],[1,GUARD.aN]],
    e:[[0,GUARD.eN],[.18,.5],[.4,.3],[.5,.15],[.64,.2],[1,GUARD.eN]],
    ga:[[0,GUARD.aF],[.3,.6],[1,GUARD.aF]],
    lean:[[0,GUARD.lean],[.3,-.1],[.4,-.14],[.5,.2],[.75,.1],[1,GUARD.lean]],
    tN:[[0,GUARD.tN],[.5,.15],[1,GUARD.tN]], kN:[[0,GUARD.kN],[.5,.15],[1,GUARD.kN]],
    tF:[[0,GUARD.tF],[.5,-.1],[1,GUARD.tF]], kF:[[0,GUARD.kF],[1,GUARD.kF]]
  };
  const COMBO = [JAB, PALM, SUMMON, SLAM];
  // spring timing per step: r = when the load ends, c = when the hit lands (soft -> stiff -> soft)
  const TIMING = [{r:R, c:C}, {r:R, c:C}, {r:.3, c:.42}, {r:.34, c:.5}];

  // ---- BLOCK DRAWING ----
  // a flat square-ended bar from a to b (w wide). `ext` pushes the b end a little further so two bars meet cleanly at an elbow / knee.
  function bar(cx, a, b, w, col, ext){
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const e = {x:b.x + ux * (ext || 0), y:b.y + uy * (ext || 0)};
    cx.lineCap = 'butt'; cx.lineJoin = 'miter';
    cx.strokeStyle = OUT; cx.lineWidth = w + 2; cx.beginPath(); cx.moveTo(a.x - ux, a.y - uy); cx.lineTo(e.x + ux, e.y + uy); cx.stroke();
    cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(e.x, e.y); cx.stroke();
  }
  // colour only (no outline) over part of a bar: from fraction k0 to k1 of a->b
  function paint(cx, a, b, w, col, k0, k1){
    cx.lineCap = 'butt'; cx.strokeStyle = col; cx.lineWidth = w;
    cx.beginPath(); cx.moveTo(lerp(a.x, b.x, k0), lerp(a.y, b.y, k0)); cx.lineTo(lerp(a.x, b.x, k1), lerp(a.y, b.y, k1)); cx.stroke();
  }
  const AW = 6.4, LW = 6.4;   // arm / leg thickness (Steve: 4 px of 8 -> same as the leg)

  function arm(cx, s, el, hand, W, far){
    const sk = W ? WHT : (far ? SKIN_D : SKIN), sl = W ? WHT : (far ? SHIRT_D : SHIRT);
    bar(cx, s, el, AW, sk, AW * .45);
    bar(cx, el, hand, AW, sk, 0);
    if(!W) paint(cx, s, el, AW, sl, 0, .62);                  // sleeve = top third of the arm
    if(!W){ cx.strokeStyle = 'rgba(0,0,0,.22)'; cx.lineWidth = .8; cx.beginPath();   // sleeve edge line
      const k = .62, px = lerp(s.x, el.x, k), py = lerp(s.y, el.y, k), dx = el.x - s.x, dy = el.y - s.y, d = Math.hypot(dx, dy) || 1;
      cx.moveTo(px - dy / d * AW / 2, py + dx / d * AW / 2); cx.lineTo(px + dy / d * AW / 2, py - dx / d * AW / 2); cx.stroke(); }
  }
  function leg(cx, L, W, far){
    const pn = W ? WHT : (far ? PANT_D : PANT), sh = W ? WHT : (far ? SHOE_D : SHOE);
    bar(cx, L.hip, L.knee, LW, pn, LW * .45);
    bar(cx, L.knee, L.ankle, LW, pn, 0);
    if(!W) paint(cx, L.knee, L.ankle, LW, sh, .72, 1);          // grey shoe at the bottom of the leg
    // toe: the shoe sticks out a little forward
    const dx = L.ankle.x - L.knee.x, dy = L.ankle.y - L.knee.y, d = Math.hypot(dx, dy) || 1;
    const tx = L.ankle.x + 2.6, ty = L.ankle.y;
    cx.lineCap = 'butt';
    cx.strokeStyle = OUT; cx.lineWidth = 4.4; cx.beginPath(); cx.moveTo(L.ankle.x, L.ankle.y - 1.2); cx.lineTo(tx + 1, ty - 1.2); cx.stroke();
    cx.strokeStyle = sh; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(L.ankle.x, L.ankle.y - 1.2); cx.lineTo(tx, ty - 1.2); cx.stroke();
  }

  // Herobrine head: a cube seen a little from the front. Side face = skin + hair, narrow front strip = the face with the white eyes.
  function head(cx, S, t, W, A){
    const hd = S.head, ang = Math.atan2(hd.x - S.sh.x, -(hd.y - S.sh.y)), H = 6.5;
    cx.save(); cx.translate(hd.x, hd.y); cx.rotate(ang); cx.lineJoin = 'miter';
    // outline + base
    cx.fillStyle = OUT; cx.fillRect(-H - 1, -H - 1, H * 2 + 2, H * 2 + 2);
    cx.fillStyle = W ? WHT : SKIN; cx.fillRect(-H, -H, H * 2, H * 2);
    if(!W){
      // side of the head: darker skin behind the face strip
      cx.fillStyle = SKIN_D; cx.fillRect(-H, -H, 5.2, H * 2);
      cx.fillStyle = SKIN;   cx.fillRect(-1.3, -H, H + 1.3, H * 2);
      // hair: top + back (and a fringe over the forehead)
      cx.fillStyle = HAIR;
      cx.fillRect(-H, -H, H * 2, 3.6);          // top
      cx.fillRect(-H, -H, 4.6, H * 1.55);       // back
      cx.fillRect(1.8, -H + 3.4, H - 1.8, 1.7); // fringe
      cx.fillStyle = 'rgba(0,0,0,.18)'; cx.fillRect(-H, -H + 3.6, 4.6, 1);
      // face strip (front)
      // eye: blank white block, faint glow around it
      const pulse = .35 + .12 * Math.sin(t * 3) + CASTK * .45;
      cx.fillStyle = 'rgba(190,225,255,' + pulse + ')'; cx.fillRect(1.6 - CASTK * 1.2, -1.9 - CASTK * 1.4, 5.2 + CASTK * 1.6, 3.4 + CASTK * 2.8);
      cx.fillStyle = EYE; cx.fillRect(2.6, -1.1, 3.4, 1.9);
    }
    cx.restore();
  }

  // ---- HOVER ----
  // computed once per frame in behind() (it always runs first); torso() and front() read it. Only while standing on the ground.
  let LIFT = 0, CASTK = 0;   // LIFT = hover height now, CASTK = 0..1 how hard he is casting (eyes glow, aura)
  function castK(step, p){
    if(step === 0) return .3 * Math.sin(Math.PI * clamp(p / .7, 0, 1));
    const m = step === 1 ? WINDLAUNCH : step === 2 ? SH_P : SLAM_P;
    return p < m ? ease(p / m) : clamp(1 - (p - m) / .25, 0, 1);
  }
  function hover(f, t){
    const h = f._hv || (f._hv = {t, l:0, ck:0});
    const dt = clamp(t - h.t, 0, .05); h.t = t;
    let off = 0, ck = 0;
    if(f.atk > 0 && f.A && f.A.time && !f.A.skill){
      const p = 1 - f.atk / f.A.time, st = f.A.step || 0;
      ck = castK(st, p);
      if(st === 0) off = -1.5 * Math.sin(clamp(p / .6, 0, 1) * Math.PI);                                  // tiny dip into the punch
      else if(st === 2) off = 3 * Math.sin(clamp(p / .5, 0, 1) * Math.PI);                                // rises while conjuring
      else if(st === 3) off = p < .5 ? 7 * ease(p / .5) : 7 * (1 - ease((p - .5) / .12)) - 2.5 * Math.sin(clamp((p - .5) / .3, 0, 1) * Math.PI);   // climbs, then THUMPS down with the slam
    }
    h.ck += (ck - h.ck) * Math.min(1, dt * 12); CASTK = h.ck;
    const want = f.gr ? Math.max(1, 8 + Math.sin(t * 2.1) * 1.8 + Math.sin(t * 3.7 + 1) * .7 + off) : 0;   // two slow waves = never a perfectly regular bob
    h.l += (want - h.l) * Math.min(1, dt * 14);
    return LIFT = h.l;
  }

  // ---- EFFECTS: pixel (square) look. Everything is square blocks: white / pale blue / stone grey / black ----
  const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const BLUES = [WHT, '#bfe3ff', '#8fd0ff', SHIRT];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const SH_P = .42;                       // block leaves the hand (must match shot.p in skills.js)
  const SLAM_P = .5;                      // TNT block lands (must match the chop in SLAM and hitFrom in skills.js)

  // pixel-grid sprite: colorFn(i, j) -> colour, drawn n x n cells into a square of `size` px centred on x, y (rounded so cells never leave gaps)
  function grid(cx, x, y, size, n, colorFn){
    const x0 = x - size / 2, y0 = y - size / 2;
    for(let i = 0; i < n; i++) for(let j = 0; j < n; j++){
      const ax = Math.round(x0 + i * size / n), bx = Math.round(x0 + (i + 1) * size / n), ay = Math.round(y0 + j * size / n), by = Math.round(y0 + (j + 1) * size / n);
      cx.fillStyle = colorFn(i, j); cx.fillRect(ax, ay, bx - ax, by - ay);
    }
  }
  // GRASS BLOCK (Block Strike): green top with a ragged edge, brown dirt with darker / lighter pixels and a few grey stone specks
  const GRASS_G = ['#5a9a2c', '#4c8a24', '#73b83a'], DIRT = ['#8b5a2b', '#7a4a22', '#9c6a3a', '#6b4020', '#b07a48'];
  function grassCol(i, j){
    const h = hash(i * 17 + j * 31 + 5);
    if(j <= 1 || (j === 2 && hash(i * 3.7 + 1) > .45)) return GRASS_G[Math.floor(h * 3)];
    if(h > .94) return '#8a8a8a';
    return DIRT[Math.floor(h * 5)];
  }
  function grassBlock(cx, x, y, size, alpha){
    cx.save(); cx.globalAlpha = alpha;
    cx.fillStyle = OUT; cx.fillRect(Math.round(x - size / 2) - 1.5, Math.round(y - size / 2) - 1.5, size + 3, size + 3);
    grid(cx, x, y, size, 8, grassCol);
    cx.restore();
  }
  // TNT BLOCK (World Collapse): 16x16 texture from the Minecraft TNT side - orange top row, red / dark red / brown stripes, white label band with TNT letters
  const TNT_BAND = ['wgllggllllggllgw', 'wlddDldggDlddDgw', 'lbgDggddgdglgdll', 'wgldlldlddgggDgb', 'wlgDgldggDgggDlw'];
  const TNT_PAL = {w:'#ffffff', l:'#dedada', g:'#cfcfcf', d:'#383858', D:'#1b1b3a', b:'#bdb2b2'};
  const TNT_COLS = ['#ec4318', '#dc2e17', '#b0142b', '#8c2f12', WHT];   // pieces when it bursts
  function tntCol(i, j){
    const c = i % 4;
    if(j === 0) return c < 2 ? '#ec4318' : c === 2 ? '#dc2e17' : '#b0142b';
    if(j >= 5 && j <= 9) return TNT_PAL[TNT_BAND[j - 5][i]];
    if(j === 10) return '#bdb2b2';
    if(j === 11) return c < 2 ? '#b0142b' : '#8c2f12';
    if(j === 15) return c < 3 ? '#b0142b' : '#8c2f12';
    return c < 2 ? '#dc2e17' : c === 2 ? '#b0142b' : '#8c2f12';
  }
  function tntBlock(cx, x, y, size, alpha, t, p){        // blinks white faster and faster, like primed TNT
    cx.save(); cx.globalAlpha = alpha;
    cx.fillStyle = OUT; cx.fillRect(Math.round(x - size / 2) - 2, Math.round(y - size / 2) - 2, size + 4, size + 4);
    grid(cx, x, y, size, 16, tntCol);
    if(Math.sin(t * (16 + 40 * clamp(p, 0, 1))) > 0){ cx.globalAlpha = alpha * .6; cx.fillStyle = WHT; cx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size); }
    cx.restore();
  }
  // WIND CHARGE (Spatial Impact): small pale cube core with pale-blue / white squares spinning around it
  const WIND = ['#ffffff', '#dff3ff', '#b9d8e8'], WINDLAUNCH = .46;
  function windCharge(cx, x, y, size, t, alpha){
    cx.save(); cx.globalAlpha = alpha;
    for(let i = 0; i < 6; i++){
      const a = t * 14 + i * 1.047, r = size * .55 + (i % 2) * size * .14, q = Math.max(2, Math.round(size * .22));
      cx.fillStyle = i % 2 ? WIND[1] : WIND[2]; cx.fillRect(Math.round(x + Math.cos(a) * r - q / 2), Math.round(y + Math.sin(a) * r * .8 - q / 2), q, q);
    }
    const c = Math.max(3, Math.round(size * .5));
    cx.fillStyle = OUT; cx.fillRect(Math.round(x - c / 2) - 1, Math.round(y - c / 2) - 1, c + 2, c + 2);
    cx.fillStyle = '#eef6f8'; cx.fillRect(Math.round(x - c / 2), Math.round(y - c / 2), c, c);
    cx.fillStyle = '#c3d4da'; cx.fillRect(Math.round(x), Math.round(y), Math.ceil(c / 2), Math.ceil(c / 2));
    cx.restore();
  }
  function windBurst(st, x, y, d, t){                    // the charge pops: expanding ring of squares + air puffs + a shove of streaks
    st.el.push({k:'gust', x, y, born:t, life:.34});
    for(let i = 0; i < 14; i++){ const a = i * .449 + rnd(-.2, .2), sp = rnd(120, 300); piece(st, x, y, Math.cos(a) * sp, Math.sin(a) * sp * .8, Math.random() < .5 ? 6 : 4, WIND[i % 3], rnd(.3, .5), 0); }
    for(let i = 0; i < 8; i++) piece(st, x, y + rnd(-14, 14), d * rnd(350, 650), rnd(-30, 30), 4, WIND[i % 3], rnd(.2, .35), 0);
  }
  function enemyOf(f, G){
    let b = null, bd = 1e9;
    (G.f || []).forEach(q => { if(q.team === f.team || q.dead) return; const d = Math.abs(q.x - f.x); if(d < bd){ bd = d; b = q; } });
    return b;
  }

  function fxState(f, t){
    const st = f._hb || (f._hb = {t, pcs:[], el:[], hd:false, slam:false, rip:false, shots:[], tx:0, ty:0, hasT:false});
    return st;
  }
  const piece = (st, x, y, vx, vy, s, col, life, g) => st.pcs.push({x, y, vx, vy, s, col, life, max:life, g:g == null ? 900 : g});

  function onHit(st, f, o, step, t){                    // a melee hit just landed on o
    const d = f.face, ix = o.x - d * o.w / 2, iy = o.y - o.h * .58;
    if(step === 0){                                      // REALITY PUNCH: white pixel burst from the contact point
      st.el.push({k:'star', x:ix, y:iy, born:t, life:.24});
      for(let i = 0; i < 14; i++){ const a = rnd(-1.4, 1.4), sp = rnd(140, 380); piece(st, ix, iy, Math.cos(a) * sp * d + d * 90, Math.sin(a) * sp - 40, Math.random() < .5 ? 6 : 4, BLUES[i % 4], rnd(.3, .5), 700); }
    }else if(step === 1){                                // SPATIAL IMPACT: handled by the wind charge in heroFx
      // (the wind charge's burst is the effect, see heroFx)
    }
  }
  function onSlam(st, f, t){                            // the TNT block lands
    const x = st.tx, y = st.ty, top = y - (st.hasT ? st.th * .85 : 6);
    st.el.push({k:'flash', x, y:top - 20, born:t, life:.14});
    st.el.push({k:'ground', x, y, born:t, life:.4});
    st.el.push({k:'crack', x, y, born:t, life:.8});
    for(let i = 0; i < 14; i++) piece(st, x + rnd(-14, 14), y - 2, rnd(-200, 200), -rnd(20, 130), 5, i % 2 ? '#cfcfcf' : '#9a9a9a', rnd(.4, .7), 300);   // dust
    for(let i = 0; i < 6; i++) for(let j = 0; j < 6; j++){                          // the block dissolves into black + white pixels
      const px = x - 20 + i * 6.7 + 3, py = top - 40 + j * 6.7 + 3;
      piece(st, px, py, (px - x) * rnd(4, 9), rnd(-340, -60) + (j - 3) * 20, 6, TNT_COLS[(i * 3 + j * 5) % 5], rnd(.45, .75), 900);
    }
  }

  function heroFx(cx, f, t, G){
    if(f.dead) return;
    const st = fxState(f, t), dt = clamp(t - st.t, 0, .05); st.t = t;
    const d = f.face, L = f._hv ? f._hv.l : 0, en = enemyOf(f, G);
    const act = f.atk > 0 && f.A && f.A.time && !f.A.skill;
    const p = act ? 1 - f.atk / f.A.time : 0, step = act ? (f.A.step || 0) : -1, ck = f._hv ? f._hv.ck : 0;
    // a new attack began (progress went back to the start): reset the per-cast flags
    if(!act || p < (st.lp || 0) - .15){ st.pl = false; st.lz = false; }
    st.lp = act ? p : 0;
    // ---- ambient life: a rare 404 glitch bar (no particles around his body) ----
    if(!st.gn || t > st.gn){ st.gn = t + rnd(2.5, 5.5); st.gl = {born:t, y:f.y - L - rnd(8, 48)}; }
    if(st.gl && t - st.gl.born < .1){ cx.save(); cx.fillStyle = WHT; cx.fillRect(Math.round(f.x - 9 + rnd(-3, 3)), Math.round(st.gl.y), 18, 2); cx.fillStyle = '#05060c'; cx.fillRect(Math.round(f.x - 5 + rnd(-3, 3)), Math.round(st.gl.y + 3), 12, 2); cx.restore(); }
    // ---- cast pulse: a ring leaves his body when a casting hit starts ----
    // ---- fist trail (Reality Punch) ----
    if(act && step === 0 && p > .25 && p < .72 && f._hw) (st.tr = st.tr || []).push({x:f._hw.N.x, y:f._hw.N.y, born:t});
    if(st.tr){ st.tr = st.tr.filter(q => t - q.born < .14); st.tr.forEach(q => { const k = (t - q.born) / .14; cx.save(); cx.globalAlpha = (1 - k) * .8; cx.fillStyle = k < .5 ? WHT : '#bfe3ff'; const z = 7 - 5 * k; cx.fillRect(Math.round(q.x - z / 2), Math.round(q.y - z / 2), z, z); cx.restore(); }); }

    // ---- events ----
    if(!f.hitDone) st.hd = false;
    if(act && f.hitDone && !st.hd){ st.hd = true; if(en && (step === 0 || step === 1)) onHit(st, f, en, step, t); }
    if(!act || p < .3){ st.slam = false; }
    // World Collapse: lock the landing spot (above the enemy if he is in reach, otherwise a little ahead of him), then slam
    if(act && step === 3){
      if(p < .4){
        const reach = f.A.reach || 64, inReach = en && (d > 0 ? en.x > f.x - 10 && en.x - en.w / 2 < f.x + f.w / 2 + reach : en.x < f.x + 10 && en.x + en.w / 2 > f.x - f.w / 2 - reach);
        st.hasT = !!inReach; st.tx = inReach ? en.x : f.x + d * (f.w / 2 + reach * .6); st.ty = inReach ? en.y : f.y; st.th = inReach ? en.h : 0;
      }
      if(!st.slam && p >= SLAM_P){ st.slam = true; onSlam(st, f, t); }
    }
    // Spatial Impact: the wind charge leaves the palm and flies to the enemy (or to the end of his reach), then bursts
    if(act && step === 1 && p >= WINDLAUNCH && !st.rip){
      st.rip = true;
      const h = f._hw ? f._hw.F : {x:f.x + d * 20, y:f.y - 34}, reach = f.A.reach || 72, ex = en ? en.x - d * en.w / 2 : 0, near = en && d * (ex - h.x) > -4 && d * (ex - h.x) <= reach + 10;
      const x1 = near ? ex : h.x + d * reach, y1 = near ? en.y - en.h * .58 : h.y;
      st.el.push({k:'gust', x:h.x + d * 8, y:h.y, born:t, life:.2, sc:.45});
      for(let i = 0; i < 6; i++) piece(st, h.x, h.y + rnd(-8, 8), -d * rnd(80, 220), rnd(-40, 40), 3, WIND[i % 3], rnd(.15, .3), 0);   // recoil puff
      st.wc = {x0:h.x + d * 8, y0:h.y, x1, y1, born:t, dur:clamp(Math.abs(x1 - h.x) / 1000, .04, .12), d};
    }
    if(!act || p < .2) st.rip = false;

    // grass block breaks when it ends (hit or miss)
    const live = (G.sh || []).filter(s => s.id === 'herobrine' && s.idx === f.idx && s.kind === 2);
    st.shots.forEach(q => { if(live.indexOf(q.s) < 0){
      const dir = Math.sign(q.s.vx) || d;
      for(let i = 0; i < 3; i++) for(let j = 0; j < 3; j++) piece(st, q.x - 7 + i * 7, q.y - 7 + j * 7, dir * rnd(40, 260) + rnd(-90, 90), rnd(-300, -20), 6, j === 0 ? GRASS_G[i % 3] : DIRT[(i + j) % 5], rnd(.4, .7), 900);
      for(let i = 0; i < 4; i++) piece(st, q.x, q.y, rnd(-200, 200), rnd(-240, -40), 4, WHT, rnd(.2, .35), 700);
    } });
    st.shots = live.map(s => ({s, x:s.x, y:s.y}));

    // ---- telegraphs while the hit is being gathered ----
    if(act && step === 1 && p > .22 && p < WINDLAUNCH && f._hw){   // a wind charge spins up in front of the palm
      const h = f._hw.F, k = ease((p - .22) / (WINDLAUNCH - .22));
      for(let i = 0; i < 5; i++){ const a = i * 1.257 + t * 6, r = (1 - k) * 22 + 3; piece(st, h.x + d * 8 + Math.cos(a) * r, h.y + Math.sin(a) * r, 0, 0, 3, WIND[i % 3], .05, 0); }
      windCharge(cx, h.x + d * 8, h.y, 4 + 10 * k, t, .95);
      const tx = h.x + d * 8, px = tx + rnd(-52, 52), py = h.y + rnd(-34, 34);   // air is sucked into the palm
      piece(st, px, py, (tx - px) * 9, (h.y - py) * 9, 3, WIND[Math.floor(Math.random() * 3)], .11, 0);
    }
    if(st.wc){                                              // flight: fast, straight, leaves a few air squares; bursts at the end
      const w = st.wc, k = clamp((t - w.born) / w.dur, 0, 1), x = w.x0 + (w.x1 - w.x0) * k, y = w.y0 + (w.y1 - w.y0) * k;
      piece(st, x - w.d * 6, y + rnd(-4, 4), 0, 0, 3, WIND[1], .12, 0);
      windCharge(cx, x, y, 14, t, 1);
      if(k >= 1){ windBurst(st, w.x1, w.y1, w.d, t); st.wc = null; }
    }
    if(act && step === 2 && p < SH_P){                      // the grass block materializes beside him: pixels gather, white flash, then it solidifies
      const sp = f.handW ? f.handW.N : {x:f.x + d * 16, y:f.y - L - 40}, k = ease(p / (SH_P * .85));
      for(let i = 0; i < 8; i++){ const a = i * .785 + hash(i) * 2, r = (1 - k) * 30 + 2; piece(st, sp.x + Math.cos(a) * r, sp.y + Math.sin(a) * r, 0, 0, 4, i % 2 ? WHT : '#bfe3ff', .05, 0); }
      grassBlock(cx, sp.x, sp.y, 20 * k, k);
      for(let i = 0; i < 8; i++){ const a = t * 8 + i * .785, r = (1 - k) * 22 + 13; cx.fillStyle = i % 2 ? WHT : GRASS_G[i % 3]; cx.globalAlpha = .9; cx.fillRect(Math.round(sp.x + Math.cos(a) * r - 1.5), Math.round(sp.y + Math.sin(a) * r * .8 - 1.5), 3, 3); }   // little runes orbit the block
      if(f._hw){ const h = f._hw.N; for(let i = 1; i < 7; i++){ const u = i / 7; if(Math.sin(t * 50 + i * 2) < -.2) continue; cx.fillStyle = i % 2 ? WHT : GRASS_G[2]; cx.globalAlpha = .7 * k; cx.fillRect(Math.round(h.x + (sp.x - h.x) * u + rnd(-1.5, 1.5)), Math.round(h.y + (sp.y - h.y) * u + rnd(-1.5, 1.5)), 2, 2); } }   // thread of light from his hand
      cx.globalAlpha = 1;
      if(Math.random() < .5) piece(st, sp.x + rnd(-10, 10), sp.y + rnd(-8, 8), rnd(-10, 10), -rnd(20, 60), 3, GRASS_G[Math.floor(Math.random() * 3)], .5, 0);   // green sparkles
      if(p < .12){ cx.save(); cx.globalAlpha = (1 - p / .12) * .8; cx.fillStyle = WHT; cx.fillRect(sp.x - 11, sp.y - 11, 22, 22); cx.restore(); }
    }
    if(act && step === 2 && p >= SH_P && !st.lz){           // the block leaves: burst at the spot + recoil
      st.lz = true; const sp = f.handW ? f.handW.N : {x:f.x + d * 16, y:f.y - L - 40};
      st.el.push({k:'gust', x:sp.x, y:sp.y, born:t, life:.22, sc:.5});
      for(let i = 0; i < 10; i++) piece(st, sp.x, sp.y, rnd(-160, 160) - d * 60, rnd(-160, 160), 4, i % 2 ? WHT : GRASS_G[i % 3], rnd(.25, .45), 300);
    }
    if(act && step === 3 && p > .1 && p < SLAM_P){          // TNT block forms above the enemy and drops; a pixel marker on the floor shows where
      const k = ease((p - .12) / (SLAM_P - .12)), drop = ease((p - .3) / (SLAM_P - .3)), top = st.ty - (st.hasT ? st.th * .85 : 6);
      const by = (top - 20 - 150) + (150) * drop, a = clamp((p - .1) / .15, 0, 1) * .9;
      for(let i = -3; i <= 3; i++){ cx.save(); cx.globalAlpha = (.35 + .35 * Math.sin(t * 30 + i)) * k; cx.fillStyle = i % 2 ? WHT : '#dc2e17'; cx.fillRect(Math.round(st.tx + i * 8 - 3), Math.round(st.ty - 3), 6, 4); cx.restore(); }
      cx.save();                                                                      // rune ring on the floor + pillar of force above the target
      for(let i = 0; i < 12; i++){ const ang = t * 3 + i * .5236, rr2 = 30 + 3 * Math.sin(t * 12); cx.globalAlpha = .8 * k; cx.fillStyle = i % 2 ? WHT : '#dc2e17'; cx.fillRect(Math.round(st.tx + Math.cos(ang) * rr2 - 2), Math.round(st.ty + Math.sin(ang) * 8 - 3), 4, 3); }
      cx.globalAlpha = .16 * k * (.6 + .4 * Math.sin(t * 40)); cx.fillStyle = '#ffb347'; cx.fillRect(Math.round(st.tx - 4), Math.round(st.ty - 420), 8, 420);
      cx.globalAlpha = .35 * k; cx.fillStyle = WHT; cx.fillRect(Math.round(st.tx - 1), Math.round(st.ty - 420), 2, 420);
      cx.restore();
      piece(st, st.tx + rnd(-4, 4), by - 22, rnd(-40, 40), -rnd(40, 120), 3, Math.random() < .5 ? '#ffb347' : '#ec4318', .35, 400);   // fuse sparks
      tntBlock(cx, st.tx, by, 40, a, t, p);
    }
    // hand glow while he raises it for World Collapse
    if(act && step === 3 && p > .08 && p < SLAM_P && f._hw){ const h = f._hw.N; cx.save(); cx.globalAlpha = .6 + .3 * Math.sin(t * 40); cx.fillStyle = WHT; cx.fillRect(Math.round(h.x - 3), Math.round(h.y - 3), 6, 6); cx.restore(); }

    // ---- timed effects ----
    st.el = st.el.filter(e => t - e.born < e.life);
    st.el.forEach(e => {
      const k = (t - e.born) / e.life;
      cx.save();
      if(e.k === 'star'){            // 8-bit hit star
        const s = 6 + 24 * ease(k); cx.globalAlpha = 1 - k; cx.fillStyle = WHT;
        cx.fillRect(Math.round(e.x - s), Math.round(e.y - 2), s * 2, 4); cx.fillRect(Math.round(e.x - 2), Math.round(e.y - s), 4, s * 2);
        cx.fillStyle = '#bfe3ff'; const q = s * .62; [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(v => cx.fillRect(Math.round(e.x + v[0] * q - 2), Math.round(e.y + v[1] * q - 2), 4, 4));
        cx.fillStyle = WHT; cx.fillRect(Math.round(e.x - s * .3), Math.round(e.y - s * .3), s * .6, s * .6);
      }else if(e.k === 'ripple'){    // pixel crescents of bent space travelling forward
        for(let i = 0; i < 3; i++){
          const kk = clamp(k * 1.2 - i * .12, 0, 1); if(kk <= 0) continue; const r = e.r0 + (e.r1 - e.r0) * ease(kk); cx.globalAlpha = (1 - kk) * .9;
          for(let a = -.9; a <= .91; a += .3){ cx.fillStyle = (Math.round(a * 10) + i) % 2 ? WHT : '#8fd0ff'; cx.fillRect(Math.round(e.x + e.d * Math.cos(a) * r - 2), Math.round(e.y + Math.sin(a) * r * .9 - 2), 4, 4); }
        }
      }else if(e.k === 'gust'){      // wind burst: rings of pale squares + a white core
        for(let r = 0; r < 2; r++){
          const kk = clamp(k * 1.25 - r * .18, 0, 1); if(kk <= 0) continue; const rad = 6 + (r ? 30 : 46) * (e.sc || 1) * ease(kk); cx.globalAlpha = (1 - kk) * .95;
          for(let i = 0; i < 12; i++){ const a = i * .5236 + r * .26; cx.fillStyle = WIND[(i + r) % 3]; cx.fillRect(Math.round(e.x + Math.cos(a) * rad - 3), Math.round(e.y + Math.sin(a) * rad * .8 - 3), 6, 6); }
        }
        cx.globalAlpha = (1 - k) * .9; cx.fillStyle = '#eef6f8'; const cs = 20 * (1 - k) + 4; cx.fillRect(Math.round(e.x - cs / 2), Math.round(e.y - cs / 2), cs, cs);
      }else if(e.k === 'crack'){     // glowing cracks run along the floor
        const reach = ease(Math.min(1, k * 3)); cx.globalAlpha = 1 - k * k;
        [-1, 1].forEach(sg => { for(let i = 0; i < 12; i++){ if(8 + i * 7 > 90 * reach + 8) break; if(hash(i * 3 + sg) < .3) continue; cx.fillStyle = i % 2 ? '#ffb347' : '#dc2e17'; cx.fillRect(Math.round(e.x + sg * (8 + i * 7)), Math.round(e.y + Math.floor(hash(i + sg * 13) * 3) - 2), 4, 2); } });
      }else if(e.k === 'pulse'){     // ring of pale squares leaving the body when a cast starts
        const rad = 10 + 26 * ease(k); cx.globalAlpha = (1 - k) * .8;
        for(let i = 0; i < 12; i++){ const a = i * .5236; cx.fillStyle = WIND[i % 3]; cx.fillRect(Math.round(e.x + Math.cos(a) * rad - 2), Math.round(e.y + Math.sin(a) * rad * 1.15 - 2), 4, 4); }
      }else if(e.k === 'flash'){     // impact flash
        cx.globalAlpha = (1 - k) * .9; cx.fillStyle = WHT; const s = 44 + 16 * k; cx.fillRect(Math.round(e.x - s / 2), Math.round(e.y - s / 2), s, s);
      }else if(e.k === 'ground'){    // pixel shockwave rolling along the floor
        const R2 = 130 * ease(k); cx.globalAlpha = 1 - k;
        for(let j = 0; j < 8; j++){ const off = R2 - j * 14; if(off < 4) continue; [-1, 1].forEach(sg => { const h = 4 + Math.floor(hash(j * 5 + sg) * 8) * (1 - k); cx.fillStyle = j % 2 ? '#ffb347' : '#dc2e17'; cx.fillRect(Math.round(e.x + sg * off - 3), Math.round(e.y - h), 6, h); if(j % 2 === 0){ cx.strokeStyle = WHT; cx.lineWidth = 1; cx.strokeRect(Math.round(e.x + sg * off - 3) + .5, Math.round(e.y - h) + .5, 5, h - 1); } }); }
      }
      cx.restore();
    });

    // ---- pixel pieces (fragments / particles) ----
    st.pcs.forEach(q => { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += q.g * dt; });
    st.pcs = st.pcs.filter(q => q.life > 0);
    st.pcs.forEach(q => {
      cx.globalAlpha = clamp(q.life / q.max * 1.6, 0, 1);
      if(q.col === '#05060c'){ cx.fillStyle = WHT; cx.fillRect(Math.round(q.x - q.s / 2) - 1, Math.round(q.y - q.s / 2) - 1, q.s + 2, q.s + 2); }
      cx.fillStyle = q.col; cx.fillRect(Math.round(q.x - q.s / 2), Math.round(q.y - q.s / 2), q.s, q.s);
    });
    cx.globalAlpha = 1;
  }

  // ---- ART DEFINITION ----
  Characters.art('herobrine', {
    // default limbs / head / belt are made (almost) invisible - this art draws square ones instead. Sizes still drive the ragdoll skeleton.
    body:{head:{r:6.5}, torso:{len:13, w:11}, uArm:{len:9.5, w:.01}, fArm:{len:9.5, w:.01}, hand:{r:.01}, thigh:{len:9.5, w:.01}, shin:{len:9.5, w:.01}, foot:{len:6, w:3},
          belt:.01, shN:1.2, shF:-1.2, outlineW:0, outline:NONE, noRings:true},
    colors:{shirt:NONE, limb:NONE, far:NONE, head:NONE, dark:NONE, hand:NONE, legs:NONE, legsFar:NONE},

    // far arm + far leg: drawn first, so the torso covers them
    behind(cx, f, t, S){
      const W = f.flash > 0, L = hover(f, t);
      cx.translate(0, -L);
      if(!W){   // soft pale halo
        const g = cx.createRadialGradient(S.pel.x, S.pel.y - 10, 4, S.pel.x, S.pel.y - 10, 34);
        g.addColorStop(0, 'rgba(210,235,255,.13)'); g.addColorStop(1, 'rgba(210,235,255,0)');
        cx.fillStyle = g; cx.beginPath(); cx.arc(S.pel.x, S.pel.y - 10, 34, 0, 7); cx.fill();
      }
      leg(cx, S.lF, W, true);
      arm(cx, S.aF.s, S.aF.el, S.aF.hand, W, true);
    },

    // idle AND moving: he never walks, he glides. Upright, legs hanging straight, arms slightly out, a slow breathing sway.
    pose(tg, f, t, run){
      const m = clamp((f.vx || 0) * f.face / 240, -1, 1), am = Math.abs(m);   // m = how fast he glides forward (+) / back (-)
      const b = Math.sin(t * 1.6) * .05, b2 = Math.sin(t * 1.15 + 1.3) * .05;
      tg.lean = m * .13 + Math.sin(t * .9) * .015; tg.head = Math.sin(t * 1.3 + .5) * .04 - m * .05;      // leans into the glide, head drifts a little
      tg.aN = GUARD.aN + b - m * .3 + am * .1;  tg.eN = GUARD.eN + .05 + Math.sin(t * 2.1) * .04 + am * .2;   // arms drift out of sync and trail behind when he moves
      tg.aF = GUARD.aF + b2 - m * .25;          tg.eF = GUARD.eF + .05 + Math.sin(t * 2.4 + 1) * .04 + am * .2;
      tg.tN = GUARD.tN + Math.sin(t * 1.7) * .07 - m * .45;       tg.kN = GUARD.kN + .06 + Math.sin(t * 1.7 + .8) * .08 + am * .35;   // legs dangle, then stream out behind
      tg.tF = GUARD.tF + Math.sin(t * 1.7 + 2.2) * .07 - m * .4;  tg.kF = GUARD.kF + .06 + Math.sin(t * 1.7 + 3) * .08 + am * .3;
    },

    attack(tg, p, A, K){
      const P = COMBO[A.skill === 'tntcart' || A.skill === 'creativemode' || A.skill === 'finalcommand' ? 2 : (A.step || 0)] || JAB, hit = P.arm,   // TNT MINECART / CREATIVE MODE / FINAL COMMAND reuse the Block Strike pose: hand lifts beside the head, then flicks the block
           guard = hit === 'N' ? 'F' : 'N';
      tg['a' + hit] = K(p, P.a); tg['e' + hit] = K(p, P.e);
      tg['a' + guard] = K(p, P.ga || [[0,GUARD['a' + guard]],[.25,.85],[C,.4],[1,GUARD['a' + guard]]]);
      tg['e' + guard] = GUARD['e' + guard];
      tg.lean = K(p, P.lean);
      tg.tN = K(p, P.tN); tg.kN = K(p, P.kN); tg.tF = K(p, P.tF); tg.kF = K(p, P.kF);
      tg.head = -tg.lean * .35;
      if((A.step || 0) === 3 && p > .14 && p < .48) tg['a' + hit] += Math.sin(p * 80) * .05;   // the raised hand trembles with power
    },

    spring(p, A){
      const T = TIMING[A.step || 0] || TIMING[0];
      if(p < T.r - .04) return {k:340, d:28};
      if(p < T.c + .08) return {k:1000, d:62};
      return {k:220, d:24};
    },

    // blocky torso (cyan shirt)
    torso(cx, S, B, P, W){
      cx.save(); cx.translate(0, -LIFT);   // torso() gets no fighter, so behind() leaves the hover height in LIFT
      const l = S.lean, ux = Math.sin(l), uy = -Math.cos(l), fx = Math.cos(l), fy = Math.sin(l);
      const pt = (a, b) => ({x:S.pel.x + ux * a + fx * b, y:S.pel.y + uy * a + fy * b});
      const h = 6.2;                                   // half depth
      const q = [pt(-3, -h), pt(B.torso.len + 1.5, -h), pt(B.torso.len + 1.5, h), pt(-3, h)];
      cx.lineJoin = 'miter';
      cx.beginPath(); q.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.closePath();
      cx.strokeStyle = OUT; cx.lineWidth = 2; cx.stroke(); cx.fillStyle = W ? WHT : SHIRT; cx.fill();
      if(!W){
        // darker back strip + shaded bottom hem + neck notch
        const strip = [pt(-3, -h), pt(B.torso.len + 1.5, -h), pt(B.torso.len + 1.5, -h + 3), pt(-3, -h + 3)];
        cx.beginPath(); strip.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.closePath(); cx.fillStyle = SHIRT_D; cx.fill();
        const nk = [pt(B.torso.len + 1.5, 0), pt(B.torso.len - 1.6, 0), pt(B.torso.len + 1.5, 3.4)];
        cx.beginPath(); nk.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.closePath(); cx.fillStyle = SKIN; cx.fill();
      }
      cx.restore();
    },

    fx(cx, f, t, G){ heroFx(cx, f, t, G); },

    // under the body: floor shadow (shrinks as he rises), glide afterimages, soft cast glow
    fxBack(cx, f, t, G){
      if(f.dead) return;
      const st = fxState(f, t), L = f._hv ? f._hv.l : 0, ck = f._hv ? f._hv.ck : 0;
      if(f.gr){ const w = Math.max(7, 15 - L * .5); cx.save(); cx.globalAlpha = .26; cx.fillStyle = '#000'; [[-1, .55], [1, 1], [3, .55]].forEach(r => { const ww = Math.round(w * r[1]); cx.fillRect(Math.round(f.x - ww), Math.round(f.y + r[0]), ww * 2, 2); }); cx.restore(); }
      if(Math.abs(f.vx || 0) > 140 && t - (st.gt || 0) > .045){ st.gt = t; (st.gh = st.gh || []).push({x:f.x, y:f.y, l:L, born:t}); }
      if(st.gh){ st.gh = st.gh.filter(g => t - g.born < .24); st.gh.forEach(g => { const k = (t - g.born) / .24, by = g.y - g.l; cx.save(); cx.globalAlpha = .2 * (1 - k); cx.fillStyle = '#bfe3ff';
        cx.fillRect(Math.round(g.x - 4), Math.round(by - 20), 8, 20); cx.fillRect(Math.round(g.x - 6), Math.round(by - 33), 12, 13); cx.fillRect(Math.round(g.x - 6.5), Math.round(by - 46), 13, 13); cx.restore(); }); }
      if(ck > .05){ const gx = f.x, gy = f.y - L - 26, g = cx.createRadialGradient(gx, gy, 4, gx, gy, 46); g.addColorStop(0, 'rgba(230,245,255,' + (.3 * ck) + ')'); g.addColorStop(1, 'rgba(230,245,255,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(gx, gy, 46, 0, 7); cx.fill(); }
    },

    // Block Strike projectile: the grass block (kind 2 = combo step 3) with a short fading trail. The break fragments are spawned in heroFx when it ends.
    tiltShot:true,   // aimed basic shots: registry.js tilts the shot drawing along the real flight direction
    shot(cx, s, t){
      if(s.kind === 'bomb'){ tntBlock(cx, s.x, s.y, 24, 1, s.age, s.age / ((s.T || 1) + .3)); return; }   // TNT THROW (skill I): the primed TNT block, blinking faster as it flies
      const dir = Math.sign(s.vx) || 1;
      for(let i = 3; i >= 1; i--) grassBlock(cx, s.x - dir * i * 9, s.y, 20 - i * 2, .2 - i * .04);
      grassBlock(cx, s.x, s.y, 20, 1);
      if(s.age < .06){ cx.save(); cx.globalAlpha = (1 - s.age / .06) * .7; cx.fillStyle = WHT; cx.fillRect(s.x - 11, s.y - 11, 22, 22); cx.restore(); }
    },

    foot(){},   // the shoe is part of the leg (drawn in leg())

    front(cx, f, t, S, P){
      const W = f.flash > 0, A = f.A || {};
      f._hw = {N:{x:f.x + f.face * S.aN.hand.x, y:f.y + S.aN.hand.y - LIFT}, F:{x:f.x + f.face * S.aF.hand.x, y:f.y + S.aF.hand.y - LIFT}};   // hands in world coords (effects)
      f.handW = {N:{x:f.x + f.face * 16, y:f.y - LIFT - 40}, F:{x:f.x + f.face * 16, y:f.y - LIFT - 40}};                                    // Block Strike spawns the grass block BESIDE him, not at the fist
      cx.translate(0, -LIFT);
      leg(cx, S.lN, W, false);
      head(cx, S, t, W, A);
      arm(cx, S.aN.s, S.aN.el, S.aN.hand, W, false);
      // charge meter while holding ATK
      if(f.charging && f.chg > 0){
        const r = clamp(f.chg / ((A && A.chargeMax) || 1), 0, 1), x = S.head.x - 11, y = S.head.y - 14, full = r >= 1;
        cx.fillStyle = 'rgba(0,0,0,.7)'; cx.fillRect(x - 1, y - 1, 24, 5);
        cx.fillStyle = full ? (Math.sin(t * 50) > 0 ? WHT : GLOW) : 'rgb(' + Math.round(80 + 80 * r) + ',' + Math.round(150 + 80 * r) + ',255)';
        cx.fillRect(x, y, 22 * r, 3);
      }
    }
  });
})();