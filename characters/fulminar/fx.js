// FULMINAR fx.js - all the visual JUICE for Fulminar's skills (lightning bolts, charge-up, Thunder Burst, Lightning Step, Skyfall, Storm of Ruin, Static Charge).
// VISUAL ONLY: nothing in here touches damage, hit boxes, cooldowns or balance. The gameplay still lives in skills.js + arena.js (thunderBurst, lightStep, skyStep, stormStep, staticHit);
// those just call into FulFx at the right moments, so you can tune every look from this one file.
// Uses the shared helpers of arena.js (G, cx, CFX, CAMJ, W, H). Everything is additive ('lighter') glow so it reads on any map.
//   FulFx.bolt(x, y1, y0, opt)  a branching sky bolt + ground impact (opt: big, colW, colH = a glowing hit column)
//   FulFx.drawBolts()           draws bolts, radial arcs, ground scorch marks
//   FulFx.tick(dt)              per-frame particles (charge sparks, step trail, skyfall mist, storm flashes)
//   FulFx.drawFighters()        world-space fighter effects (charge-up aura + floor rings, Lightning Step trail)
//   FulFx.ball(f)               the plasma ball that replaces his body in Lightning Step
//   FulFx.skyZones() / FulFx.storm()   Skyfall target zone + storm cloud / the typhoon of Storm of Ruin
//   FulFx.staticHud(f, x, y)    Static Charge pips + READY aura
const FulFx = (() => {
  const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };   // deterministic noise (stable flicker, no Math.random per frame)
  const CY = '#00e5ff', CYL = '#7df3ff', CYRGB = '0,229,255';
  const spark = (x, y, vx, vy, life, col, len, g) => CFX.spark(x, y, vx, vy, life, col || CYL, len == null ? .045 : len, g == null ? 900 : g);
  const isF = f => f && f.c && f.c.id === 'fulminar';

  // a jagged line from (x0,y0) to (x1,y1): `seg` pieces, sideways wobble `amp`; taper = the wobble dies at both ends so a bolt lands exactly where it should
  function jag(x0, y0, x1, y1, seg, amp, taper){
    const pts = [[x0, y0]], dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    for(let i = 1; i < seg; i++){
      const t = i / seg, e = taper ? Math.min(1, Math.min(t, 1 - t) * 4) : 1, o = rnd(-1, 1) * amp * e;
      pts.push([x0 + dx * t + nx * o, y0 + dy * t + ny * o]);
    }
    pts.push([x1, y1]); return pts;
  }
  function jagSeed(x0, y0, x1, y1, seg, amp, seed){   // same, but deterministic (seed) so it flickers in place instead of jittering randomly
    const pts = [[x0, y0]], dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    for(let i = 1; i < seg; i++){ const t = i / seg, e = Math.min(1, Math.min(t, 1 - t) * 3), o = (hash(seed * 7.3 + i * 3.1) - .5) * 2 * amp * e; pts.push([x0 + dx * t + nx * o, y0 + dy * t + ny * o]); }
    pts.push([x1, y1]); return pts;
  }
  const stroke = (pts, w, col) => { cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])); cx.stroke(); };
  // the three-layer electric line: wide violet-blue halo, cyan body, white core
  function electric(pts, a, w, strong){
    if(a <= .01) return;
    stroke(pts, w * 4.2, 'rgba(70,110,255,' + (.16 * a) + ')');
    stroke(pts, w * 2.2, 'rgba(0,229,255,' + (.55 * a) + ')');
    stroke(pts, Math.max(.8, w * .75), 'rgba(255,255,255,' + Math.min(1, a * (strong ? 1.1 : 1)) + ')');
  }
  const addBolt = (paths, life, ex) => { const b = {paths, life, max:life, ...ex}; (G.bolts = G.bolts || []).push(b); return b; };
  function mark(x, y, rw){   // scorch mark on the floor: a dark blot + glowing cracks that cool off
    const L = G.fulMk || (G.fulMk = []); if(L.length > 24) L.shift();
    const cr = []; for(let i = 0; i < 7; i++){ const a = (i / 7) * TAU + rnd(-.3, .3); cr.push(jag(0, 0, Math.cos(a) * rw * rnd(.6, 1.1), Math.sin(a) * rw * .26 * rnd(.6, 1.1), 4, 3, true)); }
    L.push({x, y, t0:G.t, rw, cr});
  }
  function impact(x, y, big){   // a bolt landing: white flash, rings on the floor, sparks, dust, glowing cracks
    const s = big ? 1.5 : 1;
    CFX.flash(x, y - 6, 64 * s, .2, CYRGB); CFX.flash(x, y - 4, 26 * s, .1, '255,255,255');
    CFX.ring(x, y - 1, 6, 78 * s, .34, CYL, 3.5, .26); CFX.ring(x, y - 1, 3, 46 * s, .24, '#ffffff', 2, .26);
    CFX.star(x, y - 8, 46 * s, .2, '#dffcff', big ? 8 : 6, rnd(0, 1));
    for(let i = 0; i < (big ? 18 : 11); i++) spark(x + rnd(-6, 6), y - 3, rnd(-400, 400) * s, -rnd(120, 560) * s, rnd(.22, .5), i % 3 ? CYL : '#ffffff');
    for(let i = 0; i < 4; i++) CFX.smoke(x + rnd(-10, 10), y - 3, rnd(-60, 60), -rnd(20, 70), 4, 15 * s, rnd(.35, .6), .26, '110,160,190');
    mark(x, y, 26 * s);
    G.shake = Math.max(G.shake || 0, big ? .14 : .07);
  }

  // ===== BOLTS =====
  // a branching bolt from the sky (y0) to the ground (y1). opt.big = thicker, more branches. opt.colW / opt.colH = also light up the column that is dangerous (the hit area).
  function bolt(x, y1, y0, opt){
    opt = opt || {}; y0 = y0 == null ? -30 : y0; const big = !!opt.big, len = Math.max(40, y1 - y0);
    const sx = x + rnd(-70, 70) * (big ? 1.3 : 1), main = jag(sx, y0, x, y1, Math.max(6, Math.round(len / 24)), 17 + (big ? 8 : 0), true);
    const paths = [{pts:main, w:big ? 1.35 : 1}];
    for(let i = 0, n = big ? 5 : 3; i < n; i++){
      const p = main[1 + Math.floor(rnd(.1, .8) * (main.length - 2))], dir = Math.random() < .5 ? -1 : 1, fl = rnd(50, 135) * (big ? 1.3 : 1);
      const e = [p[0] + dir * fl * rnd(.45, 1), p[1] + fl * rnd(.35, 1)];
      const fk = jag(p[0], p[1], e[0], e[1], 5, 9, true); paths.push({pts:fk, w:.5});
      if(Math.random() < .5){ const q = fk[2], e2 = [q[0] + dir * rnd(20, 50), q[1] + rnd(15, 45)]; paths.push({pts:jag(q[0], q[1], e2[0], e2[1], 3, 5, true), w:.3}); }
    }
    for(const d of [-1, 1]) paths.push({pts:jag(x, y1 - 1, x + d * rnd(40, 100), y1 - 1 - rnd(0, 4), 5, 3, false), w:.5, ground:true});   // arcs crawling along the floor
    addBolt(paths, big ? .42 : .32, {x, y1, colW:opt.colW, colH:opt.colH, big});
    impact(x, y1, big);
    if(big) CFX.screen(.07, .09, '150,235,255');
  }
  function arcs(paths, life){ addBolt(paths.map(p => ({pts:p, w:.7})), life || .16, {big:false}); }   // short loose arcs (hits, radial discharges)

  function drawBolts(){
    const B = G.bolts || [], M = G.fulMk || [];
    if(!B.length && !M.length) return;
    cx.save(); cx.lineJoin = 'round'; cx.lineCap = 'round';
    M.forEach(m => {   // scorch marks on the floor
      const age = G.t - m.t0, fa = age < 1.6 ? 1 : clamp(1 - (age - 1.6) / .9, 0, 1); if(fa <= 0) return;
      cx.save(); cx.translate(m.x, m.y - 1);
      cx.globalAlpha = .26 * fa; cx.fillStyle = '#04070d'; cx.beginPath(); cx.ellipse(0, 0, m.rw * .8, m.rw * .17, 0, 0, 7); cx.fill();
      const hot = clamp(1 - age / .8, 0, 1); if(hot > 0){ cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = hot; m.cr.forEach(c => stroke(c, 1.6, 'rgba(120,245,255,.95)')); }
      cx.restore();
    });
    B.forEach(b => {
      const a = Math.max(0, b.life / b.max), age = b.max - b.life, I = Math.pow(a, .8) * (.75 + .25 * Math.sin(age * 95 + (b.x || 0)));
      cx.globalCompositeOperation = 'lighter';
      if(b.colW && b.colH){   // the glowing column = where it hurts
        const g = cx.createLinearGradient(0, b.y1 - b.colH, 0, b.y1);
        g.addColorStop(0, 'rgba(0,229,255,0)'); g.addColorStop(1, 'rgba(90,235,255,' + (.34 * I) + ')');
        cx.fillStyle = g; cx.fillRect(b.x - b.colW, b.y1 - b.colH, b.colW * 2, b.colH);
        cx.fillStyle = 'rgba(210,252,255,' + (.5 * I) + ')'; cx.fillRect(b.x - b.colW * .22, b.y1 - b.colH, b.colW * .44, b.colH);
      }
      if(b.big || b.colW){   // soft light pool around the strike
        const g2 = cx.createRadialGradient(b.x, b.y1, 0, b.x, b.y1, 90);
        g2.addColorStop(0, 'rgba(160,248,255,' + (.5 * I) + ')'); g2.addColorStop(1, 'rgba(0,160,255,0)'); cx.fillStyle = g2; cx.beginPath(); cx.arc(b.x, b.y1, 90, 0, 7); cx.fill();
      }
      (b.paths || []).forEach(p => electric(p.pts, p.ground ? I * .8 : I, (b.big ? 3.4 : 2.6) * p.w, !p.ground));
    });
    cx.restore();
  }

  // ===== HITS (every landed Fulminar attack) =====
  function hit(src, o, A){
    if(!isF(src) || !o) return;
    const big = !!(A && (A.dmg >= 1.4 || A.hop)), minor = !!(A && A.skill && (A.skill === 'skyfall' || A.skill === 'stormofruin'));
    const x = o.x, y = o.y - o.h / 2, f = src.face || 1, s = minor ? .6 : big ? 1.5 : 1;
    CFX.flash(x, y, 34 * s, .13, CYRGB);
    if(!minor) CFX.star(x, y, 30 * s, .16, '#dffcff', big ? 6 : 4, rnd(0, 3));
    const n = minor ? 1 : big ? 4 : 2, p = [];
    for(let i = 0; i < n; i++){ const a = rnd(0, TAU), r = rnd(18, 34) * s; p.push(jag(x + Math.cos(a) * 4, y + Math.sin(a) * 4, x + Math.cos(a) * r, y + Math.sin(a) * r, 4, 5, true)); }
    arcs(p, .15);
    for(let i = 0, m = minor ? 3 : big ? 14 : 7; i < m; i++) spark(x, y, f * rnd(60, 380) * s + rnd(-120, 120), rnd(-260, 80), rnd(.15, .34), i % 2 ? CYL : '#ffffff');
    if(!minor) CFX.ring(x, y, 5, 24 * s, .2, CYL, 2.5);
  }
  function strike(o){   // STATIC STRIKE: the passive's extra lightning
    bolt(o.x, o.y - 4, null, {big:true, colW:16, colH:240});
    CFX.flash(o.x, o.y - o.h / 2, 70, .22, '255,255,255');
    CFX.ring(o.x, o.y - o.h / 2, 6, 60, .3, '#ffffff', 3); CAMJ.vz += .3;
  }
  function staticGain(src, n, full){   // +1 Static Charge: a crackle on his body; full = a pulse and a ring
    src._stcT = G.t;
    const x = src.x, y = src.y - src.h / 2;
    CFX.ring(x, y, 4, full ? 44 : 26, full ? .35 : .22, full ? '#ffffff' : CYL, full ? 3 : 2); CFX.flash(x, y, full ? 56 : 30, .14, CYRGB);
    for(let i = 0, m = full ? 18 : 7; i < m; i++){ const a = rnd(0, TAU), v = rnd(100, full ? 440 : 260); spark(x, y, Math.cos(a) * v, Math.sin(a) * v - 60, rnd(.2, .45), i % 2 ? CYL : '#ffffff'); }
    if(full){ CFX.star(x, y, 46, .3, '#dffcff', 6, rnd(0, 1)); CFX.screen(.06, .1, '150,235,255'); CAMJ.vz += .25; }
    const p = []; for(let i = 0; i < (full ? 5 : 2); i++){ const a = rnd(0, TAU), r = rnd(22, 40); p.push(jag(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r * 1.2, 4, 5, true)); } arcs(p, .18);
  }

  // ===== THUNDER BURST (held attack) =====
  function burst(f, S, full, mx, my){   // release: the whole thing, tuned by radius S.r
    const R = S.r, n = full ? 12 : 7, p = [];
    CFX.flash(mx, my, R * 1.25, .2, CYRGB); CFX.flash(mx, my, R * .4, .1, '255,255,255');
    CFX.ring(mx, my, 6, R, .3, '#ffffff', 5); CFX.ring(mx, my, 4, R * .72, .22, CYL, 3);
    CFX.ring(f.x, f.y - 1, 10, R * 1.05, .42, CYL, 4, .27); CFX.ring(f.x, f.y - 1, 6, R * .7, .3, '#ffffff', 2, .27);
    if(full){ CFX.ring(mx, my, R * .3, R * 1.35, .6, 'rgba(0,229,255,.5)', 2); CFX.ring(f.x, f.y - 1, 8, R * 1.4, .6, 'rgba(120,150,255,.6)', 2, .27); CFX.screen(.1, .1, '150,240,255'); }
    CFX.star(mx, my, R * (full ? .6 : .45), .22, '#e8fdff', full ? 10 : 8, rnd(0, 1));
    for(let i = 0; i < n; i++){ const a = i / n * TAU + rnd(-.2, .2), r0 = 16, r1 = R * rnd(.8, 1.12); p.push(jag(mx + Math.cos(a) * r0, my + Math.sin(a) * r0, mx + Math.cos(a) * r1, my + Math.sin(a) * r1, Math.max(4, Math.round(R / 22)), 9, true)); }
    addBolt(p.map(q => ({pts:q, w:.85})), full ? .3 : .22, {big:false});
    for(let i = 0, m = full ? 42 : 22; i < m; i++){ const a = rnd(0, TAU), v = rnd(180, R * 3.2); spark(mx, my, Math.cos(a) * v, Math.sin(a) * v - 80, rnd(.3, .65), i % 3 ? CYL : '#ffffff', .05); }
    for(let i = 0; i < (full ? 8 : 4); i++) CFX.smoke(f.x + rnd(-R * .5, R * .5), f.y - 3, rnd(-120, 120), -rnd(10, 60), 5, 20, rnd(.4, .7), .24, '110,160,190');
    mark(f.x, f.y, R * .45);
    if(full){ G.pops.push({x:mx, y:f.y - f.h - 34, txt:'THUNDER BURST', life:.8}); for(let i = 0; i < 3; i++) bolt(mx + (i - 1) * R * .55, f.y - 2, f.y - 150 - Math.random() * 90, {big:true}); }
    CAMJ.vz += full ? .9 : .4; G.shake = Math.max(G.shake || 0, full ? .38 : .2);
  }

  // ===== LIGHTNING STEP =====
  function stepIn(f){   // he turns into lightning: a thunderclap where he stood
    const x = f.x, y = f.y - f.h / 2;
    bolt(f.x, f.y - 2, f.y - 280, {big:true});
    CFX.flash(x, y, 90, .24, CYRGB); CFX.ring(x, y, 6, 74, .3, '#ffffff', 4); CFX.star(x, y, 56, .24, '#e8fdff', 8, rnd(0, 1));
    for(let i = 0; i < 20; i++){ const a = rnd(0, TAU), v = rnd(140, 480); spark(x, y, Math.cos(a) * v, Math.sin(a) * v, rnd(.25, .5), i % 2 ? CYL : '#ffffff', .05); }
    CAMJ.vz += .4; f._lt = [];
  }
  function stepOut(f){   // back to normal: the ball bursts
    const x = f.x, y = f.y - f.h / 2;
    CFX.flash(x, y, 80, .22, CYRGB); CFX.ring(x, y, 8, 64, .3, '#ffffff', 3); CFX.ring(f.x, f.y - 1, 8, 70, .3, CYL, 3, .26); CFX.star(x, y, 48, .2, '#e8fdff', 6, rnd(0, 1));
    for(let i = 0; i < 22; i++){ const a = rnd(0, TAU), v = rnd(120, 460); spark(x, y, Math.cos(a) * v, Math.sin(a) * v - 40, rnd(.25, .5), i % 2 ? CYL : '#ffffff', .05); }
    const p = []; for(let i = 0; i < 6; i++){ const a = i / 6 * TAU + rnd(-.3, .3); p.push(jag(x, y, x + Math.cos(a) * 52, y + Math.sin(a) * 52, 4, 7, true)); } arcs(p, .2);
    CAMJ.vz += .3;
  }
  function ball(f){   // the plasma ball
    const x = f.x, y = f.y - f.h / 2, t = G.t, spd = Math.hypot(f.vx || 0, f.vy || 0), st = 1 + clamp(spd / 1100, 0, .55), pu = .5 + .5 * Math.sin(t * 38), r = 13 + 2.5 * pu, sd = Math.floor(t * 28);
    cx.save(); cx.translate(x, y); if(spd > 60) cx.rotate(Math.atan2(f.vy || 0, f.vx || 0)); cx.scale(st, 1 / Math.sqrt(st)); if(spd > 60) cx.rotate(-Math.atan2(f.vy || 0, f.vx || 0));   // stretches along the way it flies cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round'; cx.lineJoin = 'round';
    const g = cx.createRadialGradient(0, 0, 1, 0, 0, r * 4.4);
    g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.16, 'rgba(160,250,255,.75)'); g.addColorStop(.42, 'rgba(0,190,255,.28)'); g.addColorStop(1, 'rgba(60,90,255,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, r * 4.4, 0, 7); cx.fill();
    for(let j = 0; j < 3; j++){   // three crossed orbit rings, each carrying a bright bead
      const sp = (j % 2 ? -1 : 1) * (6 + j * 2.1), an = t * sp, tilt = j * 1.05 + t * .9;
      cx.save(); cx.rotate(tilt); cx.strokeStyle = 'rgba(' + (j === 1 ? '255,255,255' : '125,243,255') + ',.55)'; cx.lineWidth = 1.5;
      cx.beginPath(); cx.ellipse(0, 0, r * (1.75 + .22 * j), r * .52, 0, 0, 7); cx.stroke();
      cx.fillStyle = '#ffffff'; cx.beginPath(); cx.arc(Math.cos(an) * r * (1.75 + .22 * j), Math.sin(an) * r * .52, 2.2, 0, 7); cx.fill(); cx.restore();
    }
    for(let i = 0; i < 8; i++){   // crackling arcs (re-rolled ~28 times a second, so they flicker)
      const a = hash(sd * 1.7 + i * 5.1) * TAU, r2 = r * (2 + hash(sd + i * 9.3) * 1.3);
      electric(jagSeed(Math.cos(a) * r * .5, Math.sin(a) * r * .5, Math.cos(a) * r2, Math.sin(a) * r2, 4, 5, sd + i), .9, 1.1);
    }
    cx.fillStyle = '#ffffff'; cx.beginPath(); cx.arc(0, 0, r * .62, 0, 7); cx.fill();
    cx.restore();
  }

  // ===== SKYFALL =====
  function skyStart(f, g){   // he calls the sky: a lightning thread climbs from his raised hand into a storm cloud over the target
    const x = f.x, y = f.y - f.h - 6;
    CFX.flash(x, y, 50, .2, CYRGB); CFX.ring(x, y, 4, 40, .3, CYL, 3);
    addBolt([{pts:jag(x, y, x + rnd(-20, 20), -30, 12, 14, false), w:.9}], .3, {big:false});
    CFX.ring(g.x, g.y - 2, 4, 130, .5, CYL, 2.5, .28);
  }
  function cloudBlob(x, y, rw, rh, a, col){
    if(a <= .01) return;
    cx.save(); cx.translate(x, y); cx.scale(1, rh / rw);
    const g = cx.createRadialGradient(0, 0, 0, 0, 0, rw); g.addColorStop(0, 'rgba(' + col + ',' + a + ')'); g.addColorStop(.6, 'rgba(' + col + ',' + (a * .55) + ')'); g.addColorStop(1, 'rgba(' + col + ',0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, rw, 0, 7); cx.fill(); cx.restore();
  }
  function skyZones(){   // the marked circle on the ground + a storm cloud gathering above it + a glint before each strike
    G.f.forEach(f => {
      const C = f.sky; if(!C || C.t > C.total - .15) return;
      const d = C.d, t = G.t, k = Math.min(1, C.t / d.cast), tail = C.t > C.total - .45 ? clamp((C.total - .15 - C.t) / .3, 0, 1) : 1, A = tail * (.5 + .5 * k);
      const rx = d.radius, ry = d.radius * .28, gy = C.gy - 2, pu = .5 + .5 * Math.sin(t * 15);
      cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round';
      // the storm cloud above the circle
      const cy = 38;
      cx.globalCompositeOperation = 'source-over';
      [[-.55, 22, .5], [-.25, 38, .65], [0, 46, .75], [.3, 36, .62], [.58, 22, .5]].forEach(([ox, rr, al], i) => cloudBlob(C.x + ox * rx, cy + Math.sin(t * 1.6 + i) * 3, rr * 2.4, rr * .8, al * A * .8, i % 2 ? '28,40,72' : '40,58,100'));
      cx.globalCompositeOperation = 'lighter';
      const fl = Math.sin(t * 29 + C.x) > .7 ? 1 : 0; if(fl) cloudBlob(C.x, cy, rx * .9, 24, .28 * A, '120,230,255');
      for(let i = 0; i < 2; i++) if(hash(Math.floor(t * 12) + i * 7.7) > .6){ const sx = C.x + (hash(Math.floor(t * 12) + i) - .5) * rx * 1.2; electric(jagSeed(sx, cy, sx + (hash(i + t) - .5) * 60, cy + 24, 4, 6, Math.floor(t * 12) + i), .6 * A, 1); }
      // floor disc
      cx.save(); cx.translate(C.x, gy); cx.scale(1, ry / rx);
      const gd = cx.createRadialGradient(0, 0, rx * .1, 0, 0, rx);
      gd.addColorStop(0, 'rgba(0,229,255,' + (.05 + .08 * k) * A + ')'); gd.addColorStop(.7, 'rgba(0,200,255,' + (.12 + .1 * pu) * A + ')'); gd.addColorStop(1, 'rgba(120,150,255,' + .34 * A + ')');
      cx.fillStyle = gd; cx.beginPath(); cx.arc(0, 0, rx, 0, 7); cx.fill(); cx.restore();
      // rims
      cx.strokeStyle = 'rgba(125,243,255,' + (.55 + .35 * pu) * A + ')'; cx.lineWidth = 3; cx.beginPath(); cx.ellipse(C.x, gy, rx, ry, 0, 0, 7); cx.stroke();
      cx.strokeStyle = 'rgba(255,255,255,' + .8 * A + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.ellipse(C.x, gy, rx * 1.02, ry * 1.04, 0, 0, 7); cx.stroke();
      cx.setLineDash([12, 9]); cx.lineDashOffset = -t * 70; cx.strokeStyle = 'rgba(200,250,255,' + .75 * A + ')'; cx.lineWidth = 1.8; cx.beginPath(); cx.ellipse(C.x, gy, rx * .8, ry * .8, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
      cx.globalAlpha = .7 * A; cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(C.x, gy, rx * k, ry * k, 0, 0, 7); cx.stroke(); cx.globalAlpha = 1;   // the closing "charge" ring
      // rotating rune ticks
      for(let i = 0; i < 16; i++){ const a = i / 16 * TAU + t * .7, c = Math.cos(a), s = Math.sin(a), on = (i + Math.floor(t * 6)) % 4 === 0; cx.strokeStyle = 'rgba(190,250,255,' + (on ? .95 : .4) * A + ')'; cx.lineWidth = on ? 2.4 : 1.4; cx.beginPath(); cx.moveTo(C.x + c * rx * .88, gy + s * ry * .88); cx.lineTo(C.x + c * rx * .97, gy + s * ry * .97); cx.stroke(); }
      // arcs hopping around the rim
      const sd = Math.floor(t * 18);
      for(let i = 0; i < 3; i++){ const a0 = hash(sd + i * 3.3) * TAU, a1 = a0 + .35 + hash(sd * 2 + i) * .5; const pts = jagSeed(C.x + Math.cos(a0) * rx, gy + Math.sin(a0) * ry, C.x + Math.cos(a1) * rx, gy + Math.sin(a1) * ry, 4, 9, sd + i * 11); pts.forEach(p => p[1] -= 3); electric(pts, .8 * A, 1.1); }
      // glint before each strike: a thin leader falls and the ground flares
      C.hits.forEach(h => {
        if(h.done) return; const u = (h.at - C.t) / .16; if(u > 1 || u < 0) return;
        const gy2 = (groundAt(h.x, C.gy - 6) ?? C.gy), a = 1 - u;
        electric(jagSeed(h.x + 8, 0, h.x, gy2, 8, 8, Math.floor(t * 40) + Math.round(h.x)), .5 * a, .8);
        cx.fillStyle = 'rgba(200,252,255,' + (.8 * a) + ')'; cx.beginPath(); cx.ellipse(h.x, gy2 - 1, 14 * (1 + a), 4 * (1 + a), 0, 0, 7); cx.fill();
      });
      cx.restore();
    });
  }

  // ===== STORM OF RUIN =====
  function stormStart(f){
    const x = f.x, y = f.y - f.h - 6;
    CFX.flash(x, y, 70, .3, CYRGB); CFX.ring(x, y, 80, 8, .5, CYL, 3); CFX.ring(f.x, f.y - 1, 8, 110, .5, CYL, 3, .27);
    for(let i = 0; i < 3; i++) addBolt([{pts:jag(x, y, x + rnd(-80, 80), -30, 12, 16, false), w:1}], .35, {big:false});
    G.shake = Math.max(G.shake || 0, .15); CAMJ.vz += .3;
  }
  function stormOpen(f){   // the cast ends and the typhoon breaks over the arena
    CFX.screen(.24, .28, '170,240,255'); CAMJ.vz += .8; G.shake = Math.max(G.shake || 0, .42);
    CFX.ring(W / 2, 50, 30, W * .62, .7, 'rgba(125,243,255,.8)', 6, .2); CFX.ring(W / 2, 50, 10, W * .85, .9, 'rgba(120,150,255,.5)', 3, .18);
    for(let i = 0; i < 5; i++) skyFlash(rnd(.1, .9) * W);
  }
  function stormPhase(f, ph){   // INTENSIFYING / MAXIMUM TEMPEST
    CFX.screen(.16, .2, '160,235,255'); CAMJ.vz += .5; G.shake = Math.max(G.shake || 0, .3);
    CFX.ring(W / 2, 50, 30, W * .7, .6, 'rgba(125,243,255,.8)', 5, .2);
    for(let i = 0; i < (ph === 2 ? 8 : 5); i++) skyFlash(rnd(.05, .95) * W);
  }
  function skyFlash(x){   // lightning INSIDE the clouds (harmless, never reaches the ground)
    const L = G.fulSt || (G.fulSt = {cl:[], fl:0}); const x1 = x + rnd(-1, 1) * rnd(90, 240), y0 = rnd(16, 70), y1 = rnd(24, 96);
    L.cl.push({pts:jag(x, y0, x1, y1, 8, 12, true), t0:G.t, life:rnd(.14, .26)}); L.fl = Math.max(L.fl, .7);
  }
  function stormK(f){ const C = f.storm, d = C.d; return {C, d, fade:Math.min(1, C.t / (d.cast + .8)) * (C.t > d.dur - .8 ? Math.max(0, (d.dur - C.t) / .8) : 1), prog:Math.max(0, Math.min(1, (C.t - d.cast) / (d.dur - d.cast)))}; }
  function storm(){
    const L = G.fulSt || (G.fulSt = {cl:[], fl:0});
    G.f.forEach(f => {
      if(!f.storm) return;
      const {C, d, fade, prog} = stormK(f), I = fade * (.5 + .5 * prog), t = G.t;
      let bl = 0; (G.bolts || []).forEach(b => { bl = Math.max(bl, b.life / b.max); }); const lit = clamp(Math.max(bl * .6, L.fl), 0, 1);
      cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round';
      // sky shade + a blue vignette that closes in as it gets worse
      let g = cx.createLinearGradient(0, 0, 0, H * .62); g.addColorStop(0, 'rgba(4,10,30,' + (.88 * I) + ')'); g.addColorStop(.55, 'rgba(8,18,46,' + (.4 * I) + ')'); g.addColorStop(1, 'rgba(6,14,34,0)');
      cx.fillStyle = g; cx.fillRect(0, 0, W, H * .62);
      g = cx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .95); g.addColorStop(0, 'rgba(0,10,40,0)'); g.addColorStop(1, 'rgba(0,8,32,' + (.42 * I) + ')'); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      // typhoon: three layers of cloud blobs sliding at different speeds + the swirl
      for(let ly = 0; ly < 3; ly++){
        const n = 9 + ly * 3, sp = (14 + ly * 20) * (1 + prog * 2.2), yb = 22 + ly * 26, col = ly === 0 ? '18,28,56' : ly === 1 ? '30,46,86' : '46,66,112';
        for(let i = 0; i < n; i++){
          const bx = ((hash(i * 3.7 + ly * 11) * (W + 360) + t * sp * (ly % 2 ? -1 : 1)) % (W + 360) + (W + 360)) % (W + 360) - 180;
          cloudBlob(bx, yb + hash(i * 5.1 + ly) * 24 + Math.sin(t * .8 + i) * 4, 90 + hash(i + ly * 2) * 70, 26 + ly * 4, (.62 + .1 * ly) * fade, col);
          if(lit > .05){ cx.globalCompositeOperation = 'lighter'; cloudBlob(bx, yb + hash(i * 5.1 + ly) * 24, 90 + hash(i + ly * 2) * 70, 24, .22 * lit * fade, '110,220,255'); cx.globalCompositeOperation = 'source-over'; }
        }
      }
      cx.globalCompositeOperation = 'lighter';
      for(let arm = 0; arm < 5; arm++){   // the spiral arms of the typhoon, spinning faster at the end
        const base = t * (.5 + prog * 1.7) + arm * TAU / 5, pts = [];
        for(let j = 0; j <= 22; j++){ const u = j / 22, a = base + u * 2.6, rr = 20 + u * W * .34; pts.push([W / 2 + Math.cos(a) * rr, 52 + Math.sin(a) * rr * .12]); }
        stroke(pts, 7, 'rgba(110,150,255,' + (.07 * I) + ')'); stroke(pts, 2, 'rgba(150,230,255,' + (.16 * I) + ')');
      }
      // flashes inside the clouds
      L.cl = L.cl.filter(c => G.t - c.t0 < c.life); L.cl.forEach(c => { const a = 1 - (G.t - c.t0) / c.life; electric(c.pts, a * fade, 1.6); });
      // rain, slanted by the wind: one path, many streaks
      const nR = Math.round(70 + 150 * prog), wind = .28, sp2 = 760 + 520 * prog;
      cx.strokeStyle = 'rgba(170,215,255,' + (.2 + .12 * prog) * fade + ')'; cx.lineWidth = 1.1; cx.beginPath();
      for(let i = 0; i < nR; i++){ const x0 = (hash(i * 1.37) * (W + 200) - 100 - ((t * sp2 * wind) % (W + 200)) + (W + 200) * 2) % (W + 200) - 100, y0 = ((hash(i * 4.11) * H + t * sp2) % (H + 40)) - 20, ln = 12 + hash(i * 7.9) * 12; cx.moveTo(x0, y0); cx.lineTo(x0 - ln * wind, y0 + ln); }
      cx.stroke();
      cx.restore();
    });
  }

  // ===== STATIC CHARGE HUD =====
  function staticHud(f, x, y){
    const P = f.K.passive, mx = P.max || 6, n = f.stc || 0, rdy = n >= mx, t = G.t, pu = .5 + .5 * Math.sin(t * 12), cy = y - f.h / 2;
    cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round';
    if(rdy){   // READY: a pulsing electric aura with arcs orbiting his body
      cx.globalCompositeOperation = 'lighter';
      const g = cx.createRadialGradient(x, cy, 6, x, cy, 48 + 5 * pu); g.addColorStop(0, 'rgba(0,229,255,0)'); g.addColorStop(.6, 'rgba(0,229,255,' + (.1 + .1 * pu) + ')'); g.addColorStop(1, 'rgba(150,248,255,' + (.34 + .2 * pu) + ')');
      cx.fillStyle = g; cx.beginPath(); cx.ellipse(x, cy, 32, f.h / 2 + 14, 0, 0, 7); cx.fill();
      cx.strokeStyle = 'rgba(120,240,255,' + (.45 + .45 * pu) + ')'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(x, cy, 22 + pu * 3, f.h / 2 + 8 + pu * 3, 0, 0, 7); cx.stroke();
      const sd = Math.floor(t * 20);
      for(let i = 0; i < 3; i++){ const a = t * 3 + i * TAU / 3, a2 = a + .5; electric(jagSeed(x + Math.cos(a) * 20, cy + Math.sin(a) * (f.h / 2 + 4), x + Math.cos(a2) * 20, cy + Math.sin(a2) * (f.h / 2 + 4), 4, 5, sd + i * 7), .85, 1); }
      cx.globalCompositeOperation = 'source-over';
    }
    for(let i = 0; i < mx; i++){   // lightning-bolt pips; the newest one pops
      const px = x - (mx - 1) * 6 + i * 12, py = y - f.h - 26, on = i < n, kp = (i === n - 1 && f._stcT != null) ? clamp((t - f._stcT) / .4, 0, 1) : 1, sc = 1 + .95 * (1 - kp) * Math.cos(kp * 9) * (1 - kp), bob = rdy ? Math.sin(t * 10 + i * .9) * 1.6 : 0;
      cx.save(); cx.translate(px, py + bob); cx.scale(sc, sc);
      if(on){ cx.globalCompositeOperation = 'lighter'; const gg = cx.createRadialGradient(0, 0, 0, 0, 0, 11); gg.addColorStop(0, 'rgba(120,245,255,' + (rdy ? .75 : .5) + ')'); gg.addColorStop(1, 'rgba(0,229,255,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(0, 0, 11, 0, 7); cx.fill(); cx.globalCompositeOperation = 'source-over'; }
      cx.fillStyle = on ? (rdy ? '#ffffff' : '#00e5ff') : 'rgba(40,90,110,.4)';
      cx.beginPath(); cx.moveTo(1.5, -7); cx.lineTo(5, -1); cx.lineTo(1.5, -1); cx.lineTo(3.5, 7); cx.lineTo(-4.5, -1.5); cx.lineTo(-1, -1.5); cx.closePath(); cx.fill();
      if(on){ cx.strokeStyle = 'rgba(255,255,255,.8)'; cx.lineWidth = .8; cx.stroke(); }
      cx.restore();
    }
    cx.restore();
  }

  // ===== PER-FRAME PARTICLES + STATE (visual only; also runs for the online guest) =====
  function tick(dt){
    if(!G) return;
    const L = G.fulSt; if(L) L.fl = Math.max(0, L.fl - dt * 5);
    G.f.forEach(f => {
      if(f._lt){   // Lightning Step trail: remember where the ball has been, forget it after .4 s
        if(f.ls){ const last = f._lt[f._lt.length - 1], cy = f.y - f.h / 2; if(last && Math.hypot(last.x - f.x, last.y - cy) > 260) f._lt = []; f._lt.push({x:f.x, y:cy, t:G.t}); }
        while(f._lt.length && G.t - f._lt[0].t > .4) f._lt.shift(); if(!f.ls && !f._lt.length) f._lt = null;
      }
      if(!isF(f)) return;
      const x = f.x, y = f.y - f.h / 2;
      // THUNDER BURST charge-up: sparks stream into him, faster and denser as the charge builds; a pulse the moment it is full
      if(f.charging && f.A && f.A.burst && f.A.cl > 0){
        const lv = f.A.cl, rate = 14 + 70 * lv; f._cs = (f._cs || 0) + dt * rate;
        while(f._cs >= 1){ f._cs--; const a = rnd(0, TAU), r = rnd(46, 74 + 40 * lv), sp = rnd(220, 380); spark(x + Math.cos(a) * r, y + Math.sin(a) * r * .8, -Math.cos(a) * sp, -Math.sin(a) * sp * .8, r / sp * .9, lv >= 1 ? '#ffffff' : CYL, .06, 0); }
        if(lv >= 1 && !f._cfull){ f._cfull = true; CFX.flash(x, y, 90, .24, CYRGB); CFX.ring(x, y, 70, 10, .3, '#ffffff', 4); CFX.ring(f.x, f.y - 1, 8, 130, .4, CYL, 3, .27); CFX.star(x, y, 64, .26, '#e8fdff', 8, rnd(0, 1)); CAMJ.vz += .3; for(let i = 0; i < 16; i++){ const a = rnd(0, TAU); spark(x, y, Math.cos(a) * rnd(160, 380), Math.sin(a) * rnd(160, 380), rnd(.25, .5), i % 2 ? CYL : '#ffffff'); } }
        if(lv > .2 && Math.random() < dt * (6 + 16 * lv)){ const a = rnd(0, TAU), r = rnd(26, 44); arcs([jag(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, 4, 5, true)], .12); }
      }else f._cfull = false;
      // READY Static Charge: a few stray sparks
      if((f.stc || 0) >= (f.K.passive.max || 6) && Math.random() < dt * 14){ const a = rnd(0, TAU); spark(x + Math.cos(a) * 20, y + Math.sin(a) * 26, rnd(-40, 40), -rnd(30, 120), rnd(.3, .6), Math.random() < .5 ? CYL : '#ffffff', .04, -30); }
      // LIGHTNING STEP: afterimages + sparks off the ground
      if(f.ls){
        f._gt = (f._gt || 0) - dt; if(f._gt <= 0){ f._gt = .045; CFX.ghost(f.x, f.y, f.face, .24, 'rgb(90,228,255)'); }
        if(Math.random() < dt * 40) spark(x + rnd(-6, 6), y + rnd(-8, 8), -f.face * rnd(60, 260), rnd(-120, 60), rnd(.18, .38), Math.random() < .5 ? CYL : '#ffffff', .05, 200);
        if(f.gr && Math.abs(f.vx || 0) > 120 && Math.random() < dt * 30) spark(f.x, f.y - 2, -f.face * rnd(40, 200), -rnd(60, 260), rnd(.18, .35), CYL, .05);
      }
      // SKYFALL: motes of light rising off the marked circle
      const S = f.sky; if(S && S.t < S.total - .3 && Math.random() < dt * 26){ const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * S.d.radius; spark(S.x + Math.cos(a) * r, S.gy - 2 + Math.sin(a) * r * .28, rnd(-12, 12), -rnd(40, 150), rnd(.4, .8), Math.random() < .5 ? CYL : '#ffffff', .05, -40); }
      // STORM OF RUIN: opens when the cast ends; harmless cloud flashes get faster; sparks drift along the wind
      const C = f.storm; if(C){
        if(!C._o && C.t >= C.d.cast){ C._o = true; stormOpen(f); }
        if(C._o){ const prog = clamp((C.t - C.d.cast) / (C.d.dur - C.d.cast), 0, 1); C._fl = (C._fl || 0) - dt; if(C._fl <= 0){ C._fl = lerp(.7, .12, prog) * rnd(.6, 1.3); skyFlash(rnd(.05, .95) * W); } if(Math.random() < dt * (10 + 30 * prog)) spark(rnd(0, W), rnd(0, H * .9), -rnd(120, 260), rnd(40, 140), rnd(.3, .6), '#9fe8ff', .05, 0); }
      }
    });
  }

  // ===== WORLD-SPACE FIGHTER EFFECTS =====
  function drawFighters(){
    G.f.forEach(f => {
      // Lightning Step trail: a tapering ribbon of lightning
      if(f._lt && f._lt.length > 1){
        const T = f._lt, sd = Math.floor(G.t * 30); cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.globalCompositeOperation = 'lighter';
        for(let i = 1; i < T.length; i++){
          const a = T[i - 1], b = T[i], age = (G.t - b.t) / .4, k = 1 - age, j = (hash(sd + i * 2.3) - .5) * 9 * age, j2 = (hash(sd + i * 4.1 + 9) - .5) * 9 * age;
          if(k <= 0) continue;
          cx.strokeStyle = 'rgba(70,110,255,' + (.2 * k) + ')'; cx.lineWidth = 26 * k; cx.beginPath(); cx.moveTo(a.x, a.y + j2); cx.lineTo(b.x, b.y + j); cx.stroke();
          cx.strokeStyle = 'rgba(0,229,255,' + (.55 * k) + ')'; cx.lineWidth = 11 * k; cx.beginPath(); cx.moveTo(a.x, a.y + j2); cx.lineTo(b.x, b.y + j); cx.stroke();
          cx.strokeStyle = 'rgba(255,255,255,' + (.9 * k) + ')'; cx.lineWidth = 3.4 * k; cx.beginPath(); cx.moveTo(a.x, a.y + j2 * .4); cx.lineTo(b.x, b.y + j * .4); cx.stroke();
        }
        cx.restore();
      }
      if(!isF(f) || !f.charging || !f.A || !f.A.burst || !(f.A.cl > 0)) return;
      // THUNDER BURST charge-up: preview rings on the floor (inner = released early, outer = full charge), a growing glow, arcs
      const lv = f.A.cl, B = f.A.burst, x = f.x, y = f.y - f.h / 2, t = G.t, full = lv >= 1, pu = .5 + .5 * Math.sin(t * (full ? 30 : 14));
      cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.globalCompositeOperation = 'lighter';
      const gl = cx.createRadialGradient(x, y, 4, x, y, 30 + 46 * lv); gl.addColorStop(0, 'rgba(255,255,255,' + (.18 + .32 * lv) + ')'); gl.addColorStop(.45, 'rgba(0,229,255,' + (.14 + .2 * lv) + ')'); gl.addColorStop(1, 'rgba(0,160,255,0)');
      cx.fillStyle = gl; cx.beginPath(); cx.arc(x, y, 30 + 46 * lv, 0, 7); cx.fill();
      const rN = B.norm.r, rF = B.full.r, gy = f.y - 1;
      cx.strokeStyle = 'rgba(125,243,255,' + (.25 + .35 * lv) + ')'; cx.lineWidth = 2; cx.setLineDash([10, 8]); cx.lineDashOffset = -t * 60; cx.beginPath(); cx.ellipse(x, gy, rN, rN * .27, 0, 0, 7); cx.stroke();   // released early = this big
      const ro = lerp(rN * .9, rF, lv * lv); cx.setLineDash([]);
      cx.strokeStyle = full ? 'rgba(255,255,255,' + (.7 + .3 * pu) + ')' : 'rgba(0,229,255,' + (.2 + .4 * lv) + ')'; cx.lineWidth = full ? 3.4 : 2; cx.beginPath(); cx.ellipse(x, gy, ro, ro * .27, 0, 0, 7); cx.stroke();   // grows to the full radius
      if(full){ cx.fillStyle = 'rgba(0,229,255,' + (.07 + .08 * pu) + ')'; cx.beginPath(); cx.ellipse(x, gy, rF, rF * .27, 0, 0, 7); cx.fill(); }
      const sd = Math.floor(t * 24), na = 2 + Math.round(lv * 4);
      for(let i = 0; i < na; i++){ const a = hash(sd + i * 3.3) * TAU, r = 16 + hash(sd * 2 + i) * (22 + 26 * lv); electric(jagSeed(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, 4, 5, sd + i * 5), .5 + .5 * lv, 1); }
      for(let i = 0; i < 6; i++){ const a = t * (3 + lv * 4) + i * TAU / 6, r = 20 + 6 * lv; cx.fillStyle = 'rgba(255,255,255,.9)'; cx.beginPath(); cx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.25, 1.8, 0, 7); cx.fill(); }   // orbiting motes
      cx.restore();
    });
  }

  return {bolt, drawBolts, hit, strike, staticGain, staticHud, burst, stepIn, stepOut, ball, skyStart, skyZones, stormStart, stormPhase, storm, tick, drawFighters};
})();
