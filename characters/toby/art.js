// TOBY art - THE MISSING SEMICOLON (sleepy office programmer). Shared ragdoll (body.js); only the LOOK is here.
// Hooks: body, colors, pose, torso, foot, behind (open laptop backpack, hood), front (hem, sleeves, coffee, laptop, face, hair), attack + spring (combo poses), fx (duck, swing trails, splat, smash landing), shot.
// Combo timing is shared with skills.js: hit 4 = yank (p .05-.15), grip + crouch, small hop (p .30), LANDING at p .68 (hop 340, T .74).
// Hits 2+3 = plain laptop whips, KEYCAPS fly off it (no glowing trail). Hit 4 = he pulls the laptop out of the bag and smashes with BOTH hands on it.
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k, OUT = '#0b0f1c';
  const HOOD='#3a3f4b', HOOD_D='#2b303a', HOOD_L='#4d5362', SLV='#363b47', SLV_F='#2a2f39', PANT='#4b505c', PANT_F='#383c46',
    SKIN='#ecdcd2', HAIR='#14161c', PACK='#46597f', PACK_D='#33415f', PACK_L='#5d74a3', LAP='#c4cad6', LAP_D='#8a93a6',
    SLIP='#6f7d9a', SLIP_L='#8f9cb7', SLIP_D='#3b4256', SLIP_F='#566380', GLO='#8fa4d8', PINK='#f29cc0', PINK_D='#d8739c', DIG='#9b7bff', DUCK='#ffd23c', BEAK='#ff8f1f', COF='#6b4430', COF_L='#9a6a4a';

  // ---- helpers (local space: origin = feet, x = forward, y = down) ----
  const ink = (cx, col, lw) => { cx.fillStyle = col; cx.fill(); cx.lineWidth = lw || 1.1; cx.strokeStyle = OUT; cx.lineJoin = 'round'; cx.stroke(); };
  const ell = (cx, x, y, a, b, r, col, lw) => { cx.beginPath(); cx.ellipse(x, y, a, b, r || 0, 0, 7); if(col) ink(cx, col, lw); };
  const dot = (cx, x, y, r, col) => { cx.fillStyle = col; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill(); };
  const rr = (cx, x, y, w, h, r) => { cx.beginPath(); cx.roundRect ? cx.roundRect(x, y, w, h, r) : cx.rect(x, y, w, h); };
  const poly = (cx, pts, col, lw) => { cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.closePath(); ink(cx, col, lw); };
  const line = (cx, col, lw, ...q) => { cx.strokeStyle = col; cx.lineWidth = lw; cx.beginPath(); cx.moveTo(q[0], q[1]); cx.lineTo(q[2], q[3]); cx.stroke(); };
  // outlined round limb through several points (round joins hide the default joint circles)
  function limb(cx, pts, w, col, ow){
    cx.lineCap = cx.lineJoin = 'round';
    [[OUT, w + (ow == null ? 2.2 : ow)], [col, w]].forEach(([c, l]) => { cx.strokeStyle = c; cx.lineWidth = l; cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.stroke(); });
  }
  const lp = (a, b, k) => ({x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k});
  function semi(cx, x, y, s, col){                           // ';' drawn from shapes
    cx.fillStyle = col; cx.beginPath(); cx.arc(x, y - 3.2 * s, 1.15 * s, 0, 7); cx.fill();
    cx.beginPath(); cx.arc(x, y + 1.3 * s, 1.15 * s, 0, 7); cx.fill();
    cx.beginPath(); cx.moveTo(x + .9 * s, y + 1.6 * s); cx.quadraticCurveTo(x + .5 * s, y + 3.6 * s, x - s, y + 4.5 * s); cx.lineTo(x - .3 * s, y + 1.9 * s); cx.fill();
  }

  // ---- combo helpers ----
  // keyframes [[time,value],...] with smooth steps (same idea as keys() in body.js)
  const kf = (p, k) => { if(p <= k[0][0]) return k[0][1]; for(let i = 1; i < k.length; i++) if(p <= k[i][0]){ const a = k[i - 1], b = k[i], u = (p - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u); } return k[k.length - 1][1]; };
  const ease = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  // combo steps: 0 = coffee splash, 1-2 = laptop swings, 3 = jump smash. p = progress of the swing 0..1 (same p as attack() below).
  const stepOf = f => (f.atk > 0 && f.A && !f.A.skill) ? (f.A.step || 0) : -1;
  const progOf = f => f.A ? clamp(1 - f.atk / f.A.time, 0, 1) : 0;
  // where is the laptop? k = 0 in the bag .. 1 in his hand. out = it is outside the bag.
  //   hit 2: pulled out of the bag in the first 20% of the swing. hit 3: already in hand, tucked back into the bag at the end.
  //   hit 4: yanked out FAST (p .05 -> .15) while he crouches to jump.
  function lapInfo(f){
    const R = {k:0, out:false, st:-1, p:1};
    if(!f.A || f.A.skill) return R;
    const sw = f.atk > 0, st = sw ? (f.A.step || 0) : (f.comboT > 0 ? (f.cs || 0) : 0), p = sw ? progOf(f) : 1;
    R.st = st; R.p = p;
    if(st === 1) R.k = sw ? ease(p / .2) : 1;
    else if(st === 2) R.k = sw ? 1 - ease((p - .8) / .2) : 0;
    else if(st === 3) R.k = sw ? ease((p - .05) / .1) : 0;
    R.out = R.k > .04;
    return R;
  }
  // lid: swings flap it a little, the smash opens it high and SLAMS it shut at the landing (p .74 = the landing, see skills.js timing)
  const laptopOpen = f => {
    if(f.atk <= 0 || !f.A || f.A.skill) return 0;
    const st = f.A.step || 0, p = progOf(f);
    if(st === 3) return kf(p, [[0,0],[.14,0],[.3,.3],[.48,.45],[.54,.5],[.62,.25],[.68,0],[1,0]]);   // two hands hold it: only a small flap, it snaps shut on the landing
    if(st === 1 || st === 2) return kf(p, [[0,0],[.25,.35],[.55,.12],[.8,0],[1,0]]);
    return 0;
  };
  // the laptop = a slab that continues the forearm (so it follows every swing). open 0..1 lifts the lid off the deck.
  // sh = shift toward the bag while he is still pulling it out, glow 0..1 = purple glow (the smash). Returns the tip of the laptop.
  function drawLaptop(cx, hand, el, open, W, sh, glow){
    let ux = hand.x - el.x, uy = hand.y - el.y; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
    const sx = sh ? sh.x : 0, sy = sh ? sh.y : 0;
    const H = {x:hand.x - ux * 2.2 + sx, y:hand.y - uy * 2.2 + sy}, T = {x:hand.x + ux * 12.4 + sx, y:hand.y + uy * 12.4 + sy};
    cx.save();
    if(glow > .02 && !W){ cx.shadowColor = DIG; cx.shadowBlur = 5 + 11 * glow; }
    if(open > .03){
      limb(cx, [H, T], 3.4, W ? '#fff' : LAP_D, 1.8);                                                   // deck
      if(!W) for(let i = 0; i < 3; i++){ const q = lp(H, T, .3 + i * .22); dot(cx, q.x, q.y, .45, '#4a5266'); }   // a few keys
      const a = -open * 1.8, c = Math.cos(a), sn = Math.sin(a), E = {x:H.x + (ux * c - uy * sn) * 13, y:H.y + (ux * sn + uy * c) * 13};
      limb(cx, [H, E], 3.6, W ? '#fff' : LAP, 1.8);                                                      // lid
      if(!W){ const m = lp(H, E, .55); semi(cx, m.x, m.y, .8, GLO); }
    }else{
      limb(cx, [H, T], 4.2, W ? '#fff' : LAP, 1.8);                                                      // closed laptop
      if(!W){ const m = lp(H, T, .6); semi(cx, m.x, m.y, .8, GLO); const e = lp(H, T, .12); dot(cx, e.x, e.y, .6, LAP_D); }
    }
    cx.restore();
    return T;
  }

  // ---- per-fighter effect state (world space, drawn by fx()) ----
  const fxOf = f => f._tx || (f._tx = {gr:true, tr:[], pt:[], live:[], dustT:0, spT:0, kT:0, kb:false, cf:false, eh:null});
  const emit = (X, t, o) => { o.t0 = t; X.pt.push(o); if(X.pt.length > 160) X.pt.shift(); };
  const PXC = [DIG, '#6fb1ff', '#e4e9ff'];
  // a keycap popping off the broken laptop: tumbles, falls, lands on the floor line gy and fades
  const keyCap = (X, t, x, y, vx, vy, gy) => emit(X, t, {k:'key', x, y, vx, vy, g:950, life:rnd(.55, .9), sz:rnd(2.6, 3.9), rot:rnd(0, 6.3), spin:rnd(-18, 18), lg:Math.floor(rnd(0, 3)), gy});

  // swing trail: a ribbon between the hand and a point past the laptop tip, recorded every frame from front()
  function recTrail(f, t, X, st, base, far){
    const last = X.tr[X.tr.length - 1];
    if(last && t - last.t < .006) return;
    X.tr.push({t, st, ax:f.x + f.face * base.x, ay:f.y + base.y, bx:f.x + f.face * far.x, by:f.y + far.y});
  }
  function drawTrail(cx, X, t){
    while(X.tr.length && t - X.tr[0].t > .24) X.tr.shift();
    const tr = X.tr; if(tr.length < 2) return;
    cx.save(); cx.lineJoin = 'round';
    const P = (a, b, k) => [a.ax + (a.bx - a.ax) * k, a.ay + (a.by - a.ay) * k, b.ax + (b.bx - b.ax) * k, b.ay + (b.by - b.ay) * k];
    for(let i = 1; i < tr.length; i++){
      const a = tr[i - 1], b = tr[i]; if(b.st !== a.st || b.t - a.t > .05) continue;
      const k = clamp(1 - (t - b.t) / .22, 0, 1); if(k <= 0) continue;
      const big = b.st === 3;
      [[.0, 1, big ? PINK_D : DIG, .5], [.35, 1, '#6fb1ff', .6], [.82, 1, '#ffffff', .85]].forEach(([f0, f1, col, al]) => {
        const p0 = P(a, b, f0), p1 = P(a, b, f1);
        cx.globalAlpha = k * k * al; cx.fillStyle = col; cx.beginPath();
        cx.moveTo(p0[0], p0[1]); cx.lineTo(p1[0], p1[1]); cx.lineTo(p1[2], p1[3]); cx.lineTo(p0[2], p0[3]); cx.closePath(); cx.fill();
      });
    }
    cx.restore();
  }

  // coffee splash flying: wobbling teardrop, stretched along the flight, droplets peeling off behind it, flattens as it reaches the end of its short range
  const SPL_LIFE = .17;   // = shot.life in skills.js
  function drawSplash(cx, s, t){
    const d = s.vx < 0 ? -1 : 1, a = s.age || 0, u = clamp(a / SPL_LIFE, 0, 1), wob = Math.sin(a * 70);
    cx.save(); cx.translate(s.x, s.y); cx.scale(d, 1); cx.lineJoin = 'round';
    cx.globalAlpha = .55; cx.fillStyle = COF;
    cx.beginPath(); cx.moveTo(-4, -3); cx.quadraticCurveTo(-18, -1.5 + wob, -30 - 8 * u, 1.5); cx.quadraticCurveTo(-18, 2.5, -4, 3); cx.fill(); cx.globalAlpha = 1;      // thin coffee streak
    for(let i = 1; i <= 8; i++){
      const h = Math.sin(i * 12.9898 + 4.1) * 43758.5453, j = (h - Math.floor(h)) - .5, r = 3 - i * .3;
      if(r <= .5) continue;
      const bx = -5 - i * 4.6, by = j * 10 + a * a * 260 * (i / 8) + wob * .6;                             // droplets sag down as they fall behind
      dot(cx, bx, by, r + .8, OUT); dot(cx, bx, by, r, i % 2 ? COF : COF_L);
    }
    const sx = 1.45 - .55 * u + wob * .06, sy = .8 + .45 * u * u;                                           // stretched at first, then squashes flat ahead of the splat
    cx.scale(sx, sy);
    const N = 9, R = 5.6 + 1.4 * u; cx.beginPath();
    for(let i = 0; i < N; i++){ const an = i / N * 6.2832, rr0 = R * (1 + .16 * Math.sin(a * 55 + i * 2.1) + (Math.cos(an) > .4 ? .14 : 0)), x = Math.cos(an) * rr0, y = Math.sin(an) * rr0; i ? cx.lineTo(x, y) : cx.moveTo(x, y); }
    cx.closePath(); ink(cx, COF, 1.2);
    ell(cx, 1.6, -2.4, 2.4, 1.1, -.3); cx.fillStyle = 'rgba(255,230,200,.65)'; cx.fill();
    cx.restore();
  }
  // the splat: the splash hits something (or runs out): flat puddle star, a crown of droplets and a ring
  function splat(X, t, x, y, d){
    emit(X, t, {k:'splat', x, y, d, life:.42, sd:Math.random() * 9});
    for(let i = 0; i < 11; i++){ const an = rnd(-2.6, .2), sp = rnd(70, 250); emit(X, t, {k:'drop', x, y, vx:Math.cos(an) * sp * .7 - d * rnd(0, 90), vy:Math.sin(an) * sp, g:900, life:rnd(.3, .5), sz:rnd(1.2, 2.8), col:i % 3 ? COF : COF_L}); }
    for(let i = 0; i < 3; i++) emit(X, t, {k:'steam', x:x + rnd(-6, 6), y:y - 2, vx:rnd(-12, 12), vy:rnd(-30, -55), life:.55, sz:rnd(3, 5)});
  }
  // the smash landing: ground rings, cracks, dust, flying pixels + semicolons, a white flash
  function landing(X, t, f, G){
    const x = f.x + f.face * 22, y = f.y;
    emit(X, t, {k:'flash', x, y:y - 6, life:.14});
    emit(X, t, {k:'ring', x:f.x + f.face * 14, y, life:.5, R:92, col:DIG, lw:5});
    emit(X, t, {k:'ring', x:f.x + f.face * 14, y, life:.4, R:66, col:'#6fb1ff', lw:3, dl:.04});
    emit(X, t, {k:'ring', x:f.x + f.face * 14, y, life:.3, R:42, col:'#fff', lw:2, dl:.07});
    for(let i = 0; i < 7; i++){ const dir = i < 4 ? f.face : -f.face; emit(X, t, {k:'crack', x:f.x + f.face * 14, y, dir, len:rnd(22, 56), life:.6, sd:Math.random() * 9}); }
    for(let i = 0; i < 12; i++) emit(X, t, {k:'dust', x:f.x + rnd(-10, 30) * f.face, y:y - 1, vx:rnd(-190, 190), vy:rnd(-40, -18), life:rnd(.4, .65), sz:rnd(4, 8)});
    for(let i = 0; i < 18; i++){ const an = rnd(-2.9, -.25), sp = rnd(120, 420); emit(X, t, {k:'px', x, y:y - 4, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, g:1100, life:rnd(.35, .65), sz:rnd(2, 4.5), col:PXC[i % 3]}); }
    for(let i = 0; i < 4; i++){ const an = rnd(-2.5, -.6), sp = rnd(120, 260); emit(X, t, {k:'semi', x, y:y - 8, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, g:700, life:.7, sz:rnd(1.6, 2.6), rot:rnd(-3, 3)}); }
    if(G) G.shake = Math.max(G.shake || 0, .55);   // a miss still shakes the screen a little (a hit shakes it harder through skills.js)
  }
  // draw + move every effect particle (analytic, no per-frame state)
  function drawParts(cx, X, t){
    X.pt = X.pt.filter(o => t - o.t0 < o.life + (o.dl || 0));
    X.pt.forEach(o => {
      const a = t - o.t0 - (o.dl || 0); if(a < 0) return;
      const u = clamp(a / o.life, 0, 1), x = o.x + (o.vx || 0) * a, y = o.y + (o.vy || 0) * a + .5 * (o.g || 0) * a * a;
      cx.save();
      if(o.k === 'drop'){ dot(cx, x, y, o.sz + .7, OUT); dot(cx, x, y, o.sz, o.col); }
      else if(o.k === 'px'){ cx.globalAlpha = 1 - u * u; cx.fillStyle = o.col; cx.fillRect(x - o.sz / 2, y - o.sz / 2, o.sz, o.sz); }
      else if(o.k === 'key'){
        const vx0 = o.vx || 0, vy0 = o.vy || 0, ac = o.gy != null ? (-vy0 + Math.sqrt(vy0 * vy0 + 2 * o.g * Math.max(0, o.gy - o.y))) / o.g : 1e9, aa = Math.min(a, ac);
        const kx = o.x + vx0 * aa, ky = a >= ac ? o.gy - 1.2 : y, s0 = o.sz;
        cx.globalAlpha = 1 - ease((u - .6) / .4); cx.translate(kx, ky); cx.rotate(o.rot + o.spin * aa);
        rr(cx, -s0 / 2, -s0 / 2, s0, s0, s0 * .22); ink(cx, '#aab3c8', .8);                                   // keycap body
        rr(cx, -s0 * .34, -s0 * .4, s0 * .68, s0 * .62, s0 * .16); cx.fillStyle = '#eef1fa'; cx.fill();       // lighter top face
        cx.fillStyle = o.lg === 2 ? DIG : '#4a5266';
        if(o.lg === 1) cx.fillRect(-s0 * .22, -s0 * .1, s0 * .44, s0 * .16); else cx.fillRect(-s0 * .1, -s0 * .2, s0 * .2, s0 * .3);   // legend mark
      }
      else if(o.k === 'semi'){ cx.globalAlpha = 1 - u; cx.translate(x, y); cx.rotate(o.rot * a * 4); semi(cx, 0, 0, o.sz, DIG); }
      else if(o.k === 'dust' || o.k === 'steam'){
        const sz = o.sz * (1 + u * (o.k === 'dust' ? 1.6 : 1.2)); cx.globalAlpha = (o.k === 'dust' ? .5 : .4) * (1 - u);
        cx.fillStyle = o.k === 'dust' ? '#b9bccd' : '#ece6e0'; cx.beginPath(); cx.arc(x - (o.vx || 0) * a * .6, y - (o.k === 'dust' ? 3 * u * 5 : 0), sz, 0, 7); cx.fill();
      }
      else if(o.k === 'splat'){
        const e = ease(u * 2.4), R = 4 + 15 * e, fade = 1 - ease((u - .45) / .55); cx.translate(o.x, o.y); cx.scale(o.d, 1); cx.globalAlpha = fade; cx.lineJoin = 'round';
        cx.beginPath(); const N = 14;
        for(let i = 0; i < N; i++){ const h = Math.sin((i + o.sd) * 12.9898) * 43758.5453, j = h - Math.floor(h), rr0 = R * (i % 2 ? .55 : .95 + j * .5), an = i / N * 6.2832; const px = Math.cos(an) * rr0 * .8 - 2, py = Math.sin(an) * rr0; i ? cx.lineTo(px, py) : cx.moveTo(px, py); }
        cx.closePath(); ink(cx, COF, 1.2);
        cx.fillStyle = 'rgba(255,230,200,.5)'; cx.beginPath(); cx.ellipse(-3, -R * .25, R * .28, R * .12, -.4, 0, 7); cx.fill();
      }
      else if(o.k === 'flash'){
        const r = 26 * (1 - u * .4); cx.globalAlpha = 1 - u; const g = cx.createRadialGradient(o.x, o.y, 0, o.x, o.y, r);
        g.addColorStop(0, '#ffffff'); g.addColorStop(.35, 'rgba(190,170,255,.8)'); g.addColorStop(1, 'rgba(155,123,255,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(o.x, o.y, r, 0, 7); cx.fill();
        cx.strokeStyle = '#fff'; cx.lineWidth = 1.6; for(let i = 0; i < 8; i++){ const an = i * .785 + .2, r0 = 8 + 14 * u, r1 = r0 + 12 * (1 - u); cx.beginPath(); cx.moveTo(o.x + Math.cos(an) * r0, o.y + Math.sin(an) * r0 * .8); cx.lineTo(o.x + Math.cos(an) * r1, o.y + Math.sin(an) * r1 * .8); cx.stroke(); }
      }
      else if(o.k === 'ring'){
        cx.globalAlpha = (1 - u) * .9; cx.strokeStyle = o.col; cx.lineWidth = o.lw * (1 - u * .7); cx.beginPath(); cx.ellipse(o.x, o.y, 6 + o.R * ease(u * 1.15), 2 + o.R * .22 * ease(u * 1.15), 0, 0, 7); cx.stroke();
      }
      else if(o.k === 'crack'){
        const k = ease(u * 4), L = o.len * k; cx.globalAlpha = 1 - ease((u - .35) / .65); cx.lineCap = 'round'; cx.strokeStyle = OUT; cx.lineWidth = 3.4; cx.beginPath(); cx.moveTo(o.x, o.y + 1);
        const seg = 4, pts = []; for(let i = 1; i <= seg; i++){ const h = Math.sin((i + o.sd) * 78.233) * 43758.5453, j = (h - Math.floor(h)) - .5; pts.push([o.x + o.dir * L * i / seg, o.y + 1 + j * 5 * (i / seg)]); }
        pts.forEach(q => cx.lineTo(q[0], q[1])); cx.stroke(); cx.strokeStyle = '#a9c4ff'; cx.lineWidth = 1.4; cx.beginPath(); cx.moveTo(o.x, o.y + 1); pts.forEach(q => cx.lineTo(q[0], q[1])); cx.stroke();
      }
      cx.restore();
    });
  }
  // speed streaks behind him while he dives
  function drawDive(cx, f, t){
    cx.save(); cx.lineCap = 'round';
    for(let i = 0; i < 6; i++){
      const h = Math.sin(i * 12.9898 + Math.floor(t * 30) * 7.7) * 43758.5453, j = (h - Math.floor(h)), x = f.x - f.face * (4 + j * 8) + (i - 2.5) * 3.2, y = f.y - 58 - j * 26, L = 14 + j * 18;
      cx.globalAlpha = .55; cx.strokeStyle = i % 2 ? '#6fb1ff' : '#e4e9ff'; cx.lineWidth = 1.4;
      cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x - f.face * L * .25, y - L); cx.stroke();
    }
    cx.restore();
  }

  // ---- cloth / hair sway: low-pass of numbers the game already has ----
  function cloth(f, t){
    const c = f._tb || (f._tb = {t, s:0, h:0, bp:0}), dt = clamp(t - c.t, 0, .05); c.t = t;
    if(dt > 0){
      const run = clamp((f.vx || 0) * f.face / 240, -1, 1), fall = clamp((f.vy || 0) / 900, -.3, 1), th = -run * .7 - fall * .2, k = n => Math.min(1, dt * n);
      c.s += (th + Math.sin(t * 2.1) * .04 - c.s) * k(8);
      c.h += (th * .9 - .15 + Math.sin(t * 3.3) * .06 - c.h) * k(6);
      c.bp += (-run * .1 - fall * .12 - c.bp) * k(7);
    }
    return c;
  }

  // did a nearby enemy just take damage? (rising edge of hp loss / hit flash / stun on an enemy in front of him). Runs every frame so the previous values stay fresh.
  function hitNow(f, G, X){
    const m = X.eh || (X.eh = new Map()); let hit = false;
    ((G && G.f) || []).forEach(o => {
      if(o === f || o.dead) return;
      const pv = m.get(o), cur = {hp:o.hp, fl:o.flash || 0, st:o.stun || 0}; m.set(o, cur);
      if(!pv) return;
      const dx = (o.x - f.x) * f.face; if(dx < -25 || dx > 140 || Math.abs(o.y - f.y) > 90) return;
      if((typeof cur.hp === 'number' && typeof pv.hp === 'number' && cur.hp < pv.hp - .01) || (cur.fl > 0 && !(pv.fl > 0)) || (cur.st > 0 && !(pv.st > 0))) hit = true;
    });
    return hit;
  }

  // ---- effect director: watches the fighter + the shots and spawns effects (runs from fx(), world space) ----
  function fxStep(f, t, G, X){
    const st = stepOf(f), p = progOf(f), lap = lapInfo(f);
    if(X.t != null && t < X.t - .5){ X.pt.length = 0; X.tr.length = 0; X.live.length = 0; }   // time went backwards (new match / menu preview)
    X.t = t;
    // smash: tiny takeoff puff, then the landing (skills.js: small hop, he lands at p .68 and the hit window is p .62 - .78)
    if(st === 3 && X.gr && !f.gr && p > .2 && p < .6){
      for(let i = 0; i < 4; i++) emit(X, t, {k:'dust', x:f.x + rnd(-8, 8), y:f.y - 1, vx:rnd(-150, 150), vy:rnd(-30, -10), life:rnd(.3, .5), sz:rnd(3, 6)});
      emit(X, t, {k:'ring', x:f.x, y:f.y, life:.25, R:20, col:'#6fb1ff', lw:2});
    }
    if(st === 3 && !X.gr && f.gr && p > .4) landing(X, t, f, G);
    X.gr = f.gr;
    // laptop pulled out of the bag: pixel pop at the hand
    const out = lap.out && f.atk > 0 && (lap.st === 1 || lap.st === 3);
    if(out && !X.out && f.handW) for(let i = 0; i < 8; i++){ const an = rnd(-3.1, 0), sp = rnd(60, 220); emit(X, t, {k:'px', x:f.handW.N.x, y:f.handW.N.y, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, g:500, life:rnd(.25, .45), sz:rnd(1.8, 3.4), col:PXC[i % 3]}); }
    X.out = out;
    // skid dust under the step-in of the two swings
    if((st === 1 || st === 2) && f.gr && Math.abs(f.vx) > 130 && t - X.dustT > .035){
      X.dustT = t; emit(X, t, {k:'dust', x:f.x - f.face * 8, y:f.y - 1, vx:-f.face * rnd(20, 90), vy:rnd(-30, -12), life:rnd(.25, .4), sz:rnd(2.5, 4.5)});
    }
    // sparks flying off the laptop while it moves fast
    const tr = X.tr, n = tr.length;
    if(n > 1 && st === 3 && t - X.spT > .02){
      const a = tr[n - 2], b = tr[n - 1], dt = b.t - a.t;
      if(dt > 0 && dt < .05 && Math.hypot(b.bx - a.bx, b.by - a.by) / dt > 380){
        X.spT = t; emit(X, t, {k:'px', x:b.bx, y:b.by, vx:rnd(-60, 60) - f.face * 40, vy:rnd(-60, 40), g:300, life:rnd(.2, .35), sz:rnd(1.6, 3), col:PXC[Math.floor(Math.random() * 3)]});
      }
    }
    // melee hits: effects only when the hit CONNECTS
    const hit = hitNow(f, G, X);
    if(st === 0){                                                    // hit 1: the coffee flick splats on the enemy
      if(p < .3) X.cf = false;
      if(hit && p > .3 && !X.cf){ X.cf = true; splat(X, t, f.x + f.face * 36, f.y - 28, f.face); }
    }else X.cf = false;
    if(st === 1 || st === 2){                                        // hits 2 + 3: a FEW keycaps pop off the laptop, only on contact (nothing flies on a miss)
      if(p < .3) X.kb = false;
      if(hit && p > .3 && !X.kb && f.handW){
        X.kb = true; const N = f.handW.N, B = f.handW.B || N;
        for(let i = 0; i < 4; i++){ const k = Math.random(); keyCap(X, t, lerp(B.x, N.x, .4 + k * .6), lerp(B.y, N.y, .4 + k * .6), f.face * rnd(50, 240) + rnd(-40, 40), st === 1 ? rnd(-300, -80) : rnd(-220, -20), f.y); }
      }
    }else X.kb = false;
    // coffee splash: follow it, and when it is gone (it hit something or ran out of range) splat
    const mine = ((G && G.sh) || []).filter(s => s.idx === f.idx && s.id === f.c.id && s.kind === 0), used = new Set();
    mine.forEach(s => {
      let best = null, bd = 60;
      X.live.forEach(o => { if(used.has(o)) return; const d = Math.hypot(o.x - s.x, o.y - s.y); if(d < bd){ bd = d; best = o; } });
      if(!best){ best = {}; X.live.push(best); }
      used.add(best); best.x = s.x; best.y = s.y; best.d = s.vx < 0 ? -1 : 1;
    });
    X.live = X.live.filter(o => { if(used.has(o)) return true; splat(X, t, o.x, o.y, o.d); return false; });
  }

  // ---- THE DUCK (own object, not part of the ragdoll; state in f._duck) ----
  function drawDuck(cx, o){
    cx.save(); cx.scale(o.face * .62 * (1 + o.sq * .12), .62 * (1 - o.sq * .16));
    if(o.shadow){ cx.fillStyle = 'rgba(0,0,0,.28)'; ell(cx, 0, 1, 8.6, 2.1); cx.fill(); }
    cx.rotate(o.rock);
    poly(cx, [[-5.6,-7.4],[-10.8,-10.8],[-9.6,-6.2],[-6.2,-3.8]], DUCK);
    ell(cx, 0, -5.4, 7.4, 5.3, 0, DUCK, 1.2);
    ell(cx, -2, -8.3, 3.1, 1.3, -.3); cx.fillStyle = 'rgba(255,240,168,.85)'; cx.fill();
    ell(cx, -1.1, -5.2, 3.6, 2.3, -.25 + o.flap, '#f6bc2c', 1);
    cx.save(); cx.translate(2.6, -8.4); cx.rotate(o.tilt); cx.translate(-2.6, 8.4);
    ell(cx, 7, -10.6, 2.1, .9, 0, '#d9680c', .9);
    cx.beginPath(); cx.arc(3.4, -12.4, 4.7, 0, 7); ink(cx, DUCK, 1.2);
    ell(cx, 7.5, -11.7, 2.4, 1.6, 0, BEAK, 1);
    dot(cx, 5, -13.3, 1.05, '#14110f'); dot(cx, 4.7, -13.6, .38, '#fff');
    cx.restore(); cx.restore();
  }
  function duckStep(f, t, G){
    let d = f._duck;
    if(!d) d = f._duck = {t, x:f.x - f.face * 24, y:f.y, vx:0, hy:0, hv:0, face:f.face, rock:0, ph:0, tilt:0, sq:0, flap:0, air:0, hurt:false};
    const dt = clamp(t - d.t, 0, .05); d.t = t; if(dt <= 0) return d;
    const k = n => Math.min(1, dt * n); let en = null, best = 1e9;
    (G.f || []).forEach(o => { if(o === f || o.dead) return; const dx = o.x - d.x, dy = o.y - d.y, q = dx * dx + dy * dy; if(q < best && Math.abs(dx) < 280 && Math.abs(dy) < 170){ best = q; en = o; } });
    if(Math.abs(f.x - d.x) > 320 || Math.abs(f.y - d.y) > 320){ d.x = f.x - f.face * 24; d.y = f.y; d.vx = 0; d.sq = 1; }   // left behind: pop back
    const ex = f.x - f.face * 24 - d.x, want = Math.abs(ex) > 9 ? clamp(ex * 6, -250, 250) : 0;
    d.vx += (want - d.vx) * k(10); d.x += d.vx * dt;
    d.y += ((f.gr ? f.y : f.y + 3 + Math.sin(t * 3.4) * 2) - d.y) * k(f.gr ? 12 : 4.5);
    d.air = clamp((f.y - d.y) / 10, 0, 1);
    const hurt = f.stun > 0; if(hurt && !d.hurt){ d.hv = -190; d.sq = .6; } d.hurt = hurt;   // startled hop
    d.hv += 900 * dt; d.hy += d.hv * dt; if(d.hy > 0){ d.hy = 0; d.hv = 0; }
    d.ph += dt * (Math.abs(d.vx) * .11 + 2);
    d.rock = Math.sin(d.ph * 1.6) * (.03 + .2 * clamp(Math.abs(d.vx) / 120, 0, 1));
    const nf = Math.abs(d.vx) > 40 ? Math.sign(d.vx) : en ? (en.x >= d.x ? 1 : -1) : d.face;
    if(nf !== d.face){ d.face = nf; d.sq = Math.max(d.sq, .35); }
    d.tilt += ((en ? ((t * .6) % 2.4 < 1.5 ? .45 : .12) : Math.sin(t * 1.3) * .05) - d.tilt) * k(8);   // "what is that?" head tilt
    d.sq = Math.max(0, d.sq - dt * 3.2); d.flap = d.air > .3 ? Math.sin(t * 30) * .6 : d.flap * .8;
    return d;
  }

  // =====================================================================================================
  // v2 KIT LOOKS: passive duck extras, the red code fragment, FIREWALL, CTRL + Z and RUNTIME EXCEPTION.
  // The rules are in arena.js (search TOBY); everything here only READS fighter state (f.dk, f.sx, f.fw, f.alt, f.rte, f.tfx, f.A) and draws.
  // =====================================================================================================
  const RED = '#ff3355', RED_L = '#ff9aa8', BLU = '#4fc3ff', BLU_L = '#bfe9ff', BLU_D = '#2d7bff';
  const hash = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
  const worldW = () => (typeof W === 'number' ? W : 880);
  const ERRS = ['ERR 0x00F4', 'NULL', 'STACK OVERFLOW', 'SEGFAULT', 'undefined', 'NaN', '404', '0xDEADBEEF', 'FATAL', 'KERNEL PANIC'];
  const GLYPHS = '{};()=<>/*&|!#01';

  // what is he doing with the laptop? null = nothing new (the old combo code handles its own laptop)
  function lapMode(f){
    const A = f.A; if(!A || !(f.atk > 0) || !A.skill) return null;
    const p = progOf(f), sk = A.skill;
    if(sk === 'syntaxerror' || sk === 'firewall') return {m:'type', sk, p, el:p * A.time, cl:0};
    if(sk === 'ctrlz') return {m:'type', sk, p, el:A.ty || 0, ph:A.ph, cl:A.cl || 0};
    if(sk === 'runtime') return {m:'sit', sk, p, el:p * A.time, cl:0};
    return null;
  }
  // how open the lid is (0..1) and what the screen shows
  function lidOf(f, TM){
    const p = TM.p;
    if(TM.sk === 'syntaxerror') return kf(p, [[0,0],[.1,1],[.5,1],[.56,0],[1,0]]);
    if(TM.sk === 'firewall') return kf(p, [[0,0],[.12,1],[.9,1],[1,.6]]);
    if(TM.sk === 'ctrlz') return TM.ph === 'slam' ? kf(p, [[0,1],[.3,1],[.367,0],[1,0]]) : 1;
    if(TM.sk === 'runtime') return kf(p, [[0,0],[.12,0],[.17,1],[.8,1],[.86,0],[1,0]]);
    return 1;
  }
  const screenMode = (f, TM) => {
    if(TM.sk === 'ctrlz') return TM.cl > .75 ? 'err' : TM.cl > .35 ? (hash(Math.floor(TM.el * 9), 1) < .5 ? 'err' : 'code') : 'code';
    if(TM.sk === 'runtime'){ const d = f.K.ultimate, R = f.rte; const t = R ? R.t : TM.el; return t > d.sit + d.typeT + d.errors ? 'white' : t > d.sit + d.typeT ? 'err' : 'code'; }
    return 'code';
  };
  // the laptop screen: dark bezel + moving lines. mode: code (blue / green), err (red + !), white (flash)
  function screenFace(cx, x, y, w, h, t, mode, shake){
    if(h < 1.5) return;
    cx.save(); cx.translate(x + (shake ? (hash(Math.floor(t * 30), 3) - .5) * shake : 0), y);
    rr(cx, 0, -h, w, h, 1); ink(cx, '#1b2030', .9);
    const bg = mode === 'white' ? (Math.floor(t * 40) % 2 ? '#ffffff' : '#ffd0d8') : mode === 'err' ? '#3a0710' : '#0b1b3a';
    cx.fillStyle = bg; cx.fillRect(1, -h + 1, w - 2, h - 2);
    if(mode !== 'white'){
      const n = Math.max(1, Math.floor((h - 3) / 2));
      for(let i = 0; i < n; i++){
        const L = .3 + .65 * hash(i + Math.floor(t * (mode === 'err' ? 14 : 5)), 7), off = (i % 3) * 1.1;
        cx.fillStyle = mode === 'err' ? (i % 4 === 0 ? '#ffffff' : RED) : i % 3 === 0 ? '#8fffb0' : i % 3 === 1 ? BLU : '#e4e9ff';
        cx.fillRect(1.6 + off, -h + 2 + i * 2, (w - 4 - off) * L, 1);
      }
      if(mode === 'err' && Math.floor(t * 8) % 2){ cx.fillStyle = '#fff'; cx.fillRect(w / 2 - .6, -h * .6, 1.2, h * .3); cx.fillRect(w / 2 - .6, -h * .25, 1.2, 1.2); }
    }
    cx.restore();
  }
  // the laptop for his new moves. type = standing (the old deck-on-the-forearm laptop + a screen panel), sit = on his lap. Returns the tip of the laptop (where the code leaves his hand).
  function tobyLaptop(cx, f, t, S, TM, W, Rh){
    const open = lidOf(f, TM), mode = screenMode(f, TM), shake = TM.sk === 'ctrlz' ? 1 + 3 * TM.cl : TM.sk === 'runtime' && mode !== 'code' ? 1.6 : 0;
    const hot = mode === 'err' || mode === 'white';
    if(TM.m === 'sit'){
      const bx = S.pel.x + 3, by = S.pel.y - 5.5, len = 16;
      cx.save();
      if(!W && open > .05){ cx.shadowColor = hot ? RED : BLU; cx.shadowBlur = 6 + 8 * open; }
      limb(cx, [{x:bx, y:by}, {x:bx + len, y:by}], 3, W ? '#fff' : LAP_D, 1.6);
      if(!W) for(let i = 0; i < 4; i++) dot(cx, bx + 3 + i * 3.4, by - .4, .5, '#4a5266');
      if(open > .03 && !W) screenFace(cx, bx + 2.5, by - 2, 13, 11 * open, t, mode, shake);
      else if(W){ cx.fillStyle = '#fff'; cx.fillRect(bx + 2.5, by - 13, 13, 11); }
      cx.restore();
      return {x:bx + len, y:by};
    }
    const hd = S.aN.hand, el = S.aN.el;
    if(TM.sk === 'syntaxerror' && TM.p > .56) return Rh;                                  // after the typing the laptop is put away: the bare hand throws
    const tip = drawLaptop(cx, hd, el, Math.max(.02, open * .9), W, null, hot ? .8 : 0);
    if(open > .25 && !W){                                                                   // the screen panel on the lid (drawn facing the camera)
      let ux = hd.x - el.x, uy = hd.y - el.y; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
      const a = -open * .9 * 1.8, c = Math.cos(a), sn = Math.sin(a), lx = ux * c - uy * sn, ly = ux * sn + uy * c, H = {x:hd.x - ux * 2.2, y:hd.y - uy * 2.2};
      const mid = {x:H.x + lx * 6, y:H.y + ly * 6};
      cx.save(); cx.shadowColor = hot ? RED : BLU; cx.shadowBlur = 8;
      screenFace(cx, mid.x - 1, mid.y + 6, 13, 12 * Math.min(1, open * 1.3), t, mode, shake); cx.restore();
    }
    return tip;
  }
  // ---- poses (called from attack()) ----
  function lapPose(tg, p, A, K){
    const el = p * A.time, sk = A.skill, ty = A.ty != null ? A.ty : el;
    const tap = (hz, a) => Math.sin(ty * hz) * a;
    if(sk === 'ctrlz' && A.ph === 'slam'){
      tg.aN = K(p, [[0,1.2],[.12,2.9],[.3,3.2],[.367,.6],[1,.3]]); tg.eN = K(p, [[0,.5],[.12,.2],[.3,.15],[.367,.5],[1,.8]]);
      tg.aF = K(p, [[0,1.2],[.12,2.7],[.3,3.0],[.367,.5],[1,.4]]); tg.eF = K(p, [[0,.9],[.12,.3],[.3,.2],[.367,.6],[1,1]]);
      tg.lean = K(p, [[0,.3],[.12,-.35],[.3,-.45],[.367,.65],[1,.2]]); tg.head = -tg.lean * .3;
      tg.tN = K(p, [[0,.5],[.3,.3],[.367,.85],[1,.3]]); tg.kN = K(p, [[0,.8],[.3,.4],[.367,1.2],[1,.3]]); tg.tF = K(p, [[0,-.35],[.367,-.55],[1,-.25]]); tg.kF = K(p, [[0,.5],[.367,.2],[1,.2]]); return;
    }
    if(sk === 'ctrlz'){                                                                // frantic typing, more and more shaky
      const cl = A.cl || 0, sh = 1 + 2.5 * cl;
      tg.aN = 1.2 + tap(60, .05 * sh); tg.eN = .55 + tap(47, .08 * sh); tg.aF = 1.3 + tap(55, .16 + .1 * cl); tg.eF = .95 + tap(63, .2 + .1 * cl);
      tg.lean = .3 + .08 * cl + tap(70, .02 * sh); tg.head = .25 + tap(80, .03 * sh); tg.tN = .5 + .2 * cl; tg.kN = .8 + .3 * cl; tg.tF = -.35; tg.kF = .5 + .2 * cl; return;
    }
    if(sk === 'runtime'){
      const R = 2.85, e = p;   // p over the whole ultimate (see skills.js: sit .45, typeT .45, errors 1, fatal .4, recover .55)
      tg.tN = K(p, [[0,.26],[.1,.9],[.158,1.5],[.84,1.5],[.92,.7],[.97,.26],[1,.26]]); tg.kN = K(p, [[0,.24],[.1,1.3],[.158,.2],[.84,.2],[.92,1.1],[1,.24]]);
      tg.tF = K(p, [[0,-.2],[.1,.6],[.158,1.35],[.84,1.35],[.92,.5],[.97,-.2],[1,-.2]]); tg.kF = K(p, [[0,.22],[.1,1.2],[.158,.35],[.84,.35],[.92,1],[1,.22]]);
      tg.lean = K(p, [[0,.1],[.1,.3],[.158,.28],[.45,.34],[.7,.34],[.76,-.15],[.8,-.2],[.83,.55],[.9,.5],[.97,.15],[1,.1]]);
      tg.head = K(p, [[0,.1],[.158,.15],[.76,.15],[.8,-.3],[.83,.3],[.92,.3],[1,.1]]);
      const panic = K(p, [[0,0],[.68,0],[.72,1],[.8,1],[.83,0],[1,0]]);                  // the flash: hands fly up, then he slumps
      const typ = (p > .15 && p < .84) ? 1 : 0, hz = 30 + 40 * K(p, [[.15,0],[.67,1]]);
      tg.aN = K(p, [[0,.1],[.158,.75],[.84,.75],[.92,.4],[1,.1]]) * (1 - panic) + 2.3 * panic + typ * (1 - panic) * Math.sin(ty * hz) * .09;
      tg.eN = K(p, [[0,.3],[.158,.6],[.84,.6],[1,.3]]) * (1 - panic) + .5 * panic + typ * Math.cos(ty * hz) * .1;
      tg.aF = K(p, [[0,.5],[.158,.8],[.84,.8],[.92,.4],[1,.5]]) * (1 - panic) + 2.1 * panic + typ * (1 - panic) * Math.sin(ty * hz * 1.13 + 1) * .1;
      tg.eF = K(p, [[0,1.25],[.158,.55],[.84,.55],[1,1.25]]) * (1 - panic) + .6 * panic + typ * Math.cos(ty * hz * 1.13) * .12; return;
    }
    // standing typing (SYNTAX ERROR / FIREWALL)
    const syn = sk === 'syntaxerror';
    tg.lean = .22 + tap(50, .015); tg.head = .2; tg.tN = .35; tg.kN = .55; tg.tF = -.3; tg.kF = .4;
    if(syn){
      tg.aN = K(p, [[0,.1],[.12,1.25],[.5,1.25],[.56,-1.1],[.64,2.1],[.8,1.5],[1,.3]]); tg.eN = K(p, [[0,.25],[.12,.5],[.5,.5],[.56,1.1],[.64,.2],[1,.6]]);
      const typ = p < .5 ? 1 : 0; tg.aF = (p < .5 ? 1.15 : K(p, [[.5,1.15],[.6,.5],[1,.5]])) + typ * tap(45, .14); tg.eF = (p < .5 ? .85 : 1.25) + typ * Math.cos(ty * 45) * .16;
      tg.lean = K(p, [[0,.1],[.12,.22],[.5,.22],[.56,-.2],[.64,.45],[1,.1]]);
    }else{                                                                              // firewall: type a command, then hit ENTER
      tg.aN = K(p, [[0,.1],[.12,1.25],[.9,1.25],[1,.4]]); tg.eN = K(p, [[0,.25],[.12,.5],[.9,.5],[1,.8]]);
      tg.aF = K(p, [[0,.5],[.12,1.15],[.58,1.15],[.7,1.7],[.76,1.1],[1,.5]]) + (p > .12 && p < .6 ? tap(45, .14) : 0); tg.eF = K(p, [[0,1.25],[.12,.85],[.58,.85],[.7,.4],[1,1.25]]) + (p > .12 && p < .6 ? Math.cos(ty * 45) * .16 : 0);
    }
  }
  // ---- the red code fragment (multi-line text with a glow) ----
  function codeBlock(cx, lines, alpha, t, trailGlyphs){
    let mx = 1; lines.forEach(l => mx = Math.max(mx, l.length));
    const size = Math.min(7.2, 74 / (mx * .6)), lh = size * 1.28, w = mx * size * .6 + 9, h = lines.length * lh + 6;
    cx.save(); cx.globalAlpha = alpha; cx.font = 'bold ' + size.toFixed(2) + 'px "Courier New", monospace'; cx.textBaseline = 'middle'; cx.textAlign = 'left';
    cx.fillStyle = 'rgba(45,0,12,.62)'; rr(cx, -w / 2, -h / 2, w, h, 3); cx.fill(); cx.strokeStyle = 'rgba(255,70,100,.85)'; cx.lineWidth = .9; cx.stroke();
    cx.shadowColor = RED; cx.shadowBlur = 9; cx.fillStyle = '#ff6f86';
    lines.forEach((l, i) => cx.fillText(l, -w / 2 + 4.5, -h / 2 + 3 + lh * (i + .5)));
    cx.shadowBlur = 0; cx.fillStyle = RED_L; cx.font = 'bold 6px "Courier New", monospace'; cx.textAlign = 'center';
    for(let i = 0; i < 6; i++){                                                         // floating programming characters orbiting the block
      const a = t * (1.1 + i * .17) + i * 1.9, rx = w * .62, ry = h * .9 + 4;
      cx.globalAlpha = alpha * (.35 + .4 * Math.abs(Math.sin(t * 2 + i)));
      cx.fillText(GLYPHS[Math.floor(hash(i, Math.floor(t * 3 + i)) * GLYPHS.length)], Math.cos(a) * rx, Math.sin(a) * ry);
    }
    cx.restore(); return {w, h};
  }
  const codeLines = s => (s && s.code) || ['syntax error'];
  // ---- timed effects (f.tfx entries, see arena.js tfx) ----
  const pxRing = (cx, x, y, R, n, sz, col, a, ry) => { cx.globalAlpha = a; cx.fillStyle = col; for(let i = 0; i < n; i++){ const an = i / n * 6.2832; cx.fillRect(Math.round((x + Math.cos(an) * R) / sz) * sz, Math.round((y + Math.sin(an) * R * (ry || 1)) / sz) * sz, sz, sz); } };
  function boomFx(cx, o, t, big){
    const u = clamp((t - o.t0) / o.life, 0, 1), e = ease(Math.min(1, u * 2)), r = o.r * (.35 + .65 * e), al = 1 - u * u;
    cx.save(); cx.globalAlpha = al;
    const g = cx.createRadialGradient(o.x, o.y, 0, o.x, o.y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(.3, '#ffe27a'); g.addColorStop(.65, big ? '#ff5a2a' : '#ff8a1e'); g.addColorStop(1, 'rgba(255,60,40,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(o.x, o.y, r, 0, 7); cx.fill();
    pxRing(cx, o.x, o.y, o.r * (.4 + .85 * e), big ? 44 : 22, big ? 5 : 3.5, big ? '#ffd36b' : '#ff8a1e', al);
    if(big){ pxRing(cx, o.x, o.y, o.r * (.2 + .7 * e), 30, 4, '#ffffff', al * .8); pxRing(cx, o.x, o.y, o.r * (.3 + 1.1 * ease(u)), 56, 3, BLU, al * .7); }
    cx.globalAlpha = al; cx.strokeStyle = '#fff'; cx.lineWidth = (big ? 4 : 2) * (1 - u); cx.beginPath(); cx.arc(o.x, o.y, o.r * (.5 + .9 * e), 0, 7); cx.stroke();
    for(let i = 0; i < (big ? 18 : 8); i++){ const an = hash(i, o.t0 * 7) * 6.28, d = o.r * (.5 + hash(i, 5) * .9) * e; cx.fillStyle = i % 2 ? '#ffd36b' : '#ff5a2a'; cx.fillRect(o.x + Math.cos(an) * d, o.y + Math.sin(an) * d, 3, 3); }
    cx.restore();
  }
  function dialogFx(cx, o, t, f){
    const a = t - o.t0, u = a / o.life, sc = a < .12 ? .6 + 3.3 * a : 1, al = u > .8 ? 1 - (u - .8) / .2 : 1, jit = a < .35 ? (hash(Math.floor(a * 40), 2) - .5) * 3 : 0;
    const w = 134, h = 50, ww = worldW(), x = clamp(o.x, w / 2 + 4, ww - w / 2 - 4) + jit, y = Math.max(h + 6, o.y);
    cx.save(); cx.globalAlpha = al; cx.translate(x, y); cx.scale(sc, sc);
    rr(cx, -w / 2, -h, w, h, 2); ink(cx, '#ece9e2', 1);
    cx.fillStyle = '#1f4fbf'; cx.fillRect(-w / 2 + 1, -h + 1, w - 2, 9);
    cx.fillStyle = '#fff'; cx.font = 'bold 5.5px sans-serif'; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillText('Runtime Exception', -w / 2 + 4, -h + 5.5);
    cx.fillStyle = '#d6322f'; cx.fillRect(w / 2 - 12, -h + 1.5, 10, 7); cx.fillStyle = '#fff'; cx.font = 'bold 6px sans-serif'; cx.textAlign = 'center'; cx.fillText('x', w / 2 - 7, -h + 5.2);
    cx.fillStyle = '#d6322f'; cx.beginPath(); cx.arc(-w / 2 + 14, -h + 29, 8, 0, 7); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 2.2; cx.beginPath(); cx.moveTo(-w / 2 + 10.5, -h + 25.5); cx.lineTo(-w / 2 + 17.5, -h + 32.5); cx.moveTo(-w / 2 + 17.5, -h + 25.5); cx.lineTo(-w / 2 + 10.5, -h + 32.5); cx.stroke();
    cx.fillStyle = '#111'; cx.font = 'bold 6.6px sans-serif'; cx.textAlign = 'left'; cx.fillText('APPLICATION HAS', -w / 2 + 27, -h + 25); cx.fillText('STOPPED WORKING.', -w / 2 + 27, -h + 34);
    cx.restore();
  }
  function codeEndFx(cx, o, t){
    const a = t - o.t0, u = clamp(a / o.life, 0, 1); let k = 0;
    cx.save(); cx.translate(o.x, o.y); cx.rotate(o.rot); cx.globalAlpha = 1 - u; cx.font = 'bold 6px "Courier New", monospace'; cx.textBaseline = 'middle'; cx.fillStyle = RED; cx.shadowColor = RED; cx.shadowBlur = 6;
    (o.code || []).forEach((l, i) => { for(let c = 0; c < l.length; c++){ const ch = l[c]; if(ch === ' ') continue; const hh = hash(k++, i), an = hh * 6.28, d = a * (30 + hh * 140); cx.fillText(ch, (c - l.length / 2) * 3.6 + Math.cos(an) * d, (i - 1) * 7.5 + Math.sin(an) * d * .7 - a * 20); } });
    cx.shadowBlur = 0; cx.fillStyle = RED_L;
    for(let i = 0; i < 4; i++){ const hh = hash(i, o.t0 * 9); cx.fillRect(-26 + hh * 20 + (hash(i, 3) - .5) * a * 80, -12 + i * 7, 14 + hh * 22, 1.6); }   // glitch slices
    cx.restore();
  }
  function tobyTfx(cx, f, t, G){
    (f.tfx || []).forEach(o => {
      const a = t - o.t0; if(a < 0 || a > o.life) return;
      const u = a / o.life;
      cx.save();
      if(o.k === 'boom') boomFx(cx, o, t, false);
      else if(o.k === 'mega') boomFx(cx, o, t, true);
      else if(o.k === 'dialog') dialogFx(cx, o, t, f);
      else if(o.k === 'codeEnd') codeEndFx(cx, o, t);
      else if(o.k === 'shock'){                                                          // (old ALT + F4 shockwave, no longer used by Ctrl + Z)
        const R = o.r * ease(Math.min(1, u * 1.5)), sz = 4 + 3 * o.cl, n = Math.max(24, Math.round(R * 1.1));
        pxRing(cx, o.x, o.y - 24, R, n, sz, BLU_L, (1 - u), .62); pxRing(cx, o.x, o.y - 24, R * .93, n, sz, BLU, (1 - u) * .8, .62); pxRing(cx, o.x, o.y - 24, R * .84, Math.round(n * .8), sz * .8, RED, (1 - u) * .6, .62);
        cx.globalAlpha = (1 - u) * .22; cx.fillStyle = BLU; cx.beginPath(); cx.ellipse(o.x, o.y - 24, R, R * .62, 0, 0, 7); cx.fill();
        cx.globalAlpha = (1 - u) * .9; cx.fillStyle = '#fff'; for(let i = 0; i < 6; i++){ const hh = hash(i, o.t0 * 3), x = o.x + (hh - .5) * R * 1.8, y = o.y - 24 + (hash(i, 4) - .5) * R * 1.1; cx.fillRect(x, y, 14 * hh + 4, 1.6); }   // glitch slices
      }
      else if(o.k === 'rewind'){                                                         // CTRL + Z: ring collapses where he was, pixels stream back along the way he came, ring blooms where he returns
        const q = Math.min(1, u * 2);
        pxRing(cx, o.fx, o.fy - 24, 44 * (1 - ease(Math.min(1, u * 1.8))) + 4, 24, 4, BLU_L, 1 - u, .62);
        pxRing(cx, o.x, o.y - 24, 46 * ease(Math.min(1, u * 1.4)), 28, 4, BLU_L, 1 - u, .62); pxRing(cx, o.x, o.y - 24, 38 * ease(Math.min(1, u * 1.4)), 22, 3, RED, (1 - u) * .7, .62);
        for(let i = 0; i < 18; i++){
          const k = i / 17, hh = hash(i, o.t0 * 7), lag = k * .5; if(q < lag) continue;
          const x = o.fx + (o.x - o.fx) * k + (hh - .5) * 10, y = o.fy + (o.y - o.fy) * k - 24 + (hash(i, 3) - .5) * 36;
          cx.globalAlpha = (1 - u) * .85; cx.fillStyle = i % 3 ? BLU : '#fff'; cx.fillRect(Math.round(x / 3) * 3, Math.round(y / 3) * 3, 6 + hh * 8, 2);
        }
        cx.globalAlpha = (1 - u) * .9; cx.fillStyle = '#fff'; cx.font = 'bold 8px "Courier New", monospace'; cx.textAlign = 'center'; cx.fillText('CTRL + Z', o.x, o.y - 62 - u * 12);
      }
      else if(o.k === 'pulse'){                                                          // duck: ring of pixels that leaves the duck
        const d = f._duck || {x:f.x, y:f.y}, R = o.r * ease(Math.min(1, u * 1.4));
        pxRing(cx, d.x, d.y - 6, R, Math.round(R * .6 + 12), 4, '#ffd23c', 1 - u, .55); pxRing(cx, d.x, d.y - 6, R * .88, Math.round(R * .5 + 10), 3, '#fff', (1 - u) * .8, .55);
      }
      else if(o.k === 'fwhit'){ cx.globalAlpha = 1 - u; cx.strokeStyle = BLU_L; cx.lineWidth = 1.4; for(let i = 0; i < 7; i++){ const an = hash(i, o.t0 * 5) * 6.28, d0 = 3 + u * 5, d1 = d0 + 6 + hash(i, 2) * 8 * (1 - u); cx.beginPath(); cx.moveTo(o.x + Math.cos(an) * d0, o.y + Math.sin(an) * d0); cx.lineTo(o.x + Math.cos(an) * d1, o.y + Math.sin(an) * d1); cx.stroke(); } }
      else if(o.k === 'glitch'){ cx.globalAlpha = (1 - u) * .8; cx.fillStyle = RED; for(let i = 0; i < 6; i++){ const hh = hash(i, Math.floor(a * 40)); cx.fillRect(o.x - 14 + (hash(i, 9) - .5) * 14, o.y - 26 + i * 9 + hh * 3, 18 + hh * 12, 2.2); } }
      cx.restore();
    });
  }
  // ---- FIREWALL ----
  function drawFirewall(cx, f, t, G){
    const F = f.fw, A = t - 0, d = f.K && f.K.skills.find(q => q && q.kind === 'firewall'); if(!F || !d) return;
    const born = clamp(F.t / .25, 0, 1), dis = F.t > F.dur ? clamp((F.t - F.dur) / F.dying, 0, 1) : 0, h = F.h * ease(born), x0 = F.x, y0 = F.y, y1 = y0 - h;
    cx.save();
    if(dis > 0){                                                                          // pixelated disappearance: the wall breaks into cells that vanish at random
      const cell = 10; cx.fillStyle = BLU;
      for(let i = 0; i < Math.ceil(F.w / cell); i++) for(let j = 0; j < Math.ceil(F.h / cell); j++){
        if(hash(i, j) < dis) continue; cx.globalAlpha = (.28 + .3 * hash(i + 3, j)) * (1 - dis * .5); cx.fillRect(x0 + i * cell + 1, y0 - (j + 1) * cell + 1, cell - 2, cell - 2);
      }
      cx.restore(); return;
    }
    const lowT = F.dur - F.t, flick = lowT < .8 ? (Math.floor(t * 18) % 2 ? .45 : 1) : 1;   // flickers when it is about to expire
    cx.globalAlpha = flick;
    const g = cx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(45,123,255,.42)'); g.addColorStop(1, 'rgba(79,195,255,.14)');
    cx.fillStyle = g; cx.fillRect(x0, y1, F.w, h);
    cx.save(); cx.beginPath(); cx.rect(x0, y1, F.w, h); cx.clip();
    cx.strokeStyle = 'rgba(160,225,255,.5)'; cx.lineWidth = 1; cx.beginPath();                // the digital grid, scrolling upward
    const gs = 14, sc = (t * 26) % gs;
    for(let x = 0; x <= F.w; x += gs){ cx.moveTo(x0 + x, y1); cx.lineTo(x0 + x, y0); }
    for(let y = -gs; y <= F.h + gs; y += gs){ cx.moveTo(x0, y0 - y + sc); cx.lineTo(x0 + F.w, y0 - y + sc); }
    cx.stroke();
    cx.font = 'bold 7px "Courier New", monospace'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for(let i = 0; i < 26; i++){                                                              // binary + programming characters rising through it
      const sp = 14 + hash(i, 1) * 26, yy = y0 - ((t * sp + hash(i, 2) * F.h) % F.h), xx = x0 + 6 + hash(i, 3) * (F.w - 12), ch = hash(i, Math.floor(t * 2)) < .6 ? (hash(i, Math.floor(t * 5) + 9) < .5 ? '0' : '1') : GLYPHS[Math.floor(hash(i, 4) * GLYPHS.length)];
      cx.globalAlpha = flick * (.35 + .5 * hash(i, 6)); cx.fillStyle = i % 3 ? BLU_L : '#8fffb0'; cx.fillText(ch, xx, yy);
    }
    cx.restore(); cx.globalAlpha = flick;
    const hot = (G.f || []).filter(q => !q.dead && q.team !== f.team && q.x + q.w / 2 > x0 && q.x - q.w / 2 < x0 + F.w && q.y > y1 && q.y - q.h < y0);   // enemies touching it: red glitch
    hot.forEach(q => { cx.fillStyle = 'rgba(255,40,70,.5)'; cx.fillRect(clamp(q.x - 20, x0, x0 + F.w - 40), y1, 40, h); for(let i = 0; i < 5; i++){ const hh = hash(i, Math.floor(t * 30)); cx.fillStyle = RED; cx.fillRect(clamp(q.x - 24 + hh * 12, x0, x0 + F.w - 30), y1 + hh * h, 20 + hh * 16, 2.4); } });
    cx.shadowColor = BLU; cx.shadowBlur = 10; cx.strokeStyle = BLU_L; cx.lineWidth = 1.8; cx.strokeRect(x0, y1, F.w, h);
    cx.shadowBlur = 0; cx.fillStyle = '#fff'; cx.fillRect(x0 - 1, y1 - 1, 4, 4); cx.fillRect(x0 + F.w - 3, y1 - 1, 4, 4);
    cx.globalAlpha = flick * .9; cx.fillStyle = BLU_L; cx.font = 'bold 8px "Courier New", monospace'; cx.textAlign = 'center'; cx.fillText('FIREWALL', x0 + F.w / 2, y1 - 7);
    cx.restore();
  }
  // ---- CTRL + Z meter + messages ----
  function drawAlt(cx, f, t){
    const S = f.alt; if(!S || S.ph !== 'charge') return;
    const cl = S.cl || 0, bw = 46, bx = f.x - bw / 2, by = f.y - f.h - 22, hot = cl > .66;
    if(S.gh){                                                                               // the spot he will snap back to: a flickering pixel echo + '-5s'
      const gx = S.gh.x, gy = S.gh.y, fl = .35 + .25 * Math.sin(t * 18);
      cx.save(); cx.globalAlpha = fl; cx.strokeStyle = BLU_L; cx.lineWidth = 1.4; cx.setLineDash([4, 4]); cx.lineDashOffset = -t * 20;
      cx.beginPath(); cx.ellipse(gx, gy - 2, 20, 5, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = BLU; cx.fillRect(gx - 5, gy - 40, 10, 22); cx.fillRect(gx - 4, gy - 50, 8, 8); cx.fillRect(gx - 5, gy - 18, 4, 18); cx.fillRect(gx + 1, gy - 18, 4, 18);
      cx.globalAlpha = fl + .25; cx.fillStyle = '#e4e9ff'; cx.font = 'bold 6px "Courier New", monospace'; cx.textAlign = 'center'; cx.fillText('-' + (S.gh.ago || 5).toFixed(1) + 's', gx, gy - 56);
      cx.restore();
    }
    cx.save(); rr(cx, bx - 1.5, by - 1.5, bw + 3, 8.5, 2); ink(cx, 'rgba(10,14,28,.85)', 1);
    const g = cx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, BLU); g.addColorStop(.6, '#ffd36b'); g.addColorStop(1, RED);
    cx.fillStyle = g; cx.fillRect(bx, by, bw * cl, 5.5);
    cx.fillStyle = 'rgba(255,255,255,.25)'; cx.fillRect(bx, by, bw * cl, 1.8);
    cx.font = 'bold 6px "Courier New", monospace'; cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'; cx.fillStyle = '#e4e9ff'; cx.fillText('CTRL + Z', f.x, by - 3);
    if(cl >= 1){                                                                            // maximum charge
      const j = (hash(Math.floor(t * 30), 1) - .5) * 2.5; cx.font = 'bold 11px "Courier New", monospace'; cx.shadowColor = RED; cx.shadowBlur = 8;
      cx.fillStyle = Math.floor(t * 10) % 2 ? RED : '#fff'; cx.fillText('UNDO READY', f.x + j, by - 14);
    }
    cx.shadowBlur = 0; cx.font = 'bold 6px "Courier New", monospace'; cx.textAlign = 'left';
    const n = 1 + Math.floor(cl * 4);                                                       // corrupted error messages popping around the laptop
    for(let i = 0; i < n; i++){ const k = Math.floor(t * 7 + i * 3), hh = hash(i, k), life = (t * 7 + i * 3) % 1; cx.globalAlpha = (1 - life) * (.5 + cl * .5); cx.fillStyle = hh < .5 ? RED : RED_L; cx.fillText(ERRS[Math.floor(hash(k, i + 5) * ERRS.length)], f.x + f.face * (14 + hh * 26) - (f.face < 0 ? 30 : 0), f.y - 20 - hash(k, i) * 36 - life * 10); }
    cx.restore();
  }
  // ---- ULTIMATE overlays: error messages above him + the screen flash ----
  function drawRte(cx, f, t){
    const R = f.rte, d = f.K && f.K.ultimate; if(!R || !d || d.kind !== 'runtime') return;
    const t1 = d.sit, t2 = t1 + d.typeT, t3 = t2 + d.errors, t4 = t3 + d.fatal;
    const msgs = [[t1 + .1, 'WARNING: UNEXPECTED BEHAVIOR'], [t2 + .05, 'EXCEPTION THROWN'], [t2 + d.errors * .5, 'STACK TRACE FAILED'], [t3 - .05, 'FATAL ERROR']];
    cx.save(); cx.font = 'bold 7px "Courier New", monospace'; cx.textBaseline = 'middle'; cx.textAlign = 'center';
    msgs.forEach(([t0, s], i) => {
      const a = R.t - t0; if(a < 0 || a > .8) return; const shown = s.slice(0, Math.max(1, Math.round(clamp(a / .25, 0, 1) * s.length))), fade = a > .6 ? 1 - (a - .6) / .2 : 1;
      const jx = a < .3 ? (hash(Math.floor(a * 50), i) - .5) * 3 : 0, y = f.y - f.h - 12 - (i % 2) * 10 - a * 12, w = shown.length * 4.2 + 8, x = clamp(f.x + (i % 2 ? 22 : -22) + jx, w / 2 + 3, worldW() - w / 2 - 3);
      cx.globalAlpha = fade; cx.fillStyle = 'rgba(30,0,8,.8)'; rr(cx, x - w / 2, y - 6, w, 12, 2); cx.fill(); cx.strokeStyle = RED; cx.lineWidth = .8; cx.stroke();
      cx.fillStyle = i === 3 ? '#fff' : RED_L; cx.fillText(shown, x, y);
    });
    if(R.t > t3 && R.t < t4 + .05){                                                         // the laptop flashes brighter and brighter
      const k = ease((R.t - t3) / d.fatal), fl = Math.floor(t * 30) % 2 ? 1 : .6, x = f.x + f.face * 14, y = f.y - 14, r = 14 + 54 * k;
      const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,' + (.95 * fl) + ')'); g.addColorStop(.4, 'rgba(255,190,200,' + (.6 * k) + ')'); g.addColorStop(1, 'rgba(255,60,80,0)');
      cx.globalAlpha = 1; cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
    }
    cx.restore();
  }
  // ---- duck extras: speech bubble, detection indicator ----
  function drawDuckExtras(cx, f, t, d){
    const D = f.dk, P = f.K && f.K.passive; if(!D || !P) return;
    const dx = d.x, dy = d.y + d.hy - 24;
    if(D.see){                                                                              // small detection indicator: "!" + a progress ring until the duck is ready
      const k = clamp(1 - D.t / P.every, 0, 1), ready = D.t <= 0, pu = .5 + .5 * Math.sin(t * 12);
      cx.save(); cx.translate(dx + 2, dy - 6); cx.lineWidth = 1.6; cx.strokeStyle = 'rgba(0,0,0,.5)'; cx.beginPath(); cx.arc(0, 0, 6.2, 0, 7); cx.stroke();
      cx.strokeStyle = ready ? '#ff5a5a' : '#ffd23c'; cx.beginPath(); cx.arc(0, 0, 6.2, -1.5708, -1.5708 + 6.2832 * k); cx.stroke();
      cx.fillStyle = ready ? '#ff5a5a' : '#ffd23c'; cx.font = 'bold 8px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('!', 0, .5);
      if(ready){ cx.globalAlpha = .6 * pu; cx.strokeStyle = '#ff5a5a'; cx.lineWidth = 1; cx.beginPath(); cx.arc(0, 0, 9 + 3 * pu, 0, 7); cx.stroke(); }
      cx.restore();
    }
    const a = t - D.fT;
    if(a >= 0 && a < 1.5){
      const txt = P.shout || 'QUACK! BUG FOUND!', sc = a < .15 ? .5 + 3.4 * a + Math.sin(a * 20) * .05 : 1, al = a > 1.2 ? 1 - (a - 1.2) / .3 : 1;
      cx.save(); cx.font = 'bold 7.5px sans-serif'; const w = cx.measureText(txt).width + 12, h = 15, x = clamp(dx, w / 2 + 3, worldW() - w / 2 - 3), y = dy - 12 - Math.min(a, .3) * 8;
      cx.globalAlpha = al; cx.translate(x, y); cx.scale(sc, sc);
      cx.beginPath(); cx.moveTo(clamp(dx - x, -w / 2 + 6, w / 2 - 6) - 3, h / 2 - .5); cx.lineTo(clamp(dx - x, -w / 2 + 6, w / 2 - 6), h / 2 + 5.5); cx.lineTo(clamp(dx - x, -w / 2 + 6, w / 2 - 6) + 3, h / 2 - .5); ink(cx, '#fff9d6', 1);
      rr(cx, -w / 2, -h / 2, w, h, 4); ink(cx, '#fff9d6', 1.1);
      cx.fillStyle = '#d9680c'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(txt, 0, .6);
      cx.restore();
    }
  }
  // ---- the floating red code before the throw (SYNTAX ERROR) ----
  function drawCodePreview(cx, f, t){
    const S = f.sx, A = f.A; if(!S || S.fired || !A || !(f.atk > 0)) return;
    const p = progOf(f), at = A.at || .62, k = ease(clamp((p - .16) / .2, 0, 1)); if(k <= 0) return;
    const hw = f.handW && f.handW.N, home = {x:f.x + f.face * 18, y:f.y - 62 + Math.sin(t * 6) * 1.5};
    const to = hw && isFinite(hw.x) ? {x:hw.x, y:hw.y - 4} : home, m = ease(clamp((p - (at - .1)) / .1, 0, 1));
    cx.save(); cx.translate(lerp(home.x, to.x, m), lerp(home.y, to.y, m)); cx.rotate(Math.sin(t * 4) * .06); cx.scale(.35 + .65 * k, .35 + .65 * k); codeBlock(cx, codeLines(S), k, t); cx.restore();
  }

  Characters.art('toby', {
    body: {
      head:{r:7.4}, headSink:1, torso:{len:11.5, w:9.6}, belt:0,
      uArm:{len:8.6, w:4.4}, fArm:{len:8.6, w:5}, hand:{r:3.3},
      thigh:{len:9.2, w:5.4}, shin:{len:8.8, w:3.2}, foot:{len:7, w:5.2}, shN:.3, shF:-1.2
    },
    colors: {shirt:HOOD, limb:SLV, far:SLV_F, head:SKIN, dark:'#2b2f38', hand:SLV, legs:'#e3cfc4', legsFar:'#c9b3a8'},

    // slouched shuffle: head hangs forward, arms dangle
    pose(tg, f, t, run){
      tg.lean += .07 + .05 * run; tg.head += .05 + Math.sin(t * 1.1) * .03;
      tg.aN = tg.aN * (1 - .45 * run) + .08; tg.aF = .5 + Math.sin(t * 2.2) * .02;                 // far arm: elbow bent, mug held out in front
      tg.eN = Math.min(tg.eN, .22 + .95 * run); tg.eF = 1.25 + .1 * run;
      tg.kN *= 1 - .35 * run; tg.kF *= 1 - .35 * run;
    },

    torso(cx, S, B, P, white){
      limb(cx, [S.pel, S.sh], B.torso.w, white ? '#fff' : P.shirt, B.outlineW * 2);
      if(white) return;
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean);
      poly(cx, [[-3.6,-6.2],[4.4,-5.8],[4.2,-1.6],[-3.2,-1.4]], HOOD_D, .8);          // kangaroo pocket
      semi(cx, 2.1, -9.4, .85, GLO);                                                    // ';' print
      cx.restore();
    },

    // slipper + smooth trouser leg drawn over the knee (no joint circle)
    foot(cx, leg, P, white, f, far){
      const kn = leg.knee || leg.kn, ank = {x:leg.ankle.x, y:leg.ankle.y - 1.4}, SOCK = far ? '#d3d8e4' : '#f3f5fa', SOCK_D = far ? '#aab2c4' : '#c9d0de';
      if(leg.hip){
        limb(cx, kn ? [leg.hip, kn, ank] : [leg.hip, ank], 3.8, white ? '#fff' : far ? '#c9b3a8' : '#e3cfc4', 2);   // bare leg, smooth over the knee
        const e = kn ? lp(leg.hip, kn, .42) : lp(leg.hip, ank, .24), dx = e.x - leg.hip.x, dy = e.y - leg.hip.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        limb(cx, [leg.hip, e], 6, white ? '#fff' : far ? PINK_D : PINK, 1.8);                                                 // short pink boxer leg
        if(!white) [-2.2, 0, 2.2].forEach(o => line(cx, '#fff', 1, leg.hip.x + nx * o, leg.hip.y + ny * o, e.x + nx * o, e.y + ny * o));   // stripes
      }
      const phi = leg.planted ? 0 : clamp(-leg.sa * .5, -.8, .8), lift = leg.planted ? clamp((leg.hip.x - leg.ankle.x - 2) * .12, 0, 3.5) : 0;
      const a = {x:leg.ankle.x - 1.2, y:leg.ankle.y + .5 - lift}, b = {x:leg.ankle.x - 1.6 + 5 * Math.cos(phi), y:leg.ankle.y + .5 + 5 * Math.sin(phi) - lift};   // heel -> toe, flat on the ground
      const top = kn ? lp(kn, ank, .35) : lp(leg.hip, ank, .55);
      // sock: calf + foot in one piece
      limb(cx, [top, {x:ank.x, y:ank.y}, a, b], 3, white ? '#fff' : SOCK, 1.7);
      if(white) return;
      const sdx = ank.x - top.x, sdy = ank.y - top.y, sL = Math.hypot(sdx, sdy) || 1, snx = -sdy / sL, sny = sdx / sL;
      [0, 1.7].forEach(o => line(cx, o ? PINK : SOCK_D, 1.1, top.x + sdx / sL * o + snx * 1.8, top.y + sdy / sL * o + sny * 1.8, top.x + sdx / sL * o - snx * 1.8, top.y + sdy / sL * o - sny * 1.8));   // ribbed cuff
      // house slipper: plain soft slip-on. One smooth shape, thin sole, the sock goes in at the opening.
      const UP = far ? SLIP_F : SLIP, UPL = far ? SLIP : SLIP_L, SOLE = far ? '#262a34' : '#323847';
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      const Q = (s, h) => [a.x + ux * s + uy * h, a.y + uy * s - ux * h];   // s = along foot from heel, h = height above the sole line
      const Pt = (s, h) => { const q = Q(s, h); return {x:q[0], y:q[1]}; };
      cx.beginPath(); cx.moveTo(...Q(-1.9, -1.5)); cx.lineTo(...Q(L + 1.6, -1.5));
      cx.quadraticCurveTo(...Q(L + 2.7, -1.3), ...Q(L + 2.4, .3));         // rounded toe
      cx.quadraticCurveTo(...Q(L + 2.1, 1.9), ...Q(L * .6, 2.5));          // toe box up to the vamp
      cx.quadraticCurveTo(...Q(L * .3, 2.3), ...Q(1.1, 2));                // vamp dips down into the opening
      cx.quadraticCurveTo(...Q(-.5, 2), ...Q(-1.7, 2.5));                  // back edge of the opening, up to the heel
      cx.quadraticCurveTo(...Q(-2.5, .6), ...Q(-1.9, -1.5)); cx.closePath(); ink(cx, UP, 1);
      limb(cx, [Pt(-1.5, -1), Pt(L + 1.8, -1)], 1, SOLE, 0);              // thin sole
      line(cx, UPL, .6, ...Q(L * .7, 1.1), ...Q(L + 1.4, .6));             // soft highlight on the toe
    },

    // BEHIND: open backpack with a laptop sticking out, bunched hood (+ the duck in menu previews)
    behind(cx, f, t, S){
      const W = f.flash > 0, c = cloth(f, t);
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean + c.bp); cx.lineJoin = 'round';
      if(!lapInfo(f).out && !lapMode(f)){
        rr(cx, -11.4, -21, 5.6, 9, 1.2); ink(cx, W ? '#fff' : LAP, 1.1);                  // laptop lid standing in the bag (gone while he swings it)
        if(!W) line(cx, LAP_D, .8, -6.4, -20, -6.4, -13);
      }
      rr(cx, -12.6, -16, 8.6, 13, 2.6); ink(cx, W ? '#fff' : PACK, 1.2);                // bag body
      if(!W){
        ell(cx, -8.3, -16, 4.2, 1.2, 0, '#1e2740', .9);                                   // open mouth of the bag
        poly(cx, [[-12.6,-16],[-14.4,-18.2],[-11.8,-19.4],[-10.4,-16.4]], PACK_D, 1);     // flap flopped open
        rr(cx, -11.8, -9.2, 5.6, 4.6, 1.2); ink(cx, PACK_L, .9); line(cx, PACK_D, .7, -11.2, -8.4, -6.8, -8.4);   // front pocket + zip
      }
      cx.restore();
      cx.save(); cx.translate(S.sh.x, S.sh.y); cx.rotate(S.lean);
      ell(cx, -3.4, 1.4, 3.8, 2.9, -.5, W ? '#fff' : HOOD_L, 1.1); if(!W) ell(cx, -3.9, 1, 1.8, 1.2, -.5, 0), (cx.fillStyle = HOOD_D, cx.fill());
      cx.restore();
      if(!(typeof G !== 'undefined' && G && G.f && G.f.includes(f))){ cx.save(); cx.translate(-24, 0); drawDuck(cx, {face:1, rock:Math.sin(t * 2.2) * .04, tilt:.3, sq:0, flap:0, shadow:true}); cx.restore(); }
    },

    // ON TOP: hem, strap, sleeve + coffee, then the head
    front(cx, f, t, S){
      const W = f.flash > 0, c = cloth(f, t), fd = 1;   // ctx is already flipped by body.js (local x = forward)

      // hoodie hem over the trousers
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean);
      rr(cx, -6, -4.4, 12, 7, 2); ink(cx, W ? '#fff' : HOOD, 1.2);
      if(!W){ rr(cx, -5.5, .1, 11, 2.4, 1); cx.fillStyle = HOOD_D; cx.fill(); cx.strokeStyle = '#cfd5e2'; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(-3.2, 2.5); cx.quadraticCurveTo(-4.4, 5.2, -3, 7.2); cx.stroke(); }
      cx.restore();

      if(!W){
        cx.save(); cx.translate(S.sh.x, S.sh.y); cx.rotate(S.lean); cx.lineCap = 'round';   // backpack strap + drawstrings
        const sp = [[-1.6,1.6],[2.6,3.2],[1.6,9.6]], sq = () => { cx.beginPath(); cx.moveTo(sp[0][0], sp[0][1]); cx.quadraticCurveTo(sp[1][0], sp[1][1], sp[2][0], sp[2][1]); cx.stroke(); };
        cx.strokeStyle = OUT; cx.lineWidth = 3.4; sq(); cx.strokeStyle = PACK_D; cx.lineWidth = 1.9; sq();
        [[.4, 2.6], [3, 3]].forEach((q, i) => { const ex = q[0] + c.s * 5 + i * .3, ey = q[1] + 6.4 - i * .6;
          line(cx, OUT, 1.9, q[0], q[1], ex, ey); line(cx, '#d8deea', .9, q[0], q[1], ex, ey); dot(cx, ex, ey + .4, .8, '#aab3c8'); });
        cx.restore();
      }

      // both sleeves = one smooth capsule each (hides the elbow joints)
      const sleeve = (A, col) => {
        const hN = A.hand, eN = A.el, L = Math.hypot(hN.x - eN.x, hN.y - eN.y) || 1, ux = (hN.x - eN.x) / L, uy = (hN.y - eN.y) / L, cE = {x:hN.x + ux * 1.8, y:hN.y + uy * 1.8};
        limb(cx, [A.s, eN, cE], 4.6, W ? '#fff' : col, 2.2);
        if(!W) line(cx, SLV_F, 1.5, cE.x - uy * 2.5, cE.y + ux * 2.5, cE.x + uy * 2.5, cE.y - ux * 2.5);
        return {h:{x:cE.x + ux * 1.4, y:cE.y + uy * 1.4}};
      };
      const fist = (h, dy) => { dot(cx, h.x, h.y + dy, 3, OUT); dot(cx, h.x, h.y + dy, 2.2, SKIN); };

      const LI = lapInfo(f), X = fxOf(f);
      // HIT 4 = TWO-HANDED: the far hand lets go of the mug and grabs the laptop next to the near hand. gripK 0..1 blends the far arm from its normal pose to a grip on the deck (2-bone IK).
      const gripK = (f.atk > 0 && LI.st === 3) ? kf(LI.p, [[0,0],[.13,0],[.22,1],[.76,1],[.88,0],[1,0]]) : 0;
      let AF = S.aF;
      if(gripK > .01){
        const hn = S.aN.hand, en = S.aN.el; let gx = hn.x - en.x, gy = hn.y - en.y; const gl = Math.hypot(gx, gy) || 1; gx /= gl; gy /= gl;
        const Gt = {x:hn.x + gx * 8.4, y:hn.y + gy * 8.4};                                           // where the far FIST sits: on the deck, just ahead of the near fist
        const s0 = S.aF.s, l1 = Math.hypot(S.aF.el.x - s0.x, S.aF.el.y - s0.y) || 8.6, l2 = Math.hypot(S.aF.hand.x - S.aF.el.x, S.aF.hand.y - S.aF.el.y) || 8.6;
        const ik = P => {
          let dx = P.x - s0.x, dy = P.y - s0.y; const d0 = Math.hypot(dx, dy) || 1, d = clamp(d0, Math.abs(l1 - l2) + .1, l1 + l2 - .05); dx /= d0; dy /= d0;
          const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), rf = S.aF.el;
          const e1 = {x:s0.x + dx * a - dy * h, y:s0.y + dy * a + dx * h}, e2 = {x:s0.x + dx * a + dy * h, y:s0.y + dy * a - dx * h};
          return {el:Math.hypot(e1.x - rf.x, e1.y - rf.y) < Math.hypot(e2.x - rf.x, e2.y - rf.y) ? e1 : e2, hand:{x:s0.x + dx * d, y:s0.y + dy * d}};
        };
        let r = ik(Gt); const fx0 = Gt.x - r.el.x, fy0 = Gt.y - r.el.y, fl = Math.hypot(fx0, fy0) || 1;
        r = ik({x:Gt.x - fx0 / fl * 3.2, y:Gt.y - fy0 / fl * 3.2});                                    // the fist sits 3.2 px past the rig hand (see sleeve())
        AF = {s:s0, el:lp(S.aF.el, r.el, gripK), hand:lp(S.aF.hand, r.hand, gripK)};
      }
      const TM = lapMode(f), inLap = LI.st >= 1 || !!TM;                                                                      // laptop attacks (hits 2-4, also in the gap between them): no coffee mug, no keyboard
      const mugK = inLap ? 0 : 1;
      // LEFT (far) arm: holds the coffee by the handle. Hit 1: the mug tips back, then flicks forward and pours out the splash.
      const Lh = sleeve(AF, SLV_F).h, mst = stepOf(f), mp = progOf(f), tilt = mst === 0 ? kf(mp, [[0,0],[.2,-.55],[.34,.2],[.42,1.05],[.6,1.2],[.82,.3],[1,0]]) : 0;
      if(!W){
        if(mugK > .03){
        cx.save(); cx.translate(Lh.x, Lh.y); cx.rotate(tilt); cx.scale(mugK, mugK); cx.translate(fd * 5.6, -.6);      // mug sits ahead of the hand (turns around the hand), handle on the hand side
        cx.lineCap = 'round';
        const hx = -fd * 3.7, hy = -.8;                                                           // handle = a "D" bracket: ⊐ (mirrored by facing)
        const hp = () => { cx.beginPath(); cx.moveTo(-fd * 2.4, hy - 2.4); cx.bezierCurveTo(-fd * 6.4, hy - 3, -fd * 6.4, hy + 3.4, -fd * 2.4, hy + 2.6); };
        cx.strokeStyle = OUT; cx.lineWidth = 2.8; hp(); cx.stroke(); cx.strokeStyle = '#dfe3ec'; cx.lineWidth = 1.3; hp(); cx.stroke();
        rr(cx, -3.1, -5, 6.2, 7.8, 1.3); ink(cx, '#e8ebf2', 1);                                    // mug body
        semi(cx, 0, -1.3, .8, '#3f5fb5');                                                      // ; logo
        ell(cx, 0, -5, 3.1, 1, 0, '#5a3b2a', .8);                                                  // coffee surface
        for(const i of [-1, 1]){ cx.strokeStyle = 'rgba(235,240,250,.55)'; cx.lineWidth = .9; cx.beginPath(); cx.moveTo(i * 1.2, -6.4); cx.bezierCurveTo(i * 1.2 + Math.sin(t * 3 + i) * 1.8, -9, i * 1.2 - Math.sin(t * 3 + i) * 1.8, -10.4, i * 1.2 + Math.sin(t * 2.4 + i) * 1.2, -13); cx.stroke(); }   // steam
        cx.restore();
        }
        if(mst === 0 && mp > .36 && mp < .7){                                                       // coffee pouring out of the lip while he flicks
          const ca = Math.cos(tilt), sa = Math.sin(tilt), lx = Lh.x + 8.7 * ca + 5.6 * sa, ly = Lh.y + 8.7 * sa - 5.6 * ca, al = 1 - ease((mp - .5) / .2), len = 10 + 16 * ease((mp - .36) / .12);
          cx.save(); cx.globalAlpha = al; cx.lineCap = 'round';
          [[OUT, 3.6], [COF, 2.2]].forEach(([col, lw]) => { cx.strokeStyle = col; cx.lineWidth = lw; cx.beginPath(); cx.moveTo(lx, ly); cx.quadraticCurveTo(lx + len * .6, ly - 2, lx + len, ly + len * .5 + 2); cx.stroke(); });
          dot(cx, lx + len + 1, ly + len * .5 + 4, 1.4, COF); dot(cx, lx + len * .7, ly + len * .5 + 7, 1, COF_L);
          cx.restore();
        }
        if(gripK <= .01) fist(Lh, 0);                                                               // fingers wrap through the handle (hit 4: the fist is drawn on the laptop instead)
      }

      // RIGHT (near) arm: carries a keyboard with wires dangling (laptop swings: the laptop instead)
      const Rh = sleeve(S.aN, SLV).h, lap = LI.out;
      let tipN = Rh;
      if(TM){ tipN = tobyLaptop(cx, f, t, S, TM, W, Rh); if(!W) fist(Rh, 0); }                  // v2 kit: typing / sitting with the laptop (see lapPose)
      else if(lap){
        const hd = S.aN.hand, ba = S.lean + c.bp, bca = Math.cos(ba), bsa = Math.sin(ba), bag = {x:S.pel.x - 8.3 * bca + 17 * bsa, y:S.pel.y - 8.3 * bsa - 17 * bca};   // the mouth of the bag
        const sh = LI.k < 1 ? {x:(bag.x - hd.x) * (1 - LI.k), y:(bag.y - hd.y) * (1 - LI.k)} : null, sw = f.atk > 0, glow = !sw ? 0 : LI.st === 3 ? kf(LI.p, [[.2,0],[.5,1],[.72,1],[.84,0]]) : 0;   // purple glow only on the smash (the two swings are a plain laptop)
        tipN = drawLaptop(cx, hd, S.aN.el, laptopOpen(f), W, sh, glow); if(!W) fist(Rh, 0);
        if(gripK > .01 && !W) fist(Lh, 0);                                                        // far hand on the deck: both hands hold the laptop
        let ux = hd.x - S.aN.el.x, uy = hd.y - S.aN.el.y; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
        const rec = sw && LI.k > .9 && LI.st === 3 && LI.p > .5 && LI.p < .74;                  // light-saber ribbon ONLY on the smash, none on the two swings
        if(rec && !W) recTrail(f, t, X, LI.st, hd, {x:hd.x + ux * 27, y:hd.y + uy * 27});   // swing trail ribbon (drawn in fx())
      }
      else if(!W){
        const pm = lp(S.aN.s, S.aN.el, .5); cx.save(); cx.translate(pm.x, pm.y); cx.rotate(Math.atan2(S.aN.el.y - S.aN.s.y, S.aN.el.x - S.aN.s.x) - Math.PI / 2);
        rr(cx, -1.8, -1.8, 3.6, 3.6, .6); ink(cx, '#5d6780', .8); cx.restore();            // stitched patch
        if(!inLap){ cx.save(); cx.translate(Rh.x + fd * 2.2, Rh.y - 1.6); cx.rotate(-fd * .1);
        const sw = c.s * 4;
        [['#6fb1ff', 0]].forEach(([col, o], i) => {                       // two wires, swaying
          const ex = -fd * (8 + i) + sw * 1.1, ey = 8 + i * 2;
          cx.strokeStyle = col; cx.lineWidth = 1; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(-fd * 8, .5 + o); cx.bezierCurveTo(-fd * (9 + i * 2), 3 + o, -fd * (8 - i * 2) + sw, 6, ex, ey); cx.stroke();
          cx.fillStyle = col; cx.fillRect(ex - 1, ey - .5, 2, 2.4);
        });
        rr(cx, -7.4, -2.7, 14.8, 5.4, 1.4); ink(cx, '#2a2f3f', 1);                          // keyboard case
        rr(cx, -7.4, 1.5, 14.8, 1.2, .7); cx.fillStyle = DIG; cx.fill();                    // purple underglow strip
        [[7, -6.2, 1.55], [6, -5.6, 1.7]].forEach(([n, x0, st], r) => { for(let k = 0; k < n; k++){ cx.fillStyle = '#d5dbea'; cx.fillRect(x0 + k * st, -1.9 + r * 1.55, 1.2, 1); } });   // two key rows
        cx.fillStyle = '#d5dbea'; cx.fillRect(-3.6, .9, 6.4, .8);                           // space bar
        cx.fillStyle = DIG; cx.fillRect(4.2, .9, 1.2, .8);                                  // accent key
        cx.restore(); }
        fist(Rh, 0);
      }
      f.handW = {N:{x:f.x + f.face * tipN.x, y:f.y + tipN.y}, B:{x:f.x + f.face * S.aN.hand.x, y:f.y + S.aN.hand.y}, F:mst === 0 ? {x:f.x + f.face * (Lh.x + 8.7 * Math.cos(tilt) + 5.6 * Math.sin(tilt)), y:f.y + Lh.y + 8.7 * Math.sin(tilt) - 5.6 * Math.cos(tilt)} : {x:f.x + f.face * (Lh.x + 5.6), y:f.y + Lh.y - 2}};   // the splash leaves the lip of the tipped mug   // world positions: the splash leaves the mug, the shockwave leaves the laptop (skills.js shot.hand)

      // ---- head: sleepy face, one glasses lens (side view), bedhead ----
      const hd = S.head, R = 7.4;
      cx.save(); cx.translate(hd.x, hd.y); cx.rotate(Math.atan2(hd.x - S.sh.x, -(hd.y - S.sh.y))); cx.lineJoin = cx.lineCap = 'round';
      cx.save(); cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.clip(); cx.fillStyle = W ? '#fff' : SKIN; cx.fillRect(-.2, -3.8, R + 2, 5.4); cx.restore();
      if(!W){
        const ex = 3.9, ey = -.2, blink = (t % 4.6) < .13;
        cx.beginPath(); cx.moveTo(R - .7, -.3); cx.lineTo(R + 1.3, 2); cx.lineTo(R - .5, 2.7); cx.closePath(); ink(cx, SKIN, .9);              // nose
        ell(cx, -1.4, 1.3, 1.6, 2, -.1, SKIN, .9);                                                                                              // ear
        line(cx, '#14171f', 1, ex - 2.6, ey + .3, -1.2, .5);                                                                                  // glasses arm
        ell(cx, ex + .3, ey + .3, 2.2, 2.6, 0, 'rgba(196,220,255,.22)', 1);                                                                 // the ONE lens (side view = narrow oval)
        line(cx, '#14171f', .8, ex + 2.5, ey + .1, R + .2, ey + .6);                                                                            // bridge
        if(!blink){                                                                                                                             // heavy-lidded sleepy eye
          cx.save(); ell(cx, ex, ey, 1.9, 1.5); cx.clip();
          cx.fillStyle = '#f4f1ec'; cx.fillRect(ex - 2, ey - 2, 4, 4); dot(cx, ex + .6, ey + .6, .85, '#1b1b22');
          cx.fillStyle = '#d6bfb4'; cx.fillRect(ex - 2, ey - 2, 4, 2.5);                                                                       // lid covers the top ~60%
          cx.restore();
        }
        line(cx, '#7a5f58', .9, ex - 1.9, ey + .4, ex + 1.9, ey + .4);                                                                              // soft flat lid line
                line(cx, HAIR, .9, ex - 1.8, ey - 3.1, ex + 1.8, ey - 3.5);                                                                             // relaxed, slightly raised brow
        line(cx, '#9b6b66', .8, R * .35, 4.6, R * .62, 4.7);                                                                                     // small slack mouth
      }
      // messy bedhead + fringe + stubborn tuft
      const pts = [], N = 11;
      for(let i = 0; i <= N; i++){ const a = lerp(-1.05, -4.1, i / N), sp = i % 2 ? .9 + 1.1 * Math.abs(Math.sin(i * 2.3 + 1)) : .1 + .3 * Math.abs(Math.sin(i * 1.9)); pts.push([Math.cos(a) * (R + .5 + sp), Math.sin(a) * (R + .5 + sp)]); }
      cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]));
      cx.lineTo(-R - .6, 2.4); cx.lineTo(-2.6, R * .7); cx.lineTo(-1.2, .5); cx.lineTo(-1, -2.2); cx.bezierCurveTo(-.2, -3.4, R * .4, -R * .66, R * .8, -R * .55); cx.closePath();
      ink(cx, W ? '#fff' : HAIR, 1);
      poly(cx, [[R * .05, -R], [R * .5, -R * .42], [R * .5, -R * .98]], W ? '#fff' : HAIR, .9);
      const ta = c.h, tx = 1, ty = -R + .4, ex2 = tx + Math.sin(ta) * 6.2, ey2 = ty - Math.cos(ta) * 6.2, cqx = tx + Math.sin(ta + .6) * 3.2;
      [[OUT, 3], [W ? '#fff' : HAIR, 1.5]].forEach(([col, lw]) => { cx.strokeStyle = col; cx.lineWidth = lw; cx.beginPath(); cx.moveTo(tx, ty); cx.quadraticCurveTo(cqx, ty - 3.6, ex2, ey2); cx.stroke(); });
      cx.restore();
    },

    // ATTACK POSES. Combo: 0 coffee flick (far arm), 1 laptop swing rising, 2 laptop swing falling, 3 laptop yank from the bag + TWO-HANDED JUMP SMASH. Skills keep the default punch pose.
    // Smash timing (p of the swing, T = .74 s, matches skills.js): yank .05-.15, both hands on it .13-.22, crouch .18-.28, small hop at .30, peak .49, slam .52-.68, LANDING .68 (hit window .62-.78).
    attack(tg, p, A, K){
      if(A.skill === 'syntaxerror' || A.skill === 'firewall' || A.skill === 'ctrlz' || A.skill === 'runtime'){ lapPose(tg, p, A, K); return; }
      if(A.skill){
        tg.aN = K(p, [[0,.2],[.18,-.55],[.4,1.45],[.7,1.5],[1,.3]]); tg.eN = K(p, [[0,.9],[.18,2.1],[.4,.25],[.7,.2],[1,1.1]]);
        tg.lean = K(p, [[0,.05],[.18,-.18],[.4,.38],[.7,.3],[1,.1]]); tg.head = -tg.lean * .4;
        tg.aF = K(p, [[0,.5],[.2,.8],[.45,.35],[1,.6]]); tg.eF = K(p, [[0,1.7],[.2,2],[.45,2.1],[1,1.8]]);
        tg.tN = K(p, [[0,.25],[.2,.05],[.4,.75],[.7,.7],[1,.3]]); tg.kN = K(p, [[0,.25],[.2,.5],[.4,.45],[.7,.4],[1,.25]]);
        tg.tF = K(p, [[0,-.2],[.2,-.45],[.4,-.55],[.7,-.5],[1,-.25]]); tg.kF = K(p, [[0,.2],[.2,.15],[.4,.1],[.7,.15],[1,.2]]); return;
      }
      const st = A.step || 0;
      if(st === 0){                                                   // coffee: crouch + mug tips back, SNAP forward (splash leaves at p .42), hold, recover
        tg.aF = K(p, [[0,.5],[.2,-.35],[.34,.2],[.42,1.9],[.6,1.6],[1,.5]]); tg.eF = K(p, [[0,1.25],[.2,2.2],[.34,1.4],[.42,.25],[.6,.4],[1,1.25]]);
        tg.aN = K(p, [[0,.1],[.2,-.5],[.42,.9],[1,.1]]); tg.eN = K(p, [[0,.25],[.2,.6],[.42,.3],[1,.25]]);
        tg.lean = K(p, [[0,.1],[.2,-.24],[.42,.44],[.62,.3],[1,.12]]); tg.head = .1 - tg.lean * .3;
        tg.tN = K(p, [[0,.15],[.2,-.1],[.42,.62],[1,.2]]); tg.kN = K(p, [[0,.25],[.2,.65],[.42,.5],[1,.25]]);
        tg.tF = K(p, [[0,-.2],[.2,-.5],[.42,-.62],[1,-.2]]); tg.kF = K(p, [[0,.2],[.2,.5],[.42,.1],[1,.2]]); return;
      }
      if(st === 3){                                                   // SMASH: reach into the bag, yank the laptop out, grab it with BOTH hands, crouch, small hop, laptop up, slam it down as he lands
        tg.aN = K(p, [[0,.1],[.05,-1.2],[.1,-1.5],[.16,-1.1],[.24,.8],[.34,2.6],[.46,3.3],[.52,3.45],[.62,1.9],[.68,.7],[.7,.55],[.86,.45],[1,.3]]);
        tg.eN = K(p, [[0,.3],[.1,.15],[.16,1.2],[.32,.75],[.46,.5],[.54,.9],[.64,.15],[.68,.1],[1,.7]]);
        tg.lean = K(p, [[0,.1],[.08,-.3],[.18,.38],[.34,-.05],[.46,-.2],[.54,-.3],[.64,.55],[.72,.55],[.88,.3],[1,.12]]); tg.head = -tg.lean * .35;
        tg.aF = K(p, [[0,.5],[.14,.5],[.24,.6],[.34,2.6],[.46,3.3],[.52,3.45],[.62,1.9],[.68,.7],[.7,.55],[.86,.45],[.94,.5],[1,.5]]);   // far arm shadows the near arm: both hands on the laptop (front() IK grip)
        tg.eF = K(p, [[0,1.25],[.14,1.25],[.24,.9],[.32,.75],[.46,.5],[.54,.9],[.64,.15],[.68,.1],[.86,.6],[1,1.25]]);
        tg.tN = K(p, [[0,.15],[.1,.7],[.28,.7],[.32,-.15],[.4,.8],[.5,.7],[.6,.55],[.66,.5],[.74,.75],[.88,.4],[1,.2]]);
        tg.kN = K(p, [[0,.25],[.1,1.3],[.28,1.3],[.32,.3],[.4,1.1],[.5,1],[.6,.9],[.66,.25],[.74,1],[.88,.6],[1,.25]]);
        tg.tF = K(p, [[0,-.2],[.1,-.35],[.28,-.4],[.32,-.5],[.4,.3],[.5,.15],[.6,-.1],[.66,-.55],[.74,-.3],[1,-.2]]);
        tg.kF = K(p, [[0,.2],[.1,1],[.28,1],[.32,.3],[.4,1.1],[.5,.9],[.6,.8],[.66,.3],[.74,.9],[.88,.5],[1,.2]]); return;
      }
      const S = [null,
        {a:[[0,.1],[.2,-1.35],[.5,1.35],[.72,2.2],[1,.3]],  e:[[0,.3],[.2,1.3],[.5,.3],[.72,.2],[1,.7]], l:[[0,.1],[.2,-.35],[.5,.5],[.72,.55],[1,.12]]},    // rising: grab from the bag, low behind -> high in front
        {a:[[0,.1],[.25,3.4],[.5,2],[.75,.8],[1,.3]],       e:[[0,.3],[.25,.9],[.5,.3],[.75,.25],[1,.7]], l:[[0,.1],[.25,-.45],[.5,.4],[.75,.6],[1,.12]]}       // falling: high behind -> low in front, then the laptop goes back in the bag
      ][st];
      tg.aN = K(p, S.a); tg.eN = K(p, S.e); tg.lean = K(p, S.l); tg.head = -tg.lean * .35;
      tg.aF = K(p, [[0,.5],[.3,.25],[.55,.65],[1,.5]]); tg.eF = 1.25;   // mug hand stays tucked in front
      tg.tN = K(p, [[0,.15],[.25,0],[.5,.7],[.8,.6],[1,.2]]); tg.kN = K(p, [[0,.25],[.25,.5],[.5,.45],[1,.25]]); tg.tF = K(p, [[0,-.2],[.25,-.3],[.5,-.55],[1,-.25]]); tg.kF = K(p, [[0,.2],[.5,.15],[1,.2]]);
    },
    // snappier joints for the fast parts (flick, swing, slam); null = normal attack spring
    spring(p, A){
      if(A.skill === 'syntaxerror' || A.skill === 'firewall' || A.skill === 'ctrlz' || A.skill === 'runtime') return {k:620, d:40};
      if(A.skill) return null;
      const st = A.step || 0;
      if(st === 3){ if(p < .3 || (p > .5 && p < .72)) return {k:1000, d:55}; return {k:520, d:36}; }
      if(st === 0) return p > .3 && p < .55 ? {k:800, d:48} : null;
      return p > .2 && p < .8 ? {k:700, d:44} : null;
    },

    // THE DUCK in the match: world coordinates, drawn over the bodies
    fx(cx, f, t, G){
      if(f.dead) return;
      const X = fxOf(f); fxStep(f, t, G, X); drawTrail(cx, X, t); drawParts(cx, X, t);                  // swing trails, splat, landing effects
      const d = duckStep(f, t, G);
      if(f.dk && d.n !== f.dk.n){ if(d.n != null){ d.hv = -170; d.sq = 1; } d.n = f.dk.n; }   // the shout makes the duck jump
      drawFirewall(cx, f, t, G); tobyTfx(cx, f, t, G); drawAlt(cx, f, t); drawRte(cx, f, t); drawCodePreview(cx, f, t);
      cx.save(); cx.translate(d.x, d.y + d.hy); drawDuck(cx, {face:d.face, rock:d.rock, tilt:d.tilt, sq:d.sq, flap:d.flap}); cx.restore();
      if(d.hy > -1.5 || d.air < .3){ cx.fillStyle = 'rgba(0,0,0,' + (d.hy < -6 ? .14 : .28) + ')'; ell(cx, d.x, d.y + 1, 8, 2); cx.fill(); }
      drawDuckExtras(cx, f, t, d);
    },

    // THE STRAY SEMICOLON in flight: purple-blue digital shot with glitch pixels
    shot(cx, s, t){
      if(s.kind === 'code'){                                                        // SYNTAX ERROR in flight: a slowly turning red glowing code block with a trail of characters
        const age = s.age || 0, rot = (s.sp || 1) * Math.sin(age * 5) * .3 + Math.atan2(s.vy || 0, Math.abs(s.vx) || 1) * .15;
        cx.save(); cx.translate(s.x, s.y); cx.fillStyle = RED; cx.font = 'bold 6px "Courier New", monospace'; cx.textAlign = 'center';
        for(let i = 1; i <= 6; i++){ const hh = hash(i, Math.floor(t * 18)); cx.globalAlpha = .7 - i * .1; cx.fillText(GLYPHS[Math.floor(hh * GLYPHS.length)], -Math.sign(s.vx || 1) * i * 8 - (s.vx || 0) * .01 * i, -(s.vy || 0) * .012 * i + (hh - .5) * 10); }
        cx.rotate(rot); codeBlock(cx, codeLines(s), 1, t); cx.restore(); return;
      }
      if(s.kind === 0) return drawSplash(cx, s, t);    // basic hit 1: coffee splash (its splat is spawned by fx() when it is gone)
      const ang = Math.atan2(s.vy || 0, s.vx || 1), bx = -Math.cos(ang), by = -Math.sin(ang), step = Math.floor(t * 22);
      cx.save(); cx.translate(s.x, s.y);
      for(let i = 1; i <= 7; i++){
        const h = Math.sin(i * 12.9898 + step * 78.233) * 43758.5453, j = (h - Math.floor(h)) - .5, sz = 5.5 - i * .6;
        cx.fillStyle = (i % 2 ? 'rgba(111,177,255,' : 'rgba(155,123,255,') + (.75 - i * .09) + ')';
        cx.fillRect(bx * i * 9 - by * j * 12 - sz / 2, by * i * 9 + bx * j * 12 - sz / 2, sz, sz);
      }
      cx.rotate(Math.sin(t * 14) * .22); cx.shadowColor = DIG; cx.shadowBlur = 14; semi(cx, 0, -1, 3.1, DIG);
      cx.shadowBlur = 0; semi(cx, 0, -1, 2.1, '#e4e9ff');
      cx.restore();
    }
  });
})();