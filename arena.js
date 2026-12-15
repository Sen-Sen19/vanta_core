// arena.js - platform arena: map, fighters, physics, bot AI, drawing. Reads input from Ctl (controller.js).
// ---- ARENA ----
// World size. Smaller world = everything looks bigger on screen (fighters stay the same size in the world).
// Was 1280x720. 880x495 = about 1.45x bigger. Want bigger still? Lower both (keep 16:9). Smaller = bigger on screen.
let W = 880, H = 495; const GRAV = 2300;   // W / H are set per match by setWorld(): bigger teams get a bigger world (more room, fighters look smaller)
function setWorld(n){ const k = n >= 3 ? 1.35 : n === 2 ? 1.15 : 1; W = Math.round(880 * k); H = Math.round(495 * k); }
const cv = $('#cv'), cx = cv.getContext('2d');
let G = null, raf = 0;
const view = {s:1, ox:0, oy:0, w:0, h:0, dpr:1};
const LV = {Easy:{r:.45, atk:.25, chase:.6, jump:.2, dodge:0}, Normal:{r:.25, atk:.5, chase:.85, jump:.4, dodge:.12}, Hard:{r:.12, atk:.8, chase:1, jump:.6, dodge:.3}};   // dodge = chance to hop away when the enemy starts a swing next to it
const approach = (v, t, a) => v < t ? Math.min(v + a, t) : Math.max(v - a, t);
const lerp = (a, b, t) => a + (b - a) * t;

function fit(){
  const r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 1.5);   // cap the pixel ratio: phones report 3+ = 4x the pixels to draw = lag
  cv.width = Math.max(1, r.width * d); cv.height = Math.max(1, r.height * d);
  view.w = r.width; view.h = r.height; view.dpr = d;
  view.s = Math.min(r.width / W, r.height / H);
  view.ox = (r.width - W * view.s) / 2; view.oy = (r.height - H * view.s) / 2;
}

// ================= JUICE (bouncy game feel) =================
// VISUAL ONLY: nothing here touches the simulation, hit boxes or balance, and it works the same for the online guest (everything is derived each frame from state both sides already have).
// Every fighter is a pair of springs (scale x / scale y) + a tilt + a small forward "lunge" offset. Events kick the springs and they wobble back: jump = stretch, landing = squash (+ dust + the platform sags),
// being hit = squash + flash + sparks + HUD shake + camera punch, attacking / casting = a wind-up squash that overshoots into a stretch and a lunge, fast moves = stretch + speed lines, running = bob + dust.
// WEIGHT comes from the hero's HP (info.js): light heroes wobble more and faster, heavy ones squash harder, shake the screen and make the platform sag. Turn everything off with JUICE.on = false.
const JUICE = {on:true};
const SHAKE_SCALE = .35;   // SCREEN SHAKE for the whole game (every hit, skill and landing): 1 = the old strength, 0 = none. Lower it if it is still too much.
let VIS = {}, VFX = [], PB = {}, CAMJ = {z:1, vz:0, shake:0};
function juiceReset(){ VIS = {}; VFX = []; PB = {}; CAMJ = {z:1, vz:0, shake:0}; }
const weightOf = f => clampN((((f.c && f.c.hp) || 250) - 150) / 200, 0, 1);   // 0 = light, 1 = heavy
function visOf(f){ return VIS[f.idx] || (VIS[f.idx] = {sx:1, sy:1, vx:0, vy:0, ox:0, ovx:0, rot:0, rv:0, ph:0, dust:0, line:0, flash:0, hud:0, prev:null}); }
const spring = (s, v, tgt, k, d, dt) => { v += (-k * (s - tgt) - d * v) * dt; return [s + v * dt, v]; };
function vfx(o){ VFX.push({t:0, life:.4, ...o}); }
function dustPuff(x, y, n, spread, col){ for(let i = 0; i < n; i++) vfx({k:'d', x:x + (Math.random() - .5) * spread, y:y - 1 - Math.random() * 3, vx:(Math.random() - .5) * spread * 4, vy:-10 - Math.random() * 40, r:3 + Math.random() * 4, life:.35 + Math.random() * .2, col:col || '200,190,170'}); }
function platIdx(f){ return G.P.findIndex(p => p.type !== 'solid' && f.x > p.x && f.x < p.x + p.w && Math.abs(p.y - f.y) < 6); }
const platDip = f => { const i = platIdx(f); return i >= 0 && PB[i] ? PB[i].y : 0; };
function juiceStep(dt){
  if(!JUICE.on || !G) return;
  G.f.forEach(f => {
    if(f.dead){ VIS[f.idx] = null; return; }
    const V = visOf(f), P = V.prev, w = weightOf(f), amp = 1.3 - .55 * w, k = 270 - 80 * w, d = 11 + 3 * w;   // light = springier
    const sp = Math.hypot(f.vx || 0, f.vy || 0), cy = f.y - f.h / 2;
    if(P){
      if(!P.gr && f.gr){   // LANDING: squash + dust, the platform sags (more for heavy heroes), a heavy slam shakes the screen
        const imp = clampN(Math.abs(P.vy) / 1000, .3, 1.5);
        V.vy -= 6.6 * imp * amp * (1 + w * .5); V.vx += 4.6 * imp * amp;
        dustPuff(f.x, f.y, 4 + Math.round(imp * 5), 34, null);
        const pi = platIdx(f); if(pi >= 0){ const q = PB[pi] || (PB[pi] = {y:0, v:0}); q.v += 140 * imp * (.45 + w); }
        if(w > .45 && imp > .55) CAMJ.shake = Math.max(CAMJ.shake, .12 * w * imp);
      }
      if(P.gr && !f.gr && f.vy < -250){ V.vy += 3.8 * amp; V.vx -= 2 * amp; dustPuff(f.x, f.y, 5, 24, null); }   // JUMP: stretch
      if(!f.gr && P.jumps > f.jumps && f.vy < -200){ V.vy += 3 * amp; V.vx -= 1.6 * amp; vfx({k:'r', x:f.x, y:f.y - 6, r0:6, r1:26, life:.25, col:'255,255,255'}); }   // double jump ring
      if(P.hp - f.hp > .5){   // HIT: squash, flash, sparks, HUD shake, camera punch
        const kk = clampN((P.hp - f.hp) / f.max * 6, .3, 1.5), dir = Math.sign(f.vx) || -(f.face || 1);
        V.vx -= 5 * kk * amp * (1 - w * .35); V.vy += 3.4 * kk * amp; V.ovx += dir * 150 * kk * (1 - w * .5); V.rv += dir * 4 * kk;
        V.flash = .13; V.hud = Math.min(1, V.hud + .5 + kk * .3);
        for(let i = 0; i < 6 + Math.round(kk * 5); i++){ const a = Math.random() * 6.28, s2 = 140 + Math.random() * 260; vfx({k:'s', x:f.x, y:cy, vx:Math.cos(a) * s2 + dir * 80, vy:Math.sin(a) * s2 - 60, life:.28 + Math.random() * .18, col:i % 3 ? '255,235,140' : '255,255,255'}); }
        vfx({k:'r', x:f.x, y:cy, r0:8, r1:36 + kk * 22, life:.22, col:'255,255,255'});
        CAMJ.vz += .5 * kk * (.5 + .5 * w); CAMJ.shake = Math.max(CAMJ.shake, .05 * kk);
      }
      if(f.atk > 0 && !(P.atk > 0)){   // ATTACK / SKILL start: wind-up squash that overshoots into a stretch, plus a lunge forward (skills lunge and wobble harder)
        const big = f.A && f.A.skill ? 1.7 : 1;
        V.vx -= 5.2 * amp * big; V.vy += 2.2 * amp * big; V.ovx += (f.face || 1) * (110 + 70 * (1 - w)) * big;
      }
    }
    // targets the springs aim at: air stretch, dash stretch, run bob, breathing, charge crouch
    const air = f.gr ? 0 : clampN(Math.abs(f.vy || 0) / 1100, 0, 1), dash = clampN((Math.abs(f.vx || 0) - 450) / 500, 0, 1);
    if(f.gr && Math.abs(f.vx || 0) > 40){ V.ph += Math.abs(f.vx) * dt * .045; V.dust -= dt; if(V.dust <= 0 && Math.abs(f.vx) > 190){ V.dust = .1; dustPuff(f.x - Math.sign(f.vx) * 8, f.y, 1, 8, null); } }
    const bob = f.gr ? Math.sin(V.ph) * .035 * Math.min(1, Math.abs(f.vx || 0) / 250) : 0, idle = f.gr && Math.abs(f.vx || 0) < 40 ? Math.sin(G.t * 2.4 + f.idx * 1.7) * .012 : 0;
    let ty = 1 + .15 * air + .08 * dash + bob + idle, tx = 1 - .07 * air + .12 * dash - bob * .5 - idle * .6;
    if(f.charging){ const c = clampN((f.chg || 0) / 1.2, 0, 1); ty -= .18 * c; tx += .1 * c; if(c > .2) V.hud = Math.max(V.hud, .12); }   // charging a held attack: he crouches and swells
    const trot = clampN((f.vx || 0) / 450, -1, 1) * (f.gr ? .09 : .06) + (f.stun > 0 ? clampN((f.vx || 0) / 600, -1, 1) * .26 : 0);   // lean into the run, tumble when knocked back
    [V.sx, V.vx] = spring(V.sx, V.vx, tx, k, d, dt); [V.sy, V.vy] = spring(V.sy, V.vy, ty, k, d, dt);
    [V.rot, V.rv] = spring(V.rot, V.rv, trot, 190, 13, dt); [V.ox, V.ovx] = spring(V.ox, V.ovx, 0, 300, 15, dt);
    V.sx = clampN(V.sx, .55, 1.5); V.sy = clampN(V.sy, .55, 1.5); V.ox = clampN(V.ox, -26, 26);
    V.flash = Math.max(0, V.flash - dt); V.hud = Math.max(0, V.hud - dt * 2.6);
    if(sp > 700){ V.line -= dt; if(V.line <= 0){ V.line = .035; vfx({k:'l', x:f.x - (f.vx || 0) * .02 + (Math.random() - .5) * 14, y:cy + (Math.random() - .5) * f.h, ang:Math.atan2(f.vy || 0, f.vx || 0), len:26 + Math.random() * 28, life:.18}); } }   // speed lines
    V.prev = {gr:f.gr, vy:f.vy, hp:f.hp, atk:f.atk, jumps:f.jumps};
  });
  CAMJ.vz += (-210 * (CAMJ.z - 1) - 13 * CAMJ.vz) * dt; CAMJ.z = clampN(CAMJ.z + CAMJ.vz * dt, .94, 1.08); CAMJ.shake *= Math.pow(.002, dt);
  Object.keys(PB).forEach(i => { const q = PB[i]; q.v += (-330 * q.y - 9 * q.v) * dt; q.y += q.v * dt; if(Math.abs(q.y) < .03 && Math.abs(q.v) < .5){ delete PB[i]; } });
  VFX.forEach(p => { p.t += dt; if(p.k === 'd'){ p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(.03, dt); p.vy *= Math.pow(.03, dt); } else if(p.k === 's'){ p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 800 * dt; } });
  VFX = VFX.filter(p => p.t < p.life); if(VFX.length > 280) VFX.splice(0, VFX.length - 280);
}
function drawVfx(){
  VFX.forEach(p => {
    const a = 1 - p.t / p.life; cx.save();
    if(p.k === 'd'){ cx.fillStyle = 'rgba(' + p.col + ',' + (.5 * a) + ')'; cx.beginPath(); cx.arc(p.x, p.y, p.r * (1 + p.t / p.life * 1.1), 0, 7); cx.fill(); }
    else if(p.k === 's'){ cx.strokeStyle = 'rgba(' + p.col + ',' + a + ')'; cx.lineWidth = 2.4 * a + .6; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx * .035, p.y - p.vy * .035); cx.stroke(); }
    else if(p.k === 'r'){ const r = p.r0 + (p.r1 - p.r0) * (1 - a * a); cx.strokeStyle = 'rgba(' + p.col + ',' + (.8 * a) + ')'; cx.lineWidth = 3 * a + .5; cx.beginPath(); cx.arc(p.x, p.y, r, 0, 7); cx.stroke(); }
    else if(p.k === 'l'){ cx.strokeStyle = 'rgba(255,255,255,' + (.55 * a) + ')'; cx.lineWidth = 2; cx.translate(p.x, p.y); cx.rotate(p.ang); cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(-p.len * a, 0); cx.stroke(); }
    cx.restore();
  });
}

// ================= SCENES (map backgrounds) =================
// Six hand-made backgrounds, one is picked at RANDOM for every match (online: the host picks, the id travels with the start message). Purely visual: nothing here touches the maps / physics.
// paint(g, w, h) draws the still part ONCE into an offscreen canvas (cached per size); anim(c, w, h, t) draws the moving bits every frame (screen space, behind the platforms).
// plat = the platform colours for that scene (top edge / body / underside), dim = how much the scene is darkened so fighters and the HUD stay readable.
const srng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const sky = (g, w, h, stops) => { const gr = g.createLinearGradient(0, 0, 0, h); stops.forEach(([p, c]) => gr.addColorStop(p, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
const glow = (g, x, y, r, c0, c1) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const dune = (g, w, h, base, amp, fr, ph, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for(let x = 0; x <= w; x += 6) g.lineTo(x, base + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 2.3 + ph * 1.7) * amp * .35); g.lineTo(w, h); g.closePath(); g.fill(); };
const peaks = (g, w, h, base, hmin, hmax, seed, col, cap) => { const r = srng(seed); let x = -40; while(x < w + 40){ const pw = 120 + r() * 160, ph = hmin + r() * (hmax - hmin); g.fillStyle = col; g.beginPath(); g.moveTo(x, base); g.lineTo(x + pw / 2, base - ph); g.lineTo(x + pw, base); g.closePath(); g.fill(); if(cap){ g.fillStyle = cap; g.beginPath(); g.moveTo(x + pw / 2, base - ph); g.lineTo(x + pw / 2 - pw * .13, base - ph + ph * .24); g.lineTo(x + pw / 2 - pw * .04, base - ph + ph * .2); g.lineTo(x + pw / 2 + pw * .05, base - ph + ph * .27); g.lineTo(x + pw / 2 + pw * .13, base - ph + ph * .24); g.closePath(); g.fill(); } x += pw * (.55 + r() * .3); } };
const pines = (g, w, h, base, size, seed, col, dens) => { const r = srng(seed); for(let x = -10; x < w + 10; x += size * (.6 + r() * dens)){ const hh = size * (1.4 + r() * 1.3); g.fillStyle = col; for(let k = 0; k < 3; k++){ const yy = base - hh * (.28 * k), ww = size * (1 - k * .22); g.beginPath(); g.moveTo(x - ww / 2, yy); g.lineTo(x, yy - hh * .5); g.lineTo(x + ww / 2, yy); g.closePath(); g.fill(); } g.fillRect(x - 2, base, 4, size * .3); } };
const SCENES = [
  // NEON CITY, rebuilt so the fighters stay readable: the loud neon lives on the EDGES (tall signed towers on the left and right, rain-slick glow at the bottom) while the middle of the screen,
  // where the fight is, is a dark, calm canyon with only faint far windows. A soft hazy "stage" shape sits behind the arena so heroes always separate from the background.
  // Moving layer: rain, a slow searchlight, flickering signs + holo-ad panels on the edge towers, traffic far in the distance.
  {id:'neon', name:'NEON CITY', dim:.1, plat:{top:'#ff6fd0', mid:'#3a2c6e', under:'#1a1238'},
    paint(g, w, h){
      sky(g, w, h, [[0, '#04021a'], [.5, '#150a38'], [.8, '#3a1456'], [1, '#6b1f66']]);
      const r0 = srng(404); g.fillStyle = 'rgba(255,255,255,.55)'; for(let i = 0; i < 46; i++) g.fillRect(r0() * w, r0() * h * .38, 1.2, 1.2);   // a few stars through the smog
      glow(g, w * .5, h * .5, h * .7, 'rgba(255,90,200,.20)', 'rgba(255,90,200,0)');                                                              // horizon haze behind the whole fight
      glow(g, w * .8, h * .2, h * .2, 'rgba(255,210,245,.35)', 'rgba(255,120,200,0)'); g.fillStyle = 'rgba(255,236,250,.7)'; g.beginPath(); g.arc(w * .8, h * .2, h * .04, 0, 7); g.fill();   // dimmer moon
      // layer 1: far skyline, dark silhouettes, only a few DIM warm windows (never pure neon colours)
      { const r = srng(77); let x = -10; g.fillStyle = '#1a0d3a';
        while(x < w){ const bw = 28 + r() * 50, bh = h * (.2 + r() * .3); g.fillRect(x, h - bh, bw, bh);
          for(let wy = h - bh + 9; wy < h - 20; wy += 12) for(let wx = x + 5; wx < x + bw - 6; wx += 10) if(r() < .09){ g.fillStyle = r() < .5 ? 'rgba(120,200,230,.28)' : 'rgba(255,170,210,.26)'; g.fillRect(wx, wy, 3, 5); }
          g.fillStyle = '#1a0d3a'; x += bw + r() * 5; } }
      // layer 2: mid skyline, darker, taller toward the edges and LOW in the middle so the fight has open sky behind it
      { const r = srng(131); let x = -10;
        while(x < w){ const bw = 38 + r() * 56, mid = x + bw / 2, edge = Math.min(1, Math.abs(mid - w / 2) / (w * .5)), bh = h * (.16 + r() * .12 + edge * edge * .34);
          g.fillStyle = '#0d0624'; g.fillRect(x, h - bh, bw, bh);
          g.fillStyle = 'rgba(255,140,210,.06)'; g.fillRect(x, h - bh, 2, bh);   // faint rim light on the lit edge
          for(let wy = h - bh + 10; wy < h - 22; wy += 13) for(let wx = x + 6; wx < x + bw - 7; wx += 11) if(r() < .12 + edge * .12){ g.fillStyle = ['rgba(95,243,255,.34)', 'rgba(255,106,213,.30)', 'rgba(255,226,122,.26)'][Math.floor(r() * 3)]; g.fillRect(wx, wy, 3, 5); }
          x += bw + r() * 4; } }
      // layer 3: the two big EDGE towers (framing the arena), with vertical neon signs: this is where the neon is allowed to be bright
      [[0, 1], [w, -1]].forEach(([ex, sg], k) => {
        const tw = Math.max(70, w * .11), th = h * .8, x0 = sg > 0 ? ex - 6 : ex - tw + 6;
        g.fillStyle = '#0a0420'; g.fillRect(x0, h - th, tw, th); g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(x0 + (sg > 0 ? tw - 3 : 0), h - th, 3, th);
        const r = srng(900 + k * 17);
        for(let wy = h - th + 14; wy < h - 28; wy += 14) for(let wx = x0 + 8; wx < x0 + tw - 10; wx += 12) if(r() < .3){ g.fillStyle = ['rgba(95,243,255,.5)', 'rgba(255,106,213,.45)', 'rgba(255,226,122,.4)'][Math.floor(r() * 3)]; g.fillRect(wx, wy, 4, 6); }
        const sx = x0 + (sg > 0 ? tw - 15 : 7), col = k ? '#5ff3ff' : '#ff6ad5', top = h - th * .86;   // vertical sign (static glow, the flicker is in anim)
        g.fillStyle = col; g.globalAlpha = .9; g.fillRect(sx, top, 8, th * .34); g.globalAlpha = 1;
        glow(g, sx + 4, top + th * .17, 46, k ? 'rgba(95,243,255,.28)' : 'rgba(255,106,213,.28)', 'rgba(0,0,0,0)');
      });
      // layer 4: wet street + a low neon wash at the very bottom (kept below the platforms so it never sits behind a fighter's feet)
      const fg = g.createLinearGradient(0, h * .8, 0, h); fg.addColorStop(0, 'rgba(255,80,190,0)'); fg.addColorStop(1, 'rgba(255,80,190,.22)'); g.fillStyle = fg; g.fillRect(0, h * .8, w, h * .2);
      // layer 5: the STAGE VEIL, a soft dark ellipse behind the arena (everything bright in the middle is pushed back), plus a vignette
      { const vr = g.createRadialGradient(w / 2, h * .58, h * .08, w / 2, h * .58, w * .5); vr.addColorStop(0, 'rgba(6,2,22,.62)'); vr.addColorStop(.55, 'rgba(6,2,22,.4)'); vr.addColorStop(1, 'rgba(6,2,22,0)'); g.fillStyle = vr; g.fillRect(0, 0, w, h); }
      { const vg = g.createRadialGradient(w / 2, h / 2, h * .5, w / 2, h / 2, w * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,12,.35)'); g.fillStyle = vg; g.fillRect(0, 0, w, h); }
    },
    anim(c, w, h, t){
      // slow searchlight sweeping the smog, low alpha
      { const a = Math.sin(t * .22) * .5, bx = w * (.5 + Math.sin(t * .13) * .3); c.save(); c.translate(bx, h); c.rotate(-Math.PI / 2 + a); const lg = c.createLinearGradient(0, 0, h * 1.1, 0); lg.addColorStop(0, 'rgba(180,200,255,.1)'); lg.addColorStop(1, 'rgba(180,200,255,0)'); c.fillStyle = lg; c.beginPath(); c.moveTo(0, -6); c.lineTo(h * 1.1, -50); c.lineTo(h * 1.1, 50); c.lineTo(0, 6); c.closePath(); c.fill(); c.restore(); }
      // edge-tower signs flicker (neon tube stutter) + a pulsing holo-ad panel
      [[0, 1], [w, -1]].forEach(([ex, sg], k) => {
        const tw = Math.max(70, w * .11), x0 = sg > 0 ? ex - 6 : ex - tw + 6, th = h * .8, fl = Math.sin(t * (7 + k * 3) + k) > .93 ? .35 : 1, pu = .6 + .4 * Math.sin(t * 2 + k * 2);
        glow(c, x0 + tw / 2, h - th * .5, tw * .9, (k ? 'rgba(95,243,255,' : 'rgba(255,106,213,') + (.1 * pu * fl) + ')', 'rgba(0,0,0,0)');
        c.fillStyle = (k ? 'rgba(95,243,255,' : 'rgba(255,106,213,') + (.5 * fl) + ')'; c.fillRect(x0 + tw * .2, h - th * .46, tw * .6, 3); c.fillRect(x0 + tw * .2, h - th * .4, tw * .38, 3);   // holo-ad lines
      });
      // rain: thin diagonal streaks, two speeds (parallax), very light so it never hides a hero
      c.strokeStyle = 'rgba(190,210,255,.22)'; c.lineWidth = 1; c.beginPath();
      for(let i = 0; i < 70; i++){ const sp = 520 + (i % 5) * 90, x = ((i * 97.3 + t * 60) % (w + 60)) - 30, y = ((t * sp + i * 131) % (h + 60)) - 30; c.moveTo(x, y); c.lineTo(x - 5, y + 14 + (i % 3) * 3); }
      c.stroke();
      // traffic far away: small, dim, slow
      for(let i = 0; i < 5; i++){ const sp = 30 + i * 14, y = h * (.2 + .06 * i), x = ((t * sp * (i % 2 ? -1 : 1) + i * 213) % (w + 240) + w + 240) % (w + 240) - 120; c.fillStyle = i % 2 ? 'rgba(255,243,160,.55)' : 'rgba(255,95,162,.5)'; c.fillRect(x, y, 10, 2); c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(x + (i % 2 ? 10 : -22), y, 22, 2); }
    }},
  {id:'desert', name:'DESERT SUNSET', dim:.12, plat:{top:'#ffd27a', mid:'#b0703c', under:'#5a361f'},
    paint(g, w, h){
      sky(g, w, h, [[0, '#2a1850'], [.35, '#b53d78'], [.65, '#ff8f45'], [1, '#ffd27a']]);
      glow(g, w * .3, h * .62, h * .4, 'rgba(255,240,190,.9)', 'rgba(255,170,70,0)'); g.fillStyle = '#fff2c4'; g.beginPath(); g.arc(w * .3, h * .62, h * .1, 0, 7); g.fill();   // the big low sun
      const py = h * .7; [[.62, 120], [.8, 80]].forEach(([px, s]) => { g.fillStyle = '#7a3a4c'; g.beginPath(); g.moveTo(w * px - s, py); g.lineTo(w * px, py - s * .8); g.lineTo(w * px + s, py); g.closePath(); g.fill(); });   // pyramids
      dune(g, w, h, h * .72, 14, .006, 1, '#c0613a'); dune(g, w, h, h * .8, 18, .008, 3, '#8f3f2c'); dune(g, w, h, h * .9, 14, .011, 5, '#5a261f');
      const r = srng(41); for(let i = 0; i < 6; i++){ const x = r() * w, y = h * (.84 + r() * .12), s = 14 + r() * 22; g.fillStyle = '#2e1216'; g.fillRect(x - 2.5, y - s, 5, s); g.fillRect(x - 9, y - s * .65, 3.5, s * .35); g.fillRect(x - 9, y - s * .65, 9, 3); g.fillRect(x + 5.5, y - s * .8, 3.5, s * .4); g.fillRect(x, y - s * .45, 9, 3); }   // cacti
    },
    anim(c, w, h, t){ for(let i = 0; i < 5; i++){ const x = ((t * (8 + i * 3) + i * 260) % (w + 300)) - 150, y = h * (.12 + i * .07); c.fillStyle = 'rgba(255,220,200,.16)'; c.beginPath(); c.ellipse(x, y, 90 + i * 10, 9, 0, 0, 7); c.fill(); }   // drifting cloud streaks
      c.fillStyle = 'rgba(255,230,190,.45)'; for(let i = 0; i < 18; i++){ const x = ((t * (30 + i * 4) + i * 97) % (w + 40)) - 20, y = h * (.7 + (i % 6) * .04) + Math.sin(t * 2 + i) * 4; c.fillRect(x, y, 2, 2); } }},   // dust in the wind
  {id:'snow', name:'SNOWY MOUNTAINS', dim:.14, plat:{top:'#eaf7ff', mid:'#6f93b8', under:'#2f4a6b'},
    paint(g, w, h){
      sky(g, w, h, [[0, '#071a38'], [.5, '#245d86'], [1, '#a9d8ea']]);
      const r = srng(5); g.fillStyle = 'rgba(255,255,255,.7)'; for(let i = 0; i < 40; i++) g.fillRect(r() * w, r() * h * .45, 1.5, 1.5);   // stars
      peaks(g, w, h, h * .78, h * .3, h * .5, 11, '#4a7396', '#e8f4ff'); peaks(g, w, h, h * .86, h * .22, h * .38, 23, '#2d5073', '#cfe6f7');
      g.fillStyle = '#e6f2fb'; g.fillRect(0, h * .9, w, h * .1); dune(g, w, h, h * .9, 6, .01, 2, '#f4faff');
      pines(g, w, h, h * .93, 26, 7, '#143a3a', .7);
    },
    anim(c, w, h, t){
      for(let k = 0; k < 3; k++){ const gr = c.createLinearGradient(0, h * .08, 0, h * .4); gr.addColorStop(0, 'rgba(80,255,190,0)'); gr.addColorStop(.5, 'rgba(80,255,190,' + (.2 - k * .04) + ')'); gr.addColorStop(1, 'rgba(120,120,255,0)'); c.fillStyle = gr; c.beginPath(); c.moveTo(0, h * .12 + k * 24); for(let x = 0; x <= w; x += 12) c.lineTo(x, h * (.14 + k * .035) + Math.sin(x * .008 + t * .6 + k) * 26); for(let x = w; x >= 0; x -= 12) c.lineTo(x, h * (.32 + k * .03) + Math.sin(x * .006 + t * .5 + k * 2) * 30); c.closePath(); c.fill(); }   // aurora
      c.fillStyle = 'rgba(255,255,255,.85)'; for(let i = 0; i < 70; i++){ const sp = 30 + (i % 7) * 9, x = ((i * 137.5 + Math.sin(t * .7 + i) * 18) % w + w) % w, y = ((t * sp + i * 53) % (h + 20)) - 10; c.fillRect(x, y, 2 + (i % 3) * .6, 2 + (i % 3) * .6); }   // snow
    }},
  {id:'volcano', name:'VOLCANO', dim:0, plat:{top:'#ff9d4a', mid:'#5a3028', under:'#2a1512'},
    paint(g, w, h){
      sky(g, w, h, [[0, '#120405'], [.5, '#4a0f0c'], [1, '#c43a10']]);
      glow(g, w * .68, h * .45, h * .55, 'rgba(255,120,40,.55)', 'rgba(255,80,20,0)');
      const vx = w * .68, vb = h * .88; g.fillStyle = '#1b0b0a'; g.beginPath(); g.moveTo(vx - w * .26, vb); g.lineTo(vx - w * .05, h * .4); g.lineTo(vx + w * .05, h * .4); g.lineTo(vx + w * .26, vb); g.closePath(); g.fill();   // the cone
      g.fillStyle = '#ff7a1a'; g.beginPath(); g.ellipse(vx, h * .4, w * .05, h * .018, 0, 0, 7); g.fill();                                                                       // crater
      g.strokeStyle = '#ff8a2a'; g.lineWidth = 3; g.lineCap = 'round'; [[-.02, .1], [.025, .12], [-.04, .2]].forEach(([dx, p]) => { g.beginPath(); g.moveTo(vx + dx * w, h * .41); g.bezierCurveTo(vx + dx * w * 2, h * (.55 + p), vx + dx * w * 3, h * (.7 + p / 2), vx + dx * w * 4.5, vb); g.stroke(); });   // lava rivers
      peaks(g, w, h, h * .9, h * .12, h * .26, 19, '#260d0b'); g.fillStyle = '#160807'; g.fillRect(0, h * .9, w, h * .1);
      const lg = g.createLinearGradient(0, h * .9, 0, h); lg.addColorStop(0, 'rgba(255,110,30,.7)'); lg.addColorStop(1, 'rgba(255,60,10,.2)'); g.fillStyle = lg; g.fillRect(0, h * .93, w, h * .07);
    },
    anim(c, w, h, t){ const vx = w * .68, pu = .6 + .4 * Math.sin(t * 2.2); glow(c, vx, h * .4, h * .12, 'rgba(255,170,60,' + (.45 * pu) + ')', 'rgba(255,100,20,0)');
      for(let i = 0; i < 40; i++){ const sp = 30 + (i % 9) * 8, x = ((vx + Math.sin(i * 12.9) * w * .3 + Math.sin(t * .8 + i) * 22) % w + w) % w, y = h - ((t * sp + i * 71) % (h * .95)); c.fillStyle = 'rgba(255,' + (140 + (i % 5) * 20) + ',50,' + (.85 - (h - y) / h * .6) + ')'; c.fillRect(x, y, 2.4, 2.4); }   // embers
      c.fillStyle = 'rgba(40,25,25,.3)'; for(let i = 0; i < 4; i++){ c.beginPath(); c.ellipse(vx + Math.sin(t * .2 + i) * 60 + i * 40, h * (.3 - i * .06) - ((t * 10 + i * 40) % 60), 60 + i * 20, 20, 0, 0, 7); c.fill(); } }},   // ash cloud
  {id:'ocean', name:'DEEP OCEAN', dim:0, plat:{top:'#9ff3f0', mid:'#2d6f95', under:'#123a56'},
    paint(g, w, h){
      sky(g, w, h, [[0, '#0b8fc4'], [.45, '#07578a'], [1, '#021c3a']]);
      const r = srng(8); g.fillStyle = 'rgba(2,20,40,.55)'; g.beginPath(); g.ellipse(w * .25, h * .3, 120, 26, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(w * .25 + 110, h * .3); g.lineTo(w * .25 + 160, h * .26); g.lineTo(w * .25 + 150, h * .34); g.closePath(); g.fill();   // a whale far away
      dune(g, w, h, h * .86, 16, .007, 2, '#0a3558'); dune(g, w, h, h * .92, 10, .011, 4, '#06243f');
      for(let i = 0; i < 26; i++){ const x = r() * w, s = 40 + r() * 90; g.strokeStyle = ['#1f8f6a', '#2fae7a', '#157a5a'][i % 3]; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, h); g.bezierCurveTo(x - 14, h - s * .4, x + 14, h - s * .7, x + (r() - .5) * 20, h - s); g.stroke(); }   // seaweed
      for(let i = 0; i < 7; i++){ const x = r() * w, y = h * (.88 + r() * .08); g.fillStyle = ['#ff6f8f', '#ffb347', '#c46bff'][i % 3]; for(let k = 0; k < 4; k++){ g.beginPath(); g.arc(x + k * 8 - 12, y - Math.abs(k - 1.5) * 4, 8 - Math.abs(k - 1.5) * 1.6, 0, 7); g.fill(); } }   // coral
    },
    anim(c, w, h, t){
      for(let k = 0; k < 6; k++){ const x0 = w * (.1 + k * .17) + Math.sin(t * .4 + k) * 30; const gr = c.createLinearGradient(0, 0, 0, h * .8); gr.addColorStop(0, 'rgba(190,255,255,.22)'); gr.addColorStop(1, 'rgba(190,255,255,0)'); c.fillStyle = gr; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 + 50, 0); c.lineTo(x0 + 190 + Math.sin(t * .5 + k) * 20, h * .8); c.lineTo(x0 + 90, h * .8); c.closePath(); c.fill(); }   // light rays
      c.fillStyle = 'rgba(210,250,255,.55)'; for(let i = 0; i < 34; i++){ const sp = 20 + (i % 7) * 7, x = (i * 97.3 + Math.sin(t * 1.3 + i) * 12) % w, y = h - ((t * sp + i * 61) % (h + 20)); c.beginPath(); c.arc(x, y, 1.5 + (i % 4), 0, 7); c.fill(); }   // bubbles
      c.fillStyle = 'rgba(3,30,55,.6)'; for(let s = 0; s < 3; s++) for(let i = 0; i < 6; i++){ const x = ((t * (26 + s * 9) + i * 22 + s * 300) % (w + 160)) - 80, y = h * (.3 + s * .17) + Math.sin(t + i + s) * 8 + (i % 3) * 8; c.beginPath(); c.ellipse(x, y, 9, 4, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - 8, y); c.lineTo(x - 15, y - 4); c.lineTo(x - 15, y + 4); c.closePath(); c.fill(); }   // fish shoals
    }},
  {id:'forest', name:'ENCHANTED FOREST', dim:0, plat:{top:'#9be37a', mid:'#3b5a3a', under:'#1d2f22'},
    paint(g, w, h){
      sky(g, w, h, [[0, '#040b1c'], [.55, '#0b2e36'], [1, '#14503f']]);
      glow(g, w * .22, h * .22, h * .3, 'rgba(210,255,230,.55)', 'rgba(150,255,200,0)'); g.fillStyle = '#e8fff2'; g.beginPath(); g.arc(w * .22, h * .22, h * .085, 0, 7); g.fill(); g.fillStyle = 'rgba(160,190,190,.35)'; g.beginPath(); g.arc(w * .22 - 12, h * .22 - 8, h * .02, 0, 7); g.arc(w * .22 + 16, h * .22 + 14, h * .014, 0, 7); g.fill();   // the moon + craters
      pines(g, w, h, h * .8, 46, 31, '#0a2a2a', .5); pines(g, w, h, h * .88, 58, 37, '#06201f', .55); pines(g, w, h, h * .97, 74, 43, '#031311', .7);
      const fg = g.createLinearGradient(0, h * .6, 0, h); fg.addColorStop(0, 'rgba(120,255,200,0)'); fg.addColorStop(1, 'rgba(120,255,200,.14)'); g.fillStyle = fg; g.fillRect(0, h * .6, w, h * .4);
    },
    anim(c, w, h, t){
      c.fillStyle = 'rgba(190,255,230,.08)'; for(let i = 0; i < 4; i++){ c.beginPath(); c.ellipse(((t * (10 + i * 4) + i * 330) % (w + 500)) - 250, h * (.62 + i * .08), 250, 22, 0, 0, 7); c.fill(); }   // drifting fog
      for(let i = 0; i < 30; i++){ const x = (i * 211.7 + Math.sin(t * .5 + i * 1.7) * 40) % w, y = h * (.35 + ((i * 37) % 55) / 100) + Math.cos(t * .6 + i) * 18, a = .35 + .6 * Math.max(0, Math.sin(t * 1.6 + i * 2.1)); glow(c, x, y, 9, 'rgba(210,255,110,' + a + ')', 'rgba(190,255,90,0)'); c.fillStyle = 'rgba(255,255,200,' + a + ')'; c.fillRect(x - 1, y - 1, 2, 2); }   // fireflies
    }}
];
const SCENE_IDS = SCENES.map(s => s.id);
const sceneOf = id => SCENES.find(s => s.id === id) || SCENES[0];
const pickScene = id => SCENE_IDS.includes(id) ? id : SCENE_IDS[Math.floor(Math.random() * SCENE_IDS.length)];   // random place for every match (a given id is kept: that is how the guest copies the host)
let SCENE_CV = null;
function drawScene(){   // screen space: the cached still layer, the moving layer, a dimming veil for bright scenes
  const S = sceneOf(G.scene), w = view.w, h = view.h, key = S.id + '|' + w + '|' + h + '|' + view.dpr;
  if(!SCENE_CV || SCENE_CV.key !== key){
    const cv2 = document.createElement('canvas'); cv2.width = Math.max(1, Math.round(w * view.dpr)); cv2.height = Math.max(1, Math.round(h * view.dpr));
    const g = cv2.getContext('2d'); g.scale(view.dpr, view.dpr); S.paint(g, w, h); SCENE_CV = {key, cv:cv2};
  }
  cx.drawImage(SCENE_CV.cv, 0, 0, w, h);
  S.anim(cx, w, h, performance.now() / 1000);
  if(S.dim){ cx.fillStyle = 'rgba(5,8,20,' + S.dim + ')'; cx.fillRect(0, 0, w, h); }
}
function drawSceneName(){   // the place name fades in at the start of every match
  const t = G.t - (G.cdZero != null ? G.cdZero : 0), a = Math.min(1, t / .5) * Math.max(0, Math.min(1, (3.2 - t) / .8));
  if(G.cd > 0 || a <= 0) return;
  const S = sceneOf(G.scene); cx.save(); cx.globalAlpha = a * .9; cx.font = '800 12px system-ui'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#fff'; cx.shadowColor = 'rgba(0,0,0,.9)'; cx.shadowBlur = 6; cx.fillText('\u25C6  ' + S.name + '  \u25C6', view.w / 2, view.h - 16); cx.restore();
}

// ================= MAPS =================
// HAND-MADE, MIRRORED maps (no random layouts). A map authors only its LEFT half; buildMap() mirrors it (x' = W - x - w, same y / w / h / type).
// A platform centred on the middle (x + w/2 = .5) is the "center column": it is its own mirror, so it must be symmetric. checkMirror() throws if a layout is not.
//   x, w = fraction of the world width W (so one layout fits 1v1, 2v2 and 3v3).   h = thickness in px.
//   y    = height as a fraction of the BASE world height (495), written as up(px) = px above the main island. The distance from the main island stays in px at every team size,
//          so a platform that needs a double jump in 1v1 still needs exactly that in 3v3 (jump physics are in px).
//   type = 'oneway' (default: jump up through it, drop down with the drop key) | 'solid' (blocks walking, head bumps and bullets) | 'crumble' (falls 1 s after someone lands, is back 4 s later)
//   main:1 = a ground island (fighters spawn on it, bots fall back to it).
const MAIN_Y = .68, BASE_H = 495, up = px => MAIN_Y - px / BASE_H;
const MAPS = [
  {id:'classic', name:'CLASSIC', desc:'wide island, two floaters per side', platforms:[
    {x:.215, y:MAIN_Y, w:.57, h:20, main:1},              // main island (centre column)
    {x:.07,  y:up(105), w:.15, h:16},                     // low outer floater (single jump)
    {x:.30,  y:up(210), w:.16, h:16}]},                   // high inner floater (double jump)
  {id:'towers', name:'TOWERS', desc:'solid pillars block bullets', platforms:[
    {x:.10,  y:MAIN_Y, w:.80, h:20, main:1},              // main island (centre column)
    {x:.21,  y:up(165), w:.04, h:165, type:'solid'},      // tall pillar: cover for ranged heroes (its foot sits on the main island)
    {x:.12,  y:up(85),  w:.09, h:14},                     // step against the pillar: the melee flank route up and over it
    {x:.43,  y:up(215), w:.14, h:14}]},                   // sky platform over the middle (centre column)
  {id:'bridge', name:'BRIDGE', desc:'thin bridge, high ends, deadly pit', platforms:[
    {x:.06,  y:MAIN_Y, w:.39, h:10, main:1},              // thin bridge half (the pit is the gap between the two halves)
    {x:.03,  y:up(175), w:.14, h:14},                     // high platform at the end
    {x:.24,  y:up(90),  w:.10, h:14}]},                   // step up to the high platform
  {id:'arena', name:'ARENA', desc:'flat island, stacked centre', platforms:[
    {x:.10,  y:MAIN_Y, w:.80, h:20, main:1},              // wide flat island (centre column)
    {x:.38,  y:up(80),  w:.24, h:10},                     // three thin platforms stacked in the middle (centre column)
    {x:.41,  y:up(160), w:.18, h:10},
    {x:.44,  y:up(240), w:.12, h:10}]}
];
const MAP_IDS = MAPS.map(m => m.id);
const isCenterP = p => Math.abs(p.x + p.w / 2 - .5) < 1e-9;
function layout(id){   // the authored left half + its mirror, in fractions (map previews use this)
  const m = MAPS.find(q => q.id === id); if(!m) throw new Error('unknown map ' + id);
  const out = [];
  m.platforms.forEach(p => {
    if(!isCenterP(p) && p.x + p.w > .5 + 1e-9) throw new Error('MAP "' + id + '": the authored platform at x=' + p.x + ' is not in the LEFT half');
    out.push({...p});
    if(!isCenterP(p)) out.push({...p, x:1 - p.x - p.w});
  });
  return out.sort((a, b) => (b.main || 0) - (a.main || 0));   // main island(s) first
}
function buildMap(id){   // the platform list G.P for the current world size (W, H): hand-made left half + exact mirror, in px
  const m = MAPS.find(q => q.id === id); if(!m) throw new Error('unknown map ' + id);
  const my = Math.round(H * MAIN_Y), P = [];
  m.platforms.forEach(p => {
    if(!isCenterP(p) && p.x + p.w > .5 + 1e-9) throw new Error('MAP "' + id + '" is not mirror-symmetric: the platform at x=' + p.x + ' crosses the middle without being centred (author the LEFT half only)');
    const w = Math.round(p.w * W), y = my + Math.round((p.y - MAIN_Y) * BASE_H), mk = q => { const o = {x:q.x, y, w, h:p.h, type:p.type || 'oneway'}; if(p.main) o.main = 1; return o; };
    if(isCenterP(p)){ P.push(mk({x:(W - w) / 2})); return; }   // centre column: exactly centred
    const x = Math.round(p.x * W); P.push(mk({x})); P.push(mk({x:W - x - w}));   // mirror made from the ROUNDED numbers, so it is exact to the pixel
  });
  P.sort((a, b) => (b.main || 0) - (a.main || 0));
  checkMirror(P, id);
  return P;
}
function checkMirror(P, id){   // DEV CHECK: throws if the layout is not perfectly mirror-symmetric (also run for every map and team size on load)
  const key = p => [p.x, p.y, p.w, p.h, p.type || 'oneway', p.main ? 1 : 0].join('|');
  const left = P.map(key).sort().join(';'), right = P.map(p => key({...p, x:W - p.x - p.w})).sort().join(';');
  if(left !== right) throw new Error('MAP "' + id + '" is not mirror-symmetric (W=' + W + ')');
}
function checkMaps(){   // every map, every team size: symmetric, main island under every spawn, nothing spawns inside a solid
  [1, 2, 3].forEach(n => {
    setWorld(n);
    MAPS.forEach(m => {
      const P = buildMap(m.id);
      for(let s = 0; s < n; s++) for(const side of [-1, 1]){
        const x = W / 2 + side * SLOT_X[s] * (W / 880);
        if(!P.some(p => p.main && x - 15 > p.x && x + 15 < p.x + p.w)) throw new Error('MAP "' + m.id + '": spawn slot ' + s + ' (x=' + Math.round(x) + ', ' + n + 'v' + n + ') is not on a main island');
        if(P.some(p => p.type === 'solid' && x + 15 > p.x && x - 15 < p.x + p.w)) throw new Error('MAP "' + m.id + '": spawn slot ' + s + ' is inside a solid');
      }
    });
  });
  setWorld(1);
}
const pickMap = id => MAP_IDS.includes(id) ? id : id === 'random' ? MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)] : MAP_IDS[0];   // RANDOM = one of the hand-made maps, never a random layout
function mapThumb(cv, id){   // small preview of a layout (menu map picker)
  const w = cv.width = 132, h = cv.height = 74, c = cv.getContext('2d');
  c.clearRect(0, 0, w, h);
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#10173a'); g.addColorStop(1, '#1b1033'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  if(id === 'random'){ c.fillStyle = 'rgba(255,255,255,.75)'; c.font = '700 34px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', w / 2, h / 2 + 2); return; }
  layout(id).forEach(p => {
    const x = p.x * w, pw = p.w * w, y = p.y * h, ph = Math.max(2, p.h / BASE_H * h);
    c.fillStyle = p.type === 'solid' ? '#6f7aa8' : p.type === 'crumble' ? '#8a6a4a' : p.main ? '#4a5a94' : '#39447a'; c.fillRect(x, y, pw, ph);
    c.fillStyle = p.type === 'solid' ? '#c7d2ff' : '#7fd0ff'; c.fillRect(x, y, pw, Math.max(1, h * .012));
  });
}

function mkF(c, idx, team = idx ? 1 : 0){   // idx = index in G.f (unique), team 0 = your side, team 1 = the other side
  const K = Characters.skillsOf(c.id);   // K.skills = [skill I, skill II], K.ultimate, K.passive (see characters/titan/skills.js)
  return {c, idx, K, A:K.basic,
    sk:K.skills.map(d => ({cd:Array(d.charges || 1).fill(0)})),   // skill cooldowns: one timer per charge (each charge recharges on its own)
    uc:0, pn:0, pt:0, bar:0, dk:null, sx:null, sxLast:-1, fwq:false, fw:null, alt:null, altCd:0, altLock:false, rte:null, tfx:null, mag:0, rl:0, rush:null, wr:null, skq:null, hk:null, slaughter:null, shd:null, shadows:[], veil:0, onsl:null, fr:0, hLast:0, dv:0, dvKey:null, atkTok:0, tA:null, tAtk:0, sing:null, uent:null, afterimg:null, slam:null, kdT:0, kdDur:0, slowVoidT:0, capturedBy:null, mk:0, bl:0, blDps:0, bt:0, snipe:null, ons:null, ov:null, ovCd:0, ovLock:false, sil:0, shk:null, shGone:false, snCd:0, snLock:false, wg:0, wgRdy:false, wgKey:0, gale:null, glCd:0, glLock:false, lob:null, mo:0, moT:0, mbT:0, ns:null, ge:null, fc:null, fl:null, rec:0, fs:0, fsRdy:false, fsKey:0, fsGain:0, frz:0, rootT:0, lowG:0, ice:null, skeletons:[], descent:null, dkUntil:0, damnedDone:false,                   // uc = ultimate cooldown, pn = passive hit count, pt = passive time left, bar = barrier HP, rush = charge in progress
    team, dead:false, tgt:null, cs:0, cmb:{n:0, t:0}, comboT:0, aqB:0, _sb:null, _cf:false, _sw:0, _lv:false, w:30, h:52, x:0, y:0, vx:0, vy:0, face: team ? -1 : 1, hp:c.hp, max:c.hp, stocks:3,
    jumps:2, gr:false, atk:0, atkCd:0, hitDone:true, stun:0, inv:0, drop:0, flash:0,
    jq:false, dq:false, aq:false, in:{l:0, r:0}, aiT:0, pl:idx === 0};   // pl = a human steers it (you, or the remote player online)
}
const SLOT_X = [130, 190, 70];   // spawn distance from the center for the 1st / 2nd / 3rd fighter of a team (mirrored for the other team)
function spawnX(f){ const s = G.f.filter(q => q.team === f.team && q.idx < f.idx).length; return W/2 + (f.team ? 1 : -1) * (G.flip ? -1 : 1) * SLOT_X[s] * (W / 880); }   // G.flip = online: this match team 0 spawns on the RIGHT
function place(f){ const s = G.f.filter(q => q.team === f.team && q.idx < f.idx).length; f.x = spawnX(f); f.tslot = s; const mp = G.P.find(p => p.main && f.x > p.x && f.x < p.x + p.w) || G.P[0]; f.y = mp.y; f.vx = f.vy = 0; f.gr = true; f.jumps = 2; f.face = f.x < W/2 ? 1 : -1; }   // (stands on the main island under his spawn spot, faces the middle)

// TEAMS: G.f = [you, ...your bot allies, the opponent, ...its bot allies]. team 0 = your side, team 1 = the other side. idx = index in G.f.
// foeOf(f) = the enemy f is currently fighting (the nearest living one; locked/captured targets are kept). Skills, bots, art.js all take it as `o`.
const foesOf = f => G.f.filter(q => q.team !== f.team && !q.dead);
function foeOf(f){
  const lk = (f.onsl && f.onsl.target) || (f.slaughter && f.slaughter.target) || (f.shd && f.shd.o) || (f.uent && f.uent.target) || (f.sc && f.sc.target) || G.f.find(q => q.capturedBy === f.idx && !q.dead);
  if(lk && !lk.dead && lk.team !== f.team) return lk;   // mid-skill: stay on the same victim
  let best = null, bd = 1e9;
  for(const q of G.f){ if(q.team === f.team || q.dead) continue; const d = Math.hypot(q.x - f.x, q.y - f.y); if(d < bd){ bd = d; best = q; } }
  if(!best) return G.f.find(q => q.team !== f.team) || null;
  const c = f.tgt;
  if(c && !c.dead && c.team !== f.team && c !== best && Math.hypot(c.x - f.x, c.y - f.y) < bd + 90) return c;   // keep the old target unless another is clearly closer
  return f.tgt = best;
}
const CD_SEC = 3;   // online: 3-2-1 before the fight (the host freezes the simulation, see loop)
function startMatch(cfg){
  setWorld(cfg.size || 1);
  const mapId = pickMap(cfg.map);   // the hand-made map for this match (RANDOM picks one of them; online the HOST picked it and sent the id)
  G = {cfg, mode:cfg.mode, mapId, scene:pickScene(cfg.scene), flip:!!cfg.flip, cd:cfg.net ? CD_SEC : 0, P:buildMap(mapId), t:0, me:cfg.me || 0, net:cfg.net || null, paused:false, last:performance.now(), over:null, parts:[], pops:[], rings:[], waves:[], slaughterFx:[], puddles:[], iceZ:[], errZ:[], lava:[], lw:[], gey:[], lg:[], sov:null, cuts:[], shake:0,
       stars:Array.from({length:50}, () => ({x:Math.random()*W, y:Math.random()*H, r:Math.random()*1.6+.4}))};
  const n = cfg.size || 1, mates = cfg.allies || [], foes = cfg.foes || [];
  G.f = [mkF(cfg.player, 0, 0)];
  for(let i = 0; i < n - 1; i++) G.f.push(mkF(mates[i], G.f.length, 0));
  G.f.push(mkF(cfg.enemy, G.f.length, 1));
  for(let i = 0; i < n - 1; i++) G.f.push(mkF(foes[i], G.f.length, 1));
  G.f.forEach(place); juiceReset();
  G._vm = G.net ? (G.f[G.me].team === 0 ? !!G.flip : !G.flip) : false;   // MIRRORED VIEW: online, whoever spawned on the right sees the world flipped, so YOU are always on the left of your own screen (view only)
  if(G.net) G.f.forEach(f => f.pl = true);   // online: every seat is a human; on the host Net.hostStart marks each live guest's fighter as remote (driven by the network, not by think()) and an empty seat as a bot
  Ctl.reset(); Ctl.on = true;
  Ctl.skAim = [0, 1, 2].map(i => !!(slotDef(G.f[G.me], i) || {}).aim);   // which of my skill buttons are drag-to-aim
  $('#endBox').classList.add('hide'); $('#pauseWrap').classList.add('hide'); closeInfo(true);
  $('#restartBtn').classList.toggle('hide', !!G.net); $('#pSelBtn').classList.toggle('hide', !!G.net);   // no restart / fighter swap mid-match online
  $('#pauseWrap h2').textContent = G.net ? 'MENU' : 'PAUSED'; $('#pauseBtn').innerHTML = G.net ? '&#10005; MENU' : '&#10074;&#10074; PAUSE';
  $('#againBtn').disabled = G.net === 'guest'; $('#againBtn').textContent = G.net === 'guest' ? 'WAITING FOR HOST...' : 'REMATCH';
  if(G.net === 'host') Net.hostStart(G); else if(G.net === 'guest') Net.guestStart(G);
  show('game'); fit();
  cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
}
function stopGame(){ hideIceFrame(); closeInfo(true); cancelAnimationFrame(raf); G = null; $('#pauseWrap').classList.add('hide'); Ctl.on = false; Ctl.reset(); }

// PASSIVE False Existence (skills.js passive:{kind:'falseExistence', cd}): the first enemy hit (basic OR skill) lands on an illusion: Noctis takes no damage, the WHOLE attack is negated
// (every hit of that one skill), he reappears at a random spot on a random platform, then the passive is on cooldown (`cd` s, f.fe). Bleed / puddles / aura ticks are not hits.
function falseExistence(o, src, f){
  const P = o.K.passive, key = (src.slaughter && src.slaughter.target === o) ? src.slaughter : f.A;
  if(o.feKey === key && G.t < o.feT) return true;                // the rest of the SAME attack (extra beats / projectiles) keeps missing
  if(P.chance != null){                                          // ERROR CORRECTION (Errata, passive kind 'errorCorrection'): a % chance per ATTACK, rolled ONCE for all the hits of that attack
    if(o.feNoKey === key && G.t < o.feNoT) return false;         // this attack already failed its roll
    if(Math.random() >= P.chance){ o.feNoKey = key; o.feNoT = G.t + 1; return false; }
  }
  if(o.fe > 0) return false;                                     // on cooldown: a normal hit (Error Correction has cd 0)
  o.fe = P.cd || 0; o.feKey = key; o.feT = G.t + 1;
  const ox = o.x, oy = o.y, mid = o.h / 2;
  const burst = (x, y, n) => { G.rings.push({x, y:y - mid, life:.25}); for(let i = 0; i < n; i++) G.parts.push({x:x + (Math.random() - .5) * 18, y:y - mid + (Math.random() - .5) * 30, vx:(Math.random() - .5) * 460, vy:(Math.random() - .6) * 420, life:.5, col:(P.cols || ['#5c6bff', '#0b0c10', '#c9d0ff'])[i % 3]}); };
  burst(ox, oy, 26);                                             // the illusion shatters
  G.pops.push({x:ox, y:oy - o.h - 6, txt:P.popTxt || 'ILLUSION', life:.8});
  if(src.slaughter && src.slaughter.target === o){ src.slaughter = null; src.atk = 0; src.A = src.base || src.K.basic; src.atkCd = Math.max(src.atkCd, .25); }   // the execution loses its victim
  o.capturedBy = null; o.capRot = 0;
  if(src.onsl && src.onsl.target === o) endOnslaught(src, true);
  if(src.uent && src.uent.target === o) endCaress(src);                  // Abyssal Caress grabbed an illusion
  o.slam = null; o.kdT = 0;   // Phantom Onslaught hit an illusion: the execution loses its victim
  if(src.shd && src.shd.o === o) endShadowHook(src);               // Shadow Hook hit an illusion
  if(src.hk) src.hk = null;                                      // a meat hook does not drag him from his new spot
  let nx = ox, ny = oy;
  for(let t = 0; t < 12; t++){                                   // random platform (wider = likelier), random spot on it, not on top of the attacker
    let r = Math.random() * G.P.reduce((a, p) => a + p.w, 0), pl = G.P[0];
    for(const p of G.P){ if((r -= p.w) <= 0){ pl = p; break; } }
    nx = pl.x + 14 + Math.random() * (pl.w - 28); ny = pl.y;
    if(Math.hypot(nx - src.x, ny - src.y) > 90) break;
  }
  o.x = nx; o.y = ny; o.vx = o.vy = 0; o.gr = true; o.jumps = 2; o.flash = .1;
  o.atk = 0; o.comboT = 0; o.charging = false; o.chg = 0; o.rush = null; o.skq = null; o.hk = null; o.shd = null; o.inv = .35;
  burst(nx, ny, 18);                                             // he steps out of the dark
  return true;
}
// NOCTIS identity (passive.backstab = {back, ambush}): a hit from BEHIND the target = +back damage; a hit out of the VEIL (f.veil > 0, stealth) = +ambush and the veil breaks.
// A.sure = counts as from behind (Shadow Hook stab, the final cuts). A.noAmbush = never uses the veil (the Shadow Double's own cuts). The pop shows once per attack.
function veilAlpha(f){ const me = G.f[G.me], a = me && me.team === f.team ? .5 : .12; return f.veil < .45 && Math.sin(G.t * 45) > 0 ? Math.max(a, .8) : a; }
function backstabMult(s0, o, A, B){
  const behind = !!A.sure || (s0.x - o.x) * (o.face || 1) < 0, amb = s0.veil > 0 && !A.noAmbush;
  if(!behind && !amb) return 1;
  let m = 1; if(behind) m *= 1 + (B.back || 0); if(amb){ m *= 1 + (B.ambush || 0); s0.veil = 0; }
  if(s0._bsKey !== A){ s0._bsKey = A;
    G.pops.push({x:o.x, y:o.y - o.h - 30, txt:amb ? (behind ? 'AMBUSH BACKSTAB' : 'AMBUSH') : 'BACKSTAB', life:.7});
    for(let i = 0; i < 8; i++) G.parts.push({x:o.x, y:o.y - o.h * .5, vx:(Math.random() - .5) * 340, vy:(Math.random() - .8) * 260, life:.35, col:i % 2 ? '#9b1c27' : '#c9d0ff'});
  }
  return m;
}
const armOf = o => o.c.arm - (o.arE > 0 ? o.arAmt : 0) - (o.dread ? o.dread.arm : 0) + (isMolten(o) ? o.K.passive.arm : 0) - (o.pcoat && o.pcoat.col === 2 ? o.c.arm * (o.pcoat.D.armor || 0) : 0);   // Miette YELLOW paint: -armor %;   // Foundry: MOLTEN = +armor   // armor, minus the Heaven's Verdict debuff (can go negative = takes MORE damage)
let LASTDMG = 0;   // damage of the hit that just landed (Fulminar's Static Charge bonus reads it)
const KB = {x:450, y:-340, stun:.26};
// ---- COMBO COUNTER: f.cmb = {n, t} = hits this fighter has landed in a row, t = time left before it resets. Plain fighter data (no "_"), so the online snapshot carries it to the guests, who only draw it (drawCombo).
// Counted in ONE place: comboHit(), called by hurt() for every landed hit (basic, skill, projectile, prop...) and by each damage-over-time tick. Per ATTACKER, so teammates never merge. It resets in comboBreak() (a hit that interrupts, KO) and in stepF (timer out, stunned / frozen / grabbed).
const COMBO = {t:1.5, dot:.5, min:2, fade:.35};   // t = reset timer (s), refreshed on every hit | dot = a damage-over-time source adds 1 hit per this many s | min = the count is shown from this many hits | fade = fade-out time (s)
function comboBreak(f){ if(f && f.cmb){ f.cmb.n = 0; f.cmb.t = 0; } }
function comboHit(src, o, tick){   // src landed a hit on o (tick = a damage-over-time tick: throttled to 1 per COMBO.dot s)
  const c = src && src.cmb; if(!c || src === o || src.dead || G.over || (o && o.team === src.team)) return;
  if(tick){ if(G.t - (c._d ?? -9) < COMBO.dot) return; c._d = G.t; }
  if(c._g === G.t){ c.t = COMBO.t; return; }   // the same swing / blast hitting two foes in one frame counts once
  c._g = G.t; c.n++; c.t = COMBO.t;            // (_d / _g: host-only, not sent)
}
// ---- CHAINING (phase 2) + SCALING / FINISHER (phase 3). Defaults live HERE; a hero may override any key with  chain:{...}  in its skills.js (see characters/README.md). Host-only state (_sb, _cf, _sw, _lv), guests never need it.
//   SKILL BUFFER   a skill pressed while he is busy (swing / skill recovery) is queued `buf` s and fires the moment he can act (castSkill -> 'busy' -> _sb).
//   HIT-CONFIRM    a basic hit that LANDS lets the rest of that swing be cancelled into a skill (`cancel`). A swing that missed must finish first, unless `whiffCancel` (old behaviour: a skill cancels any swing).
//   SKILL -> BASIC after a skill HITS, the basic string it interrupted stays alive `link` s (the next basic is the next step, not step 1). The counter (f.cmb) never cares: it only ends by timer / being hit.
//   SCALING        hit number N of a combo does x(1 - scaleStep x (N - scaleFree)), never below scaleMin. Knockback / hit-stop / shake are NOT touched.
//   FINISHER       small bonus: the LAST step of a basic string = +finBasic; a skill at combo >= finSkillAt = +finSkillStep per hit above that, capped at finCap.
const CHAIN = {buf:.2, cancel:true, whiffCancel:false, link:.9, scaleFree:3, scaleStep:.03, scaleMin:.6, finBasic:.1, finSkillAt:5, finSkillStep:.04, finCap:.2};
const chainOf = f => f.K && f.K.chain ? {...CHAIN, ...f.K.chain} : CHAIN;
const heldStance = f => !!(f.aegis || f.roller || f.pb || f.vomit || f.rit || f.fn || f.bf || f.snipe || f.gale || f.bst || f.sc);   // held-key stances keep the old rule (they flag f.atk all the time)
function skCanAct(f){   // can a skill start right now?
  if(!(f.atk > 0) || !f.A || heldStance(f)) return true;
  const C = chainOf(f);
  if(C.whiffCancel) return true;
  return !f.A.skill && !!C.cancel && !!f._cf;   // a basic swing that already hit = cancellable; a skill's own animation always finishes
}
function skReady(f, i){ return i < 2 ? (f.fc ? !f.fc.used[i] : f.sk[i].cd.some(c => c <= 0)) : f.uc <= 0; }
function skQueue(f, q){ if(q && skReady(f, q.i)) f._sb = {...q, t:chainOf(f).buf}; }   // only a skill that is off cooldown is worth queuing
function skBuf(f){ skQueue(f, f.skq); f.skq = null; }                                    // own-movement states that drop the press: queue it instead
function comboMult(src, A){   // damage x for the hit src is landing now (phase 3)
  const c = src.cmb; if(!c) return null;
  const C = chainOf(src), n = c._g === G.t ? c.n : c.n + 1;
  let b = 0;
  if(A.skill){ if(n >= C.finSkillAt) b = Math.min(C.finCap, C.finSkillStep * (n - C.finSkillAt + 1)); }
  else if(src.base && src.base.combo && src.base.combo.length > 1 && A.step === src.base.combo.length - 1) b = C.finBasic;
  return {m:Math.max(C.scaleMin, 1 - C.scaleStep * Math.max(0, n - C.scaleFree)) * (1 + b), b};
}   // knockback tuning (horizontal speed, upward speed, stun seconds)
function hurt(o, f){
  const s0 = f.src || (f.K ? f : null);
  if(o.aegis && o.aegis.on && s0 !== o && f.face === -o.face){ blockHit(o, f); return; }   // AEGIS STANCE planted: a blow coming from the front is blocked (nothing lands: no damage, no knockback, no stun)
  if(s0 && o.K.passive && (o.K.passive.kind === 'falseExistence' || o.K.passive.kind === 'errorCorrection') && falseExistence(o, s0, f)) return;   // hit an illusion: no damage, no knockback, nothing lands
  if(G.th && !f.A.noBloom) bloomHit(o);
  let dmg = f.A.fixed != null ? f.A.fixed * (s0 && s0.mbT > 0 && s0.K.passive && s0.K.passive.kind === 'momentum' ? 1 + s0.K.passive.atk : 1) : (10 + f.c.hp / 40) * 2.2 * (1 - armOf(o) / 50) * f.A.dmg * (f.A.bleedBonus && o.bl > 0 ? f.A.bleedBonus : 1), shown = Math.round(dmg);   // A.fixed = a flat number (Final Curtain beast): no armor, but the Show Must Go On buff still counts   // bleedBonus = extra damage vs a bleeding (Wounded) enemy
  if(s0 && s0 !== o && s0.K.passive && s0.K.passive.kind === 'execute'){ const xb = executeBonus(o, s0.K.passive); if(xb > 0){ dmg *= 1 + xb; shown = Math.round(dmg); if(xb >= .1) for(let i = 0; i < 5; i++) G.parts.push({x:o.x + (Math.random() - .5) * 18, y:o.y - Math.random() * o.h, vx:(Math.random() - .5) * 200, vy:-60 - Math.random() * 120, life:.4, col:'#c0102a'}); } }   // DEATH'S EMBRACE (Nethros): more damage the lower the enemy HP is (every damage source goes through hurt)
  if(o.mbT > 0 && o.K.passive && o.K.passive.kind === 'momentum'){ dmg *= 1 - o.K.passive.def; shown = Math.round(dmg); }   // Performance buff: takes less damage
  if(s0 && s0 !== o && s0.fa){ dmg *= 1 + s0.fa.atk; shown = Math.round(dmg); }                                   // Foundry: FORGE ARMOR = his hits hit harder
  if(o.fa || o.eru){ dmg *= 1 - Math.max(o.fa ? o.fa.dr : 0, o.eru ? o.eru.dr : 0); shown = Math.round(dmg); }   // Foundry: FORGE ARMOR / MOLTEN ERUPTION = damage reduction
  if(s0 && s0 !== o && s0.team !== o.team && f.A.fixed == null){ const cm = comboMult(s0, f.A); if(cm && cm.m !== 1){ dmg *= cm.m; shown = Math.round(dmg); if(cm.b > 0){ G.pops.push({x:o.x, y:o.y - o.h - 40, txt:'FINISH', life:.6}); for(let i = 0; i < 6; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:(Math.random() - .5) * 320, vy:-Math.random() * 260, life:.35, col:'#ffffff'}); } } }   // COMBO SCALING + FINISHER (see CHAIN): damage only
  if(s0 && s0 !== o && s0.team !== o.team && f.A.fixed == null && s0.K.passive && s0.K.passive.backstab){ const bm = backstabMult(s0, o, f.A, s0.K.passive.backstab); if(bm !== 1){ dmg *= bm; shown = Math.round(dmg); } }   // Noctis: BACKSTAB / AMBUSH
  if(o.bar > 0){ const ab = Math.min(o.bar, dmg); o.bar -= ab; dmg -= ab; shown = dmg > 0 ? Math.round(dmg) : 'BLOCK'; }   // barrier soaks damage first
  o.hp -= dmg; if(dmg > 0 && o.veil > 0) o.veil = 0;   // a hit breaks the veil
  if(o.K.passive && o.K.passive.kind === 'heat') foundryHeat(o, o.K.passive.hit);                                  // Foundry: every hit he takes heats him
  if(dmg > 0 && s0 && s0 !== o && o.K.passive && o.K.passive.kind === 'retribution') retributionGain(o, s0, f.A);   // Paladin took damage: +1 Divine Charge (once per attack)
  G.pops.push({x:o.x + (Math.random() - .5) * 16, y:o.y - o.h - 6, txt:shown, life:.8});   // floating damage number
  G.rings.push({x:o.x, y:o.y - o.h / 2, life:.25}); G.shake = f.A.noShake ? 0 : .12 * (f.A.shake || 1); G.hs = f.A.noHitstop ? 0 : (f.A.hitstop || 0);                                    // hit ring + screen shake
  if(f.A.soft || (o.flurry && o.flurry.armor) || o.fa || o.eru || o.ons || (o.gt && o.gt.arm)){ o.inv = .15; o.flash = .12; }    // Titan's punch barrage / Foundry's Forge Armor + Molten Eruption (armor): he takes the damage but is NOT knocked back, stunned or interrupted
  else{
  o.vx = f.face * KB.x * (f.A.kbx ?? 1); o.vy = KB.y * (f.A.kby ?? 1);   // fixed knockback: same power every hit
  o.stun = KB.stun * (f.A.stunx || 1); o.inv = .15; o.flash = .12; o.gr = false; o.atk = 0; o.comboT = 0; o.charging = false; o.chg = 0; o.rush = null; o.skq = null; o._sb = null; o.hk = null; if(o.shd) endShadowHook(o);
    comboBreak(o);   // a hit that interrupts ends his own combo (armored hits above do not interrupt)
  }
  for(let i = 0; i < 9; i++) G.parts.push({x:o.x, y:o.y - o.h/2, vx:(Math.random()-.5)*500 + f.face*200, vy:(Math.random()-.8)*400, life:.4, col:f.c.color});
  LASTDMG = dmg;
  const src = f.src || (f.K ? f : null); if(src) comboHit(src, o); if(src) onLanded(src, o, f.A);
  if(src && src !== o && src.team !== o.team){   // CHAIN: what this hit unlocks for the attacker
    if(!f.A.skill){ if(src.atk > 0 && src.A && !src.A.skill && (f.src ? f.A.sw === src._sw : true)) src._cf = true; }   // a basic hit of his CURRENT swing landed: hit-confirm cancel is open
    else if(src._lv) src.comboT = Math.max(src.comboT, chainOf(src).link + Math.max(0, src.atk));                          // a skill hit: the basic string it interrupted continues
  }   // passives react to every landed hit (see onLanded)
  if(o.hp <= 0) ko(o);
}
// ---- DREAD RITUAL (Nethros held key): HOLD ATK for hold.after s = it ACTIVATES (you can let go after that). hold:{kind:'ritual', after, cast, dur, speed, radius, r0, fearEvery, fearChance, fearDur, armMax, armRamp, leaveGrace, cd, cancelCd} in skills.js ----
// f.rit = {t, d, r (aura radius now), k (0..1 how far it has grown), a (0..1 smoke strength, fades in / out), cast (true while he is still casting)}.
// CAST (d.cast s): he floats slowly (d.speed x), cannot attack, the smoke aura grows from d.r0 to d.radius. A hit / stun during the cast stops it.
// After the cast the aura STAYS on him until d.dur s have passed since the start (he moves and fights normally, a hit does not remove it). Then it fades and d.cd starts.
// Enemies inside the aura: FEAR is only a CHANCE: every d.fearEvery s inside, d.fearChance to get scared = they walk away from him for d.fearDur s (e.fear > 0, e.fearDir), then they act normally again even if still inside.
// + ARMOR DOWN that grows with time inside (e.dread.arm, up to d.armMax after d.armRamp s); it resets when they leave (or the aura ends).
// The smoke does not go under the floor: while he stands on a platform only enemies at his level or above him are inside the aura (art.js clips the smoke at his feet the same way).
function ritualEnd(f, natural){
  const d = f.K && f.K.hold;
  f.rit = null; foesOf(f).forEach(e => { e.fear = 0; e.dread = null; });
  if(d && d.kind === 'ritual') f.ritCd = natural ? (d.cd || 0) : (d.cancelCd || 0);
  if(f.A && f.A.skill === 'ritual'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .25); }
}
function ritualStep(f, dt){
  const d = f.K.hold, R = f.rit;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  if(!f.in.held) f.ritLock = false;                                  // a new hold is needed to start it again
  if(f.ritCd > 0) f.ritCd -= dt;
  if(R){
    if(f.stun > 0 && R.cast || f.capturedBy != null || f.onsl || f.slaughter || f.frz > 0 || (R.cast && (!f.A || f.A.skill !== 'ritual'))){ ritualEnd(f, false); return; }   // hit / caught while casting = the ritual stops. Once the cast is done, the aura stays.
    R.t += dt;
    if(R.cast && R.t >= d.cast){ R.cast = false; f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .2); if(d.summon) spawnDamned(f, d); }   // RISE OF THE DAMNED: the cast is over, the undead climb out of the smoke   // cast finished: he is free again, the aura stays
    if(R.t >= d.dur){ ritualEnd(f, true); return; }                  // 5 s are over
    R.k = smooth(clampN(R.t / d.cast, 0, 1)); R.r = d.r0 + (d.radius - d.r0) * R.k;
    R.a = Math.min(1, R.t / .35, (d.dur - R.t) / .8);                // smoke fades in at the start and out at the end
    if(R.cast){ f.atk = f.A.time; f.atkCd = Math.max(f.atkCd, .25); }
    const cxp = f.x, cyp = f.y - f.h / 2, gr = d.leaveGrace || .12;
    foesOf(f).forEach(e => {
      const inside = !e.dead && e.inv <= .2 && e.capturedBy == null && Math.hypot(e.x - cxp, (e.y - e.h / 2) - cyp) <= R.r && !(f.gr && e.y - e.h / 2 > f.y + 4);   // standing on a platform: nothing "under" the platform counts
      if(inside){
        const S = e.dread || (e.dread = {t:0, arm:0, out:0, roll:d.fearEvery * Math.random()}); S.t += dt; S.out = 0; S.arm = d.armMax * Math.min(1, S.t / d.armRamp);   // armor goes down the longer they stay
        S.roll -= dt;
        if(S.roll <= 0){ S.roll = d.fearEvery;                                                      // a fear roll: only a chance, and never while they are already scared
          if(!(e.fear > 0) && Math.random() < d.fearChance){ e.fear = d.fearDur; e.fearDir = Math.sign(e.x - f.x) || 1; G.pops.push({x:e.x, y:e.y - e.h - 22, txt:'FEAR', life:.7}); }
        }
      }else if(e.dread){ e.dread.out += dt; if(e.dread.out > gr) e.dread = null; }               // left the aura: armor is back
    });
    return;
  }
  if(f.in.held && !f.ritLock && !(f.ritCd > 0) && f.heldT >= d.after && f.gr && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:d.cast + 1, cd:.25, root:false, noSlash:true, step:0}));
    f.rit = {t:0, d, r:d.r0, k:0, a:0, cast:true}; f.ritLock = true; f.comboT = 0; f.aqB = 0; f.charging = false; f.chg = 0;
    G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25});
  }
}
// DEATH'S EMBRACE (Nethros passive): bonus damage vs the enemy's CURRENT HP share. skills.js passive.curve = [[hp share, bonus], ...] from full HP down to low HP; between two points it is a straight line;
// at or below the last point = that last bonus; full HP = 0. passive.cap = the highest bonus allowed. Each enemy is looked at on its own (o.hp / o.max).
function executeBonus(o, P){
  const r = clampN(o.hp / o.max, 0, 1), C = P.curve; if(!C || !C.length) return 0;
  if(r >= C[0][0]) return C[0][1];
  for(let i = 1; i < C.length; i++){ if(r >= C[i][0]){ const a = C[i - 1], b = C[i]; return Math.min(P.cap, a[1] + (b[1] - a[1]) * (a[0] - r) / (a[0] - b[0])); } }
  return Math.min(P.cap, C[C.length - 1][1]);
}
function ko(f){
  if(G.over || f.dead) return;
  if(G.sov && G.sov.src === f) endSysOv();   // Errata is KO'd: the override ends right away
  if(f.rit) ritualEnd(f); f.fear = 0; f.dread = null;
  f.pq = null; f.cf = null; f.bn = null; f.tb = null; f.tbNoBounce = false; f.shk = null; f.shGone = false; f.mp = null; f.paint = null; f.trail = []; f.pb = null; f.pbCd = 0; f.pbLock = false; f.pbt = null; f.pbImm = 0; if(f.roller) rollerEnd(f); f.lag = null; f.buf = 0; f.rw = null; if(f.pk) packetEnd(f, 0); if(f.ov) nsEnd(f, 0); f.sil = 0; f.ovCd = 0; f.dk = null; f.sx = null; f.fwq = false; f.fw = null; f.alt = null; f.altCd = 0; f.altLock = false; f.zh = null; f.rte = null; f.tfx = null;   // Errata: lag stacks, rewind mark and packet stream are wiped   // Miette: stacks gone, her paint trail is wiped
  if(G.gs && G.gs.src === f) G.gs = null;
  if(f.fc) fcRestore(f);   // Final Curtain: give him his own body and HP back before the reset
  // If either fighter is KO'd during a capture, release the other fighter and cancel the execution cleanly.
  G.f.forEach(q => {
    if(q.slaughter && q.slaughter.target === f){ q.slaughter = null; q.atk = 0; q.A = q.base || q.K.basic; }
    if(q.capturedBy === f.idx) q.capturedBy = null;
    if(q.onsl && q.onsl.target === f){ q.onsl = null; q.atk = 0; q.A = q.base || q.K.basic; }
    if(q.shd && q.shd.o === f) endShadowHook(q);
    if(q.slam && q.slam.src === f) q.slam = null;
    if(q.sc && q.sc.target === f) q.sc.target = null;
    if(q.uent && q.uent.target === f) endCaress(q);
  });
  if(G.mode === 'ai' || G.mode === 'pvp'){
    f.stocks--;
    if(f.stocks <= 0){
      f.dead = true;                                                       // out of the match (the reset below clears everything, then it is parked off-screen)
      const alive = G.f.filter(q => !q.dead), t0 = alive.some(q => q.team === 0), t1 = alive.some(q => q.team === 1);
      if(!(t0 && t1)){                                                     // a whole team is out = match over
        G.over = alive[0] || f;
        showEnd();
      }
    }
  }
  comboBreak(f); f._sb = null; f._cf = false; f._lv = false; f.mag = 0; f.rl = 0; f.hp = f.max; f.x = groundAt(W/2, -9999) != null ? W/2 : spawnX(f); f.y = -40; f.rsT = G.t; f.nav = null; f.atv = null; f.vx = f.vy = 0; f.jumps = 2; f.inv = 1.6; f.stun = 0; f.atk = 0; f.gr = false; f.rush = null; f.wr = null; f.dk = null; f.sx = null; f.sxLast = -1; f.fwq = false; f.fw = null; f.alt = null; f.altCd = 0; f.altLock = false; f.rte = null; f.tfx = null; f.bar = 0; f.pt = 0; f.pn = 0; f.hk = null; f.goo = null; f.gooE = null; f.slaughter = null; f.capturedBy = null; f.mk = 0; f.bl = 0; f.stench = null; f.slowT = 0; f.vomit = null; f.vmCd = 0; f.vmLock = false; f.heldT = 0; f.ritCd = 0; f.ritLock = false; f.fe = 0; f.feKey = null; f.shd = null; f.heat = 0; f.mol = false; f.fa = null; f.eru = null; f.gt = null; f.fn = null; f.fnCd = 0; f.lavaT = 0; f.shadows = []; f.veil = 0; f.onsl = null; f.fr = 0; f.hLast = 0; f.dv = 0; f.dvKey = null; f.sing = null; f.uent = null; f.afterimg = null; f.slam = null; f.kdT = 0; f.slowVoidT = 0; f.holy = null; f.impacted = false; f.slowHolyT = 0; f.sc = null; f.aegis = null; f.arE = 0; f.snipe = null; f.snCd = 0; f.snLock = false; f.lob = null; f.fs = 0; f.fsRdy = false; f.frz = 0; f.rootT = 0; f.pbt = null; f.pbImm = 0; f.lowG = 0; f.ice = null; f.mo = 0; f.moT = 0; f.mbT = 0; f.ns = null; f.ge = null; f.fl = null; f.tn = null; f.rec = 0; f.stc = 0; f.stLast = 0; f.ls = null; f.sky = null; f.storm = null; f.re = null; f.br = null; f.skeletons = []; f.descent = null; f.dkUntil = 0; f.damnedDone = false; f.flurry = null; f.bf = null; f.bfCd = 0; f.bfLock = false; f.fly = null; f.wg = 0; f.wgRdy = false; f.wgKey = 0; f.gale = null; f.glCd = 0; f.glLock = false; f.ons = null; shackleFree(f);
  if(f.dead){ f.x = -5000; f.y = -5000; f.hp = 0; f.inv = 999; f.stun = 0; }   // eliminated: parked off-screen, skipped by everything
}

function showEnd(){   // match over (G.over is set): "YOU WIN / YOU LOSE" from the point of view of whoever is looking (host or guest)
  const alive = G.f.filter(q => !q.dead), win = alive.length ? alive[0].team : -1, me = G.f[G.me];
  $('#endT').textContent = win < 0 ? 'DRAW' : win === me.team ? 'YOU WIN' : 'YOU LOSE';
  $('#endBox').classList.remove('hide');
}
function endCharge(f, o){   // ATK let go (or knocked / jumped): turn the held time into a stronger punch
  const A = f.A, L = A.cl || 0;
  f.charging = false; f.chgDone = true;
  if(L > 0 && A.burst){ thunderBurst(f, o, A, L); return; }   // Fulminar: THUNDER BURST (held attack)
  if(L > 0 && A.portal && !(f.ptCd > 0) && openPortals(f, A)){ f.A = {...A, hitFrom:0, hitTo:0, cl:L}; f.comboT = 0; f.vx = 0; return; }   // Herobrine: NETHER PORTAL (held attack; on cooldown it is just a charged punch)
  if(L > 0){
    f.A = A.unleash ? unleashA(A, L) : {...A, cl:L, dmg:A.dmg * (1 + 2.6 * L), kbx:(A.kbx ?? 1) * (1 + 2.2 * L), stunx:(A.stunx || 1) * (1 + 1.2 * L),
           shake:(A.shake || 1) + 4 * L, hitstop:(A.hitstop || 0) + .2 * L, lunge:(A.lunge || 0) * (1 + .4 * L), reach:A.reach + 8 * L};
    f.comboT = 0;   // a charged punch ends the combo
    if(A.blink && o) blink(f, o);   // skill flag blink:true = shadow step: appear right behind the enemy, then the strike comes out
  }
}
// ---- PELLORIN: THE SHOW MUST GO ON (passive kind 'momentum') + MONSTROUS UNLEASHING (basic.unleash, the held key) ----
// Gauge f.mo 0..100. Every landed hit (puppet hits count as his) adds gain.basic (skill hits: gain.skill). 100 = the buff starts by itself: f.mbT = dur seconds,
// he takes (1 - def) damage, his puppet hits for (1 + atk) damage (art.js strike), the gauge resets to 0 and cannot fill while the buff runs.
// No hit for decayDelay s = the gauge drains decay points per second.
function momentumHit(src, A, P){
  if(src.mbT > 0) return;                                  // no rebuilding during the buff
  src.mo = Math.min(100, src.mo + (A.skill ? P.gain.skill : P.gain.basic)); src.moT = 0;
  if(src.mo >= 100){
    src.mo = 0; src.mbT = P.dur;
    G.rings.push({x:src.x, y:src.y - src.h / 2, life:.25}); G.pops.push({x:src.x, y:src.y - src.h - 34, txt:'THE SHOW MUST GO ON', life:1.1});
    for(let i = 0; i < 22; i++) G.parts.push({x:src.x + (Math.random() - .5) * 20, y:src.y - Math.random() * src.h, vx:(Math.random() - .5) * 420, vy:-Math.random() * 380, life:.55, col:['#ffd479', '#ff7a9a', '#fff2c4'][i % 3]});
  }
}
function geStep(f, dt){   // THE GRAND ENTRANCE: wind-up (cancelled if he is hit) -> the puppet leaps along an arc -> stomp (area damage + knockback) -> recover
  const S = f.ge, d = S.d; S.t += dt;
  if(S.ph === 'wind'){
    if(f.stun > 0 || f.capturedBy != null || f.frz > 0 || !f.A || f.A.skill !== 'grandentrance'){ f.ge = null; return; }
    if(S.t >= d.wind){ S.ph = 'fly'; S.t = 0; }
  }else if(S.ph === 'fly'){
    const k = Math.min(1, S.t / d.fly);
    S.x = S.x0 + (S.tx - S.x0) * k; S.y = S.y0 + (S.gy - S.y0) * k - 4 * (d.arc + Math.abs(S.tx - S.x0) * .12) * k * (1 - k);
    if(k >= 1){                                                               // IMPACT
      S.ph = 'rec'; S.t = 0; S.x = S.tx; S.y = S.gy;
      G.shake = Math.max(G.shake, .32); G.hs = Math.max(G.hs || 0, .06);
      G.waves.push({x:S.tx, y:S.gy - 4, r:d.radius, life:.28, max:.28, col:'#ffd479', fill:'#c23b5b'}); G.rings.push({x:S.tx, y:S.gy - 6, life:.25});
      for(let i = 0; i < 22; i++){ const a = Math.random() * Math.PI; G.parts.push({x:S.tx + (Math.random() - .5) * d.radius, y:S.gy - 2, vx:Math.cos(a) * (150 + Math.random() * 330), vy:-Math.sin(a) * (120 + Math.random() * 280), life:.45, col:['#d9b38c', '#ffd479', '#c23b5b', '#efe3c8'][i % 4]}); }
      for(const e of foesOf(f)){
        if(e.inv > 0 || e.capturedBy != null) continue;
        const dxe = Math.max(0, Math.abs(e.x - S.tx) - e.w / 2), dye = (e.y - e.h / 2) - (S.gy - e.h / 2);
        if(Math.hypot(dxe, dye) > d.radius) continue;                         // outside the radius (or high in the air): nothing
        const A = skillA(d, {hid:S.hid, kbx:d.kbx, kby:d.kby, stunx:d.stunx, shake:2.5, hitstop:.08});
        hurt(e, {c:f.c, A, face:Math.sign(e.x - S.tx) || S.dir, src:f});
      }
    }
  }else if(S.t >= d.recover) f.ge = null;
}
function pnsStep(f, dt){   // NO STRINGS DETACHED: wind-up -> the string flies out (piercing) -> short hold -> retracts -> reconnects to his hand
  const S = f.ns, d = S.d; S.t += dt;
  if(f.stun > 0 || f.capturedBy != null || f.frz > 0 || !f.A || f.A.skill !== 'nostrings'){ f.ns = null; return; }   // hit while casting: the string just snaps back to him
  if(S.ph === 'wind'){ if(S.t >= d.wind){ S.ph = 'out'; G.rings.push({x:S.px, y:S.py, life:.2}); } return; }
  if(S.ph === 'out'){
    S.tip = Math.min(d.range, S.tip + d.speed * dt);
    if(S.tip >= d.range){                                                   // the strings are fully out: count how many pierce each enemy (every string = dmg), one hit per enemy
      S.ph = 'hold'; S.ht = 0;
      for(const e of foesOf(f)){
        if(e.inv > 0 || e.capturedBy != null) continue;
        let n = 0; const bx0 = e.x - e.w / 2 - 3, by0 = e.y - e.h - 3, bx1 = e.x + e.w / 2 + 3, by1 = e.y + 3;
        for(const s of S.ang) if(segHitsBox(S.px, S.py, S.px + Math.cos(s.a) * d.range * s.L, S.py + Math.sin(s.a) * d.range * s.L, bx0, by0, bx1, by1)) n++;
        if(!n) continue;
        const A = skillA(d, {hid:S.hid, dmg:d.dmg * n, kbx:0, kby:0, stunx:d.stunx, shake:.4 + .15 * n, hitstop:.02 + .01 * n});
        hurt(e, {c:f.c, A, face:Math.sign(S.dx) || f.face, src:f});
        G.pops.push({x:e.x, y:e.y - e.h - 22, txt:n + ' STRINGS', life:.7});
        for(let i = 0; i < 6 + n; i++) G.parts.push({x:e.x, y:e.y - e.h / 2, vx:(Math.random() - .5) * 300 + S.dx * 160, vy:(Math.random() - .5) * 300, life:.3, col:i % 2 ? '#ffd479' : '#ff7a9a'});
      }
    }
  }else if(S.ph === 'hold'){ S.ht += dt; if(S.ht >= (d.hold || .04)){ S.ph = 'back'; }
  }else if(S.ph === 'back'){ S.tip = Math.max(0, S.tip - d.speed * dt); if(S.tip <= 0){ S.ph = 'con'; S.ct = 0; }
  }else{ S.ct += dt; S.con = Math.min(1, S.ct / d.reconnect); if(S.con >= 1) f.ns = null; }
}
// ---- PELLORIN ULTIMATE: THE FINAL CURTAIN (kind 'finalcurtain') ----
// While it runs, the FIGHTER'S BODY (f.x / f.y / f.w / f.h) IS THE BEAST: you steer it, its 5-hit combo is f.base.combo, and enemies hit it through the normal hit / knockback / stun rules.
// Pellorin himself is INSIDE the monster (art.js fcDraw draws only the monster). His real HP is parked in f.fc.hpSave and f.hp is a big buffer (FC_HP):
// every point the buffer loses (hurt() or any damage-over-time) is moved to the beast's own pool f.fc.hp each frame (fcStep). 0 = the beast is destroyed.
// f.rec = his recovery time after he is spat out; the monster's two skills are f.bl (leap) and f.tn (grab), each once per transformation (f.fc.used) (no actions; skills.js recoverEnd / recoverBreak).
const FC_HP = 100000;
const platBelow = (x, y) => { let b = null; for(const p of G.P) if(x >= p.x && x <= p.x + p.w && p.y >= y - 2 && (!b || p.y < b.y)) b = p; return b; };   // the platform right under (x, y), or null
function fcRestore(f){
  const S = f.fc; if(!S) return;
  if(f.tn) tnRelease(f);
  f.bl = 0; f.tn = null;
  f.w = S.w0; f.h = S.h0; f.base = S.base0; f.A = f.base; f.hp = S.hpSave; f.atk = 0; f.comboT = 0; f.charging = false; f.fc = null;
  if(f.pl && f === G.f[G.me]) Ctl.skAim = [0, 1, 2].map(i => !!(slotDef(f, i) || {}).aim);   // my skill buttons are Pellorin's own again
}
function fcStep(f, dt){
  const S = f.fc; S.t += dt;
  const lost = FC_HP - f.hp; if(lost > 0) S.hp -= lost; f.hp = FC_HP;      // everything that hurt the body hurt the beast
  if(S.hp <= 0){ S.hp = 0; endFC(f, 'dead'); return; }
  if(S.t >= S.d.duration) endFC(f, 'time');
}
function endFC(f, why){   // the monster is gone: Pellorin is spat out where it stood (no floating, no descent: he was INSIDE it)
  const S = f.fc; if(!S) return;
  const d = S.d, bx = f.x, by = f.y, bpl = platBelow(bx, by - 6) || G.P[0], P = f.pup, hurtEnd = why === 'dead';
  fcRestore(f);
  f.x = clampN(bx, bpl.x + 14, bpl.x + bpl.w - 14); f.y = bpl.y; f.vx = f.vy = 0; f.gr = true; f.stun = 0; f.flash = 0; f.fl = null;   // the hit that ended it must not throw Pellorin
  f.inv = Math.max(f.inv, d.descend); f.rec = hurtEnd ? d.recoverBreak : d.recoverEnd; f.atkCd = f.rec;
  if(P){ P.x = clampN(f.x + f.face * 46, bpl.x + 8, bpl.x + bpl.w - 8); P.plat = bpl; P.tp = bpl; P.y = bpl.y; P.hop = null; P.mode = 'follow'; P.focus = false; P.sc = 1; P.rel = false; }   // the puppet is a small puppet again, next to him
  G.rings.push({x:bx, y:by - 40, life:.3}); G.shake = Math.max(G.shake, hurtEnd ? .35 : .15);
  G.pops.push({x:bx, y:by - 140, txt:hurtEnd ? 'MONSTER DESTROYED' : 'CURTAIN DOWN', life:1});
  for(let i = 0; i < (hurtEnd ? 44 : 20); i++) G.parts.push({x:bx + (Math.random() - .5) * 60, y:by - Math.random() * 110, vx:(Math.random() - .5) * (hurtEnd ? 700 : 420), vy:-Math.random() * (hurtEnd ? 560 : 340), life:.7, col:['#efe3c8', '#5b2a6e', '#ffd479', '#8a0f1f'][i % 4]});   // cotton stuffing + blood
}
function flStep(f, dt){   // the slow, safe descent after the ultimate
  const L = f.fl; L.t += dt;
  const k = Math.min(1, L.t / L.T), e = k * k * (3 - 2 * k);
  f.x = L.x; f.y = L.y0 + (L.y1 - L.y0) * e; f.vx = f.vy = 0; f.gr = false;
  if(k >= 1) f.fl = null;
}
function momentumStep(f, dt){
  const P = f.K.passive;
  if(f.mbT > 0){ f.mbT -= dt; if(f.mbT <= 0){ f.mbT = 0; G.rings.push({x:f.x, y:f.y - f.h / 2, life:.2}); } }
  else if(f.mo > 0){ f.moT += dt; if(f.moT > P.decayDelay) f.mo = Math.max(0, f.mo - P.decay * dt); }
}
// Held key: A.cl = charge 0..1 (hold time between chargeMin and chargeMax). 25% is the lowest tier. Damage = base x (1 + charge) = 1.25x .. 2.0x of the puppet's normal attack damage; knockback grows from Moderate to Maximum.
function unleashA(A, L){
  const U = A.unleash, c = Math.max(U.floor, L), k = (c - U.floor) / (1 - U.floor), mix = r => r[0] + (r[1] - r[0]) * k;
  return {...A, cl:L, dmg:U.base * (1 + c), kbx:mix(U.kbx), kby:mix(U.kby), stunx:mix(U.stunx), shake:1 + 3 * c, hitstop:.04 + .1 * c};
}
// ERRATA held attack REALITY COLLAPSE (basic.fan in skills.js): while ATK is held the aim is read here every frame (art.js gathers / throws the shards).
// You: drag the ATK button or push the stick toward the aim (keys: W / S tilt it). No aim input = straight ahead. A bot aims at the enemy. f.erAim = unit vector, f.A.aimEl = how high the arm points.
function fanAim(f, o){
  const i = f.in, hx = f.x + f.face * 18, hy = f.y - 34;
  let ax = f.face, ay = 0;
  if(f.pl){ const v = i.aim; if(v){ ax = v.x; ay = v.y; } else ay = (i.ay || 0) * .6; }
  else if(o){ ax = o.x - hx; ay = (o.y - o.h / 2) - hy; }
  const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
  if(Math.abs(ax) > .3) f.face = ax > 0 ? 1 : -1;
  f.erAim = {x:ax, y:ay}; f.A.aimEl = -Math.atan2(ay, Math.abs(ax));
}
function blink(f, o){   // teleport f to the far side of o and face them (smoke + rings at both spots; art.js draws a streak from f.blinkT / f.blinkDx)
  const side = Math.sign(o.x - f.x) || f.face, ox = f.x, oy = f.y, mid = f.h / 2;
  const puff = (x, y) => { G.rings.push({x, y:y - mid, life:.25}); for(let i = 0; i < 10; i++) G.parts.push({x, y:y - mid, vx:(Math.random() - .5) * 420, vy:(Math.random() - .5) * 420, life:.4, col:f.c.color}); };
  puff(ox, oy);
  f.x = Math.max(24, Math.min(W - 24, o.x + side * (o.w / 2 + f.w / 2 + 4))); f.y = o.y; f.vx = 0; f.vy = 0; f.gr = o.gr; f.face = -side;
  f.blinkT = G.t; f.blinkDx = ox - f.x;
  puff(f.x, f.y);
}
// ---- SKILLS (skills I + II + ultimate, plus the passive) ----
// A hero's skills.js lists them: skills:[I, II], ultimate:{...}, passive:{...}. Each skill has a `kind` that picks what it does (SKILLS below). Nothing here is Titan-only.
//   aim:true = drag-to-aim on the button (see controller.js); a tap casts straight ahead. charges + recharge = N charges, each recharging on its own timer. cd = plain cooldown.
const slotDef = (f, i) => i < 2 ? (f.fc ? ((f.fc.d.beastSkills || [])[i] || null) : f.K.skills[i]) : f.K.ultimate;   // Pellorin: while the monster lives, buttons I + II are ITS two skills (skills.js ultimate.beastSkills)
function ripFx(f, o){   // REAPING RIP landed: three tear marks across him, a spray of dark flesh-smoke dragged along the swing, a shake
  const dir = f.face, y = o.y - o.h * .55;
  for(let i = 0; i < 3; i++) vfx({k:'l', x:o.x + dir * (26 - i * 6), y:y + (i - 1) * 11, ang:(dir > 0 ? -.1 : Math.PI + .1) + (i - 1) * .06, len:78 + i * 16, life:.3 + i * .03});
  G.rings.push({x:o.x, y:y, life:.22});
  for(let i = 0; i < 14; i++) G.parts.push({x:o.x + (Math.random() - .5) * 20, y:y + (Math.random() - .5) * 26, vx:dir * (140 + Math.random() * 340), vy:-60 + Math.random() * 120, life:.35 + Math.random() * .2, col:i % 3 === 0 ? '#e9e9f0' : i % 3 === 1 ? '#0a0a0d' : '#9a9aa4'});
  G.shake = Math.max(G.shake, .16);
  dfx({k:'soul', life:.85, oi:o.idx, x:o.x, y:y, tx:f.x + f.face * 16, ty:f.y - 38, sd:Math.random() * 6});   // the enemy's SOUL is ripped out of the body and dragged into the reaper
  dfx({k:'flash', life:.3, x:o.x, y:y, r:44});
}
function skillA(d, extra){   // the "attack numbers" of a skill, so hurt() / shots / art.js treat it like a hit (skill = its kind: art.js uses it to pick a pose)
  return {time:d.time || .3, cd:d.time || .3, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg || 1, kbx:d.kbx, kby:d.kby, stunx:d.stunx, shake:d.shake, hitstop:d.hitstop,
          noShake:d.noShake, noHitstop:d.noHitstop, noSlash:true, root:!!d.root, step:0, bleedBonus:d.bleedBonus, skill:d.kind, ...extra};
}
function startSkillA(f, A){ f.A = A; f.atk = A.time; f.atkCd = A.cd; f.hitDone = true; f.fired = 1; f.lunged = true; f.chgDone = true; }
const SKILLS = {
  // SHOCKWAVE (Forcebreaker): instant. Leaves the fist right away, flies along the aim, stops at the first enemy it touches.
  shockwave(f, o, d, ax, ay){
    startSkillA(f, skillA(d, {aimA:Math.atan2(Math.abs(ax), ay)}));
    const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
    (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A:f.A, x:f.x + ax * 20, y:f.y - 34 + ay * 20, vx:ax * d.speed, vy:ay * d.speed, r:d.r, life:d.life, age:0, kind:'skill', cl:0});
    if(d.recoil){ f.vx = -(Math.sign(ax) || f.face) * d.recoil; }                 // the heavy punch kicks HIM back a little (Forcebreaker recoil)
    if(d.fireShake) G.shake = Math.max(G.shake, d.fireShake);                      // and shakes the screen a bit when it leaves the fist
  },
  // GLOWING ORB (Drudesse I): short cast, the orb leaves at d.at. See lifeOrbFire / lifeOrbStep.
  lifeorb(f, o, d, ax, ay){
    const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
    startSkillA(f, skillA(d, {time:d.time, root:false, at:d.at, aimEl:Math.atan2(-ay, Math.max(.001, Math.abs(ax)))}));
    f.lo = {x:ax, y:ay, d, fired:false};
  },
  // NATURE'S ROOT (Drudesse II) and VERDANT SANCTUARY (Drudesse ultimate). See stepRoots / stepSanctuary.
  natureroot(f, o, d, ax, ay, m){
    const p = groundAim(f, o, d, ax, ay, m) || {x:f.x, y:f.y};
    startSkillA(f, skillA(d, {time:d.time, root:true}));
    (G.nr = G.nr || []).push({team:f.team, x:p.x, y:p.y, t:0, r:d.radius, delay:d.delay, dur:d.dur, done:false});
  },
  sanctuary(f, o, d){
    startSkillA(f, skillA(d, {time:d.time, root:true}));
    (G.vs = G.vs || []).push({owner:f.idx, team:f.team, x:f.x, y:f.y, t:0, R:d.R, dur:d.dur, cd:{}, slaps:[]});
    G.pops.push({x:f.x, y:f.y - f.h - 30, txt:d.name, life:1});
  },
  // VERDANT SHACKLES (Alaric I): aimed arrow (drag; a tap = straight ahead) that PIERCES enemies (stops at solid walls). Every enemy it hits is linked to the others by wind shackles (see stepShackles).
  shackle(f, o, d, ax, ay){
    startSkillA(f, skillA(d, {aimA:Math.atan2(Math.abs(ax), ay)}));
    const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
    const WI = windTake(f);                                                        // Wind's Guidance: a full bar empowers this arrow too
    const A = {...f.A, hid:++HID, ...(WI ? {dmg:f.A.dmg * WI.dmg, kbx:(f.A.kbx ?? 1) * WI.kb, wind:true} : {})}, sp = d.speed * (WI ? WI.speed : 1);
    (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x:f.x + ax * 20, y:f.y - 34 + ay * 20, vx:ax * sp, vy:ay * sp, r:d.r, life:d.life, age:0, kind:'shackle', cl:0, crit:false, pierce:true, shk:true, hit:[], n:0, gid:0, wind:!!WI});
    CFX.ring(f.x + ax * 24, f.y - 34 + ay * 24, 4, 34, .25, '#b8f08a', 2.5);
  },
  // RICOCHET (Alaric II): aimed arrow. It stops at the first enemy it touches, then BOUNCES on to the nearest enemy that it has not hit yet (d.bounce.range / max / speed), never the same one twice. Each bounce hits `decay` x the last. It also ricochets off solid walls and platform tops (d.wallBounces). See ricoStep.
  ricochet(f, o, d, ax, ay){
    startSkillA(f, skillA(d, {aimA:Math.atan2(Math.abs(ax), ay)}));
    const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
    const WI = windTake(f);                                                        // Wind's Guidance: a full bar empowers this arrow too
    const A = {...f.A, hid:++HID, ...(WI ? {dmg:f.A.dmg * WI.dmg, kbx:(f.A.kbx ?? 1) * WI.kb, wind:true} : {})}, sp = d.speed * (WI ? WI.speed : 1);
    (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x:f.x + ax * 20, y:f.y - 34 + ay * 20, vx:ax * sp, vy:ay * sp, r:d.r, life:d.life, age:0, kind:'ricochet', cl:0, crit:false, ric:true, hit:[], bn:0, wb:0, tgt:null, wind:!!WI});
    CFX.ring(f.x + ax * 24, f.y - 34 + ay * 24, 4, 30, .25, '#d9efff', 2.5);
  },
  // ELVEN ONSLAUGHT (Alaric ultimate): no aim. He plants his feet and for d.dur s (after d.wind s) fires d.gap-spaced homing arrows at the nearest enemy within d.range, by himself. Armored (hits do not knock him back or stop it);
  // only a freeze / grab / KO ends it. The arrows fan out from the bow and curve in (d.turn). See onslaughtStep / fireOns.
  elvenbarrage(f, o, d){
    startSkillA(f, skillA(d, {time:1, root:false, aimA:Math.PI / 2}));   // NOT rooted: he can WALK and JUMP the whole time the barrage runs
    f.ons = {t:0, acc:0, idle:0, d}; f.atk = .5;
    G.pops.push({x:f.x, y:f.y - f.h - 30, txt:d.name, life:1}); CFX.ring(f.x, f.y - 28, 8, 70, .4, '#d9efff', 3); CFX.flash(f.x, f.y - 28, 22, .25);
  },
  // SKIP FRAME (Errata I): aimed blink that cuts through enemies, leaving a ghost that replays. See skipDest / skipframe in the ERRATA REDESIGN v2 block.
  skipframe(f, o, d, ax, ay){
    const r = skipDest(f, d, ax, ay); if(!r) return;
    startSkillA(f, skillA(d, {time:d.time, root:false}));
    const ox = f.x, oy = f.y, A = {...f.A, hid:++HID, lagN:d.lagN};
    glitchPuff(ox, oy - 26, 14); CFX.ring(ox, oy - 26, 6, 48, .25, '#00f0ff', 2.5); CFX.ring(ox + 3, oy - 26, 6, 44, .25, '#ff3cd2', 2);
    G.f.forEach(q => {                                                          // she cuts everything on the way (distance from the enemy's chest to the path)
      if(q.team === f.team || q.dead || q.hp <= 0 || q.capturedBy != null || q.inv > 0) return;
      const vx = r.x - ox, vy = r.y - oy, wx = q.x - ox, wy = (q.y - q.h / 2) - (oy - f.h / 2), l2 = vx * vx + vy * vy || 1, u = clampN((wx * vx + wy * vy) / l2, 0, 1);
      if(Math.hypot(wx - vx * u, wy - vy * u) > q.w / 2 + 22) return;
      hurt(q, {c:f.c, A, face:Math.sign(vx) || f.face, src:f});
    });
    f.x = r.x; f.y = r.y; f.vy = 0; f.vx = r.ux * 160; f.gr = false; f.blinkT = G.t; f.blinkDx = ox - f.x; if(Math.abs(r.ux) > .2) f.face = Math.sign(r.ux);
    glitchPuff(f.x, f.y - 26, 14); CFX.ring(f.x, f.y - 26, 6, 40, .22, '#ff3cd2', 2.5);
    (G.skf = G.skf || []).push({x:ox, y:oy, face:f.face, src:f.idx, team:f.team, t:0, d, g:d.ghost, hid:++HID});
  },
  // ACCESS VIOLATION (Errata II): aimed data packet; the first enemy it hits cannot use skills I / II for d.silence s (see accessHit).
  accessviol(f, o, d, ax, ay){
    const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m; if(Math.abs(ax) > .2) f.face = Math.sign(ax);
    startSkillA(f, skillA(d, {time:d.time, aimEl:-Math.atan2(ay, Math.abs(ax))}));
    f.erAim = {x:ax, y:ay};
    const A = {...f.A, hid:++HID, silence:d.silence, lagN:d.lagN}, x = f.x + ax * 24, y = f.y - 34 + ay * 24;
    (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x, y, vx:ax * d.speed, vy:ay * d.speed, r:d.r, life:d.life, age:0, kind:'accessviol', cl:0});
    CFX.ring(x, y, 3, 28, .2, '#ff3cd2', 2); glitchPuff(x, y, 8);
  },
  // WING BLAST (Vaelion I): aimed (drag the button; a tap = straight ahead). He sweeps both wings back, then slams them forward along the aim in one huge flap. At d.at (0..1 of the cast) a CONTAINED shockwave
  // (a small, tight pressure front, not a wide wave) leaves the wings along the aim and flies d.speed x d.life px. It stops at the first enemy (damage + knockback) or at a solid wall. See wingblastFire / art.js blastShot.
  // The flap kicks him a little the opposite way (d.recoil); aiming DOWN while in the air lifts him instead (d.lift).
  wingblast(f, o, d, ax, ay){
    let dx = ax, dy = ay; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
    startSkillA(f, skillA(d, {time:d.time, root:true, at:d.at, aimEl:Math.atan2(dy, Math.max(.001, Math.abs(dx)))}));
    f.wbDone = false; f.wbAim = {x:dx, y:dy};
  },
  // CYCLONE ROLL (Vaelion II): aimed dash (drag the button, ANY direction; a tap = straight ahead). He tucks into a roll and spins along the aim with his wings flung out like blades.
  // Touching an enemy = a quick hit every d.rehit s that CARRIES them along with him, and when the roll ends one wing-slam FINISHER hits everyone still close. A hit on HIM cancels it. It costs none of his flaps. See wrStep / wrEnd / wrHit / wrAngle.
  wingroll(f, o, d, ax, ay){
    let dx = ax, dy = ay; const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
    if(f.gr && dy > 0){ dx = Math.sign(dx) || f.face; dy = 0; }                 // standing on the floor and aimed into it = roll along the floor
    const dir = Math.sign(dx) || f.face, T = d.dur + (d.recover != null ? d.recover : .16);
    startSkillA(f, skillA(d, {time:T, cd:T, root:false}));
    f.wr = {t:0, ux:dx, uy:dy, dir, spd:d.speed, dur:d.dur, spins:d.spins || 2, hid:++HID, t0:G.t, _d:d, _h:{}};   // (_d / _h start with _ = not sent online; art / draw only need t0, dur, spins, dir)
    f.face = dir; f.vx = dx * d.speed; f.vy = dy * d.speed;
    G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25});
    for(let i = 0; i < 12; i++){ const a = Math.random() * 6.283, v = 120 + Math.random() * 260; G.parts.push({x:f.x, y:f.y - f.h / 2, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.3 + Math.random() * .2, col:i % 3 ? '#f4f9ff' : '#ffe39a'}); }
  },
  // GOLDEN TEMPEST (Vaelion ultimate): no aim. Hover + golden transformation, then wing-flap flights with feather volleys, a huge upward flap, a folded-wing dive, an explosion and an exhaustion. See gtStep (the big comment above it).
  goldentempest(f, o, d){
    f.atk = 0; f.charging = false; f.chg = 0; f.gr = false; f.vy = Math.min(f.vy, 0);
    if(f.c.fly){ const F = flyOf(f); F.buf = 0; F.lift = 0; }
    f.gt = {ph:'morph', pt:0, pd:d.morph, gold:0, fe:d.feathers, mx:d.feathers, n:0, pat:'none', ux:f.face, uy:0, arm:true, ld:0, last:[], fl:0, tg:-1, hid:++HID};
    G.rings.push({x:f.x, y:f.y - 26, life:.3});
    G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'GOLDEN TEMPEST', life:1.1});
  },
  // TNT MINECART (Herobrine I): no aim, straight ahead. A rail d.blocks blocks long (a block = d.block px, it stops at a platform edge / pillar) is laid, a minecart with ONE TNT block rolls to the end of it (d.speed) and explodes there, or earlier on an enemy. See stepCarts.
  tntcart(f, o, d){
    startSkillA(f, skillA(d, {time:d.cast || .35}));
    const dir = f.face, pl = G.P.find(p => f.x > p.x && f.x < p.x + p.w && Math.abs(p.y - f.y) < 6) || G.P[0], x0 = f.x + dir * 28, len = (d.blocks || 2) * (d.block || 64);
    let x1 = dir > 0 ? Math.min(pl.x + pl.w - 8, x0 + len) : Math.max(pl.x + 8, x0 - len);
    G.P.forEach(q => { if(q.type !== 'solid' || !(q.y < pl.y - 1 && q.y + q.h > pl.y - 20)) return; if(dir > 0 && q.x > x0 && q.x < x1) x1 = q.x - 6; if(dir < 0 && q.x + q.w < x0 && q.x + q.w > x1) x1 = q.x + q.w + 6; });
    (G.carts = G.carts || []).push({owner:f.idx, team:f.team, sl:0, dir, y:pl.y, x0, x1, x:x0, t:0, lay:d.lay || .3, spd:d.speed, rad:d.radius, blk:d.block || 64, st:0, fade:0});
  },
  // REAPING RIP (Nethros I): no aim. A melee scythe slash: wind-up, a lunge, then a wide near-flat sweep at chest height (art.js draws the scythe + the sweep). Lands through the normal melee box (reach / hitFrom / hitTo); ripFx adds the tear marks.
  reapslash(f, o, d){
    startSkillA(f, skillA(d, {hitFrom:d.hitFrom, hitTo:d.hitTo, reach:d.reach, step:0, lunge:d.lunge, lungeP:d.lungeP, rip:true}));
    f.hitDone = false; f.lunged = false;
    for(let i = 0; i < 6; i++) G.parts.push({x:f.x - f.face * (10 + Math.random() * 14), y:f.y - 18 - Math.random() * 26, vx:-f.face * (40 + Math.random() * 90), vy:-Math.random() * 60, life:.35, col:i % 2 ? '#1a1a1e' : '#9a9aa4'});
  },
  // SPECTRAL SCYTHE (old throw, no longer used by Nethros): aimed (drag / mouse, a tap throws it at the enemy). A scythe spins out d.range px, turns round and comes back, hurting on both trips; the way back drags enemies toward him. See stepScythes.
  spectralscythe(f, o, d, ax, ay, m){
    startSkillA(f, skillA(d, {time:d.time || .45}));
    let dx = ax, dy = ay;
    if(!(Math.hypot(dx || 0, dy || 0) > .25)){ dx = o ? (Math.sign(o.x - f.x) || f.face) : f.face; dy = o ? (o.y - o.h / 2 - (f.y - f.h * .6)) / Math.max(140, Math.abs(o.x - f.x)) : 0; }
    const n = Math.hypot(dx, dy) || 1; if(Math.abs(dx) > .2) f.face = dx > 0 ? 1 : -1;
    (G.scythes = G.scythes || []).push({owner:f.idx, team:f.team, x:f.x + dx / n * 22, y:f.y - f.h * .6, dx:dx / n, dy:dy / n, ph:0, trav:0, hit:{}, ang:0, t:0});
  },
  // SOUL SWARM (Nethros II): no aim. d.count souls circle him, then fly off one after another (d.gap s apart) and home in on the nearest enemy. See stepWisps.
  soulswarm(f, o, d){
    startSkillA(f, skillA(d, {time:d.time || .5}));
    for(let i = 0; i < d.count; i++) (G.wisps = G.wisps || []).push({owner:f.idx, team:f.team, x:f.x, y:f.y - f.h * .55, a:i / d.count * 6.283, t:0, go:(d.orbit || .5) + i * (d.gap || .12), st:0, vx:0, vy:0, fl:0});
  },
  // CREATIVE MODE (Herobrine II): no aim. A random prop appears at the nearest enemy: primed TNT, an anvil from above, a sticky piston with an end rod behind them, or a dispenser firing arrows. See startCreative / stepCreative.
  creativemode(f, o, d){ startSkillA(f, skillA(d, {time:d.cast || .4})); startCreative(f, o, d); },
  // FINAL COMMAND (Herobrine ultimate): he types /kill @e (d.cast s, untouchable); then every other fighter is killed (d.stocks stocks each) and every entity is wiped. See stepFinalCmd.
  finalcommand(f, o, d){ startSkillA(f, skillA(d, {time:d.cast || 2})); f.fcmd = {t:0, dur:d.cast || 2, done:false}; f.inv = Math.max(f.inv, (d.cast || 2) + .3); },
  // RUSH (Seismic Rush): instant gap closer, straight along the ground (left / right from the aim). Stops at the first enemy: damage + knockback + interrupts them.
  // Hits the side of a platform = he crashes, stuns himself (d.wallStun seconds), no damage.
  rush(f, o, d){
    startSkillA(f, skillA(d, {time:d.dist / d.speed + .2}));
    f.rush = {dir:f.face, left:d.dist, spd:d.speed, d};
  },
  // MAGMA SLAM (Foundry I): no aim, straight ahead. The slam (d.time s, rooted) lands at d.delay; the wave of lava rolls from there (see lavaWaveSpawn / stepLava).
  lavawave(f, o, d){
    startSkillA(f, skillA(d, {time:d.time, root:true, lwAt:d.delay / d.time}));
    f.lwDone = false;
  },
  // FORGE ARMOR (Foundry II): no aim. He heats up (d.cast s, rooted) - armored from the first frame - then the buff lasts d.dur s (see faStep / hurt).
  forgearmor(f, o, d){
    startSkillA(f, skillA(d, {time:d.cast, root:true}));
    f.fa = {t:0, cast:d.cast, dur:d.dur, dr:d.dr, atk:d.atk}; foundryHeat(f, 9999);
    G.shake = Math.max(G.shake, .12); lavaFx(f.x, f.y - 4, 12, 300); G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'FORGE ARMOR', life:.8});
  },
  // MOLTEN ERUPTION (Foundry ultimate): no aim. The hammer slam (d.cast s, rooted), then geysers around the nearest enemy for d.dur s (see eruStep / stepLava). Armored (d.dr, no knockback) the whole time.
  eruption(f, o, d){
    startSkillA(f, skillA(d, {time:d.cast, root:true}));
    f.eru = {t:0, cast:d.cast, dur:d.dur, dr:d.dr, next:d.cast, sl:false, hid:++HID};
  },
  // GRAVEBOUND HANDS (Nethros I): no aim, straight ahead. He raises both arms (d.time s, rooted); at d.at (0..1 of the cast) the horde of hands crawls out of the floor in front of him. See graveSpawn / stepHands.
  gravebound(f, o, d){
    startSkillA(f, skillA(d, {time:d.time, root:true, at:d.at, gb:d}));
    f.gbDone = false;
  },
  // RISE OF THE DAMNED (Nethros II): no aim. Summons 3 skeleton warriors from ground surrounding him (Swordsman, Spearman, Axeman).
  damned(f, o, d){
    startSkillA(f, skillA(d, {time:d.time || .5, root:true, at:d.at || .35, gb:d}));
    f.damnedDone = false;
  },
  // FALLEN DESCENT (Nethros Ultimate): AIMED (drag / mouse, a tap = at the enemy). He turns into a white ANGEL (wings), shoots up out of the arena (invulnerable), you can still slide the landing spot with left / right
  // while he is up there, then he falls like a white angel and the crash turns him back into the black reaper: black shockwave + black aura. See fallenDescentStep / drawDescentOmen / dfx.
  fallendescent(f, o, d, ax, ay, m){
    const T_up = d.ascend || .5, T_van = d.vanish || .55, T_down = d.descend || .32, T_rec = d.recover || .85;
    const total = T_up + T_van + T_down + T_rec;
    startSkillA(f, skillA(d, {time:total, cd:total, root:true, f0:T_up / total, f1:(T_up + T_van) / total, f2:(T_up + T_van + T_down) / total}));
    const g = descentAim(f, o, d, ax, ay, m) || {x:f.x, y:f.y, yr:f.y - f.h / 2};
    f.descent = {t:0, d, total, x0:f.x, y0:f.y, gy:g.y, tx:g.x, yr:g.yr, ph:'ascend', T_up, T_van, T_down, T_rec, impacted:false, hid:++HID};
    f.inv = Math.max(f.inv, T_up + T_van + T_down + .05);
    dfx({k:'flash', x:f.x, y:f.y - f.h * .5, t:0, life:.3, r:90, c:'w'});
    G.rings.push({x:f.x, y:f.y - 10, life:.3});
    for(let i = 0; i < 12; i++) dfx(featherAt(f.x + (Math.random() - .5) * 40, f.y - 10 - Math.random() * 40, 'w', 260));
    for(let i = 0; i < 18; i++) G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y - Math.random() * 20, vx:(Math.random() - .5) * 300, vy:-200 - Math.random() * 400, life:.5, col:i % 2 ? '#fff6d0' : '#ffffff'});
  },
  // QUAKE (Total Extinction): short wind-up (arms up, slam), then ONE big area hit around him at d.at (0..1 of the wind-up). Hurt during the wind-up = it is interrupted.
  quake(f, o, d){
    startSkillA(f, skillA(d, {time:d.windup || .8, root:true}));
    f.quaked = false;
  },
  // FLURRY (Titan ultimate, Total Extinction): no aim. Wind-up (d.windup s, a hit here interrupts it), then a punch every d.tick s for d.duration s in front of him (flurryStep / flurryPunch),
  // then a finishing double punch after d.finish s of loading (flurryFinish), then d.recover s of rest. f.flurry = {t, d, n (punches thrown), ph (0 wind-up, 1 barrage, 2 finisher load, 3 recover), armor, counted}.
  flurry(f, o, d){
    const w = d.windup || .45, b = w + (d.duration || 3), fi = b + (d.finish || .45), T = fi + (d.recover || .4);
    startSkillA(f, skillA(d, {time:T, cd:T, root:true, fl:{w, b, f:fi, tick:d.tick || .1}}));
    f.flurry = {t:0, d, n:0, ph:0, armor:false, counted:false, fin:false, T, w, b, fi};
    G.rings.push({x:f.x, y:f.y - 6, life:.3});
  },
  // COLORFUL SWEEP (Miette skill I): no aim. She spins 360 (rooted, d.time s); at d.at (0..1 of the swing) sweepHit() bursts paint around her. A hit on her during the swing cancels it.
  colorsweep(f, o, d){
    startSkillA(f, skillA(d, {time:d.time || .55, root:true, sw:d}));
    f.swept = false;
  },
  // PAINT SPLASH (Miette skill I): aimed (drag; a tap = straight ahead). She winds the brush back (d.time s, rooted) and at d.at (0..1 of the move) FLINGS it: one fat glob of paint (d.speed px/s, arcs with gravity d.grav,
  //   d.lift = a little upward kick so a flat aim still arcs) plus d.spray small drops that fan out around it. The glob bursts on the first enemy / platform it touches (or at the end of d.range): every enemy within d.radius
  //   of the burst takes damage + knockback (and her PRIMARY COLOR like any skill hit). EVERY burst leaves paint on the floors that STAYS until the match ends (see splashBurst / stainBurst / G.pbs). She never has to hit anything to make a mess.
  paintsplash(f, o, d, ax, ay){
    const m = Math.hypot(ax, ay) || 1;
    startSkillA(f, skillA(d, {time:d.time || .42, cd:d.time || .42, root:true, at:d.at, f1:d.at}));
    f.psDone = false; f.psAim = {ax:ax / m, ay:ay / m, d};
  },
  // PAINTQUAKE (Miette skill II): aimed ground spot (groundAim). Stomp d.stomp s, hop there along an arc, smash for d.land s; the paint burst (d.radius) lands at the impact. See pqStep.
  paintquake(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    const dist = Math.abs(g.x - f.x), T0 = d.stomp || .18, T1 = clampN(.3 + dist / 1000, .34, .62), T2 = d.land || .32, T = T0 + T1 + T2;
    startSkillA(f, skillA(d, {time:T, cd:T, root:true, f0:T0 / T, f1:(T0 + T1) / T}));
    f.pq = {t:0, d, x0:f.x, y0:f.y, x1:g.x, y1:g.y, T0, T1, T2, T, H:70 + dist * .15 + Math.max(0, g.y - f.y) * .3, up:false, hit:false};
  },
  // CAFFEINE RUSH (Miette skill II): no aim. She runs for d.duration s (the joystick steers, jump works) while her brush swings at random on its own. See cfStep.
  caffeine(f, o, d){
    startSkillA(f, skillA(d, {time:d.duration + .15, cd:d.duration + .15}));
    f.cf = {t:0, d, dir:f.face, sw:null, wait:.1, n:0, last:-1, hit:{}, fx:0};
    f.cfJ = 0; G.pops.push({x:f.x, y:f.y - f.h - 22, txt:'CAFFEINE!', life:.9}); G.shake = Math.max(G.shake, .12);
    for(let i = 0; i < 14; i++) G.parts.push({x:f.x + (Math.random() - .5) * 24, y:f.y - 4, vx:(Math.random() - .5) * 360, vy:-Math.random() * 260, life:.4, col:['#e3202d', '#2a62ff', '#ffd61a'][i % 3]});
  },
    // SUPER JUMP & SHICKA TOSS (Bear skill II): aimed ground spot (groundAim, same picking as Paintquake). A short crouch, a high jump to that spot, then (only after landing) he takes Shicka off his back,
  // stands still aiming (cannot move or jump) and throws it in a straight line. The cooldown starts when Shicka is THROWN (toggle:true = no cooldown on the cast). See shkStep / shkThrow below.
  superjump(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    const J = sjGeom(f, g, d);
    f.shk = {ph:'crouch', t:0, d, slot:f.K.skills.indexOf(d), x0:f.x, y0:f.y, x1:g.x, y1:g.y, T0:d.crouch ?? .18, T1:J.T1, H:J.H, Tg:d.grab ?? .34, Tt:d.recover ?? .28, e:0, sh:false, thrown:false, pHeld:false, err:0, botRel:0};
    startSkillA(f, skillA(d, {time:1, root:true, noSlash:true, shk:f.shk}));
    f.atk = .5; f.vx = 0;
  },
  // TRAMPOLINE BOUNCE (Bear skill II): AIMED like Super Jump (groundAim: drag = the landing spot, tap = the enemy's column). He crouches, hops along an arc to that spot; the first enemy he touches squashes him like a trampoline and flings him straight UP, ONE big bounce. See tbStep.
  trampoline(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    const J = tbGeom(f, g, d);
    f.tb = {ph:'crouch', t:0, d, slot:f.K.skills.indexOf(d), T0:d.crouch ?? .16, x0:f.x, y0:f.y, x1:g.x, y1:g.y, T1:J.T1, H:J.H, air:0, hit:false, hy:0, hx:0};
    startSkillA(f, skillA(d, {time:1, noSlash:true, tb:f.tb})); f.atk = .5; f.vx = 0;
  },
  // HOP & BOUNCE (Bear skill II): no aim. He crouches, hops onto the enemy, bounces off their head high into the air, dives back onto them and bounces again; the last landing is a slam. See bnStep.
  bounce(f, o, d){
    f.face = Math.sign(o.x - f.x) || f.face;
    f.bn = {ph:'crouch', t:0, d, tgt:o, T0:d.crouch ?? .14, n:0, dive:false, air:0, last:-9};
    startSkillA(f, skillA(d, {time:1, noSlash:true})); f.A.bn = f.bn; f.atk = .5; f.vx = 0;
  },
    // MASTERPIECE (Miette ultimate): she hops up (d.jump s), hovers and paints a giant symbol on the floor under her (d.paint s), then it explodes (see mpStep / mpBlast), then she drops back down (d.land s).
  // Any hit on her before the explosion cancels it (cooldown becomes d.failCd). f.mp = {ph:'cast'|'fade', t, d, x, y0, ...}.
  masterpiece(f, o, d){
    const Tj = d.jump || .35, Tp = d.paint || 1.8, Tl = d.land || .3, T = Tj + Tp + Tl;
    startSkillA(f, skillA(d, {time:T + .05, cd:T + .05, root:true, f0:Tj / T, f1:(Tj + Tp) / T}));
    f.mp = {ph:'cast', t:0, d, x:f.x, y0:f.y, Tj, Tp, Tl, T, blasted:false, ft:0};
  },
  // MELEE (Cleaver's Kiss): a normal melee swing with its own numbers (time, hitFrom/hitTo = hit window, reach, step = which art.js attack pose to play). It lands through the same
  // hit box as basic attacks. bleedBonus = damage multiplier against a bleeding enemy. Hit = counts for the passive like any skill.
  melee(f, o, d){
    startSkillA(f, skillA(d, {hitFrom:d.hitFrom, hitTo:d.hitTo, reach:d.reach, step:d.step || 0, lunge:d.lunge, lungeP:d.lungeP}));
    f.hitDone = false; f.lunged = false;
  },
  // HOOK (Meat Hook): aimed. He whirls the hook on its chain (d.wind s), lets go, and it flies up to d.range px: it starts a little off the aim and CURVES in, and if an enemy is inside the aim cone (d.cone) it bends toward
  // them (d.turn = how fast it can turn). First enemy touched = damage (NO knockback: kbx:0 kby:0) and the chain hauls them back along the path the hook flew, next to him (d.pull px/s). A miss reels back.
  // Getting hit while hooking (or while pulling) cuts the chain.
  hook(f, o, d, ax, ay){
    startSkillA(f, skillA(d, {aimA:Math.atan2(Math.abs(ax), ay)}));
    const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
    const s = hookHand(f), aim = Math.atan2(ay, ax), side = Math.random() < .5 ? -1 : 1, w = d.wind || .16;
    f.hk = {ax, ay, trav:0, ph:3, d, A:f.A, t:0, ox:s.x, oy:s.y, x:s.x, y:s.y, ang:aim, aim, side, a0:aim - side * 29 * w, lock:false, sy:f.y, rope:[ropeNode(s.x, s.y), ropeNode(s.x, s.y)]};   // a0: the whirl ends with the hook in front of him
    G.rings.push({x:s.x, y:s.y, life:.2}); sparkAt(s.x, s.y, 8, 260, ['#e8ecf0', '#ff6a4a']);
  },
  // DIVINE IMPACT (Paladin I): no aim. He raises the shield and smashes it into the ground (the power-smash pose). At d.at (0..1 of the cast, = the contact point of the pose) a holy shockwave
  // goes off around him: damage + slow on enemies inside d.radius px (see divineImpact below), and his shield glows for d.glow s (f.holy). Hurt during the cast = interrupted, nothing happens.
  divineimpact(f, o, d){
    startSkillA(f, skillA(d, {time:d.time, step:2, root:true, impact:d}));
    f.impacted = false;
  },
  // HEAVEN'S VERDICT (Paladin ultimate): needs an enemy inside d.range. He raises the shield (d.cast s); a giant golden shield manifests over the spot where the enemy STANDS NOW and falls for d.delay s
  // (it does not follow them: they can leave). The landing (verdictLand) hits whoever is inside d.radius px of that spot at that moment. The cast pose can be interrupted, the verdict still falls.
  heavensverdict(f, o, d){
    f.face = Math.sign(o.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast, root:true, noSlash:true, step:-1}));
    let gy = null; for(const p of G.P) if(o.x > p.x - 6 && o.x < p.x + p.w + 6 && p.y >= o.y - 6 && (gy == null || p.y < gy)) gy = p.y;   // the floor under them
    (G.verdicts = G.verdicts || []).push({src:f, x:o.x, y:gy == null ? o.y : gy, t:0, d, hit:false});
    G.pops.push({x:o.x, y:o.y - o.h - 22, txt:'JUDGED', life:.9});
  },
  // SACRED CHARGE (Paladin II): no aim. He braces behind the shield for d.windup s (rooted, vibrating), then charges forward for d.duration s (see sacredChargeStep below).
  sacredcharge(f, o, d){
    startSkillA(f, skillA(d, {time:d.windup + d.duration + .2, step:-1, windup:d.windup}));
    f.sc = {t:0, dir:f.face, d, target:null, hit:false};
  },
  // RED QUAD (Bear skill II): he hops on his red quad bike and drives straight the way he is facing (see atvStep).
  atv(f, o, d){
    startSkillA(f, skillA(d, {time:d.dur + .2, step:-1}));
    f.atv = {t:0, dir:f.face, d, hit:[], roll:0};
    bloomFx(f.x, f.y - 10, '#e9d9a8', 16, 180);
  },
  // SLAUGHTERHOUSE: needs the enemy CLOSE (d.grab px, see CAN below). If they are too far it does not cast at all (no cooldown spent).
  // Order: the hook chain flies out and wraps the enemy (d.deploy s), drags them in front of him (d.pull s), then he chops and bites them for d.duration s.
  // d.hits = damage beats {p = when (0..1 of the whole animation, same timing as the poses in art.js), dmg = damage multiplier}. At the end he heals d.heal x max HP.
  slaughterhouse(f, o, d){
    f.face = Math.sign(o.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.deploy + d.duration, root:true, noSlash:true}));
    f.slaughter = {target:o, t:0, deploy:d.deploy, pull:d.pull || .38, hold:d.hold || 46, duration:d.duration, heal:d.heal, ox:o.x, oy:o.y, kick:0,
                   hits:(d.hits || []).map(h => ({...h})).sort((a, b) => a.p - b.p),
                   chains:SL_CH.map(c => ({...c, landed:false, rope:Array.from({length:12}, () => ropeNode(f.x + f.face * c.sx, f.y + c.sy))}))};   // 3 chains (see slChains)
    o.capturedBy = f.idx; o.vx = o.vy = 0; o.atk = 0; o.stun = 0; o.rush = null; o.hk = null; o.skq = null; o.capRot = 0;
  },
  // GOO PUNCH (Bear skill I): instant, no animation. A 50 / 50 roll coats his body with GREEN (slow) or PURPLE (damage over time) goo (f.goo = {kind, i}). The cooldown does NOT start when he casts:
  // it is a `toggle` skill (cast = cooldown 0). The goo stays on him until a BASIC punch really lands on an enemy (missing keeps it): gooTransfer() moves it onto that enemy and only THEN starts d.cd.
  goo(f, o, d){
    const kind = Math.random() < .5 ? 'green' : 'purple', c = GOO_COL[kind];
    f.goo = {kind, i:f.K.skills.indexOf(d)};
    G.pops.push({x:f.x, y:f.y - f.h - 12, txt:kind === 'green' ? 'GREEN GOO' : 'PURPLE GOO', life:.7});
    G.rings.push({x:f.x, y:f.y - f.h / 2, life:.22});
    for(let i = 0; i < 16; i++) G.parts.push({x:f.x + (Math.random() - .5) * 22, y:f.y - Math.random() * f.h, vx:(Math.random() - .5) * 160, vy:-40 - Math.random() * 120, life:.5, col:c});
  },
  // STENCH (Putrid Stench): a TOGGLE. Press = the toxic cloud turns on and follows him. Press again = it turns off (then d.cd is the cooldown before he can turn it on again).
  // Enemies inside d.radius px take d.dps x their max HP per second and are slowed by d.slow (0.4 = 40% slower).
  // He keeps moving freely, but loses d.selfDps x his max HP per second while it is ON. If that takes him to 0 HP he DIES (it is a real KO).
  stench(f, o, d){
    if(f.stench){ if(f.stench.age > .3) endStench(f); return; }   // already on: this press turns it off
    startSkillA(f, skillA(d, {time:d.cast || .45}));
    f.stench = {age:0, d, acc:0, pt:0};
  },
  // SHADOW HOOK (Noctis I): aimed. A hook flies along the aim (d.range px, first enemy it touches). Hit = they are held, he VANISHES into shadow (d.vanish s), steps out BEHIND them and drives a blade into their back
  // (guaranteed backstab + ambush, because he is veiled), then backflips away and is veiled for d.veil s. A miss just reels the hook back. Phases (A.ph, art.js poses): 0 throw, 1 vanish, 3 stab, 4 backflip (5 = reel after a miss).
  shadowhook(f, o, d, ax, ay){
    startSkillA(f, skillA(d, {time:1, aimA:Math.atan2(Math.abs(ax), ay), ph:0, pp:0}));
    const m = Math.hypot(ax, ay) || 1;
    f.shd = {kind:'hook', d, A:f.A, ph:0, t:0, ax:ax / m, ay:ay / m, len:0, ox:f.x, oy:f.y - 30, x:f.x, y:f.y - 30, o:null, run:0, hit:false, fl:0};
    G.rings.push({x:f.x + ax / m * 18, y:f.y - 30 + ay / m * 18, life:.25}); G.shake = Math.max(G.shake, .1);                                              // the throw: a ring + a snap of dark sparks at his hand
    for(let i = 0; i < 10; i++) G.parts.push({x:f.x + ax / m * 18, y:f.y - 30 + ay / m * 18, vx:ax / m * (200 + Math.random() * 500) + (Math.random() - .5) * 160, vy:ay / m * (200 + Math.random() * 500) + (Math.random() - .5) * 160, life:.3, col:i % 2 ? '#5c6bff' : '#c9d0ff'});
  },
  // SHADOW REPLICATION (Noctis II): press = 3 shadows appear at random spots on the platforms (d.count). They stand still and cannot be hurt. While any are left the SAME button teleports him:
  // drag toward a shadow (the one closest to the aim is picked, a tap = the one ahead), release = instant teleport there. That shadow is used up, the others stay (up to d.life s).
  // The cooldown (d.cd) starts when the last shadow is gone. cast = short summon pose (s).
  replicate(f, o, d, ax, ay){
    if(f.shadows.length){ shadowJump(f, o, d, ax, ay); return; }
    startSkillA(f, skillA(d, {time:d.cast || .4})); f.veil = Math.max(f.veil, d.veil || 1.2);   // casting hides him for a moment
    const spots = randomSpots(d.count || 3, [f, o]);
    f.shadows = spots.map((p, i) => ({x:p.x, y:p.y, age:0, seed:Math.random() * 6.28, face:Math.sign(o.x - p.x) || 1, k:i}));
    G.shake = Math.max(G.shake, .12);
    spots.forEach(p => { G.rings.push({x:p.x, y:p.y - 26, life:.25}); G.waves.push({x:p.x, y:p.y - 2, r:46, life:.35, max:.35, col:'#8f95ff', fill:'#14172b'}); for(let i = 0; i < 9; i++) G.parts.push({x:p.x + (Math.random() - .5) * 14, y:p.y - Math.random() * 50, vx:(Math.random() - .5) * 200, vy:-Math.random() * 160, life:.45, col:['#5c6bff', '#0b0c10', '#c9d0ff'][i % 3]}); });
  },
  // PHANTOM ONSLAUGHT (Noctis ultimate): needs an enemy inside d.range (see CAN). Sequence: he appears BEHIND them (the enemy is locked from this moment: no move / attack / skills) ->
  // d.copies shadows jump up onto his back in a spread fan (d.gather s) -> they leap out around the target and CHAIN it up (d.chain s) -> he slashes without stopping, every d.tick s for d.frenzy s
  // (d.tickDmg each, no knockback), hopping around the target while the shadows hold the chains -> after d.windup s the finishing slash (d.finishDmg, the chains shatter, knockback) -> d.recover s.
  onslaught(f, o, d){
    const back = -(o.face || 1), R = d.radius || 60, ang = [180, 235, 270, 305, 0];   // 5 spots in a ring around the target: left, upper left, above, upper right, right
    const S = {target:o, d, t:0, cxo:o.x, cyo:o.y, back, ticks:0, tickT:0, sw:0, fin:false, finT:0, rb:false, hop:-1, chainK:0,
               tA:d.appear || .25, tG:(d.appear || .25) + (d.gather || .45), tC:(d.appear || .25) + (d.gather || .45) + (d.chain || .3),
               ring:ang.map(a => { const r = a * Math.PI / 180; return {dx:Math.cos(r) * R, dy:Math.min(Math.sin(r) * R * .95 - 8, -6)}; }),
               copies:Array.from({length:d.copies || 5}, (_, i) => ({px:0, py:0, ppx:0, ppy:0, a:0, seed:Math.random() * 6.28, i}))};
    S.tF1 = S.tC + (d.frenzy || 1.5); S.tW1 = S.tF1 + (d.windup || .3); S.tRec = d.recover || .35; S.total = S.tW1 + S.tRec;
    S.home = {x:Math.max(24, Math.min(W - 24, o.x + back * (o.w / 2 + f.w / 2 + 14))), y:o.y};     // where he appears (behind them) and returns for the finish
    const hop = (dx, dy) => ({x:Math.max(24, Math.min(W - 24, o.x + dx)), y:o.y + dy}), side = o.w / 2 + f.w / 2 + 8;
    S.hops = [hop(back * side, 0), hop(-back * side, 0), hop(back * 26, -38), hop(-back * 26, -38)];   // close spots he jumps between while slashing
    startSkillA(f, skillA(d, {time:S.total, root:true, ph:4, pp:0, sw:0}));
    f.onsl = S;
    G.vfx = {src:f.idx, x:o.x, y:o.y, oh:o.h, t0:G.t, tV:null, tF:null, tDie:null, dur:d.windup || .3, exec:false, ground:o.y};   // the execution show (dark screen + guillotine), lives on its own so it can finish even if they are KO'd
    o.capturedBy = f.idx; o.vx = o.vy = 0; o.atk = 0; o.stun = 0; o.rush = null; o.hk = null; o.skq = null; o.capRot = 0; o.charging = false; o.chg = 0;
    blinkTo(f, S.home.x, S.home.y, o);
    f.vx = f.vy = 0; f.gr = false;
    S.back0 = {x:f.x, y:f.y};
    S.copies.forEach(c => { c.px = c.ppx = f.x; c.py = c.ppy = f.y; });
  },
  // SINGULARITY (Umbra I): ground-targeted. He reaches out (d.cast s, the spot is marked), a tiny black hole forms there (d.form s) and for d.pull s drags enemies inside d.radius toward it, then it COLLAPSES (singStep).
  singularity(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:(d.cast || .4) + .25, root:true, tgx:g.x}));
    f.sing = {x:g.x, gy:g.y, cy:g.y - (d.lift || 50), t:0, hit:false, d, dir:f.face, hid:++HID};
  },
  // SHADOW STEP (Umbra II): dissolve into smoke, appear at the chosen spot. Leaves an afterimage, short dodge window, +1 fragment.
  shadowstep(f, o, d, ax, ay, m){
    const q = stepDest(f, o, d, ax, ay, m); if(!q) return;
    f.afterimg = {x:f.x, y:f.y, face:f.face, t:0, life:.7};
    const smoke = (x, y) => { G.rings.push({x, y:y - f.h / 2, life:.25}); for(let i = 0; i < 14; i++) G.parts.push({x:x + (Math.random() - .5) * 16, y:y - Math.random() * f.h, vx:(Math.random() - .5) * 260, vy:-Math.random() * 220, life:.5, col:i % 2 ? '#6a3cff' : '#0a0614'}); };
    smoke(f.x, f.y);
    f.x = q.x; f.y = q.y; f.vx = f.vy = 0; f.gr = true; f.jumps = 2; f.drop = 0;
    f.face = Math.sign(o.x - f.x) || f.face;
    f.atk = 0; f.A = f.base || f.K.basic; f.rush = null; f.hk = null;
    f.inv = Math.max(f.inv, d.evade || .3);                      // dodge window only: it runs out
    smoke(f.x, f.y);
    hungerGain(f);
  },
  // LIGHTNING STEP (Fulminar I): he turns into a ball of lightning (invulnerable, much faster, can jump, no attacks / skills). See lightStep. Press the skill again to cancel early.
  lightningstep(f, o, d){
    f.atk = 0; f.A = f.base || f.K.basic; f.rush = null; f.hk = null; f.charging = false; f.chg = 0; f.jumps = 2;
    f.ls = {t:0, d, hid:++HID, hitT:0};
    f.inv = Math.max(f.inv, d.dur + .1);
    G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25}); G.waves.push({x:f.x, y:f.y - f.h / 2, r:60, life:.25, max:.25, col:'#7df3ff', fill:'#00e5ff'});
    FulFx.stepIn(f);
  },
  // EXPLOSIVE SHOT (Caliber I): arc-aimed lob (see lobAim / lobStep / bombBlast). Short rooted wind-up (d.cast s); the shell leaves at d.windup s. (This handler was missing, so the skill never fired.)
  lobshot(f, o, d, ax, ay, m){
    const a = lobAim(f, o, d, ax, ay, m);
    f.face = a.dir;
    startSkillA(f, skillA(d, {time:d.cast, root:true, lobAng:clampN(Math.atan2(-a.vy, Math.abs(a.vx)), .2, 1.3)}));
    f.lob = {t:0, at:d.windup, d, a};
  },
  // WINTER'S GRASP (Zerathis I): ground-targeted. He marks the spot (cast pose), the ground freezes for d.warn s (the warning), then ice spikes erupt (graspStep).
  wintergrasp(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast || .5, cd:d.cast || .5, root:true, tgx:g.x}));
    G.iceZ.push({kind:'grasp', src:f, d, x:g.x, gy:g.y, t:0, hid:++HID});
  },
  // CRYSTAL COFFIN (Zerathis II): ground-targeted. After d.form s every enemy inside d.radius is walled in and immobilized for d.trap s, then the ice shatters (coffinStep).
  crystalcoffin(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast || .45, cd:d.cast || .45, root:true, tgx:g.x}));
    G.iceZ.push({kind:'coffin', src:f, d, x:g.x, gy:g.y, t:0, hid:++HID});
  },
  // DIMENSIONAL IMPALE (Errata I): ground-targeted. A giant glitching mirror shard materializes above the aimed spot (d.fall s), crashes down (area damage), then stays embedded for d.duration s.
  // While it stands, simply WALKING INTO its area makes her step in automatically and reappear at a random valid spot on the map (dimEnter, checked in impaleStep). Only she can use it.
  dimimpale(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast || .45, cd:d.cast || .45, root:true, tgx:g.x}));
    G.errZ.push({kind:'impale', src:f, d, x:g.x, gy:g.y, t:0, hid:++HID, up:false, enterCd:0, flash:0});
  },
  // SHATTERED GRAVITY (Errata II): ground-targeted. A gravitational distortion forms at the aimed spot and, for d.duration s, drifts every enemy inside d.radius toward its center (gravityStep).
  // The pull is a drift added on top of their own movement (d.pull px/s, stronger near the center): it is slower than a normal walk, so they can still move and escape.
  shatteredgravity(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast || .5, cd:d.cast || .5, root:true, tgx:g.x}));
    G.errZ.push({kind:'gravity', src:f, d, x:g.x, gy:g.y, cy:g.y - (d.lift || 34), t:0, hid:++HID});
  },
  // REWIND (Errata I, glitch rework): no aim. Marks her spot now; after d.dur s she is snapped back to it, heals part of the HP lost in between and bursts around the mark. See rewindStep.
  rewind(f, o, d){
    startSkillA(f, skillA(d, {time:d.cast || .35, root:true}));
    f.rw = {t:0, x:f.x, y:f.y, hp:f.hp, d};
    G.pops.push({x:f.x, y:f.y - f.h - 22, txt:'MARKED', life:.6}); glitchPuff(f.x, f.y - 26, 12);
  },
  // CORRUPTED SECTOR (Errata II, glitch rework): ground-targeted (groundAim). A corrupted patch of floor that slows and ticks every enemy standing in it. See sectorStep.
  corruptedsector(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast || .45, root:true, tgx:g.x}));
    G.errZ.push({kind:'sector', src:f, d, x:g.x, gy:g.y, t:0, hid:++HID});
  },
  // ETERNAL ICE AGE (Zerathis ultimate): d.cast s of casting (rooted, a hit interrupts it), then the arena freezes over for d.duration s (iceAgeStep).
  iceage(f, o, d){
    startSkillA(f, skillA(d, {time:d.cast, cd:d.cast, root:true}));
    f.ice = {ph:'cast', t:0, d, acc:{}};
  },
  // NO STRINGS DETACHED (Pellorin I): the string is cut from his hand (it stays on the puppet), the puppet shoots it along the aim, it PIERCES every enemy on the line (one hit each, no knockback),
  // then it retracts and reconnects to his hand. Drag to aim (from the puppet); a tap = at the enemy if he is in range, else straight ahead. See pnsStep.
  nostrings(f, o, d, ax, ay, m){
    const P = f.pup, sc = P ? P.sc : 1, px = P ? P.x : f.x + f.face * 46, py = (P ? P.y - (P.an ? P.an.lift : 0) : f.y) - 12 * sc;
    let dx = ax, dy = ay;
    if(m == null){ const ex = o.x - px; if(Math.abs(ex) <= d.range && ex * f.face > -30){ dx = ex; dy = (o.y - o.h / 2) - py; } else { dx = f.face; dy = 0; } }   // tap: at the enemy, else ahead
    const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    if(Math.abs(dx) > .12) f.face = dx > 0 ? 1 : -1;
    const T = d.wind + 2 * d.range / d.speed + (d.hold || .04) + d.reconnect;
    startSkillA(f, skillA(d, {time:T, cd:T, noSlash:true}));
    const a0 = Math.atan2(dy, dx), N = d.strings || 10, ang = Array.from({length:N}, () => ({a:a0 + (Math.random() - .5) * (d.fan || 1), L:1 - (d.lenVar || 0) * Math.random()}));   // one string per finger, each in a RANDOM direction inside the fan around the aim, with a random length
    f.ns = {t:0, d, px, py, dx, dy, tip:0, ph:'wind', done:false, con:0, T, ang, hid:++HID};
  },
  // THE FINAL CURTAIN (Pellorin ultimate): the puppet swells into the monster WHERE IT STANDS and becomes the fighter's body (you steer it). Pellorin rises above his own platform and dances, untouchable.
  // See fcStep / endFC above and art.js fcDraw. The beast's combo + numbers: skills.js ultimate.combo.
  finalcurtain(f, o, d){
    const hpl = platBelow(f.x, f.y - 4) || G.P[0], bx = clampN(f.x, hpl.x + d.w / 2 + 6, hpl.x + hpl.w - d.w / 2 - 6);   // the monster rises where Pellorin stands (he is inside it)
    f.ge = f.ns = null; f.rush = null;
    const P = f.pup;
    const S = {d, t:0, hp:d.hp, max:d.hp, hpSave:f.hp, w0:f.w, h0:f.h, base0:f.base || f.K.basic, x0:f.x, y0:f.y, hid:++HID, used:[false, false],
      px0:P ? P.x : f.x, py0:P ? P.y : f.y};   // px0 / py0 = where the puppet was (art.js: it is pulled into him as the monster swells)
    f.fc = S;
    f.base = {time:.5, cd:.5, reach:60, hitFrom:.2, hitTo:.08, dmg:1, noSlash:true, combo:d.combo}; f.A = f.base; f.atk = 0; f.atkCd = .15; f.cs = 0; f.comboT = 0;
    f.w = d.w; f.h = d.h; f.x = bx; f.y = hpl.y; f.vx = f.vy = 0; f.gr = true; f.jumps = 2; f.hp = FC_HP; f.face = Math.sign(o.x - bx) || f.face;
    if(f === G.f[G.me]) Ctl.skAim = [0, 1, 2].map(i => !!(slotDef(f, i) || {}).aim);   // my buttons I + II are the monster's skills now (button I = drag to aim)
    G.rings.push({x:bx, y:hpl.y - 40, life:.35}); G.shake = Math.max(G.shake, .35); G.pops.push({x:f.x, y:f.y - 150, txt:d.name, life:1.2});
    for(let i = 0; i < 34; i++) G.parts.push({x:bx + (Math.random() - .5) * 30, y:hpl.y - Math.random() * 40, vx:(Math.random() - .5) * 640, vy:-Math.random() * 480, life:.7, col:['#efe3c8', '#5b2a6e', '#ffd479', '#8a0f1f'][i % 4]});
  },
  // SAVAGE LEAP (Pellorin's monster, skill I): aimed ground spot (groundAim, drag the button = aim, let go = jump). Crouch d.wind s (planted, a hit cancels it) -> arc to the spot -> landing shockwave (see blStep) -> d.land s recover.
  beastleap(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    const dist = Math.abs(g.x - f.x), T0 = d.wind || .32, T1 = clampN(.42 + dist / 900, .5, .85), T2 = d.land || .4, T = T0 + T1 + T2;
    startSkillA(f, skillA(d, {time:T, cd:T, root:true, f0:T0 / T, f1:(T0 + T1) / T}));
    f.bl = {t:0, d, x0:f.x, y0:f.y, x1:g.x, y1:g.y, T0, T1, T2, T, H:130 + dist * .2 + Math.max(0, g.y - f.y) * .3, up:false, hit:false, hid:++HID};
  },
  // THE TANTRUM (Pellorin's monster, skill II): it grabs the nearest enemy by the FEET (inside d.grab px), lifts him, then smashes him into the ground on one side, then the other (d.slams times, last one throws him). See tnStep.
  beasttantrum(f, o, d){
    const v = tnTarget(f, o, d); if(!v) return;
    f.face = Math.sign(v.x - f.x) || f.face;
    const T = d.reach + d.lift + d.slams * (d.slamT + d.hold) + (d.recover || .35);
    startSkillA(f, skillA(d, {time:T, cd:T, root:true}));
    f.tn = {t:0, d, o:v, ph:'reach', pt:0, k:0, x0:f.x, ox:v.x, oy:v.y, hid:++HID, vx:v.x, vy:v.y, rot:0, T};
  },
  // THE GRAND ENTRANCE (Pellorin II): ground-targeted. After a short wind-up the puppet LEAPS in an arc to the aimed spot and stomps: everyone inside d.radius takes damage + knockback away from the impact. No other effect. See geStep.
  grandentrance(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    const P = f.pup, x0 = P ? P.x : f.x + f.face * 46, y0 = P && P.plat ? P.plat.y : f.y, dir = Math.sign(g.x - x0) || f.face;
    f.face = Math.sign(g.x - f.x) || f.face;
    const T = d.wind + d.fly + d.recover;
    startSkillA(f, skillA(d, {time:T, cd:T, noSlash:true}));
    f.ge = {t:0, d, x0, y0, tx:g.x, gy:g.y, x:x0, y:y0, ph:'wind', dir, T, hid:++HID};
  },
  // RECOIL ESCAPE (Caliber II): no aim. Short wind-up (d.wind s, rooted), then hops BACKWARD (negative lunge) and fires a burst of bullets behind him mid-air. At d.flipAt he flips to face forward (now facing his enemy). Lands normally. See recoilStep.
  recoilescape(f, o, d){
    const T = d.wind + .65;   // wind-up + rough air time (the actual air time is physics-driven)
    startSkillA(f, skillA(d, {time:T, cd:T, root:false, lunge:-(d.dist || 320), lungeP:(d.wind || .18) / T, hop:(d.hop || 680)}));
    f.re = {t:0, d, fired:0, flipped:false, total:T, fdir:f.face};   // fdir = the way he faces at the cast (toward the enemy): the burst goes that way
    tacticalReload(f);
    f.A.lunged = false;   // allow the hop + lunge to trigger
    f.lunged = false;
  },
  // BULLET RAIN (Caliber ultimate): drag to aim a wide ground zone (groundAim). He fires a burst upward (cast s, rooted), then after a delay `d.delay` s dense shrapnel rains down in random order across the zone. See bulletRainStep.
  bulletrain(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast, root:true}));
    CFX.ring(f.x, f.y - 28, 100, 14, .45, '#ffd77a', 3); CFX.flash(f.x, f.y - 28, 22, .25); CFX.ring(f.x, f.y, 8, 70, .4, '#d8c9a0', 2, .25); G.pops.push({x:f.x, y:f.y - f.h - 30, txt:'BULLET RAIN', life:.8});
    const n = d.bullets || 14, hw = d.halfW || 140, xs = [];
    for(let i = 0; i < n; i++) xs.push(g.x - hw + (i + .5) / n * 2 * hw + (Math.random() - .5) * hw / n * 1.4);
    for(let i = n - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; }   // random order
    const start = d.cast + (d.delay || .5), g0 = d.gap || .1; let at = start; const hits = [];
    xs.forEach((x, i) => { hits.push({x, at, done:false}); at += g0 * (1.5 - .7 * (n > 1 ? i / (n - 1) : 0)); });   // CRESCENDO: the gaps shrink from 1.5x to .8x of `gap` (slow start, a flood at the end; stays above the .15 s hit-immunity so every impact can land)
    if(d.final){ at += .12; hits.push({x:g.x, at, done:false, big:true}); }                                    // FINAL SALVO: one heavy shell on the centre of the zone
    f.br = {x:g.x, gy:g.y, t:0, d, hid:++HID, hits, total:at + .4};
  },
  // SKYFALL (Fulminar II): drag to pick a ground spot. He raises a hand (`cast` s, the circle is marked on the ground), then `strikes` lightning bolts rain down over the circle one after another.
  skyfall(f, o, d, ax, ay, m){
    const g = groundAim(f, o, d, ax, ay, m); if(!g) return;
    f.face = Math.sign(g.x - f.x) || f.face;
    startSkillA(f, skillA(d, {time:d.cast, root:true}));
    const n = d.strikes, xs = [];
    for(let i = 0; i < n; i++) xs.push(g.x - d.radius + (i + .5) / n * 2 * d.radius + (Math.random() - .5) * d.radius / n);
    for(let i = n - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; }   // random order
    f.sky = {x:g.x, gy:g.y, t:0, d, hid:++HID, hits:xs.map((x, i) => ({x, at:d.cast + i * d.gap, done:false})), total:d.cast + n * d.gap + .4};
    FulFx.skyStart(f, g);
  },
  // STORM OF RUIN (Fulminar ultimate): a typhoon covers the arena for `dur` s. Bolts hit random spots (no warning), more often near the enemy, faster and faster. See stormStep.
  stormofruin(f, o, d){
    startSkillA(f, skillA(d, {time:d.cast, root:true}));
    f.storm = {t:0, d, hid:++HID, next:d.cast + .25, ph:0};
    G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'STORM OF RUIN', life:1.1});
    FulFx.stormStart(f);
  },
  // SYSTEM OVERRIDE (Errata ultimate): d.cast s of casting (she can MOVE while casting, a hit fizzles it), then d.dur s of corrupted reality: scrambled enemy controls, false platforms,
  // glitch teleports and a collapsing mirror dimension. See stepSysOv below (G.sov holds the whole state).
  sysoverride(f, o, d){
    startSkillA(f, skillA(d, {time:d.cast, cd:d.cast, root:false}));   // NOT rooted: she can walk and jump while she casts (no attacks / skills until the cast ends; a hit still fizzles it)
    const Z = G.sov = {src:f, d, t:0, age:0, ph:'cast', saved:[], fakes:[], swapT:0};
    makeSovFx(Z);
    G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'SYSTEM OVERRIDE', life:1.1});
  },
  // GIANT SHICKA (Bear ultimate): no aim. 3 phases:
  //   Phase 1 'emerge' (d.emerge s): a crystal ice block grows out of the floor, shakes and cracks (golden light leaks out), then bursts. Giant Shicka is made of ICE.
  //   Phase 2 'rise'   (d.rise   s): Giant Shicka floats upward above the arena.
  //   Phase 3 'stomp'  (d.stomp  s): free-falls belly-down, slams the ground. On landing a massive shockwave spreads along the floor.
  //   The shockwave only hits grounded enemies (dodge by being airborne). d.swR = max shockwave radius, d.swSpd = spread px/s.
  //   G.gs holds the whole state; Bear is rooted for the full cast duration.
  giantshicka(f, o, d){
    const my = G.P.find(p => p.main) || G.P[0];
    const cx = W / 2, gy = my.y;
    const T = (d.emerge || 1.4) + (d.rise || 1.0) + (d.stomp || 1.1);
    startSkillA(f, skillA(d, {time:T, cd:T, root:true, noSlash:true}));
    G.gs = {src:f, d, t:0, ph:'emerge', cx, gy, iceK:0, grow:0, age:0, mist:[], cracks:[], swR:0, swDone:false, hid:++HID,
      shY: gy - 40,   // Shicka's current Y (feet)
      shX: cx,
      iceChunks: []
    };
    G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'GIANT SHICKA!', life:1.3});
    G.shake = Math.max(G.shake, .18);
  },

  // ABYSSAL CARESS (Umbra ultimate): see caressStep. A rift opens under the enemy, a colossal shadow ENTITY rises out of it from behind them, holds them up in one hand and slowly STROKES them with the other.
  caress(f, o, d){
    const c1 = d.rift, c2 = c1 + d.rise, c3 = c2 + d.lift, c4 = c3 + d.strokes * d.strokeT, c5 = c4 + d.finale, c6 = c5 + d.slam, total = c6 + d.sink;
    startSkillA(f, skillA(d, {time:total, root:true, ph:0, pp:0, sp:0}));
    const gy = groundAt(o.x, o.y);
    f.uent = {target:o, d, b:Math.sign(o.x - f.x) || f.face, t:0, c1, c2, c3, c4, c5, c6, total, x:o.x, gy:gy == null ? o.y : gy, hasGround:gy != null, y0:o.y, up:0, rise:0, sp:0, si:0, press:0, alpha:0, riftK:0, grabbed:false, emp:false, tickN:0, pressed:false, slammed:false, hid:++HID};
    f.vx = 0;
  }
};
const ssupported = (x, y) => G.P.some(p => x > p.x + 8 && x < p.x + p.w - 8 && p.y >= y - 24);   // is there a platform under this x (at or below y)?
function randomSpots(n, avoid){   // n random spots on random platforms (wider = likelier), away from each other and from the fighters
  const out = [], tot = G.P.reduce((a, p) => a + p.w, 0);
  for(let i = 0; i < n; i++){
    let best = null, bd = -1;
    for(let t = 0; t < 40; t++){
      let r = Math.random() * tot, pl = G.P[0];
      for(const p of G.P){ if((r -= p.w) <= 0){ pl = p; break; } }
      const c = {x:pl.x + 16 + Math.random() * Math.max(1, pl.w - 32), y:pl.y};
      const dmin = Math.min(...[...out, ...avoid].map(q => Math.hypot(q.x - c.x, (q.y - c.y) * .6)), 999);
      if(dmin > bd){ bd = dmin; best = c; }
      if(dmin > 80) break;                                          // good enough: spread out
    }
    out.push(best);
  }
  return out;
}
function blinkTo(f, x, y, o){   // like blink() but to an exact spot (smoke + rings at both ends, art.js draws the streak)
  const ox = f.x, oy = f.y, mid = f.h / 2;
  const puff = (px, py) => { G.rings.push({x:px, y:py - mid, life:.25}); for(let i = 0; i < 10; i++) G.parts.push({x:px, y:py - mid, vx:(Math.random() - .5) * 420, vy:(Math.random() - .5) * 420, life:.4, col:f.c.color}); };
  puff(ox, oy);
  f.x = Math.max(24, Math.min(W - 24, x)); f.y = y;
  if(o) f.face = Math.sign(o.x - f.x) || f.face;
  f.blinkT = G.t; f.blinkDx = ox - f.x;
  puff(f.x, f.y);
}
function shadowJump(f, o, d, ax, ay){   // teleport to the shadow closest to the aim (tap = ahead), instantly. That shadow is used up.
  const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
  let bi = 0, bs = -9;
  f.shadows.forEach((q, i) => { const dx = q.x - f.x, dy = q.y - f.y, L = Math.hypot(dx, dy) || 1, sc = (dx * ax + dy * ay) / L - L / 6000; if(sc > bs){ bs = sc; bi = i; } });
  const q = f.shadows.splice(bi, 1)[0];
  f.atk = 0; f.A = f.base || f.K.basic; f.comboT = 0; f.rush = null; f.hk = null;
  blinkTo(f, q.x, q.y, o);
  G.waves.push({x:q.x, y:q.y - 26, r:58, life:.25, max:.25, col:'#c9d0ff', fill:'#5c6bff'}); G.shake = Math.max(G.shake, .1);   // he steps out of the shadow with a shock ring
  f.vx = f.vy = 0; f.gr = true; f.jumps = 2; f.drop = 0; f.inv = Math.max(f.inv, .12);
  for(let i = 0; i < 8; i++) G.parts.push({x:q.x + (Math.random() - .5) * 14, y:q.y - Math.random() * 50, vx:(Math.random() - .5) * 260, vy:-Math.random() * 200, life:.4, col:'#0b0c10'});   // the shadow dissolves
  f.veil = Math.max(f.veil, d.swapVeil || 1);   // out of the shadow, veiled: his next hit is an ambush
  if(!f.shadows.length) shadowsGone(f, d);
}
function shadowsGone(f, d){ const i = f.K.skills.indexOf(d); if(i >= 0) f.sk[i].cd[0] = d.cd || 12; }   // last shadow used / expired: now the cooldown starts
function shadowTick(f, dt){
  if(!f.shadows.length) return;
  const d = f.K.skills.find(q => q && q.kind === 'replicate'), life = (d && d.life) || 30;
  f.shadows.forEach(q => q.age += dt);
  const n = f.shadows.length; f.shadows = f.shadows.filter(q => q.age < life);
  if(!f.shadows.length && n && d) shadowsGone(f, d);
}
function endShadowHook(f, keep){   // release the enemy (if latched) and finish the skill
  const S = f.shd; if(!S) return;
  if(S.o && S.o.capturedBy === f.idx){ S.o.capturedBy = null; S.o.capRot = 0; }
  f.shd = null;
  if(!keep){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .2); }
}
function shadowHookStep(f, o, dt){
  const S = f.shd, d = S.d, A = S.A; S.t += dt;
  f.in.l = f.in.r = 0; f.atk = 1;
  if(f.stun > 0 || o.inv > .5 && S.ph > 0 && S.ph < 4){ endShadowHook(f); return; }   // he got hit / the enemy was knocked out: cut
  const kin = () => { f.vx = f.vy = 0; f.gr = false; };
  if(S.ph === 0 || S.ph === 5){        // hook flies out (0), or reels back after a miss (5)
    S.ox = f.x; S.oy = f.y - 30; f.vx = approach(f.vx, 0, 3000 * dt);
    A.ph = 0; A.pp = 0;
    if(S.ph === 0){
      const total = d.speed * dt, n = Math.max(1, Math.ceil(total / 10)); let hit = false;
      for(let i = 0; i < n && !hit; i++){
        S.len = Math.min(d.range, S.len + total / n); S.x = S.ox + S.ax * S.len; S.y = S.oy + S.ay * S.len;
        if(i === 0 && Math.random() < .8) G.parts.push({x:S.x, y:S.y, vx:(Math.random() - .5) * 60, vy:(Math.random() - .5) * 60, life:.22, col:Math.random() < .5 ? '#5c6bff' : '#9b1c27'});   // the hook leaves a glowing trail
        if(o.inv <= 0 && o.capturedBy == null && S.x + d.r > o.x - o.w / 2 && S.x - d.r < o.x + o.w / 2 && S.y + d.r > o.y - o.h && S.y - d.r < o.y) hit = true;
      }
      if(hit){
        if(o.K.passive && (o.K.passive.kind === 'falseExistence' || o.K.passive.kind === 'errorCorrection') && falseExistence(o, f, {A})){ S.ph = 5; return; }   // it hooked an illusion
        S.ph = 1; S.o = o; S.d0 = Math.hypot(o.x - f.x, o.y - f.y) || 1; S.t = 0;
        o.capturedBy = f.idx; o.capRot = 0; o.vx = o.vy = 0; o.atk = 0; o.stun = 0; o.rush = null; o.hk = null; o.skq = null; o.charging = false; o.chg = 0;   // the hook latches: they cannot act until the kick lands
        G.rings.push({x:o.x, y:o.y - o.h / 2, life:.25}); G.shake = Math.max(G.shake, .18); G.hs = Math.max(G.hs || 0, .05);   // LATCH: the hook bites in (small freeze + shake)
        for(let i = 0; i < 12; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:(Math.random() - .5) * 420, vy:(Math.random() - .5) * 420, life:.35, col:i % 2 ? '#9b1c27' : '#c9d0ff'});
        G.pops.push({x:o.x, y:o.y - o.h - 14, txt:'MARKED', life:.6});
      }else if(S.len >= d.range){ S.ph = 5; G.rings.push({x:S.x, y:S.y, life:.2}); }
    }else{
      S.len -= d.speed * 1.5 * dt; if(S.len <= 0){ endShadowHook(f); return; }
      S.x = S.ox + S.ax * S.len; S.y = S.oy + S.ay * S.len;
    }
    return;
  }
  if(S.ph === 1){                      // VANISH: the hook locks on, he dissolves into shadow where he stands and steps out BEHIND the enemy
    kin(); f.veil = Math.max(f.veil, .6); const V = d.vanish || .16; A.ph = 1; A.pp = Math.min(1, S.t / V);
    S.ox = f.x; S.oy = f.y - 30; S.x = o.x; S.y = o.y - o.h / 2; f.face = Math.sign(o.x - f.x) || f.face;
    if(Math.random() < .7) G.parts.push({x:f.x + (Math.random() - .5) * 14, y:f.y - Math.random() * 50, vx:(Math.random() - .5) * 120, vy:-Math.random() * 120, life:.3, col:Math.random() < .5 ? '#0b0c10' : '#5c6bff'});
    if(S.t >= V){
      const gap = o.w / 2 + f.w / 2 + 6; let bx = o.x - (o.face || 1) * gap;                // behind them = the side opposite the way they face
      if(!ssupported(bx, o.y)) bx = o.x + (o.face || 1) * gap;                                // no floor back there: the other side (the stab still counts as a backstab)
      blinkTo(f, bx, o.y, o); S.ph = 3; S.t = 0; A.ph = 3; A.pp = 0;
    }
    return;
  }
  if(S.ph === 3){                      // STAB: a short wind-up, then one thrust into the back (the hit lands at 45% of it)
    kin(); f.veil = Math.max(f.veil, .3); const T = d.stab || .26; A.ph = 3; A.pp = Math.min(1, S.t / T); f.face = Math.sign(o.x - f.x) || f.face;
    if(!S.hit && A.pp >= .45){
      S.hit = true; o.capturedBy = null; o.capRot = 0;
      hurt(o, {c:f.c, A:{...A, sure:true}, face:f.face, src:f});
      for(let i = 0; i < 12; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:f.face * Math.random() * 420, vy:(Math.random() - .7) * 300, life:.4, col:i % 3 ? '#9b1c27' : '#c9d0ff'});
      G.waves.push({x:o.x, y:o.y - o.h / 2, r:60, life:.22, max:.22, col:'#c9d0ff', fill:'#5c6bff'}); G.cuts.push({x:o.x, y:o.y - o.h / 2, a:-.2 * f.face, len:64, life:.25, max:.25, big:true});
      if(!f.shd) return;
    }
    if(S.t >= T){
      S.ph = 4; S.t = 0; A.ph = 4; A.pp = 0;
      const away = -(Math.sign(o.x - f.x) || f.face), vy = d.flipUp || 520, air = 2 * vy / GRAV;   // backflip away from the enemy, land somewhere with ground under it
      let vx = 0; for(const q of [away * (d.flip || 340), away * (d.flip || 340) * .55, -away * (d.flip || 340) * .55, 0]){ if(ssupported(f.x + q * air, f.y)){ vx = q; break; } }
      f.vx = vx; f.vy = -vy; f.gr = false; S.air = air;
      f.veil = Math.max(f.veil, d.veil || 1.4);                 // he slips away into the dark: his next hit is an ambush
    }
    return;
  }
  // BACKFLIP: normal physics (gravity, landing); ends when he lands
  A.ph = 4; A.pp = Math.min(1, S.t / (S.air || .45));
  if((S.t > .12 && f.gr) || S.t > (S.air || .45) + .6) endShadowHook(f);
}
function endOnslaught(f, abort){
  const S = f.onsl; if(!S) return;
  if(G.vfx && G.vfx.tF == null && G.vfx.tDie == null) G.vfx.tDie = G.t;
  f.onsl = null; f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .25);
  if(S.target && S.target.capturedBy === f.idx){ S.target.capturedBy = null; S.target.capRot = 0; }
}
function onslaughtStep(f, o, dt){
  const S = f.onsl, d = S.d; S.t += dt; o = S.target;
  f.vx = f.vy = 0; f.in.l = f.in.r = 0; f.gr = false; f.atk = S.total - S.t + .05; f.stun = 0;
  o.vx = o.vy = 0; o.atk = 0; o.x = S.cxo; o.y = S.cyo; if(!S.fin) o.capturedBy = f.idx;
  const A = f.A, cl = (v, a, b) => Math.max(a, Math.min(b, v)), ez = u => u * u * (3 - 2 * u), lp = (a, b, k) => a + (b - a) * k;
  const cut = (x, y, big) => G.cuts.push({x, y, a:Math.random() * Math.PI, len:(big ? 70 : 34) + Math.random() * 26, life:big ? .3 : .16, max:big ? .3 : .16, big});
  const tx = S.cxo, ty = S.cyo - o.h / 2, bx = S.back0.x, by = S.back0.y;
  if(!S.said){ S.said = true; G.pops.push({x:o.x, y:o.y - o.h - 26, txt:d.sayStart || 'BOUND', life:1.1}); G.shake = Math.max(G.shake, .2); G.hs = Math.max(G.hs || 0, .12); }   // he appears: the sentence is read
  // ---- the shadows: pop out of the ground, jump onto his back in a fan, leap to the ring around the target, then hold the chains ----
  S.copies.forEach((c, i) => {
    c.ppx = c.px; c.ppy = c.py; const n = S.copies.length, mid = (n - 1) / 2, r = S.ring[i % S.ring.length], rx = S.cxo + r.dx, ry = S.cyo + r.dy;
    const kx = bx + S.back * (8 + (mid - Math.abs(i - mid)) * 5), ky = by - 30 + (i - mid) * 13;   // spot on his back (a spread fan)
    let x, y, a = 1;
    if(S.t < S.tA){ a = 0; x = bx; y = by; }
    else if(S.t < S.tG){ const u = cl((S.t - S.tA - i * .05) / .24, 0, 1); a = cl((S.t - S.tA - i * .05) / .08, 0, 1); x = lp(bx + (i - mid) * 34, kx, ez(u)); y = lp(by, ky, ez(u)) - Math.sin(Math.PI * u) * 34; }
    else if(S.t < S.tC){ const u = cl((S.t - S.tG - i * .03) / ((d.chain || .3) * .6), 0, 1); x = lp(kx, rx, ez(u)); y = lp(ky, ry, ez(u)) - Math.sin(Math.PI * u) * 30; }
    else { x = rx + Math.sin(S.t * 18 + c.seed) * (S.fin ? 0 : 1.2); y = ry + Math.cos(S.t * 15 + c.seed) * (S.fin ? 0 : 1.2); }   // holding the chain: little tugs
    c.px = x; c.py = y; c.a = S.fin ? Math.max(0, 1 - (S.t - S.finT) / (S.tRec * .8)) : a;
  });
  S.chainK = S.fin ? 0 : cl((S.t - S.tG - (d.chain || .3) * .35) / ((d.chain || .3) * .65), 0, 1);   // chains grow from the shadows to the target
  // ---- Noctis ----
  if(S.t < S.tG){ A.ph = 4; A.pp = S.t / S.tG; }                  // appears, shadows jump on his back (arms flung back)
  else if(S.t < S.tC){ A.ph = 5; A.pp = (S.t - S.tG) / (S.tC - S.tG); }   // throws the chains
  else if(S.t < S.tF1){                                           // FRENZY: nonstop slashing, he hops between spots close to the target
    A.ph = 0; A.sw = S.sw; A.pp = S.tickT / (d.tick || .09);
    S.tickT += dt;
    if(S.tickT >= (d.tick || .09)){
      S.tickT = 0; S.ticks++; S.sw ^= 1;
      let h; do h = Math.floor(Math.random() * S.hops.length); while(h === S.hop); S.hop = h;
      const q = S.hops[h], px = f.x;
      f.x = Math.max(24, Math.min(W - 24, q.x)); f.y = q.y; f.face = Math.sign(o.x - f.x) || f.face; f.blinkT = G.t; f.blinkDx = px - f.x;
      cut(o.x + (Math.random() - .5) * 14, o.y - o.h / 2 + (Math.random() - .5) * 20, false); cut(o.x + (Math.random() - .5) * 24, o.y - o.h / 2 + (Math.random() - .5) * 34, false);   // two crossing cuts per beat
      const tk = {...A, dmg:d.tickDmg, kbx:0, kby:0, stunx:1, shake:.3, noShake:false, noHitstop:true, hitstop:0};
      hurt(o, {c:f.c, A:tk, face:Math.sign(o.x - f.x) || f.face, src:f});
      if(f.onsl !== S) return;                                      // the hit KO'd them / hit an illusion: handled
      o.capturedBy = f.idx; o.stun = 0; o.inv = 0;
    }
  }else if(S.t < S.tW1){            // WIND-UP: he returns behind them and raises both blades (the chains stay tight)
    A.ph = 1; A.pp = (S.t - S.tF1) / (d.windup || .3);
    if(G.vfx) G.vfx.tV = G.vfx.tV ?? G.t;
    if(!S.rb){ S.rb = true; G.pops.push({x:o.x, y:o.y - o.h - 26, txt:d.sayVerdict || 'SHADOW KILL', life:1.1}); G.shake = Math.max(G.shake, .3); G.hs = Math.max(G.hs || 0, .22); const px = f.x; f.x = S.home.x; f.y = S.home.y; f.face = Math.sign(o.x - f.x) || f.face; f.blinkT = G.t; f.blinkDx = px - f.x; }
  }else if(!S.fin){                 // FINISHING SLASH: the chains shatter
    S.fin = true; S.finT = S.t; A.ph = 2; A.pp = 0;
    o.capturedBy = null; o.capRot = 0;
    const face = Math.sign(o.x - f.x) || f.face;
    cut(o.x, o.y - o.h / 2, true); cut(o.x, o.y - o.h / 2, true);
    S.copies.forEach(c => { for(let i = 0; i < 6; i++){ const k = Math.random(); G.parts.push({x:lp(c.px, tx, k), y:lp(c.py - 26, ty, k), vx:(Math.random() - .5) * 300, vy:(Math.random() - .8) * 260, life:.45, col:'#8f95ff'}); } });
    const missing = 1 + (d.missing || 0) * (1 - Math.max(0, o.hp) / o.max);                   // the lower their HP, the harder the last cut
    const fa = {...A, dmg:d.finishDmg * missing, sure:true, noAmbush:true, kbx:d.kbx, kby:d.kby, stunx:d.stunx, shake:d.shake || 3, noShake:false, noHitstop:false, hitstop:d.hitstop || .14};
    if(G.vfx){ G.vfx.tF = G.t; G.vfx.rtF = performance.now(); G.vfx.exec = false; }
    G.pops.push({x:o.x, y:o.y - o.h - 26, txt:d.sayEnd || 'FINISHED', life:1.2}); G.shake = .6;
    for(let i = 0; i < 28; i++) G.parts.push({x:o.x + (Math.random() - .5) * 30, y:o.y - Math.random() * o.h, vx:(Math.random() - .5) * 260, vy:-Math.random() * 380, life:.7, col:i % 3 ? '#9b1c27' : '#c9d0ff'});
    hurt(o, {c:f.c, A:fa, face, src:f});
    if(f.onsl !== S) return;
    for(let i = 0; i < 16; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:face * Math.random() * 520, vy:(Math.random() - .8) * 420, life:.5, col:i % 2 ? '#9b1c27' : '#c9d0ff'});
  }else{
    A.ph = 3; A.pp = Math.min(1, (S.t - S.tW1) / S.tRec);
    if(S.t >= S.total){ f.vy = 0; endOnslaught(f); }
  }
}
// ---- SHADOW KILL show (Noctis ultimate): the screen goes dark around the victim, a red kill mark tightens on them during the wind-up, and a long slash crosses the screen on the finishing cut. Drawing only; the damage is in onslaughtStep. G.vfx timeline. ----
function drawVerdictFx(){
  const V = G.vfx; if(!V) return;
  const t = G.t, cl = (v, a, b) => Math.max(a, Math.min(b, v)), ez = u => u * u * (3 - 2 * u);
  const end = V.tF != null ? V.tF + 1.1 : V.tDie != null ? V.tDie + .35 : null;
  if(end != null && t > end){ G.vfx = null; return; }
  const tx = V.x, gy = V.ground, ty = V.y - V.oh / 2;
  let dark = cl((t - V.t0) / .5, 0, 1) * .5 + (V.tV != null ? cl((t - V.tV) / .4, 0, 1) * .2 : 0);   // darker during the verdict
  if(V.tF != null) dark *= 1 - cl((t - V.tF - .3) / .8, 0, 1);
  if(V.tDie != null) dark *= 1 - cl((t - V.tDie) / .35, 0, 1);
  cx.save();
  const R0 = 80, R1 = Math.max(W, H) * .75, g = cx.createRadialGradient(tx, ty, R0, tx, ty, R1);
  g.addColorStop(0, 'rgba(10,0,20,0)'); g.addColorStop(.55, 'rgba(10,0,20,' + (dark * .75) + ')'); g.addColorStop(1, 'rgba(18,0,12,' + dark + ')');
  cx.fillStyle = g; cx.fillRect(-80, -80, W + 160, H + 160);
  if(V.tV != null && V.tDie == null && V.tF == null){                    // THE KILL MARK: a red ring tightens on the victim, thin lines converge on them
    const u = ez(cl((t - V.tV) / (V.dur * .9), 0, 1)), r = 150 - 110 * u, fl = .6 + .4 * Math.sin(t * (18 + 30 * u));
    cx.lineCap = 'round'; cx.strokeStyle = 'rgba(155,28,39,' + (.8 * fl) + ')'; cx.lineWidth = 3 + 3 * u; cx.beginPath(); cx.arc(tx, ty, r, 0, 7); cx.stroke();
    cx.strokeStyle = 'rgba(255,255,255,' + (.6 * fl) + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(tx, ty, r, 0, 7); cx.stroke();
    for(let i = 0; i < 8; i++){ const an = i * Math.PI / 4 + t * .8; cx.strokeStyle = 'rgba(201,208,255,' + (.5 * u) + ')'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(tx + Math.cos(an) * (r + 40), ty + Math.sin(an) * (r + 40)); cx.lineTo(tx + Math.cos(an) * r, ty + Math.sin(an) * r); cx.stroke(); }
  }
  if(V.tF != null){                                                      // THE DROP: white flash, a long red slash across the whole screen, a red beam on the victim
    const a = t - V.tF;
    const ra = (performance.now() - (V.rtF || 0)) / 1000;                 // the flash runs on REAL time: the hit-stop freezes the game clock, and the flash must not stay on screen for it
    if(ra < .09){ cx.fillStyle = 'rgba(255,255,255,' + (.7 * (1 - ra / .09)) + ')'; cx.fillRect(-80, -80, W + 160, H + 160); }
    if(a < .45){ const k = 1 - a / .45;
      cx.lineCap = 'round'; cx.strokeStyle = 'rgba(155,28,39,' + k + ')'; cx.lineWidth = 14 * k + 2; cx.beginPath(); cx.moveTo(-40, ty + 50); cx.lineTo(W + 40, ty - 60); cx.stroke();
      cx.strokeStyle = 'rgba(255,255,255,' + k + ')'; cx.lineWidth = 4 * k + 1; cx.beginPath(); cx.moveTo(-40, ty + 50); cx.lineTo(W + 40, ty - 60); cx.stroke();
      cx.fillStyle = 'rgba(255,60,80,' + (.55 * k) + ')'; cx.fillRect(tx - 10 * k - 3, -20, 6 + 20 * k, gy + 20);
    }
  }
  cx.restore();
}
// ================= UMBRA =================
let HID = 0;                                                         // unique id per attack (so one attack never gives two fragments)
const smooth = u => u * u * (3 - 2 * u), clampN = (v, a, b) => Math.max(a, Math.min(b, v));
function groundAt(x, yRef){   // the ground a ground-targeted skill lands on: the highest platform top under x that is not above yRef - 40 (null = nothing there)
  let best = null;
  for(const p of G.P){ if(x > p.x + 4 && x < p.x + p.w - 4 && p.y >= yRef - 40 && (best === null || p.y < best)) best = p.y; }
  return best;
}
function groundAim(f, o, d, ax, ay, m){   // Singularity spot: tap = the enemy's column (if in range, else straight ahead), drag = the finger's sideways offset x range
  const R = d.range || 340;
  let tx = m == null ? (Math.abs(o.x - f.x) <= R ? o.x : f.x + f.face * R * .8) : f.x + ax * clampN(m, 0, 1) * R;
  tx = clampN(tx, 30, W - 30);
  const gy = groundAt(tx, Math.abs(tx - o.x) < 70 ? o.y : f.y);
  return gy == null ? null : {x:tx, y:gy};
}
function descentAim(f, o, d, ax, ay, m){   // FALLEN DESCENT landing spot = the aimed POINT (drag / mouse: its sideways offset and height x range; tap: the enemy, else a bit ahead). He falls from the sky onto the first platform under that point. null = nothing under it (a pit)
  const R = d.range || 460;
  let tx, yr;
  if(m == null){ const hit = o && !o.dead && Math.abs(o.x - f.x) <= R; tx = hit ? o.x : f.x + f.face * R * .6; yr = hit ? o.y - o.h / 2 : f.y - f.h / 2; }
  else{ const k = clampN(m, 0, 1) * R; tx = f.x + ax * k; yr = f.y - f.h / 2 + ay * k; }
  tx = clampN(tx, 30, W - 30);
  const gy = groundAt(tx, yr);
  return gy == null ? null : {x:tx, y:gy, yr};
}
function segHitsBox(x0, y0, x1, y1, bx0, by0, bx1, by1){   // does the segment cross the box? (slab test)
  let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0;
  for(const [p, q] of [[-dx, x0 - bx0], [dx, bx1 - x0], [-dy, y0 - by0], [dy, by1 - y0]]){
    if(Math.abs(p) < 1e-9){ if(q < 0) return false; }
    else{ const r = q / p; if(p < 0){ if(r > t1) return false; if(r > t0) t0 = r; } else{ if(r < t0) return false; if(r < t1) t1 = r; } }
  }
  return true;
}
function stepDest(f, o, d, ax, ay, m, thru){   // Shadow Step destination: the aim point (limited range) snapped to the nearest ground spot; never into or through the enemy (thru = the Shadow Double may land past them)
  const R = d.range || 300;
  let px, py;
  if(m == null){ px = f.x + f.face * R * .7; py = f.y - f.h / 2; }
  else{ const k = clampN(m, .25, 1); px = f.x + ax * k * R; py = f.y - f.h / 2 + ay * k * R; }
  const cands = [];
  for(const p of G.P){
    const sx = clampN(clampN(px, p.x + 16, p.x + p.w - 16), 24, W - 24), sy = p.y;
    if(sx < p.x + 6 || sx > p.x + p.w - 6) continue;
    if(Math.hypot(sx - f.x, sy - f.y) > R + 4 || Math.hypot(sx - f.x, sy - f.y) < 24) continue;
    const dd = Math.hypot(sx - px, (sy - f.h / 2) - py); if(dd <= 110) cands.push({x:sx, y:sy, dd});
  }
  cands.sort((a, b) => a.dd - b.dd);
  for(const c of cands){
    if(Math.abs(c.x - o.x) < (o.w + f.w) / 2 + 6 && c.y > o.y - o.h && c.y - f.h < o.y) continue;                                                         // inside the enemy
    if(!thru && segHitsBox(f.x, f.y - f.h / 2, c.x, c.y - f.h / 2, o.x - o.w / 2 - 4, o.y - o.h - 4, o.x + o.w / 2 + 4, o.y + 4)) continue;                  // through the enemy
    return {x:c.x, y:c.y};
  }
  return null;
}
// ---- passive ABYSSAL HUNGER ----
function readyFx(f){ G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25}); G.pops.push({x:f.x, y:f.y - f.h - 16, txt:'READY', life:.9}); for(let i = 0; i < 12; i++) G.parts.push({x:f.x, y:f.y - f.h / 2, vx:(Math.random() - .5) * 360, vy:(Math.random() - .8) * 300, life:.5, col:'#8f6bff'}); }
function hungerGain(f){ const P = f.K.passive; if(!P || P.kind !== 'hunger' || f.fr >= P.max) return; f.fr++; if(f.fr >= P.max) readyFx(f); }
function hungerHit(src, o, A, P){   // every landed hit: 1 fragment (once per attack); at full = the hit is empowered (Abyssal Slam) and eats all of them
  if(A.noHunger) return;
  if(A.hid){ if(src.hLast === A.hid) return; src.hLast = A.hid; }
  if(src.fr >= P.max){
    if(o.slam || o.capturedBy != null || src.uent || o.hp <= 0) return;           // never two lifts / slams at once
    src.fr = 0; startSlam(src, o, P);
    G.pops.push({x:o.x, y:o.y - o.h - 22, txt:'ABYSSAL SLAM', life:.9});
    return;
  }
  hungerGain(src);
}
function startSlam(src, o, P){   // ABYSSAL SLAM: lift, hang, slam (slamStep)
  const gy = groundAt(o.x, o.y - 10);
  o.slam = {src, P, t:0, x:o.x, y0:o.y, gy, up:Math.max(30, Math.min(P.liftH || 90, o.y - o.h - 30)), fall:0};
  o.capturedBy = src.idx; o.capRot = 0; o.vx = o.vy = 0; o.atk = 0; o.rush = null; o.hk = null; o.skq = null; o.charging = false; o.chg = 0; o.stun = 0; o.shd = null;
  o.kdT = 0;
  for(let i = 0; i < 10; i++) G.parts.push({x:o.x + (Math.random() - .5) * 20, y:o.y - Math.random() * o.h, vx:(Math.random() - .5) * 200, vy:-Math.random() * 260, life:.5, col:i % 2 ? '#6a3cff' : '#0a0614'});
}
function slamLand(o, S, dmg, stunSec, shake){   // the ground impact (shared by Abyssal Slam and the ultimate)
  const src = S.src, gx = o.x, gy = S.gy == null ? o.y : S.gy;
  const A = skillA({kind:'abyssalslam', dmg, kbx:0, kby:.25, stunx:stunSec / KB.stun, shake, hitstop:.12}, {noHunger:true, hid:S.hid});
  o.y = gy; o.capturedBy = null; o.capRot = 0;
  hurt(o, {c:src.c, A, face:src.face, src});
  G.waves.push({x:gx, y:gy - 4, r:90, life:.35, max:.35, col:'#8f6bff', fill:'#3a1a8c'});
  for(let i = 0; i < 16; i++) G.parts.push({x:gx + (Math.random() - .5) * 30, y:gy - 2, vx:(Math.random() - .5) * 520, vy:-Math.random() * 300, life:.5, col:i % 2 ? '#8f6bff' : '#0a0614'});
}
function slamStep(o, dt){
  const S = o.slam, P = S.P, src = S.src; S.t += dt;
  const lift = P.lift || .25, hov = P.hover || 1;
  o.x = S.x; o.capturedBy = src.idx; o.capRot = 0; o.vx = o.vy = 0; o.atk = 0; o.stun = 0; o.gr = false; o.skq = null; o.charging = false;
  if(S.t < lift) o.y = S.y0 - S.up * smooth(S.t / lift);
  else if(S.t < lift + hov){
    o.y = S.y0 - S.up + Math.sin(S.t * 12) * 2;
    if(Math.random() < dt * 30) G.parts.push({x:o.x + (Math.random() - .5) * 26, y:o.y - Math.random() * o.h, vx:0, vy:-60, life:.4, col:'#8f6bff'});
  }else{
    S.fall += dt; o.y += (700 + S.fall * 9000) * dt;
    if(S.gy == null || o.y >= S.gy){ o.slam = null; slamLand(o, S, P.slamDmg || 1.6, P.slamStun || 1, 4); }
  }
}
// ---- Singularity ----
// timeline: 0..cast he reaches out | cast..cast+form the black hole grows | ..+pull it drags enemies inside d.radius in (a drift on top of their own movement, they can still walk / jump away) | collapse: everything inside d.blastR is hit + launched, knocked down on landing
function singStep(f, o, dt){
  const C = f.sing, d = C.d, tc = d.cast || .4, tf = tc + (d.form || .3), tcol = tf + (d.pull || .9), end = tcol + .4;
  C.t += dt;
  if(C.t < tc && f.stun > 0){ f.sing = null; return; }          // he was hit while reaching out: nothing forms
  if(C.t >= tc && C.t < tcol && o && o.hp > 0 && C.t >= tf - .05){
    if(o.capturedBy == null && !o.slam){
      const dx = C.x - o.x, dy = C.cy - (o.y - o.h / 2), dist = Math.hypot(dx, dy);
      if(dist < (d.radius || 120) && dist > 6){
        const k = .4 + .6 * (1 - dist / d.radius);
        o.x += dx / dist * (d.pullSpd || 170) * k * dt;
        if(!o.gr) o.vy += dy / dist * 420 * k * dt;
      }
    }
  }
  if(!C.hit && C.t >= tcol){
    C.hit = true;
    G.shake = Math.max(G.shake, .24); G.hs = Math.max(G.hs || 0, .06);
    G.waves.push({x:C.x, y:C.cy, r:(d.blastR || 70) + 30, life:.3, max:.3, col:'#b38cff', fill:'#3a1a8c'}); G.rings.push({x:C.x, y:C.cy, life:.3});
    for(let i = 0; i < 20; i++){ const a = Math.random() * 6.283, v = 160 + Math.random() * 360; G.parts.push({x:C.x, y:C.cy, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 60, life:.5, col:i % 2 ? '#8f6bff' : '#0a0614'}); }
    if(o && o.hp > 0 && o.inv <= 0 && o.capturedBy == null && !o.slam && Math.hypot(o.x - C.x, (o.y - o.h / 2) - C.cy) < (d.blastR || 70) + o.w / 2){
      const A = skillA(d, {hid:C.hid, kbx:0, kby:d.kby, stunx:d.stunx, dmg:d.dmg, shake:2.5, hitstop:.1});
      const hp0 = o.hp; hurt(o, {c:f.c, A, face:Math.sign(o.x - C.x) || C.dir, src:f});
      if(o.hp > 0 && o.hp < hp0 && !o.slam){ o.kdT = 2.5; o.kdDur = d.kd || 1; }   // lands = knocked down
    }
  }
  if(C.t >= end) f.sing = null;
}
// ---- FULMINAR: lightning effects, Static Charge, Thunder Burst, Lightning Step, Skyfall, Storm of Ruin ----
function mkBolt(x, y1, y0, opt){ FulFx.bolt(x, y1, y0, opt); }   // a branching lightning bolt from the sky (y0) down to y1 + ground impact. Looks live in characters/fulminar/fx.js
function strikeHits(o, x, gy, w){   // does a bolt that lands at (x, gy) hit the enemy? (the whole column above the ground is dangerous)
  return o.inv <= 0 && o.hp > 0 && o.capturedBy == null && !o.slam && Math.abs(o.x - x) < w + o.w / 2 && o.y <= gy + 8;
}
// PASSIVE STATIC CHARGE (passive:{kind:'static', max, bonus}): every landed attack = 1 charge (once per attack, so multi-hit skills count once). At `max` the NEXT landed attack calls a
// lightning strike on the enemy for `bonus` x that attack's damage, and all charges are spent. Missed attacks give nothing.
function staticHit(src, o, A, P){
  FulFx.hit(src, o, A);   // every landed attack pops with electricity (visual only)
  if(A.noStatic) return;
  if(A.hid){ if(src.stLast === A.hid) return; src.stLast = A.hid; }
  const max = P.max || 6;
  if((src.stc || 0) >= max){
    src.stc = 0;
    let b = LASTDMG * (P.bonus == null ? .3 : P.bonus);
    if(o.hp <= 0 || b <= 0) return;
    FulFx.strike(o);
    if(o.bar > 0){ const ab = Math.min(o.bar, b); o.bar -= ab; b -= ab; }
    o.hp -= b; G.pops.push({x:o.x + 12, y:o.y - o.h - 22, txt:b > 0 ? Math.round(b) : 'BLOCK', life:.8});
    G.pops.push({x:src.x, y:src.y - src.h - 34, txt:'STATIC STRIKE', life:.8});
    return;
  }
  src.stc = (src.stc || 0) + 1;
  FulFx.staticGain(src, src.stc, src.stc >= max);
  if(src.stc >= max) G.pops.push({x:src.x, y:src.y - src.h - 34, txt:'FULLY CHARGED', life:.9});
}
// HELD ATTACK THUNDER BURST (basic.burst:{norm:{...}, full:{...}}): hold ATK to charge, let go = an expanding shockwave around him. Two stages: released early = `norm`, fully charged = `full`
// (r = radius px, dmg, kbx / kby / stunx / shake / hitstop like any hit). Enemies inside take damage and are pushed away from him.
function thunderBurst(f, o, A, L){
  const full = L >= 1, S = full ? A.burst.full : A.burst.norm;
  f.A = {...A, hitFrom:0, hitTo:0, cl:L}; f.comboT = 0; f.vx = 0;
  const mx = f.x, my = f.y - f.h / 2;
  const BC = A.burst.col || '#7df3ff', BF = A.burst.fill || '#00e5ff';   // burst.col / fill = the blast colours (Herobrine: Creeper green)
  if(f.c.id === 'fulminar'){ FulFx.burst(f, S, full, mx, my); G.hs = Math.max(G.hs || 0, full ? .08 : .04); }   // Fulminar: the full electric show (characters/fulminar/fx.js)
  else{   // other heroes that share this held attack (Herobrine): the simple blast in their colours
    G.waves.push({x:mx, y:my, r:S.r, life:.34, max:.34, col:BC, fill:BF});
    G.waves.push({x:mx, y:my, r:S.r * .6, life:.24, max:.24, col:'#ffffff', fill:'#7df3ff'});
    G.rings.push({x:mx, y:my, life:.25}); G.shake = Math.max(G.shake, full ? .35 : .18); G.hs = Math.max(G.hs || 0, full ? .08 : .04);
    for(let i = 0; i < (full ? 26 : 14); i++){ const a = Math.random() * 7, v = 200 + Math.random() * S.r * 2.2; G.parts.push({x:mx, y:my, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 60, life:.45, col:i % 2 ? BF : '#ffffff'}); }
    if(full){ G.pops.push({x:mx, y:f.y - f.h - 34, txt:A.burst.name || 'THUNDER BURST', life:.8}); for(let i = 0; i < 3; i++) mkBolt(mx + (i - 1) * S.r * .55, f.y - 2, f.y - 150 - Math.random() * 90); }
  }
  if(!o || o.hp <= 0 || o.inv > 0 || o.capturedBy != null || o.slam) return;
  const dx = o.x - mx, dy = (o.y - o.h / 2) - my;
  if(Math.hypot(dx, dy) > S.r + o.w / 2) return;
  const Ah = skillA({kind:'thunderburst', dmg:S.dmg, kbx:S.kbx, kby:S.kby, stunx:S.stunx, shake:S.shake, hitstop:S.hitstop}, {hid:++HID});
  hurt(o, {c:f.c, A:Ah, face:Math.sign(dx) || f.face, src:f});   // pushed away from him
}
// SKILL I LIGHTNING STEP (see SKILLS.lightningstep): joystick = move (fast), JUMP works, touching the enemy hurts them (small knockback), every `rehit` s. One Static Charge per cast at most.
function lightStep(f, o, dt){
  const L = f.ls, d = L.d; L.t += dt;
  const q = f.skq; f.skq = null;
  const qd = q && slotDef(f, q.i); if(qd && qd.kind === 'lightningstep') L.t = d.dur;   // press the skill again = turn back early
  // FREE FLIGHT: no gravity, the ball steers in ANY direction. Stick (touch) = analog direction; keys = A / D + W / S. Jump / drop presses do nothing (the stick already goes up and down).
  const A2 = f.in.aim, sp = f.c.spd * 52 * d.speed;
  let ix, iy;
  if(A2){ ix = A2.x; iy = A2.y; } else { ix = f.in.r - f.in.l; iy = f.in.ay || 0; }
  const im = Math.hypot(ix, iy); if(im > 1){ ix /= im; iy /= im; }
  if(im > .05){
    if(Math.abs(ix) > .15) f.face = ix > 0 ? 1 : -1;
    f.vx = approach(f.vx, ix * sp, 7000 * dt); f.vy = approach(f.vy, iy * sp, 7000 * dt);
  }else{ f.vx = approach(f.vx, 0, 3500 * dt); f.vy = approach(f.vy, 0, 3500 * dt); }   // let go = it hovers where it is
  f.atk = 0; f.charging = false; f.chg = 0; f.A = f.base || f.K.basic;
  f.jumps = 2;
  if(iy > .35) f.drop = Math.max(f.drop, .12);                       // pushing down = sink through the thin platforms (solid blocks still stop it)
  if(f.x + f.vx * dt < 22) f.vx = Math.max(f.vx, 0); else if(f.x + f.vx * dt > W - 22) f.vx = Math.min(f.vx, 0);   // the ball cannot leave the arena
  if(f.y + f.vy * dt < f.h * .5 + 12) f.vy = Math.max(f.vy, 0); else if(f.y + f.vy * dt > H - 14) f.vy = Math.min(f.vy, 0);
  f.inv = Math.max(f.inv, .1);
  L.hitT -= dt;
  if(L.hitT <= 0 && o && o.inv <= 0 && o.hp > 0 && o.capturedBy == null && !o.slam && Math.abs(f.x - o.x) < (f.w + o.w) / 2 + 6 && f.y - f.h < o.y && f.y > o.y - o.h){
    L.hitT = d.rehit; G.rings.push({x:o.x, y:o.y - o.h / 2, life:.25});
    hurt(o, {c:f.c, A:skillA(d, {hid:L.hid, noShake:true}), face:f.face, src:f});
  }
  if(Math.random() < dt * 60) G.parts.push({x:f.x + (Math.random() - .5) * 14, y:f.y - f.h / 2 + (Math.random() - .5) * 20, vx:-f.face * 80 * Math.random(), vy:(Math.random() - .5) * 120, life:.3, col:Math.random() < .5 ? '#00e5ff' : '#ffffff'});
  if(L.t >= d.dur) endLightStep(f);
}
function endLightStep(f){
  f.ls = null; f.inv = Math.max(.15, 0); f.vx *= .4; f.vy *= .3; f.jumps = 2; f.A = f.base || f.K.basic; if(!f.pl && !f.remote) f.in.aim = null;
  FulFx.stepOut(f);
}
// CALIBER SKILL II - RECOIL ESCAPE: wind-up, hop backward, fire burst mid-air, land facing the enemy.
// The hop+lunge is handled by the main attack loop (hop + lunge on the lungeP moment). This step watches the air time
// and fires bullets behind him (backward = -f.face) and flips him at d.flipAt (fraction of total time).
// RECOIL ESCAPE v2: the point-blank KICK-OFF blast (d.kick) shoves whoever is in front of him, he hops back and fires a fan of d.burst bullets TOWARD the enemy (aimed at them), lands still facing them.
// It also does a TACTICAL RELOAD: the Bullet Chamber magazine is refilled at once (ends a reload, resets the 5-bullet count).
function tacticalReload(f){
  const P = f.K.passive; if(!P || P.kind !== 'chamber' || !(f.mag > 0 || f.rl > 0)) return;
  f.mag = 0; f.rl = 0; G.pops.push({x:f.x, y:f.y - f.h - 16, txt:'RELOADED', life:.7});
  CFX.flash(f.x + f.face * 16, f.y - 30, 16, .14); CFX.ring(f.x + f.face * 16, f.y - 30, 24, 4, .25, '#ffd77a', 2);
  for(let i = 0; i < 3; i++) CFX.casing(f.x + f.face * 10, f.y - 22, -f.face * CFX.rnd(20, 120), CFX.rnd(-240, -100), '#6d777e');
}
function recoilKick(f, d, dir){
  const K = d.kick; if(!K) return;
  const kx = f.x + dir * 20, ky = f.y - 26;
  CFX.flash(kx, ky, 30, .14, '255,170,60'); CFX.ring(kx, ky, 6, K.r, .26, '#ffd77a', 4); CFX.ring(f.x, f.y, 8, K.r * .9, .3, '#e8d8b0', 3, .24); CFX.star(kx, ky, 26, .14, '#fff3cc', 5, dir > 0 ? 0 : Math.PI);
  for(let i = 0; i < 9; i++) CFX.spark(kx, ky, dir * CFX.rnd(120, 520), CFX.rnd(-220, 120), CFX.rnd(.15, .32), i % 2 ? '#ffd77a' : '#fff3cc');
  for(let i = 0; i < 5; i++) CFX.smoke(f.x + CFX.rnd(-10, 10), f.y - 2, dir * CFX.rnd(20, 140), -CFX.rnd(10, 60), 4, 15, CFX.rnd(.35, .6), .3, '170,155,130');
  foesOf(f).forEach(e => {
    if(e.inv > 0 || e.capturedBy != null) return;
    const dx = (e.x - f.x) * dir; if(dx < -14 || dx > K.r || Math.abs((e.y - e.h / 2) - (f.y - f.h / 2)) > 56) return;
    hurt(e, {c:f.c, A:skillA({kind:'recoilescape', ...K}, {hid:++HID}), face:dir, src:f});
  });
}
function recoilStep(f, o, dt){
  const C = f.re, d = C.d; C.t += dt;
  if(f.stun > 0 || f.capturedBy != null || f.frz > 0){ f.re = null; return; }   // hit / caught mid-escape: the burst stops
  if(!C.fx){   // wind-up: dust kicks up under his feet
    C.fx = true; CFX.ring(f.x, f.y, 6, 46, .3, '#d8c9a0', 2, .25);
    for(let i = 0; i < 7; i++) CFX.smoke(f.x + CFX.rnd(-10, 10), f.y - 2, -f.face * CFX.rnd(20, 120), -CFX.rnd(10, 50), 4, 14, CFX.rnd(.35, .6), .3, '170,155,130');
  }
  if(C.t >= C.total || f.gr && C.t > (d.wind || .18) + .1){   // landed = done
    if(C.air){ CFX.ring(f.x, f.y, 8, 62, .34, '#e8d8b0', 3, .25); CFX.ring(f.x, f.y, 4, 36, .25, '#ffd77a', 2, .25); for(let i = 0; i < 6; i++) CFX.smoke(f.x + CFX.rnd(-12, 12), f.y - 2, CFX.rnd(-110, 110), -CFX.rnd(10, 50), 4, 15, CFX.rnd(.35, .6), .3, '170,155,130'); G.shake = Math.max(G.shake, .05); }
    f.re = null; return;
  }
  if(!f.gr) {
    if(!C.air){   // take-off: the kick-off blast + dust and sparks under his feet
      C.air = true; recoilKick(f, d, C.fdir); CFX.ring(f.x, f.y, 6, 58, .3, '#ffd77a', 3, .25);
      for(let i = 0; i < 8; i++) CFX.spark(f.x, f.y - 2, CFX.rnd(-240, 240), -CFX.rnd(60, 260), CFX.rnd(.15, .3), i % 2 ? '#ffd77a' : '#fff3cc');
    }
    C.gt = (C.gt || 0) - dt; if(C.gt <= 0){ C.gt = .035; CFX.ghost(f.x, f.y, f.face, .22); }   // afterimage trail
    if(d.flipAt && !C.flipped && C.t >= d.flipAt * C.total){ C.flipped = true; f.face = -f.face; }   // (old spin: only if a hero sets flipAt)
    // fire burst: d.burst bullets evenly spaced between burstFrom..burstTo of total time, a fan around the line to the enemy
    const n = d.burst || 4, from = (d.burstFrom || .2) * C.total, to = (d.burstTo || .85) * C.total;
    while(C.fired < n){
      const nextAt = from + (C.fired / (n - 1 || 1)) * (to - from);
      if(C.t < nextAt) break;
      C.fired++;
      const s = d.shot || {r:4, speed:860, life:.8}, sd = C.fdir, sp = s.speed || 860;
      let vy0 = 0; if(o && (o.x - f.x) * sd > 0) vy0 = clampN(((o.y - o.h * .5) - (f.y - 28)) / Math.max(120, Math.abs(o.x - f.x)) * sp, -sp * .4, sp * .4);   // aimed at the enemy's chest
      const vy = vy0 + (d.fan || 0) * (C.fired - 1 - (n - 1) / 2);
      G.sh = G.sh || [];
      G.sh.push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A:skillA(s, {hid:C.hid || (C.hid = ++HID), skill:'recoilescape'}), x:f.x, y:f.y - 28, vx:sd * sp, vy, r:s.r || 4, life:s.life || .8, age:0, kind:'re', cl:0});
      CFX.muzzle(f.x + sd * 12, f.y - 28, sd, 0);   // looks only: flash + brass for each bullet of the burst
    }
  }
}
// CALIBER ULTIMATE - BULLET RAIN: cast upward burst, then dense shrapnel falls across the aimed zone.
// Each hit is a small bullet impact on the column above the x position (same column-hit logic as Skyfall).
// Enemies inside can be hit by multiple impacts -- they just need to stay there.
function bulletRainStep(f, o, dt){
  const C = f.br, d = C.d; C.t += dt;
  if(C.t < d.cast && f.stun > 0){ f.br = null; return; }   // hit during the upward burst: cancelled
  // looks only: the skyward burst (6 tracers fired from both pistols while the arms are up)
  const N = 6; C.bn = C.bn || 0;
  while(C.bn < N && C.t >= d.cast * (.4 + .4 * C.bn / (N - 1))){
    const hw = f.handW || {}, p = (C.bn % 2 ? hw.F : hw.N) || {x:f.x + f.face * 10, y:f.y - 40};
    CFX.beam(p.x, p.y, p.x + (C.x - p.x) * .12 + CFX.rnd(-26, 26), -40, .34, 3.2, '#ffd77a'); CFX.muzzle(p.x, p.y, 0, 0); CFX.flash(p.x, p.y, 16, .12);
    C.bn++;
  }
  // DANGER ZONE: until the first bullet lands the floor pulses and two lines mark the zone edges (the enemy's warning)
  const HW = d.halfW || 140, first = C.hits.length ? C.hits[0].at : 0;
  if(C.t >= d.cast * .5 && C.t < first){ C.zt = (C.zt || 0) - dt; if(C.zt <= 0){ C.zt = .14; const zy = groundAt(C.x, C.gy - 6) ?? C.gy; CFX.ring(C.x, zy - 1, HW * .2, HW, .36, '#ff6a4a', 2, .2); [-1, 1].forEach(sd => CFX.beam(C.x + sd * HW, zy, C.x + sd * HW, zy - (d.height || 200), .2, 2, '#ff6a4a')); } }
  C.hits.forEach(h => {
    const big = !!h.big;
    if(!h.fall && C.t >= h.at - .16){   // looks only: the bullet is seen falling during its last .16 s, a ring marks where it lands
      h.fall = true; const g0 = groundAt(h.x, C.gy - 6) ?? C.gy;
      CFX.drop(h.x + CFX.rnd(-5, 5), g0 - (d.height || 200) - 150, h.x, g0 - 3, .16, big ? 5 : 2.4, big ? '#fff3cc' : '#ffd77a', big ? 170 : 90);
      CFX.ring(h.x, g0 - 1, 2, big ? d.final.radius * .8 : 16, .16, '#ff8a4a', 2, .28);
    }
    if(h.done || C.t < h.at) return; h.done = true;
    const gy = groundAt(h.x, C.gy - 6) ?? C.gy;
    G.shake = Math.max(G.shake, .05);
    if(big){   // the final shell: a real explosion, hits everyone in its column (damage + the heavy knock-up of the slug)
      const F = d.final; CFX.blast(h.x, gy - 6, F.radius); G.pops.push({x:h.x, y:gy - 70, txt:'FINAL SALVO', life:.9});
      foesOf(f).forEach(e => { if(strikeHits(e, h.x, gy, F.radius) && e.y > gy - F.radius * 1.6) hurt(e, {c:f.c, A:skillA(d, {hid:C.hid, dmg:F.dmg, kbx:F.kbx, kby:F.kby, stunx:F.stunx, shake:F.shake, hitstop:F.hitstop, noShake:false, noHitstop:false}), face:Math.sign(e.x - h.x) || f.face, src:f}); });
      return;
    }
    CFX.rainHit(h.x, gy);
    foesOf(f).forEach(e => { if(strikeHits(e, h.x, gy, d.strikeW) && e.y > gy - (d.height || 200)) hurt(e, {c:f.c, A:skillA(d, {hid:C.hid, kbx:0, kby:d.kby, stunx:d.stunx, dmg:d.dmg, shake:d.shake || .8, hitstop:d.hitstop || .02, noShake:true}), face:Math.sign(e.x - h.x) || f.face, src:f}); });
  });
  if(C.t >= C.total) f.br = null;
}
// SKILL II SKYFALL: marked circle on the ground, then bolts land one after another across it (each hits the column above its spot: damage + a short stun).
function skyStep(f, o, dt){
  const C = f.sky, d = C.d; C.t += dt;
  if(C.t < d.cast && f.stun > 0){ f.sky = null; return; }          // hit while calling the storm: nothing comes
  C.hits.forEach(h => {
    if(h.done || C.t < h.at) return; h.done = true;
    const gy = groundAt(h.x, C.gy - 6) ?? C.gy; mkBolt(h.x, gy, null, {big:true, colW:d.strikeW, colH:d.height}); G.shake = Math.max(G.shake, .1);
    if(o && strikeHits(o, h.x, gy, d.strikeW) && o.y > gy - d.height){
      hurt(o, {c:f.c, A:skillA(d, {hid:C.hid, kbx:0, kby:d.kby, stunx:d.stunx, dmg:d.dmg, shake:1, hitstop:.03, noShake:true}), face:Math.sign(o.x - h.x) || f.face, src:f});
    }
  });
  if(C.t >= C.total) f.sky = null;
}
// ULTIMATE STORM OF RUIN: strikes at random spots with no warning, `bias` of them near the enemy (off to the side by up to `spread` px, so moving away works), starting every `i0` s and
// getting faster until every `i1` s. Three phases (formation, intensification, maximum tempest) by thirds of the duration.
function stormStep(f, o, dt){
  const C = f.storm, d = C.d; C.t += dt;
  if(C.t < d.cast && f.stun > 0){ f.storm = null; return; }       // hit while summoning it: it fizzles
  const k = Math.max(0, Math.min(1, (C.t - d.cast) / (d.dur - d.cast))), ph = k < 1 / 3 ? 0 : k < 2 / 3 ? 1 : 2;
  if(ph > C.ph){ C.ph = ph; G.pops.push({x:f.x, y:f.y - f.h - 34, txt:ph === 1 ? 'INTENSIFYING' : 'MAXIMUM TEMPEST', life:.9}); FulFx.stormPhase(f, ph); }
  while(C.t >= C.next && C.t < d.dur){
    const kk = Math.max(0, Math.min(1, (C.next - d.cast) / (d.dur - d.cast)));
    C.next += d.i0 + (d.i1 - d.i0) * kk;
    let x; const near = o && o.hp > 0 && Math.random() < d.bias;
    if(near) x = o.x + (Math.random() < .5 ? -1 : 1) * (14 + Math.random() * d.spread); else x = 24 + Math.random() * (W - 48);
    x = clampN(x, 20, W - 20);
    const gy = groundAt(x, 0); if(gy == null){ mkBolt(x, H); continue; }
    mkBolt(x, gy, null, {big:C.ph >= 1, colW:d.strikeW, colH:260}); G.shake = Math.max(G.shake, .06);
    if(o && strikeHits(o, x, gy, d.strikeW)){
      hurt(o, {c:f.c, A:skillA(d, {hid:C.hid, kbx:0, kby:d.kby, stunx:d.stunx, dmg:d.dmg, shake:1, hitstop:.02, noShake:true}), face:Math.sign(o.x - x) || f.face, src:f});
    }
  }
  if(C.t >= d.dur) f.storm = null;
}
function drawBolts(){ FulFx.drawBolts(); }          // (all Fulminar visuals live in characters/fulminar/fx.js)
function drawBall(f){ FulFx.ball(f); }               // the plasma ball that replaces his body during Lightning Step
function drawSkyZones(){ FulFx.skyZones(); }         // Skyfall: the target circle + storm cloud while he calls the strikes
function drawStormClouds(){ FulFx.storm(); }         // Storm of Ruin: the typhoon over the whole arena

// ---- Hand of the Abyss ----
function endCaress(f){
  const S = f.uent; if(!S) return;
  if(S.target) S.target.capSY = 1;
  if(S.target && S.target.capturedBy === f.idx && !S.target.slam){ S.target.capturedBy = null; S.target.capRot = 0; }
  f.uent = null; f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .25);
}
function caressStep(f, o, dt){
  const S = f.uent, d = S.d, P = f.K.passive; o = S.target; S.t += dt;
  f.vx = approach(f.vx, 0, 3000 * dt); f.in.l = f.in.r = 0; f.stun = 0; f.atk = S.total - S.t + .05;
  const A = f.A, lp = (a, b, k) => a + (b - a) * k, t = S.t;
  const lock = () => { o.capturedBy = f.idx; o.capRot = 0; o.vx = o.vy = 0; o.atk = 0; o.stun = 0; o.gr = false; o.skq = null; o.charging = false; o.rush = null; o.hk = null; };
  const hit = (dmg, shake, hs) => { const A2 = skillA({kind:'caress', dmg, kbx:0, kby:0, stunx:1, shake, hitstop:hs}, {noHunger:true, noHitstop:!hs, hid:S.hid}); hurt(o, {c:f.c, A:A2, face:f.face, src:f}); if(f.uent !== S) return false; lock(); o.inv = 0; return true; };
  const drain = n => { const ox = o.x, oy = o.y - o.h / 2, dx = f.x - ox, dy = (f.y - f.h / 2) - oy, L = Math.hypot(dx, dy) || 1;   // essence streams out of the enemy toward Umbra
    for(let i = 0; i < n; i++) G.parts.push({x:ox + (Math.random() - .5) * 18, y:oy + (Math.random() - .5) * o.h, vx:dx / L * (260 + Math.random() * 160) + (Math.random() - .5) * 60, vy:dy / L * 220 - 40 + (Math.random() - .5) * 90, life:.55, col:i % 3 ? '#8f6bff' : '#dccbff'}); };
  S.riftK = clampN(t / d.rift, 0, 1) * (t > S.c6 + d.sink * .5 ? clampN(1 - (t - S.c6 - d.sink * .5) / (d.sink * .5), 0, 1) : 1);
  if(t < S.c1){                                                    // 1. the rift opens under the enemy (it follows them)
    A.ph = 0; A.pp = t / S.c1; S.x = o.x; S.y0 = o.y; const g = groundAt(o.x, o.y); S.gy = g == null ? o.y : g; S.hasGround = g != null; S.alpha = 0; S.rise = 0;
  }else if(t < S.c2){                                              // 2. the entity rises out of the rift, behind them
    A.ph = 1; A.pp = (t - S.c1) / d.rise; S.alpha = 1; S.x = o.x; S.y0 = o.y; S.rise = smooth(A.pp);
  }else{
    if(!S.grabbed){                                                // 3. it takes hold: from now on they cannot move, jump, attack or use skills
      S.grabbed = true; S.x = o.x; S.y0 = o.y; lock(); S.up = Math.max(30, Math.min(d.liftH, o.y - o.h - 30));
      if(P && P.kind === 'hunger' && f.fr >= P.max){ S.emp = true; f.fr = 0; G.pops.push({x:o.x, y:o.y - o.h - 22, txt:'ABYSSAL SLAM', life:.9}); }   // the passive is spent right here, once; its slam is folded into this one
      G.rings.push({x:o.x, y:o.y - o.h / 2, life:.25}); G.shake = Math.max(G.shake, .18);
    }
    if(!S.slammed){ o.x = S.x; lock(); }                           // (after the impact they are free: knocked down, no more locking)
    S.rise = 1;
    if(t < S.c3){                                                  // 4. holds them up in one hand
      A.ph = 2; A.pp = (t - S.c2) / d.lift; o.y = S.y0 - S.up * smooth(A.pp);
    }else if(t < S.c4){                                            // 5. the other hand GRIPS THEIR HEAD and pulls: the enemy is STRETCHED taller and thinner the longer it lasts. Each tick drains and hurts a little more.
      const dur = S.c4 - S.c3, u = (t - S.c3) / d.strokeT;
      S.str = smooth(clampN((t - S.c3) / dur, 0, 1)); A.ph = 3; A.pp = S.str; o.y = S.y0 - S.up;
      o.capSY = 1 + (d.stretch || .9) * S.str; o.capRot = Math.sin(t * 55) * .035 * S.str;     // it trembles under the strain
      while(S.tickN < d.strokes && u >= S.tickN + .85){ S.tickN++; drain(9); G.shake = Math.max(G.shake, .1 + .05 * S.tickN); if(!hit(d.tickDmg * (.7 + .3 * S.tickN), .8, .03)) return; }
    }else if(t < S.c5){                                            // 6. SNAP: the grip lets go, they spring back with a void implosion
      A.ph = 4; A.pp = (t - S.c4) / d.finale; S.press = smooth(A.pp); o.y = S.y0 - S.up; S.str = 1;
      o.capSY = A.pp < .6 ? 1 + (d.stretch || .9) : 1 + (d.stretch || .9) * Math.max(-.12, 1 - (A.pp - .6) / .1); o.capRot = 0;
      if(!S.pressed && A.pp >= .6){
        S.pressed = true; drain(18); if(!hit(d.finishDmg, 3, .1)) return;
        G.waves.push({x:o.x, y:o.y - o.h / 2, r:70, life:.3, max:.3, col:'#dccbff', fill:'#3a1a8c'});
        for(let i = 0; i < 14; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:(Math.random() - .5) * 460, vy:(Math.random() - .5) * 460, life:.5, col:i % 2 ? '#8f6bff' : '#0a0614'});
      }
    }else if(t < S.c6){                                            // 7. it throws them down
      A.ph = 5; A.pp = (t - S.c5) / d.slam; o.capSY = 1; S.str = 0; S.press = 1 - smooth(A.pp); const k = smooth(A.pp), gy = S.hasGround ? S.gy : S.y0;
      o.y = lp(S.y0 - S.up, gy, k);
    }else{
      if(!S.slammed){                                              // impact: the enemy is released, knocked down
        S.slammed = true; const gy = S.hasGround ? S.gy : S.y0; o.y = gy;
        const bonus = S.emp ? (P.slamDmg || 1.6) : 0, kd = S.emp ? (P.slamStun || 1) + .4 : (d.kd || 1.2);
        o.capSY = 1; slamLand(o, {src:f, gy:S.hasGround ? S.gy : null, hid:S.hid}, d.slamDmg + bonus, kd, S.emp ? 5 : 4);
        if(f.uent !== S) return;
        if(!S.emp) hungerGain(f);                                  // a hit that was not empowered = +1 fragment
      }
      A.ph = 6; A.pp = (t - S.c6) / d.sink; S.press = 0;           // 8. the entity sinks back into the rift
      S.rise = 1 - smooth(A.pp); S.alpha = 1 - clampN((A.pp - .6) / .4, 0, 1);
      if(t >= S.total){ endCaress(f); return; }
    }
  }
}
// ---- CYCLONE ROLL (Vaelion II, kind 'wingroll', see SKILLS.wingroll) ----
// f.wr = {t, ux, uy (unit aim), dir (+1 / -1 = which way he spins), spd, dur, spins, hid, t0 (G.t at the start: the draw code spins the body from it, so an online guest sees it smooth), _d (the skill numbers), _h (per-enemy re-hit timers)}.
// While it runs wrStep sets his velocity itself (no gravity, no steering, no flaps, no attacks); the normal landing code still works. Aimed down in the air and landing = the roll ends there with the finisher (a dive); on the floor it keeps rolling along it.
// It also ends on the side of a platform or the edge of the arena (a little shake, no stun). A hit / freeze / grab on HIM cancels it (the cancel line next to pqEnd in the step loop): no finisher.
const WR_TAU = Math.PI * 2;
function wrAngle(f){   // how far the body is turned right now (radians). The spin is a pure function of G.t, so it stays smooth online. After a cancelled roll it eases back upright.
  const R = f.wr;
  if(R){ const k = clampN((G.t - R.t0) / R.dur, 0, 1), e = 1 - Math.pow(1 - k, 1.7); f._wa = R.dir * WR_TAU * R.spins * e; f._wt = G.t; return f._wa; }   // fast at the start, slowing into an upright finish
  if(!f._wa) return 0;
  const e = G.t - f._wt;
  if(!(e >= 0 && e < .14)){ f._wa = 0; return 0; }
  return (((f._wa + Math.PI) % WR_TAU + WR_TAU) % WR_TAU - Math.PI) * (1 - e / .14);
}
function wrHit(f, e, R, d, fin){   // one hit of the roll (fin = the closing wing slam). hurt() only knows left / right + up, so the push is set again along the aim.
  const A = skillA(d, {time:.3, cd:.3, hid:R.hid, dmg:fin ? d.finDmg : d.dmg, kbx:fin ? d.finKbx : d.kbx, kby:fin ? d.finKby : d.kby, stunx:fin ? d.finStunx : d.stunx, shake:fin ? d.finShake : d.shake, hitstop:fin ? d.finHitstop : d.hitstop});
  LASTDMG = -1; hurt(e, {c:f.c, A, face:R.dir, src:f});
  if(LASTDMG < 0 || e.hp <= 0 || (e.flurry && e.flurry.armor)) return;   // blocked / negated / dead / armored: nothing to push
  const v = fin ? d.finPush : d.carry;
  e.vx = R.ux * v; e.vy = R.uy * v - (fin ? d.finUp : d.carryUp);
}
function wrEnd(f, fin){   // fin = it ran its full length (or hit a wall / landed): the wing-slam finisher + a little momentum out of the roll. Otherwise (hit / frozen / caught) it just stops.
  const R = f.wr; if(!R) return; const d = R._d; f.wr = null;
  if(!fin){ if(f.A && f.A.skill === 'wingroll'){ f.atk = 0; f.A = f.base || f.K.basic; } return; }
  const cxp = f.x + R.ux * 26, cyp = f.y - f.h / 2 + R.uy * 26, rr = d.r * (d.finR || 1.3);
  let hit = false;
  foesOf(f).forEach(e => {
    if(e.inv > .16 || e.hp <= 0 || e.capturedBy != null || e.slam) return;   // (inv .15 = only the short flicker after his own roll hits)
    if(Math.hypot(e.x - cxp, (e.y - e.h / 2) - cyp) > rr + e.w / 2) return;
    hit = true; wrHit(f, e, R, d, true);
  });
  G.waves.push({x:cxp, y:cyp, r:rr * (hit ? 1.25 : .9), life:.24, max:.24, col:'#fff3bd', fill:'#d8a63a'}); G.rings.push({x:cxp, y:cyp, life:.22});
  for(let i = 0, n = hit ? 16 : 8; i < n; i++){ const a = Math.atan2(R.uy, R.ux) + (Math.random() - .5) * 2.4, v = 160 + Math.random() * 360; G.parts.push({x:cxp, y:cyp, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.3 + Math.random() * .25, col:i % 3 ? '#ffffff' : (i % 2 ? '#ffe39a' : '#d8a63a')}); }
  const ex = d.exit != null ? d.exit : 240; f.vx = R.ux * ex; f.vy = R.uy < 0 ? R.uy * ex * .8 : 0;
}
function wrStep(f, o, dt){
  const R = f.wr, d = R._d; R.t += dt;
  if(f.gr && R.uy > 0){                                       // landed while rolling downward
    if(Math.abs(R.ux) < .35){ wrEnd(f, true); return; }       // (nearly straight down = a dive: the roll ends here with the finisher)
    R.uy = 0; R.ux = Math.sign(R.ux);                          // otherwise it carries on along the floor
  }
  const nx = f.x + R.ux * R.spd * dt;
  const wall = x => G.P.some(p => p.type === 'solid' && x + f.w / 2 > p.x && x - f.w / 2 < p.x + p.w && f.y > p.y + 2 && f.y - f.h < p.y + p.h);   // side of a SOLID block in his way (one-way platforms are passed through, he can roll through them from the side and from below)
  if((wall(nx) && !wall(f.x)) || nx < 24 || nx > W - 24){     // wall / edge of the arena: he stops, finisher, a little shake
    G.shake = Math.max(G.shake, .12); wrEnd(f, true); f.vx = -R.ux * 70; return;
  }
  f.face = R.dir; f.vx = R.ux * R.spd; f.vy = R.uy * R.spd;
  foesOf(f).forEach(e => {                                     // every enemy the wings touch: a quick hit that carries them along
    if(e.inv > 0 || e.hp <= 0 || e.capturedBy != null || e.slam) return;
    if(Math.hypot(e.x - f.x, (e.y - e.h / 2) - (f.y - f.h / 2)) > d.r + e.w / 2) return;
    if(R._h[e.idx] != null && R.t < R._h[e.idx]) return;
    R._h[e.idx] = R.t + (d.rehit || .16); wrHit(f, e, R, d, false);
  });
  if(Math.random() < dt * 100) G.parts.push({x:f.x + (Math.random() - .5) * 28, y:f.y - f.h / 2 + (Math.random() - .5) * 32, vx:-R.ux * (60 + Math.random() * 180) + (Math.random() - .5) * 90, vy:-R.uy * (60 + Math.random() * 180) + (Math.random() - .5) * 90, life:.26 + Math.random() * .2, col:Math.random() < .5 ? '#f4f9ff' : (Math.random() < .5 ? '#ffe39a' : '#d8a63a')});   // feathers and gold motes shed from the wings
  if(R.t >= R.dur) wrEnd(f, true);
}
function wingblastFire(f){
  const d = f.K.skills.find(k => k && k.kind === 'wingblast'), a = f.wbAim || {x:f.face, y:0}, sx = f.x + a.x * 34, sy = f.y - 30 + a.y * 30;
  f.wbDone = true;
  const A = {...f.A, hid:++HID};                                                              // this blast = one attack (hits each enemy once)
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x:sx, y:sy, vx:a.x * d.speed, vy:a.y * d.speed, r:d.r, life:d.life, age:0, kind:'wingblast', cl:0, crit:false});
  const dir = Math.sign(a.x) || f.face;
  if(d.recoil) f.vx = -dir * d.recoil * Math.min(1, Math.abs(a.x) + .25);                      // the flap pushes him back
  if(d.lift && a.y > .45 && !f.gr){ f.vy = Math.min(f.vy, -d.lift * a.y); }                      // aimed down in the air = the flap lifts him
  G.shake = Math.max(G.shake, .35);
  G.rings.push({x:sx, y:sy, life:.22}); G.waves.push({x:sx, y:sy, r:d.r * 1.5, life:.2, max:.2, col:'#e6f1ff', fill:'#a9bfd6'});
  for(let i = 0; i < 16; i++){ const an = Math.atan2(a.y, a.x) + (Math.random() - .5) * 1.7, v = 120 + Math.random() * 380;
    G.parts.push({x:sx, y:sy, vx:Math.cos(an) * v, vy:Math.sin(an) * v, life:.3 + Math.random() * .3, col:i % 3 ? '#f4f9ff' : (i % 2 ? '#cfdcec' : '#b8c8da')}); }
  if(f.gr) for(let i = 0; i < 10; i++) G.parts.push({x:f.x + (Math.random() - .5) * 26, y:f.y - 2, vx:-dir * (40 + Math.random() * 220), vy:-Math.random() * 120, life:.35, col:'#d9d4c8'});   // dust blown back under his feet
  G.pops.push({x:f.x, y:f.y - f.h - 12, txt:'WING BLAST', life:.55});
}
// ---- GOLDEN TEMPEST (Vaelion ultimate, kind 'goldentempest', numbers in characters/vaelion/skills.js, look in art.js: gold wings, wing-flap poses, feather projectile kind 'gt') ----
// f.gt = {ph, pt, pd (phase, time in it, length), gold 0..1 (how golden the wings are), fe / mx (feathers on the wings / max), n (flights done), pat (flight pattern), ux / uy (flight direction), arm (no stun / knockback), ld (last horizontal direction), last (last patterns), tg, gx, gy, fl}
// Fields starting with _ are private (not sent online): _A (feather hit numbers), _q (feathers waiting to leave the wings), _h (enemies already rammed in this flight).
// PHASES:  morph (hover, wings spread, feathers turn gold, flash)  ->  [ prep (wings up + back)  ->  flap (ONE huge downstroke = the push)  ->  fly (glide, wings recover)  ->  strike (hover, ALL feathers fly at the nearest enemy) ]  x d.flights
//          ->  fgather (golden energy)  ->  fup (huge upward flap)  ->  fhang (wings fold)  ->  dive (folded, head first)  ->  BOOM (gtBoom)  ->  exh (exhausted: wings droop, slow, NOT armored)  ->  normal.
// There is NO dash and no teleport: gtStep sets his velocity from the flap (fast start that eases off = the push of the wings), the normal move + landing code carries it. No gravity until the exhaustion (see the gravity line in the step loop).
// While it runs he cannot be stunned or knocked back (hurt() armor, like Forge Armor) except in the exhaustion. A freeze / grab ends it.
const GT_PATS = ['horiz', 'up', 'down', 'rev', 'dive'];
const gtFly = f => !!f.gt && f.gt.ph !== 'exh';
const gtRnd = (a, b) => a + Math.random() * (b - a);
const GT_COL = ['#fff6c4', '#ffe39a', '#ffd24a', '#d8a63a'];
function gtSet(f, ph, dur){ const T = f.gt; T.ph = ph; T.pt = 0; T.pd = dur; }
function gtMotes(f, n, R){   // golden motes drawn in toward his body
  for(let i = 0; i < n; i++){ const a = Math.random() * 6.283, r = R * (.55 + Math.random() * .6);
    G.parts.push({x:f.x + Math.cos(a) * r, y:f.y - 26 + Math.sin(a) * r * .8, vx:-Math.cos(a) * r * 3.4, vy:-Math.sin(a) * r * 2.7 - 120, life:.3 + Math.random() * .2, col:GT_COL[i & 3]}); }
}
function gtBad(f, x, y){   // is his body box (x = middle, y = feet) outside the arena or inside a solid block?
  const hw = f.w / 2;
  if(x < 30 || x > W - 30 || y < f.c.fly.ceil) return true;
  return G.P.some(p => p.type === 'solid' && x + hw > p.x && x - hw < p.x + p.w && y > p.y + 2 && y - f.h < p.y + p.h);
}
function gtClear(f, x0, y0, x1, y1){   // a straight flight with no wall in the way and no platform top he could touch down on (he never lands in the middle of a flight)
  for(let i = 1; i <= 9; i++){
    const k = i / 9, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k;
    if(gtBad(f, x, y)) return false;
    for(const p of G.P) if(x > p.x - 8 && x < p.x + p.w + 8 && y > p.y - 30 && y < p.y + 6) return false;
  }
  return true;
}
function gtPickMove(f){   // a random flight that is not one of the last two patterns, inside the arena, not into a wall, not onto a platform. null = nothing fits (he just hovers and strikes again)
  const T = f.gt, x0 = f.x, y0 = f.y, top = f.c.fly.ceil + 26;
  const fresh = GT_PATS.filter(p => !T.last.includes(p) && !(p === 'rev' && !T.ld)), any = GT_PATS.filter(p => !(p === 'rev' && !T.ld));   // never one of the last two; if nothing fits, anything that does
  for(let tries = 0; tries < 28; tries++){
    const pool = tries < 16 && fresh.length ? fresh : any, pat = pool[Math.floor(Math.random() * pool.length)], L = x0 - 40, R = W - 40 - x0;
    let sx = Math.random() < L / Math.max(1, L + R) ? -1 : 1, dx, dy;           // more room on one side = more likely to fly that way (no getting stuck at a wall)
    if(pat === 'rev') sx = -T.ld;                                                 // SUDDEN REVERSE: the other way from the last flight
    if(pat === 'horiz'){ dx = gtRnd(300, 460); dy = gtRnd(-55, 20); }
    else if(pat === 'up'){ dx = gtRnd(200, 340); dy = -gtRnd(170, 260); }
    else if(pat === 'down'){ dx = gtRnd(200, 340); dy = gtRnd(150, 240); }
    else if(pat === 'rev'){ dx = gtRnd(340, 480); dy = gtRnd(-60, 60); }
    else{ dx = gtRnd(80, 170); dy = gtRnd(250, 360); }                            // HIGH-SPEED DIVE: steep
    const x1 = clampN(x0 + sx * dx, 60, W - 60), gy = groundAt(x1, y0 - 10), y1 = clampN(y0 + dy, top, gy == null ? H - 130 : gy - 52);
    const ddx = x1 - x0, ddy = y1 - y0, D = Math.hypot(ddx, ddy);
    if(D < (pat === 'dive' ? 190 : 150) || (pat === 'up' && ddy > -90) || ((pat === 'down' || pat === 'dive') && ddy < 90)) continue;
    if(!gtClear(f, x0, y0, x1, y1)) continue;
    return {pat, x:x1, y:y1, ux:ddx / D, uy:ddy / D, D};
  }
  return null;
}
function gtNearest(f){ let b = null, bd = 1e9; foesOf(f).forEach(e => { if(e.hp <= 0) return; const dd = Math.hypot(e.x - f.x, e.y - f.y); if(dd < bd){ bd = dd; b = e; } }); return b; }
function gtPrep(f, d){   // pick the next flight, then the wings go up and back (anticipation)
  const T = f.gt, mv = gtPickMove(f);
  T.mv = mv; T.mt = 0; T._h = {};
  if(mv){
    T.pat = mv.pat; T.ux = mv.ux; T.uy = mv.uy; T.tx = mv.x; T.ty = mv.y;
    T.last.push(mv.pat); if(T.last.length > 2) T.last.shift();
    if(Math.abs(mv.ux) > .12){ T.ld = mv.ux > 0 ? 1 : -1; f.face = T.ld; }        // he turns the way he will fly
    T.Tt = clampN(mv.D / (mv.pat === 'dive' ? 950 : 720), .34, .66) * (mv.pat === 'rev' ? .88 : 1);
    T.vpk = mv.D * 2.3 / T.Tt * (mv.pat === 'rev' ? 1.12 : 1);                       // speed profile v = vpk (1 - u)^1.3 covers exactly D: a hard push that eases off
  }else{ T.pat = 'none'; T.ux = f.face; T.uy = 0; }
  gtSet(f, 'prep', T.pat === 'rev' ? d.prepRev : d.prep);
  gtMotes(f, 10, 46);
}
function gtFeather(f, d, tg){   // ONE feather leaves one of his wings (art.js writes where they are in f._gtP) and homes in on the target
  const T = f.gt, m = Math.max(0, Math.ceil(T.mx - T.fe - 1e-6)), P = f._gtP && f._gtP[m];
  const px = P ? P.x : f.x - f.face * 14, py = P ? P.y : f.y - 30, pa = P ? P.a : (f.face > 0 ? -2.6 : -.5);
  T.fe = Math.max(0, T.fe - 1);
  const a0 = pa + gtRnd(-.4, .4), sp0 = d.fspeed * gtRnd(.35, .55);
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A:T._A, x:px, y:py, vx:Math.cos(a0) * sp0, vy:Math.sin(a0) * sp0, r:d.fr, life:d.flife, age:0, kind:'gt', cl:0, crit:false,
    home:{tg:tg.idx, turn:d.fturn * gtRnd(.8, 1.2), spd:d.fspeed * gtRnd(.88, 1.12), acc:d.facc}});
  for(let i = 0; i < 4; i++) G.parts.push({x:px, y:py, vx:Math.cos(a0) * 200 + (Math.random() - .5) * 160, vy:Math.sin(a0) * 200 + (Math.random() - .5) * 160, life:.25 + Math.random() * .2, col:GT_COL[i & 3]});
}
function gtHome(s, dt){   // golden feather: turns toward its target while it flies (called from the shot loop)
  const H = s.home, t = G.f[H.tg];
  if(!t || t.dead || t.hp <= 0) return;
  const a = Math.atan2(s.vy, s.vx), want = Math.atan2(t.y - t.h * .5 - s.y, t.x - s.x), da = ((want - a + 9.4248) % 6.2832) - 3.1416;
  const tr = H.turn * (.3 + .7 * Math.min(1, s.age / .3)) * dt, sp = Math.min(H.spd, Math.hypot(s.vx, s.vy) + H.acc * dt), na = a + clampN(da, -tr, tr);
  s.vx = Math.cos(na) * sp; s.vy = Math.sin(na) * sp;
}
// ---- WASPS (Drudesse basic): a shot with shot.wasp weaves like an insect and homes on an enemy. s.w is plain data, so online guests get it too. ----
function waspTarget(team, x, y, ax, ay){   // nearest enemy, preferring the one in the aim direction
  let best = -1, bs = 1e9;
  G.f.forEach((q, i) => { if(q.team === team || q.dead || q.hp <= 0) return; const dx = q.x - x, dy = q.y - q.h * .5 - y, m = Math.hypot(dx, dy) || 1, sc = m + (1 - (dx * ax + dy * ay) / m) * 250; if(sc < bs){ bs = sc; best = i; } });
  return best;
}
function waspStep(s, dt){
  const w = s.w; let t = G.f[w.tg];
  if(!t || t.dead || t.hp <= 0){ w.tg = waspTarget(s.team, s.x, s.y, Math.cos(w.a), Math.sin(w.a)); t = G.f[w.tg]; }
  let fade = 1;
  if(t){
    const dx = t.x - s.x, dy = t.y - t.h * .5 - s.y;
    fade = clampN((Math.hypot(dx, dy) - 30) / 90, 0, 1);                      // the swiggle calms down close to the target so it can land
    if(s.age > w.hold){
      const da = Math.atan2(Math.sin(Math.atan2(dy, dx) - w.a), Math.cos(Math.atan2(dy, dx) - w.a)), tr = w.turn * Math.min(1, (s.age - w.hold) / .25) * (1 + (1 - fade)) * dt;
      w.a += clampN(da, -tr, tr);
    }
  }
  const k = w.ph + s.age * w.freq, a = w.a + w.amp * fade * (Math.sin(k) + .3 * Math.sin(k * 2.3)), sp = w.spd * (.55 + .45 * Math.min(1, s.age / .25));
  s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
  w.tr.push([Math.round(s.x), Math.round(s.y)]); if(w.tr.length > 11) w.tr.shift();   // trail points (drawn by art.js shot)
}
function gtRam(f, d, T){   // the flap itself hurts a little: once per enemy per flight, a small knock along the flight
  foesOf(f).forEach(e => {
    if(e.inv > 0 || e.hp <= 0 || e.capturedBy != null || e.slam || T._h[e.idx]) return;
    if(Math.hypot(e.x - f.x, (e.y - e.h / 2) - (f.y - f.h / 2)) > 38 + e.w / 2) return;
    T._h[e.idx] = 1;
    const A = skillA({kind:'goldentempest', dmg:d.cdmg, kbx:.5, kby:.3, stunx:.7, shake:.3, hitstop:.02}, {hid:++HID, time:.3, cd:.3});
    LASTDMG = -1; hurt(e, {c:f.c, A, face:Math.sign(T.ux) || f.face, src:f});
    if(LASTDMG < 0 || e.hp <= 0) return;
    e.vx = T.ux * d.ckb; e.vy = T.uy * d.ckb * .4 - 160;
    for(let i = 0; i < 8; i++) G.parts.push({x:e.x, y:e.y - e.h / 2, vx:(Math.random() - .5) * 420, vy:(Math.random() - .5) * 420, life:.3, col:GT_COL[i & 3]});
  });
}
function gtBoom(f, d){   // the dive hits the floor: golden explosion + shockwave, heavy damage and knockback around him
  const T = f.gt, cx = f.x, cy = f.y, R = d.exR;
  foesOf(f).forEach(e => {
    if(e.hp <= 0 || e.inv > .2 || e.capturedBy != null || e.slam) return;
    const dx = e.x - cx, dy = (e.y - e.h / 2) - (cy - 20), dd = Math.hypot(dx, dy);
    if(!(dd <= R || (Math.abs(e.y - cy) < 90 && Math.abs(dx) <= R * 1.35))) return;   // the blast itself, plus the shockwave running along the floor
    const A = skillA({kind:'goldentempest', dmg:d.exdmg * (1 - Math.min(1, dd / (R * 1.35)) * .35), kbx:d.exkbx, kby:d.exkby, stunx:d.exstun, shake:1.6, hitstop:.07}, {hid:++HID, time:.4, cd:.4});
    hurt(e, {c:f.c, A, face:Math.sign(dx) || f.face, src:f});
  });
  G.shake = Math.max(G.shake, 1); G.hs = Math.max(G.hs || 0, .09);
  G.waves.push({x:cx, y:cy - 6, r:R * .5, life:.28, max:.28, col:'#ffffff', fill:'#fff3bd'}, {x:cx, y:cy - 6, r:R, life:.5, max:.5, col:'#fff6c4', fill:'#ffd24a'}, {x:cx, y:cy - 6, r:R * 1.35, life:.75, max:.75, col:'#ffe39a', fill:'#d8a63a'});
  G.rings.push({x:cx, y:cy - 8, life:.3}, {x:cx, y:cy - 4, life:.45});
  for(let i = 0; i < 90; i++){ const a = Math.random() * 6.283, v = 200 + Math.random() * 760; G.parts.push({x:cx, y:cy - 10, vx:Math.cos(a) * v, vy:Math.sin(a) * v * .8 - 260, life:.4 + Math.random() * .5, col:GT_COL[i & 3]}); }
  for(let i = 0; i < 36; i++){ const s2 = i % 2 ? 1 : -1; G.parts.push({x:cx + s2 * Math.random() * 30, y:cy - 2, vx:s2 * (260 + Math.random() * 720), vy:-Math.random() * 150, life:.45, col:i % 3 ? '#e9d9a8' : '#fff6c4'}); }   // dust + gold along the floor
  G.pops.push({x:cx, y:cy - f.h - 30, txt:'DIVINE IMPACT', life:1});
  f.vx = 0; f.vy = 0; T.arm = false; gtSet(f, 'exh', d.exhaust); T.fl = .4;
}
function gtEnd(f, ok){   // back to normal (ok = ran to the end of the exhaustion; false = cut short by a freeze / grab / death)
  f.gt = null; f.atk = 0; if(f.A && f.A.skill === 'goldentempest') f.A = f.base || f.K.basic;
  if(f.c.fly){ const F = flyOf(f); F.left = f.c.fly.flaps; F.cd = 0; F.buf = 0; F.lift = 0; }
}
function gtStep(f, o, dt){
  const T = f.gt, d = f.K.ultimate;
  if(!d || d.kind !== 'goldentempest' || f.hp <= 0){ gtEnd(f, false); return; }
  T.pt += dt; if(T.fl > 0) T.fl -= dt;
  const ph = T.ph, p = Math.min(1, T.pt / T.pd);
  // feathers grow back while he flies / hovers / recovers
  if(T.fe < T.mx && ph !== 'morph' && ph !== 'strike') T.fe = Math.min(T.mx, T.fe + d.regen * dt * (ph === 'exh' ? .6 : 1));   // (not while the volley is leaving: the wings are bare for a moment, then grow back during the next flight)
  if(ph !== 'exh'){ f.stun = 0; f.atk = 0; f.charging = false; f.comboT = 0; }
  const brake = k => { f.vx *= Math.exp(-k * dt); f.vy *= Math.exp(-k * dt); };
  if(ph === 'morph'){
    if(T.hy == null){ const gy = groundAt(f.x, f.y - 6); T.hy = Math.max(f.c.fly.ceil + 30, gy != null && f.y > gy - 74 ? gy - 74 : f.y); f.gr = false; }   // he lifts off the floor to hover
    f.vx = approach(f.vx, 0, 3000 * dt); f.vy = f.y > T.hy + 2 ? Math.max(-380, (T.hy - f.y) * 7) : approach(f.vy, 0, 3000 * dt);
    T.gold = clampN(p / .7, 0, 1);
    if(Math.random() < dt * 70 * p) gtMotes(f, 1, 58);
    if(!T.flashed && p >= .78){ T.flashed = true; T.fl = .4; G.shake = Math.max(G.shake, .35);   // the golden flash: the transformation is complete
      G.waves.push({x:f.x, y:f.y - 26, r:190, life:.38, max:.38, col:'#ffffff', fill:'#ffd24a'}); G.rings.push({x:f.x, y:f.y - 26, life:.35});
      for(let i = 0; i < 46; i++){ const a = Math.random() * 6.283, v = 160 + Math.random() * 520; G.parts.push({x:f.x, y:f.y - 26, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.4 + Math.random() * .4, col:GT_COL[i & 3]}); } }
    if(T.pt >= T.pd){ T.gold = 1; gtPrep(f, d); }
  }
  else if(ph === 'prep'){
    brake(9); f.vy += Math.sin(G.t * 9) * 10 * dt;                               // hovers, a small bob
    if(Math.random() < dt * 60) gtMotes(f, 1, 40);
    if(Math.random() < dt * 30) G.parts.push({x:f.x - f.face * 18, y:f.y - 36 + Math.random() * 20, vx:-f.face * (80 + Math.random() * 120), vy:-30, life:.3, col:'#f4f9ff'});   // wind gathers behind the wings
    if(T.pt >= T.pd){
      if(!T.mv){ gtSet(f, 'strike', d.strike); T.sv = false; }                   // nowhere to fly: strike from here
      else{ gtSet(f, 'flap', d.flapT); G.shake = Math.max(G.shake, .22);        // THE FLAP: the downstroke throws him
        G.rings.push({x:f.x, y:f.y - 30, life:.22}); G.waves.push({x:f.x - T.ux * 12, y:f.y - 30 - T.uy * 12, r:70, life:.22, max:.22, col:'#f4f9ff', fill:'#ffe39a'});
        for(let i = 0; i < 18; i++){ const a = Math.atan2(-T.uy, -T.ux) + (Math.random() - .5) * 1.6, v = 140 + Math.random() * 420; G.parts.push({x:f.x, y:f.y - 30, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.3 + Math.random() * .3, col:i % 3 ? '#f4f9ff' : GT_COL[i & 3]}); } }
    }
  }
  else if(ph === 'flap' || ph === 'fly'){
    T.mt += dt; const u = Math.min(1, T.mt / T.Tt), v = T.vpk * Math.pow(1 - u, 1.3);
    const nx = f.x + T.ux * v * dt, ny = f.y + T.uy * v * dt;
    if(gtBad(f, nx, ny) || u >= 1){ f.vx = f.vy = 0; gtSet(f, 'strike', d.strike); T.sv = false; }   // arrived (or a wall: he stops there)
    else{
      f.vx = T.ux * v; f.vy = T.uy * v; if(Math.abs(T.ux) > .12) f.face = T.ux > 0 ? 1 : -1;
      if(ph === 'flap' && T.pt >= d.flapT){ T.ph = 'fly'; T.pt = 0; T.pd = Math.max(.05, T.Tt - d.flapT); }
      gtRam(f, d, T);
      if(Math.random() < dt * 110){ const sp = Math.min(1, v / 500);   // golden feather trail + wind
        G.parts.push({x:f.x + (Math.random() - .5) * 26, y:f.y - 14 - Math.random() * 28, vx:-T.ux * (60 + Math.random() * 200) + (Math.random() - .5) * 90, vy:-T.uy * (60 + Math.random() * 200) - 40 + (Math.random() - .5) * 90, life:.28 + Math.random() * .3 * sp, col:Math.random() < .55 ? GT_COL[(Math.random() * 4) | 0] : '#f4f9ff'}); }
    }
  }
  else if(ph === 'strike'){
    brake(11);
    if(!T.sv){   // arrived: nearest enemy NOW (never a locked first target), ALL feathers leave the wings one after another
      T.sv = true; T._q = [];
      const e = gtNearest(f);
      if(e && T.fe >= 1){
        T.tg = e.idx; if(Math.abs(e.x - f.x) > 8) f.face = e.x > f.x ? 1 : -1;
        T._A = skillA({kind:'goldentempest', dmg:d.fdmg, kbx:.02, kby:.02, stunx:.05, shake:.08, noHitstop:true}, {hid:++HID, time:.3, cd:.3});
        for(let i = 0, n = Math.floor(T.fe); i < n; i++) T._q.push(.06 + i * d.stag + Math.random() * .02);
        G.rings.push({x:f.x, y:f.y - 30, life:.2});
      }
    }
    while(T._q && T._q.length && T._q[0] <= T.pt){ T._q.shift(); const e = G.f[T.tg]; if(e && !e.dead && e.hp > 0) gtFeather(f, d, e); else T._q.length = 0; }   // (the target left the match: the rest stay on the wings)
    if(Math.random() < dt * 40) gtMotes(f, 1, 34);
    if(T.pt >= T.pd){
      T.n++;
      if(T.n >= d.flights){ gtSet(f, 'fgather', d.gather); T.gx = null; }
      else gtPrep(f, d);
    }
  }
  else if(ph === 'fgather'){
    brake(10);
    if(T.gx == null){   // where the dive will land: the enemy's platform if there is one, else the platform he is over
      const e = gtNearest(f); let x = e ? e.x : f.x, gy = e ? groundAt(x, e.y - 10) : null;
      if(gy == null){ x = f.x; gy = groundAt(x, f.y - 10); }
      if(gy == null){ const q = G.P[0]; x = q.x + q.w / 2; gy = q.y; }
      T.gx = clampN(x, 70, W - 70); T.gy = gy;
    }
    T.gold = 1; if(Math.random() < dt * 140) gtMotes(f, 2, 80 - 40 * p);
    f.face = T.gx > f.x ? 1 : -1;
    if(T.pt >= T.pd){ gtSet(f, 'fup', d.upT); f.vy = -d.upV; G.shake = Math.max(G.shake, .4); G.rings.push({x:f.x, y:f.y - 30, life:.3});
      G.waves.push({x:f.x, y:f.y - 30, r:120, life:.3, max:.3, col:'#ffffff', fill:'#ffd24a'});
      for(let i = 0; i < 30; i++){ const a = Math.PI / 2 + (Math.random() - .5) * 1.4, v = 200 + Math.random() * 500; G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y - 20, vx:Math.cos(a) * v * .6, vy:Math.sin(a) * v, life:.4 + Math.random() * .3, col:i % 3 ? '#f4f9ff' : GT_COL[i & 3]}); } }
  }
  else if(ph === 'fup'){
    f.vy = -d.upV * Math.pow(1 - p, 1.2); f.vx = approach(f.vx, clampN((T.gx - f.x) * 1.2, -330, 330), 2200 * dt);
    if(Math.random() < dt * 120) G.parts.push({x:f.x + (Math.random() - .5) * 24, y:f.y - Math.random() * 40, vx:(Math.random() - .5) * 120, vy:120 + Math.random() * 260, life:.3, col:GT_COL[(Math.random() * 4) | 0]});
    if(T.pt >= T.pd || f.y <= f.c.fly.ceil + 2){ gtSet(f, 'fhang', d.hang); f.vx = f.vy = 0; }
  }
  else if(ph === 'fhang'){
    brake(14); if(Math.random() < dt * 120) gtMotes(f, 2, 60);
    if(T.pt >= T.pd){ gtSet(f, 'dive', 3); f.vy = 300; f.vx = 0; G.rings.push({x:f.x, y:f.y - 30, life:.3}); }
  }
  else if(ph === 'dive'){
    f.vy = approach(f.vy, d.diveV, d.diveAcc * dt); f.vx = clampN((T.gx - f.x) * 8, -900, 900); f.face = T.gx > f.x ? 1 : (T.gx < f.x ? -1 : f.face);   // head first, steering onto the landing spot
    G.shake = Math.max(G.shake, .12);
    for(let i = 0; i < 3; i++) G.parts.push({x:f.x + (Math.random() - .5) * 22, y:f.y - 52 + Math.random() * 36, vx:(Math.random() - .5) * 110, vy:-80 - Math.random() * 200, life:.3 + Math.random() * .25, col:i % 3 ? GT_COL[(Math.random() * 4) | 0] : '#ffffff'});
    if(f.gr || f.y >= T.gy - 1 || T.pt > 2.5 || f.y > H + 60){ if(f.y > H) f.y = Math.min(f.y, T.gy); gtBoom(f, d); }
  }
  else if(ph === 'exh'){   // exhausted: slow walk only (no jump / flap, no skills, no attacks), he can be hit and knocked back
    T.gold = Math.max(0, 1 - p * 1.15);
    if(f.stun > 0 || f.frz > 0) f.vx = approach(f.vx, 0, (f.gr ? 1500 : 200) * dt);
    else{ const dir = f.rootT > 0 ? 0 : f.in.r - f.in.l; if(dir) f.face = dir; f.vx = approach(f.vx, dir * f.c.spd * 52 * d.exSlow, (f.gr ? 3000 : 500) * dt); }
    if(Math.random() < dt * 22 * (1 - p)) G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y - 10 - Math.random() * 40, vx:(Math.random() - .5) * 40, vy:-40 - Math.random() * 60, life:.5, col:GT_COL[(Math.random() * 4) | 0]});   // the last golden motes drift off
    if(T.pt >= T.pd){ T.fe = T.mx; gtEnd(f, true); }
  }
}
// CAN[kind](f, o, d) = a skill that is only allowed to cast when this is true. If it is false the cast is cancelled and NO cooldown is used.
const CAN = {

  goo(f){ return !f.goo; },                               // Bear I: already coated = nothing happens (the cooldown has not started yet either)
  gravebound(f){ return !!f.gr && !!platUnder(f); },   // Nethros I: the hands crawl along the floor he stands on
  damned(f){ return !!f.gr && !!platUnder(f); },       // Nethros II: summon skeletons from the ground
  fallendescent(f, o, d, ax, ay, m){ return !f.descent && !!descentAim(f, o, d, ax, ay, m); },   // Nethros Ultimate: dive (castable from ground or air) - needs ground under the aimed spot (d.failTxt otherwise)
  finalcurtain(f){ return !f.fc && !(f.rec > 0) && !f.fl; },
  beastleap(f, o, d, ax, ay, m){ return !(f.bl && typeof f.bl === 'object') && !f.tn && !!groundAim(f, o, d, ax, ay, m); },   // Pellorin's monster I: there must be ground at the chosen spot
  beasttantrum(f, o, d){ return !(f.bl && typeof f.bl === 'object') && !f.tn && tnTarget(f, o, d) != null; },                  // Pellorin's monster II: an enemy close enough to grab
  grandentrance(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },
  wintergrasp(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },         // there must be ground at the chosen spot
  crystalcoffin(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },
  dimimpale(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },
  shatteredgravity(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },
  skipframe(f, o, d, ax, ay){ const r = skipDest(f, d, ax, ay); return !!r && r.dist >= 40; },                // Errata I: there must be somewhere safe to land
  rewind(f){ return !f.rw; },                                                          // Errata I: one mark at a time
  corruptedsector(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },     // Errata II: there must be ground at the chosen spot
  iceage(f){ return !f.ice; },                                                         // one Ice Age at a time
  singularity(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },            // there must be ground at the chosen spot
  skyfall(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },
  bulletrain(f, o, d, ax, ay, m){ return !!groundAim(f, o, d, ax, ay, m); },   // Caliber ultimate: a valid ground target
  paintquake(f, o, d, ax, ay, m){ return !f.pq && !!groundAim(f, o, d, ax, ay, m); },   // there must be ground at the chosen spot
  caffeine(f){ return !f.cf; },
  trampoline(f, o, d, ax, ay, m){ return !f.tb && f.gr && !!groundAim(f, o, d, ax, ay, m); },   // Bear II: he must stand on the floor and there must be ground at the chosen spot
  bounce(f, o, d){ return !f.bn && !!o && o.inv <= .2 && Math.hypot(o.x - f.x, o.y - f.y) <= d.range; },   // Bear II: an enemy inside the range
  giantshicka(f, o, d, ax, ay, m){ return !G.gs; },
  masterpiece(f){ return !f.mp && f.gr && groundAt(f.x, f.y) != null; },                 // she needs floor under her to paint on
  sysoverride(f){ return !G.sov; },                                                     // one System Override at a time
  stormofruin(f){ return !f.storm; },                                                   // one storm at a time
  shadowstep(f, o, d, ax, ay, m){ return !!stepDest(f, o, d, ax, ay, m); },           // a valid, free spot
  caress(f, o, d){ return !!o && o.inv <= .2 && !o.slam && !o.capturedBy && !o.onsl && !o.slaughter && Math.hypot(o.x - f.x, o.y - f.y) <= (d.range || 300); },
  onslaught(f, o, d){   // an enemy inside d.range px (and not already caught / spawn-protected)
    if(!o || o.inv > .2 || o.slaughter || o.capturedBy != null || o.onsl) return false;
    return Math.hypot(o.x - f.x, (o.y - o.h / 2) - (f.y - f.h / 2)) <= (d.range || 300);
  },
  goldentempest(f, o, d){ return !f.gt; },   // never twice at once
  heavensverdict(f, o, d){ return !!o && o.inv <= .2 && Math.hypot(o.x - f.x, o.y - f.y) <= d.range; },   // an enemy inside the casting range (not spawn-protected)
  slaughterhouse(f, o, d){
    if(!o || o.inv > .2 || o.slaughter || o.capturedBy != null) return false;           // not while they are spawn-protected or already caught
    return Math.hypot(o.x - f.x, (o.y - o.h / 2) - (f.y - f.h / 2)) <= d.grab;           // enemy must be inside d.grab px
  }
};
function castSkill(f, o, q, quiet){   // returns true = cast, 'busy' = he cannot act yet (the caller may queue it), false = refused (cooldown / not allowed)
  const d = slotDef(f, q.i); if(!d || !SKILLS[d.kind]) return false;
  if(f.sil > 0 && q.i < 2){ if(f === G.f[0] && !quiet) G.pops.push({x:f.x, y:f.y - f.h - 14, txt:'ACCESS DENIED', life:.6}); return false; }   // Errata II: skills I and II are locked
  if(f.snipe || f.gale || f.ons) return 'busy';                               // aiming the sniper rifle / gathering the Gale Piercer: no skills until he lets go
  if(f.gt) return 'busy';                                     // Golden Tempest: no other skill and no second ultimate until it is over
  if(f.rec > 0 || f.fl) return 'busy';
  if(f.fc && (q.i > 1 || (f.bl && typeof f.bl === 'object') || f.tn)) return false;   // Final Curtain: the beast only has its own two skills (once each), nothing while it leaps / smashes, and he cannot act while he recovers
  if(f.atk > 0 && f.A && (f.A.skill === 'quake' || f.A.skill === 'flurry' || f.A.skill === 'eruption')) return 'busy';      // the ultimate wind-up cannot be cancelled by another skill
  if(f.ice && f.ice.ph === 'cast') return 'busy';                    // neither can the Ice Age cast
  if(f.mp && f.mp.ph === 'cast') return 'busy';               // nor Masterpiece
  if(G.sov && G.sov.src === f && G.sov.ph === 'cast') return 'busy';  // nor System Override
  if(f.rootT > 0 && (['atv', 'rush', 'wingroll', 'shadowstep', 'shadowhook', 'sacredcharge', 'lightningstep'].includes(d.kind) || (d.kind === 'replicate' && f.shadows.length))){ if(f === G.f[0]) G.pops.push({x:f.x, y:f.y - f.h - 14, txt:'TRAPPED', life:.7}); return false; }   // Crystal Coffin: no dashes / teleports out of the ice
  let slot = 0;
  if(q.i < 2){ if(f.fc){ if(f.fc.used[q.i] || f.stun > 0 || f.frz > 0) return false; } else { slot = f.sk[q.i].cd.findIndex(c => c <= 0); if(slot < 0) return false; } } else if(f.uc > 0) return false;
  if(!skCanAct(f)) return 'busy';                              // mid-swing / mid-skill: queue it (skBuf) unless a landed basic hit opened the cancel
  let ax = q.ax, ay = q.ay;
  if(!d.aim || !q.drag){ ax = f.face; ay = 0; }               // tap / key / non-aimed skill = straight ahead
  const mm = (d.aim && q.drag) ? (q.m ?? 1) : null;            // how far the finger was dragged (0..1); null = a tap
  if(CAN[d.kind] && !CAN[d.kind](f, o, d, ax, ay, mm)){ if(f === G.f[0] && !quiet) G.pops.push({x:f.x, y:f.y - f.h - 14, txt:d.failTxt || 'TOO FAR', life:.7}); return false; }   // not allowed right now: cancel, keep the cooldown
  if(Math.abs(ax) > .12) f.face = ax > 0 ? 1 : -1;            // turn toward the aim
  if(q.i < 2){ if(f.fc) f.fc.used[q.i] = true; else f.sk[q.i].cd[slot] = d.toggle ? 0 : (d.recharge || d.cd || 5); } else f.uc = d.cd || 30;   // toggle skills start their cooldown when turned OFF (the monster's skills are just marked as used)
  f._lv = f.comboT > 0; f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0; f._sb = null; f._cf = false;      // a skill ends the swing in progress (_lv = a basic string was alive: a skill HIT keeps it going, see hurt)
  SKILLS[d.kind](f, o, d, ax, ay, mm);
  if(q.i === 2) startCine(f, d);                              // ULTIMATE: camera zoom + name banner for every hero (drawCine)
  return true;
}
function rushStep(f, o, dt){
  const R = f.rush, d = R.d, nx = f.x + R.dir * R.spd * dt;
  const wall = x => G.P.some(p => x + f.w / 2 > p.x && x - f.w / 2 < p.x + p.w && f.y > p.y + 2 && f.y - f.h < p.y + p.h);   // side of a platform in his way
  f.face = R.dir; f.vx = 0; f.vy = 0;
  if(wall(nx) && !wall(f.x)){                                   // WALL: crash, brief self-stun, no damage
    f.rush = null; f.atk = 0; f.stun = d.wallStun || .9; f.flash = .12; G.shake = .2; G.hs = .06;
    G.rings.push({x:f.x + R.dir * f.w / 2, y:f.y - f.h / 2, life:.25});
    for(let i = 0; i < 12; i++) G.parts.push({x:f.x + R.dir * f.w / 2, y:f.y - f.h / 2, vx:-R.dir * Math.random() * 300, vy:(Math.random() - .8) * 300, life:.4, col:'#b9b2a8'});
    return;
  }
  f.x = nx; R.left -= R.spd * dt;
  if(Math.random() < dt * 40) G.parts.push({x:f.x - R.dir * 10 + (Math.random() - .5) * 8, y:f.y - 2, vx:-R.dir * (40 + Math.random() * 120), vy:-30 - Math.random() * 90, life:.35, col:'#b9b2a8'});   // dust kicked up behind his feet
  if(o.inv <= 0 && Math.abs(f.x - o.x) < (f.w + o.w) / 2 + (d.reach || 0) && f.y - f.h < o.y && f.y > o.y - o.h){   // first enemy: crush + push back, rush ends
    hurt(o, {c:f.c, A:f.A, face:R.dir, src:f});
    f.rush = null; f.vx = R.dir * 120;
    if(d.punchT){   // BOXER FINISH: he stops and throws a heavy cross (art.js pose A.rp), the hit above lands with it
      f.A.rp = true; f.A.time = d.punchT; f.A.root = true; f.atk = d.punchT; f.atkCd = Math.max(f.atkCd, d.punchT); f.vx = R.dir * 220;
      G.rings.push({x:f.x + R.dir * f.w, y:f.y - f.h * .6, life:.3});
      for(let i = 0; i < 12; i++) G.parts.push({x:f.x + R.dir * f.w, y:f.y - f.h * .6, vx:R.dir * (80 + Math.random() * 380), vy:(Math.random() - .5) * 340, life:.4, col:i % 2 ? '#ff8a2a' : '#ffd36b'});
    } else f.atk = 0;
    return;
  }
  if(R.left <= 0){ f.rush = null; f.atk = 0; f.vx = R.dir * 150;   // ran out of road: a short skid with dust
    for(let i = 0; i < 8; i++) G.parts.push({x:f.x - R.dir * (4 + i * 3), y:f.y - 2, vx:R.dir * (30 + Math.random() * 90), vy:-20 - Math.random() * 80, life:.4, col:'#b9b2a8'}); }
}
function quakeHit(f, o){
  const d = slotDef(f, 2), mx = f.x, my = f.y - f.h / 2;
  f.quaked = true; G.shake = .4; G.hs = .12;
  G.waves.push({x:mx, y:my, r:d.radius, life:.45, max:.45});
  for(let i = 0; i < 24; i++) G.parts.push({x:f.x + (Math.random() - .5) * 60, y:f.y, vx:(Math.random() - .5) * 700, vy:-Math.random() * 450, life:.5, col:'#b9b2a8'});
  if(o.inv <= 0 && Math.hypot(o.x - mx, (o.y - o.h / 2) - my) <= d.radius) hurt(o, {c:f.c, A:f.A, face:Math.sign(o.x - f.x) || f.face, src:f});
}
// ---- FLURRY (Titan ultimate) ----
// flurryStep runs every frame while the ultimate pose is on. Phases (seconds from the cast): 0 .. w wind-up, w .. b barrage (a punch every tick), b .. fi finisher load, fi = the finishing punch lands, then recovery.
function flurryStep(f, o, dt){
  const S = f.flurry, d = S.d; S.t += dt;
  S.ph = S.t < S.w ? 0 : S.t < S.b ? 1 : S.t < S.fi ? 2 : 3;
  S.armor = !!d.armor && (S.ph === 1 || S.ph === 2);                       // armor: hits do damage but do not knock back / stun / interrupt him (see hurt)
  while(S.ph >= 1 && S.n * d.tick < d.duration && S.t >= S.w + S.n * d.tick){ flurryPunch(f, S, d, S.n); S.n++; }
  if(!S.fin && S.t >= S.fi){ S.fin = true; flurryFinish(f, S, d); }
}
function flurryPunch(f, S, d, i){
  const fx = f.x + f.face * (f.w / 2 + 34), fy = f.y - f.h * .58 + (i % 2 ? -7 : 7);
  const A = {...f.A, dmg:d.dmg, kbx:d.kbx, kby:d.kby, stunx:d.stunx, shake:0, noShake:true, noHitstop:true, hitstop:0, skill:S.counted ? null : f.A.skill};   // only the FIRST landed punch counts as a landed skill for the passive
  let hit = false;
  foesOf(f).forEach(e => {
    const dx = (e.x - f.x) * f.face;
    if(e.inv > 0 || e.capturedBy != null || dx < -e.w / 2 || dx > f.w / 2 + d.reach + e.w / 2 || e.y - e.h > f.y || e.y < f.y - f.h) return;   // in front of him, within reach, same height
    hurt(e, {c:f.c, A, face:f.face, src:f});
    e.inv = 0;                                                                // every punch can land (hurt() gives .15 s of invulnerability, the barrage is faster than that)
    hit = true; S.counted = true;
  });
  G.shake = Math.max(G.shake, d.rumble || .1);
  if(hit && i % 2 === 0) G.rings.push({x:fx, y:fy, life:.25});
  for(let k = 0; k < (hit ? 4 : 2); k++) G.parts.push({x:fx, y:fy, vx:f.face * (120 + Math.random() * 380), vy:(Math.random() - .5) * 300, life:.3, col:k % 2 ? '#ff8a2a' : '#ffe3a0'});
  if(i % 3 === 0) G.parts.push({x:f.x - f.face * 8, y:f.y - 2, vx:-f.face * (40 + Math.random() * 100), vy:-30 - Math.random() * 60, life:.35, col:'#b9b2a8'});   // dust at his feet
}
function flurryFinish(f, S, d){
  const cx = f.x + f.face * (f.w / 2 + d.reach * .55), cy = f.y - f.h / 2;
  G.shake = .5; G.hs = d.finHitstop || .15;
  G.waves.push({x:cx, y:cy, r:d.finRadius, life:.4, max:.4});
  G.rings.push({x:cx, y:cy, life:.3});
  for(let i = 0; i < 26; i++) G.parts.push({x:cx + (Math.random() - .5) * 40, y:f.y - Math.random() * 30, vx:f.face * (60 + Math.random() * 560) + (Math.random() - .5) * 200, vy:-Math.random() * 480, life:.5, col:i % 3 ? '#b9b2a8' : '#ff8a2a'});
  const A = {...f.A, dmg:d.finDmg, kbx:d.finKbx, kby:d.finKby, stunx:d.finStunx, shake:d.finShake, noShake:false, noHitstop:false, hitstop:d.finHitstop, skill:S.counted ? null : f.A.skill};
  foesOf(f).forEach(e => { if(e.inv <= 0 && e.capturedBy == null && Math.hypot(e.x - cx, (e.y - e.h / 2) - cy) <= d.finRadius) hurt(e, {c:f.c, A, face:f.face, src:f}); });
}
function paintBurst(f, d, mx, my){   // a circle of paint (d.radius) around (mx, my): every enemy inside = damage + knockback away from the centre + 1 Paint Stack (Sticky Situation). Used by Colorful Sweep + Paintquake.
  G.shake = Math.max(G.shake, .2);
  const P = f.K.passive, cols = ['#ff5fa2', '#2fd0c4', '#ffd23f'];
  G.waves.push({x:mx, y:my, r:d.radius, life:.4, max:.4, col:'#ff5fa2', fill:'#ffd23f'});
  for(let i = 0; i < 26; i++){ const a = Math.random() * 6.283, v = 160 + Math.random() * 260; G.parts.push({x:mx, y:my, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 60, life:.45, col:cols[i % 3]}); }
  foesOf(f).forEach(e => {
    if(e.inv > 0 || Math.hypot(e.x - mx, (e.y - e.h / 2) - my) > d.radius) return;
    const hp0 = e.hp + (e.bar || 0);
    hurt(e, {c:f.c, A:f.A, face:Math.sign(e.x - mx) || f.face, src:f});
    if(!e.dead && e.hp + (e.bar || 0) < hp0 && P && P.kind === 'paint') paintApply(e, P);   // it really landed (not blocked / dodged): +1 Paint Stack
  });
}
function sweepHit(f, d){ f.swept = true; paintBurst(f, d, f.x, f.y - f.h / 2); }   // COLORFUL SWEEP: the burst is centred on her
// PAINT SPLASH (Miette skill I): see SKILLS.paintsplash. HOST: splashFire throws the glob + the spray (G.sh, kind 'psplash'), splashShotStep flies them, splashBurst makes the hit and writes a plain-data stain
//   record into G.pbs ({id, x, y, gy, col, big, dir, seed}). Host AND online guests read G.pbs in paintFxStep (stainBurst) and lay the paint on the floors: that part is looks only and stays until the match ends.
function splashLaunch(f, d, ax, ay, side, k){   // where / how fast a glob leaves the brush (also used by the aim preview)
  const sp = d.speed * (k || 1);
  return {x:f.x + side * 24, y:f.y - f.h * .66, vx:ax * sp, vy:ay * sp - d.lift * (k || 1)};
}
function splashFire(f){
  f.psDone = true; const Z = f.psAim; if(!Z) return;
  const d = Z.d, S = f.pc, side = f.face, col = S && S.col >= 0 ? S.col : Math.floor(Math.random() * 3);   // the glob has the color she has ready (any color when the brush is used up)
  const L = splashLaunch(f, d, Z.ax, Z.ay, side, 1), A = {...f.A, hid:++HID}, T = d.range / d.speed;
  const mk = o => (G.sh = G.sh || []).push(Object.assign({id:f.c.id, c:f.c, idx:f.idx, team:f.team, age:0, cl:0, kind:'psplash', g:d.grav, done:false}, o));
  mk({A, x:L.x, y:L.y, vx:L.vx, vy:L.vy, r:d.r, life:T, big:1, col, rad:d.radius});
  const base = Math.atan2(Z.ay, Z.ax);
  for(let i = 0; i < d.spray; i++){   // the spray: small drops in a fan, some short, some far, some almost straight up
    const a = base + (Math.random() - .5) * .95, k = .45 + Math.random() * .7, sp = d.speed * k, c = Math.random() < .55 ? col : Math.floor(Math.random() * 3);
    mk({A:{dmg:0, noSlash:true, skill:'paintsplash'}, x:L.x, y:L.y, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp - d.lift * (.6 + Math.random() * .8), r:2.5 + Math.random() * 2.6, life:3, big:0, col:c, rad:0});
  }
  G.shake = Math.max(G.shake, .18);
  const cols = ['#e3202d', '#2a62ff', '#ffd61a'];
  for(let i = 0; i < 16; i++){ const a = base + (Math.random() - .5) * 1.2, v = 180 + Math.random() * 360; G.parts.push({x:L.x, y:L.y, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 40, life:.4, col:i % 3 ? cols[col] : cols[Math.floor(Math.random() * 3)]}); }
}
// ---- GLOWING ORB (Drudesse I). 'lorb' = the main orb, 'lheal' = the small healing orbs. ----
function lifeOrbFire(f){
  const L = f.lo, d = L.d, x = f.x + L.x * 22, y = f.y - 34 + L.y * 22; L.fired = true;
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A:{...f.A, hid:++HID}, x, y, vx:L.x * d.speed, vy:L.y * d.speed, r:d.r, life:d.life, age:0, kind:'lorb', ux:L.x, uy:L.y, bx:x, by:y, tr:[], minis:d.minis, heal:d.heal, healR:d.healR});
  CFX.ring(x, y, 4, 34, .25, '#7dffb8', 2.5);
}
function orbBurst(x, y, size){
  G.waves.push({x, y, r:size, life:.25, max:.25, col:'#a6ffcd', fill:'#2fd58a'});
  for(let i = 0; i < 18; i++){ const a = Math.random() * 6.283, v = 70 + Math.random() * size * 6; G.parts.push({x, y, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.3 + Math.random() * .25, col:i % 3 ? '#4dffa0' : '#e2c880'}); }
}
function lifeOrbStep(s, dt){
  if(s.kind === 'lheal'){   // scatter first, then seek the ally
    const t = G.f[s.tg];
    if(!t || t.dead || t.hp <= 0 || s.life <= 0){ s.life = 0; return; }
    const dx = t.x - s.x, dy = t.y - t.h * .5 - s.y, m = Math.hypot(dx, dy) || 1;
    if(s.age > .2 && m < 18 + 700 * dt){ const got = Math.min(s.heal, t.max - t.hp); t.hp += got; s.life = 0; if(got > 0) G.pops.push({x:t.x, y:t.y - t.h - 8, txt:'+' + Math.round(got), life:.8}); G.rings.push({x:t.x, y:t.y - t.h / 2, life:.25}); return; }
    const k = Math.min(1, Math.max(0, s.age - .15) * 6 * dt), sp = Math.min(700, 180 + s.age * 500);
    s.vx += (dx / m * sp - s.vx) * k; s.vy += (dy / m * sp - s.vy) * k; s.x += s.vx * dt; s.y += s.vy * dt;
    return;
  }
  const n = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy) * dt / 10)), h = dt / n;
  s.tr.push([Math.round(s.x), Math.round(s.y)]); if(s.tr.length > 14) s.tr.shift();
  for(let k = 0; k < n; k++){
    s.bx += s.vx * h; s.by += s.vy * h;   // straight path underneath, the orb weaves around it
    const age = s.age - dt + h * (k + 1), w = (Math.sin(age * 17) * 24 + Math.sin(age * 31) * 6) * Math.min(1, age / .15);
    s.x = s.bx - s.uy * w; s.y = s.by + s.ux * w;
    const o = G.f.find(q => q.team !== s.team && !q.dead && q.inv <= 0 && q.capturedBy == null && s.x + s.r > q.x - q.w / 2 && s.x - s.r < q.x + q.w / 2 && s.y + s.r > q.y - q.h && s.y - s.r < q.y);
    if(!o && s.life > 0 && !G.P.some(q => q.type === 'solid' && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h)) continue;
    s.life = 0; orbBurst(s.x, s.y, o ? 48 : 26);
    if(!o) return;   // miss: only the small burst
    const src = G.f[s.idx];
    hurt(o, {c:s.c, A:s.A, face:Math.sign(s.vx) || 1, src});
    const near = q => Math.hypot(q.x - s.x, q.y - q.h * .5 - s.y);
    const al = G.f.filter(q => q.team === s.team && q !== src && !q.dead && q.hp > 0 && near(q) <= s.healR).sort((a, b) => near(a) - near(b));
    if(al.length) for(let i = 0; i < s.minis; i++){ const a = i / s.minis * 6.283 - 1.2;
      G.sh.push({id:s.id, c:s.c, idx:s.idx, team:s.team, A:s.A, x:s.x, y:s.y, vx:Math.cos(a) * 260, vy:Math.sin(a) * 260, r:4, life:2.5, age:0, kind:'lheal', tg:G.f.indexOf(al[i % al.length]), heal:s.heal}); }
    return;
  }
}
function splashShotStep(s, dt){   // HOST: one flying glob / drop (G.sh kind 'psplash'): gravity arc, bursts on the first enemy (glob only), a pillar or a platform top
  const n = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy) * dt / 10)), h = dt / n;
  for(let k = 0; k < n && !s.done; k++){
    s.vy += s.g * h; const py = s.y; s.x += s.vx * h; s.y += s.vy * h;
    if(G.P.some(q => q.type === 'solid' && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h)){ splashBurst(s, null, null); return; }
    if(s.big){
      const o = G.f.find(q => q.team !== s.team && !q.dead && q.inv <= 0 && q.capturedBy == null && s.x + s.r > q.x - q.w / 2 && s.x - s.r < q.x + q.w / 2 && s.y + s.r > q.y - q.h && s.y - s.r < q.y);
      if(o){ splashBurst(s, o, null); return; }
    }
    if(s.vy > 0){ const p = G.P.find(q => s.x > q.x && s.x < q.x + q.w && py <= q.y && s.y >= q.y); if(p){ s.y = p.y; splashBurst(s, null, p); return; } }
  }
  if(!s.done && s.big && s.life <= 0) splashBurst(s, null, null);                     // its range is used up in mid-air: it bursts there and the drops fall to the floors below
  if(s.y > H + 80 || s.x < -200 || s.x > W + 200) s.life = 0;
}
function splashBurst(s, o, pl){
  if(s.done) return; s.done = true; s.life = 0;
  const src = G.f[s.idx], x = s.x, y = s.y, dir = Math.sign(s.vx) || 1, gy = pl ? pl.y : groundAt(x, y);
  if(s.big){
    const P = PRIM[s.col], A = s.A;
    G.shake = Math.max(G.shake, .38); G.hs = Math.max(G.hs || 0, A.hitstop || .05);
    G.waves.push({x, y, r:s.rad, life:.3, max:.3, col:P.c, fill:P.l}); G.rings.push({x, y, life:.25});
    for(let i = 0; i < 26; i++){ const a = Math.random() * 6.283, v = 140 + Math.random() * 380; G.parts.push({x, y, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 70, life:.5, col:i % 3 ? P.c : P.l}); }
    if(src) foesOf(src).forEach(e => {
      if(e.inv > 0 || e.capturedBy != null || Math.hypot(e.x - x, (e.y - e.h / 2) - y) > s.rad + e.w * .3) return;
      hurt(e, {c:s.c, A, face:Math.sign(e.x - x) || dir, src});
    });
  }else if(!pl) return;                                                              // a small drop that never reached a floor leaves nothing
  const q = {x, y, gy:gy == null ? null : gy, col:s.col, big:s.big ? 1 : 0, dir, seed:Math.random() * 90};
  pbsPush(q);
}
function pbsPush(q){ const A = G.pbs || (G.pbs = []); q.id = ++HID; A.push(q); if(A.length > 90) A.splice(0, A.length - 90); }   // a stain record (plain data, synced to online guests)
// PAINTQUAKE (Miette skill II): f.pq = {t, d, x0, y0, x1, y1, T0, T1, T2, T, H, up, hit}. stomp (T0) -> hop along an arc (T1) -> landing smash (T2) with the paint burst at the start of it.
function pqEnd(f){ f.pq = null; if(f.A && f.A.skill === 'paintquake'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .15); } }
function pqStep(f, o, dt){
  const Z = f.pq; Z.t += dt; f.vx = f.vy = 0;
  if(Z.t < Z.T0){ f.gr = true; return; }                                           // the stomp wind-up: she stays planted
  if(Z.t < Z.T0 + Z.T1){
    if(!Z.up){ Z.up = true; G.shake = Math.max(G.shake, .12); G.rings.push({x:f.x, y:f.y - 4, life:.25}); for(let i = 0; i < 12; i++) G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y, vx:(Math.random() - .5) * 420, vy:-Math.random() * 240, life:.4, col:['#ff5fa2', '#2fd0c4', '#ffd23f'][i % 3]}); }
    const k = (Z.t - Z.T0) / Z.T1;
    f.x = Z.x0 + (Z.x1 - Z.x0) * k; f.y = Z.y0 + (Z.y1 - Z.y0) * k - Z.H * 4 * k * (1 - k); f.gr = false;   // an arc to the spot
    return;
  }
  if(!Z.hit){ Z.hit = true; f.x = Z.x1; f.y = Z.y1; f.gr = true; f.jumps = 2; G.hs = Math.max(G.hs || 0, .05); paintBurst(f, Z.d, f.x, f.y - 6); }   // the smash
  if(Z.t >= Z.T) pqEnd(f);
}
// ---- TRAMPOLINE BOUNCE (Bear skill II, kind 'trampoline'): f.tb = {ph, t, d, slot, T0, x0, y0, x1, y1, T1, H, air, hit, hx, hy}.
//   ph 'crouch' (T0, a squat) -> 'hop' (an arc to the AIMED spot, T1 s, H high, own movement; a hit box around him; the FIRST enemy touched is hurt once) -> 'squash' (d.squash s: he is pressed flat on them like a trampoline, frozen in place)
//   -> 'launch': he is flung STRAIGHT UP (vx = 0, vy = -bounceV, never higher than the top of the screen). The skill ends at the top of the arc: after that he falls back by normal physics (air control, Belly Stomp, ...).
//   ONE bounce only: no re-hit, no second launch. Missing everybody (he lands) ends it and gives back part of the cooldown (d.missCd). A hit / freeze / grab on him ends it (tbEnd).
//   The passive Bouncy Bear still sends its landing shockwave after the big fall, but its small bounce is switched off for that landing (f.tbNoBounce) so there is no second bounce.
const tbFly = f => !!f.tb && (f.tb.ph === 'hop' || f.tb.ph === 'squash');
function tbGeom(f, g, d){   // hop numbers, shared by the cast and the aim preview
  const dist = Math.abs(g.x - f.x);
  return {dist, T1:clampN((d.hopT ?? .3) + dist / (d.hopSpd ?? 1400), .32, .6), H:Math.max(50, (d.hopH ?? 70) + dist * .1 + Math.max(0, g.y - f.y) * .3)};
}
function tbEnd(f, miss){
  const S = f.tb; if(!S) return; f.tb = null; f.apex = f.y;
  if(miss && S.d.missCd != null && S.slot >= 0){ const c = f.sk[S.slot].cd; for(let i = 0; i < c.length; i++) c[i] = Math.min(c[i], S.d.missCd); }
  if(f.A && f.A.skill === 'trampoline'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .2); }
}
function tbStep(f, o, dt){
  const S = f.tb, d = S.d; S.t += dt; f.aq = false; f.skq = null; f.jq = false; f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0;
  if(S.ph === 'crouch'){
    f.vx = 0;
    if(S.t >= S.T0){
      S.ph = 'hop'; S.t = 0; f.vx = 0; f.vy = 0; f.gr = false; f.jumps = Math.min(f.jumps, 1);
      G.shake = Math.max(G.shake, .14); G.rings.push({x:f.x, y:f.y - 4, life:.26});
      for(let i = 0; i < 10; i++) G.parts.push({x:f.x + (Math.random() - .5) * 26, y:f.y - 2, vx:(Math.random() - .5) * 380 - f.face * 120, vy:-Math.random() * 190, life:.4, col:i % 2 ? '#b9b2a8' : '#a65a2e'});
    }
    return;
  }
  if(S.ph === 'hop'){
    S.air += dt; const k = Math.min(1, S.air / S.T1);                                            // own movement along the aimed arc (physics is paused in tbFly)
    f.x = S.x0 + (S.x1 - S.x0) * k; f.y = S.y0 + (S.y1 - S.y0) * k - S.H * 4 * k * (1 - k); f.vx = 0; f.vy = 0; f.gr = false;
    const e = foesOf(f).find(q => !q.dead && q.capturedBy == null && q.inv <= .2 && Math.abs(q.x - f.x) <= (f.w + q.w) / 2 + (d.reachX || 8) && f.y >= q.y - q.h - (d.reachY || 6) && f.y - f.h <= q.y + (d.reachY || 6));
    if(e){                                                                                       // HIT: the impact (once), then he is squashed on them
      S.hit = true; S.ph = 'squash'; S.t = 0; S.hx = f.x; S.hy = f.y; f.vx = 0; f.vy = 0;
      hurt(e, {c:f.c, A:skillA(d, {hid:++HID, dmg:d.dmg, kbx:d.kbx, kby:d.kby, stunx:d.stunx, shake:d.shake, hitstop:d.hitstop, noSlash:true}), face:Math.sign(e.x - f.x) || f.face, src:f});
      G.rings.push({x:f.x, y:f.y - 10, life:.26});
      for(let i = 0; i < 12; i++){ const a = Math.random() * 6.283, v = 140 + Math.random() * 220; G.parts.push({x:f.x, y:f.y - 14, vx:Math.cos(a) * v, vy:Math.sin(a) * v * .6, life:.35, col:i % 2 ? '#ffd21f' : '#fff1b0'}); }
      return;
    }
    if(k >= 1){ f.x = S.x1; f.y = S.y1; f.vy = 0; tbEnd(f, true); return; }                      // reached the spot without touching anybody: he just lands
    return;
  }
  if(S.ph === 'squash'){                                                                         // trampoline: pressed flat for a moment
    f.vx = 0; f.vy = 0; f.x = S.hx; f.y = S.hy; f.gr = false;
    if(S.t >= (d.squash ?? .1)){
      S.ph = 'launch'; S.t = 0;
      f.vx = 0; f.vy = -Math.min(d.bounceV, Math.sqrt(2 * GRAV * Math.max(120, f.y - 20))); f.gr = false; f.tbNoBounce = true;   // straight up (never above the top of the screen)
      G.shake = Math.max(G.shake, .35); G.rings.push({x:f.x, y:f.y - 6, life:.34}); G.waves.push({x:f.x, y:f.y - 6, r:70, life:.28, max:.28, col:'#ffd21f', fill:'#ffe27a'});
      G.pops.push({x:f.x, y:f.y - f.h - 14, txt:d.popTxt || 'BOING!', life:.7});
      for(let i = 0; i < 18; i++){ const a = Math.PI + Math.random() * Math.PI; G.parts.push({x:f.x, y:f.y - 8, vx:Math.cos(a) * (120 + Math.random() * 260), vy:Math.sin(a) * 160 + 40, life:.45, col:i % 2 ? '#ffd21f' : '#fff1b0'}); }
    }
    return;
  }
  f.vx = 0;                                                                                      // 'launch': dead straight up until the top of the arc, then normal physics take over
  if(f.vy >= 0 || S.t > 3) tbEnd(f, false);
}
// ---- HOP & BOUNCE (Bear skill II, kind 'bounce'): f.bn = {ph, t, d, tgt, T0, n, dive, air}. ph 'crouch' (T0) -> 'air': he is launched (hopV) and ALWAYS steers toward the enemy in the air (airSpeed), falls faster on the way down (dive).
// Every time he comes down onto the enemy's head (n++): a hit (tiny knockback so they stay under him) and he is thrown up HIGH again (bounceV, x bounceUp more every time). The d.bounces-th landing is the SLAM (slam* numbers) and ends it.
// Missing them (landing on the floor), their death, or any hit on him ends it. The cooldown starts at the cast. art.js poses him from f.A.bn (dive = belly down while falling).
function bnEnd(f){
  f.bn = null; f.apex = f.y;
  if(f.A && f.A.skill === 'bounce'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .2); }
}
function bnStep(f, o, dt){
  const S = f.bn, d = S.d, e = S.tgt; S.t += dt; f.aq = false; f.skq = null; f.jq = false; f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0;
  if(!e || e.dead || e.capturedBy != null){ bnEnd(f); return; }
  if(S.ph === 'crouch'){
    f.vx = 0;
    if(S.t >= S.T0){
      S.ph = 'air'; S.t = 0; f.vy = -d.hopV - Math.min(220, Math.max(0, f.y - (e.y - e.h)) * .6) * 0; f.gr = false; f.jumps = Math.min(f.jumps, 1);
      G.shake = Math.max(G.shake, .16); G.rings.push({x:f.x, y:f.y - 4, life:.28});
      for(let i = 0; i < 12; i++) G.parts.push({x:f.x + (Math.random() - .5) * 26, y:f.y - 2, vx:(Math.random() - .5) * 420, vy:-Math.random() * 200, life:.4, col:i % 2 ? '#b9b2a8' : '#a65a2e'});
    }
    return;
  }
  S.air += dt;
  const dx = e.x - f.x; f.face = Math.sign(dx) || f.face;                                                 // always homing: he drifts over their head
  f.vx = approach(f.vx, clampN(dx * 7, -d.airSpeed, d.airSpeed), 6500 * dt);
  if(f.vy > 0) f.vy += d.dive * dt;                                                                       // falls faster than he rises
  S.dive = f.vy > 60; f.bn.dive = S.dive;
  const head = e.y - e.h;
  if(f.vy > 0 && Math.abs(dx) <= (f.w + e.w) / 2 + 6 && f.y >= head - 6 && f.y <= head + e.h * .55 + f.vy * dt){   // his feet reach their head: LAND ON THEM
    S.n++; const last = S.n >= d.bounces, up = Math.pow(d.bounceUp, S.n - 1);
    const A = skillA(d, {hid:++HID, dmg:last ? d.slamDmg : d.dmg * (1 + d.dmgUp * (S.n - 1)), kbx:last ? d.slamKbx : d.kbx, kby:last ? d.slamKby : d.kby, stunx:last ? d.slamStun : d.stunx, shake:last ? 5 : d.shake, hitstop:last ? .14 : d.hitstop});
    hurt(e, {c:f.c, A, face:Math.sign(e.x - f.x) || f.face, src:f});
    f.y = head - 1; f.gr = false; f.vy = last ? -560 : -Math.min(d.bounceV * up, Math.sqrt(2 * GRAV * Math.max(70, head - 24)));   // (never higher than the top of the screen)
     S.dive = false; f.bn.dive = false;
    G.rings.push({x:f.x, y:head, life:.3}); G.pops.push({x:f.x, y:head - 44, txt:last ? 'SLAM!' : 'BOUNCE ' + S.n, life:.6});
    for(let i = 0; i < (last ? 26 : 12); i++){ const a = Math.PI + Math.random() * Math.PI, v = (last ? 340 : 220) * (.4 + Math.random()); G.parts.push({x:f.x, y:head, vx:Math.cos(a) * v, vy:Math.sin(a) * v * .5 - 30, life:.4, col:i % 2 ? '#ffd21f' : '#fff1b0'}); }
    if(last){ G.waves.push({x:f.x, y:head, r:110, life:.35, max:.35, col:'#ffd21f', fill:'#ffe27a'}); G.shake = Math.max(G.shake, .45); bnEnd(f); }
    return;
  }
  if(f.vy >= 0 && f.y < head - 8 && !onSolid(f)) f.drop = Math.max(f.drop || 0, .12);                     // a platform above them never stops him: he drops through it (solid ones still do)
  if(f.gr && S.air > .25){ if(f.y > head - 40 || onSolid(f)) bnEnd(f); else { f.drop = .22; f.y += 3; f.gr = false; } }   // missed: he landed on the floor next to them (a platform above them: drop through)
  else if(S.t > 7){ bnEnd(f); }
}
// ---- CAFFEINE RUSH (Miette skill II): f.cf = {t, d, dir, sw, wait, n, last, hit, fx}. She always runs (the joystick only steers / jump works) while her brush flails by itself: sw = the swing in progress {t, T, ty, hit}.
// CF_SW = the swing types: ox / oy = where the tip of the brush is (px in front of her / above her feet) at the moment of the hit. art.js draws the arm for the same types (A.cfs = progress 0..1, A.cft = type).
const CF_SW = [{ox:62, oy:-34}, {ox:90, oy:-52}, {ox:58, oy:-98}, {ox:-72, oy:-50}];   // chop, dab, upward fling, backhand BEHIND her
function cfEnd(f){ f.cf = null; if(f.A && f.A.skill === 'caffeine'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .2); } }
function cfHit(f, S){   // the middle of a swing: everything near the brush tip is hit (random damage / knockback), paint flies and stays on the floors
  const d = S.d, sw = S.sw, T = CF_SW[sw.ty], dir = S.dir, tx = f.x + dir * T.ox, ty = f.y + T.oy, r = d.radius, col = Math.floor(Math.random() * 3), P = PRIM[col];
  sw.hit = true; let hits = 0;
  foesOf(f).forEach(e => {
    if(e.dead || e.inv > 0 || e.capturedBy != null) return;
    if(S.hit[e.idx] != null && S.t - S.hit[e.idx] < d.hitCd) return;                                // not the same enemy twice in a row
    if(Math.hypot(e.x - tx, (e.y - e.h / 2) - ty) > r + e.w * .4) return;
    const away = Math.sign(e.x - f.x) || dir, face = Math.random() < .2 ? -away : away;             // now and then the knockback goes the wrong way: that is the chaos
    const kbx = d.kbx * (.3 + Math.random() * 1.5), kby = Math.random() < .35 ? d.kby * (1.3 + Math.random() * 1.2) : d.kby * Math.random() * .6;
    const A = skillA(d, {hid:++HID, dmg:d.dmg * (.6 + Math.random() * .8), kbx, kby});
    hurt(e, {c:f.c, A, face, src:f}); S.hit[e.idx] = S.t; hits++;
  });
  G.shake = Math.max(G.shake, hits ? .3 : .1); if(hits) G.hs = Math.max(G.hs || 0, d.hitstop || .04);
  G.waves.push({x:tx, y:ty, r:r * .8, life:.22, max:.22, col:P.c, fill:P.l}); G.rings.push({x:tx, y:ty, life:.2});
  for(let i = 0; i < 14; i++){ const a = Math.random() * 6.283, v = 120 + Math.random() * 380; G.parts.push({x:tx, y:ty, vx:Math.cos(a) * v + dir * 120, vy:Math.sin(a) * v - 60, life:.4, col:i % 3 ? P.c : P.l}); }
  if(hits || S.n % 2 === 0) pbsPush({x:tx, y:ty, gy:groundAt(tx, ty), col, big:1, dir:Math.sign(T.ox) * dir || dir, seed:Math.random() * 90});   // a big splat (every swing that connects, every second one that misses)
  for(let i = 0; i < 3; i++){ const px = tx + (Math.random() - .5) * 220, gy = groundAt(px, f.y); if(gy != null) pbsPush({x:px, y:gy - 2, gy, col:Math.floor(Math.random() * 3), big:0, dir, seed:Math.random() * 90}); }   // drops that land on the floor around
}
function cfStep(f, o, dt){
  const S = f.cf, d = S.d; S.t += dt; f.aq = false; f.skq = null;
  if(S.t >= d.duration){ cfEnd(f); return; }
  const dm = f.in.r - f.in.l; if(dm) S.dir = dm;                                                      // steer: left / right turns her, she never stops
  f.face = S.dir;
  f.vx = approach(f.vx, S.dir * d.speed * (f.slowT > 0 ? 1 - f.slowAmt : 1), 4200 * dt);
  if(f.jq && f.jumps > 0 && !(f.rootT > 0)){ f.vy = (f.jumps === 2 ? -840 : -780) * paintJump(f); f.jumps--; f.gr = false; f.bsLock = false; }
  f.jq = false;
  if(S.sw){                                                                                           // a swing in progress
    S.sw.t += dt; const k = S.sw.t / S.sw.T;
    if(!S.sw.hit && k >= .5) cfHit(f, S);
    if(k >= 1){ S.sw = null; S.wait = d.gapMin + Math.random() * (d.gapMax - d.gapMin); }
  }else{
    S.wait -= dt;
    if(S.wait <= 0){ let ty; do ty = Math.floor(Math.random() * 4); while(ty === S.last); S.last = ty; S.n++; S.sw = {t:0, T:d.swingMin + Math.random() * (d.swingMax - d.swingMin), ty, hit:false}; }   // pick a random swing
  }
  if(f.A){ f.A.cfs = S.sw ? S.sw.t / S.sw.T : -1; f.A.cft = S.sw ? S.sw.ty : 0; }                     // tells art.js which swing to draw
  S.fx -= dt; if(S.fx <= 0){ S.fx = .035; G.parts.push({x:f.x - S.dir * 10, y:f.y - 4 - Math.random() * 12, vx:-S.dir * (60 + Math.random() * 120), vy:-Math.random() * 90, life:.35, col:['#e3202d', '#2a62ff', '#ffd61a'][Math.floor(Math.random() * 3)]}); }   // paint drips off her as she runs
}
// ---- PELLORIN'S MONSTER (the Final Curtain beast): SAVAGE LEAP (f.bl) and THE TANTRUM (f.tn) ----
// SAVAGE LEAP: f.bl = {t, d, x0, y0, x1, y1, T0, T1, T2, T, H, up, hit}. crouch (T0) -> arc (T1) -> landing shockwave -> recover (T2). A hit / freeze / grab before the landing cancels it (the monster falls).
function blEnd(f){ f.bl = 0; if(f.A && f.A.skill === 'beastleap'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .2); } }
function blLand(f, Z){   // the shockwave
  const d = Z.d, x = Z.x1, y = Z.y1;
  G.shake = Math.max(G.shake, .55); G.hs = Math.max(G.hs || 0, d.hitstop || .1);
  G.waves.push({x, y:y - 4, r:d.radius, life:.4, max:.4, col:'#ff4d5e', fill:'#5b0f1c'}); G.waves.push({x, y:y - 4, r:d.radius * .62, life:.28, max:.28, col:'#ffd479', fill:'#8a0f1f'}); G.rings.push({x, y:y - 6, life:.35});
  for(let i = 0; i < 46; i++){ const a = Math.random() * Math.PI, v = 160 + Math.random() * 520; G.parts.push({x:x + (Math.random() - .5) * d.radius * .8, y:y - 2, vx:Math.cos(a) * v * (Math.random() < .5 ? 1 : -1) * .9, vy:-Math.sin(a) * v, life:.55, col:['#8a6a4a', '#d9b38c', '#5b2a6e', '#8a0f1f', '#efe3c8'][i % 5]}); }
  for(const e of foesOf(f)){
    if(e.inv > 0 || e.capturedBy != null) continue;
    const dxe = Math.max(0, Math.abs(e.x - x) - e.w / 2), dye = Math.max(0, (y - e.y) - 36);        // far above the landing = not hit
    if(Math.hypot(dxe, dye * 1.4) > d.radius) continue;
    const A = skillA(d, {hid:Z.hid, fixed:d.fixed, kbx:d.kbx, kby:d.kby, stunx:d.stunx, shake:d.shake, hitstop:d.hitstop});
    hurt(e, {c:f.c, A, face:Math.sign(e.x - x) || f.face, src:f});
  }
}
function blStep(f, o, dt){
  const Z = f.bl; Z.t += dt; f.vx = f.vy = 0;
  if(Z.t < Z.T0){ f.gr = true; return; }                                                       // the crouch: planted, rooted
  if(Z.t < Z.T0 + Z.T1){
    if(!Z.up){ Z.up = true; G.shake = Math.max(G.shake, .18); G.rings.push({x:f.x, y:f.y - 4, life:.3}); for(let i = 0; i < 16; i++) G.parts.push({x:f.x + (Math.random() - .5) * 50, y:f.y, vx:(Math.random() - .5) * 520, vy:-Math.random() * 300, life:.45, col:['#d9b38c', '#8a6a4a'][i % 2]}); }
    const k = (Z.t - Z.T0) / Z.T1;
    f.x = Z.x0 + (Z.x1 - Z.x0) * k; f.y = Z.y0 + (Z.y1 - Z.y0) * k - Z.H * 4 * k * (1 - k); f.gr = false;   // an arc to the spot
    return;
  }
  if(!Z.hit){ Z.hit = true; f.x = Z.x1; f.y = Z.y1; f.gr = true; f.jumps = 2; blLand(f, Z); }
  if(Z.t >= Z.T) blEnd(f);
}
// THE TANTRUM: f.tn = {t, d, o (victim), ph, pt, k, x0, ox, oy, vx, vy, rot}. ph: 'reach' (lunge to his feet + grab) -> 'lift' (pick him up) -> 'swing' (over the head to the other side) -> 'hold' (smashed on the ground, damage) -> next swing ... -> 'rec'.
// The victim is on a circle around the monster's shoulder (radius = arm + half his height), upside down at the bottom and upright at the top. He is held by f.capturedBy (cannot act) and drawn rotated by o.capRot.
function tnTarget(f, o, d){   // the enemy to grab: close enough, not protected, not already caught
  const v = o; if(!v || v.dead || v.hp <= 0 || v.inv > .2 || v.capturedBy != null || v.slam || v.slaughter || v.onsl) return null;
  const dx = Math.abs(v.x - f.x) - (f.w + v.w) / 2;
  return dx <= d.grab && Math.abs((v.y - v.h / 2) - (f.y - f.h / 2)) < f.h * .55 ? v : null;
}
function tnRelease(f, kb){
  const S = f.tn, v = S && S.o; if(!v) return;
  if(v.capturedBy === f.idx){ v.capturedBy = null; v.capRot = 0; v.inv = Math.max(v.inv, kb ? 0 : .3); }
}
function tnEnd(f, cancel){
  const S = f.tn; if(!S) return;
  tnRelease(f, false); f.tn = null;
  if(f.A && f.A.skill === 'beasttantrum'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .25); }
}
function tnGeom(f, S){   // shoulder + arm circle
  const v = S.o, sx = f.x + f.face * 8, sy = f.y - f.h * .74, drop = (f.y - v.h / 2) - sy, R = Math.max(112, drop + 10);
  const a0 = Math.acos(clampN(drop / R, -1, 1));                              // angle (from straight down) where the victim lies on the ground in front
  return {sx, sy, R, a0};
}
function tnPose(f, S, g, alpha){   // put the victim on the circle at angle alpha (0 = straight down, PI = straight up, positive = toward the front)
  const v = S.o, ux = Math.sin(alpha) * f.face, uy = Math.cos(alpha);
  v.x = g.sx + ux * g.R; v.y = g.sy + uy * g.R + v.h / 2;
  v.capRot = Math.atan2(ux, -uy);                                              // head points away from his hand
  S.vx = v.x; S.vy = v.y - v.h / 2; S.alpha = alpha;
}
function tnStep(f, o, dt){
  const S = f.tn, d = S.d, v = S.o; S.t += dt; S.pt += dt; f.vx = f.vy = 0; f.gr = true; f.in.l = f.in.r = 0;
  if(f.stun > 0 || f.frz > 0){ tnEnd(f, true); return; }                       // knocked out of it: he drops the enemy
  if(S.ph === 'rec'){ if(S.pt >= (d.recover || .35)) tnEnd(f, false); return; }   // the last smash is done: a short recovery
  if(!v || v.dead || v.hp <= 0 || (S.ph !== 'reach' && v.capturedBy !== f.idx)){ tnEnd(f, true); return; }
  const g = S.ph === 'reach' ? null : tnGeom(f, S);
  if(S.ph === 'reach'){                                                         // lunge to his feet
    const k = Math.min(1, S.pt / d.reach), e = k * k * (3 - 2 * k), gap = (f.w + v.w) / 2 + 6, dir = Math.sign(v.x - f.x) || f.face;
    f.face = dir; const tx = clampN(v.x - dir * gap, 30, W - 30), pl = platBelow(f.x, f.y - 4);
    f.x = S.x0 + (tx - S.x0) * e; if(pl) f.x = clampN(f.x, pl.x + f.w / 2, pl.x + pl.w - f.w / 2);
    if(S.pt >= d.reach){
      if(!tnTarget(f, v, {grab:d.grab + 24})){ tnEnd(f, false); G.pops.push({x:f.x, y:f.y - f.h - 14, txt:'MISSED', life:.6}); return; }   // he got away
      v.capturedBy = f.idx; v.vx = v.vy = 0; v.atk = 0; v.stun = 0; v.rush = null; v.hk = null; v.skq = null; v.charging = false; v.chg = 0; v.gr = false; v.capRot = 0;
      S.ph = 'lift'; S.pt = 0; S.ox = v.x; S.oy = v.y;
      G.rings.push({x:v.x, y:v.y - 4, life:.25}); G.shake = Math.max(G.shake, .15); G.pops.push({x:v.x, y:v.y - v.h - 20, txt:'GOT YOU', life:.7});
      for(let i = 0; i < 10; i++) G.parts.push({x:v.x, y:v.y - 4, vx:(Math.random() - .5) * 300, vy:-Math.random() * 220, life:.4, col:'#8a0f1f'});
    }
    return;
  }
  v.vx = v.vy = 0; v.atk = 0; v.stun = 0; v.gr = false; v.skq = null; v.rush = null; v.hk = null; v.charging = false;
  const slamFrom = (n) => n % 2 === 0 ? g.a0 : Math.PI * 2 - g.a0;               // the swing starts on the front side, then back, front, back ...
  if(S.ph === 'lift'){                                                          // from where he was caught to the front smash spot (and a little up)
    const k = Math.min(1, S.pt / d.lift), e = k * k * (3 - 2 * k);
    tnPose(f, S, g, slamFrom(0));
    const tx = v.x, ty = v.y; v.x = S.ox + (tx - S.ox) * e; v.y = S.oy + (ty - S.oy) * e - Math.sin(k * Math.PI) * 26; v.capRot *= e;
    if(S.pt >= d.lift){ S.ph = 'swing'; S.pt = 0; S.k = 0; }
    return;
  }
  if(S.ph === 'swing'){
    const u = Math.min(1, S.pt / d.slamT), e = u + .7 * Math.sin(2 * Math.PI * u) / (2 * Math.PI);   // a whip: fast at the ground, slower over the top
    const a0 = slamFrom(S.k), a1 = slamFrom(S.k + 1);
    tnPose(f, S, g, a0 + (a1 - a0) * e);
    if(u >= 1){
      S.ph = 'hold'; S.pt = 0; tnPose(f, S, g, a1);
      const last = S.k >= d.slams - 1, gx = v.x, gy = f.y;
      G.shake = Math.max(G.shake, last ? .5 : .32); G.hs = Math.max(G.hs || 0, last ? .1 : .06);
      G.waves.push({x:gx, y:gy - 3, r:last ? 110 : 80, life:.3, max:.3, col:'#ff4d5e', fill:'#5b0f1c'}); G.rings.push({x:gx, y:gy - 4, life:.25});
      for(let i = 0; i < (last ? 30 : 18); i++){ const a = Math.random() * Math.PI; G.parts.push({x:gx + (Math.random() - .5) * 40, y:gy - 2, vx:Math.cos(a) * (120 + Math.random() * 360), vy:-Math.sin(a) * (120 + Math.random() * 300), life:.5, col:['#d9b38c', '#8a6a4a', '#8a0f1f', '#efe3c8'][i % 4]}); }
      const dm = d.hits[Math.min(S.k, d.hits.length - 1)];
      if(last){ tnRelease(f, true); v.vx = v.vy = 0; }                           // let go BEFORE the last smash so its knockback throws him away
      const A = skillA(d, {hid:S.hid + S.k, fixed:dm, kbx:last ? d.finKbx : 0, kby:last ? d.finKby : 0, stunx:last ? 1.6 : d.stunx, shake:last ? 3.5 : 2.2, hitstop:last ? .12 : .07});
      hurt(v, {c:f.c, A, face:Math.sign(v.x - f.x) || f.face, src:f});
      if(last){ S.ph = 'rec'; S.pt = 0; S.o = null; }
    }
    return;
  }
  if(S.ph === 'hold'){
    tnPose(f, S, g, slamFrom(S.k + 1));
    if(S.pt >= d.hold){ S.k++; S.ph = 'swing'; S.pt = 0; }
    return;
  }
}
// MASTERPIECE (Miette ultimate): f.mp = {ph, t, d, x, y0, Tj, Tp, Tl, T, blasted, ft}. 'cast' = jump up -> paint (symbol grows) -> BLAST (mpBlast) -> drop down. 'fade' = the symbol fades out (drawn only).
function mpEnd(f, fail){
  const Z = f.mp; if(!Z) return;
  if(f.A && f.A.skill === 'masterpiece'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .2); }
  if(fail){   // hit before the explosion: the symbol is lost
    f.uc = Z.d.failCd != null ? Z.d.failCd : f.uc;
    G.pops.push({x:f.x, y:f.y - f.h - 22, txt:'INTERRUPTED', life:.8});
    for(let i = 0; i < 16; i++) G.parts.push({x:Z.x + (Math.random() - .5) * 120, y:Z.y0 - 2, vx:(Math.random() - .5) * 260, vy:-Math.random() * 220, life:.4, col:PAINT_COLS[i % 3].c});
    f.mp = null; return;
  }
  Z.ph = 'fade'; Z.ft = 0;
}
function mpBlast(f, Z){
  const d = Z.d, cx0 = Z.x, cy0 = Z.y0 - 40, P = f.K.passive;
  G.shake = Math.max(G.shake, .5); G.hs = Math.max(G.hs || 0, d.hitstop || .1);
  G.waves.push({x:cx0, y:cy0, r:d.radius, life:.55, max:.55, col:'#ff5fa2', fill:'#ffd23f'});
  G.waves.push({x:cx0, y:cy0, r:d.radius * .7, life:.4, max:.4, col:'#2fd0c4', fill:'#2fd0c4'});
  G.rings.push({x:cx0, y:cy0, life:.3});
  for(let i = 0; i < 60; i++){ const a = Math.random() * 6.283, v = 200 + Math.random() * 520; G.parts.push({x:cx0, y:cy0, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 120, life:.6, col:PAINT_COLS[i % 3].c}); }
  { const R = d.radius * .92, rr = Math.random;                                                  // THE DRAWING EXPLODES: paint flies out of every part of the picture, big splats land on the floors all around
    MP_ART.forEach(s => s.p.forEach((q, i) => { if(i % 4) return; const px = Z.x + q[0] * R, py = Z.y0 - 2 - q[1] * R, ang = Math.atan2(py - cy0, px - cx0), v = 260 + rr() * 520;
      G.parts.push({x:px, y:py, vx:Math.cos(ang) * v + (rr() - .5) * 120, vy:Math.sin(ang) * v - 140 - rr() * 160, life:.7 + rr() * .4, col:s.c}); }));
    for(let i = 0; i < 12; i++){ const px = Z.x + (rr() - .5) * d.radius * 3, gy = groundAt(px, Z.y0); if(gy != null) pbsPush({x:px, y:gy - 24, gy, col:Math.floor(rr() * 3), big:i < 6 ? 1 : 0, dir:rr() < .5 ? -1 : 1, seed:rr() * 90}); }
    pbsPush({x:Z.x, y:cy0, gy:Z.y0, col:Math.floor(rr() * 3), big:1, dir:f.face, seed:rr() * 90}); }
  foesOf(f).forEach(e => {
    if(e.inv > 0 || Math.hypot(e.x - cx0, (e.y - e.h / 2) - cy0) > d.radius) return;
    const hp0 = e.hp + (e.bar || 0);
    hurt(e, {c:f.c, A:f.A, face:Math.sign(e.x - cx0) || f.face, src:f});
    if(!e.dead && e.hp + (e.bar || 0) < hp0 && P && P.kind === 'paint'){   // it really landed: FULL Paint Stacks at once (Sticky Situation fully on)
      const S = e.paint || (e.paint = {n:0, tm:0, d:P}); S.d = P; S.n = Math.min(P.max, d.stacks || P.max); S.tm = P.decay;
      G.pops.push({x:e.x, y:e.y - e.h - 22, txt:'STUCK!', life:.8});
      for(let i = 0; i < 12; i++) G.parts.push({x:e.x + (Math.random() - .5) * 20, y:e.y - Math.random() * e.h, vx:(Math.random() - .5) * 220, vy:-Math.random() * 200, life:.4, col:PAINT_COLS[i % 3].c});
    }
  });
}
function mpStep(f, o, dt){
  const Z = f.mp, d = Z.d, rise = d.rise != null ? d.rise : 90; Z.t += dt; f.vx = f.vy = 0;
  let h;
  if(Z.t < Z.Tj){ const k = Z.t / Z.Tj; h = rise * (1 - (1 - k) * (1 - k)); if(!Z.up){ Z.up = true; G.rings.push({x:f.x, y:f.y - 4, life:.25}); } }   // the hop up
  else if(Z.t < Z.Tj + Z.Tp){ h = rise + Math.sin(G.t * 9) * 3; if(Math.random() < dt * 30) G.parts.push({x:Z.x + (Math.random() - .5) * (d.radius * 1.4), y:Z.y0 - 2, vx:(Math.random() - .5) * 60, vy:-30 - Math.random() * 90, life:.35, col:PAINT_COLS[Math.floor(Math.random() * 3)].c}); }   // hovering: painting
  else{
    if(!Z.blasted){ Z.blasted = true; mpBlast(f, Z); }
    const k = Math.min(1, (Z.t - Z.Tj - Z.Tp) / Z.Tl); h = rise * (1 - k * k);                  // she drops back down
  }
  f.x = Z.x; f.y = Z.y0 - h; f.gr = false;
  if(Z.t >= Z.T){ f.y = Z.y0; f.gr = true; f.jumps = 2; mpEnd(f, false); }
}
// ---- CHAIN ROPE (Aftertaste: Meat Hook + Slaughterhouse): a verlet chain of nodes {x, y, px, py}. a / b = the pinned ends {x, y} (null = that end is free).
//      seg = the longest gap between two neighbours, so a chain longer than the distance between its ends has SLACK: it sags, whips and bends. ----
const ROPE_SEG = 12;
const ropeNode = (x, y) => ({x, y, px:x, py:y});
function ropeStep(R, dt, a, b, seg, g, damp){
  const n = R.length; if(n < 2) return;
  const gg = g * dt * dt, i0 = a ? 1 : 0, i1 = b ? n - 2 : n - 1;
  for(let i = i0; i <= i1; i++){ const p = R[i], vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp; p.px = p.x; p.py = p.y; p.x += vx; p.y += vy + gg; }
  if(a){ R[0].x = R[0].px = a.x; R[0].y = R[0].py = a.y; }
  if(b){ R[n - 1].x = R[n - 1].px = b.x; R[n - 1].y = R[n - 1].py = b.y; }
  for(let it = 0; it < 8; it++) for(let i = 0; i < n - 1; i++){
    const p = R[i], q = R[i + 1], dx = q.x - p.x, dy = q.y - p.y, dd = Math.hypot(dx, dy);
    if(dd <= seg || dd < 1e-6) continue;
    const wp = (i === 0 && a) ? 0 : 1, wq = (i + 1 === n - 1 && b) ? 0 : 1, ws = wp + wq; if(!ws) continue;
    const k = (dd - seg) / dd / ws;
    p.x += dx * k * wp; p.y += dy * k * wp; q.x -= dx * k * wq; q.y -= dy * k * wq;
  }
}
function ropeFeed(R){   // the head moved on: lay a new free link behind it every ROPE_SEG px (the chain keeps the path the head flew)
  const n = R.length, p = R[n - 2], q = R[n - 1];
  if(Math.hypot(q.x - p.x, q.y - p.y) >= ROPE_SEG) R.splice(n - 1, 0, ropeNode(q.x, q.y));
}
const hkDiff = (a, b) => { let x = a - b; while(x > Math.PI) x -= Math.PI * 2; while(x < -Math.PI) x += Math.PI * 2; return x; };
const hookHand = f => f.hookEnd ? {x:f.hookEnd.x, y:f.hookEnd.y} : {x:f.x + f.face * 16, y:f.y - 34};   // where the chain leaves him (art.js sets f.hookEnd = the end of the handle)
function sparkAt(x, y, n, spd, cols){ for(let i = 0; i < n; i++) G.parts.push({x, y, vx:(Math.random() - .5) * spd, vy:(Math.random() - .8) * spd, life:.22 + Math.random() * .3, col:cols[Math.floor(Math.random() * cols.length)]}); }
function dropChain(R, life){   // a cut / released chain falls to the floor as a limp rope
  if(R && R.length > 2) (G.dch = G.dch || []).push({R:R.map(p => ({x:p.x, y:p.y, px:p.px, py:p.py})), age:0, life:life || .7});
}
function drawChain(R, alpha){   // art.js chain() lays the links along the rope (plain line if a hero has none)
  const ca = Characters.artOf('aftertaste').chain; cx.save(); if(alpha != null) cx.globalAlpha = alpha;
  if(ca) ca(cx, R); else { cx.strokeStyle = '#aab0b7'; cx.lineWidth = 2; cx.beginPath(); R.forEach((p, i) => i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.stroke(); }
  cx.restore();
}
// MEAT HOOK flight. ph 3 = wind-up (the hook whirls round his hand), 0 = flying out (it TARGETS the enemy: bends toward them if they are inside the aim cone), 1 = pulling the enemy back
// along the chain, 2 = reeling back empty. The chain (h.rope) is a real rope: it keeps the curve the hook flew and swings / sags / whips as it moves.
function hookStep(f, o, dt){
  const h = f.hk, d = h.d, R = h.rope, hand = hookHand(f);
  h.ox = hand.x; h.oy = hand.y; h.t += dt;
  if(f.stun > 0 || (h.ph === 1 && o.inv > .5)){ dropChain(R); f.hk = null; return; }   // he got hit / the enemy was knocked out: the chain is cut and falls
  const head = () => { R[R.length - 1].x = h.x; R[R.length - 1].y = h.y; };
  if(h.ph === 3){   // CAST: the hook whirls round his hand, faster and wider, then is let go in front of him
    const w = d.wind || .16, k = Math.min(1, h.t / w), th = h.a0 + h.t * (14 + 30 * k) * h.side, r = 14 + 24 * k;
    h.x = h.ox + Math.cos(th) * r; h.y = h.oy + Math.sin(th) * r * .8; h.ang = th + h.side * Math.PI / 2;
    head(); ropeFeed(R);
    if(Math.random() < dt * 70) G.parts.push({x:h.x, y:h.y, vx:-Math.sin(th) * 160 * h.side, vy:Math.cos(th) * 120 * h.side, life:.2, col:Math.random() < .5 ? '#ff6a4a' : '#e8ecf0'});
    if(h.t >= w){   // let go: the hook leaves slightly off the aim and curves in
      h.ph = 0; h.t = 0; h.trav = 0; h.ang = h.aim + h.side * (d.bend == null ? .6 : d.bend);
      G.rings.push({x:h.x, y:h.y, life:.22}); sparkAt(h.x, h.y, 14, 440, ['#ff6a4a', '#e8ecf0', '#b3202a']); G.shake = Math.max(G.shake, .1);
    }
  }else if(h.ph === 0){
    let ta = h.aim; h.lock = false;
    if(o && !o.dead && o.hp > 0){   // TARGETING: an enemy inside the aim cone pulls the hook toward them (limited turn rate, so a fast dodge still beats it)
      const ex = o.x, ey = o.y - o.h / 2, dist = Math.hypot(ex - h.ox, ey - h.oy), toE = Math.atan2(ey - h.oy, ex - h.ox);
      const ahead = (ex - h.x) * Math.cos(h.ang) + (ey - h.y) * Math.sin(h.ang) > -o.w * .5;   // never makes a U-turn after it has flown past them
      if(dist <= d.range + 30 && Math.abs(hkDiff(toE, h.aim)) <= (d.cone || .7) && ahead){ ta = Math.atan2(ey - h.y, ex - h.x); h.lock = true; }
    }
    const turn = (d.turn || 9) * dt; h.ang += clampN(hkDiff(ta, h.ang), -turn, turn);
    const total = d.speed * dt, n = Math.max(1, Math.ceil(total / 8)); let hit = false;   // small steps so a fast hook cannot jump over the enemy
    for(let i = 0; i < n && !hit; i++){
      const st = total / n; h.x += Math.cos(h.ang) * st; h.y += Math.sin(h.ang) * st; h.trav += st; head(); ropeFeed(R);
      if(o.inv <= 0 && h.x + d.r > o.x - o.w / 2 && h.x - d.r < o.x + o.w / 2 && h.y + d.r > o.y - o.h && h.y - d.r < o.y) hit = true;
    }
    G.parts.push({x:h.x - Math.cos(h.ang) * 6, y:h.y - Math.sin(h.ang) * 6, vx:(Math.random() - .5) * 70, vy:(Math.random() - .5) * 70, life:.24, col:Math.random() < .5 ? '#ff5a3c' : '#e8ecf0'});   // the hook leaves a glowing trail
    if(hit){
      h.x = o.x; h.y = o.y - o.h / 2; h.sy = o.y; head();                       // it bites in at their centre
      hurt(o, {c:f.c, A:h.A, face:Math.sign(o.x - f.x) || f.face, src:f});
      G.rings.push({x:h.x, y:h.y, life:.25}); sparkAt(h.x, h.y, 18, 520, ['#b3202a', '#8f1620', '#e8ecf0']); G.pops.push({x:o.x, y:o.y - o.h - 18, txt:'HOOKED', life:.7});
      if(f.hk){ h.ph = 1; h.t = 0; h.dir = Math.sign(o.x - f.x) || f.face; }
    }else if(h.trav >= d.range || h.x < -80 || h.x > W + 80 || h.y < -200 || h.y > H + 120) h.ph = 2;   // a miss: reel it back
  }else{   // 1 = hauling the enemy in, 2 = reeling in empty: the head travels back along the chain, link by link
    const pulling = h.ph === 1, dir = h.dir || f.face, sd = f.w / 2 + o.w / 2 + 6, tx = f.x + dir * sd;   // dir: the side they were hooked on (fixed, so they never cross over him)
    let rem = (pulling ? d.pull : d.speed * 1.5) * dt, done = false;
    if(pulling){ o.stun = Math.max(o.stun, .12); o.vx = o.vy = 0; }      // dragged: cannot act
    while(rem > 0 && !done){
      const n = R.length, ropeOn = n > 2 && !(pulling && Math.abs(R[n - 2].x - f.x) <= sd);   // the last links are skipped: they would put the enemy inside him
      const g = ropeOn ? R[n - 2] : (pulling ? {x:tx, y:f.y - o.h / 2} : {x:h.ox, y:h.oy});
      const dx = g.x - h.x, dy = g.y - h.y, m = Math.hypot(dx, dy);
      if(m > 1) h.ang = Math.atan2(dy, dx);
      if(m <= rem){ h.x = g.x; h.y = g.y; rem -= m; if(ropeOn) R.splice(n - 2, 1); else done = true; }
      else{ h.x += dx / m * rem; h.y += dy / m * rem; rem = 0; }
    }
    head();
    if(pulling){
      o.x = h.x; o.y = Math.min(h.y + o.h / 2, Math.max(f.y, h.sy || f.y)); f.face = dir;
      if(Math.random() < dt * 40){ const q = R[Math.floor(Math.random() * R.length)]; G.parts.push({x:q.x, y:q.y, vx:(Math.random() - .5) * 120, vy:-30 - Math.random() * 60, life:.2, col:'#e8ecf0'}); }   // taut chain: sparks
    }
    if(done || h.t > 1.5){
      if(pulling){ o.x = tx; o.y = f.y; o.vx = o.vy = 0; o.stun = Math.max(o.stun, d.endStun || .3); G.rings.push({x:tx, y:f.y - 30, life:.25}); G.shake = Math.max(G.shake, .18); sparkAt(tx, f.y - 30, 14, 420, ['#b3202a', '#e8ecf0']); }
      else{ G.rings.push({x:h.ox, y:h.oy, life:.18}); }
      f.hk = null; return;
    }
  }
  if(f.hk === h) ropeStep(R, dt, hand, {x:h.x, y:h.y}, ROPE_SEG, 520, .985);
}
// ---- PASSIVE DIVINE RETRIBUTION (Paladin) ----
// skills.js passive:{kind:'retribution', max, radius, dmg, kbx, kby, stunx}. Every enemy attack that damages him = 1 Divine Charge (max `max`). One charge per ATTACK, never per damage tick:
// an attack is told apart by its id (A.hid: projectiles, Umbra skills) or else by the attacker's attack token (f.atkTok, bumps each time a new swing / skill starts).
// At full charges the passive is READY: the NEXT attack of his that connects (basic or skill) also releases a holy shockwave on that same hit: holy damage + knockback away from him, all charges spent.
function atkToken(f){   // a new attack started = a new token (A object changed, or the attack timer jumped up)
  if(f.A !== f.tA || f.atk > f.tAtk + .02) f.atkTok++;
  f.tA = f.A; f.tAtk = f.atk;
  return f.atkTok;
}
function retributionGain(o, src, A){
  const P = o.K.passive, key = A.hid ? 'h' + A.hid : 's' + src.idx + ':' + atkToken(src);
  if(o.dvKey === key) return;                       // the same attack again (extra damage tick): no extra charge
  o.dvKey = key;
  if(o.dv >= P.max) return;
  o.dv++;
  hfx({k:'burst', x:o.x - (P.max - 1) * 6 + (o.dv - 1) * 12, y:o.y - o.h - 26, r:20, life:.25, sp:hrays(8, .6, 1)});   // the new pip flashes
  if(o.dv >= P.max){ G.pops.push({x:o.x, y:o.y - o.h - 22, txt:'RETRIBUTION READY', life:1}); hfx({k:'ring', x:o.x, y:o.y - o.h / 2, r:48, life:.4, n:8, rot:0}); hfx({k:'flash', x:o.x, y:o.y - o.h / 2, r:90, life:.3}); for(let i = 0; i < 12; i++) hmote(o.x, o.y - o.h / 2, (Math.random() - .5) * 300, (Math.random() - .8) * 260, .5, 2.2, null, 200); }
}
function retributionHit(src, o, A, P){   // runs inside the hit that connects (hurt -> onLanded), so the shockwave lands together with it
  if(A.noRetri || src.dv < P.max || o.hp <= 0) return;
  src.dv = 0; src.dvKey = null;
  const cxp = src.x, cyp = src.y - src.h / 2, dir = Math.sign(o.x - src.x) || src.face;
  hfx({k:'flash', x:cxp, y:cyp, r:P.radius * 1.1, life:.2});
  hfx({k:'ring', x:cxp, y:cyp, r:P.radius, life:.38, rot:Math.random() * 6, n:12});                    // golden nova around him
  hfx({k:'nova', x:cxp, y:src.y - 2, r:P.radius, flat:.22, life:.4});
  hfx({k:'burst', x:cxp, y:cyp, r:P.radius * .8, life:.28, sp:hrays(14, .5, 1)});
  G.shake = Math.max(G.shake, .25);
  G.pops.push({x:src.x, y:src.y - src.h - 22, txt:'DIVINE RETRIBUTION', life:1});
  for(let i = 0; i < 16; i++) hmote(cxp + (Math.random() - .5) * 30, cyp + (Math.random() - .5) * 30, (Math.random() - .5) * 560, (Math.random() - .6) * 300, .45 + Math.random() * .2, 2 + Math.random() * 2, null, 300);
  if(Math.hypot(o.x - cxp, (o.y - o.h / 2) - cyp) > P.radius) return;     // outside the (small) shockwave: no damage, the charges are still spent
  let dmg = (10 + src.c.hp / 40) * 2.2 * (1 - armOf(o) / 50) * P.dmg, shown;
  if(o.bar > 0){ const ab = Math.min(o.bar, dmg); o.bar -= ab; dmg -= ab; }
  shown = Math.round(dmg);
  o.hp -= dmg;
  G.pops.push({x:o.x + (Math.random() - .5) * 16, y:o.y - o.h - 22, txt:shown, life:.8});
  if(o.capturedBy == null && !o.slam){                                      // knockback: away from the Paladin (not while they are held by a grab / slam)
    o.vx = dir * KB.x * (P.kbx ?? 1); o.vy = KB.y * (P.kby ?? 1); o.gr = false;
    o.stun = Math.max(o.stun, KB.stun * (P.stunx || 1)); o.inv = Math.max(o.inv, .15); o.flash = .12;
  }
}
// ===================== FOUNDRY - THE MOLTEN CORE (stepFoundry / stepLava) =====================
// skills.js: passive kind 'heat' (FORGED IN FIRE), skills 'lavawave' (MAGMA SLAM) + 'forgearmor' (FORGE ARMOR), ultimate 'eruption' (MOLTEN ERUPTION) and the held key hold.kind 'furnace' (FURNACE BLAST: only with a FULL heat bar).
// Only numbers and texts live in skills.js; this is the engine.
//   f.heat 0..max (f.mol = molten now) | f.fa = FORGE ARMOR {t, cast, dur, dr, atk} | f.eru = MOLTEN ERUPTION {t, cast, dur, dr, next, sl} | f.fn = FURNACE BLAST {t, open, dur, b}
//   G.lw = lava waves rolling along a floor | G.lava = burning pools (+ floor cracks / splats = pure decoration, dmg 0) | G.gey = geysers (warn crack, then the column) | G.lg = flung globs / droplets of lava (they splash where they land)
//   The HOST simulates them, the online guest only draws what the snapshots carry.
const fh = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };   // tiny stable hash 0..1 (organic shapes that do not jitter between frames)
const isMolten = f => { const P = f.K && f.K.passive; return !!P && P.kind === 'heat' && (f.heat || 0) >= P.molten; };
function foundryHeat(f, n){ const P = f.K && f.K.passive; if(P && P.kind === 'heat') f.heat = Math.min(P.max, (f.heat || 0) + n); }
// burn damage: armor counts, NO knockback / flinch / hit-stop (so it never interrupts anything) and it ignores the short hit invulnerability. Forge Armor's +atk counts too.
function lavaDmg(src, e, mult){
  if(!e || e.dead || e.hp <= 0 || e.inv > .3 || e.capturedBy != null || e.slam) return;
  let dmg = (10 + src.c.hp / 40) * 2.2 * (1 - armOf(e) / 50) * mult * (src.fa ? 1 + src.fa.atk : 1), shown = Math.round(dmg);
  if(e.bar > 0){ const ab = Math.min(e.bar, dmg); e.bar -= ab; dmg -= ab; shown = dmg > 0 ? Math.round(dmg) : 'BLOCK'; }
  e.hp -= dmg; comboHit(src, e, true);
  G.pops.push({x:e.x + (Math.random() - .5) * 14, y:e.y - e.h - 4, txt:shown, life:.6});
  for(let i = 0; i < 4; i++) G.parts.push({x:e.x + (Math.random() - .5) * 14, y:e.y - Math.random() * e.h, vx:(Math.random() - .5) * 90, vy:-60 - Math.random() * 120, life:.4, col:i % 2 ? '#ff8a1e' : '#ffd36b'});
  if(e.hp <= 0) ko(e);
}
function lavaFx(x, y, n, spd){ for(let i = 0; i < n; i++){ const a = -Math.PI * (.1 + .8 * Math.random()), v = (spd || 300) * (.35 + Math.random() * .65); G.parts.push({x:x + (Math.random() - .5) * 20, y:y - 2, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.4 + Math.random() * .4, col:i % 3 === 0 ? '#ffe08a' : i % 3 === 1 ? '#ff8a1e' : '#e8350a'}); } }
function dustFx(x, y, n, spd){ for(let i = 0; i < n; i++){ const s = i % 2 ? 1 : -1; G.parts.push({x:x + s * 8, y:y - 2, vx:s * (spd || 260) * (.3 + Math.random() * .7), vy:-Math.random() * 60, life:.35 + Math.random() * .3, col:i % 3 ? '#8a7466' : '#5e4f48'}); } }   // dust blown out along the floor
// pools: kind 'pool' burns (dmg per tick), 'crack' = a glowing fissure in the floor and 'splat' = a droplet that landed (both only decoration, dmg 0)
function addPool(src, x, y, w, life, dmg, tick, kind, dir){
  const L = G.lava || (G.lava = []); L.push({src, x, y, w, t:0, life, dmg, tick, sd:Math.random() * 90, kind:kind || 'pool', dir:dir || 1});
  if(L.length > 90) L.shift();
}
function addCrack(src, x, y, len, dir){ addPool(src, x, y, len, 1.2 + Math.random() * .5, 0, 1, 'crack', dir); }
// a glob / droplet of lava flung through the air: gravity, it splashes (and, if it has a `pool`, leaves a burning pool) where it lands, and `dmg` x burns whoever it touches on the way
function lavaGlob(src, x, y, vx, vy, o){
  o = o || {}; const L = G.lg || (G.lg = []);
  L.push({src, x, y, vx, vy, t:0, r:o.r || 3, pool:o.pool || null, dmg:o.dmg || 0, hit:false});
  if(L.length > 160) L.shift();
}
// PASSIVE: heat cools (never while Forge Armor / the ultimate run), and past the MOLTEN notch every `tick` s each enemy within `radius` px burns for `burn` x damage.
function foundryStep(f, o, dt){
  const P = f.K.passive;
  const hd = f.K.hold && f.K.hold.kind === 'furnace' ? f.K.hold : null;
  if(!hd || f.heat < P.max - .01 || f.rdyT == null) f.rdyT = hd ? hd.ready || 0 : 0;            // a FULL bar does not cool for hold.ready s: the time to use the held key
  if(f.fa || f.eru) f.heat = P.max;
  else if(hd && f.heat >= P.max - .01 && f.rdyT > 0) f.rdyT -= dt;
  else f.heat = Math.max(0, (f.heat || 0) - P.decay * dt);
  const mol = f.heat >= P.molten;
  if(mol !== !!f.mol){
    f.mol = mol;
    if(mol){ if(!f.fa && !f.eru) G.pops.push({x:f.x, y:f.y - f.h - 40, txt:'MOLTEN', life:.8}); lavaFx(f.x, f.y - f.h / 2, 14, 280); }
  }
  const full = f.heat >= P.max - .01;                                                           // a full bar = the held key is ready
  if(full && !f.rdy && f.K.hold && f.K.hold.kind === 'furnace' && !f.fa && !f.eru){ G.pops.push({x:f.x, y:f.y - f.h - 74, txt:f.K.hold.name + ' READY', life:1}); lavaFx(f.x, f.y - f.h * .6, 10, 220); }
  f.rdy = full;
  if(mol){
    if(Math.random() < dt * 22) G.parts.push({x:f.x + (Math.random() - .5) * 26, y:f.y - Math.random() * f.h, vx:(Math.random() - .5) * 40, vy:-50 - Math.random() * 90, life:.5, col:Math.random() < .5 ? '#ff8a1e' : '#ffd36b'});
    f.bT = (f.bT || 0) - dt;
    if(f.bT <= 0){ f.bT = P.tick; foesOf(f).forEach(e => { if(Math.hypot(e.x - f.x, (e.y - e.h / 2) - (f.y - f.h / 2)) <= P.radius + e.w / 2) lavaDmg(f, e, P.burn); }); }
  }else f.bT = 0;
}
// SKILL II FORGE ARMOR: protected from the first frame of the cast; the buff then lasts `dur` s after the cast. Damage x(1 - dr) / no knockback / his hits x(1 + atk) are applied in hurt().
// The cast is the armor heating UP from the feet to the head (flame jets out of the floor); the moment it is done he stomps and a flare shoots out of him (drawn in foundryHud from f.fa.t).
function faStep(f, dt){
  const F = f.fa, pre = F.t < F.cast; F.t += dt;
  if(Math.random() < dt * 40) G.parts.push({x:f.x + (Math.random() - .5) * 28, y:f.y - Math.random() * f.h, vx:(Math.random() - .5) * 70, vy:-70 - Math.random() * 120, life:.5, col:Math.random() < .5 ? '#fff3c4' : '#ff9a2a'});
  if(pre && F.t < F.cast && Math.random() < dt * 30) G.parts.push({x:f.x + (Math.random() - .5) * 60, y:f.y - 2, vx:(Math.random() - .5) * 50, vy:-160 - Math.random() * 180, life:.45, col:Math.random() < .5 ? '#ff6a14' : '#ffd36b'});   // sparks leap off the floor while the armor heats
  if(pre && F.t >= F.cast){ G.shake = Math.max(G.shake, .32); G.hs = Math.max(G.hs || 0, .05); dustFx(f.x, f.y, 12, 330); lavaFx(f.x, f.y - f.h * .5, 22, 420); }   // the stomp: the armor is done
  if(F.t >= F.cast + F.dur){ f.fa = null; lavaFx(f.x, f.y - f.h / 2, 12, 240); }
}
// SKILL I MAGMA SLAM: the hammer lands at d.delay s of the cast (stepF calls this), the wave rolls from there.
function lavaWaveSpawn(f){
  const d = f.K.skills.find(k => k && k.kind === 'lavawave'), P = platUnder(f); if(!d) return;
  const dir = f.face || 1, x0 = f.x + dir * (f.w / 2 + 34), y0 = P ? P.y : f.y;
  G.shake = Math.max(G.shake, .5); G.hs = Math.max(G.hs || 0, .09); lavaFx(x0, y0, 20, 420); dustFx(x0, y0, 10, 300);
  for(let i = 0; i < 12; i++) lavaGlob(f, x0 + (Math.random() - .5) * 20, y0 - 8, dir * (60 + Math.random() * 260) + (Math.random() - .5) * 120, -300 - Math.random() * 380, {r:2 + Math.random() * 3});   // the floor bursts: lava thrown up and forward
  if(!P) return;                                                   // slammed in the air: no floor to roll on
  const lo = P.x + 6, hi = P.x + P.w - 6; if(x0 < lo || x0 > hi) return;   // right at the platform edge: nothing to roll on
  addCrack(f, x0, y0, 70 + Math.random() * 30, dir); addCrack(f, x0, y0, 40 + Math.random() * 20, -dir); addCrack(f, x0 + dir * 60, y0, 90 + Math.random() * 40, dir);   // the floor splits where the hammer lands
  (G.lw = G.lw || []).push({src:f, dir, x:x0, y:y0, lo, hi, left:d.range, t:0, hit:false, acc:46, fl:0, hid:++HID});
}
// ULTIMATE MOLTEN ERUPTION: cast (the hammer slam), then for `dur` s a geyser every `gap` s on / around the nearest enemy.
function eruStep(f, o, dt){
  const E = f.eru, d = f.K.ultimate;
  E.t += dt;
  if(!d || f.capturedBy != null || f.frz > 0 || f.onsl || f.slaughter){ f.eru = null; return; }
  if(!E.sl && E.t >= E.cast * .66){                                // the hammer hits the floor: it splits, lava is thrown out of the crack
    E.sl = true; const sx = f.x + (f.face || 1) * 40, sd = f.face || 1;
    G.shake = Math.max(G.shake, .7); G.hs = Math.max(G.hs || 0, .12); dustFx(sx, f.y, 18, 420); lavaFx(sx, f.y, 30, 520);
    for(let i = 0; i < 7; i++) addCrack(f, sx + (i % 2 ? 1 : -1) * (10 + i * 12), f.y, 70 + Math.random() * 110, i % 2 ? 1 : -1);
    for(let i = 0; i < 26; i++) lavaGlob(f, sx + (Math.random() - .5) * 24, f.y - 6, (Math.random() - .5) * 760, -380 - Math.random() * 520, {r:2 + Math.random() * 3.5});
  }
  if(E.t >= E.cast){
    while(E.next <= E.t && E.next < E.cast + E.dur){
      E.next += d.gap;
      if(!o || o.dead || o.hp <= 0) continue;
      let x = o.x; if(Math.random() >= d.bias) x += (Math.random() < .5 ? -1 : 1) * (30 + Math.random() * Math.max(0, d.spread - 30));
      x = clampN(x, 24, W - 24);
      let gy = groundAt(x, o.y - 30); if(gy == null){ x = o.x; gy = groundAt(x, o.y - 30); }
      if(gy == null) continue;
      (G.gey = G.gey || []).push({src:f, x, y:gy, t:0, warn:d.warn, life:d.life, w:48, h:190, hit:{}, hid:E.hid});
    }
  }
  if(E.t >= E.cast + E.dur){ f.eru = null; lavaFx(f.x, f.y - f.h / 2, 12, 240); }
}
// HELD KEY FURNACE BLAST (hold.kind 'furnace'): hold ATK with a FULL heat bar. The chest furnace opens (hold.open s, rooted), then it BLASTS: a shockwave hurts + shoves everyone close (hold.r), then for hold.dur s lava is spat out of the chest in arcs: every glob leaves a burning pool where it lands (the lava trail),
// and enemies near him burn while it lasts. The heat bar is emptied when it starts. Hit / frozen / grabbed = cancelled.
function furnaceStep(f, dt){
  const d = f.K.hold, P = f.K.passive, S = f.fn;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  if(f.fnCd > 0) f.fnCd -= dt;
  if(!f.in.held) f.fnLock = false;                                  // a new hold is needed to start it again
  if(S){
    if(f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter || !f.A || f.A.skill !== 'furnace' || f.atk <= 0){ f.fn = null; return; }
    S.t += dt; f.vx = 0;
    const cxp = f.x + f.face * 12, cyp = f.y - f.h * .62;           // the furnace door on his chest
    if(S.t < d.open){                                               // opening: the glow builds, steam and sparks leak out of the chest
      if(Math.random() < dt * 40) G.parts.push({x:cxp + f.face * 6, y:cyp + (Math.random() - .5) * 14, vx:f.face * (30 + Math.random() * 90), vy:-30 - Math.random() * 90, life:.4, col:Math.random() < .5 ? '#ffd36b' : '#ff7a1a'});
      if(Math.random() < dt * 12) G.shake = Math.max(G.shake, .05);
    }
    if(S.t >= d.open && !S.b){                                      // BLAST
      S.b = true; S.acc = 0; S.bT = 0;
      G.shake = Math.max(G.shake, .7); G.hs = Math.max(G.hs || 0, .12); G.pops.push({x:f.x, y:f.y - f.h - 34, txt:d.name, life:.8});
      lavaFx(cxp, cyp, 28, 560); dustFx(f.x, f.y, 14, 420);
      const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg, kbx:d.kbx, kby:d.kby, stunx:d.stunx, hitstop:d.hitstop || .1, shake:d.shake || 3, noSlash:true, step:0};
      foesOf(f).forEach(e => {                                      // everybody close to him is blown away (never his own team)
        if(e.dead || e.inv > 0 || e.capturedBy != null) return;
        const dx = e.x - f.x, dy = (e.y - e.h / 2) - (f.y - f.h / 2);
        if(Math.hypot(dx, dy * 1.2) <= d.r + e.w / 2) hurt(e, {c:f.c, A:{...A, skill:'furnace', hid:++HID}, face:Math.sign(dx) || f.face, src:f});
      });
      const pl = platUnder(f); if(pl){ addCrack(f, f.x + 20 * f.face, pl.y, 90, f.face); addCrack(f, f.x - 20 * f.face, pl.y, 60, -f.face); }
      for(let i = 0; i < 10; i++){ const a = -.2 - Math.random() * 1.1, v = 360 + Math.random() * 300; lavaGlob(f, cxp, cyp, Math.cos(a) * v * f.face, Math.sin(a) * v, {r:3 + Math.random() * 3, dmg:d.globDmg, pool:{w:46 + Math.random() * 22, life:d.poolLife, dmg:d.poolDmg, tick:d.poolTick}}); }
    }
    if(S.b && S.t < d.open + d.dur){                                // spraying: lava arcs out of the chest and lands as a trail of burning pools
      S.acc += dt * d.globs / d.dur;
      while(S.acc >= 1){
        S.acc -= 1; const back = Math.random() < .22, a = -(.15 + Math.random() * 1.15), v = (back ? 200 : 260) + Math.random() * (back ? 160 : 300), sd = back ? -f.face : f.face;
        lavaGlob(f, cxp, cyp, Math.cos(a) * v * sd, Math.sin(a) * v, {r:2.6 + Math.random() * 3, dmg:d.globDmg, pool:{w:44 + Math.random() * 24, life:d.poolLife, dmg:d.poolDmg, tick:d.poolTick}});
      }
      S.bT -= dt; if(S.bT <= 0){ S.bT = .25; foesOf(f).forEach(e => { if(Math.hypot(e.x - f.x, (e.y - e.h / 2) - (f.y - f.h / 2)) <= d.r * .8 + e.w / 2) lavaDmg(f, e, d.burn); }); }   // the heat of the blast burns everything near him
      if(Math.random() < dt * 50) G.parts.push({x:cxp, y:cyp, vx:f.face * (200 + Math.random() * 300), vy:-100 - Math.random() * 200, life:.4, col:Math.random() < .5 ? '#fff3c4' : '#ff8a1e'});
    }
    if(S.t >= d.open + d.dur + (d.recover || .3)) f.fn = null;
    return;
  }
  if(f.in.held && !f.fnLock && !(f.fnCd > 0) && f.heldT >= d.after && (f.heat || 0) >= P.max - .01 && f.gr && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    const T = d.open + d.dur + (d.recover || .3);
    startSkillA(f, skillA(d, {time:T, cd:T, root:true, noSlash:true, step:-1}));
    f.fn = {t:0, open:d.open, dur:d.dur, b:false}; f.fnLock = true; f.fnCd = d.cd || 0; f.comboT = 0; f.aqB = 0; f.charging = false; f.chg = 0;
    f.heat = 0; f.mol = false; f.rdy = false;                       // the heat is spent
    lavaFx(f.x, f.y - f.h * .6, 8, 200);
  }
}
// waves, pools, globs and geysers (host only). A lava pool hurts an enemy standing in it (feet near the floor, a jump gets out) once per tick, however many pools overlap.
function stepLava(dt){
  G.f.forEach(q => { if(q.lavaT > 0) q.lavaT -= dt; });
  const wallAt = (x, y) => G.P.some(p => x + 8 > p.x && x - 8 < p.x + p.w && y > p.y + 2 && y - 30 < p.y + p.h);   // a pillar / platform side in the way
  for(const w of (G.lw || [])){
    const d = w.src.K.skills.find(k => k && k.kind === 'lavawave'); if(!d){ w.done = true; continue; }
    w.t += dt;
    const st = Math.min(w.left, d.speed * dt), nx = w.x + w.dir * st;
    if(nx < w.lo || nx > w.hi || wallAt(nx, w.y)){ w.done = true; lavaFx(w.x, w.y, 10, 300); for(let i = 0; i < 6; i++) lavaGlob(w.src, w.x, w.y - 20, -w.dir * Math.random() * 140 + (Math.random() - .5) * 120, -260 - Math.random() * 200, {r:2.5}); continue; }   // stops at a platform edge or a pillar: it splashes against it
    w.x = nx; w.left -= st; w.acc += st; w.fl += dt;
    while(w.acc >= 46){ w.acc -= 46; addPool(w.src, w.x - w.dir * w.acc, w.y, 50 + Math.random() * 18, d.poolLife, d.pool.dmg, d.pool.tick); }
    while(w.fl >= .05){ w.fl -= .05; lavaGlob(w.src, w.x + w.dir * 14, w.y - 26, w.dir * (60 + Math.random() * 200) + (Math.random() - .5) * 80, -220 - Math.random() * 260, {r:1.8 + Math.random() * 2.4}); }   // the crest throws droplets ahead of it
    if(!w.hit) for(const e of foesOf(w.src)){                      // the first thing it hits is thrown up (one hit per wave)
      if(e.inv > .2 || e.capturedBy != null || e.slam) continue;
      if(Math.abs(e.x - w.x) < e.w / 2 + 24 && e.y > w.y - 50 && e.y < w.y + 10){
        w.hit = true; lavaFx(e.x, e.y - 10, 18, 380); G.shake = Math.max(G.shake, .3);
        for(let i = 0; i < 12; i++) lavaGlob(w.src, e.x, e.y - 12, (Math.random() - .5) * 420, -380 - Math.random() * 380, {r:2 + Math.random() * 3});
        hurt(e, {c:w.src.c, A:skillA({kind:'lavawave', ...d.hit}, {hid:w.hid}), face:w.dir, src:w.src}); break;
      }
    }
    if(w.left <= 0) w.done = true;
  }
  if(G.lw) G.lw = G.lw.filter(w => !w.done);
  for(const g of (G.lg || [])){                                      // lava globs / droplets
    g.t += dt; g.vy += 1100 * dt; const py = g.y; g.x += g.vx * dt; g.y += g.vy * dt;
    if(g.dmg > 0 && !g.hit) for(const e of foesOf(g.src)){ if(Math.abs(e.x - g.x) < e.w / 2 + 8 && g.y > e.y - e.h - 4 && g.y < e.y + 4){ g.hit = true; lavaFx(g.x, g.y, 6, 200); lavaDmg(g.src, e, g.dmg); break; } }
    if(g.vy > 0) for(const p of G.P){
      if(g.x >= p.x && g.x <= p.x + p.w && py <= p.y && g.y >= p.y){                                  // it lands: a splash, and a pool / splat on the floor
        g.done = true; lavaFx(g.x, p.y, 3 + Math.round(g.r), 90 + g.r * 22);
        if(g.pool) addPool(g.src, g.x, p.y, g.pool.w, g.pool.life, g.pool.dmg, g.pool.tick); else addPool(g.src, g.x, p.y, 9 + g.r * 4, .7 + Math.random() * .4, 0, 1, 'splat');
        break;
      }
    }
    if(g.y > H + 120 || g.t > 4) g.done = true;
  }
  if(G.lg) G.lg = G.lg.filter(g => !g.done);
  for(const p of (G.lava || [])){
    p.t += dt;
    if(p.kind !== 'pool') continue;
    if(Math.random() < dt * 3) G.parts.push({x:p.x + (Math.random() - .5) * p.w, y:p.y - 2, vx:(Math.random() - .5) * 30, vy:-50 - Math.random() * 70, life:.55, col:Math.random() < .5 ? '#ff8a1e' : '#ffd36b'});
    foesOf(p.src).forEach(e => { if(e.lavaT > 0) return; if(Math.abs(e.x - p.x) < p.w / 2 + e.w / 2 - 6 && e.y > p.y - 20 && e.y < p.y + 8){ e.lavaT = p.tick; lavaDmg(p.src, e, p.dmg); } });
  }
  if(G.lava) G.lava = G.lava.filter(p => p.t < p.life);
  for(const g of (G.gey || [])){
    const prev = g.t; g.t += dt;
    if(prev < g.warn && g.t >= g.warn){                              // the column bursts out: a crown of splashes around its base + lava thrown high
      G.shake = Math.max(G.shake, .2); G.hs = Math.max(G.hs || 0, .03); lavaFx(g.x, g.y, 18, 460);
      for(let i = 0; i < 16; i++){ const crown = i < 8, s = i % 2 ? 1 : -1; lavaGlob(g.src, g.x + s * 10, g.y - (crown ? 4 : 120), crown ? s * (80 + Math.random() * 200) : (Math.random() - .5) * 320, crown ? -200 - Math.random() * 220 : -120 - Math.random() * 260, {r:1.8 + Math.random() * 3.2}); }
    }
    if(g.t >= g.warn && g.t < g.warn + g.life){
      if(Math.random() < dt * 45) lavaGlob(g.src, g.x + (Math.random() - .5) * 24, g.y - g.h * (.3 + Math.random() * .6), (Math.random() - .5) * 360, -80 - Math.random() * 200, {r:1.6 + Math.random() * 2.6});   // spitting lava while it lasts
      const d = g.src.K.ultimate; if(!d) continue;
      foesOf(g.src).forEach(e => {
        if(g.hit[e.idx] || e.inv > .2 || e.capturedBy != null || e.slam) return;
        if(Math.abs(e.x - g.x) < g.w / 2 + e.w / 2 && e.y > g.y - g.h && e.y < g.y + 8){
          g.hit[e.idx] = true;
          hurt(e, {c:g.src.c, A:skillA({kind:'eruption', ...d.hit}, {hid:g.hid}), face:Math.sign(e.x - g.x) || g.src.face, src:g.src});
        }
      });
    }
  }
  if(G.gey) G.gey = G.gey.filter(g => g.t < g.warn + g.life);
}
// ---- drawing ----
function flameTongue(x, y, h, w, T, ph){      // a flickering flame standing on (x, y); draw it with 'lighter'
  const sw = Math.sin(T * 13 + ph) * w * .55, sh = h * (.72 + .28 * Math.sin(T * 17 + ph * 2.3));
  const g = cx.createLinearGradient(0, y, 0, y - sh); g.addColorStop(0, 'rgba(255,70,10,.8)'); g.addColorStop(.45, 'rgba(255,150,40,.75)'); g.addColorStop(1, 'rgba(255,235,160,0)');
  cx.fillStyle = g; cx.beginPath(); cx.moveTo(x - w / 2, y); cx.quadraticCurveTo(x - w / 2 + sw * .3, y - sh * .55, x + sw, y - sh); cx.quadraticCurveTo(x + w / 2 + sw * .3, y - sh * .5, x + w / 2, y); cx.closePath(); cx.fill();
}
function sparkleStar(x, y, s, a){ cx.strokeStyle = 'rgba(255,243,196,' + a + ')'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x - s, y); cx.lineTo(x + s, y); cx.moveTo(x, y - s); cx.lineTo(x, y + s); cx.stroke(); cx.fillStyle = 'rgba(255,255,255,' + a + ')'; cx.fillRect(x - .8, y - .8, 1.6, 1.6); }
// an irregular puddle / mound of lava sitting on the floor (NOT an ellipse): a lumpy skyline, glowing lip, cooling crust, bubbles, flames
function lavaMound(x, y, w, h, T, sd, fade, cool){
  const n = 10, pts = [];
  for(let i = 0; i <= n; i++){ const u = i / n, e = Math.pow(Math.sin(u * Math.PI), .7), bump = (.5 + .5 * fh(sd * 7 + i * 3.7)) * (1 + .1 * Math.sin(T * 3 + i * 1.9)); pts.push({x:x - w / 2 + w * u + (fh(sd + i) - .5) * 5, y:y - h * e * bump}); }
  const path = () => { cx.beginPath(); cx.moveTo(x - w / 2 - 3, y + 2); cx.lineTo(pts[0].x, pts[0].y); for(let i = 1; i < pts.length; i++){ const m = {x:(pts[i - 1].x + pts[i].x) / 2, y:(pts[i - 1].y + pts[i].y) / 2}; cx.quadraticCurveTo(pts[i - 1].x, pts[i - 1].y, m.x, m.y); } cx.lineTo(pts[n].x, pts[n].y); cx.lineTo(x + w / 2 + 3, y + 2); cx.closePath(); };
  cx.save(); cx.globalAlpha = fade; cx.globalCompositeOperation = 'lighter';
  const hg = cx.createRadialGradient(x, y - h * .3, 2, x, y - h * .3, w * .9); hg.addColorStop(0, 'rgba(255,100,20,.3)'); hg.addColorStop(1, 'rgba(255,100,20,0)'); cx.fillStyle = hg; cx.fillRect(x - w, y - w * .8, w * 2, w * .9);   // heat glow
  cx.globalCompositeOperation = 'source-over'; path();
  const g = cx.createLinearGradient(0, y - h * 1.2, 0, y + 2); g.addColorStop(0, '#fff0b0'); g.addColorStop(.25, '#ffb23a'); g.addColorStop(.65, '#ff6a14'); g.addColorStop(1, '#8e2206'); cx.fillStyle = g; cx.fill();
  if(cool > 0){ path(); cx.fillStyle = 'rgba(38,12,6,' + (cool * .7) + ')'; cx.fill(); }                       // it cools: a dark crust takes over
  cx.strokeStyle = 'rgba(255,245,200,.85)'; cx.lineWidth = 1.3; cx.beginPath(); cx.moveTo(pts[0].x, pts[0].y); pts.forEach(p => cx.lineTo(p.x, p.y)); cx.stroke();   // the glowing lip
  cx.fillStyle = 'rgba(55,16,6,' + (.3 + cool * .4) + ')'; for(let i = 0; i < 3; i++){ const bx = x + (fh(sd * 3 + i) - .5) * w * .7; cx.beginPath(); cx.moveTo(bx - 4, y); cx.lineTo(bx - 1, y - h * .5); cx.lineTo(bx + 4, y); cx.fill(); }   // crust plates
  cx.restore();
  cx.save(); cx.globalAlpha = fade; cx.fillStyle = 'rgba(255,230,150,.9)';
  for(let i = 0; i < 3; i++){ const u = (T * .9 + i * .33 + sd) % 1, bx = x + (fh(sd * 5 + i) - .5) * w * .6; cx.globalAlpha = fade * (1 - u); cx.beginPath(); cx.arc(bx, y - h * .4 - u * 8, 1.2 + u * 1.6, 0, 7); cx.fill(); }   // bubbles
  if(cool < .5){ cx.globalAlpha = fade * (1 - cool * 2); cx.globalCompositeOperation = 'lighter'; for(let i = 0; i < 2; i++) flameTongue(x + (fh(sd + i * 9) - .5) * w * .6, y - h * .55, 9 + 5 * fh(sd + i), 5, T, sd + i * 2); }   // small flames lick off the lava
  cx.restore();
}
// ---- pools lie on the floor (under the fighters), waves + geysers + globs are drawn on top ----
function drawLavaFloor(){
  (G.lava || []).forEach(p => {
    const T = G.t + p.sd, k = Math.min(1, p.t / .22), left = p.life - p.t;
    if(p.kind === 'crack'){                                           // a glowing fissure in the floor
      const fade = Math.min(1, left / .5) * Math.min(1, p.t / .06), len = p.w * Math.min(1, p.t / .12), pts = [{x:p.x, y:p.y + 1}];
      for(let i = 1; i <= 7; i++) pts.push({x:p.x + p.dir * len * i / 7, y:p.y + 1 + (fh(p.sd + i) - .3) * 5});
      cx.save(); cx.globalAlpha = fade; cx.lineJoin = 'round'; cx.lineCap = 'round';
      [[6, 'rgba(255,70,10,.28)'], [3, 'rgba(255,150,40,.8)'], [1.2, 'rgba(255,248,210,.95)']].forEach(([lw, c]) => { cx.strokeStyle = c; cx.lineWidth = lw; cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y)); cx.stroke(); });
      cx.strokeStyle = 'rgba(255,150,40,.7)'; cx.lineWidth = 1.4; for(let i = 2; i < 7; i += 2){ cx.beginPath(); cx.moveTo(pts[i].x, pts[i].y); cx.lineTo(pts[i].x + p.dir * 3, pts[i].y + 5 + fh(p.sd + i * 4) * 6); cx.stroke(); }   // branches into the ground
      cx.restore(); return;
    }
    if(p.kind === 'splat'){ lavaMound(p.x, p.y + 1, p.w, 3 + p.w * .12, T, p.sd, Math.min(1, left / .4), clampN(1 - left / .7, 0, 1) * .6); return; }
    lavaMound(p.x, p.y + 1, p.w, (8 + 6 * fh(p.sd)) * k, T, p.sd, Math.min(1, left / .7), clampN(1 - left / 1.3, 0, 1));
  });
  (G.gey || []).forEach(g => {                                    // the glowing crack that warns where it erupts
    if(g.t >= g.warn) return;
    const k = g.t / g.warn, pu = .55 + .45 * Math.sin(G.t * 28), x = g.x, y = g.y, pts = [];
    for(let i = 0; i <= 8; i++) pts.push({x:x - g.w / 2 - 8 + (g.w + 16) * i / 8, y:y - 1 + Math.sin(i * 2.7 + g.x) * 2.6});
    cx.save(); cx.globalCompositeOperation = 'lighter'; const hg = cx.createRadialGradient(x, y - 3, 2, x, y - 3, 40 + 24 * k); hg.addColorStop(0, 'rgba(255,100,20,' + (.18 + .3 * k) + ')'); hg.addColorStop(1, 'rgba(255,100,20,0)'); cx.fillStyle = hg; cx.fillRect(x - 70, y - 40, 140, 50);
    cx.globalCompositeOperation = 'source-over'; cx.lineJoin = 'round'; cx.lineCap = 'round';
    [[7, 'rgba(255,90,20,' + (.22 * pu * k + .1) + ')'], [3, 'rgba(255,170,60,' + (.5 + .4 * k) + ')'], [1.2, 'rgba(255,245,200,' + (.6 + .4 * pu) + ')']].forEach(([w, c]) => { cx.strokeStyle = c; cx.lineWidth = w; cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y)); cx.stroke(); });
    cx.strokeStyle = 'rgba(255,170,60,' + (.4 + .5 * k) + ')'; cx.lineWidth = 1.5; for(let i = 1; i < 8; i += 2){ cx.beginPath(); cx.moveTo(pts[i].x, pts[i].y); cx.lineTo(pts[i].x + 2, pts[i].y + 6 + 7 * fh(g.x + i)); cx.stroke(); }
    cx.restore();
  });
}
function drawLavaFront(){
  (G.lw || []).forEach(w => {                                     // MAGMA SLAM: a curling crest of lava rolling along the floor
    const d = w.dir, x = w.x, y = w.y, T = G.t * 12 + w.x * .05;
    cx.save(); cx.globalCompositeOperation = 'lighter'; const gl = cx.createRadialGradient(x, y - 18, 4, x, y - 18, 64); gl.addColorStop(0, 'rgba(255,120,30,.5)'); gl.addColorStop(1, 'rgba(255,120,30,0)'); cx.fillStyle = gl; cx.fillRect(x - 64, y - 82, 128, 94); cx.restore();
    cx.save(); cx.beginPath(); cx.moveTo(x - d * 86, y);
    cx.quadraticCurveTo(x - d * 46, y - 18, x - d * 16, y - 40 - Math.sin(T) * 3);
    cx.quadraticCurveTo(x + d * 8, y - 56, x + d * 28, y - 46 - Math.sin(T * 1.3) * 2);          // the lip curls over the front
    cx.quadraticCurveTo(x + d * 40, y - 36, x + d * 30, y - 24); cx.quadraticCurveTo(x + d * 38, y - 10, x + d * 34, y); cx.closePath();
    const g = cx.createLinearGradient(0, y - 56, 0, y); g.addColorStop(0, '#fff0b0'); g.addColorStop(.3, '#ff9a2a'); g.addColorStop(1, '#8e2206'); cx.fillStyle = g; cx.fill();
    cx.strokeStyle = 'rgba(255,245,200,.85)'; cx.lineWidth = 1.5; cx.stroke(); cx.clip();
    cx.fillStyle = 'rgba(70,18,4,.35)'; for(let i = 0; i < 6; i++){ cx.beginPath(); cx.moveTo(x - d * (6 + i * 13), y); cx.lineTo(x - d * (2 + i * 13), y - 14 - (i % 3) * 7); cx.lineTo(x - d * (12 + i * 13), y); cx.fill(); }
    cx.restore();
    cx.save(); cx.globalCompositeOperation = 'lighter'; for(let i = 0; i < 6; i++) flameTongue(x - d * (i * 11 - 14), y - 34 - (i % 3) * 4, 14 + (i % 2) * 8, 8, T / 12 * 1.4, i * 1.7); cx.restore();   // flame tongues on the crest
  });
  (G.lg || []).forEach(g => {                                     // lava globs / droplets: a bright streak along the way it flies
    const sp = Math.hypot(g.vx, g.vy) || 1, tl = Math.min(14, sp * .028), ux = g.vx / sp, uy = g.vy / sp;
    cx.save(); cx.lineCap = 'round';
    cx.strokeStyle = 'rgba(255,90,20,.55)'; cx.lineWidth = g.r * 2.4; cx.beginPath(); cx.moveTo(g.x - ux * tl, g.y - uy * tl); cx.lineTo(g.x, g.y); cx.stroke();
    cx.strokeStyle = '#ffb23a'; cx.lineWidth = g.r * 1.5; cx.beginPath(); cx.moveTo(g.x - ux * tl * .6, g.y - uy * tl * .6); cx.lineTo(g.x, g.y); cx.stroke();
    cx.fillStyle = '#fff3c4'; cx.beginPath(); cx.arc(g.x, g.y, g.r * .55, 0, 7); cx.fill(); cx.restore();
  });
  (G.gey || []).forEach(g => {                                    // MOLTEN ERUPTION: the column of lava
    if(g.t < g.warn) return;
    const k = (g.t - g.warn) / g.life, rise = Math.min(1, k * 3.2), fall = k > .7 ? 1 - (k - .7) / .3 : 1, hh = g.h * (1 - Math.pow(1 - rise, 3)) * fall, ww = g.w * (.55 + .45 * rise) * (k > .7 ? fall * .7 + .3 : 1), x = g.x, y = g.y, T = G.t * 25 + g.x;
    cx.save(); cx.globalCompositeOperation = 'lighter'; const gl = cx.createRadialGradient(x, y - hh * .4, 4, x, y - hh * .4, 90); gl.addColorStop(0, 'rgba(255,120,30,.45)'); gl.addColorStop(1, 'rgba(255,120,30,0)'); cx.fillStyle = gl; cx.fillRect(x - 90, y - hh - 60, 180, hh + 100); cx.restore();
    cx.save(); cx.beginPath(); cx.moveTo(x - ww / 2, y);
    for(let i = 1; i <= 6; i++){ const u = i / 6; cx.lineTo(x - ww / 2 * (1 - u * .35) + Math.sin(T + i * 1.9) * 3, y - hh * u); }
    cx.lineTo(x + Math.sin(T) * 4, y - hh - 10);
    for(let i = 6; i >= 1; i--){ const u = i / 6; cx.lineTo(x + ww / 2 * (1 - u * .35) + Math.sin(T * 1.2 + i * 2.3) * 3, y - hh * u); }
    cx.lineTo(x + ww / 2, y); cx.closePath();
    const gr = cx.createLinearGradient(0, y - hh, 0, y); gr.addColorStop(0, '#fff3c4'); gr.addColorStop(.3, '#ffb23a'); gr.addColorStop(.7, '#ff6a14'); gr.addColorStop(1, '#b02c08'); cx.fillStyle = gr; cx.fill();
    cx.strokeStyle = 'rgba(255,245,200,.7)'; cx.lineWidth = 1.4; cx.stroke(); cx.restore();
    cx.fillStyle = 'rgba(255,225,140,.9)'; for(let i = 0; i < 7; i++){ const u = (k * 2.2 + i * .15) % 1, bx = x + Math.sin(i * 3.1 + T * .1) * ww * .9, by = y - hh * (.3 + .7 * u); cx.fillRect(bx, by - u * 14, 2.4, 2.4); }   // spray
    cx.save(); cx.globalCompositeOperation = 'lighter'; for(let i = 0; i < 9; i++){ const a = Math.max(0, Math.sin(G.t * 9 + i * 2.1 + g.x)); if(a > .25) sparkleStar(x + (fh(i + g.x) - .5) * (ww + 26), y - hh * fh(i * 3 + g.x), 2 + 3 * a, a * fall); } cx.restore();   // glitter in the column
  });
  G.f.forEach(f => {                                              // ULTIMATE: lava sparkles glitter all over the arena while it lasts
    if(!f.eru || f.eru.t < f.eru.cast * .66) return;
    const E = f.eru, fade = clampN((E.cast + E.dur - E.t) / .6, 0, 1) * clampN((E.t - E.cast * .66) / .3, 0, 1);
    cx.save(); cx.globalCompositeOperation = 'lighter';
    for(let i = 0; i < 52; i++){ const a = Math.max(0, Math.sin(G.t * (3 + fh(i) * 6) + fh(i * 3) * 6.28)); if(a < .3) continue; const sx = fh(i * 1.7 + 3) * W, sy = f.y - 8 - ((fh(i * 2.9 + 1) * 230 + G.t * (14 + fh(i) * 20)) % 230); sparkleStar(sx, sy, 2 + 3.5 * a, a * fade); }
    cx.restore();
  });
}
// ---- over the fighter (called from the HUD pass with his screen position): the heat bar, flames, Forge Armor heating + flare, the Furnace Blast jet ----
function foundryHud(f, x, y){
  const P = f.K.passive, k = clampN((f.heat || 0) / P.max, 0, 1), nk = P.molten / P.max, bw = 46, bx = x - bw / 2, by = y - f.h - 34, mol = k >= nk, full = k >= .99, pu = .5 + .5 * Math.sin(G.t * 10), T = G.t, hold = f.K.hold && f.K.hold.kind === 'furnace', fa = f.fa, fn = f.fn;
  cx.fillStyle = 'rgba(20,8,4,.8)'; cx.fillRect(bx - 1.5, by - 1.5, bw + 3, 8);
  const g = cx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, '#b02c08'); g.addColorStop(.6, '#ff7a1a'); g.addColorStop(1, '#fff3c4');
  cx.fillStyle = g; cx.fillRect(bx, by, bw * k, 5);
  if(mol){ cx.strokeStyle = 'rgba(255,200,90,' + (.55 + .4 * pu) + ')'; cx.lineWidth = 1.6; cx.strokeRect(bx - 1.5, by - 1.5, bw + 3, 8); }
  cx.fillStyle = mol ? '#fff3c4' : 'rgba(255,255,255,.7)'; cx.fillRect(bx + bw * nk - .5, by - 3, 1.6, 11);   // the MOLTEN notch
  if(full && hold && !fn){                                          // FULL BAR = the held key is ready: the bar burns white and says so
    cx.save(); cx.globalCompositeOperation = 'lighter'; cx.fillStyle = 'rgba(255,230,160,' + (.25 + .35 * pu) + ')'; cx.fillRect(bx - 3, by - 3, bw + 6, 11); cx.restore();
    cx.fillStyle = 'rgba(255,243,196,' + (.6 + .4 * pu) + ')'; cx.font = 'bold 7px sans-serif'; cx.textAlign = 'center'; cx.fillText('HOLD ATK', x, by - 5); cx.textAlign = 'left';
  }
  const body = f.h;
  cx.save(); cx.globalCompositeOperation = 'lighter';
  if(fa){                                                           // FORGE ARMOR
    const F = fa, tf = F.t - F.cast;
    if(F.t < F.cast){                                               // heating up: the glow climbs from the boots to the head, flames come out of the floor around him
      const s = F.t / F.cast, top = y - body * 1.2 * s, hg = cx.createLinearGradient(0, y, 0, top); hg.addColorStop(0, 'rgba(255,150,40,.5)'); hg.addColorStop(1, 'rgba(255,235,170,.1)');
      cx.fillStyle = hg; cx.fillRect(x - 21, top, 42, y - top); cx.fillStyle = 'rgba(255,245,210,' + (.5 + .4 * pu) + ')'; cx.fillRect(x - 24, top - 1, 48, 2.2);
      for(let i = 0; i < 6; i++) flameTongue(x + (i - 2.5) * 13, y + 1, (16 + 34 * s) * (.6 + .4 * fh(i)), 7, T, i * 1.9);
    }else{                                                          // armored: flames lick off the shoulders / back vents / head, plain jets from the floor
      const a = Math.min(1, tf / .25) * Math.min(1, (F.cast + F.dur - F.t) / .5), fc = f.face || 1;
      cx.globalAlpha = a;
      [[-17, .8, 22], [17, .8, 22], [-11, 1.02, 26], [11, 1.02, 26], [-fc * 15, .72, 34], [-fc * 19, .55, 28]].forEach((q, i) => flameTongue(x + q[0], y - body * q[1], q[2] * 1.4, 10, T, i * 2.3));
      for(let i = 0; i < 5; i++) flameTongue(x + (i - 2) * 14, y + 1, 18 + 8 * fh(i + 5), 8, T, i * 3.1);
      cx.globalAlpha = 1;
    }
    if(tf >= 0 && tf < .4){                                         // the flare when the armor is done: a spike straight up + a streak along the floor
      const u = tf / .4, e = 1 - u, sp = cx.createLinearGradient(0, y, 0, y - 160 * Math.pow(e, .6)); sp.addColorStop(0, 'rgba(255,245,210,.9)'); sp.addColorStop(1, 'rgba(255,120,30,0)');
      cx.fillStyle = sp; cx.beginPath(); cx.moveTo(x - 12 * e, y); cx.lineTo(x, y - 160 * Math.pow(e, .6)); cx.lineTo(x + 12 * e, y); cx.closePath(); cx.fill();
      const st = cx.createLinearGradient(x - 130, 0, x + 130, 0); st.addColorStop(0, 'rgba(255,150,40,0)'); st.addColorStop(.5, 'rgba(255,245,210,.9)'); st.addColorStop(1, 'rgba(255,150,40,0)'); cx.fillStyle = st; cx.fillRect(x - 130, y - 3 * e - .5, 260, 6 * e + 1);
    }
  }else if(mol){                                                    // MOLTEN: a few flames lick off the shoulders and the head
    [[-16, .78, 14], [16, .78, 14], [-8, 1.02, 12], [8, 1.02, 12]].forEach((q, i) => flameTongue(x + q[0], y - body * q[1], q[2], 6, T, i * 2.7));
  }
  if(fn){                                                           // FURNACE BLAST: the chest glows white while it opens, then a jet of lava fire shoots out of it
    const fc = f.face || 1, cxp = x + fc * 12, cyp = y - body * .62, op = clampN(fn.t / fn.open, 0, 1), blast = fn.b && fn.t < fn.open + fn.dur ? 1 : fn.b ? clampN(1 - (fn.t - fn.open - fn.dur) / .3, 0, 1) : 0;
    const hg = cx.createRadialGradient(cxp, cyp, 2, cxp, cyp, 34 + 26 * op); hg.addColorStop(0, 'rgba(255,245,210,' + (.35 + .5 * op) + ')'); hg.addColorStop(1, 'rgba(255,110,20,0)'); cx.fillStyle = hg; cx.fillRect(cxp - 70, cyp - 70, 140, 140);
    if(blast > 0){ cx.save(); cx.translate(cxp, cyp); cx.rotate(fc * (Math.PI / 2 - .3)); cx.globalAlpha = blast; for(let i = 0; i < 7; i++) flameTongue((i - 3) * 6, 0, 70 + 50 * fh(i + T * 7 | 0), 12, T, i * 1.3); cx.restore(); }
  }
  cx.restore();
}
// ---- NETHROS SKILL I: GRAVEBOUND HANDS ----
// skills.js: {kind:'gravebound', time, at, clusters, perCluster, spread, dist, speed, linger, sink, width, hh, dmg, kbx, kby, stunx, cd}
// G.hands = [{src, dir, y (the floor), t, d, ph:'go'|'linger'|'sink', lt, sk, hit:{idx:true}, cl:[{x, x1 (where it stops), dl (rise delay), rise 0..1, w, sp, hands:[{ox, oy, sz, sd}]}]}]
// The hands rise out of the floor in clusters in front of him (rise), crawl forward slowly (go) up to d.dist px (or the edge of the platform), linger there still clawing (linger d.linger s), then sink back down (sink d.sink s).
// While they crawl, an enemy at floor level (feet from Y - d.hh to Y + 10: a jump over them works) that touches a cluster is hurt ONCE per cast (hurt() = Death's Embrace counts) and thrown away in the crawl direction.
const platUnder = f => G.P.find(p => f.x >= p.x - 4 && f.x <= p.x + p.w + 4 && Math.abs(p.y - f.y) < 10);
function graveSpawn(f){
  const d = f.A.gb, P = platUnder(f); if(!P) return;
  const dir = f.face || 1, lo = P.x + 10, hi = P.x + P.w - 10, cl = [];
  for(let i = 0; i < d.clusters; i++){
    const off = 26 + (i / Math.max(1, d.clusters - 1)) * d.spread + (Math.random() - .5) * 10, x0 = clampN(f.x + dir * off, lo, hi), hands = [];
    for(let j = 0; j < d.perCluster; j++) hands.push({ox:(j - (d.perCluster - 1) / 2) * 9 + (Math.random() - .5) * 5, oy:(Math.random() - .5) * 8, sz:.8 + Math.random() * .5, sd:Math.random() * 9});
    cl.push({x:x0, x1:clampN(x0 + dir * d.dist, lo, hi), dl:Math.random() * .3, rise:0, w:d.perCluster * 9 + 14, sp:.85 + Math.random() * .3, hands});
  }
  (G.hands = G.hands || []).push({src:f, dir, y:P.y, t:0, d, ph:'go', lt:0, sk:0, hit:{}, cl});
  G.shake = Math.max(G.shake, .12);
}
function stepHands(dt){
  if(!G.hands) return;
  for(const H of G.hands){
    const d = H.d; H.t += dt;
    if(H.ph === 'go'){
      let moving = false;
      for(const c of H.cl){
        if(H.t < c.dl){ moving = true; continue; }   // not risen yet = still part of the crawl
        c.rise = Math.min(1, c.rise + dt / .28);
        if(c.rise < .6) { moving = true; continue; }
        const left = (c.x1 - c.x) * H.dir;
        if(left > 0){ c.x += H.dir * Math.min(left, d.speed * c.sp * dt); moving = true; }
      }
      const f = H.src;
      for(const q of G.f){                                           // enemies in their path
        if(q === f || q.dead || q.team === f.team || q.inv > .4 || H.hit[q.idx] || q.capturedBy != null) continue;
        if(q.y < H.y - d.hh || q.y > H.y + 10) continue;            // too high (jumped over them) or below the floor
        if(!H.cl.some(c => c.rise >= .5 && Math.abs(q.x - c.x) <= c.w / 2 + q.w / 2 && Math.abs(q.x - c.x) < 60)) continue;
        H.hit[q.idx] = true;
        hurt(q, {c:f.c, A:skillA(d, {noShake:true, noHitstop:true}), face:H.dir, src:f});
        for(let i = 0; i < 8; i++) G.parts.push({x:q.x, y:q.y - Math.random() * q.h, vx:H.dir * (80 + Math.random() * 260), vy:-Math.random() * 200, life:.4, col:'#0a0612'});
      }
      if(!moving){ H.ph = 'linger'; H.lt = 0; }
    }else if(H.ph === 'linger'){ H.lt += dt; if(H.lt >= d.linger){ H.ph = 'sink'; H.sk = 0; } }   // they stay and keep clawing
    else{ H.sk += dt; for(const c of H.cl) c.rise = Math.max(0, 1 - H.sk / d.sink); }               // back to hell
  }
  G.hands = G.hands.filter(H => !(H.ph === 'sink' && H.sk >= H.d.sink));
}
function drawHands(){
  (G.hands || []).forEach(H => {
    const a = Characters.artOf(H.src.c.id); if(!a.gbHands) return;
    cx.save(); a.gbHands(cx, H, G.t); cx.restore();
  });
}
// ---- RISE OF THE DAMNED (Nethros held key, formerly DREAD RITUAL: the smoke) ----
// When the smoke cast is over (ritualStep), THREE undead climb out of the ground around him: a SWORDSMAN (melee, in front), an ARCHER (shoots arrows from a distance) and a MAGE (throws a slow dark SPHERE that bursts).
// Numbers: skills.js hold.summon = {life, units:[{type, hp, dmg, spd, off, cd, atkDur, reach | range, shotSpd, shotLife, expl}]}. They fight for him until they die or `life` s pass; summoning again replaces the old ones.
// They have HP (bar over their head). Enemy melee swings and enemy projectiles hurt them (see stepSkeletons / updateShots). Their hits count as HIS hits (Death's Embrace etc.).
function spawnDamned(f, d){
  const S = d.summon || {}, units = S.units || [];
  if(G.skeletons){
    G.skeletons.forEach(s => { if(s.src === f) for(let i = 0; i < 6; i++) G.parts.push({x:s.x, y:s.y - Math.random() * s.h, vx:(Math.random() - .5) * 160, vy:-Math.random() * 160, life:.35, col:'#8b5cf6'}); });
    G.skeletons = G.skeletons.filter(s => s.src !== f);
  }
  const P = platUnder(f) || G.P[0], gy = P ? P.y : f.y, dir = f.face || 1, skels = [];
  G.shake = Math.max(G.shake, .18);
  units.forEach((u, i) => {
    const rawX = f.x + u.off * dir, sx = P ? clampN(rawX, P.x + 14, P.x + P.w - 14) : rawX, rt = .55 + i * .12;
    skels.push({id:++HID, src:f, team:f.team, type:u.type, x:sx, y:gy, vx:0, vy:0, face:dir, hp:u.hp, maxHp:u.hp, life:0, maxLife:S.life || 18, w:22, h:40,
      spd:u.spd, reach:u.reach || 0, range:u.range || null, cd:u.cd, dmg:u.dmg, atkDur:u.atkDur, shotSpd:u.shotSpd || 0, shotLife:u.shotLife || 1, expl:u.expl || 0,
      atkCd:.35 + i * .2, atkT:0, hitDone:false, riseT:rt, riseMax:rt, walkT:Math.random() * 5, flash:0, hitBy:{}, sq:0, st:0, kvx:0, ifr:0, dying:0, dyMax:.6, rc:0, hg:u.hp, lsg:1});
    G.rings.push({x:sx, y:gy - 4, life:.3});
    for(let j = 0; j < 12; j++) G.parts.push({x:sx + (Math.random() - .5) * 22, y:gy - 2, vx:(Math.random() - .5) * 140, vy:-Math.random() * 200, life:.5, col:j % 3 ? '#1a0a2e' : '#7c3aed'});
  });
  G.skeletons = (G.skeletons || []).concat(skels);
  f.skeletons = skels;
  G.pops.push({x:f.x, y:f.y - f.h - 22, txt:'RISE OF THE DAMNED', life:1});
}
function skelDust(s, n, push){ for(let i = 0; i < n; i++) G.parts.push({x:s.x + (Math.random() - .5) * 14, y:s.y - 1, vx:(Math.random() - .5) * 70 + (push || 0), vy:-20 - Math.random() * 50, life:.3 + Math.random() * .15, col:Math.random() < .5 ? '#6b5a48' : '#8a7a64'}); }
function skelEmerge(s){   // he finishes climbing out: a stretch-pop, a ring, dirt and a little shake
  s.sq = -.2; skelDust(s, 9); G.rings.push({x:s.x, y:s.y - 3, life:.3}); G.shake = Math.max(G.shake, .05);
}
function skelCrumble(s, killed){   // dies or expires: bits fly, soul wisps rise, he falls apart (the drawing does the collapse)
  const cols = s.type === 'mage' ? ['#b388ff', '#5a4a90', '#d9b8ff'] : ['#6f8a5a', '#3a2a1e', '#2a3322', '#a8b890'];
  for(let i = 0; i < 16; i++) G.parts.push({x:s.x + (Math.random() - .5) * 16, y:s.y - Math.random() * s.h, vx:(Math.random() - .5) * 240, vy:-60 - Math.random() * 240, life:.5 + Math.random() * .3, col:cols[i % cols.length]});
  for(let i = 0; i < 5; i++) G.parts.push({x:s.x + (Math.random() - .5) * 10, y:s.y - s.h * .5, vx:(Math.random() - .5) * 30, vy:-60 - Math.random() * 60, life:.9, col:'#c4b5fd'});
  G.rings.push({x:s.x, y:s.y - s.h / 2, life:.28}); if(killed) G.shake = Math.max(G.shake, .08);
}
function damageSkeleton(skel, dmg, dir){
  if(skel.hp <= 0 || skel.dying > 0 || skel.ifr > 0) return;
  dmg = Math.min(dmg, skel.maxHp * .22);                              // no one-shots: a single hit never takes more than ~a fifth of his health
  skel.hp -= dmg; skel.flash = .12; skel.ifr = .3;                    // and a short breather after every hit
  skel.kvx = (dir || 0) * (skel.type === 'swordsman' ? 90 : 170); skel.st = .16; skel.sq = .22;   // the heavy one barely moves, the light ones get thrown
  G.shake = Math.max(G.shake, .06);
  G.pops.push({x:skel.x + (Math.random() - .5) * 12, y:skel.y - skel.h - 8, txt:Math.round(dmg), life:.7});
  G.rings.push({x:skel.x, y:skel.y - skel.h / 2, life:.2});
  for(let i = 0; i < 9; i++) G.parts.push({x:skel.x, y:skel.y - Math.random() * skel.h, vx:(Math.random() - .5) * 180 + (dir || 0) * 120, vy:-Math.random() * 160, life:.3 + Math.random() * .15, col:i % 3 ? '#6f8a5a' : '#2a3322'});
}
function skelShoot(s, target){   // the archer's ARROW / the mage's SPHERE: a normal projectile (G.sh), so walls, barriers and the usual hit rules all apply
  const mage = s.type === 'mage', sx = s.x + s.face * 12, sy = s.y - (mage ? 44 : 26), tx = target.x + (mage ? 0 : (target.vx || 0) * .1), ty = target.y - target.h / 2;
  let ang = Math.atan2(ty - sy, tx - sx); if(Math.cos(ang) * s.face < .3) ang = s.face > 0 ? -.2 : Math.PI + .2;     // never shoots behind him
  const A = skillA({dmg:s.dmg, kbx:mage ? .35 : .18, kby:mage ? .25 : .1, stunx:mage ? 1 : .6, shake:mage ? .8 : .3, hitstop:mage ? .05 : .02, expl:mage ? s.expl : 0}, {hid:++HID, noSlash:true});
  (G.sh = G.sh || []).push({id:s.src.c.id, c:s.src.c, idx:s.src.idx, team:s.team, A, x:sx, y:sy, vx:Math.cos(ang) * s.shotSpd, vy:Math.sin(ang) * s.shotSpd, r:mage ? 11 : 5, life:s.shotLife, age:0, kind:mage ? 'dmorb' : 'dmarrow', ang, cl:0, crit:false});
  G.rings.push({x:sx, y:sy, life:.18});
  for(let i = 0; i < 6; i++) G.parts.push({x:sx, y:sy, vx:Math.cos(ang) * (80 + Math.random() * 200) + (Math.random() - .5) * 100, vy:Math.sin(ang) * (80 + Math.random() * 200) + (Math.random() - .5) * 100, life:.25, col:mage ? '#b388ff' : '#e9e4d8'});
}
function stepSkeletons(dt){
  if(!G.skeletons || !G.skeletons.length) return;
  for(let i = G.skeletons.length - 1; i >= 0; i--){
    const s = G.skeletons[i];
    s.life += dt;
    if(s.flash > 0) s.flash -= dt;
    s.sq += (0 - s.sq) * Math.min(1, dt * 12); if(s.ifr > 0) s.ifr -= dt; if(s.rc > 0) s.rc -= dt;
    s.hg = Math.max(s.hp, (s.hg == null ? s.hp : s.hg) - s.maxHp * dt * .9);
    if(s.dying > 0){ s.dying -= dt; if(s.dying <= 0) G.skeletons.splice(i, 1); continue; }
    if(s.y > H + 160){ G.skeletons.splice(i, 1); continue; }
    if(s.hp <= 0 || s.life >= s.maxLife || s.src.dead){ skelCrumble(s, s.hp <= 0 && !s.src.dead); s.hp = 0; s.dying = s.dyMax = .6; continue; }
    if(s.riseT > 0){ s.riseT -= dt; if(s.riseT <= 0) skelEmerge(s); if(Math.random() < dt * 30) G.parts.push({x:s.x + (Math.random() - .5) * 24, y:s.y - 1, vx:(Math.random() - .5) * 90, vy:-60 - Math.random() * 110, life:.45, col:Math.random() < .5 ? '#3a2a1e' : '#241a14'}); if(Math.random() < dt * 40) G.parts.push({x:s.x + (Math.random() - .5) * 20, y:s.y - 2, vx:(Math.random() - .5) * 50, vy:-20 - Math.random() * 60, life:.4, col:'#1a0a2e'}); continue; }

    const enemies = foesOf(s.src).filter(e => !e.dead && e.inv <= .6 && e.hp > 0);
    let target = null, minDist = 9999;
    for(const e of enemies){
      const d = Math.hypot(e.x - s.x, (e.y - e.h / 2) - (s.y - s.h / 2));
      if(d < minDist){ minDist = d; target = e; }
    }
    const ranged = !!s.range, pl = G.P.find(p => s.x > p.x && s.x < p.x + p.w && Math.abs(s.y - p.y) < 3);
    const edge = dir => pl && ((dir > 0 && s.x + 8 > pl.x + pl.w - 6) || (dir < 0 && s.x - 8 < pl.x + 6));      // never walks backwards off the floor

    if(target){
      const dx = target.x - s.x, dy = (target.y - target.h / 2) - (s.y - s.h / 2), ax = Math.abs(dx);
      if(ax > 6) s.face = Math.sign(dx) || s.face;
      if(ranged){                                                                  // ARCHER / MAGE: keep a distance, shoot when the enemy is in range
        if(s.atkT > 0) s.vx = 0;
        else if(ax < s.range[0] * .7){ s.vx = edge(-s.face) ? 0 : -s.face * s.spd; s.walkT += dt * (s.spd / 12); }
        else if(ax > s.range[1]){ s.vx = s.face * s.spd; s.walkT += dt * (s.spd / 12); }
        else s.vx = 0;
        if(s.atkCd <= 0 && s.atkT <= 0 && ax <= s.range[1] + 90 && Math.abs(dy) < 170){ s.atkT = s.atkDur; s.hitDone = false; }
      }else if(ax <= s.reach && Math.abs(dy) < 50){
        s.vx = 0;
        if(s.atkCd <= 0 && s.atkT <= 0){ s.atkT = s.atkDur; s.hitDone = false; }
      }else if(s.atkT <= 0){
        s.vx = s.face * s.spd;
        s.walkT += dt * (s.spd / 12);
        if(target.y < s.y - 40 && s.vy === 0 && Math.random() < dt * 4) s.vy = -580;
      }
    }else{
      const ndx = s.src.x - s.x;
      if(Math.abs(ndx) > 100){ s.face = Math.sign(ndx) || s.face; s.vx = s.face * (s.spd * 0.7); s.walkT += dt * 8; }
      else s.vx = 0;
    }

    if(s.atkT > 0){
      s.atkT -= dt; s.vx = 0;
      if(s.type === 'mage' && s.atkT > s.atkDur * .25 && Math.random() < dt * 60){ const an = Math.random() * 6.283; G.parts.push({x:s.x + s.face * 7 + Math.cos(an) * 26, y:s.y - 42 + Math.sin(an) * 26, vx:-Math.cos(an) * 110, vy:-Math.sin(an) * 110, life:.24, col:'#c4a2ff'}); }   // energy streams into the orb
      if(!s.hitDone && s.atkT <= s.atkDur * (ranged ? .25 : .55)){
        s.hitDone = true; s.rc = .18; s.kvx = ranged ? -s.face * 90 : s.face * 60; s.st = ranged ? .12 : .1;   // release: archer / mage kick back, the swordsman lunges
        if(!ranged){ G.shake = Math.max(G.shake, .05); skelDust(s, 4, s.face * 30); }
        if(ranged){ if(target) skelShoot(s, target); }
        else if(target && Math.abs(target.x - s.x) <= s.reach + 22 && Math.abs(target.y - s.y) < 55 && target.inv <= 0){
          const A = skillA({dmg:s.dmg, kbx:.35, kby:.2, stunx:.8, shake:.5, hitstop:.03}, {hid:++HID, noSlash:true});
          hurt(target, {c:s.src.c, A, face:s.face, src:s.src}); G.rings.push({x:target.x, y:target.y - target.h / 2, life:.22});
          for(let p = 0; p < 7; p++) G.parts.push({x:target.x + (Math.random() - .5) * 20, y:target.y - target.h / 2 + (Math.random() - .5) * 20, vx:(Math.random() - .5) * 220 + s.face * 100, vy:-Math.random() * 180, life:.35, col:p % 2 ? '#a855f7' : '#c084fc'});
        }
      }
      if(s.atkT <= 0) s.atkCd = s.cd;
    }else if(s.atkCd > 0){
      s.atkCd -= dt;
    }

    if(s.st > 0){ s.st -= dt; s.kvx *= Math.pow(.003, dt); s.vx = s.kvx; }
    { const sg = Math.sin(s.walkT); if(s.type !== 'mage' && Math.abs(s.vx) > 10 && s.vy === 0 && sg * s.lsg < 0){ if(s.type === 'swordsman'){ skelDust(s, 3); s.sq = Math.max(s.sq, .1); G.shake = Math.max(G.shake, .025); } else { skelDust(s, 2); s.sq = Math.max(s.sq, .05); } } if(sg !== 0) s.lsg = sg; }   // footfalls: weight
    if(Math.random() < dt * 2.2) G.parts.push({x:s.x + (Math.random() - .5) * 14, y:s.y - 8 - Math.random() * 26, vx:(Math.random() - .5) * 10, vy:-14 - Math.random() * 16, life:.9, col:s.type === 'mage' ? '#b388ff' : '#8fbf6a'});
    s.vy = Math.min(s.vy + GRAV * dt, 1100);
    s.x += s.vx * dt; s.y += s.vy * dt;
    for(const p of G.P){
      if(s.x + s.w / 2 > p.x && s.x - s.w / 2 < p.x + p.w && s.y >= p.y && s.y - s.vy * dt <= p.y + 4){
        s.y = p.y; if(s.vy > 260){ s.sq = Math.min(.35, s.vy / 2200); skelDust(s, 6); } s.vy = 0; break;
      }
    }

    foesOf(s.src).forEach(e => {                                                   // an enemy melee swing that reaches him hurts him (once per swing: no hit every frame)
      if(e.atk > 0 && e.A && !e.hitDone && e.atk < e.A.hitFrom && e.atk > e.A.hitTo && !(s.hitBy[e.idx] > G.t - .45)){
        const reach = e.A.reach || 46, ehx = e.face > 0 ? e.x + e.w / 2 : e.x - e.w / 2 - reach;
        if(ehx < s.x + s.w / 2 && ehx + reach > s.x - s.w / 2 && Math.abs(e.y - s.y) < 45){
          s.hitBy[e.idx] = G.t;
          damageSkeleton(s, (10 + e.c.hp / 40) * 2.0 * (e.A.dmg || 1), e.face);
        }
      }
    });
  }
}
// THE UNDEAD v2 (Rise of the Damned): weighty, animated corpses. SWORDSMAN = heavy zombie: slow stomping steps (dust + tiny shake), wind-up -> overhead chop -> recover, squashes on landing.
// ARCHER = light ghoul: draws the bow with a crouch, recoils on release, string twangs. MAGE = floating wraith: hovers and bobs, robe lags behind movement, orb charges up then collapses on release.
// All of them flinch when hit, flash white, flicker before they expire, and crumble / fall back when they die.
function drawSkeletons(){
  if(!G.skeletons || !G.skeletons.length) return;
  const OUT = '#0b0f1c', ease = k => k * k * (3 - 2 * k);
  const limb = (x0, y0, x1, y1, w, col) => { cx.lineCap = 'round'; cx.strokeStyle = OUT; cx.lineWidth = w + 2; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke(); cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke(); };
  G.skeletons.forEach(s => {
    const x = s.x, y = s.y, dir = s.face, white = s.flash > 0, t = G.t, mage = s.type === 'mage', arch = s.type === 'archer', sword = !mage && !arch;
    const SK = white ? '#ffffff' : mage ? '#9a8cc8' : arch ? '#8a9684' : '#7a9962', SKD = white ? '#ffffff' : mage ? '#5a4a90' : arch ? '#566152' : '#4e6641';
    const CL = white ? '#ffffff' : mage ? '#3b1d6e' : arch ? '#2f4a36' : '#5a3b2a', CLD = white ? '#ffffff' : mage ? '#22103f' : arch ? '#1d3023' : '#3a2519';
    const EYE = mage ? '#d9b8ff' : '#e4f56a';
    const dk = s.dying > 0 ? Math.max(0, s.dying / (s.dyMax || .6)) : 1, rem = s.maxLife - s.life;
    const fl = Math.max(0, s.flash) / .12, rc = Math.max(0, s.rc || 0) / .18;
    const hover = mage ? 3.5 + Math.sin(t * 2.2 + s.id) * 1.8 + (Math.abs(s.vx) > 10 ? 1.2 : 0) : 0;
    cx.save();
    cx.globalAlpha = s.dying > 0 ? dk : (rem < 2.2 ? .55 + .45 * Math.abs(Math.sin(t * (rem < 1 ? 22 : 12))) : 1);   // flickers before it falls apart
    cx.translate(x, y); cx.scale(dir, 1);
    cx.beginPath(); cx.ellipse(0, 1, (s.riseT > 0 ? 18 : 13) - hover * .6, (s.riseT > 0 ? 4.5 : 3) - hover * .1, 0, 0, 7); cx.fillStyle = s.riseT > 0 ? 'rgba(30,10,50,.65)' : 'rgba(0,0,0,' + (.28 - hover * .02) + ')'; cx.fill();
    cx.save();
    if(s.dying > 0){ const f = 1 - dk; cx.rotate(-f * .75); cx.translate(0, f * 10); cx.scale(1 + f * .25, Math.max(.05, 1 - f * .75)); }   // collapses and falls backwards
    cx.translate(-fl * 3 - rc * 2.5, 0);                                                                                                   // flinch / recoil
    cx.scale(1 + s.sq * .7, 1 - s.sq);                                                                                                     // squash & stretch, feet stay on the floor
    if(mage){ const c = Math.max(-.5, Math.min(.5, s.vx * dir * .0012)); cx.transform(1, 0, c, 1, 0, 0); }                                  // the wraith leans back when it drifts
    cx.save(); { const rk = s.riseT > 0 ? 1 - s.riseT / (s.riseMax || .5) : 1; if(rk < 1){ cx.fillStyle = '#241a14'; cx.beginPath(); cx.ellipse(0, 1, 15 * (1 - rk) + 5, 3.5, 0, 0, 7); cx.fill(); cx.beginPath(); cx.rect(-30, -90, 60, 90); cx.clip(); cx.translate(0, (1 - ease(rk)) * 46); } }
    const moving = Math.abs(s.vx) > 10, ph = s.walkT, sw = moving ? Math.sin(ph) : Math.sin(t * 1.6 + s.id) * .35, bob = moving ? Math.abs(Math.sin(ph)) * (sword ? 2.2 : 1.4) : Math.sin(t * 2 + s.id) * .7;
    const atking = s.atkT > 0, prog = atking ? 1 - s.atkT / s.atkDur : 0;
    let lean = mage ? 1 : 3.2, crouch = 0, swordA = .3 + Math.sin(t * 1.6 + s.id) * .05;
    if(sword && atking){                                                                                                                    // wind-up (back + down), chop (fast), recover (slow)
      if(prog < .3){ const k = ease(prog / .3); lean -= 2.6 * k; crouch = 1.6 * k; swordA = .3 - 2.6 * k; }
      else if(prog < .47){ const k = ease((prog - .3) / .17); lean += -2.6 + 8.6 * k; crouch = 1.6 - 2.4 * k; swordA = -2.3 + 3.6 * k; }
      else { const k = ease(Math.min(1, (prog - .47) / .5)); lean += 6 - 6 * k; crouch = -.8 * (1 - k); swordA = 1.3 - k; }
    }
    const pf = arch && atking ? (prog < .75 ? ease(prog / .75) : 0) : 0, cg = mage && atking ? (prog < .75 ? ease(prog / .75) : Math.max(0, 1 - (prog - .75) / .12)) : 0;
    lean -= pf * 1.6; crouch += pf * 1.0 + cg * .8;
    const hipx = -1, hipy = -15 - bob * .3 + crouch - hover, shx = hipx + lean, shy = -28 - bob * .3 + crouch * 1.1 - hover;
    { const mg = cx.createRadialGradient(0, -2, 2, 0, -2, 22); mg.addColorStop(0, mage ? 'rgba(130,90,220,.22)' : 'rgba(110,160,90,.2)'); mg.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = mg; cx.beginPath(); cx.ellipse(0, -2, 22, 8, 0, 0, 7); cx.fill(); }
    if(!arch) limb(shx - 3, shy + 1, shx - 4 + sw * 2 - 1 - (sword && atking ? 2 : 0), shy + 11, 3.6, SKD);                                  // rear arm: loose, swings
    if(!mage){                                                                                                                              // tattered cloth hanging behind (flutters, streams when moving)
      const fo = Math.sin(t * 5 + s.id) * (moving ? 2.2 : .8) - (moving ? 2.5 : 0);
      cx.fillStyle = CLD; cx.beginPath(); cx.moveTo(shx - 3, shy + 2); cx.quadraticCurveTo(shx - 9 + fo * .5, shy + 8, shx - 12 + fo, shy + (arch ? 19 : 15) + Math.sin(t * 6 + 1) * 1.2); cx.lineTo(shx - 6 + fo * .5, shy + 11); cx.lineTo(shx - 4, shy + 9); cx.closePath(); cx.fill();
    }
    if(!mage){                                                                                                                              // LEGS: stiff, feet lift and drop
      const l1 = moving ? Math.max(0, Math.cos(ph)) * 2.6 : 0, l2 = moving ? Math.max(0, -Math.cos(ph)) * 2.6 : 0;
      limb(hipx, hipy, hipx - 4 - sw * 5, -7 - l1 * .6, 4.4, SKD); limb(hipx - 4 - sw * 5, -7 - l1 * .6, hipx - 6 - sw * 7, -.5 - l1, 4, SKD);
      limb(hipx + 1, hipy, hipx + 3 + sw * 5, -7 - l2 * .6, 4.8, SK); limb(hipx + 3 + sw * 5, -7 - l2 * .6, hipx + 5 + sw * 7 + (moving ? 0 : 1), -.5 - l2, 4.2, SK);
      cx.fillStyle = OUT; cx.beginPath(); cx.ellipse(hipx + 6 + sw * 7, -.6 - l2, 4, 1.8, 0, 0, 7); cx.fill();
      cx.fillStyle = CLD; cx.beginPath(); cx.moveTo(hipx - 5, hipy - 2); cx.lineTo(hipx + 6, hipy - 2); cx.lineTo(hipx + 7 + sw * 2, hipy + 8); cx.lineTo(hipx + 3, hipy + 5); cx.lineTo(hipx - 1, hipy + 9); cx.lineTo(hipx - 6 - sw * 2, hipy + 6); cx.closePath(); cx.fill();
    }
    if(mage){
      const hy0 = -4 - hover * .7;
      cx.beginPath(); cx.moveTo(shx - 6, shy); cx.lineTo(shx + 6, shy); cx.lineTo(hipx + 10 + Math.sin(t * 3) * 1.5, hy0); for(let i = 0; i < 5; i++) cx.lineTo(hipx + 7 - i * 4.4, hy0 + 3 - (i % 2) * 5 + Math.sin(t * 4 + i) * 2.2); cx.lineTo(hipx - 10, hy0); cx.closePath();
      cx.fillStyle = CL; cx.fill(); cx.strokeStyle = OUT; cx.lineWidth = 1.2; cx.stroke();
      cx.fillStyle = CLD; cx.beginPath(); cx.moveTo(shx - 1, shy + 2); cx.lineTo(hipx + 1, hy0); cx.lineTo(hipx - 8, hy0 - 1); cx.lineTo(shx - 5, shy + 1); cx.closePath(); cx.fill();
    }else{
      limb(hipx, hipy, shx, shy, 9.5 + Math.sin(t * 2.4 + s.id) * .3, SKD);
      cx.beginPath(); cx.moveTo(shx - 5, shy + 1); cx.lineTo(shx + 5, shy + 1); cx.lineTo(hipx + 5.5, hipy + 1); cx.lineTo(hipx - 5.5, hipy + 1); cx.closePath(); cx.fillStyle = CL; cx.fill(); cx.strokeStyle = OUT; cx.lineWidth = 1.1; cx.stroke();
      cx.fillStyle = SK; cx.beginPath(); cx.moveTo(shx + 1, shy + 3); cx.lineTo(shx + 5, shy + 2); cx.lineTo(shx + 4, shy + 8); cx.lineTo(shx + 1, shy + 9); cx.closePath(); cx.fill();
      cx.strokeStyle = OUT; cx.lineWidth = .8; for(let i = 0; i < 3; i++){ cx.beginPath(); cx.moveTo(shx + 1.5 + i * 1.3, shy + 4 + i * 1.5); cx.lineTo(shx + 2.2 + i * 1.3, shy + 6.4 + i * 1.5); cx.stroke(); }
      if(sword){ cx.fillStyle = white ? '#fff' : '#7a6a58'; cx.beginPath(); cx.moveTo(shx - 6, shy - 1); cx.lineTo(shx + 3, shy - 3); cx.lineTo(shx + 7, shy + 2); cx.lineTo(shx + 1, shy + 6); cx.closePath(); cx.fill(); cx.strokeStyle = OUT; cx.lineWidth = 1; cx.stroke(); }
    }
    // HEAD (lolls and lags)
    const hx = shx + 3.5 + (sword ? Math.sin(t * 1.7 + s.id) * .5 : 0), hy = shy - 6.5 + (moving ? Math.sin(ph * 2) * .5 : Math.sin(t * 1.7 + s.id) * .4);
    cx.fillStyle = SK; cx.strokeStyle = OUT; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(hx, hy, 5.8, 0, 7); cx.fill(); cx.stroke();
    cx.fillStyle = SKD; cx.beginPath(); cx.arc(hx - 1.5, hy + 1, 4.4, Math.PI * .2, Math.PI * .9); cx.lineTo(hx - 1.5, hy + 1); cx.fill();
    cx.fillStyle = '#10060a'; cx.beginPath(); cx.ellipse(hx + 2.6, hy - .8, 1.9, 2.2, 0, 0, 7); cx.fill(); cx.beginPath(); cx.ellipse(hx - .9, hy - .8, 1.6, 2, 0, 0, 7); cx.fill();
    cx.fillStyle = EYE; cx.shadowColor = EYE; cx.shadowBlur = 5; cx.beginPath(); cx.arc(hx + 2.8, hy - .8, .9 + .15 * Math.sin(t * 8 + s.id) + (atking ? .4 : 0), 0, 7); cx.fill(); cx.beginPath(); cx.arc(hx - .7, hy - .8, .8 + (atking ? .3 : 0), 0, 7); cx.fill(); cx.shadowBlur = 0;
    cx.fillStyle = '#10060a'; cx.beginPath(); cx.ellipse(hx + 1.4, hy + 3.4 + (atking || fl > 0 ? 1.4 : .4), 2.4, atking || fl > 0 ? 1.9 : 1.1, 0, 0, 7); cx.fill();
    cx.strokeStyle = OUT; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(hx - 2.5, hy - 4.2); cx.lineTo(hx + 1.5, hy - 3.4); cx.stroke(); for(let i = 0; i < 3; i++){ cx.beginPath(); cx.moveTo(hx - 1.5 + i * 1.5, hy - 4.8); cx.lineTo(hx - 1.2 + i * 1.5, hy - 2.8); cx.stroke(); }
    if(mage || arch){ cx.fillStyle = CL; cx.strokeStyle = OUT; cx.lineWidth = 1; cx.beginPath(); cx.arc(hx - .5, hy - .8, 6.8, Math.PI * .9, Math.PI * 2.1); cx.lineTo(hx + 4, hy + 4); cx.lineTo(hx - 7, hy + 2); cx.closePath(); cx.fill(); cx.stroke();
      cx.fillStyle = '#10060a'; cx.beginPath(); cx.ellipse(hx + 2, hy, 4.2, 4.6, 0, 0, 7); cx.fill(); cx.fillStyle = EYE; cx.shadowColor = EYE; cx.shadowBlur = 5; cx.beginPath(); cx.arc(hx + 3.2, hy - .6, 1, 0, 7); cx.fill(); cx.beginPath(); cx.arc(hx + .2, hy - .6, .9, 0, 7); cx.fill(); cx.shadowBlur = 0; }
    // WEAPONS
    if(sword){
      const a = swordA, hx2 = shx + 2 + Math.cos(a) * 10, hy2 = shy + 1 + Math.sin(a) * 10;
      limb(shx + 1, shy + 1, hx2, hy2, 4.2, SK);
      cx.save(); cx.translate(hx2, hy2); cx.rotate(a + .15);
      cx.fillStyle = '#4a3320'; cx.fillRect(-3, -1.3, 4.5, 2.6); cx.fillStyle = '#6b6258'; cx.fillRect(1.2, -4, 2.2, 8);
      cx.beginPath(); cx.moveTo(3.4, -2); cx.lineTo(20, -1.6); cx.lineTo(23, 0); cx.lineTo(20, 1.8); cx.lineTo(3.4, 2); cx.closePath(); cx.fillStyle = white ? '#fff' : '#a8a095'; cx.fill(); cx.strokeStyle = OUT; cx.lineWidth = 1; cx.stroke();
      cx.fillStyle = '#7a4a2a'; cx.beginPath(); cx.arc(9, 1.6, 1.3, 0, 7); cx.arc(15, -1.5, 1.1, 0, 7); cx.fill();
      cx.restore();
      if(atking && prog > .3 && prog < .62){ const aa = prog < .47 ? a : 1.3; cx.strokeStyle = 'rgba(190,230,150,' + (.85 * (1 - (prog - .3) / .32)).toFixed(2) + ')'; cx.lineWidth = 3.4; cx.beginPath(); cx.arc(shx + 2, shy + 1, 22, -2.3, aa); cx.stroke(); }   // the chop's motion trail
    }else if(arch){
      const pull = pf * 8, bx = shx + 14, vib = atking && prog > .75 ? Math.sin(prog * 110) * (1 - prog) * 4 : 0;
      limb(shx + 1, shy + 1, bx - 2, shy + 2, 3.8, SK);
      cx.strokeStyle = '#4a3320'; cx.lineWidth = 3; cx.beginPath(); cx.arc(bx - 4, shy + 2, 14, -1.15, 1.15); cx.stroke(); cx.strokeStyle = '#6e5238'; cx.lineWidth = 1.2; cx.stroke();
      const bx0 = bx - 4 + Math.cos(-1.15) * 14, by0 = shy + 2 + Math.sin(-1.15) * 14, bx1 = bx - 4 + Math.cos(1.15) * 14, by1 = shy + 2 + Math.sin(1.15) * 14, sx = bx - pull + 1;
      cx.strokeStyle = '#d9d2c0'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(bx0, by0); cx.lineTo(sx, shy + 2 + vib); cx.lineTo(bx1, by1); cx.stroke();
      limb(shx - 1, shy + 2, sx, shy + 2, 3.6, SKD);
      if(atking && prog < .75){ cx.strokeStyle = '#cfc9bb'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(sx, shy + 2); cx.lineTo(sx + 19, shy + 2); cx.stroke(); cx.fillStyle = '#f8fafc'; cx.beginPath(); cx.moveTo(sx + 19, shy); cx.lineTo(sx + 24, shy + 2); cx.lineTo(sx + 19, shy + 4); cx.fill(); }
    }else{
      const orr = 3.8 + 6.5 * cg + Math.sin(t * 6 + s.walkT) * .5, ox = shx + 7, oy = shy - 14 - cg * 3;
      limb(shx + 1, shy + 1, ox - 1, oy + orr * .6 + 2, 3.8, SK);
      const gg = cx.createRadialGradient(ox, oy, 1, ox, oy, orr * 2.5); gg.addColorStop(0, 'rgba(170,110,255,' + (.5 + cg * .3).toFixed(2) + ')'); gg.addColorStop(1, 'rgba(170,110,255,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(ox, oy, orr * 2.5, 0, 7); cx.fill();
      cx.fillStyle = '#07030f'; cx.beginPath(); cx.arc(ox, oy, orr, 0, 7); cx.fill(); cx.strokeStyle = '#b388ff'; cx.lineWidth = 1.5; cx.stroke();
      cx.strokeStyle = 'rgba(210,180,255,.6)'; cx.lineWidth = .9; for(let i = 0; i < 2; i++){ const a = t * (7 + cg * 8) + i * 3; cx.beginPath(); cx.arc(ox, oy, orr * (.45 + i * .22), a, a + 1.3); cx.stroke(); }
      for(let i = 0; i < 4; i++){ const a = t * 1.6 + i * 1.57; cx.fillStyle = 'rgba(200,160,255,.45)'; cx.beginPath(); cx.arc(hipx + Math.cos(a) * 11, -8 - hover + Math.sin(a * 1.3) * 6 - i * 3, 1.3, 0, 7); cx.fill(); }
    }
    cx.restore();   // rise clip
    cx.restore();   // body transform
    cx.restore();   // position / alpha

    if(s.dying > 0) return;
    // bars: HP (with a white "damage trail"), and a thin line for how long he still has
    const bw = 26, bh = 4, bx = x - bw / 2, by = y - 52 - hover, hpPct = Math.max(0, Math.min(1, s.hp / s.maxHp)), gPct = Math.max(hpPct, Math.min(1, (s.hg == null ? s.hp : s.hg) / s.maxHp));
    cx.fillStyle = 'rgba(20,12,30,.75)'; cx.fillRect(bx - 1, by - 1, bw + 2, bh + 4);
    cx.fillStyle = 'rgba(255,255,255,.85)'; cx.fillRect(bx, by, bw * gPct, bh);
    cx.fillStyle = arch ? '#b9cf6a' : mage ? '#b088ec' : '#8fc06a'; cx.fillRect(bx, by, bw * hpPct, bh);
    cx.fillStyle = '#8b5cf6'; cx.fillRect(bx, by + bh + .5, bw * Math.max(0, Math.min(1, rem / s.maxLife)), 1.5);
  });
}
// ---- FALLEN DESCENT (Nethros Ultimate) ----
// Phases (C.ph): ascend (white angel shoots up) -> vanish (out of the arena, the landing spot can be steered) -> descend (white angel falls) -> recover (the crash: back to the black reaper, black aura).
// Numbers: characters/nethros/skills.js. The look lives in characters/nethros/art.js (reads f.descent.ph / .t and f.dkUntil) and in the dfx list below.
const dfx = o => { (G.dfx = G.dfx || []).push({t:0, life:.6, ...o}); };                                          // G.dfx = [{k, x, y, t, life, ...}]: flash | blast | feather | puff  (host steps them, the guest too through stepFx)
function featherAt(x, y, c, sp){ const a = Math.random() * 6.283, v = sp * (.3 + Math.random() * .7); return {k:'feather', x, y, vx:Math.cos(a) * v, vy:Math.sin(a) * v - sp * .25, rot:Math.random() * 6.283, vr:(Math.random() - .5) * 7, life:1.1 + Math.random() * .9, sz:.8 + Math.random() * .7, c, sw:Math.random() * 6.283}; }
function stepDfx(dt){
  if(!G.dfx) return;
  for(const q of G.dfx){
    q.t += dt;
    if(q.k === 'feather'){ q.vx *= 1 - 1.6 * dt; q.vy += (70 - q.vy * 1.2) * dt; q.x += (q.vx + Math.sin(q.t * 5 + q.sw) * 16) * dt; q.y += q.vy * dt; q.rot += q.vr * dt; }
    else if(q.k === 'puff'){ q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 1.2 * dt; q.vy *= 1 - .8 * dt; }
  }
  G.dfx = G.dfx.filter(q => q.t < q.life);
}
function fallenDescentStep(f, o, dt){
  const C = f.descent, d = C.d; C.t += dt;
  f.vx = 0; f.vy = 0;
  const T0 = C.T_up, T1 = T0 + C.T_van, T2 = T1 + C.T_down, R = d.range || 460;
  if(C.impacted && f.stun > 0){ f.descent = null; f.dkUntil = G.t + 1.2; f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .15); return; }   // hit while getting up (after the invulnerable moment): the recovery is over
  if(C.t < T2) f.inv = Math.max(f.inv, .12);

  // STEER: while he is in the sky a human can slide the landing spot with left / right (never onto a pit)
  if(C.t < T1 && f.pl){
    const dir = (f.in.r ? 1 : 0) - (f.in.l ? 1 : 0);
    if(dir){
      const nx = clampN(C.tx + dir * (d.steer || 280) * dt, Math.max(30, C.x0 - R * 1.3), Math.min(W - 30, C.x0 + R * 1.3)), ng = groundAt(nx, C.yr);
      if(ng != null){ C.tx = nx; C.gy = ng; }
    }
  }

  if(C.t < T0){
    C.ph = 'ascend';
    const k = C.t / T0;
    f.y = C.y0 - (C.y0 + 420) * Math.pow(k, 1.7);
    f.gr = false;
    if(Math.random() < dt * 45) G.parts.push({x:f.x + (Math.random() - .5) * 24, y:f.y + 14, vx:(Math.random() - .5) * 90, vy:120 + Math.random() * 160, life:.35, col:Math.random() < .5 ? '#ffffff' : '#fff0b8'});
    if(Math.random() < dt * 16) dfx(featherAt(f.x + (Math.random() - .5) * 50, f.y - 20, 'w', 80));
  }else if(C.t < T1){
    C.ph = 'vanish';
    f.y = -420; f.x = approach(f.x, C.tx, 2400 * dt);
  }else if(C.t < T2){
    C.ph = 'descend';
    const k = (C.t - T1) / C.T_down;
    f.x = C.tx; f.y = lerp(-420, C.gy, k * k);
    f.gr = false;
    for(let i = 0; i < 3; i++) G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y - 20 - Math.random() * 50, vx:(Math.random() - .5) * 60, vy:-140 - Math.random() * 160, life:.4, col:i % 2 ? '#ffffff' : '#fff0b8'});
    if(Math.random() < dt * 40) dfx(featherAt(f.x + (Math.random() - .5) * 60, f.y - 30 - Math.random() * 40, 'w', 60));
  }else{
    C.ph = 'recover';
    f.x = C.tx; f.y = C.gy; f.gr = true;
    if(!C.impacted){
      C.impacted = true;
      f.inv = Math.max(f.inv, .3);
      G.shake = Math.max(G.shake, .8);
      G.hs = Math.max(G.hs || 0, d.hitstop || .12);
      const cr = []; for(let i = 0; i < 14; i++){ const sd = i % 2 ? 1 : -1; cr.push({sd, l:(.45 + Math.random() * .55) * d.radius, j:Math.random() * 6.283, w:2 + Math.random() * 2}); }
      dfx({k:'flash', x:f.x, y:f.y - 14, t:0, life:.3, r:120, c:'w'});                                           // the last white of the angel...
      dfx({k:'blast', x:f.x, y:f.y - 10, gy:f.y, t:0, life:.85, r:d.radius, cr});                                // ...then the BLACK shockwave
      dfx({k:'blast', x:f.x, y:f.y - 10, gy:f.y, t:0, life:.55, r:d.radius * .55, cr:[]});
      G.waves.push({x:f.x, y:f.y - 10, r:d.radius, life:.65, max:.65, col:'#8a8a99', fill:'#000000'});
      G.rings.push({x:f.x, y:f.y - 10, life:.4});
      for(let i = 0; i < 30; i++) dfx(featherAt(f.x + (Math.random() - .5) * 30, f.y - 26, 'b', 520));            // the wings burn into black feathers
      for(let i = 0; i < 14; i++) dfx({k:'puff', x:f.x + (Math.random() - .5) * d.radius * 1.1, y:f.y - 6 - Math.random() * 10, vx:(Math.random() - .5) * 90, vy:-40 - Math.random() * 120, r:16 + Math.random() * 20, life:.9 + Math.random() * .7});
      for(let i = 0; i < 50; i++){ const a = Math.random() * 6.283, sp = 180 + Math.random() * 580; G.parts.push({x:f.x, y:f.y - 8, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp - 60, life:.65, col:i % 3 === 0 ? '#9a9aa8' : i % 3 ? '#0a0a0c' : '#2c2c34'}); }
      G.pops.push({x:f.x, y:f.y - f.h - 32, txt:'FALLEN DESCENT', life:1.1});
      foesOf(f).forEach(e => {
        if(e.inv > 0 || e.dead) return;
        const dist = Math.hypot(e.x - f.x, (e.y - e.h / 2) - (f.y - 10));
        if(dist <= d.radius){
          hurt(e, {c:f.c, A:skillA(d, {kbx:d.kbx, kby:d.kby, stunx:d.stunx, dmg:d.dmg, shake:3}), face:Math.sign(e.x - f.x) || f.face, src:f});
        }
      });
    }
    if(Math.random() < dt * 55) G.parts.push({x:f.x + (Math.random() - .5) * 26, y:f.y - Math.random() * 40, vx:(Math.random() - .5) * 70, vy:-160 - Math.random() * 200, life:.55, col:Math.random() < .5 ? '#0a0a0c' : '#3a3a44'});   // black aura embers
    if(C.t >= C.total){ f.descent = null; f.dkUntil = G.t + 1.6; }
  }
}
function drawDescentMarker(X, Y, rad, a, pu, rot){   // the landing spot: a white-gold seal on the floor (the real blast radius), used by the aim preview and by the warning while he is in the sky
  cx.save(); cx.lineCap = 'round';
  cx.fillStyle = 'rgba(255,244,200,' + (.1 + .1 * pu) * a + ')';
  cx.beginPath(); cx.ellipse(X, Y - 3, rad, rad * .2, 0, 0, 7); cx.fill();
  cx.strokeStyle = 'rgba(40,20,70,' + (.3 * a) + ')'; cx.lineWidth = 5.5; cx.stroke();   // dark under-line so the white seal also reads on a bright sky
  cx.strokeStyle = 'rgba(255,240,190,' + (.85 * a) + ')'; cx.lineWidth = 2.5; cx.setLineDash([8, 6]); cx.stroke(); cx.setLineDash([]);
  cx.strokeStyle = 'rgba(255,255,255,' + (.75 * a) + ')'; cx.lineWidth = 1.6; cx.beginPath(); cx.ellipse(X, Y - 3, rad * .45, rad * .09, 0, 0, 7); cx.stroke();
  for(let i = 0; i < 12; i++){ const an = rot + i * Math.PI / 6; cx.beginPath(); cx.moveTo(X + Math.cos(an) * rad * .45, Y - 3 + Math.sin(an) * rad * .09); cx.lineTo(X + Math.cos(an) * rad * .62, Y - 3 + Math.sin(an) * rad * .124); cx.stroke(); }
  cx.fillStyle = 'rgba(255,255,255,' + (.9 * a) + ')'; cx.beginPath(); cx.arc(X, Y - 3, 3.5, 0, 7); cx.fill();
  cx.restore();
}
function drawDescentOmen(){
  G.f.forEach(f => {
    const C = f.descent;
    if(!C || C.t >= C.T_up + C.T_van + C.T_down) return;
    const T2 = C.T_up + C.T_van + C.T_down, prog = Math.min(1, C.t / T2), pu = .5 + .5 * Math.sin(G.t * (10 + prog * 14)), a = .55 + .45 * prog;
    cx.save();
    if(C.ph !== 'ascend'){   // the light the angel falls along: a pale column from the top of the screen to the seal
      const w = (C.ph === 'descend' ? 26 : 10 + 6 * pu) * (.7 + .3 * prog), g = cx.createLinearGradient(0, C.gy - 900, 0, C.gy);
      g.addColorStop(0, 'rgba(255,250,225,0)'); g.addColorStop(1, 'rgba(255,250,225,' + (C.ph === 'descend' ? .55 : .22 + .12 * pu) + ')');
      cx.fillStyle = g; cx.fillRect(C.tx - w / 2, C.gy - 900, w, 900);
    }
    drawDescentMarker(C.tx, C.gy, C.d.radius || 240, a, pu, G.t * .6);
    cx.restore();
  });
  drawDfx();
}
let ghCv = null;
function ghostCv(o){   // the enemy drawn once into a hidden canvas, tinted pale blue-white, the legs fading out
  const W2 = 340, H2 = 320, OX = 170, OY = 270;
  if(!ghCv){ ghCv = document.createElement('canvas'); ghCv.width = W2; ghCv.height = H2; ghCv.g = ghCv.getContext('2d'); }
  const g = ghCv.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W2, H2);
  g.translate(OX - o.x, OY - o.y); Body.draw(g, o, G.t);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(210,226,255,.55)'; g.fillRect(0, 0, W2, H2);
  g.globalCompositeOperation = 'destination-out'; const gr = g.createLinearGradient(0, OY - o.h * .5, 0, OY); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.97)'); g.fillStyle = gr; g.fillRect(0, OY - o.h * .5, W2, o.h * .5 + 20);
  g.globalCompositeOperation = 'source-over'; return {cv:ghCv, OX, OY};
}
function drawDfx(){
  if(!G.dfx) return;
  G.dfx.forEach(q => {
    const k = Math.min(1, q.t / q.life);
    cx.save();
    if(q.k === 'flash'){
      const r = q.r * (.6 + .8 * k), g = cx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      g.addColorStop(0, 'rgba(255,255,255,' + (1 - k) + ')'); g.addColorStop(.45, 'rgba(255,244,205,' + (.55 * (1 - k)) + ')'); g.addColorStop(1, 'rgba(255,244,205,0)');
      cx.fillStyle = g; cx.beginPath(); cx.arc(q.x, q.y, r, 0, 7); cx.fill();
    }else if(q.k === 'blast'){   // BLACK shockwave: a dark disc with a thick black band and thin pale rims (so it reads on a dark floor too) + cracks in the floor
      const e = 1 - Math.pow(1 - k, 3), Rr = Math.max(8, q.r * e), fade = 1 - k;
      const g = cx.createRadialGradient(q.x, q.y, Rr * .5, q.x, q.y, Rr);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.8, 'rgba(0,0,0,' + (.34 * fade) + ')'); g.addColorStop(1, 'rgba(3,3,5,' + (.72 * fade) + ')');
      cx.fillStyle = g; cx.beginPath(); cx.arc(q.x, q.y, Rr, 0, 7); cx.fill();
      cx.lineCap = 'round';
      cx.strokeStyle = 'rgba(2,2,4,' + (.95 * fade) + ')'; cx.lineWidth = 4 + 16 * fade; cx.beginPath(); cx.arc(q.x, q.y, Rr, 0, 7); cx.stroke();
      cx.strokeStyle = 'rgba(200,200,216,' + (.75 * fade) + ')'; cx.lineWidth = 1.6; cx.beginPath(); cx.arc(q.x, q.y, Rr + 2 + 8 * fade, 0, 7); cx.stroke();
      cx.strokeStyle = 'rgba(120,120,138,' + (.55 * fade) + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(q.x, q.y, Math.max(2, Rr - 3 - 8 * fade), 0, 7); cx.stroke();
      if(q.cr && q.cr.length && k < .85){   // cracks run along the floor and fade
        const ca = Math.min(1, (1 - k) * 1.6);
        q.cr.forEach(c => {
          const len = c.l * Math.min(1, e * 1.3), seg = 5; cx.beginPath(); cx.moveTo(q.x, q.gy - 1);
          for(let i = 1; i <= seg; i++){ cx.lineTo(q.x + c.sd * len * i / seg, q.gy - 1 + Math.sin(c.j + i * 2.1) * 3 * (i / seg)); }
          cx.strokeStyle = 'rgba(0,0,0,' + (.9 * ca) + ')'; cx.lineWidth = c.w; cx.stroke();
          cx.strokeStyle = 'rgba(170,170,190,' + (.35 * ca) + ')'; cx.lineWidth = .8; cx.stroke();
        });
      }
    }else if(q.k === 'soul'){   // REAPING RIP: a pale soul tears out of the enemy (tethered to the body by thin strands), then is pulled into the reaper and fades
      const em = Math.min(1, k / .3), e = k < .3 ? 0 : (k - .3) / .7, ee = e * e * (3 - 2 * e), a = k < .86 ? 1 : (1 - k) / .14;
      const px = q.x + (q.tx - q.x) * ee, py = q.y + (q.ty - q.y) * ee - Math.sin(Math.PI * ee) * 24 - em * 18 * (1 - ee);
      cx.lineCap = 'round';
      for(let i = 0; i < 3; i++){   // strands still holding the soul to the body (they stretch and snap)
        const sa = a * (1 - ee) * .55; if(sa <= .02) break;
        cx.strokeStyle = 'rgba(215,225,245,' + sa + ')'; cx.lineWidth = 1.5 - i * .3; cx.beginPath(); cx.moveTo(q.x, q.y);
        for(let j = 1; j <= 8; j++){ const t = j / 8; cx.lineTo(q.x + (px - q.x) * t + Math.sin(q.t * 16 + i * 2.1 + t * 7) * 5 * (1 - t) * (i - 1 || .6), q.y + (py - q.y) * t + Math.cos(q.t * 14 + i + t * 6) * 4 * (1 - t)); }
        cx.stroke();
      }
      const ov = G.f[q.oi], gh = ov ? ghostCv(ov) : null;   // THE GHOST OF THE ONE HE HIT: the enemy's own body, pale and see-through, legs dissolving into mist
      const gl = cx.createRadialGradient(px, py, 1, px, py, 40 * (1 - ee * .5)); gl.addColorStop(0, 'rgba(235,240,255,' + (.35 * a) + ')'); gl.addColorStop(1, 'rgba(235,240,255,0)');
      cx.fillStyle = gl; cx.beginPath(); cx.arc(px, py, 40, 0, 7); cx.fill();
      if(gh){
        const sc = 1 - .38 * ee, lean = Math.max(-1, Math.min(1, (q.tx - q.x) / 110)) * ee * 1.1;
        for(let i = 2; i >= 0; i--){   // two faint echoes behind it = the pull
          const bx = px + (q.x - px) * .06 * i * ee, by = py + (q.y - py) * .06 * i * ee;
          cx.save(); cx.globalAlpha = a * (i ? .3 : 1) * Math.min(1, em * 1.4); cx.translate(bx, by); cx.rotate(lean); cx.scale(sc * (1 - .3 * ee), sc * (1 + .45 * ee));
          if(!i){ cx.shadowColor = 'rgba(210,225,255,1)'; cx.shadowBlur = 22; }
          cx.drawImage(gh.cv, -gh.OX, -(gh.OY - ov.h * .55)); cx.restore();
        }
      }
      if(ee > .85){ const rr = (ee - .85) / .15; cx.strokeStyle = 'rgba(230,235,250,' + (.7 * (1 - rr) * a) + ')'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(q.tx, q.ty, 6 + rr * 16, 0, 7); cx.stroke(); }
    }else if(q.k === 'puff'){   // black smoke left behind
      const r = q.r * (1 + k * 1.1), a = Math.sin(Math.PI * Math.min(1, k * 1.05)) * .6, g = cx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      g.addColorStop(0, 'rgba(4,4,6,' + a + ')'); g.addColorStop(.6, 'rgba(10,10,14,' + (a * .6) + ')'); g.addColorStop(1, 'rgba(10,10,14,0)');
      cx.fillStyle = g; cx.beginPath(); cx.arc(q.x, q.y, r, 0, 7); cx.fill();
    }else if(q.k === 'feather'){   // white feather (angel) / black feather (after the crash)
      const w = q.c === 'w', s = 7 * q.sz, al = Math.min(1, (1 - k) * 2.4);
      cx.globalAlpha = al; cx.translate(q.x, q.y); cx.rotate(q.rot); cx.scale(1, .55 + .45 * Math.abs(Math.sin(q.t * 4 + q.sw)));
      cx.beginPath(); cx.moveTo(-s, 0); cx.quadraticCurveTo(-s * .1, -s * .5, s, 0); cx.quadraticCurveTo(-s * .1, s * .5, -s, 0); cx.closePath();
      cx.fillStyle = w ? '#ffffff' : '#0a0a0c'; cx.fill(); cx.strokeStyle = w ? 'rgba(150,165,200,.9)' : 'rgba(170,170,184,.8)'; cx.lineWidth = .8; cx.stroke();
      cx.beginPath(); cx.moveTo(-s, 0); cx.lineTo(s * .9, 0); cx.strokeStyle = w ? 'rgba(170,185,215,.8)' : 'rgba(120,120,134,.8)'; cx.stroke();
    }
    cx.restore();
  });
  cx.globalAlpha = 1;
}
// ---- PALADIN HOLY FX ----
// Every Paladin visual lives here: additive light, no default rings / squares. G.hfx = [{k, x, y, t, life, ...}]. hfx(o) adds one, stepHfx(dt) ages them (stepFx), drawHfx() draws them.
// kinds: flash (soft glow wash) | nova (flat shockwave on the floor) | ring (round shockwave + spokes) | spikes (light blades out of the floor) | beam (light column) | burst (starburst)
//        sigil (floor rune circle) | ghost (shield afterimage) | wedge (shock cone) | shard (spinning gold fragment) | mote (glowing speck) | dust (plain dust puff)
const hfx = o => { (G.hfx = G.hfx || []).push({t:0, life:.5, ...o}); };
const hmote = (x, y, vx, vy, life, size, col, g) => hfx({k:'mote', x, y, vx, vy, life, size, col:col || '255,224,130', g:g == null ? -120 : g});
const hrays = (n, l0, l1, a0, sp) => Array.from({length:n}, () => ({a:a0 == null ? Math.random() * 6.2832 : a0 + (Math.random() - .5) * sp, l:l0 + Math.random() * (l1 - l0)}));
function hspikes(x, y, n, reach, h0, h1, life){   // n light blades spread over +-reach px of the floor point (x, y)
  const sp = []; for(let i = 0; i < n; i++) sp.push({dx:((i + .5) / n * 2 - 1) * reach + (Math.random() - .5) * reach / n, h:h0 + Math.random() * (h1 - h0), w:5 + Math.random() * 5});
  hfx({k:'spikes', x, y, sp, life});
}
function stepHfx(dt){
  if(!G.hfx) return;
  for(const q of G.hfx){
    q.t += dt;
    if(q.k === 'mote' || q.k === 'shard' || q.k === 'dust'){ q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.g || 0) * dt; if(q.k === 'dust') q.vx *= 1 - 3 * dt; if(q.k === 'shard') q.rot += q.vr * dt; }
  }
  G.hfx = G.hfx.filter(q => q.t < q.life);
}
function kitePath(w, h, s){   // the Divine Aegis outline, centered on (0,0): top at -.44h, tip at +.56h
  s = s || 1; const x = w / 2, t = -h * .44, b = h * .56;
  cx.beginPath(); cx.moveTo(-x * s, t * s + 3); cx.quadraticCurveTo(0, t * s - 7, x * s, t * s + 3); cx.lineTo(x * s, -h * .06 * s);
  cx.quadraticCurveTo(x * s * .9, h * .3 * s, 0, b * s); cx.quadraticCurveTo(-x * s * .9, h * .3 * s, -x * s, -h * .06 * s); cx.closePath();
}
function holySigil(X, Y, R, rot, prog, a, fl){   // floor rune circle (flattened): outer ring, ticks, a progress arc, a 12-point sun and a hexagram. prog 0..1 = how filled it is
  if(a <= 0) return;
  cx.save(); cx.translate(X, Y - 2); cx.scale(1, fl); cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round'; cx.lineJoin = 'round';
  const g = cx.createRadialGradient(0, 0, R * .1, 0, 0, R); g.addColorStop(0, 'rgba(255,230,140,0)'); g.addColorStop(.7, 'rgba(255,205,80,' + .16 * a * prog + ')'); g.addColorStop(1, 'rgba(255,225,130,' + .4 * a * prog + ')');
  cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.fill();
  cx.strokeStyle = 'rgba(255,224,130,' + .95 * a + ')'; cx.lineWidth = 4.5; cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.stroke();
  cx.strokeStyle = 'rgba(255,246,214,' + .75 * a + ')'; cx.lineWidth = 1.6; cx.beginPath(); cx.arc(0, 0, R * .9, 0, 7); cx.stroke();
  for(let i = 0; i < 24; i++){ const an = rot + i * Math.PI / 12; cx.beginPath(); cx.moveTo(Math.cos(an) * R * .9, Math.sin(an) * R * .9); cx.lineTo(Math.cos(an) * R * (i % 2 ? .95 : .98), Math.sin(an) * R * (i % 2 ? .95 : .98)); cx.stroke(); }
  if(prog < 1){ cx.strokeStyle = 'rgba(255,255,255,' + .9 * a + ')'; cx.lineWidth = 5; cx.beginPath(); cx.arc(0, 0, R * .78, -Math.PI / 2, -Math.PI / 2 + 6.2832 * prog); cx.stroke(); }
  else{ cx.strokeStyle = 'rgba(255,236,160,' + .5 * a + ')'; cx.lineWidth = 2; cx.beginPath(); cx.arc(0, 0, R * .78, 0, 7); cx.stroke(); }
  cx.strokeStyle = 'rgba(255,224,130,' + .8 * a + ')'; cx.lineWidth = 2;
  cx.beginPath(); for(let i = 0; i < 24; i++){ const an = -rot * 1.4 + i * Math.PI / 12, r = i % 2 ? R * .4 : R * .64; i ? cx.lineTo(Math.cos(an) * r, Math.sin(an) * r) : cx.moveTo(Math.cos(an) * r, Math.sin(an) * r); } cx.closePath(); cx.stroke();
  for(let j = 0; j < 2; j++){ cx.beginPath(); for(let i = 0; i < 3; i++){ const an = rot * .8 + j * Math.PI / 3 + i * 2.0944; i ? cx.lineTo(Math.cos(an) * R * .34, Math.sin(an) * R * .34) : cx.moveTo(Math.cos(an) * R * .34, Math.sin(an) * R * .34); } cx.closePath(); cx.stroke(); }
  cx.restore();
}
function drawHfx(){
  cx.save(); cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round'; cx.lineJoin = 'round';
  for(const q of (G.hfx || [])){
    const k = q.t / q.life, a = 1 - k, e = 1 - (1 - k) ** 3;
    cx.save();
    if(q.k === 'flash'){ const r = q.r * (.6 + .4 * e), g = cx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r); g.addColorStop(0, 'rgba(255,250,225,' + .5 * a * a + ')'); g.addColorStop(.35, 'rgba(255,214,110,' + .24 * a * a + ')'); g.addColorStop(1, 'rgba(255,190,70,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(q.x, q.y, r, 0, 7); cx.fill(); }
    else if(q.k === 'nova'){
      const R = q.r * e; cx.translate(q.x, q.y); cx.scale(1, q.flat || .2);
      const g = cx.createRadialGradient(0, 0, R * .5, 0, 0, R); g.addColorStop(0, 'rgba(255,214,110,0)'); g.addColorStop(.8, 'rgba(255,214,110,' + .3 * a + ')'); g.addColorStop(1, 'rgba(255,250,225,' + .7 * a + ')');
      cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.fill();
      cx.strokeStyle = 'rgba(' + (q.col || '255,226,140') + ',' + a + ')'; cx.lineWidth = (q.lw || 7) * a + 1; cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.stroke();
      cx.strokeStyle = 'rgba(255,255,255,' + .75 * a + ')'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(0, 0, R * .93, 0, 7); cx.stroke();
    }
    else if(q.k === 'ring'){
      const R = q.r * e; cx.translate(q.x, q.y);
      cx.strokeStyle = 'rgba(255,230,150,' + a + ')'; cx.lineWidth = 6 * a + 1; cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.stroke();
      cx.strokeStyle = 'rgba(255,255,255,' + .8 * a + ')'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(0, 0, R * .86, 0, 7); cx.stroke();
      const n = q.n || 0; cx.strokeStyle = 'rgba(255,224,130,' + a + ')'; cx.lineWidth = 2.2 * a + .5;
      for(let i = 0; i < n; i++){ const an = (q.rot || 0) + i * 6.2832 / n, r0 = R * .55, r1 = R * (.72 + .4 * e); cx.beginPath(); cx.moveTo(Math.cos(an) * r0, Math.sin(an) * r0); cx.lineTo(Math.cos(an) * r1, Math.sin(an) * r1); cx.stroke(); }
    }
    else if(q.k === 'spikes'){
      const rise = Math.min(1, k / .2), fade = 1 - Math.max(0, (k - .2) / .8);
      for(const s of q.sp){
        const h = s.h * (1 - (1 - rise) ** 3) * (.65 + .35 * fade), w = s.w * (.5 + .5 * fade), x = q.x + s.dx, g = cx.createLinearGradient(0, q.y, 0, q.y - h);
        g.addColorStop(0, 'rgba(255,236,160,' + .8 * fade + ')'); g.addColorStop(1, 'rgba(255,214,110,0)');
        cx.fillStyle = g; cx.beginPath(); cx.moveTo(x - w, q.y); cx.lineTo(x, q.y - h); cx.lineTo(x + w, q.y); cx.closePath(); cx.fill();
        cx.strokeStyle = 'rgba(255,255,255,' + .6 * fade + ')'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, q.y); cx.lineTo(x, q.y - h * .85); cx.stroke();
      }
    }
    else if(q.k === 'beam'){
      const w = q.w * (1 - k * .7) * Math.min(1, k / .08), g = cx.createLinearGradient(0, q.y - q.h, 0, q.y);
      g.addColorStop(0, 'rgba(255,224,130,0)'); g.addColorStop(.7, 'rgba(255,236,160,' + .3 * a + ')'); g.addColorStop(1, 'rgba(255,250,225,' + .55 * a + ')');
      cx.fillStyle = g; cx.fillRect(q.x - w / 2, q.y - q.h, w, q.h); cx.fillStyle = 'rgba(255,255,255,' + .35 * a + ')'; cx.fillRect(q.x - w * .12, q.y - q.h, w * .24, q.h);
    }
    else if(q.k === 'burst'){
      cx.translate(q.x, q.y); const R = q.r * (.3 + .7 * e), g = cx.createRadialGradient(0, 0, 0, 0, 0, R * .6);
      g.addColorStop(0, 'rgba(255,255,255,' + a + ')'); g.addColorStop(1, 'rgba(255,214,90,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, R * .6, 0, 7); cx.fill();
      cx.strokeStyle = 'rgba(255,240,180,' + a + ')'; cx.lineWidth = 2.6 * a + .5;
      for(const s of q.sp){ cx.beginPath(); cx.moveTo(Math.cos(s.a) * R * .12, Math.sin(s.a) * R * .12); cx.lineTo(Math.cos(s.a) * R * s.l, Math.sin(s.a) * R * s.l); cx.stroke(); }
    }
    else if(q.k === 'sigil') holySigil(q.x, q.y, q.r * (.85 + .15 * e), (q.rot || 0) + q.t * 1.2, 1, Math.min(1, a * 1.6), q.flat || .2);
    else if(q.k === 'ghost'){
      cx.translate(q.x, q.y - 28); cx.scale(q.dir, 1); cx.translate(26, 0); kitePath(42, 56, 1);
      cx.globalAlpha = .45 * a * Math.min(1, k / .3); cx.fillStyle = 'rgb(255,214,110)'; cx.fill(); cx.strokeStyle = 'rgb(255,250,225)'; cx.lineWidth = 2; cx.stroke();
    }
    else if(q.k === 'wedge'){
      cx.translate(q.x, q.y); cx.scale(q.dir, 1); const L = q.len * e, H2 = q.h * (.4 + .6 * e), g = cx.createLinearGradient(0, 0, L, 0);
      g.addColorStop(0, 'rgba(255,250,225,' + .5 * a + ')'); g.addColorStop(1, 'rgba(255,214,110,0)'); cx.fillStyle = g;
      cx.beginPath(); cx.moveTo(0, -5); cx.lineTo(L, -H2); cx.lineTo(L, H2); cx.lineTo(0, 5); cx.closePath(); cx.fill();
      cx.strokeStyle = 'rgba(255,255,255,' + .7 * a + ')'; cx.lineWidth = 1.6;
      for(let i = -2; i <= 2; i++){ cx.beginPath(); cx.moveTo(L * .08, i * 2); cx.lineTo(L * .95, i * H2 * .42); cx.stroke(); }
    }
    else if(q.k === 'shard'){
      cx.translate(q.x, q.y); cx.rotate(q.rot); cx.globalAlpha = Math.min(1, a * 1.6); cx.fillStyle = 'rgb(255,224,130)';
      cx.beginPath(); cx.moveTo(0, -q.s); cx.lineTo(q.s * .55, q.s * .7); cx.lineTo(-q.s * .55, q.s * .7); cx.closePath(); cx.fill(); cx.strokeStyle = 'rgb(255,255,255)'; cx.lineWidth = 1; cx.stroke();
    }
    else if(q.k === 'mote'){
      const s = q.size * (1 - k * .5); cx.fillStyle = 'rgba(' + q.col + ',' + .3 * a + ')'; cx.beginPath(); cx.arc(q.x, q.y, s * 2.3, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(255,255,255,' + .9 * a + ')'; cx.beginPath(); cx.arc(q.x, q.y, s * .7, 0, 7); cx.fill();
    }
    else if(q.k === 'dust'){ cx.globalCompositeOperation = 'source-over'; cx.fillStyle = 'rgba(225,215,185,' + .45 * a + ')'; cx.beginPath(); cx.arc(q.x, q.y, q.size * (.6 + k), 0, 7); cx.fill(); }
    cx.restore();
  }
  for(const f of G.f){   // Sacred Charge brace: a rune circle fills on the floor in front of his shield
    if(f.dead || !f.sc || !f.sc.d) continue;
    const S = f.sc, d = S.d, p = Math.min(1, S.t / d.windup), fade = S.t < d.windup ? 1 : Math.max(0, 1 - (S.t - d.windup) / .25);
    holySigil(f.x + S.dir * 34, f.y, 26 + 44 * p, S.t * 3, p, fade, .22);
  }
  cx.restore();
}
// ---- ULTIMATE HEAVEN'S VERDICT (Paladin) ----
// G.verdicts = [{src, x, y, t, d, hit}]. At t = d.delay the shield lands: every enemy inside d.radius px of (x, y) takes d.dmg (a big hit, blasted away from the center) and gets -d.armorDown armor for d.armorDur s.
// Enemies that left the area (or are spawn-protected) are not touched.
function verdictLand(V){
  const d = V.d, f = V.src, X = V.x, Y = V.y;
  G.shake = Math.max(G.shake, .5); G.hs = Math.max(G.hs || 0, .12);
  hfx({k:'flash', x:X, y:Y - 40, r:d.radius * 2.2, life:.4});                                          // white-gold flash
  hfx({k:'nova', x:X, y:Y - 2, r:d.radius * 1.3, flat:.2, life:.75, lw:10});                          // big shockwave on the floor
  hfx({k:'nova', x:X, y:Y - 2, r:d.radius * .75, flat:.2, life:.5, col:'255,255,255', lw:5});
  hfx({k:'ring', x:X, y:Y - 46, r:d.radius * .9, life:.45, rot:Math.random() * 6, n:14});             // round shockwave + spokes
  hfx({k:'beam', x:X, y:Y, w:d.radius * .5, h:720, life:.8});                                         // pillar of light
  hspikes(X, Y, 15, d.radius * 1.05, 90, 230, .8);                                                    // light blades out of the floor
  for(let i = 0; i < 16; i++){ const an = -Math.PI * (.08 + .84 * Math.random()), sp = 250 + Math.random() * 420; hfx({k:'shard', x:X, y:Y - 70, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, g:950, rot:Math.random() * 6, vr:(Math.random() - .5) * 20, s:6 + Math.random() * 9, life:.9 + Math.random() * .5}); }   // the shield bursts into golden shards
  for(let i = 0; i < 46; i++) hmote(X + (Math.random() - .5) * d.radius * 1.8, Y - Math.random() * 10, (Math.random() - .5) * 60, -80 - Math.random() * 240, .8 + Math.random() * .8, 2 + Math.random() * 2.5, null, -20);
  for(let i = 0; i < 12; i++) hfx({k:'dust', x:X + (Math.random() - .5) * d.radius * 1.6, y:Y - 3, vx:(Math.random() - .5) * 360, vy:-20 - Math.random() * 70, g:0, size:5 + Math.random() * 5, life:.6});
  for(const q of G.f){
    if(q === f || q.dead || q.team === f.team || q.inv > .4) continue;
    if(Math.hypot(q.x - X, (q.y - q.h / 2) - (Y - 10)) > d.radius) continue;            // escaped the impact area
    hurt(q, {c:f.c, A:skillA(d, {}), face:Math.sign(q.x - X) || -q.face, src:f});
    if(q.inv <= .5){ q.arAmt = d.armorDown; q.arE = d.armorDur; G.pops.push({x:q.x, y:q.y - q.h - 44, txt:'ARMOR BROKEN', life:1}); }   // (a KO respawn is not debuffed)
  }
}
function stepVerdicts(dt){
  if(!G.verdicts) return;
  for(const V of G.verdicts){ V.t += dt; if(!V.hit && V.t >= V.d.delay){ V.hit = true; verdictLand(V); } }
  G.verdicts = G.verdicts.filter(V => V.t < V.d.delay + .7);                              // kept a moment for the impact flash
}
// HEAVEN'S VERDICT shield (redesign): a colossal TOWER SHIELD of hard-edged gold plates, split down the middle into a lit half and a shaded half, with a bronze border, rivets and a plain sword engraved on it.
// No halo blur, no sparkle streaks: the telegraph is a shadow on the floor that grows as it falls, the rune circle, and a short clean after-image trail above it.
const vsPath = (W, H, s) => {   // tower shield: flat top with a small notch, straight sides, tapering to a point at the bottom
  const w = W * .5 * s, h = H * .5 * s;
  cx.beginPath(); cx.moveTo(-w, -h * .9); cx.lineTo(-w * .16, -h * .9); cx.lineTo(0, -h * 1.02); cx.lineTo(w * .16, -h * .9); cx.lineTo(w, -h * .9);
  cx.lineTo(w, h * .12); cx.lineTo(w * .62, h * .62); cx.lineTo(0, h * 1.08); cx.lineTo(-w * .62, h * .62); cx.lineTo(-w, h * .12); cx.closePath();
};
function drawVerdictShield(W, H, a){
  cx.globalAlpha = a; cx.lineJoin = 'round';
  vsPath(W, H, 1); cx.fillStyle = '#3d2a0c'; cx.fill();                                                  // bronze border
  cx.save(); vsPath(W, H, .93); cx.clip();                                                               // the plates: left half lit, right half shaded
  cx.fillStyle = '#f3d36a'; cx.fillRect(-W, -H, W, H * 2); cx.fillStyle = '#c4912a'; cx.fillRect(0, -H, W, H * 2);
  cx.fillStyle = '#ffe9a0'; cx.beginPath(); cx.moveTo(-W * .5, -H * .5); cx.lineTo(0, -H * .5); cx.lineTo(0, -H * .12); cx.lineTo(-W * .5, -H * .26); cx.closePath(); cx.fill();     // two flat highlights, like light on cut metal
  cx.fillStyle = '#a97a1e'; cx.beginPath(); cx.moveTo(W * .5, H * .12); cx.lineTo(0, H * .2); cx.lineTo(0, H * .7); cx.lineTo(W * .5, H * .2); cx.closePath(); cx.fill();
  cx.restore();
  vsPath(W, H, .76); cx.strokeStyle = '#6b4a0f'; cx.lineWidth = Math.max(2, W * .018); cx.stroke();          // inner frame line
  const sw = W * .07;                                                                                      // a plain sword, point down, engraved in the middle
  cx.fillStyle = '#4a3410'; cx.beginPath(); cx.moveTo(-sw, -H * .34); cx.lineTo(sw, -H * .34); cx.lineTo(sw, H * .34); cx.lineTo(0, H * .46); cx.lineTo(-sw, H * .34); cx.closePath(); cx.fill();
  cx.fillRect(-W * .24, -H * .22, W * .48, sw * 1.3); cx.beginPath(); cx.arc(0, -H * .38, sw * 1.35, 0, 7); cx.fill();
  cx.fillStyle = '#fff3c4'; cx.fillRect(-sw * .4, -H * .3, sw * .5, H * .6);                              // a thin bright line down the blade
  cx.fillStyle = '#4a3410'; for(const [rx, ry] of [[-.4, -.42], [.4, -.42], [-.4, .02], [.4, .02], [-.22, .36], [.22, .36]]){ cx.beginPath(); cx.arc(W * rx, H * ry, W * .02, 0, 7); cx.fill(); }   // rivets
  vsPath(W, H, 1); cx.strokeStyle = '#fff0b0'; cx.lineWidth = Math.max(2, W * .02); cx.stroke();           // clean bright outline
  cx.globalAlpha = 1;
}
function drawVerdicts(){
  (G.verdicts || []).forEach(V => {
    if(V.hit) return;                                                                     // the landing itself (flash, shockwaves, light blades, shield shards) is drawn by drawHfx
    const d = V.d, X = V.x, Y = V.y, k = Math.min(1, V.t / d.delay);
    holySigil(X, Y, d.radius, V.t * .9, k, Math.min(1, V.t / .25), .17);                  // floor: rotating rune circle that fills as the shield falls
    cx.save(); cx.fillStyle = 'rgba(10,6,0,' + (.1 + .3 * k * k) + ')'; cx.beginPath(); cx.ellipse(X, Y - 1, d.radius * (.35 + .65 * k), d.radius * (.35 + .65 * k) * .17, 0, 0, 7); cx.fill();   // its shadow grows on the floor
    cx.globalCompositeOperation = 'lighter';
    for(let i = 0; i < 8; i++){                                                           // pillars of light rise from the rim of the circle
      const an = V.t * .9 + i * Math.PI / 4, px = X + Math.cos(an) * d.radius * .97, py = Y - 2 + Math.sin(an) * d.radius * .97 * .17, hh = (30 + 150 * k) * (.75 + .25 * Math.sin(V.t * 9 + i * 2));
      const g = cx.createLinearGradient(0, py, 0, py - hh); g.addColorStop(0, 'rgba(255,224,130,' + (.12 + .5 * k) + ')'); g.addColorStop(1, 'rgba(255,224,130,0)'); cx.fillStyle = g; cx.fillRect(px - 3, py - hh, 6, hh);
    }
    cx.restore();
    const W = d.radius * 1.25, H = W * 1.45, e = k * k, cy = (Y - H * .52) - (1 - e) * d.height, tilt = (1 - e) * .28 * Math.sin(V.t * 2.2);   // the tip touches the floor at k = 1
    for(let i = 3; i >= 1; i--){ const ee = Math.max(0, e - i * .05), cyy = (Y - H * .52) - (1 - ee) * d.height; cx.save(); cx.translate(X, cyy); cx.rotate(tilt); drawVerdictShield(W, H, .1 * (4 - i) * Math.min(1, k * 3)); cx.restore(); }   // a short clean after-image trail
    cx.save(); cx.translate(X, cy); cx.rotate(tilt); drawVerdictShield(W, H, Math.min(1, .4 + .8 * k)); cx.restore();
  });
}
// ---- SKILL SACRED CHARGE (Paladin II) ----
// f.sc = {t, dir, d, target, hit}. Phase 1 (t < d.windup): braced, rooted, vibrating, can still turn. Phase 2: he runs forward at d.speed px/s until d.duration is over. The joystick only STEERS (left / right turns him), no jumping.
// The first enemy his shield touches takes d.dmg ONCE and is KNOCKED BACK away from him (d.kbx / d.kby / d.stunx, not carried), then the charge ends and he skids to a stop. If a WALL (side of a platform) is within d.wallDist px behind them
// they are slammed into it: d.wallDmg extra and a knockdown (d.wallStun s). Being hit (stunned) or caught cancels the charge. skills.js has all the numbers.
const wallAt = (b, x) => G.P.some(p => x + b.w / 2 > p.x && x - b.w / 2 < p.x + p.w && b.y > p.y + 2 && b.y - b.h < p.y + p.h);
function endSacredCharge(f){
  f.sc = null; f.atk = 0; f.atkCd = Math.min(f.atkCd, .25); f.A = f.base || f.K.basic;
}
function chargeRam(f, o, d, dir){   // the shield meets an enemy: ONE hit with a big knockback away from him (no carrying), then he skids to a stop
  const px = o.x - dir * o.w / 2, py = o.y - o.h * .55, wall = wallAt(o, o.x + dir * (d.wallDist || 90)) && !wallAt(o, o.x);   // wall close behind them = CRASH
  hurt(o, {c:f.c, A:f.A, face:dir, src:f});
  hfx({k:'flash', x:px, y:py, r:105, life:.2});
  hfx({k:'burst', x:px, y:py, r:72, life:.3, sp:hrays(12, .6, 1)});
  hfx({k:'wedge', x:px, y:py, dir, len:190, h:70, life:.32});
  hfx({k:'ring', x:px, y:py, r:84, life:.34, n:0});
  hfx({k:'nova', x:px, y:f.y - 2, r:130, flat:.22, life:.42});
  for(let i = 0; i < 16; i++) hmote(px, py + (Math.random() - .5) * 40, dir * (120 + Math.random() * 520), (Math.random() - .7) * 260, .4 + Math.random() * .3, 2 + Math.random() * 2, null, 300);
  for(let i = 0; i < 5; i++) hfx({k:'shard', x:px, y:py, vx:dir * (140 + Math.random() * 360), vy:-80 - Math.random() * 300, g:900, rot:Math.random() * 6, vr:(Math.random() - .5) * 18, s:4 + Math.random() * 5, life:.5 + Math.random() * .3});
  G.shake = Math.max(G.shake, .35); G.pops.push({x:o.x, y:o.y - o.h - 40, txt:'SHIELD RAM', life:.8});
  if(wall && o.hp > 0 && !o.dead && o.inv <= .3 && o.inv > 0){                                       // slammed against a wall: extra damage + knocked down
    hurt(o, {c:f.c, A:{...f.A, dmg:d.wallDmg, kbx:0, kby:.45, stunx:1, shake:3, hitstop:.12}, face:dir, src:f});
    o.vx = 0; o.kdT = 2.5; o.kdDur = d.wallStun;
    hfx({k:'burst', x:o.x + dir * o.w, y:py, r:90, life:.35, sp:hrays(14, .6, 1)}); G.shake = Math.max(G.shake, .32); G.pops.push({x:o.x, y:o.y - o.h - 58, txt:'CRASH', life:.8});
  }
  endSacredCharge(f); f.vx = dir * 170;
}
function atvEnd(f){ f.atv = null; if(f.A && f.A.skill === 'atv'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .15); } bloomFx(f.x, f.y - 14, '#e9d9a8', 14, 160); }
function atvStep(f, o, dt){
  const Z = f.atv, d = Z.d, dir = Z.dir;
  Z.t += dt; f.face = dir;
  if(f.dead || f.stun > 0 || f.frz > 0 || f.capturedBy != null || Z.t >= d.dur){ atvEnd(f); return; }   // time is up, or he was knocked off
  if(f.jq && !(f.rootT > 0)){   // BAIL OUT: JUMP leaves the quad at once (even after it has rolled off a ledge), and he keeps one more jump to get back
    atvEnd(f); f.jq = false; f.vy = -840; f.vx = dir * 120; f.gr = false; f.jumps = 1; f.bsLock = false; f.apex = f.btY = f.y; return;
  }
  f.vx = dir * d.speed * Math.min(1, .35 + Z.t * 4) * (f.slowT > 0 ? 1 - f.slowAmt : 1);
  const nx = f.x + f.vx * dt;
  if((wallAt(f, nx) && !wallAt(f, f.x)) || nx < 24 || nx > W - 24){ f.vx = 0; atvEnd(f); return; }   // a wall / the arena edge stops the quad
  Z.roll += f.vx * dt / 10;
  if(f.gr && Math.random() < dt * 50) G.parts.push({x:f.x - dir * 30, y:f.y - 3, vx:-dir * (60 + Math.random() * 120), vy:-Math.random() * 90, life:.35, col:'#e9d9a8'});
  foesOf(f).forEach(e => {                                                          // RUN OVER: each enemy once per ride, thrown the way he drives
    if(Z.hit.includes(e.idx) || e.inv > 0 || e.hp <= 0 || e.capturedBy != null) return;
    if(Math.abs(e.x - (f.x + dir * 12)) > 28 + e.w / 2 || e.y - e.h > f.y || e.y < f.y - 40) return;
    Z.hit.push(e.idx);
    hurt(e, {c:f.c, A:skillA(d, {hid:++HID, time:.3, cd:.3}), face:dir, src:f});
  });
}
function sacredChargeStep(f, o, dt){
  const S = f.sc, d = S.d, dm = f.in.r - f.in.l;
  S.t += dt;
  if(dm) S.dir = dm;                                                                                // steer (turn) with the joystick
  const dir = S.dir; f.face = dir;
  if(S.t < d.windup){                                                                               // BRACE: planted, shield up, light gathers into the shield
    f.vx = approach(f.vx, 0, 3000 * dt);
    S.fx = (S.fx || 0) - dt;
    if(S.fx <= 0){ S.fx = .03; const a = Math.random() * 6.2832, r = 42 + Math.random() * 30; hmote(f.x + dir * 22 + Math.cos(a) * r, f.y - 26 + Math.sin(a) * r * .8, -Math.cos(a) * r / .28, -Math.sin(a) * r * .8 / .28, .28, 2.4, null, 0); }
    return;
  }
  if(S.t >= d.windup + d.duration){ endSacredCharge(f); f.vx = dir * 90; return; }                  // time is up: he slows down
  f.vx = dir * d.speed * (f.slowT > 0 ? 1 - f.slowAmt : 1);
  const nx = f.x + f.vx * dt;
  S.fx = (S.fx || 0) - dt;
  if(S.fx <= 0){ S.fx = .045; hfx({k:'ghost', x:f.x, y:f.y, dir, life:.3}); }                       // golden shield afterimages
  if(Math.random() < dt * 70) hfx({k:'dust', x:f.x - dir * 14, y:f.y - 3, vx:-dir * (30 + Math.random() * 90), vy:-Math.random() * 60, g:0, size:3 + Math.random() * 3, life:.4});
  if(Math.random() < dt * 40) hmote(f.x - dir * (10 + Math.random() * 14), f.y - 6 - Math.random() * 40, -dir * (30 + Math.random() * 60), -20, .35, 2, null, -60);
  for(const q of foesOf(f)){                                                                        // first enemy the shield touches (any enemy, not only the nearest one)
    const dxs = (q.x - f.x) * dir;
    if(q.inv <= 0 && q.capturedBy == null && !q.slam && dxs > 0 && dxs <= (f.w + q.w) / 2 + d.reach + Math.abs(f.vx) * dt && f.y - f.h < q.y && f.y > q.y - q.h){ chargeRam(f, q, d, dir); return; }
  }
  if(wallAt(f, nx) && !wallAt(f, f.x)){ endSacredCharge(f); f.vx = 0; }                              // ran into a wall: the charge just stops
}
// ---- SKILL DIVINE IMPACT (Paladin I) ----
// divineImpact: the shockwave when the shield hits the ground. holyHit: the EMPOWERED SHIELD ATTACK. While f.holy is on (d.glow seconds), the first basic hit of his that connects
// WITH THE SHIELD (a combo step with shield:true in skills.js: the stomp and the power smash, NOT the kick, NOT a skill) deals bonus holy damage (d.bonus x the usual damage) and uses the glow up.
// Missing (or not touching anyone) does nothing: the glow only ends on that first shield hit or when the time runs out.
function divineImpact(f, o){
  const d = f.A.impact; f.impacted = true;
  const cxp = f.x, cyp = f.y - f.h / 2;
  if(o.inv <= 0 && Math.hypot(o.x - cxp, (o.y - o.h / 2) - cyp) <= d.radius){
    hurt(o, {c:f.c, A:f.A, face:Math.sign(o.x - f.x) || f.face, src:f});                          // damage (small knockback, see skills.js)
    o.slowAmt = o.slowT > 0 ? Math.max(o.slowAmt, d.slow) : d.slow; o.slowT = Math.max(o.slowT || 0, d.slowDur); o.slowHolyT = G.t + d.slowDur;   // slow
  }
  G.shake = Math.max(G.shake, .3); G.hs = Math.max(G.hs || 0, .08);
  hfx({k:'flash', x:cxp, y:f.y - 20, r:d.radius * 1.6, life:.25});
  hfx({k:'nova', x:cxp, y:f.y - 2, r:d.radius * 1.15, flat:.22, life:.5, lw:8});
  hfx({k:'nova', x:cxp, y:f.y - 2, r:d.radius * .6, flat:.22, life:.32, col:'255,255,255', lw:4});
  hfx({k:'sigil', x:cxp, y:f.y, r:d.radius, flat:.2, life:1.1, rot:Math.random() * 6});               // rune circle lingers on the floor
  hspikes(cxp, f.y, 9, d.radius, 40, 110, .55);
  for(let i = 0; i < 22; i++) hmote(cxp + (Math.random() - .5) * d.radius * 1.6, f.y - Math.random() * 8, (Math.random() - .5) * 50, -60 - Math.random() * 170, .6 + Math.random() * .6, 2 + Math.random() * 2, null, -20);
  for(let i = 0; i < 8; i++) hfx({k:'dust', x:cxp + (Math.random() - .5) * d.radius, y:f.y - 3, vx:(Math.random() - .5) * 300, vy:-Math.random() * 60, g:0, size:4 + Math.random() * 4, life:.5});
  G.pops.push({x:f.x, y:f.y - f.h - 22, txt:'DIVINE IMPACT', life:.9});
  f.holy = {t:d.glow, d};                                                                         // the shield starts to glow
}
function holyHit(src, o, A){
  const H = src.holy; if(!H || H.t <= 0 || !A.shield || A.skill) return;                          // only a shield hit of his basic combo consumes it
  src.holy = null;                                                                                // used up: the glow is gone
  let dmg = (10 + src.c.hp / 40) * 2.2 * (1 - armOf(o) / 50) * H.d.bonus;
  if(o.bar > 0){ const ab = Math.min(o.bar, dmg); o.bar -= ab; dmg -= ab; }
  o.hp -= dmg;
  G.pops.push({x:o.x + (Math.random() - .5) * 16, y:o.y - o.h - 22, txt:Math.round(dmg), life:.8});
  G.pops.push({x:o.x, y:o.y - o.h - 40, txt:'HOLY SMITE', life:.8});
  G.rings.push({x:o.x, y:o.y - o.h / 2, life:.3});
  for(let i = 0; i < 16; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:(Math.random() - .5) * 460, vy:(Math.random() - .8) * 380, life:.5, col:i % 2 ? '#ffe08a' : '#ffffff'});
}
// PASSIVES. skills.js passive:{kind, ...}. No kind = 'skillHits' (Titan: Pain Is Fuel). kind 'marks' = Fresh Meat (below).
function onLanded(src, o, A){
  if(src.goo && !A.skill && !A.hid && o !== src) gooTransfer(src, o);   // Bear: a real basic punch lands = the goo jumps onto the enemy (cooldown starts)
  if(src.holy) holyHit(src, o, A);                    // Divine Impact: the first shield hit uses up the holy glow
  if(A.echo && !A.isEcho && o !== src && o.team !== src.team) echoQueue(src, o, A);   // Errata: every combo hit is repeated a moment later
  if(A.hitFx && o !== src && o.team !== src.team) errHitFx(src, o, A);                 // Errata: the Null Edge juice (slash arc, glitch tear, scar, sparks)
  const P = src.K.passive; if(!P) return;
  if(!P.kind || P.kind === 'skillHits'){ if(A.skill) painIsFuel(src); }
  else if(P.kind === 'hunger') hungerHit(src, o, A, P);
  else if(P.kind === 'retribution') retributionHit(src, o, A, P);
  else if(P.kind === 'frost') frostHit(src, o, A, P);
  else if(P.kind === 'wind') windHit(src, o, A, P);                       // WIND'S GUIDANCE (Alaric): every landed attack = +1 Wind charge
  else if(P.kind === 'lag'){ if(o !== src && o.team !== src.team) lagApply(o, P, A.lagN == null ? 1 : A.lagN); }   // LAG (Errata): every landed hit stacks lag on that enemy
  else if(P.kind === 'static') staticHit(src, o, A, P);                   // STATIC CHARGE (Fulminar)
  else if(P.kind === 'heat') foundryHeat(src, P.deal);                    // FORGED IN FIRE (Foundry): every hit he lands heats him
  else if(P.kind === 'momentum') momentumHit(src, A, P);                 // THE SHOW MUST GO ON: every landed hit fills the Momentum gauge                  // ABSOLUTE ZERO: +1 Frost stack, or the READY freeze
  else if(P.kind === 'paint'){                       // STICKY SITUATION (Miette): a landed BASIC hit = +1 Paint Stack on that enemy; any hit refreshes the decay timer of the stacks it already has
    if(!A.skill) paintApply(o, P); else if(o.paint) o.paint.tm = P.decay;
  }
  else if(P.kind === 'primary') primaryHit(src, o, A, P);                   // PRIMARY COLORS (Miette): the next landed hit uses the color on her brush
  else if(P.kind === 'marks'){                       // FRESH MEAT: every landed hit (basic or skill) = 1 Meat Mark on that enemy. At `marks` marks they are Wounded: bleed `dps` x their max HP per second for `dur` s
    o.mk = (o.mk || 0) + 1;
    if(o.mk >= P.marks){ o.mk = 0; if(typeof o.bl !== 'object' || o.bl === null) o.bl = P.dur; o.blDps = o.max * P.dps; o.blSrc = src.idx; }   // already bleeding = the bleed time is refreshed
  }
}
function bleedTick(f, dt){
  f.bl -= dt; f.bt -= dt;
  const d = f.blDps * dt; f.hp -= d; comboHit(G.f[f.blSrc], f, true); f.blAcc = (f.blAcc || 0) + d;
  if(Math.random() < dt * 14) G.parts.push({x:f.x + (Math.random() - .5) * 14, y:f.y - f.h * .6, vx:0, vy:40, life:.4, col:'#b3202a'});
  if(f.bt <= 0){ f.bt = .5; if(f.blAcc >= 1) G.pops.push({x:f.x, y:f.y - f.h - 6, txt:Math.round(f.blAcc), life:.6}); f.blAcc = 0; }   // bleed damage numbers, twice a second
  if(f.hp <= 0) ko(f);
}
// PASSIVE Pain Is Fuel (skills.js passive:{hits, speed, barrier, dur}): every `hits` landed skills = +speed move speed and a barrier of `barrier` x max HP for `dur` seconds.
// Another activation refreshes the time and refills the barrier to full (it never stacks).
function painIsFuel(f){
  const P = f.K.passive; if(!P) return;
  if(++f.pn < P.hits) return;
  f.pn = 0; f.pt = P.dur; f.bar = f.max * P.barrier;
  G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25});
}

// ---- PROJECTILES (generic, any character can use them) ----
// A hit in skills.js with shot:{p, hand, r, speed, life} fires one sphere when the swing reaches progress p.
//   hand: 'N' near hand, 'F' far hand, 'B' both hands (spawns between them). r = radius px, speed = px/s, life = seconds before it fades.
// The sphere uses that hit's dmg / kbx / kby / stunx like a melee hit. Set hitFrom:0, hitTo:0 on a shooting hit so there is no melee box.
// art.js can draw it with shot(cx, s, t) (s = {x, y, r, vx, age, kind}). art.js front() may set f.handW = {N:{x,y}, F:{x,y}} (world coords) so the sphere leaves the real hand.
//   Charged sphere: skills.js chargeShot:{p, hand, rMin, rMax, speed, life, dmg, dmgGrow, kbx, kby, stunx, shake, hitstop} + chargeP / chargeMin / chargeMax (same hold-ATK charge as punches).
//   Released after holding: radius = rMin..rMax and damage = dmg x (1 + dmgGrow x charge level), the knockback numbers are used as written.
// ---- passive BULLET CHAMBER (Caliber) ----
// skills.js passive:{kind:'chamber', max, reload, critMult, critSnipe, critKb}. Every bullet that leaves a gun uses 1 of `max` bullets (a miss still counts).
// The LAST bullet of the magazine (the 5th) is ALWAYS critical: damage x critMult, more knockback. (The Deadeye Sniper shot never uses the magazine, see sniperStep.) It does not matter if the first 4 hit or missed.
// After the last bullet he reloads by himself for `reload` s: he can move, but he cannot start any attack. When it ends the magazine is full again (f.mag = bullets fired, f.rl = reload time left).
function chamberFire(f, P, big){   // returns the damage/knockback changes if this bullet is the critical one, else null
  f.mag++;
  if(f.mag < P.max) return null;
  f.rl = P.reload;                                   // last bullet: reload starts right now
  for(let i = 0; i < 3; i++) CFX.casing(f.x + f.face * 10, f.y - 22, -f.face * CFX.rnd(20, 120), CFX.rnd(-200, -80), '#6d777e');   // the empty magazine drops
  return {mult:P.critMult, kb:P.critKb};
}
function chamberStep(f, dt){
  if(f.rl <= 0) return;
  f.rl -= dt;
  if(f.rl <= 0){ f.rl = 0; f.mag = 0; CFX.flash(f.x + f.face * 16, f.y - 30, 14, .14); CFX.ring(f.x + f.face * 16, f.y - 30, 22, 4, .25, '#ffd77a', 2); G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25}); G.pops.push({x:f.x, y:f.y - f.h - 16, txt:'RELOADED', life:.7}); }
}
// ---- RANGED HEROES: AIMED BASIC ATTACK. Settings live in RANGED_AIM (controller.js, top). ----
// Ctl.bAim (touch drag on ATK / PC mouse / W A S D) -> I.bAim (world direction, also sent online) -> f.in.bAim -> aimBasicStep() -> f.bA (the aim) + f.A.aimX / aimY / aimEl / aimOn -> shoot() + art.js.
// f.A.aimEl = elevation in radians (+ = up, 0 = level) - the same name the skills already use; art.js / body.js raise the arms with it. f.A.aimOn is false for a plain tap (the old pose and shot stay exactly as they were).
function rangedInfo(f){   // {aim: has a projectile basic step, auto: EVERY step is a projectile and there is no charge (autofire is for these)}. Melee heroes: aim false = nothing in this file touches them.
  const K = f.K; if(!K || !K.basic) return {aim:false, auto:false};
  if(K._ra) return K._ra;
  const b = K.basic, steps = b.combo && b.combo.length ? b.combo : [b], has = st => !!(st.shot || b.shot);
  K._ra = {aim:steps.some(has) || !!b.chargeShot, auto:steps.every(has) && !b.chargeP && !b.chargeShot};
  return K._ra;
}
let AIMFR = 0;   // frame counter (one tick per update) so per-frame counters below are counted once per frame
function ctlAimSync(){
  AIMFR++;   // tells controller.js which hero I am (aimed basics only exist for ranged heroes) and works out Ctl.bAim for this frame
  const f = G && G.f ? G.f[G.me] : null, ra = f && !f.dead ? rangedInfo(f) : null;
  Ctl.aimBasic = !!(ra && ra.aim); Ctl.holdAfter = f && f.K && f.K.hold && f.K.hold.after != null ? f.K.hold.after : Infinity;
  if(typeof basicAimTick === 'function') basicAimTick();
}
function aimBasicStep(f, o, dt){   // every frame, before the shot can leave: keeps f.bA / f.A.aim* up to date while a projectile basic swing is winding up
  const ra = rangedInfo(f), A = f.A;
  if(!ra.aim){ return; }
  if(f._pTt !== AIMFR){ f._pTt = AIMFR; if(!f.in.held || !f.pl) f.pT = 0; else f.pT = (f.pT || 0) + dt; }   // pT = how long this ATK press has lasted (firstShotDelay); counted once per frame
  if(f.pl && f.in.held && f.pT <= dt * 1.5 && !f.in.dragB) f.bA = null;   // a new press starts: forget the last aim
  if(!(f.atk > 0) || !A || A.skill || f.fired || !(A.shot || A.chargeShot)) return;   // only a projectile basic swing that has not fired yet (after the shot the pose stays put)
  let t = null;                                                       // target aim (unit vector) or null = straight ahead
  if(f.pl){ const v = f.in.bAim; if(v && f.in.dragB){ const m = Math.hypot(v.x, v.y) || 1; t = {x:v.x / m, y:v.y / m}; } }
  else if(o && !o.dead){                                   // BOT: same code path, it aims at its enemy's chest from the hand
    const h = (f.handW && f.handW.N) || {x:f.x + f.face * 22, y:f.y - 32}, dx = o.x - h.x, dy = (o.y - o.h * .55) - h.y, m = Math.hypot(dx, dy);
    if(m > 30) t = {x:dx / m, y:dy / m};
  }
  if(!t && f.pl && f.bA && !f.in.held) t = f.bA;                      // you let go (flick / quick drag, or a charged shot that leaves after the release): the shot still flies along the last aim
  if(!t){ f.bA = null; A.aimOn = false; A.aimX = f.face; A.aimY = 0; A.aimEl = 0; return; }
  const ts = RANGED_AIM.turnSpeed;
  if(ts > 0 && f.bA){                                                // optional: the bow turns toward the new aim at turnSpeed rad/s
    const a0 = Math.atan2(f.bA.y, f.bA.x); let da = Math.atan2(t.y, t.x) - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
    const a1 = a0 + Math.max(-ts * dt, Math.min(ts * dt, da)); t = {x:Math.cos(a1), y:Math.sin(a1)};
  }
  f.bA = t;
  if(Math.abs(t.x) > .3 && Math.sign(t.x) !== f.face){                // aim left / right = turn that way; nearly straight up / down = keep the facing
    f.face = Math.sign(t.x);
    if(f.handW) for(const k in f.handW){ const q = f.handW[k]; if(q && q.x != null) f.handW[k] = {...q, x:2 * f.x - q.x}; }   // he turned this very frame: the hands drawn last frame are on the other side, mirror them so the shot leaves the right hand
  }
  A.aimOn = true; A.aimX = t.x; A.aimY = t.y; A.aimEl = Math.atan2(-t.y, Math.max(Math.abs(t.x), .001));
}
function shotAim(f, x, y){   // the unit vector a projectile leaves along: the aim stored on this attack, else straight ahead (old behaviour)
  const A = f.A;
  if(A && A.aimOn && A.aimX != null){ const m = Math.hypot(A.aimX, A.aimY) || 1; return {x:A.aimX / m, y:A.aimY / m}; }
  return {x:f.face, y:0};
}
function shoot(f, sh){
  sh = sh || f.A.shot;
  const CH = f.K.passive && f.K.passive.kind === 'chamber' ? f.K.passive : null;
  if(CH && f.rl > 0) return;                         // reloading: no bullet leaves the gun
  const d = f.face, hw = f.handW, big = !!f.A.chargeShot && sh === f.A.chargeShot;
  let r = sh.r, A = f.A;
  if(big){ const cl = f.A.cl || 0; r = sh.rMin + (sh.rMax - sh.rMin) * cl;
    A = {...f.A, dmg:sh.dmg * (1 + (sh.dmgGrow || 0) * cl), kbx:sh.kbx, kby:sh.kby, stunx:sh.stunx, shake:sh.shake, hitstop:sh.hitstop};
    if(sh.slow){ A.slowAmt = sh.slow; A.slowDur = (sh.slowMin || 1) + ((sh.slowMax || 3) - (sh.slowMin || 1)) * cl; }   // slow strength / time grow with the charge
    if(sh.explode) A.expl = r * sh.explode; }
  const crit = CH ? chamberFire(f, CH, big) : null;   // Bullet Chamber: is this the 5th (critical) bullet?
  const WI = windTake(f);                            // Wind's Guidance (Alaric): FULL charges = this arrow is EMPOWERED (faster, harder, gust on impact) and the charges are used up
  if(crit) A = {...A, dmg:A.dmg * crit.mult, kbx:(A.kbx ?? 1) * crit.kb, shake:(A.shake || 1) + 2, hitstop:Math.max(A.hitstop || 0, .09), crit:true};
  if(WI) A = {...A, dmg:A.dmg * WI.dmg, kbx:(A.kbx ?? 1) * WI.kb, shake:(A.shake || 1) + .8, wind:true};
  A = {...A, hid:++HID, sw:f._sw};   // this sphere = one attack (sw = the swing that fired it, for the hit-confirm cancel) (Abyssal Hunger: one fragment, Divine Retribution: one charge)
  let x = f.x + d * 22, y = f.y - 32;
  if(hw){ const pts = sh.hand === 'B' ? [hw.N, hw.F] : [sh.hand === 'F' ? hw.F : hw.N]; x = pts.reduce((a, q) => a + q.x, 0) / pts.length; y = pts.reduce((a, q) => a + q.y, 0) / pts.length; }
  const AV = shotAim(f, x, y), base = Math.atan2(AV.y, AV.x), sd = Math.abs(AV.x) > .3 ? Math.sign(AV.x) : d;   // AV = the unit aim vector (straight ahead when nothing is aimed); base = its angle
  (sh.fan || [0]).forEach((deg, fi) => {   // skills.js shot.fan = [angles in degrees]: one projectile per angle (Vaelion's feathers), each its own attack (the fan is spread around the aim)
    const an = base + sd * deg * Math.PI / 180, ca = Math.cos(an), sa = Math.sin(an);
    (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A:fi ? {...A, hid:++HID} : A, x, y, vx:sh.speed * ca * (WI ? WI.speed : 1), vy:sh.speed * sa * (WI ? WI.speed : 1), r:WI ? r * 1.25 : r, life:(sh.life || 1.6) / (WI ? WI.speed * .8 : 1), age:0, kind:big ? 3 : (f.A.step || 0), cl:big ? (f.A.cl || 0) : 0, crit:!!crit, wind:!!WI, aimed:A.aimOn ? 1 : 0, w:sh.wasp ? {a:an, spd:sh.speed, turn:sh.wasp.turn, amp:sh.wasp.amp, freq:sh.wasp.freq, hold:sh.wasp.hold, ph:fi * Math.PI + Math.random() * .6, tg:waspTarget(f.team, x, y, AV.x, AV.y), tr:[]} : null});   // aimed = this shot was aimed (art.js tiltShot draws it along its flight direction)
  });
  if(CH){ CFX.muzzle(x, y, sd, crit || f.A.step === 3 ? 1 : 0); if(f.A.step === 3) CFX.ring(f.x - d * 6, f.y, 5, 46, .3, '#d8c9a0', 2, .25); if(crit){ CFX.flash(x, y, 28, .16, '255,90,60'); CFX.ring(x, y, 4, 44, .3, '#ff6a4a', 3); } }   // Caliber: muzzle flash + ejected brass (red burst on the 5th bullet)
  if(crit){ G.rings.push({x, y, life:.2}); for(let i = 0; i < 8; i++) G.parts.push({x, y, vx:AV.x * (120 + Math.random() * 300), vy:AV.y * (120 + Math.random() * 300) + (Math.random() - .5) * 160, life:.3, col:i % 2 ? '#ff4a2e' : '#ffd27a'}); }   // red muzzle flash
}
function updateShots(dt){
  if(!G.sh) return;
  G.sh.forEach(s => {
    s.age += dt; s.life -= dt;
    if(fwShotBlocked(s)){ s.life = 0; return; }
    if(s.kind === 'lorb' || s.kind === 'lheal'){ lifeOrbStep(s, dt); return; }
    if(s.kind === 'psplash'){ splashShotStep(s, dt); return; }       // Miette's Paint Splash glob + drops have their own flight (and never stop on enemies, except the glob)
    if(s.w) waspStep(s, dt);
    if(s.home) gtHome(s, dt);                                        // Golden Tempest feathers turn toward their target (and every one of them lands: see the inv line below)
    { const tr = Characters.artOf(s.id).shotTrail; if(tr) tr(s, dt, G); }   // art.js shotTrail(s, dt, G) = smoke / sparks behind a flying shot (looks only)
    const n = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy || 0) * dt / 14)), h = dt / n;   // fast bullets (the sniper shot) move in small steps so they cannot jump over a fighter
    for(let k = 0; k < n; k++){
      if(s.g) s.vy = (s.vy || 0) + s.g * h;                           // lobbed shell: gravity bends its path into the arc
      const py = s.y; s.x += s.vx * h; s.y += (s.vy || 0) * h;
      if(s.ric){ ricoStep(s, h); continue; }                             // Ricochet: bounces between enemies and off walls
      if(s.pierce){ (s.shk ? shacklePierce : galePierce)(s); continue; }                          // Gale Piercer: goes THROUGH walls and every enemy on its line (never stops until its range is used up)
      if(G.P.some(q => q.type === 'solid' && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h)){   // a SOLID platform (pillar) stops every shot: it bursts on the wall
        if(s.blast) bombBlast(s); else { if(s.kind === 'code') codeDie(s); s.life = 0; CFX.impact(s.x, s.y, -Math.sign(s.vx || 1), 0); }
        break;
      }
      const hr = s.r + (s.A.expl || 0) * .5;                            // an exploding orb goes off a little before it touches
      const o = G.f.find(q => q.team !== s.team && !q.dead && q.inv <= 0 && q.capturedBy == null && s.x + hr > q.x - q.w / 2 && s.x - hr < q.x + q.w / 2 && s.y + hr > q.y - q.h && s.y - hr < q.y);
      if(!o && G.skeletons){ const mk = G.skeletons.find(m => m.team !== s.team && m.hp > 0 && m.riseT <= 0 && Math.abs(s.x - m.x) < m.w / 2 + hr && s.y > m.y - m.h - hr && s.y < m.y + hr);   // the summoned undead can be shot too
        if(mk){ const sr = G.f[s.idx]; damageSkeleton(mk, (10 + (sr ? sr.c.hp : 180) / 40) * 2 * (s.A.dmg || 1), Math.sign(s.vx) || 1); s.life = 0; break; } }
      if(!o && s.kind === 'code' && codeGround(s, py)) break;   // first enemy it touches
      if(s.blast){                                                    // Explosive Shot: goes off the instant it touches an enemy or a platform top (no fuse)
        if(o){ bombBlast(s); break; }
        if(s.vy > 0){ const p = G.P.find(q => s.x > q.x && s.x < q.x + q.w && py <= q.y && s.y >= q.y); if(p){ s.y = p.y; bombBlast(s); break; } }
        continue;
      }
      if(!o) continue;
      if(s.kind === 'code') codeDie(s);
      s.life = 0;
      { const sx = Characters.artOf(s.id).shotHit; if(sx) sx(s, o, G); }   // art.js shotHit(s, o, G) = the character's own burst where the arrow / bullet lands
      if(s.A.crit) G.pops.push({x:o.x, y:o.y - o.h - 24, txt:'CRITICAL!', life:.9});
      let hA = s.A;
      if(hA.snipe && hA.head && s.y < o.y - o.h * .72){ hA = {...hA, dmg:hA.dmg * hA.head}; CFX.impact(s.x, s.y, Math.sign(s.vx) || 1, 2, '#fff3cc'); CFX.star(s.x, s.y, 44, .22, '#fff3cc', 4, 0); CFX.ring(s.x, s.y, 4, 60, .3, '#ffd77a', 3); G.pops.push({x:o.x, y:o.y - o.h - 40, txt:'HEADSHOT!', life:1}); }   // DEADEYE: a hit in the upper part of the body = headshot (dmg x head)
      else if(s.A.snipe) G.pops.push({x:o.x, y:o.y - o.h - 24, txt:s.A.popTxt || 'DEADEYE!', life:.9});
      hurt(o, {c:s.c, A:hA, face:Math.abs(s.vx) > 30 ? Math.sign(s.vx) : (Math.sign(o.x - s.x) || 1), src:G.f[s.idx]});
      if(s.A.wind) windBurst(s, o, false);                              // Wind's Guidance: the EMPOWERED arrow bursts in a small gust where it lands
      if(s.A.silence && o.hp > 0) accessHit(o, s);                      // Errata II: denied access
      if((s.home || s.w) && o.hp > 0) o.inv = 0;                             // Golden Tempest: a volley arrives within a fraction of a second, so each feather lands (no 0.15 s hit-immunity between them)
      if(s.A.freeze && !o.dead && o.hp > 0){ freezeFx(o, s.A.freeze); if(s.A.shatter){ iceBurst(s.x, s.y, 22, 20, 380); G.waves.push({x:s.x, y:s.y, r:s.A.shatter, life:.25, max:.25, col:'#bfe8ff', fill:'#5fb4f0'}); } }   // ICE PROJECTILE: shatters on the enemy and freezes them
      if(s.A.slowDur){ o.slowAmt = o.slowT > 0 ? Math.max(o.slowAmt, s.A.slowAmt) : s.A.slowAmt; o.slowT = Math.max(o.slowT || 0, s.A.slowDur); o.slowVoidT = G.t + s.A.slowDur; }   // slow
      if(s.A.expl){ const er = s.A.expl; G.waves.push({x:s.x, y:s.y, r:er * 2.2 + 14, life:.28, max:.28, col:'#8f6bff', fill:'#3a1a8c'}); for(let i = 0; i < 8 + er * .5; i++) G.parts.push({x:s.x, y:s.y, vx:(Math.random() - .5) * 460, vy:(Math.random() - .5) * 460, life:.45, col:i % 2 ? '#8f6bff' : '#0a0614'}); }   // explosion
      break;
    }
    if(s.x < -300 || s.x > W + 300 || s.y < -500 || s.y > H + 400) s.life = 0;
  });
  G.sh = G.sh.filter(s => s.life > 0);
}
function holdVictim(f, S, o){   // the victim is wrapped, dragged in front of him (swinging up and over), then held upside down at his chest
  const k = Math.max(0, Math.min(1, (S.t - S.deploy) / S.pull)), e = k * k * (3 - 2 * k);   // 0 = still where he was caught, 1 = held in front of him
  const hx = Math.max(24, Math.min(W - 24, f.x + f.face * S.hold)), hy = f.y - 36 + o.h / 2;
  o.x = S.ox + (hx - S.ox) * e + Math.sin(G.t * 80) * S.kick * 18;
  o.y = S.oy + (hy - S.oy) * e - Math.sin(k * Math.PI) * 26;
  o.capRot = Math.PI * e; o.gr = false;
  o.vx = o.vy = 0; o.atk = 0; o.stun = 0; o.rush = null; o.hk = null; o.skq = null;
}
// SLAUGHTERHOUSE chains: THREE chains leave him (sx forward / sy up from his feet), bite into the victim (ky = height on the body, 0 feet .. 1 head; ax = sideways) and fly out on curves (arc = how wide the bow is).
// They are real ropes (ropeStep): loose and whipping while the hooks fly, hauled TAUT while the victim is dragged in, then they hum tight and rattle on every chop. At the end they snap and fall.
const SL_CH = [{sx:16, sy:-36, ky:.74, ax:-5, arc:38}, {sx:-4, sy:-50, ky:.5, ax:5, arc:-34}, {sx:8, sy:-22, ky:.24, ax:-3, arc:26}];
function slChains(f, S, dt){
  const o = S.target; if(!o || !S.chains) return;
  const th = o.capRot || 0, kp = clampN((S.t - S.deploy) / S.pull, 0, 1), cy = o.y - o.h / 2;
  S.chains.forEach((c, i) => {
    const A = {x:f.x + f.face * c.sx, y:f.y + c.sy}, off = (c.ky - .5) * o.h;      // the bite point follows the body as it is swung upside down
    const V = {x:o.x + c.ax - f.face * off * Math.sin(th) + (S.kick > 0 ? (Math.random() - .5) * 5 : 0), y:cy - off * Math.cos(th)};
    const u = clampN((S.t - i * .05) / Math.max(.06, S.deploy - .1), 0, 1);
    let H = V;
    if(u < 1){   // the hook end flies out on a curve
      const e = 1 - (1 - u) * (1 - u), dx = V.x - A.x, dy = V.y - A.y, L = Math.hypot(dx, dy) || 1, bow = Math.sin(u * Math.PI) * c.arc;
      H = {x:A.x + dx * e - dy / L * bow, y:A.y + dy * e + dx / L * bow};
    }else if(!c.landed){ c.landed = true; c.lt = S.t; G.rings.push({x:V.x, y:V.y, life:.22}); sparkAt(V.x, V.y, 12, 460, ['#e8ecf0', '#b3202a']); G.shake = Math.max(G.shake, .12); }
    c.ha = Math.atan2(H.y - (c.hy == null ? A.y : c.hy), H.x - (c.hx == null ? A.x : c.hx)); c.hx = H.x; c.hy = H.y; c.u = u;
    const dist = Math.hypot(V.x - A.x, V.y - A.y), slack = u < 1 ? 1.45 : 1.02 + .45 * (1 - kp) * (1 - kp);   // loose while flying, taut once the haul ends
    const seg = (dist * slack + (u < 1 ? 36 : 22 * (1 - kp))) / (c.rope.length - 1);
    if(S.kick > .15) c.rope.forEach((q, k) => { if(k && k < c.rope.length - 1){ q.x += (Math.random() - .5) * 7; q.y += (Math.random() - .5) * 7; } });   // every chop rattles the chains
    if(kp > 0 && kp < 1 && Math.random() < dt * 30) G.parts.push({x:H.x + (A.x - H.x) * Math.random(), y:H.y + (A.y - H.y) * Math.random(), vx:(Math.random() - .5) * 120, vy:-40 - Math.random() * 60, life:.2, col:'#e8ecf0'});   // straining chain: sparks
    ropeStep(c.rope, dt, A, H, Math.max(ROPE_SEG * .4, seg), 800, .97);
  });
}
function slaughterHit(f, o, h){   // one chop / bite beat: damage, no knockback, blood
  const S = f.slaughter, x = o.x, y = o.y - o.h / 2;
  S.kick = .18;
  hurt(o, {c:f.c, A:{...f.A, dmg:h.dmg, kbx:0, kby:0, stunx:1, bleedBonus:0, shake:h.shake || 1.2, hitstop:h.hitstop || .05}, face:f.face, src:f});
  for(let i = 0; i < 10; i++) G.parts.push({x, y, vx:(Math.random() - .5) * 360, vy:(Math.random() - .9) * 320, life:.5, col:'#b3202a'});
}
function stepSlaughterhouse(f, dt){
  const S = f.slaughter; if(!S) return false;
  S.t += dt; S.kick = Math.max(0, S.kick - dt);
  const total = S.deploy + S.duration;
  f.atk = Math.max(0, total - S.t);                      // drives the dedicated ragdoll pose (art.js) for the whole animation
  f.vx = f.vy = 0; f.in.l = f.in.r = 0; f.gr = true;     // planted the whole time
  const o = S.target;
  if(o){
    holdVictim(f, S, o);
    slChains(f, S, dt);
    if(S.t > S.deploy + S.pull && Math.random() < dt * 20) G.parts.push({x:o.x + (Math.random() - .5) * 16, y:o.y - o.h / 2, vx:(Math.random() - .5) * 60, vy:-30, life:.5, col:'#8f1620'});
    while(S.hits.length && S.t / total >= S.hits[0].p){
      slaughterHit(f, o, S.hits.shift());
      if(f.slaughter !== S) return true;                 // the hit KO'd them: the cast was already cleaned up
    }
  }
  if(S.t >= total){
    if(o){
      o.capturedBy = null; o.capRot = 0; o.inv = .45; o.vx = f.face * 90; o.vy = -90;
      const before = f.hp; f.hp = Math.min(f.max, f.hp + f.max * S.heal);
      const healed = Math.round(f.hp - before);
      if(healed > 0) G.pops.push({x:f.x, y:f.y - f.h - 18, txt:'+' + healed, life:1});
      G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25});
      (S.chains || []).forEach(c => { dropChain(c.rope, .9); sparkAt(c.hx, c.hy, 8, 380, ['#e8ecf0', '#b3202a']); });   // the chains snap and fall
    }
    f.slaughter = null; f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .25);
  }
  return true;
}
// ---- AEGIS STANCE (Paladin held key): hold ATK = he plants the shield in the ground. hold:{kind:'aegis', after, setup} in skills.js ----
// Setup (d.setup s): rooted, cannot turn or jump, NOT protected. Then f.aegis.on = true: every blow that comes from the FRONT is blocked in hurt() (blockHit). Blocking only: no reflect, no counter.
// It lasts while ATK stays held. Let go / hit during the setup / lost the floor / another skill = the stance ends.
function aegisEnd(f){
  f.aegis = null;
  if(f.A && f.A.skill === 'aegis'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .3); }
}
function aegisStep(f, dt){
  const d = f.K.hold;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  const S = f.aegis;
  if(S){
    if(!f.in.held || f.stun > 0 || f.capturedBy != null || f.onsl || f.slaughter || !f.gr || !f.A || f.A.skill !== 'aegis'){ aegisEnd(f); return; }
    S.t += dt;
    if(!S.on && S.t >= d.setup){                                                   // fully planted: the block is live
      S.on = true; S.hitT = -9;
      G.rings.push({x:f.x + f.face * 22, y:f.y - 24, life:.35}); G.shake = Math.max(G.shake, .12);
      for(let i = 0; i < 14; i++) G.parts.push({x:f.x + f.face * 22 + (Math.random() - .5) * 20, y:f.y - Math.random() * 6, vx:(Math.random() - .5) * 300, vy:-Math.random() * 220, life:.45, col:i % 2 ? '#ffe08a' : '#e6dcc0'});
    }
    if(S.on) f.atk = f.A.time - d.setup;                                            // hold the planted pose
    f.atkCd = Math.max(f.atkCd, .2);
    return;
  }
  if(f.in.held && f.heldT >= d.after && f.gr && f.stun <= 0 && !f.slaughter && !f.hk && !f.rush && !f.sc && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:d.setup + .4, root:true, noSlash:true, step:-1, setup:d.setup}));
    f.aegis = {t:0, on:false, hitT:-9, popT:-9}; f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0; f.vx = 0;
  }
}
function blockHit(o, f){
  const S = o.aegis; S.hitT = G.t;
  const x = o.x + o.face * (o.w / 2 + 18), y = o.y - o.h * .55;
  G.shake = Math.max(G.shake, .06);
  hfx({k:'burst', x, y, r:40, life:.24, sp:hrays(9, .5, 1, o.face > 0 ? 0 : Math.PI, 2.6)});      // clang: sparks on the shield face
  hfx({k:'ring', x:x - o.face * 6, y, r:34, life:.28, n:0});
  for(let i = 0; i < 8; i++) hmote(x, y + (Math.random() - .5) * 30, o.face * (60 + Math.random() * 260), (Math.random() - .6) * 240, .3 + Math.random() * .15, 1.8, null, 300);
  if(G.t - S.popT > .25){ S.popT = G.t; G.pops.push({x:o.x, y:o.y - o.h - 6, txt:'BLOCK', life:.7}); }   // one text per blow, not per damage tick
}
// ---- EXPLOSIVE SHOT helpers ----
// lobAim: the arc for the current aim. Fixed start (in front of his chest, so the preview is exactly the real arc), fixed flight time T (shorter for near throws), gravity d.grav.
function lobAim(f, o, d, ax, ay, m){
  const R = d.range || 520, dir = m == null ? f.face : (Math.abs(ax) > .12 ? Math.sign(ax) : f.face);
  let dist = m == null ? ((o.x - f.x) * dir > 0 && Math.abs(o.x - f.x) <= R ? Math.abs(o.x - f.x) : R * .55) : d.minR + (R - d.minR) * clampN(m, 0, 1);
  dist = clampN(dist, d.minR, R);
  const tx = clampN(f.x + dir * dist, 20, W - 20), gy = groundAt(tx, Math.abs(tx - o.x) < 70 ? o.y : f.y);
  const sx = f.x + dir * 18, sy = f.y - 34, ty = gy == null ? f.y : gy, T = d.flight * (.6 + .4 * dist / R);
  return {tx, ty, ground:gy != null, sx, sy, vx:(tx - sx) / T, vy:((ty - sy) - .5 * d.grav * T * T) / T, T, dir};
}
function lobStep(f, dt){
  const L = f.lob;
  if(f.stun > 0 || f.capturedBy != null || f.onsl || f.slaughter || !f.A || f.A.skill !== 'lobshot'){ f.lob = null; return; }   // hit during the wind-up: the shell is never thrown (cooldown is spent)
  L.t += dt;
  if(L.t < L.at) return;
  f.lob = null;
  const d = L.d, a = L.a;
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg, kbx:d.kbx, kby:d.kby, stunx:d.stunx, shake:d.shake, hitstop:d.hitstop, noSlash:true, step:0, skill:'lobshot', core:d.core, edge:d.edge, cluster:d.cluster, hid:++HID};
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x:a.sx, y:a.sy, vx:a.vx, vy:a.vy, g:d.grav, r:d.r, life:a.T + 1.5, age:0, kind:'bomb', cl:0, crit:false, blast:d.radius, dir:a.dir, tx:a.tx, ty:a.ty, T:a.T});
  G.rings.push({x:a.sx, y:a.sy, life:.2});
  CFX.muzzle(a.sx, a.sy, a.dir, 2); CFX.ring(f.x, f.y, 6, 44, .32, '#d8c9a0', 2, .25); for(let i = 0; i < 5; i++) CFX.smoke(f.x + CFX.rnd(-8, 8), f.y - 2, -a.dir * CFX.rnd(20, 90), -CFX.rnd(10, 40), 4, 13, CFX.rnd(.35, .6), .3, '170,155,130');
}
function bombBlast(s){   // instant area damage around the impact point: enemies inside the radius are hurt and pushed away from the blast, everyone else is untouched
  s.life = 0; const R = s.blast, src = G.f[s.idx], A0 = s.A;
  if(s.small){ CFX.flash(s.x, s.y, R * 1.7, .1); CFX.fire(s.x, s.y, R * .3, R * .95, .26); CFX.ring(s.x, s.y, R * .3, R * 1.5, .24, '#ffd77a', 3); for(let i = 0; i < 7; i++) CFX.spark(s.x, s.y, CFX.rnd(-300, 300), -CFX.rnd(80, 380), CFX.rnd(.2, .4), i % 2 ? '#ffd77a' : '#fff3cc'); CFX.smoke(s.x, s.y, CFX.rnd(-30, 30), -CFX.rnd(30, 80), R * .12, R * .5, .5, .3, '120,108,96'); }   // cluster bomblet: no extra shake
  else{ CFX.blast(s.x, s.y, R); G.shake = Math.max(G.shake, .32);   // (the old plain ring + particles were replaced by CFX.blast)
    if(A0.edge != null) CFX.ring(s.x, s.y, R * .15, R * (A0.core || .5), .3, '#fff3cc', 2); }   // Explosive Shot: the bright inner ring = the CORE (full damage), outside it = edge damage
  G.f.forEach(o => {
    if(o.dead || o.team === s.team || o.inv > 0 || o.capturedBy != null) return;
    const dist = Math.hypot(s.x - clampN(s.x, o.x - o.w / 2, o.x + o.w / 2), s.y - clampN(s.y, o.y - o.h, o.y));
    if(dist > R) return;   // outside the radius: nothing
    let A = A0;
    if(A0.edge != null){ if(dist > R * (A0.core || .5)) A = {...A0, dmg:A0.dmg * A0.edge}; else if(!s.small) G.pops.push({x:o.x, y:o.y - o.h - 26, txt:'CORE HIT', life:.7}); }   // core = full damage, edge = dmg x edge (knockback is the same)
    hurt(o, {c:s.c, A, face:Math.sign(o.x - s.x) || s.dir, src});
  });
  if(A0.cluster && src && !s.small) clusterSpawn(s, src, A0.cluster);
}
// EXPLOSIVE SHOT cluster: after the main blast, `n` small bomblets fly out of the crater IN THE THROW DIRECTION (where a knocked-back enemy slides) and pop on the floor one after another (G._clu = host only). Their damage is part of the skill's damage budget (skills.js cluster:{}).
function clusterSpawn(s, src, C){
  const L = G._clu || (G._clu = []);
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:C.dmg, kbx:C.kbx, kby:C.kby, stunx:C.stunx || 1, noShake:true, noHitstop:true, noSlash:true, step:0, skill:'lobshot', hid:++HID};
  for(let i = 0; i < C.n; i++){
    const side = s.dir || 1, x = clampN(s.x + side * C.spread * (.5 + i * .9), 20, W - 20), g = groundAt(x, s.y - 30), y = g != null && g - s.y < 120 ? g : s.y, t = C.gap * (i + 1);
    CFX.drop(s.x, s.y - 8, x, y - 4, t, 2.2, '#ffd77a', 50); CFX.ring(x, y - 1, 2, C.radius * .6, t, '#ff8a4a', 2, .28);   // the bomblet flies out; a ring marks where it lands
    L.push({t, x, y, R:C.radius, idx:s.idx, team:s.team, A, dir:side});
  }
}
function clusterStep(dt){
  const L = G._clu; if(!L || !L.length) return;
  L.forEach(c => { if((c.t -= dt) <= 0 && !c.done){ c.done = true; const src = G.f[c.idx]; if(src) bombBlast({x:c.x, y:c.y, blast:c.R, idx:c.idx, team:c.team, c:src.c, A:c.A, dir:c.dir, life:1, small:true}); } });
  G._clu = L.filter(c => !c.done);
}
// ================= HEROBRINE (Minecraft) =================
//   PASSIVE  AW MAN         a Creeper spawns by itself every `period` s, runs after the enemy and explodes (it blinks white / normal the whole 3 s: that is the warning)
//   HOLD ATK NETHER PORTAL  he builds a portal, a second one opens at a random spot; walking into either one sends him to the other (back and forth), both vanish after `life` s
//   SKILL I  TNT MINECART   a 2-block rail, a minecart with ONE TNT block rolls along it and explodes at the end of the rail (or on the first enemy)
//   SKILL II CREATIVE MODE  a random prop appears at the enemy: primed TNT (0.5 s fuse) / an anvil dropped from above / a sticky piston with an end rod behind them / a dispenser firing arrows
//   ULTIMATE FINAL COMMAND  /kill @e : everyone else in the arena (allies too) is killed, every entity is wiped; he alone survives
// Entities (G.carts / G.creepers / G.portals / G.cm / G.darrows) hold plain numbers only (the snapshot sends them to the guest); only the HOST steps them, everybody draws them. Numbers: characters/herobrine/skills.js.
const defOf = (src, sl) => sl < 0 ? src.K.passive : slotDef(src, sl);
const canHit = (src, o) => !o.dead && o.team !== src.team && o.inv <= 0 && o.capturedBy == null;
const boom = (src, sl, x, y, radius, dir, sub) => { const d = defOf(src, sl) || {}; bombBlast({x, y, blast:radius, idx:src.idx, team:src.team, c:src.c, A:skillA({...d, ...(sub || {})}), dir, life:1}); };
const propHit = (src, d, sub, o, dir) => { if(!canHit(src, o)) return false; hurt(o, {c:src.c, A:skillA({...d, ...sub}), face:dir, src}); return true; };   // a prop hurts one enemy (damage / knockback from the skill's sub-table)
const warp = (f, x, y) => {   // teleport with purple Ender-style particles at both ends
  if(!f || f.dead || f.capturedBy != null) return;
  const puff = (px, py) => { for(let k = 0; k < 14; k++) G.parts.push({x:px + (Math.random() - .5) * 16, y:py - Math.random() * f.h, vx:(Math.random() - .5) * 220, vy:-40 - Math.random() * 180, life:.45, col:k % 2 ? '#b04dff' : '#5b1fb8'}); };
  puff(f.x, f.y); G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25});
  f.x = clampN(x, 20, W - 20); f.y = y; f.vx = f.vy = 0; f.gr = true; f.jumps = 2; f.rush = null;
  puff(f.x, f.y); G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25});
};

// ---- TNT MINECART ----
function stepCarts(dt){
  if(!G.carts) return;
  for(let i = G.carts.length - 1; i >= 0; i--){
    const c = G.carts[i], src = G.f[c.owner]; c.t += dt;
    if(c.st === 1){ c.fade -= dt; if(c.fade <= 0) G.carts.splice(i, 1); continue; }   // exploded: the rail lingers for a moment
    if(!src || c.t < c.lay) continue;
    c.x += c.dir * c.spd * dt;
    const hit = G.f.find(o => !o.dead && o.team !== c.team && o.capturedBy == null && Math.abs(o.x - c.x) < 18 + o.w / 2 && o.y > c.y - 44 && o.y - o.h < c.y);
    if(hit || (c.dir > 0 ? c.x >= c.x1 : c.x <= c.x1)){ c.st = 1; c.fade = .7; boom(src, c.sl, c.x, c.y - 14, c.rad, c.dir); }   // end of the rail (or an enemy): BOOM
  }
}
// ---- CREEPER (his passive): chases the nearest enemy for c.life s while blinking white / normal (faster and faster), then explodes ----
function spawnCreeper(f, sl){
  const d = defOf(f, sl);
  (G.creepers = G.creepers || []).push({owner:f.idx, team:f.team, sl, x:f.x + f.face * 34, y:f.y, vx:0, vy:0, face:f.face, t:0, spawn:.3, life:d.life || 3, w:14, h:36, gr:true});
  G.pops.push({x:f.x, y:f.y - f.h - 14, txt:d.name || 'AW MAN', life:.6});
}
function stepCreeperPassive(dt){   // every `period` s a Creeper appears next to him (the timer waits during the 3-2-1)
  G.f.forEach(f => {
    const P = f.K && f.K.passive; if(!P || P.kind !== 'creeperspawn' || f.dead) return;
    f.pcr = (f.pcr == null ? (P.first ?? P.period) : f.pcr) - dt;
    if(f.pcr <= 0){ f.pcr = P.period; spawnCreeper(f, -1); }
  });
}
function stepCreepers(dt){
  if(!G.creepers) return;
  for(let i = G.creepers.length - 1; i >= 0; i--){
    const c = G.creepers[i], src = G.f[c.owner], d = src && defOf(src, c.sl);
    if(!d){ G.creepers.splice(i, 1); continue; }
    c.t += dt;
    let tg = null, bd = 1e9; G.f.forEach(o => { if(o.dead || o.team === c.team || o.capturedBy != null) return; const dd = Math.abs(o.x - c.x) + Math.abs(o.y - c.y) * .5; if(dd < bd){ bd = dd; tg = o; } });
    if(c.t > c.spawn && tg){
      const dir = Math.sign(tg.x - c.x) || c.face, sp = d.speed * (1 + .3 * (c.t / c.life));
      if(Math.abs(tg.x - c.x) > 10){ c.vx = approach(c.vx, dir * sp, 2200 * dt); c.face = dir; } else c.vx = approach(c.vx, 0, 2200 * dt);
      if(c.gr && tg.y < c.y - 60 && Math.abs(tg.x - c.x) < 170){ c.vy = -640; c.gr = false; }   // the enemy is on a platform above: it hops
    }else c.vx = approach(c.vx, 0, 2200 * dt);
    const py = c.y; c.vy = Math.min(c.vy + GRAV * dt, 1200); c.x += c.vx * dt; c.y += c.vy * dt; c.gr = false;
    if(c.vy >= 0) for(const p of G.P){ if(c.x + c.w / 2 > p.x && c.x - c.w / 2 < p.x + p.w && py <= p.y + 1 && c.y >= p.y){ c.y = p.y; c.vy = 0; c.gr = true; break; } }
    solidPush(c, py);
    if(c.t >= c.life || c.y > H + 120){ G.creepers.splice(i, 1); if(c.y <= H + 120) boom(src, c.sl, c.x, c.y - 16, d.radius, c.face); }
  }
}
// ---- NETHER PORTAL (held ATK): portal A in front of him, portal B at a random spot (another platform if possible). Only he can use them, both ways, as often as he likes until they close. ----
function openPortals(f, A){
  const P = A.portal, pl = G.P.find(p => f.x > p.x && f.x < p.x + p.w && Math.abs(p.y - f.y) < 6); if(!pl) return false;
  const ax = clampN(f.x + f.face * 60, pl.x + 26, pl.x + pl.w - 26), spots = [];
  G.P.forEach(p => { if(p.w < 70 || p.type === 'solid') return; for(let k = 0; k < 4; k++){ const x = p.x + 30 + Math.random() * (p.w - 60); if(Math.abs(x - ax) + Math.abs(p.y - pl.y) >= 170 && !G.P.some(q => q.type === 'solid' && x + 22 > q.x && x - 22 < q.x + q.w && p.y > q.y + 1 && p.y - 70 < q.y + q.h)) spots.push({x, y:p.y}); } });
  const B = spots.length ? spots[Math.floor(Math.random() * spots.length)] : {x:clampN(W - ax, 40, W - 40), y:pl.y};   // no spot found: the mirror of A
  (G.portals = G.portals || []).push({owner:f.idx, ax, ay:pl.y, bx:B.x, by:B.y, t:0, life:P.life || 3});
  f.ptCd = P.cd || 9; f.ptT = .4;
  G.pops.push({x:f.x, y:f.y - f.h - 14, txt:P.name || 'NETHER PORTAL', life:.7});
  return true;
}
function stepPortals(dt){
  G.f.forEach(f => { if(f.ptCd > 0) f.ptCd -= dt; if(f.ptT > 0) f.ptT -= dt; });
  if(!G.portals) return;
  for(let i = G.portals.length - 1; i >= 0; i--){
    const p = G.portals[i], f = G.f[p.owner]; p.t += dt;
    if(p.t >= p.life || !f || f.dead){ G.portals.splice(i, 1); continue; }
    if(p.t < .35 || f.ptT > 0 || f.capturedBy != null || f.stun > 0) continue;   // still opening / just arrived (so he does not bounce straight back)
    const near = (x, y) => Math.abs(f.x - x) < 20 && f.y > y - 70 && f.y < y + 8;
    if(near(p.ax, p.ay)){ warp(f, p.bx, p.by); f.ptT = .45; }
    else if(near(p.bx, p.by)){ warp(f, p.ax, p.ay); f.ptT = .45; }
  }
}
// ---- CREATIVE MODE (skill II): a random prop at the nearest enemy ----
function startCreative(f, o, d){
  let tg = o && !o.dead && o.team !== f.team ? o : null; G.f.forEach(q => { if(!q.dead && q.team !== f.team && (!tg || Math.abs(q.x - f.x) < Math.abs(tg.x - f.x))) tg = q; });
  if(!tg) return;
  const dir = Math.sign(tg.x - f.x) || f.face, k = ['tnt', 'anvil', 'piston', 'dispenser'][Math.floor(Math.random() * 4)], gy = groundAt(tg.x, tg.y - 30) ?? tg.y, e = {owner:f.idx, team:f.team, k, t:0, dir};
  if(k === 'tnt'){ e.x = tg.x; e.y = gy; e.fuse = d.tnt.fuse; }
  if(k === 'anvil'){ e.x = tg.x; e.y = tg.y - tg.h - 260; e.vy = 0; e.gy = gy; e.st = 0; }
  if(k === 'piston'){ e.x = clampN(tg.x + dir * 40, 24, W - 24); e.y = gy; e.p = 0; e.hit = false; }   // behind the enemy (seen from him)
  if(k === 'dispenser'){ const px = clampN(tg.x - dir * 200, 30, W - 30), pl = G.P.find(p => px > p.x && px < p.x + p.w && p.y >= tg.y - 40); e.x = px; e.y = pl ? pl.y : gy; e.n = 0; }
  (G.cm = G.cm || []).push(e);
  G.pops.push({x:tg.x, y:tg.y - tg.h - 22, txt:{tnt:'TNT', anvil:'ANVIL', piston:'PISTON', dispenser:'DISPENSER'}[k], life:.7});
}
function stepCreative(dt){
  if(G.darrows) for(let i = G.darrows.length - 1; i >= 0; i--){   // dispenser arrows: straight lines, stop on the first enemy or after a short life
    const a = G.darrows[i], src = G.f[a.owner]; a.t += dt; a.x += a.vx * dt; a.y += a.vy * dt;
    const o = src && G.f.find(q => !q.dead && q.team !== a.team && Math.abs(q.x - a.x) < q.w / 2 + 3 && a.y > q.y - q.h && a.y < q.y);
    if(o){ const d = slotDef(src, 1); propHit(src, d, d.dispenser, o, Math.sign(a.vx) || 1); G.darrows.splice(i, 1); continue; }
    if(a.t > 1.2 || a.x < -40 || a.x > W + 40 || a.y > H + 40) G.darrows.splice(i, 1);
  }
  if(!G.cm) return;
  for(let i = G.cm.length - 1; i >= 0; i--){
    const e = G.cm[i], src = G.f[e.owner], d = src && slotDef(src, 1); e.t += dt;
    if(!d){ G.cm.splice(i, 1); continue; }
    if(e.k === 'tnt'){ if(e.t >= e.fuse){ G.cm.splice(i, 1); boom(src, 1, e.x, e.y - 12, d.tnt.radius, e.dir, d.tnt); } }
    else if(e.k === 'anvil'){
      if(e.st === 0){
        const py = e.y; e.vy = Math.min(e.vy + 2600 * dt, 1500); e.y += e.vy * dt;
        const o = G.f.find(q => !q.dead && q.team !== e.team && Math.abs(q.x - e.x) < q.w / 2 + 13 && e.y > q.y - q.h && py < q.y);
        if(o){ propHit(src, d, d.anvil, o, 0); e.st = 1; e.rest = .45; G.shake = Math.max(G.shake, .3); }
        else if(e.y >= e.gy){ e.y = e.gy; e.st = 1; e.rest = .45; G.shake = Math.max(G.shake, .12); for(let k = 0; k < 8; k++) G.parts.push({x:e.x, y:e.y, vx:(Math.random() - .5) * 240, vy:-Math.random() * 140, life:.3, col:'#8a8f99'}); }
      }else{ e.rest -= dt; if(e.rest <= 0) G.cm.splice(i, 1); }
    }
    else if(e.k === 'piston'){   // 0-.35 s it is placed, then the head (with the end rod) shoots out, holds, retracts
      const T = d.piston.build, ext = Math.max(0, Math.min(1, (e.t - T) / .12)), ret = Math.max(0, Math.min(1, (e.t - T - .12 - .35) / .3));
      e.p = ext * (1 - ret);
      if(!e.hit && ext >= 1){ e.hit = true; const o = G.f.find(q => !q.dead && q.team !== e.team && Math.abs(q.x - (e.x - e.dir * 34)) < 34 && q.y > e.y - 70 && q.y - q.h < e.y + 8); if(o) propHit(src, d, d.piston, o, -e.dir); G.shake = Math.max(G.shake, .15); }   // pushes them TOWARD Herobrine
      if(e.t > T + .12 + .35 + .3) G.cm.splice(i, 1);
    }
    else if(e.k === 'dispenser'){   // after it is placed it fires d.dispenser.shots arrows, one every d.dispenser.gap s, at the nearest enemy
      const Dd = d.dispenser;
      if(e.t > .3 && e.n < Dd.shots && e.t > .3 + e.n * Dd.gap){
        let tg = null; G.f.forEach(q => { if(!q.dead && q.team !== e.team && (!tg || Math.abs(q.x - e.x) < Math.abs(tg.x - e.x))) tg = q; });
        if(tg){ const ax = tg.x - e.x, ay = (tg.y - tg.h / 2 + (Math.random() - .5) * 18) - (e.y - 22), n = Math.hypot(ax, ay) || 1; (G.darrows = G.darrows || []).push({owner:e.owner, team:e.team, x:e.x, y:e.y - 22, vx:ax / n * Dd.speed, vy:ay / n * Dd.speed, t:0}); }
        e.n++;
      }
      if(e.n >= Dd.shots && e.t > .3 + Dd.shots * Dd.gap + .3) G.cm.splice(i, 1);
    }
  }
}
// ---- FINAL COMMAND (ultimate): he types /kill @e, then EVERYONE else is killed (each loses d.stocks stocks), every entity is wiped. He alone lives. ----
const FC_TEXT = '/kill @e';
function stepFinalCmd(dt){
  G.f.forEach(f => {
    const F = f.fcmd; if(!F) return;
    F.t += dt; f.inv = Math.max(f.inv, .1);   // untouchable while he types
    if(!F.done && F.t >= F.dur){
      F.done = true; const d = slotDef(f, 2) || {};
      G.shake = Math.max(G.shake, .8); G.hs = Math.max(G.hs || 0, .12);
      [G.sh, G.carts, G.creepers, G.cm, G.darrows, G.portals, G.puddles, G.scythes, G.wisps, G.th, G.no, G.vs, G.nr].forEach(l => { if(l) l.length = 0; });   // every entity in the arena
      const victims = G.f.filter(q => q !== f && !q.dead);
      victims.forEach(q => {
        for(let k = 0; k < 20; k++) G.parts.push({x:q.x, y:q.y - q.h / 2, vx:(Math.random() - .5) * 520, vy:(Math.random() - .8) * 480, life:.7, col:k % 2 ? '#ff3b3b' : '#ffffff'});
        G.rings.push({x:q.x, y:q.y - q.h / 2, life:.4});
        (G.chat = G.chat || []).push({txt:q.c.name + ' was slain by ' + f.c.name, t:0});
      });
      victims.forEach(q => { for(let k = 0; k < (d.stocks || 1) && !G.over && !q.dead; k++) ko(q); });
    }
    if(F.t > F.dur + .5) f.fcmd = null;
  });
  if(G.chat) for(let i = G.chat.length - 1; i >= 0; i--){ G.chat[i].t += dt; if(G.chat[i].t > 5) G.chat.splice(i, 1); }
}
// ================= NETHROS: SPECTRAL SCYTHE (skill I) + SOUL SWARM (skill II) =================
// Entities G.scythes / G.wisps hold plain numbers only (online guests draw them from the snapshot); only the HOST steps them. Numbers: characters/nethros/skills.js.
function stepScythes(dt){   // a spinning scythe flies out along the aim, turns round at max range (or on a pillar) and comes back to his hands, hurting on both trips; the trip back DRAGS enemies toward him
  if(!G.scythes) return;
  for(let i = G.scythes.length - 1; i >= 0; i--){
    const s = G.scythes[i], src = G.f[s.owner], d = src && slotDef(src, 0);
    if(!d || src.dead || s.t > 5){ G.scythes.splice(i, 1); continue; }
    s.t += dt; s.ang += dt * 17 * (s.ph ? -1 : 1);
    const tx = src.x, ty = src.y - src.h * .6;
    if(s.ph === 0){
      s.x += s.dx * d.speed * dt; s.y += s.dy * d.speed * dt; s.trav += d.speed * dt;
      if(s.trav >= d.range || G.P.some(q => q.type === 'solid' && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h)){ s.ph = 1; G.rings.push({x:s.x, y:s.y, life:.2}); }
    }else{
      const ax = tx - s.x, ay = ty - s.y, n = Math.hypot(ax, ay) || 1;
      s.x += ax / n * d.speed * 1.2 * dt; s.y += ay / n * d.speed * 1.2 * dt;
      if(n < 28){ G.scythes.splice(i, 1); G.rings.push({x:tx, y:ty, life:.2}); continue; }   // caught
    }
    G.f.forEach(o => {
      if(!canHit(src, o)) return; const key = o.idx + (s.ph ? 'b' : 'o'); if(s.hit[key]) return;
      if(Math.abs(o.x - s.x) < o.w / 2 + d.hitR && s.y > o.y - o.h - d.hitR && s.y < o.y + d.hitR){
        s.hit[key] = 1; propHit(src, d, s.ph ? d.back : d.out, o, s.ph ? (Math.sign(src.x - o.x) || 1) : (Math.sign(s.dx) || 1));
        G.shake = Math.max(G.shake, .12);
      }
    });
  }
}
function stepWisps(dt){   // 5 souls circle him, then each is launched and homes in on the nearest enemy
  if(!G.wisps) return;
  for(let i = G.wisps.length - 1; i >= 0; i--){
    const w = G.wisps[i], src = G.f[w.owner], d = src && slotDef(src, 1);
    if(!d || src.dead){ G.wisps.splice(i, 1); continue; }
    w.t += dt;
    if(w.st === 0){
      const a = w.a + w.t * 7; w.x = src.x + Math.cos(a) * 36; w.y = src.y - src.h * .55 + Math.sin(a) * 26;
      if(w.t >= w.go){ w.st = 1; w.fl = 0; let tg = null; G.f.forEach(o => { if(!o.dead && o.team !== w.team && (!tg || Math.abs(o.x - w.x) < Math.abs(tg.x - w.x))) tg = o; }); const a2 = tg ? Math.atan2(tg.y - tg.h / 2 - w.y, tg.x - w.x) : (src.face > 0 ? 0 : Math.PI); w.vx = Math.cos(a2) * d.speed; w.vy = Math.sin(a2) * d.speed; }
      continue;
    }
    w.fl += dt;
    let tg = null, bd = 1e9; G.f.forEach(o => { if(o.dead || o.team === w.team) return; const dd = Math.abs(o.x - w.x) + Math.abs(o.y - o.h / 2 - w.y); if(dd < bd){ bd = dd; tg = o; } });
    if(tg){ const ax = tg.x - w.x, ay = tg.y - tg.h / 2 - w.y, n = Math.hypot(ax, ay) || 1, k = Math.min(1, d.turn * dt); w.vx += (ax / n * d.speed - w.vx) * k; w.vy += (ay / n * d.speed - w.vy) * k; }
    w.x += w.vx * dt; w.y += w.vy * dt;
    const o = G.f.find(q => canHit(src, q) && Math.abs(q.x - w.x) < q.w / 2 + 9 && w.y > q.y - q.h - 9 && w.y < q.y + 9);
    if(o){ propHit(src, d, d.hit, o, Math.sign(w.vx) || 1); G.wisps.splice(i, 1); for(let k = 0; k < 6; k++) G.parts.push({x:w.x, y:w.y, vx:(Math.random() - .5) * 240, vy:(Math.random() - .5) * 240, life:.3, col:k % 2 ? '#b4b4bc' : '#141418'}); continue; }
    if(w.fl > d.life || w.x < -60 || w.x > W + 60 || w.y > H + 60 || w.y < -200) G.wisps.splice(i, 1);
  }
}
function drawScythe(s){
  if(Math.random() < .6) vfx({k:'d', x:s.x, y:s.y, vx:(Math.random() - .5) * 30, vy:(Math.random() - .5) * 30, r:4, life:.35, col:'140,100,255'});
  cx.save(); cx.translate(s.x, s.y); cx.rotate(s.ang); cx.shadowColor = '#9b6bff'; cx.shadowBlur = 16;
  cx.strokeStyle = '#4a3a2a'; cx.lineWidth = 3.5; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(-26, 4); cx.lineTo(8, -2); cx.stroke();   // handle
  cx.fillStyle = '#cfc9e0'; cx.strokeStyle = '#2a1a4a'; cx.lineWidth = 1.5;                                                                  // the crescent blade
  cx.beginPath(); cx.arc(8, -26, 26, Math.PI * .1, Math.PI * .95); cx.arc(12, -22, 20, Math.PI * .95, Math.PI * .1, true); cx.closePath(); cx.fill(); cx.stroke();
  cx.restore();
}
function drawWisp(w){
  if(Math.random() < .45) vfx({k:'d', x:w.x, y:w.y, vx:0, vy:0, r:3, life:.28, col:Math.random() < .5 ? '20,20,24' : '150,150,158'});
  const ang = w.st === 0 ? Math.atan2(Math.cos(w.a + w.t * 7) * 26, -Math.sin(w.a + w.t * 7) * 36) : Math.atan2(w.vy, w.vx);
  const na = Characters.artOf('nethros');
  if(na && na.shot){ na.shot(cx, {x:w.x, y:w.y, r:7, age:w.t, kind:0, vx:1, ang}, G.t); return; }
  cx.fillStyle = '#010102'; cx.beginPath(); cx.arc(w.x, w.y, 7, 0, 7); cx.fill();
  cx.strokeStyle = 'rgba(170,170,176,.75)'; cx.lineWidth = 1.3; cx.stroke();
}
// ---- BLOOM TRAPS (Drudesse held key). G.th = plain data (synced to online guests). st 0 = waiting flower, st 1 = lasting effect (poison cloud / vines). k: 0 siren, 1 nightshade, 2 strangler.
const BLOOM_KEYS = ['siren', 'venom', 'strangler'], BLOOM_COL = ['#ff8fc0', '#b06bff', '#8fd14f'];
function thornPlant(f, d){
  const L = G.th = G.th || [], mine = L.filter(e => e.owner === f.idx && !e.st);
  if(mine.length >= d.max) L.splice(L.indexOf(mine[0]), 1);
  const k = (f.thN || 0) % 3; f.thN = k + 1;
  L.push({owner:f.idx, team:f.team, x:f.x + f.face * 26, y:f.y, t:0, st:0, k});
  f.thCd = d.cd; f.thLock = true; f.aqB = 0; f.comboT = 0;
  if(f.atk > 0 && !f.A.skill) f.atk = 0;   // the press that planted it fires no wasp
  bloomFx(f.x + f.face * 26, f.y - 6, BLOOM_COL[k], 14, 140);
}
function thornStep(f, dt){
  const d = f.K.hold;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;
  if(!f.in.held) f.thLock = false;                                // one flower per press
  if(f.thCd > 0) f.thCd -= dt;
  if(f.thCd > 0 || !f.gr || f.dead || f.stun > 0 || f.frz > 0 || f.capturedBy != null || (f.atk > 0 && f.A.skill)) return;
  if(f.pl ? (f.in.held && !f.thLock && f.heldT >= d.after) : foesOf(f).some(e => Math.abs(e.x - f.x) < d.siren.lureR && Math.abs(e.y - f.y) < 60)) thornPlant(f, d);
}
function bloomFx(x, y, col, n, v){
  for(let i = 0; i < n; i++){ const a = Math.random() * 6.283, s = v * (.3 + Math.random()); G.parts.push({x, y, vx:Math.cos(a) * s, vy:Math.sin(a) * s - 60, life:.3 + Math.random() * .35, col:i % 3 ? col : '#eafff2'}); }
}
function bloomHit(o){   // ANY landed hit near a waiting flower sets it off (called from hurt)
  for(const e of G.th){ const s = G.f[e.owner], d = s && s.K.hold; if(d && !e.st && Math.hypot(o.x - e.x, (o.y - o.h / 2) - (e.y - 18)) <= d.hitR + o.w / 2) e.hit = true; }
}
function bloomTouched(e, d){
  if(G.f.some(q => q.team !== e.team && !q.dead && q.hp > 0 && q.capturedBy == null && Math.abs(q.x - e.x) <= d.contactR + q.w / 2 && Math.abs(q.y - e.y) < 40)) return true;   // stepped on
  if(G.f.some(q => { if(q.team === e.team || q.dead || !(q.atk > 0) || !q.A || !(q.atk < q.A.hitFrom && q.atk > q.A.hitTo)) return false;   // enemy swing
    const hx = q.face > 0 ? q.x + q.w / 2 : q.x - q.w / 2 - q.A.reach; return hx < e.x + 16 && hx + q.A.reach > e.x - 16 && q.y - q.h < e.y && q.y > e.y - 36; })) return true;
  return (G.sh || []).some(s => s.team != null && s.team !== e.team && Math.hypot(s.x - e.x, s.y - (e.y - 18)) <= 20 + (s.r || 5));   // enemy projectile
}
function bloomPop(e, d, src){
  const y = e.y - 18, foes = foesOf(src).filter(q => q.hp > 0 && q.inv <= 0 && q.capturedBy == null), c = d[BLOOM_KEYS[e.k]];
  const R = e.k === 0 ? c.exR : c.R, inR = q => Math.hypot(q.x - e.x, (q.y - q.h / 2) - y) <= R + q.w / 2;
  bloomFx(e.x, y, BLOOM_COL[e.k], 40, 320);
  G.waves.push({x:e.x, y, r:R, life:.35, max:.35, col:'#ffffff', fill:BLOOM_COL[e.k]});
  G.pops.push({x:e.x, y:y - 30, txt:c.name, life:1});
  G.shake = Math.max(G.shake, .25);
  if(e.k !== 1) foes.filter(inR).forEach(q => {
    hurt(q, {c:src.c, A:skillA({kind:'thornbloom', ...c}, {hid:++HID, time:.3, cd:.3, noBloom:true}), face:Math.sign(q.x - e.x) || 1, src});
    if(e.k === 2 && q.hp > 0){ q.rootT = Math.max(q.rootT || 0, c.hold); q.vx = 0; (e.v = e.v || []).push(G.f.indexOf(q)); }
  });
  e.st = 1; e.t = 0; e.R = R; e.dur = e.k === 1 ? c.dur : e.k === 2 ? c.hold : 0; e.tk = 0;
}
function stepThorns(dt){
  G.f.forEach(q => { if(q.lureT > 0) q.lureT -= dt; if(q.venT > 0) q.venT -= dt; });
  const L = G.th; if(!L) return;
  for(let i = L.length - 1; i >= 0; i--){
    const e = L[i], src = G.f[e.owner], d = src && src.K.hold; if(!d){ L.splice(i, 1); continue; }
    e.t += dt;
    if(e.st){
      if(e.k === 1){
        const c = d.venom, tick = (e.tk -= dt) <= 0; if(tick) e.tk = c.tick;
        foesOf(src).forEach(q => {
          if(q.hp <= 0 || q.capturedBy != null || Math.hypot(q.x - e.x, (q.y - q.h / 2) - (e.y - 18)) > c.R + q.w / 2) return;
          q.venT = .15; q.venMul = 1 - c.slow;
          if(tick && q.inv <= 0) hurt(q, {c:src.c, A:{time:.2, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:1, fixed:q.max * c.dps * c.tick, kbx:0, kby:0, stunx:0, soft:true, noShake:true, noHitstop:true, noSlash:true, noBloom:true, step:0, hid:++HID}, face:1, src});
        });
      }
      if(e.t >= e.dur) L.splice(i, 1);
      continue;
    }
    for(const q of G.f) if(q.team === e.team && !q.dead && q.hp > 0 && Math.hypot(q.x - e.x, q.y - e.y) <= d.healR) q.hp = Math.min(q.max, q.hp + d.heal * dt);
    if(e.t < d.arm){ e.hit = false; continue; }
    if(e.k === 0) foesOf(src).forEach(q => { const dx = e.x - q.x; if(q.hp > 0 && q.capturedBy == null && Math.abs(q.y - e.y) < 60 && Math.abs(dx) <= d.siren.lureR){ q.lureT = .1; q.lureDir = Math.sign(dx); q.lureSpd = d.siren.pull; } });
    if(e.hit || bloomTouched(e, d)) bloomPop(e, d, src);
  }
}
function bloomVine(x, y, h, side, sway, g){   // one thorny vine curling up from the floor
  const tx = x + side * 7 + sway, ty = y - h * g;
  cx.strokeStyle = '#1f6b41'; cx.lineWidth = 3.5; cx.beginPath(); cx.moveTo(x + side * 16, y); cx.bezierCurveTo(x + side * 30, y - h * g * .5, x - side * 24, y - h * g * .55, tx, ty); cx.stroke();
  cx.fillStyle = '#8fd14f'; cx.beginPath(); cx.ellipse(tx, ty, 5, 2.5, side * .7, 0, 7); cx.fill();
}
function drawThorn(e){
  const t = G.t + e.k * 2;
  cx.save(); cx.translate(e.x, e.y); cx.lineCap = 'round';
  if(e.st){
    const fade = Math.max(0, Math.min(1, (e.dur - e.t) / .5));
    if(e.k === 1){   // poison cloud: rolling puffs + rising bubbles
      for(let i = 0; i < 16; i++){ const a = i * 2.4 + t * (i % 2 ? .5 : -.4), r = e.R * (.2 + (i % 5) * .15) * Math.min(1, e.t * 3);
        cx.fillStyle = 'rgba(' + (i % 3 ? '150,70,220,' : '90,200,90,') + .16 * fade + ')'; cx.beginPath(); cx.arc(Math.cos(a) * r, -14 + Math.sin(a) * r * .3, 17 + Math.sin(t * 3 + i) * 5, 0, 7); cx.fill(); }
      for(let i = 0; i < 10; i++){ const k = (t * .6 + i / 10) % 1; cx.strokeStyle = 'rgba(200,150,255,' + (1 - k) * fade + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(Math.sin(i * 5) * e.R * .8, -k * 55, 2 + k * 3, 0, 7); cx.stroke(); }
    }
    cx.restore(); return;
  }
  const p = Math.min(1, e.t / .6), q = p - 1, g = 1 + 2.7 * q * q * q + 1.7 * q * q, sway = Math.sin(t * 2.2) * 3;   // sprout with a springy overshoot
  if(e.k === 0) for(let i = 0; i < 3; i++){ const k = (t * .6 + i / 3) % 1; cx.strokeStyle = 'rgba(255,143,192,' + .4 * k * p + ')'; cx.lineWidth = 1.5; cx.beginPath(); cx.ellipse(0, -2, 90 * (1 - k) + 8, 11 * (1 - k) + 2, 0, 0, 7); cx.stroke(); }   // rings drawing inward = the lure
  cx.scale(g, g);
  cx.fillStyle = '#2e9b66'; [-1, 1].forEach(s => { cx.beginPath(); cx.ellipse(s * 12, -4, 12, 4, s * (-.35 + Math.sin(t * 3) * .08), 0, 7); cx.fill(); });
  cx.strokeStyle = '#1f6b41'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(0, 0); cx.quadraticCurveTo(-sway * 2, -14, sway, -26); cx.stroke();
  const petal = (a, len, w, col) => { cx.save(); cx.rotate(a); cx.fillStyle = col; cx.beginPath(); cx.moveTo(0, 0); cx.quadraticCurveTo(len * .5, -w, len, 0); cx.quadraticCurveTo(len * .5, w, 0, 0); cx.fill(); cx.restore(); };
  const dot = (x, y, r, col) => { cx.fillStyle = col; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill(); };
  cx.translate(sway, -28);
  if(e.k === 0){        // SIREN LILY: six curling pink petals, long glowing stamens, drifting pollen
    const open = (.25 + .75 * p) * (1 + Math.sin(t * 3) * .06);
    for(let i = 0; i < 6; i++) petal(-1.5708 + (i - 2.5) * .55 * open, 23, 9, i % 2 ? '#ff8fc0' : '#e8559a');
    cx.strokeStyle = '#ffe08a'; cx.lineWidth = 1.2; for(let i = -1; i <= 1; i++){ const x = i * 9 + Math.sin(t * 4 + i) * 2; cx.beginPath(); cx.moveTo(0, -2); cx.quadraticCurveTo(i * 3, -14, x, -22); cx.stroke(); dot(x, -22, 2.4, '#fff3bd'); }
    for(let i = 0; i < 5; i++){ const k = (t * .5 + i / 5) % 1; dot(Math.sin(i * 2 + k * 6) * 18, -10 - k * 34, 2 * (1 - k), '#ffd6e8'); }
  }else if(e.k === 1){  // NIGHTSHADE: a cluster of nodding purple bells that drip
    [[-13, 2, .35], [13, 0, -.35], [0, -7, 0]].forEach((b, i) => { cx.save(); cx.translate(b[0], b[1]); cx.rotate(b[2] + Math.sin(t * 2.5 + i) * .15);
      cx.fillStyle = i === 2 ? '#9a4fe0' : '#6d2fae'; cx.beginPath(); cx.moveTo(0, -9); cx.bezierCurveTo(10, -8, 7, 3, 11, 8); cx.quadraticCurveTo(5, 5, 0, 9); cx.quadraticCurveTo(-5, 5, -11, 8); cx.bezierCurveTo(-7, 3, -10, -8, 0, -9); cx.fill();
      dot(0, 7, 2.5, '#b8ff6a'); const k = (t * .8 + i * .33) % 1; dot(0, 9 + k * k * 18, 1.8 * (1 - k * .5), '#b8ff6a'); cx.restore(); });
  }else{                // STRANGLER BLOOM: a thorned red jaw that breathes, with whipping tendrils
    [-1, 1].forEach(s => bloomVine(0, 16, 30, s, Math.sin(t * 5 + s) * 6, 1));
    const gape = .3 + Math.sin(t * 2.6) * .15;
    for(let i = 0; i < 5; i++) petal(-1.5708 + (i - 2) * (.35 + gape), 19, 10, i % 2 ? '#b3364a' : '#7d1f35');
    for(let i = -2; i <= 2; i++) petal(-1.5708 + i * .3, 10, 2.5, '#f3e6c0');
    dot(0, 0, 6, '#3f7a2e');
  }
  cx.restore();
}
function drawBloomFront(e){   // vines wrap IN FRONT of the held enemies
  if(!e.st || e.k !== 2 || !e.v) return;
  e.v.forEach(i => { const o = G.f[i]; if(!o || o.dead || !(o.rootT > 0)) return;
    const g = Math.min(1, e.t / .18), sq = Math.sin(G.t * 9) * 2;
    cx.save(); cx.lineCap = 'round';
    [-1, 1].forEach(s => bloomVine(o.x, o.y, o.h * .85, s, sq * s, g));
    [.3, .58].forEach((k, j) => { cx.strokeStyle = '#2e7d3a'; cx.lineWidth = 3; cx.beginPath(); cx.ellipse(o.x, o.y - o.h * k, (o.w * .5 + 5 - sq * .5) * g, 5, j ? -.2 : .2, 0, Math.PI); cx.stroke(); dot2(o.x + (j ? 8 : -8), o.y - o.h * k + 4); });
    cx.restore(); });
  function dot2(x, y){ cx.fillStyle = '#ff8fc0'; cx.beginPath(); cx.arc(x, y, 3, 0, 7); cx.fill(); }
}
// ---- NATURE'S GIFT (Drudesse passive). G.no = [{team, x, y, t}] plain numbers (sent to online guests). ----
function natureSpot(){   // a random point just above a platform, away from the other orbs
  for(let i = 0; i < 20; i++){
    const p = G.P[Math.floor(Math.random() * G.P.length)]; if(!p || p.w < 50) continue;
    const x = p.x + 24 + Math.random() * (p.w - 48), y = p.y - 20;
    if(x < 20 || x > W - 20 || y < 20 || y > H || G.P.some(q => q.type === 'solid' && x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h) || G.no.some(n => Math.hypot(n.x - x, n.y - y) < 90)) continue;
    return {x, y};
  }
  return null;
}
function stepNature(dt){
  G.f.forEach(f => {
    const P = f.K.passive; if(!P || P.kind !== 'naturesgift' || f.dead) return;
    G.no = G.no || [];
    f.ngT = (f.ngT == null ? P.first : f.ngT) - dt;
    if(f.ngT > 0 || G.no.filter(n => n.owner === f.idx).length >= P.max) return;
    const s = natureSpot(); if(s){ G.no.push({owner:f.idx, team:f.team, x:s.x, y:s.y, t:0, heal:P.heal}); f.ngT = P.every; }
  });
  const L = G.no; if(!L) return;
  for(let i = L.length - 1; i >= 0; i--){
    const n = L[i]; n.t += dt;
    const q = G.f.find(q => q.team === n.team && !q.dead && q.hp > 0 && Math.abs(q.x - n.x) < q.w / 2 + 9 && n.y > q.y - q.h - 9 && n.y < q.y + 9);
    if(!q) continue;
    const got = Math.min(n.heal, q.max - q.hp); q.hp += got; L.splice(i, 1);
    if(got > 0) G.pops.push({x:q.x, y:q.y - q.h - 8, txt:'+' + Math.round(got), life:.8});
    orbBurst(n.x, n.y, 22);
  }
}
function drawNature(n){
  const t = G.t + n.x, pu = 1 + Math.sin(t * 4) * .14, g = Math.min(1, n.t / .4);
  cx.save(); cx.translate(n.x, n.y + Math.sin(t * 2) * 3); cx.scale(g, g);
  const gr = cx.createRadialGradient(0, 0, 1, 0, 0, 19 * pu); gr.addColorStop(0, 'rgba(120,255,175,.85)'); gr.addColorStop(1, 'rgba(70,240,150,0)');
  cx.fillStyle = gr; cx.beginPath(); cx.arc(0, 0, 19 * pu, 0, 7); cx.fill();
  cx.fillStyle = '#4dffa0'; cx.beginPath(); cx.arc(0, 0, 5.5 * pu, 0, 7); cx.fill(); cx.fillStyle = '#eafff2'; cx.beginPath(); cx.arc(-1, -1, 2.4, 0, 7); cx.fill();
  for(let i = 0; i < 3; i++){ const a = t * 1.8 + i * 2.094; cx.save(); cx.translate(Math.cos(a) * 11, Math.sin(a) * 8); cx.rotate(a + 1.6); cx.fillStyle = i % 2 ? '#3fae6a' : '#2d7a53'; cx.beginPath(); cx.ellipse(0, 0, 3.8, 1.6, 0, 0, 7); cx.fill(); cx.restore(); }
  for(let i = 0; i < 4; i++){ const k = (t * .6 + i / 4) % 1; cx.fillStyle = 'rgba(200,255,215,' + (1 - k) + ')'; cx.beginPath(); cx.arc(Math.sin(i * 2.2 + t) * 9, 6 - k * 22, 1, 0, 7); cx.fill(); }
  cx.restore();
}
// ---- NATURE'S ROOT: a warned spot, then every enemy standing there is held (the freeze rules, drawn as roots: o.vine). ----
function stepRoots(dt){
  const L = G.nr; if(!L) return;
  for(let i = L.length - 1; i >= 0; i--){
    const e = L[i]; e.t += dt;
    if(!e.done && e.t >= e.delay){
      e.done = true; orbBurst(e.x, e.y - 8, e.r); G.shake = Math.max(G.shake, .4); bloomFx(e.x, e.y - 8, '#ff8fc0', 30, 300);
      G.f.forEach(q => { if(q.team === e.team || q.dead || q.capturedBy != null || q.inv > .2 || Math.abs(q.x - e.x) > e.r + q.w / 2 || q.y < e.y - 90 || q.y > e.y + 20) return;
        q.frz = Math.max(q.frz || 0, .001); freezeFx(q, e.dur); q.vine = true; q.vx = 0; q.vy = Math.max(0, q.vy); });
    }
    if(e.t > e.delay + e.dur + .35) L.splice(i, 1);
  }
}
function vine(x, y, tx, ty, bend, w){   // one thick root with a lighter core
  cx.lineCap = 'round';
  [['#2a1d12', w + 2], ['#5a4024', w], ['#3fae6a', w * .25]].forEach(c => { cx.strokeStyle = c[0]; cx.lineWidth = c[1]; cx.beginPath(); cx.moveTo(x, y); cx.bezierCurveTo(x + bend, y - (y - ty) * .35, tx - bend, ty + (y - ty) * .35, tx, ty); cx.stroke(); });
}
function drawRootZone(e){   // warning: a seed circle with closing petals. Eruption: a ring of thorn roots bursts up
  cx.save(); cx.translate(e.x, e.y); cx.lineCap = 'round';
  if(!e.done){
    const p = clampN(e.t / e.delay, 0, 1);
    cx.scale(1, .2);
    for(let i = 0; i < 8; i++){ const a = i * .7854 + p * 2, r = e.r * (1.35 - p * .35); petalAt(Math.cos(a) * r, Math.sin(a) * r, a + Math.PI, e.r * .55, e.r * .2, 'rgba(255,143,192,' + (.4 + .5 * p) + ')'); }
    cx.strokeStyle = '#7dffb8'; cx.lineWidth = 6; cx.beginPath(); cx.arc(0, 0, e.r, 0, 7); cx.stroke();
    cx.lineWidth = 4; for(let i = 0; i < 7; i++){ const a = i * .9; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(Math.cos(a + .2) * e.r * p * .5, Math.sin(a + .2) * e.r * p * .5); cx.lineTo(Math.cos(a) * e.r * p, Math.sin(a) * e.r * p); cx.stroke(); }   // cracking ground
  }else{
    const u = e.t - e.delay, p = clampN(u / .18, 0, 1), q = p - 1, k = Math.max(0, (1 + 2.7 * q * q * q + 1.7 * q * q)) * clampN((e.dur + .35 - u) / .35, 0, 1);
    cx.fillStyle = 'rgba(46,155,102,.35)'; cx.beginPath(); cx.ellipse(0, -2, e.r, 10, 0, 0, 7); cx.fill();
    for(let i = 0; i < 9; i++){ const s = i / 8 - .5, x = s * e.r * 2, h = (62 - Math.abs(s) * 50 + (i % 2) * 14) * k, tx = x - s * 24 + Math.sin(i * 2 + G.t * 3) * 6;
      vine(x, 0, tx, -h, i % 2 ? 18 : -18, 5); if(k > .3 && i % 2) blossom(tx, -h, 7 * Math.min(1, k), G.t + i, '#ff8fc0'); }
  }
  cx.restore();
}
function drawVines(f){   // thorn cage: two braided vines spiral up the held enemy and a rose blooms overhead
  const h = f.h + 6, w = f.w * .5 + 9, sq = 1 + Math.sin(G.t * 8) * .05, open = clampN((h && f.frz) * 4, 0, 1);
  cx.save(); cx.translate(f.x, f.y); cx.lineCap = 'round';
  [0, Math.PI].forEach(ph => [['#241a10', 6], ['#4d7a2e', 3.5]].forEach(c => { cx.strokeStyle = c[0]; cx.lineWidth = c[1];
    for(let i = 0; i < 22; i++){ const a = i * .55 + ph + G.t * .8, b = a + .55; if(Math.cos(a) < -.3) continue;   // the far side is hidden behind the body
      cx.beginPath(); cx.moveTo(Math.sin(a) * w * sq, -i / 22 * h); cx.lineTo(Math.sin(b) * w * sq, -(i + 1) / 22 * h); cx.stroke(); } }));
  for(let i = 0; i < 6; i++){ const s = i % 2 ? 1 : -1, y = -h * (.12 + i * .14); petalAt(s * w * .9, y, s > 0 ? -.3 : 3.44, 10, 2.5, '#f3e6c0'); }   // thorns
  [-1, 1].forEach(s => vine(s * w * 1.5, 2, s * w * .6, -h * .35, -s * 10, 4));   // anchors into the floor
  blossom(0, -h - 7, 13 * open, G.t * 1.5, '#e8559a'); blossom(0, -h - 7, 7 * open, -G.t * 2, '#ffb3cf');
  cx.restore();
}
// ---- VERDANT SANCTUARY: heals the team inside, roots slap enemies out. ----
function stepSanctuary(dt){
  const L = G.vs; if(!L) return;
  for(let i = L.length - 1; i >= 0; i--){
    const e = L[i], src = G.f[e.owner], d = src && src.K.ultimate; e.t += dt;
    if(!d || e.t >= e.dur || src.dead || src.hp <= 0){ L.splice(i, 1); continue; }
    e.x = src.x; e.y = src.y;   // the sanctuary walks with her (it ends if she is KO'd)
    e.slaps.forEach(s => s.t += dt); e.slaps = e.slaps.filter(s => s.t < .35);
    const R = e.R * Math.min(1, e.t / .4);
    G.f.forEach((q, n) => {
      if(q.dead || q.hp <= 0) return;
      e.cd[n] = (e.cd[n] || 0) - dt;
      if(Math.abs(q.x - e.x) > R + q.w / 2 || q.y < e.y - 170 || q.y > e.y + 40) return;
      if(q.team === e.team){ q.hp = Math.min(q.max, q.hp + d.heal * dt); return; }
      if(q.capturedBy != null) return;
      const out = Math.sign(q.x - e.x) || 1;
      q.x = clampN(q.x + out * Math.min(d.push * dt, Math.max(0, R + q.w / 2 + 2 - Math.abs(q.x - e.x))), q.w / 2, W - q.w / 2);   // PUSH: carried out to the edge, faster than anyone can walk in (armored too)
      q.vx = out * d.push * .5;
      if(e.cd[n] > 0) return;
      e.cd[n] = d.again; e.slaps.push({x:q.x - e.x, y:q.y - e.y, out, t:0});
      const vy = q.vy; q.inv = 0; hurt(q, {c:src.c, A:skillA(d, {hid:++HID, time:.3, cd:.3}), face:out, src}); q.vy = Math.max(q.vy, Math.min(0, vy)); q.vx = out * d.push;   // no pop-up: they slide back, they do not bounce
    });
  }
}
function petalAt(x, y, a, len, w, col){ cx.save(); cx.translate(x, y); cx.rotate(a); cx.fillStyle = col; cx.beginPath(); cx.moveTo(0, 0); cx.quadraticCurveTo(len * .45, -w, len, 0); cx.quadraticCurveTo(len * .45, w, 0, 0); cx.fill(); cx.restore(); }
function blossom(x, y, r, spin, col){ for(let i = 0; i < 5; i++) petalAt(x, y, spin + i * 1.2566, r, r * .55, col); cx.fillStyle = '#ffe08a'; cx.beginPath(); cx.arc(x, y, r * .28, 0, 7); cx.fill(); }
function drawSanctuary(e){   // a giant living lotus that blooms under her feet and travels with her
  const src = G.f[e.owner], g = Math.min(1, e.t / .5) * Math.max(0, Math.min(1, (e.dur - e.t) / .5)), R = e.R * g, t = G.t;
  if(R <= 1 || !src) return;
  cx.save(); cx.translate(src.x, src.y); cx.lineCap = 'round';
  const beam = cx.createLinearGradient(0, 0, 0, -150); beam.addColorStop(0, 'rgba(110,255,180,' + .28 * g + ')'); beam.addColorStop(1, 'rgba(110,255,180,0)');
  cx.fillStyle = beam; cx.beginPath(); cx.moveTo(-R, 0); cx.lineTo(-R * .55, -150); cx.lineTo(R * .55, -150); cx.lineTo(R, 0); cx.fill();
  cx.save(); cx.scale(1, .17);   // flat on the ground: petals and rune rings
  [[1, 12, .25, 'rgba(46,155,102,.6)'], [.72, 10, -.4, 'rgba(255,143,192,.6)'], [.45, 8, .6, 'rgba(255,224,138,.75)']].forEach(p => { for(let i = 0; i < p[1]; i++) petalAt(0, 0, t * p[2] + i / p[1] * 6.283, R * p[0], R * p[0] * .3, p[3]); });
  cx.strokeStyle = '#bfffd9'; cx.lineWidth = 5; cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.stroke();
  cx.setLineDash([14, 18]); cx.lineDashOffset = -t * 60; cx.strokeStyle = '#ffe08a'; cx.beginPath(); cx.arc(0, 0, R * .86, 0, 7); cx.stroke(); cx.setLineDash([]);
  const k = (t * .8) % 1; cx.strokeStyle = 'rgba(255,255,255,' + (1 - k) + ')'; cx.beginPath(); cx.arc(0, 0, R * k, 0, 7); cx.stroke();   // healing pulse
  cx.restore();
  for(let i = 0; i < 18; i++){ const u = (t * .45 + i * .137) % 1, x = Math.sin(i * 12.9) * R * .9 + Math.sin(t * 2 + i) * 8; petalAt(x, -u * 110, t * 2 + i, 7 * (1 - u * .5) * g, 3, i % 3 ? 'rgba(140,255,185,' + (1 - u) + ')' : 'rgba(255,170,210,' + (1 - u) + ')'); }
  [-1, 1].forEach(s => { const sw = Math.sin(t * 2 + s) * 6; vine(s * R, 0, s * R * .92 + sw, -54 * g, s * 18, 5); blossom(s * R * .92 + sw, -56 * g, 11 * g, t * s, '#ff8fc0'); });
  e.slaps.forEach(q => { const k = Math.sin(Math.min(1, q.t / .3) * Math.PI), bx = e.x + q.x - src.x - q.out * 30, tx = bx + q.out * 46 * k, ty = q.y + e.y - src.y - 30 * k - 4; vine(bx, 0, tx, ty, -q.out * 22, 7); blossom(tx, ty, 10 * k, t * 6, '#ffb3cf'); });
  cx.restore();
}
function stepHeroEntities(dt){ stepRoots(dt); stepSanctuary(dt); stepNature(dt); stepThorns(dt); stepScythes(dt); stepWisps(dt); stepCreeperPassive(dt); stepCarts(dt); stepCreepers(dt); stepPortals(dt); stepCreative(dt); stepFinalCmd(dt); }

// ---- drawing ----
let CRP_TEX = null;
function creeperTex(){   // the creeper in SIDE view: 8x8 head (the face shows on the front edge), 4x12 body, 4x6 legs. Green noise with grey flecks, drawn once.
  if(CRP_TEX) return CRP_TEX;
  const mk = (w, h, face) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); let sd = w * 131 + h * 17;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){ const r = rnd(); g.fillStyle = r < .12 ? '#9aa39a' : r < .3 ? '#2f8f2a' : r < .55 ? '#4fb83a' : r < .8 ? '#69cf4f' : '#3e9f32'; g.fillRect(x, y, 1, 1); }
    if(face){ g.fillStyle = '#0a0f0a'; [[7,2],[7,3],[6,4],[7,4],[6,5],[7,5],[5,6],[6,6],[7,6],[6,7],[7,7]].forEach(([x, y]) => g.fillRect(x, y, 1, 1)); }   // eye + mouth, seen edge-on at the front
    return c;
  };
  return CRP_TEX = {head:mk(8, 8, true), body:mk(4, 12), leg:mk(4, 6)};
}
function drawCreeper(c){
  const T = creeperTex(), u = 2, fl = Math.floor(c.t * (3 + 9 * (c.t / c.life)) * 2) % 2 === 0 && c.t > c.spawn;   // blinks white / normal, faster and faster
  const walk = c.gr && Math.abs(c.vx) > 20 ? Math.sin(G.t * 16) * 1.8 : 0, pop = c.t < c.spawn ? 1 - Math.pow(1 - c.t / c.spawn, 2) : 1, bulge = Math.max(0, (c.t - c.life + 1) / 1) * .12;
  cx.save(); cx.translate(c.x, c.y); cx.scale(c.face * (1 + bulge) * pop, (1 + bulge * .6) * pop); cx.imageSmoothingEnabled = false;
  cx.fillStyle = 'rgba(0,0,0,.28)'; cx.beginPath(); cx.ellipse(0, 1, 9 * u, 2.5, 0, 0, 7); cx.fill();
  const parts = [[T.leg, -4 * u, -6 * u + walk, 4 * u, 6 * u], [T.leg, 0, -6 * u - walk, 4 * u, 6 * u], [T.body, -2 * u, -18 * u, 4 * u, 12 * u], [T.head, -4 * u, -26 * u, 8 * u, 8 * u]];
  parts.forEach(p => cx.drawImage(p[0], p[1], p[2], p[3], p[4]));
  if(fl){ cx.fillStyle = 'rgba(255,255,255,.78)'; parts.forEach(p => cx.fillRect(p[1], p[2], p[3], p[4])); }
  cx.restore();
}
function drawTntBlock(x, y, s, flash){   // one TNT block, (x, y) = bottom centre
  cx.fillStyle = flash ? '#ffffff' : '#d9362b'; cx.fillRect(x - s / 2, y - s, s, s);
  cx.fillStyle = flash ? '#ffdede' : '#f3efe6'; cx.fillRect(x - s / 2, y - s * .66, s, s * .34);
  cx.strokeStyle = '#2a0a08'; cx.lineWidth = 1.2; cx.strokeRect(x - s / 2, y - s, s, s);
  cx.fillStyle = '#1a1a1a'; cx.font = '800 ' + Math.round(s * .3) + 'px system-ui'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('TNT', x, y - s * .49);
}
function drawCart(c){
  const a = Math.min(c.x0, c.x1), b = Math.max(c.x0, c.x1), prog = Math.min(1, c.t / c.lay), al = c.st ? Math.max(0, c.fade / .7) : 1;
  const e = c.dir > 0 ? a + (b - a) * prog : b - (b - a) * prog, r0 = c.dir > 0 ? a : e, r1 = c.dir > 0 ? e : b;
  cx.save(); cx.globalAlpha = al;
  for(let x = r0; x < r1; x += 13){ cx.fillStyle = '#6b4a2a'; cx.fillRect(x, c.y, 4, 5); }   // sleepers
  cx.fillStyle = '#b9bec9'; cx.fillRect(r0, c.y - 1, r1 - r0, 2.5);                              // the rail
  if(c.blk){ cx.fillStyle = '#e8c15a'; for(let k = 0; k <= 2; k++){ const bx = c.dir > 0 ? a + k * c.blk : b - k * c.blk; if(bx >= r0 - 1 && bx <= r1 + 1) cx.fillRect(bx - 1, c.y - 4, 2, 4); } }   // a gold post at every block of rail
  if(!c.st && c.t >= c.lay){
    const x = c.x, fl = Math.floor(G.t * 10) % 2 === 0;
    cx.fillStyle = '#2b2f38'; cx.beginPath(); cx.arc(x - 10, c.y - 4, 4, 0, 7); cx.arc(x + 10, c.y - 4, 4, 0, 7); cx.fill();   // wheels
    cx.fillStyle = '#8a909c'; cx.beginPath(); cx.moveTo(x - 17, c.y - 20); cx.lineTo(x + 17, c.y - 20); cx.lineTo(x + 13, c.y - 6); cx.lineTo(x - 13, c.y - 6); cx.closePath(); cx.fill();
    cx.strokeStyle = '#3b4049'; cx.lineWidth = 1.5; cx.stroke();
    drawTntBlock(x, c.y - 20, 24, fl);   // ONE TNT block, blinking
  }
  cx.restore();
}
function drawPortal(p){
  const k = Math.min(1, p.t / .3) * Math.min(1, (p.life - p.t) / .35);   // opens / closes
  [[p.ax, p.ay], [p.bx, p.by]].forEach(([x, y]) => {
    const w = 44 * k, h = 76 * k; if(w < 2) return;
    cx.save(); cx.translate(x, y);
    const g = cx.createRadialGradient(0, -h / 2, 2, 0, -h / 2, h * .6); g.addColorStop(0, 'rgba(210,140,255,.95)'); g.addColorStop(.6, 'rgba(110,30,200,.85)'); g.addColorStop(1, 'rgba(50,10,110,.8)');
    cx.fillStyle = g; cx.fillRect(-w / 2 + 7, -h + 7, w - 14, h - 14);
    cx.save(); cx.beginPath(); cx.rect(-w / 2 + 7, -h + 7, w - 14, h - 14); cx.clip();   // the swirl: moving stripes + sparkles
    cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 2;
    for(let s = 0; s < 5; s++){ const yy = -h + ((G.t * 40 + s * 17) % (h - 14)) + 7; cx.beginPath(); cx.moveTo(-w / 2, yy); cx.quadraticCurveTo(0, yy + Math.sin(G.t * 5 + s) * 8, w / 2, yy); cx.stroke(); }
    cx.restore();
    cx.fillStyle = '#14081f';   // obsidian frame
    cx.fillRect(-w / 2, -h, w, 7); cx.fillRect(-w / 2, -7, w, 7); cx.fillRect(-w / 2, -h, 7, h); cx.fillRect(w / 2 - 7, -h, 7, h);
    cx.strokeStyle = '#3a1d5c'; cx.lineWidth = 1; cx.strokeRect(-w / 2, -h, w, h);
    cx.restore();
  });
}
function drawCM(e){   // Creative Mode props
  cx.save(); cx.translate(e.x, e.y);
  if(e.k === 'tnt'){ const fl = Math.floor(e.t * 14) % 2 === 0, s = 26 * (1 + .08 * Math.sin(e.t * 30)); drawTntBlock(0, 0, s, fl); }
  else if(e.k === 'anvil'){   // dark iron anvil
    cx.fillStyle = '#2b2d33'; cx.fillRect(-14, -26, 28, 8); cx.fillRect(-8, -18, 16, 8); cx.fillRect(-12, -10, 24, 6); cx.fillRect(-16, -4, 32, 4);
    cx.fillStyle = '#4a4d57'; cx.fillRect(-14, -26, 28, 3); cx.strokeStyle = '#0d0e11'; cx.lineWidth = 1; cx.strokeRect(-14, -26, 28, 8);
  }else if(e.k === 'piston'){
    const out = e.p * 30, dir = e.dir, a = Math.min(1, e.t / .25);
    cx.globalAlpha = a; cx.scale(-dir, 1);   // the head points toward Herobrine's side
    cx.fillStyle = '#7c6a4c'; cx.fillRect(-14, -28, 28, 28); cx.fillStyle = '#9a8962'; cx.fillRect(-14, -28, 28, 6);   // wooden base
    cx.fillStyle = '#6d727c'; cx.fillRect(-14, -28, 8, 28);
    cx.fillStyle = '#c9ccd4'; cx.fillRect(10 + out - 16, -26, 4, 24);                                                 // the shaft
    cx.fillStyle = '#5d9a3a'; cx.fillRect(14 + out - 4, -28, 10, 28);                                                 // sticky head (slime green)
    cx.fillStyle = '#f4f0ff'; cx.fillRect(24 + out, -16, 18, 4); cx.fillStyle = '#c86bff'; cx.fillRect(40 + out, -17, 4, 6);   // END ROD: white rod, violet tip
  }else if(e.k === 'dispenser'){
    const a = Math.min(1, e.t / .25), dir = Math.sign(G.f[e.owner] && G.f[e.owner].x - e.x) || 1;
    cx.globalAlpha = a; cx.fillStyle = '#7a7d86'; cx.fillRect(-15, -30, 30, 30); cx.strokeStyle = '#2a2c31'; cx.lineWidth = 1.5; cx.strokeRect(-15, -30, 30, 30);
    cx.fillStyle = '#4a4d55'; cx.fillRect(-9, -24, 18, 18); cx.fillStyle = '#111'; cx.beginPath(); cx.arc(0, -15, 5, 0, 7); cx.fill();   // the dark muzzle
  }
  cx.restore();
}
function drawArrow(a){
  const ang = Math.atan2(a.vy, a.vx); cx.save(); cx.translate(a.x, a.y); cx.rotate(ang);
  cx.strokeStyle = '#8a6a3a'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(-12, 0); cx.lineTo(8, 0); cx.stroke();
  cx.fillStyle = '#c9ccd4'; cx.beginPath(); cx.moveTo(8, -3); cx.lineTo(14, 0); cx.lineTo(8, 3); cx.closePath(); cx.fill();
  cx.fillStyle = '#eee'; cx.fillRect(-13, -3, 4, 6); cx.restore();
}
function drawFinalCmd(){   // screen space: the Minecraft chat bar typing /kill @e, and the death messages in the bottom-left
  const w = view.w, h = view.h;
  G.f.forEach(f => {
    const F = f.fcmd; if(!F || F.done) return;
    const bw = Math.min(520, w * .9), n = Math.min(FC_TEXT.length, Math.floor(F.t / (F.dur * .72) * (FC_TEXT.length + 1))), cur = Math.floor(G.t * 3) % 2 === 0 ? '_' : '';
    cx.save(); cx.fillStyle = 'rgba(0,0,0,.72)'; cx.fillRect(w / 2 - bw / 2, h - 52, bw, 28); cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 1; cx.strokeRect(w / 2 - bw / 2, h - 52, bw, 28);
    cx.fillStyle = '#fff'; cx.font = '700 16px Consolas, "Courier New", monospace'; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillText(FC_TEXT.slice(0, n) + cur, w / 2 - bw / 2 + 10, h - 38); cx.restore();
  });
  if(G.chat) G.chat.forEach((c, i) => { const a = Math.max(0, Math.min(1, (5 - c.t) / .8)); cx.save(); cx.globalAlpha = a; cx.fillStyle = 'rgba(0,0,0,.6)'; cx.font = '600 13px system-ui'; const tw = cx.measureText(c.txt).width; cx.fillRect(10, h - 130 - i * 22, tw + 12, 20); cx.fillStyle = '#fff'; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillText(c.txt, 16, h - 120 - i * 22); cx.restore(); });
}
// ---- ULTIMATE CUTSCENE (every hero): the camera zooms onto the caster, time slows, letterbox bars + the ULTIMATE NAME slide in. G.cine = {idx, name, who, col, t, dur} (plain data: online guests draw it from the snapshot) ----
function startCine(f, d){ if(G.cine) return; G.cine = {idx:f.idx, name:d.name || 'ULTIMATE', who:f.c.name, col:f.c.color, t:0, dur:1.7}; }
const cineK = () => { const C = G.cine; if(!C) return 0; const x = Math.max(0, Math.min(1, Math.min(C.t / .3, (C.dur - C.t) / .4))); return x * x * (3 - 2 * x); };   // 0..1 smooth in / out
function drawCine(){
  const C = G.cine; if(!C) return; const k = cineK(), w = view.w, h = view.h, bar = h * .11 * k;
  cx.save(); cx.fillStyle = 'rgba(0,0,0,' + (.25 * k) + ')'; cx.fillRect(0, 0, w, h);
  cx.fillStyle = '#000'; cx.fillRect(0, 0, w, bar); cx.fillRect(0, h - bar, w, bar);   // letterbox
  const sl = (1 - Math.min(1, C.t / .45)) , ox = -sl * w * .35, fs = Math.round(Math.min(h * .12, w * .09));
  cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.globalAlpha = Math.min(1, k * 1.4);
  cx.font = '800 ' + Math.round(fs * .3) + 'px system-ui'; cx.fillStyle = 'rgba(255,255,255,.85)'; cx.fillText(C.who + '  -  ULTIMATE', w / 2 + ox, h * .74);
  cx.font = '900 ' + fs + 'px system-ui'; cx.lineJoin = 'round'; cx.lineWidth = Math.max(4, fs * .1); cx.strokeStyle = '#000'; cx.strokeText(C.name, w / 2 + ox, h * .74 + fs * .62);
  cx.shadowColor = C.col; cx.shadowBlur = 26; cx.fillStyle = C.col === '#ffffff' ? '#f4f0ff' : C.col; cx.fillText(C.name, w / 2 + ox, h * .74 + fs * .62); cx.shadowBlur = 0;
  cx.restore();
}
// ---- DEADEYE SNIPER (Caliber held key): hold ATK = he kneels, raises the rifle and you AIM it. After d.aim s the shot is READY; let go = fire. Let go earlier = nothing fires. ----
// hold:{kind:'sniper', after, kneel, aim, turn, cd, cancelCd, recover, shot:{r, speed, life, dmg, kbx, kby, stunx, shake, hitstop}} in skills.js.
// f.snipe = {t, ph:'aim'|'recover', ready, ang, rt, err, botRel}. ang = rifle elevation in radians (0 = level, + = up), the side he faces comes from f.face. art.js reads f.snipe to pose him and draw the laser.
// He is rooted (no walking / jumping / dropping, normal attacks blocked). The bullet is its own projectile: it does NOT use the Bullet Chamber magazine and is NOT blocked by the reload.
// f.snCd = the sniper's own cooldown (starts when he FIRES, hit or miss; a cancelled aim only costs d.cancelCd). f.snLock = ATK must be let go before a new aim can start.
const SN_MIN = -.95, SN_MAX = 1.35;                                       // lowest / highest rifle angle (rad)
const snipeDefer = f => { const d = f.K.hold; if(!d || f.A.skill || !f.in.held || f.in.dragB || f.heldT >= d.after) return false; return d.kind === 'sniper' ? !f.snLock && f.snCd <= 0 : d.kind === 'gale' ? !f.glLock && f.glCd <= 0 : false; };   // (Alaric's Gale Piercer shares it: the first arrow waits until we know ATK is a tap, not a hold)   // ATK just went down: hold back the first pistol shot until we know it is a tap and not a hold (so starting a snipe never wastes a magazine bullet)
function sniperEnd(f, cd){
  f.snipe = null; f.snLock = true;
  if(f.A && f.A.skill === 'sniper'){ f.atk = 0; f.A = f.base || f.K.basic; }
  f.atkCd = Math.max(f.atkCd, .25); f.snCd = Math.max(f.snCd || 0, cd || 0); f.comboT = 0;
}
function sniperFire(f, S, d){
  const sh = d.shot, hw = f.handW && f.handW.S, ca = Math.cos(S.ang), sa = Math.sin(S.ang);
  const x = hw ? hw.x : f.x + f.face * 26 * ca, y = hw ? hw.y : f.y - 24 - 26 * sa;
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:sh.dmg, kbx:sh.kbx, kby:sh.kby, stunx:sh.stunx, shake:sh.shake, hitstop:sh.hitstop, noSlash:true, step:0, snipe:true, head:sh.head, popTxt:sh.popTxt, freeze:sh.freeze, shatter:sh.shatter, hid:++HID};
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x, y, vx:f.face * ca * sh.speed, vy:-sa * sh.speed, r:sh.r, life:sh.life, age:0, kind:'sniper', cl:0, crit:false});
  G.rings.push({x, y, life:.22}); G.shake = Math.max(G.shake, .18);
  CFX.beam(x, y, x + f.face * ca * 1100, y - sa * 1100, .28, 3.4, '#fff3cc'); CFX.screen(.07, .07);   // a long tracer line along the whole shot + a white blink
  CFX.muzzle(x, y, f.face, 2); CFX.ring(x, y, 6, 64, .32, '#ffd77a', 3); CFX.ring(f.x, f.y, 8, 66, .36, '#d8c9a0', 2.5, .22); for(let i = 0; i < 3; i++) CFX.casing(f.x, f.y - 24, -f.face * CFX.rnd(40, 160), CFX.rnd(-380, -220));   // rifle blast + dust + brass
  for(let i = 0; i < 12; i++){ G.parts.push({x, y, vx:f.face * ca * (200 + Math.random() * 500) + (Math.random() - .5) * 120, vy:-sa * (200 + Math.random() * 300) + (Math.random() - .5) * 160, life:.3, col:i % 2 ? '#ffd27a' : '#7ffff0'}); }
}
function sniperStep(f, dt){
  const d = f.K.hold, i = f.in;
  f.heldT = i.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;
  if(!i.held) f.snLock = false;
  if(f.snCd > 0) f.snCd = Math.max(0, f.snCd - dt);
  const S = f.snipe;
  if(S){
    if(f.stun > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.hk || f.shd || f.uent || !f.gr || !f.A || f.A.skill !== 'sniper'){ sniperEnd(f, d.cancelCd); return; }   // hit / caught / lost the floor: the aim is cancelled
    S.t += dt; S.kn = Math.min(1, S.t / d.kneel); S.k = Math.min(1, S.t / (d.kneel + d.aim)); f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.aqB = 0; f.vx = 0;                       // f.atk is only a "pose is on" flag: art.js poses him from f.snipe
    if(S.ph === 'recover'){ S.rt += dt / d.recover; if(S.rt >= 1) sniperEnd(f, 0); return; }
    const o = f.cur;
    if(f.pl){                                                                                    // A HUMAN (you / the online opponent): joystick / ATK drag aim directly, keys tilt and turn
      const v = i.aim;
      if(v){
        if(Math.abs(v.x) > .35) f.face = Math.sign(v.x);
        const tg = Math.max(SN_MIN, Math.min(SN_MAX, Math.atan2(-v.y, Math.max(Math.abs(v.x), .02)))), st = d.turn * dt;
        S.ang += Math.max(-st, Math.min(st, tg - S.ang));
      }else{
        if(i.r - i.l) f.face = i.r - i.l;
        S.ang = Math.max(SN_MIN, Math.min(SN_MAX, S.ang - (i.ay || 0) * d.turn * .6 * dt));
      }
    }else if(o){                                                                                        // BOT: swings the rifle toward the enemy (a little off, less off on Hard)
      const dx = o.x - f.x;
      if(Math.abs(dx) > 20) f.face = Math.sign(dx);
      const tg = Math.max(SN_MIN, Math.min(SN_MAX, Math.atan2(-((o.y - o.h / 2) - (f.y - 26)), Math.abs(dx)) + S.err)), st = d.turn * .6 * dt;
      S.ang += Math.max(-st, Math.min(st, tg - S.ang));
      if(!S.ready && Math.abs(dx) < 90) i.held = false;                                                 // enemy walked up to him: gives up
      if(S.ready && G.t >= S.botRel) i.held = false;                                                    // lets go a moment after the lock
    }
    if(!S.ready && S.t >= d.kneel + d.aim){                                                             // LOCKED: the shot is ready
      S.ready = true; G.rings.push({x:f.x + f.face * 20, y:f.y - 26, life:.3}); G.pops.push({x:f.x, y:f.y - f.h - 30, txt:d.lockTxt || 'LOCKED', life:.6});
      CFX.ring(f.x + f.face * 22, f.y - 26, 50, 6, .32, '#ffd77a', 2.5); CFX.flash(f.x + f.face * 22, f.y - 26, 18, .18);   // lock-on: a ring closes in on the muzzle
    }
    if(!i.held){
      if(S.ready){ sniperFire(f, S, d); S.ph = 'recover'; S.rt = 0; f.snCd = d.cd; }                    // fire: the cooldown starts now, hit or miss
      else sniperEnd(f, d.cancelCd);                                                                    // too early: nothing is fired
    }
    return;
  }
  if(i.held && !f.snLock && f.heldT >= d.after && f.snCd <= 0 && f.gr && f.stun <= 0 && !f.slaughter && !f.hk && !f.rush && !f.sc && !f.shd && !f.uent && !f.onsl && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    const o = f.cur;
    const S = f.snipe = {t:0, kn:0, k:0, ph:'aim', ready:false, rt:0, ang:0, err:(Math.random() - .5) * 2 * (G.cfg.difficulty === 'Easy' ? .2 : G.cfg.difficulty === 'Hard' ? .04 : .1), botRel:G.t + d.kneel + d.aim + .1 + Math.random() * .5};
    if(o && (o.x - f.x) * f.face > 0) S.ang = Math.max(SN_MIN, Math.min(SN_MAX, Math.atan2(-((o.y - o.h / 2) - (f.y - 26)), Math.abs(o.x - f.x))));   // the rifle starts pointing at the enemy (then it is yours to steer)
    startSkillA(f, skillA(d, {time:1, root:true, noSlash:true, snipe:S}));
    f.atk = .5; f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0; f.vx = 0;
  }
}
// ---- ALARIC (Silver Moon Sentinel): WIND'S GUIDANCE passive + GALE PIERCER held key. Numbers + full description: characters/alaric/skills.js ----
// passive {kind:'wind', max, speed, dmg, kb, burst, gburst}: f.wg = Wind charges (0..max), f.wgRdy = FULL (the next arrow is empowered). f.wgKey = id of the last attack that gave a charge (one attack = one charge, even a piercing one).
function windGain(f, n){
  const P = f.K.passive; if(!P || P.kind !== 'wind' || f.wgRdy) return;
  f.wg = Math.min(P.max, f.wg + (n || 1));
  for(let i = 0; i < 4; i++) G.parts.push({x:f.x + (Math.random() - .5) * 16, y:f.y - f.h - 12, vx:(Math.random() - .5) * 120, vy:-40 - Math.random() * 80, life:.35, col:i % 2 ? '#e8fbff' : '#8fe3ff'});
  if(f.wg >= P.max){ f.wgRdy = true; G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'WIND READY', life:.9}); G.rings.push({x:f.x, y:f.y - f.h / 2, life:.3}); CFX.ring(f.x, f.y - f.h / 2, 10, 46, .35, '#bff5e6', 2.5); }
}
function windHit(src, o, A, P){   // runs inside every hit that lands (hurt -> onLanded)
  if(A.wind || A.noWind || src === o) return;                                  // an empowered arrow / a gust never gives a charge
  if(A.hid && src.wgKey === A.hid) return;                                      // the same piercing arrow hit a second enemy: still ONE attack
  src.wgKey = A.hid || 0; windGain(src, 1);
}
function windTake(f){   // an arrow is leaving NOW: FULL charges = it is empowered and ALL charges are used. Returns the passive numbers, or null.
  const P = f.K.passive; if(!P || P.kind !== 'wind' || !f.wgRdy) return null;
  f.wgRdy = false; f.wg = 0;
  G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'WINDBORNE', life:.7});
  CFX.ring(f.x, f.y - f.h / 2, 8, 40, .3, '#e8fbff', 2.5);
  return P;
}
function windBurst(s, o, big){   // the gust where an empowered arrow lands. Small (basic arrow): also shoves + hurts every OTHER enemy close to the impact. big (Gale Piercer, at each enemy it passes): looks + shove only (the arrow hits them all anyway).
  const src = G.f[s.idx], P = src && src.K.passive; if(!P || P.kind !== 'wind') return;
  const B = big ? P.gburst : P.burst, x = s.x, y = s.y;
  G.shake = Math.max(G.shake, big ? .22 : .16); CFX.ring(x, y, 6, B.r, .3, '#e8fbff', 3); CFX.ring(x, y, 3, B.r * .6, .22, '#8fe3ff', 2);
  for(let i = 0; i < (big ? 14 : 10); i++){ const an = Math.random() * 6.283, sp = 180 + Math.random() * 380; G.parts.push({x, y, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, life:.3 + Math.random() * .2, col:i % 3 ? '#e8fbff' : '#bff5e6'}); }
  if(big) return;
  G.f.forEach(q => {
    if(q === o || q.team === src.team || q.dead || q.inv > 0 || q.capturedBy != null) return;
    if(Math.hypot(q.x - x, (q.y - q.h / 2) - y) > B.r + q.w / 2) return;
    const A = {time:.2, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:B.dmg, kbx:B.kbx, kby:B.kby, stunx:B.stunx || 1, shake:.4, hitstop:0, noSlash:true, noWind:true, step:0, hid:++HID};
    hurt(q, {c:s.c, A, face:Math.sign(q.x - x) || 1, src});
  });
}
// GALE PIERCER (hold.kind 'gale'): f.gale = {t, k (gather 0..1), kn (draw-in 0..1), ph:'aim'|'recover', ready, rt, ang, err, botRel}. ang = WORLD aim angle in radians (0 = right, + = up, PI = left): the whole circle. f.face follows its left / right side.
// He is rooted while he gathers (no walking / jumping / skills / basic arrows). f.glCd = the held key's own cooldown (starts when the arrow LEAVES; a too-early release only costs d.cancelCd). f.glLock = ATK must be let go before a new gather can start.
const TAU = Math.PI * 2, angNorm = a => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
function galeEnd(f, cd){
  f.gale = null; f.glLock = true;
  if(f.A && f.A.skill === 'gale'){ f.atk = 0; f.A = f.base || f.K.basic; }
  f.atkCd = Math.max(f.atkCd, .25); f.glCd = Math.max(f.glCd || 0, cd || 0); f.comboT = 0;
}
function galeFire(f, S, d){
  const sh = d.shot, hw = f.handW && f.handW.N, ca = Math.cos(S.ang), sa = Math.sin(S.ang), WI = windTake(f);
  const x = hw ? hw.x + ca * 8 : f.x + f.face * 22 + ca * 8, y = hw ? hw.y - sa * 8 : f.y - 32 - sa * 8, sp = sh.speed * (WI ? WI.speed : 1);
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:sh.dmg * (WI ? WI.dmg : 1), kbx:sh.kbx * (WI ? WI.kb : 1), kby:sh.kby, stunx:sh.stunx, shake:sh.shake, hitstop:sh.hitstop, noSlash:true, step:0, gale:true, wind:!!WI, hid:++HID};
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x, y, vx:ca * sp, vy:-sa * sp, r:WI ? sh.r * 1.3 : sh.r, life:sh.life * (WI ? 1.12 : 1), age:0, kind:'gale', cl:0, crit:false, pierce:true, hit:[], n:0, emp:!!WI, wind:!!WI});
  G.rings.push({x, y, life:.22}); G.shake = Math.max(G.shake, .2);
  CFX.beam(x, y, x + ca * 900, y - sa * 900, .22, WI ? 4.6 : 3.2, WI ? '#bff5e6' : '#e8fbff'); CFX.screen(.06, .06);
  CFX.ring(x, y, 4, WI ? 78 : 60, .3, '#e8fbff', 3); CFX.ring(x, y, 2, 36, .2, '#8fe3ff', 2); CFX.flash(x, y, 20, .14);
  for(let i = 0; i < 14; i++) G.parts.push({x, y, vx:ca * (200 + Math.random() * 600) + (Math.random() - .5) * 200, vy:-sa * (200 + Math.random() * 600) + (Math.random() - .5) * 200, life:.3, col:i % 3 ? '#e8fbff' : '#8fe3ff'});
  for(let i = 1; i <= 5; i++) CFX.ring(x + ca * i * 110, y - sa * i * 110, 4, 22 + i * 7 + (WI ? 14 : 0), .16 + i * .035, i % 2 ? '#e8fbff' : '#8fe3ff', 2);   // sonic rings spread along the shot's line
  for(let i = 0; i < 12; i++) G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y - 2, vx:(i < 6 ? -1 : 1) * (200 + Math.random() * 380), vy:-20 - Math.random() * 70, life:.45, col:'#d7eef5'});   // recoil: a puff of dust both ways
  G.shake = Math.max(G.shake, WI ? .32 : .24); if(WI) CFX.flash(x, y, 34, .2);
  f.vx = -ca * 90;                                                                               // the release pushes him back a little
}
function galePierce(s){   // one small step of a Gale Piercer arrow: ignores walls, damages every enemy it overlaps ONCE (each enemy pierced takes `decay` less, never below `floor`), never stops
  const src = G.f[s.idx], d = src && src.K.hold, sh = d && d.shot; if(!sh) return;
  const wall = G.P.some(q => q.type === 'solid' && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h);
  if(wall && !s.inW) CFX.ring(s.x, s.y, 3, 26, .2, '#e8fbff', 2);                              // a puff of wind where it slips through a wall
  s.inW = wall;
  G.f.forEach(q => {
    if(q.team === s.team || q.dead || q.inv > 0 || q.capturedBy != null || s.hit.includes(q.idx)) return;
    if(!(s.x + s.r > q.x - q.w / 2 && s.x - s.r < q.x + q.w / 2 && s.y + s.r > q.y - q.h && s.y - s.r < q.y)) return;
    s.hit.push(q.idx);
    const k = Math.max(sh.floor, 1 - sh.decay * s.n), hA = {...s.A, dmg:s.A.dmg * k};         // same A.hid for every enemy: it is ONE attack (one Wind charge)
    s.n++;
    { const sx = Characters.artOf(s.id).shotHit; if(sx) sx(s, q, G); }
    if(s.n > 1) G.pops.push({x:q.x, y:q.y - q.h - 38, txt:'PIERCED x' + s.n, life:.8});
    hurt(q, {c:s.c, A:hA, face:Math.abs(s.vx) > 30 ? Math.sign(s.vx) : (Math.sign(q.x - s.x) || 1), src});
    if(s.A.wind) windBurst(s, q, true);                                                        // empowered: a bigger gust at every enemy it passes
  });
}
function galeStep(f, dt){
  const d = f.K.hold, i = f.in;
  f.heldT = i.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;
  if(!i.held) f.glLock = false;
  if(f.glCd > 0) f.glCd = Math.max(0, f.glCd - dt);
  const S = f.gale;
  if(S){
    if(f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.hk || f.shd || f.uent || !f.gr || !f.A || f.A.skill !== 'gale'){ galeEnd(f, d.cancelCd); return; }   // hit / frozen / caught / lost the floor: the gathering is cancelled
    S.t += dt; S.kn = Math.min(1, S.t / .16); S.k = Math.min(1, S.t / d.charge); f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.aqB = 0; f.vx = 0;   // f.atk is only a "pose is on" flag: art.js poses him from f.gale
    if(S.ph === 'recover'){ S.rt += dt / d.recover; if(S.rt >= 1) galeEnd(f, 0); return; }
    const o = f.cur;
    if(f.pl){                                                                                    // A HUMAN (you / the online opponent): joystick / ATK drag / mouse aim the whole circle, keys tilt and turn
      const v = i.aim;
      if(v && Math.hypot(v.x, v.y) > .05){
        const tg = Math.atan2(-v.y, v.x), st = d.turn * dt; S.ang = angNorm(S.ang + Math.max(-st, Math.min(st, angNorm(tg - S.ang))));
      }else{
        const dk = i.r - i.l; if(dk && dk !== f.face){ f.face = dk; S.ang = angNorm(Math.PI - S.ang); }   // A / D = turn round
        let el = Math.atan2(Math.sin(S.ang), Math.abs(Math.cos(S.ang)));                       // elevation -90..90 deg on the side he faces: W / S tilt it
        el = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, el - (i.ay || 0) * d.turn * .6 * dt)); S.ang = f.face > 0 ? el : angNorm(Math.PI - el);
      }
    }else if(o){                                                                                 // BOT: swings the bow toward the enemy (a little off, less off on Hard)
      const dx = o.x - f.x, dy = (o.y - o.h / 2) - (f.y - 28), tg = Math.atan2(-dy, dx) + S.err, st = d.turn * .6 * dt;
      S.ang = angNorm(S.ang + Math.max(-st, Math.min(st, angNorm(tg - S.ang))));
      if(!S.ready && Math.hypot(dx, dy) < 90) i.held = false;                                   // enemy walked up to him: gives up
      if(S.ready && G.t >= S.botRel) i.held = false;                                            // lets go a moment after the glow
    }
    const cs = Math.cos(S.ang); if(cs > .12) f.face = 1; else if(cs < -.12) f.face = -1;        // he faces the side he aims at
    if(Math.random() < dt * (8 + 40 * S.k)) G.parts.push({x:f.x + (Math.random() - .5) * 40, y:f.y - 1, vx:(Math.random() - .5) * (120 + 200 * S.k), vy:-15 - Math.random() * 50, life:.35 + Math.random() * .2, col:Math.random() < .5 ? '#d7eef5' : '#ffffff'});   // dust is blown off the ground as the wind builds
    if(S.k > .25 && Math.random() < dt * 14 * S.k){ const bx = f.handW && f.handW.N ? f.handW.N.x : f.x + f.face * 22, by = f.handW && f.handW.N ? f.handW.N.y : f.y - 32, an = Math.random() * 6.283; G.parts.push({x:bx + Math.cos(an) * 34, y:by + Math.sin(an) * 34, vx:-Math.cos(an) * 160, vy:-Math.sin(an) * 160, life:.2, col:'#e8fbff'}); }   // wind is sucked INTO the bow
    if(!S.ready && S.t >= d.charge){                                                             // READY: the wind is gathered
      S.ready = true; G.rings.push({x:f.x + f.face * 20, y:f.y - 26, life:.3}); G.pops.push({x:f.x, y:f.y - f.h - 30, txt:d.lockTxt || 'READY', life:.6});
      CFX.ring(f.x + f.face * 22, f.y - 26, 50, 6, .32, '#bff5e6', 2.5); CFX.flash(f.x + f.face * 22, f.y - 26, 18, .18);
      CFX.ring(f.x, f.y - 2, 10, 70, .35, '#e8fbff', 2); G.shake = Math.max(G.shake, .08);      // READY: a ripple along the ground + a tiny jolt
      for(let i = 0; i < 10; i++) G.parts.push({x:f.x + (Math.random() - .5) * 20, y:f.y - 2, vx:(i < 5 ? -1 : 1) * (120 + Math.random() * 240), vy:-10 - Math.random() * 40, life:.4, col:'#e8fbff'});
    }
    if(!i.held){
      if(S.ready){ galeFire(f, S, d); S.ph = 'recover'; S.rt = 0; f.glCd = d.cd; }              // fire: the cooldown starts now, hit or miss
      else galeEnd(f, d.cancelCd);                                                                // too early: nothing is fired
    }
    return;
  }
  if(i.held && !f.glLock && f.heldT >= d.after && f.glCd <= 0 && f.gr && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && !f.shd && !f.uent && !f.onsl && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    const o = f.cur, ey = G.cfg.difficulty === 'Easy' ? .16 : G.cfg.difficulty === 'Hard' ? .03 : .08;
    const S2 = f.gale = {t:0, k:0, kn:0, ph:'aim', ready:false, rt:0, ang:f.face > 0 ? 0 : Math.PI, err:(Math.random() - .5) * 2 * ey, botRel:G.t + d.charge + .1 + Math.random() * .5};
    if(o && (o.x - f.x) * f.face > 0) S2.ang = Math.atan2(-((o.y - o.h / 2) - (f.y - 28)), o.x - f.x);   // the bow starts pointing at the enemy (then it is yours to steer)
    startSkillA(f, skillA(d, {time:1, root:true, noSlash:true, gale:S2}));
    f.atk = .5; f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0; f.vx = 0;
  }
}
// ---- ALARIC I: VERDANT SHACKLES. G.vsh = [{id, src, team, m:[fighter idx...], anchor:{x,y}|null, t, dur, range, tn:[tension per link 0..1], fxT}]. Plain numbers only (online guests draw it from the snapshot); only the HOST steps it.
// Members are chained one to the next in the order the arrow hit them. ONE member = he is tethered to the spot where the arrow caught him (anchor). A member can never get further than `range` px (sideways) from the next link,
// but he can still attack, use skills and move inside that range. A frozen / rooted / grabbed member is simply a fixed post: the others are still held by him.
function shackleFree(f){   // leaves every group (KO / respawn); a group that is left with nobody to hold is removed
  if(!G.vsh) return;
  G.vsh.forEach(g => { g.m = g.m.filter(i => i !== f.idx); });
  G.vsh = G.vsh.filter(g => g.m.length > (g.anchor ? 0 : 1));
}
function shackleAdd(s, q, src){
  G.vsh = G.vsh || [];
  const d = src.K.skills.find(k => k.kind === 'shackle') || {dur:6, range:250};
  let g = s.gid ? G.vsh.find(x => x.id === s.gid) : null;
  shackleFree(q);                                                                 // an enemy is only in one group: the newest shackle takes him
  if(!g){ g = {id:++HID, src:s.idx, team:s.team, m:[], anchor:{x:q.x, y:q.y - q.h / 2}, t:0, dur:d.dur, range:d.range, tn:[0, 0, 0, 0, 0, 0], fxT:0}; G.vsh.push(g); s.gid = g.id; }
  else g.anchor = null;                                                           // a 2nd enemy: they hold EACH OTHER now, no anchor
  g.m.push(q.idx);
  G.pops.push({x:q.x, y:q.y - q.h - 40, txt:'SHACKLED', life:.8});
  CFX.ring(q.x, q.y - q.h / 2, 6, 40, .3, '#ffd86b', 2.5); for(let i = 0; i < 10; i++) G.parts.push({x:q.x, y:q.y - q.h / 2, vx:(Math.random() - .5) * 360, vy:(Math.random() - .5) * 360, life:.4, col:i % 2 ? '#7be07a' : '#ffd86b'});
}
function shacklePierce(s){   // one small step of a Verdant Shackles arrow: hits every enemy on its line (each once), stops at a solid wall
  const src = G.f[s.idx]; if(!src) return;
  if(G.P.some(q => q.type === 'solid' && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h)){ s.life = 0; CFX.impact(s.x, s.y, -Math.sign(s.vx || 1), 0, '#b8f08a'); return; }
  G.f.forEach(q => {
    if(q.team === s.team || q.dead || q.inv > 0 || q.capturedBy != null || s.hit.includes(q.idx)) return;
    if(!(s.x + s.r > q.x - q.w / 2 && s.x - s.r < q.x + q.w / 2 && s.y + s.r > q.y - q.h && s.y - s.r < q.y)) return;
    s.hit.push(q.idx); s.n++;
    { const sx = Characters.artOf(s.id).shotHit; if(sx) sx(s, q, G); }
    hurt(q, {c:s.c, A:s.A, face:Math.abs(s.vx) > 30 ? Math.sign(s.vx) : (Math.sign(q.x - s.x) || 1), src});
    if(s.A.wind) windBurst(s, q, true);
    if(!q.dead && q.hp > 0) shackleAdd(s, q, src);
  });
}
function stepShackles(dt){
  if(!G.vsh || !G.vsh.length) return;
  G.vsh.forEach(g => {
    g.t += dt; g.fxT -= dt;
    g.m = g.m.filter(i => { const o = G.f[i]; return o && !o.dead && o.hp > 0; });
    if(g.t >= g.dur || g.m.length < (g.anchor ? 1 : 2)){ g.done = true; return; }
    const fixed = o => o.frz > 0 || o.rootT > 0 || o.capturedBy != null;
    const pts = g.m.map(i => G.f[i]); if(g.anchor) pts.unshift(g.anchor);
    for(let k = 0; k < pts.length - 1; k++){
      const a = pts[k], b = pts[k + 1], cya = a.h ? a.y - a.h / 2 : a.y, cyb = b.y - b.h / 2, dx = b.x - a.x, dy = cyb - cya, R = g.range;
      const hr = Math.sqrt(Math.max(R * R - dy * dy, (R * .35) * (R * .35))), ex = Math.abs(dx) - hr, dir = Math.sign(dx) || 1;
      g.tn[k] = clampN(Math.abs(dx) / hr, 0, 1.2);
      if(ex <= 0) continue;
      const wa = a.h ? (fixed(a) ? 0 : 1) : 0, wb = fixed(b) ? 0 : 1, tot = wa + wb; if(!tot) continue;
      const corr = ex * .6;
      if(wa){ a.x += dir * corr * wa / tot; if(a.vx * dir < 0) a.vx *= .2; }
      if(wb){ b.x -= dir * corr * wb / tot; if(b.vx * dir > 0) b.vx *= .2; }
      if(g.fxT <= 0){ g.fxT = .14; const mx = (a.x + b.x) / 2, my = (cya + cyb) / 2; CFX.ring(mx, my, 3, 22, .2, '#ffd86b', 2); for(let i = 0; i < 4; i++) G.parts.push({x:mx, y:my, vx:(Math.random() - .5) * 240, vy:(Math.random() - .5) * 240, life:.25, col:i % 2 ? '#7be07a' : '#fff3a0'}); }   // max tension: a snap of sparks
    }
  });
  G.vsh = G.vsh.filter(g => !g.done);
}
function drawShackles(){
  (G.vsh || []).forEach(g => {
    const pts = g.m.map(i => G.f[i]).filter(Boolean).map(o => ({x:o.x, y:o.y - o.h / 2, o})); if(g.anchor) pts.unshift({x:g.anchor.x, y:g.anchor.y, anchor:true});
    const fade = clampN((g.dur - g.t) / .6, 0, 1), T = G.t;
    cx.save(); cx.lineCap = 'round'; cx.globalAlpha = fade;
    for(let k = 0; k < pts.length - 1; k++){
      const a = pts[k], b = pts[k + 1], tn = clampN(g.tn[k] || 0, 0, 1), L = Math.hypot(b.x - a.x, b.y - a.y) || 1, sag = (1 - tn) * Math.min(46, L * .3), nx = 0, ny = 1;
      const px = u => a.x + (b.x - a.x) * u + nx * sag * 4 * u * (1 - u), py = u => a.y + (b.y - a.y) * u + ny * sag * 4 * u * (1 - u);
      cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = 'rgba(123,224,122,' + (.25 + .3 * tn) + ')'; cx.lineWidth = 7 - tn * 3; cx.beginPath(); cx.moveTo(a.x, a.y); for(let i = 1; i <= 16; i++) cx.lineTo(px(i / 16), py(i / 16)); cx.stroke();   // green glow of the wind
      cx.globalCompositeOperation = 'source-over';
      const n = Math.max(4, Math.round(L / 11));
      for(let i = 0; i <= n; i++){                                                  // chain links, alternating gold / green, stretching thinner under tension
        const u = i / n, x = px(u), y = py(u), u2 = Math.min(1, u + .02), an = Math.atan2(py(u2) - y, px(u2) - x) + (i % 2 ? Math.PI / 2 : 0);
        cx.save(); cx.translate(x, y); cx.rotate(an); cx.fillStyle = i % 2 ? '#7be07a' : '#ffd86b'; cx.strokeStyle = '#1d3a1c'; cx.lineWidth = 1;
        cx.beginPath(); cx.ellipse(0, 0, 6 - tn * 2, 2.6 - tn * .6, 0, 0, 7); cx.fill(); cx.stroke(); cx.restore();
      }
      if(tn > .93){ cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = 'rgba(255,243,160,' + (.5 + .5 * Math.sin(T * 40)) + ')'; cx.lineWidth = 1.4; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); cx.globalCompositeOperation = 'source-over'; }   // at max tension the chain is pulled straight and flickers
    }
    pts.forEach((p, i) => {                                                         // a shackle band round each captured enemy (or a rune knot on the anchor)
      cx.save(); cx.translate(p.x, p.y);
      if(p.anchor){ cx.rotate(T * 2); cx.strokeStyle = '#ffd86b'; cx.lineWidth = 2; cx.beginPath(); for(let q = 0; q < 6; q++){ const an = q * Math.PI / 3; cx.lineTo(Math.cos(an) * 9, Math.sin(an) * 9); } cx.closePath(); cx.stroke(); cx.strokeStyle = '#7be07a'; cx.beginPath(); cx.arc(0, 0, 4, 0, 7); cx.stroke(); }
      else{ cx.strokeStyle = '#ffd86b'; cx.lineWidth = 3; cx.beginPath(); cx.ellipse(0, 4, p.o.w / 2 + 4, 6, 0, 0, 7); cx.stroke(); cx.strokeStyle = '#7be07a'; cx.lineWidth = 1.4; cx.beginPath(); cx.ellipse(0, 4, p.o.w / 2 + 4, 6, 0, 0, 7); cx.stroke(); }
      cx.restore();
    });
    cx.restore();
  });
}
// ---- ALARIC II: RICOCHET + ULTIMATE: ELVEN ONSLAUGHT. Numbers: characters/alaric/skills.js ----
function ricoPick(s, x, y, range){   // the nearest enemy this arrow has not hit yet
  let best = null, bd = 1e9;
  G.f.forEach(q => {
    if(q.team === s.team || q.dead || q.hp <= 0 || q.capturedBy != null || q.inv > .3 || s.hit.includes(q.idx)) return;
    const dd = Math.hypot(q.x - x, (q.y - q.h / 2) - y); if(dd < range && dd < bd){ bd = dd; best = q; }
  });
  return best;
}
function ricoStep(s, h){   // one small step of a Ricochet arrow (already moved): ricochets off walls / platform tops while it flies free, hits an enemy ONCE, then curves to the next one
  const src = G.f[s.idx], d = src && src.K.skills.find(k => k.kind === 'ricochet'); if(!src || !d){ s.life = 0; return; }
  const ox = s.x - s.vx * h, oy = s.y - s.vy * h;
  if(s.tgt == null){                                                                     // free flight: bounce off the scenery
    let hitW = false;
    const sol = G.P.find(q => q.type === 'solid' && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h);
    if(sol){ s.x = ox; s.y = oy; if(ox <= sol.x || ox >= sol.x + sol.w) s.vx = -s.vx; else s.vy = -s.vy; hitW = true; }
    else if(s.vy > 0){ const p = G.P.find(q => q.type !== 'solid' && ox > q.x && ox < q.x + q.w && oy <= q.y && s.y >= q.y); if(p){ s.y = p.y - 1; s.vy = -s.vy; hitW = true; } }
    if(hitW){ s.wb++; CFX.ring(s.x, s.y, 2, 24, .2, '#d9efff', 2); CFX.impact(s.x, s.y, -Math.sign(s.vx || 1), 0, '#d9efff'); if(s.wb > d.wallBounces){ s.life = 0; return; } }
  }
  const q = G.f.find(q => q.team !== s.team && !q.dead && q.hp > 0 && q.capturedBy == null && q.inv <= (s.tgt === q.idx ? .3 : 0) && !s.hit.includes(q.idx)
    && s.x + s.r > q.x - q.w / 2 && s.x - s.r < q.x + q.w / 2 && s.y + s.r > q.y - q.h && s.y - s.r < q.y);
  if(!q) return;
  s.hit.push(q.idx);
  const hA = {...s.A, dmg:s.A.dmg * Math.pow(d.decay, s.bn)};                             // same A.hid for the whole arrow: ONE attack, one Wind charge
  { const sx = Characters.artOf(s.id).shotHit; if(sx) sx(s, q, G); }
  hurt(q, {c:s.c, A:hA, face:Math.abs(s.vx) > 30 ? Math.sign(s.vx) : (Math.sign(q.x - s.x) || 1), src});
  if(s.A.wind) windBurst(s, q, true);
  const nx = s.bn < d.bounce.max ? ricoPick(s, s.x, s.y, d.bounce.range) : null;
  if(!nx){ s.life = 0; return; }
  s.bn++; s.tgt = nx.idx; s.life = Math.max(s.life, .6); s.age = 0;
  const an = Math.atan2((nx.y - nx.h / 2) - s.y, nx.x - s.x); s.vx = Math.cos(an) * d.bounce.speed; s.vy = Math.sin(an) * d.bounce.speed;
  s.home = {tg:nx.idx, turn:60, spd:d.bounce.speed, acc:9000};                           // homes in on the next enemy
  G.pops.push({x:q.x, y:q.y - q.h - 38, txt:'RICOCHET x' + s.bn, life:.7}); CFX.ring(s.x, s.y, 3, 34, .22, '#d9efff', 2.5); CFX.flash(s.x, s.y, 16, .12); G.shake = Math.max(G.shake, .1);
  for(let i = 0; i < 8; i++){ const an = Math.random() * 6.283, sp = 200 + Math.random() * 320; G.parts.push({x:s.x, y:s.y, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, life:.3, col:i % 2 ? '#ffffff' : '#d9efff'}); }
}
function barrageEnd(f){
  f.ons = null; if(f.A && f.A.skill === 'elvenbarrage'){ f.atk = 0; f.A = f.base || f.K.basic; }
  f.atkCd = Math.max(f.atkCd, .3); f.comboT = 0;
}
function fireBarrage(f, S, tg){
  const d = S.d, hw = f.handW && f.handW.N, x = hw ? hw.x : f.x + f.face * 20, y = hw ? hw.y : f.y - 34;
  const an = Math.atan2((tg.y - tg.h / 2) - y, tg.x - x) + (Math.random() - .5) * d.spread, sp = d.speed * (.9 + Math.random() * .2);
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg, kbx:d.kbx, kby:d.kby, stunx:d.stunx, noShake:true, noHitstop:true, noSlash:true, noWind:true, skill:'elvenbarrage', step:0, hid:++HID};
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x, y, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, r:d.r, life:1.3, age:0, kind:'elvenbarrage', cl:0, crit:false, home:{tg:tg.idx, turn:d.turn, spd:sp, acc:1400}});
  CFX.flash(x, y, 9, .07); if(Math.random() < .35) CFX.ring(x, y, 2, 18, .15, '#d9efff', 1.5);
  for(let i = 0; i < 3; i++) G.parts.push({x, y, vx:Math.cos(an) * (150 + Math.random() * 250) + (Math.random() - .5) * 100, vy:Math.sin(an) * (150 + Math.random() * 250) + (Math.random() - .5) * 100, life:.22, col:i % 2 ? '#d9efff' : '#ffffff'});
}
function barrageStep(f, o, dt){
  const S = f.ons, d = S.d;
  if(f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.hk || f.shd || f.uent || !f.A || f.A.skill !== 'elvenbarrage'){ barrageEnd(f); return; }
  S.t += dt; f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.aqB = 0;   // (no f.vx = 0 any more: he keeps walking / jumping while he shoots)
  let tg = null, bd = 1e9;                                                                  // the nearest enemy inside the range
  G.f.forEach(q => { if(q.team === f.team || q.dead || q.hp <= 0 || q.capturedBy != null) return; const dd = Math.hypot(q.x - f.x, (q.y - q.h / 2) - (f.y - f.h / 2)); if(dd <= d.range && dd < bd){ bd = dd; tg = q; } });
  if(tg){
    f.face = Math.sign(tg.x - f.x) || f.face;
    f.A.aimA = Math.atan2(Math.abs(tg.x - f.x), (tg.y - tg.h / 2) - (f.y - 34));            // the bow follows the target (art.js reads aimA)
    S.idle = 0;
    if(S.t >= d.wind){ S.acc += dt; while(S.acc >= d.gap){ S.acc -= d.gap; fireBarrage(f, S, tg); } }
  }else S.idle += dt;
  if(Math.random() < dt * 22) G.parts.push({x:f.x + (Math.random() - .5) * 20, y:f.y - Math.random() * f.h, vx:(Math.random() - .5) * 60, vy:-60 - Math.random() * 80, life:.5, col:Math.random() < .5 ? '#d9efff' : '#8ec9ff'});   // moonlight motes rise off him
  if(S.t >= d.wind + d.dur || S.idle > .8) barrageEnd(f);
}
// ---- ERRATA REDESIGN v2: ECHO COMBO (basic), BUFFER OVERFLOW (held key), SKIP FRAME (I), ACCESS VIOLATION (II). Numbers + description: characters/errata/skills.js. LAG passive + SYSTEM OVERRIDE ultimate are untouched. ----
function echoQueue(src, o, A){   // a combo hit landed: the same enemy is hit again A.echo.delay s later for A.echo.mult x the damage
  (G.echo = G.echo || []).push({t:A.echo.delay, src:src.idx, o:o.idx, A:{...A, dmg:A.dmg * A.echo.mult, isEcho:true, echo:null, noShake:true, hitstop:.03, lagN:(A.lagN == null ? 1 : A.lagN) * .5, kbx:(A.kbx == null ? 1 : A.kbx) * .5}});
}
function accessHit(o, s){
  o.sil = Math.max(o.sil || 0, s.A.silence);
  G.pops.push({x:o.x, y:o.y - o.h - 30, txt:'ACCESS DENIED', life:.9}); CFX.ring(o.x, o.y - o.h / 2, 6, 44, .28, '#ff3cd2', 2.5);
  for(let i = 0; i < 12; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:(Math.random() - .5) * 420, vy:(Math.random() - .5) * 420, life:.4, col:i % 2 ? '#ff3cd2' : '#ff2a4d'});
}
function skipDest(f, d, ax, ay){   // where a Skip Frame toward (ax, ay) ends: as far as `range`, never into a wall, never off the map, always somewhere she can land
  let m = Math.hypot(ax, ay); if(m < .05){ ax = f.face; ay = 0; m = 1; } const ux = ax / m, uy = ay / m;
  const free = (x, y) => x > 24 && x < W - 24 && !G.P.some(p => p.type === 'solid' && x + f.w / 2 > p.x && x - f.w / 2 < p.x + p.w && y - f.h < p.y + p.h && y > p.y);
  const supported = (x, y) => G.P.some(p => x >= p.x - 6 && x <= p.x + p.w + 6 && p.y >= y - 16 && p.y - y <= 240);
  let best = 0;
  for(let dist = 12; dist <= d.range; dist += 12){ const x = f.x + ux * dist, y = f.y + uy * dist; if(!free(x, y)) break; if(supported(x, y)) best = dist; }
  return best ? {x:f.x + ux * best, y:f.y + uy * best, dist:best, ux, uy} : null;
}
function nsEnd(f, cd){
  f.ov = null; f.ovLock = true;
  if(f.A && f.A.skill === 'nullslash'){ f.atk = 0; f.A = f.base || f.K.basic; }
  f.atkCd = Math.max(f.atkCd, .25); f.ovCd = Math.max(f.ovCd || 0, cd || 0); f.comboT = 0;
}
const nsReach = (d, k) => d.r0 + (d.r1 - d.r0) * k;      // NULL SLASH: how far the cut reaches / how tall the cut is for a charge k (0..1). art.js draws the same box as a telegraph.
const nsHalf = (d, k) => d.h0 + (d.h1 - d.h0) * k;
function nsAim(f, o){   // NULL SLASH aim, ANY direction (360 deg). Drag the ATK button / push the stick = that direction. Keys: W / S (up / down) + A / D (left / right) = 8 directions. Nothing = straight ahead. A bot aims at its enemy.
  const i = f.in; let ax = f.face, ay = 0;
  if(f.pl){
    const v = i.aim, kx = (i.r ? 1 : 0) - (i.l ? 1 : 0), ky = i.ay || 0;
    if(v){ ax = v.x; ay = v.y; }
    else if(kx || ky){ ax = kx || (ky ? 0 : f.face); ay = ky; }
  }else if(o){ ax = o.x - f.x; ay = (o.y - o.h / 2) - (f.y - f.h / 2); }
  const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
  if(Math.abs(ax) > .3) f.face = ax > 0 ? 1 : -1;
  f.erAim = {x:ax, y:ay}; if(f.A) f.A.aimEl = -Math.atan2(ay, Math.abs(ax));
  return f.erAim;
}
function nsFire(f, S, d){   // the blade comes down: a wide data-slash flies out in front of her. Everything inside the box takes it (it pierces). A full charge cuts an X.
  const k = S.k, full = k >= .999, reach = nsReach(d, k), hh = nsHalf(d, k), cxp = f.x, cyp = f.y - f.h / 2, R = Math.random;
  const ar = S.aim || {x:f.face || 1, y:0}, am = Math.hypot(ar.x, ar.y) || 1, ux = ar.x / am, uy = ar.y / am, dir = Math.abs(ux) > .3 ? (ux > 0 ? 1 : -1) : (f.face || 1);   // the cut flies along the AIM (any direction)
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg0 + (d.dmg1 - d.dmg0) * k, kbx:d.kbx * (.7 + .8 * k) * (.35 + .65 * Math.abs(ux)), kby:uy < 0 ? d.kby + (-uy) * .35 : Math.max(.12, d.kby * (1 - uy)), stunx:d.stunx, shake:.9 + 1.3 * k, hitstop:.06 + .07 * k, noSlash:true, step:0, skill:'nullslash',
             lagN:full ? d.lagFull : d.lagN * (.5 + k), hitFx:{arcs:full ? [[-135, 35, 0], [135, -35, .05]] : [[-130, 35, 0]], sz:1.5 + k, rot:.6, big:true}};
  G.f.forEach(q => {
    if(q.team === f.team || q.dead || q.hp <= 0 || q.capturedBy != null || q.inv > 0) return;
    const rx = q.x - cxp, ry = (q.y - q.h / 2) - cyp, along = rx * ux + ry * uy, perp = -rx * uy + ry * ux;   // the box is turned to face the aim
    const eA = Math.abs(ux) * q.w / 2 + Math.abs(uy) * q.h / 2, eP = Math.abs(uy) * q.w / 2 + Math.abs(ux) * q.h / 2;   // how far the enemy body reaches along / across the aim
    if(along < -eA - 6 || along > reach + eA) return;                                           // in front of her (along the aim), inside the reach
    if(Math.abs(perp) > hh + eP) return;                                                        // and inside the width (jump over it / duck under it)
    hurt(q, {c:f.c, A:{...A, hid:++HID}, face:dir, src:f});
  });
  (G.erx = G.erx || []).push({k:'wave', x:cxp + ux * 14, y:cyp + uy * 14, dir, ang:Math.atan2(uy, ux), reach, hh, full, t:0, life:.34, seed:R() * 100});
  G.shake = Math.max(G.shake, .3 + .4 * k); G.hs = Math.max(G.hs || 0, .05 + .05 * k); CFX.screen(.05 + .06 * k, .07, full ? '255,60,210' : '0,240,255');
  CFX.ring(cxp + ux * 20, cyp + uy * 20, 6, 50 + 30 * k, .26, '#00f0ff', 3.5); CFX.ring(cxp + ux * 24, cyp + uy * 24, 6, 44 + 26 * k, .26, '#ff3cd2', 2.5); CFX.flash(cxp + ux * 30, cyp + uy * 30, 26 + 24 * k, .16, '0,240,255');
  for(let i = 0; i < 16 + 18 * k; i++){ const sp = 300 + R() * (500 + 300 * k); const sd = (R() - .5) * hh * 1.6; G.parts.push({x:cxp + ux * 18 - uy * sd, y:cyp + uy * 18 + ux * sd, vx:ux * sp - uy * (R() - .5) * 160, vy:uy * sp + ux * (R() - .5) * 160, life:.3 + R() * .35, col:i % 3 === 0 ? '#ffffff' : i % 2 ? '#00f0ff' : '#ff3cd2'}); }
  glitchPuff(cxp + ux * 20, cyp + uy * 20, 6 + Math.round(8 * k));
  if(full) G.pops.push({x:f.x, y:f.y - f.h - 56, txt:'FULL CUT', life:.7});
  f.vx = dir * (200 + 200 * k) * Math.abs(ux);                                                   // she steps through the cut (not when she cuts straight up / down)
}
function nsStep(f, dt){   // HELD KEY: NULL SLASH. Hold ATK = she plants her feet, raises the blade and loads it. Let go = the cut.
  const d = f.K.hold, i = f.in;
  f.heldT = i.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;
  if(!i.held) f.ovLock = false;
  if(f.ovCd > 0) f.ovCd = Math.max(0, f.ovCd - dt);
  const S = f.ov;
  if(S){
    if(f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.hk || f.shd || f.uent || !f.gr || !f.A || f.A.skill !== 'nullslash'){ nsEnd(f, d.cancelCd); return; }   // a hit / freeze / grab / leaving the floor cancels the charge
    S.t += dt; f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.aqB = 0;
    if(S.ph === 'rec'){ f.A.ovrec = true; S.rt += dt; if(S.rt >= .34) nsEnd(f, 0); return; }
    f.vx = 0; S.aim = nsAim(f, f.cur);                                                           // the aim is read every frame while she loads (the last one is the cut)
    S.k = Math.min(1, S.t / d.charge); f.A.ovk = S.k; f.A.ovrec = false;
    const hand = f._erHand && f._erHand.N;                                                       // data is sucked into the blade (art.js stores where her hand is)
    if(hand && Math.random() < dt * (14 + 46 * S.k)){ const an = Math.random() * 6.283, rr = 26 + Math.random() * 44; G.parts.push({x:hand.x + Math.cos(an) * rr, y:hand.y + Math.sin(an) * rr * .8, vx:-Math.cos(an) * rr * 4.5, vy:-Math.sin(an) * rr * 3.6 - 40, life:.22, col:Math.random() < .5 ? '#00f0ff' : '#ff3cd2'}); }
    if(S.k >= 1 && !S.full){ S.full = true; G.pops.push({x:f.x, y:f.y - f.h - 28, txt:'EDGE SHARP', life:.6}); CFX.ring(f.x, f.y - 24, 46, 8, .25, '#ffffff', 2.5); CFX.flash(f.x, f.y - f.h / 2, 28, .16, '255,60,210'); G.shake = Math.max(G.shake, .08); }
    if(!i.held || S.t >= d.charge + d.over){                                                     // let go (or the edge is held too long and it cuts by itself)
      if(S.t >= d.minT || S.k > 0){ nsFire(f, S, d); S.ph = 'rec'; S.rt = 0; f.A.ovrec = true; f.ovCd = d.cd * (.4 + .6 * S.k); }
    }
    return;
  }
  if(i.held && !f.ovLock && f.heldT >= d.after && f.ovCd <= 0 && f.gr && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && !f.shd && !f.uent && !f.onsl && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:1, root:true, noSlash:true, step:0}));
    f.ov = {t:0, k:0, ph:'fill', rt:0, full:false}; f.atk = .5; f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0; f.vx = 0;
    G.rings.push({x:f.x, y:f.y - 24, life:.25});
  }
}
// ---- ERRATA NULL EDGE juice: world effects in G.erx ({k:'arc'|'tear'|'scar'|'wave', t, life, ...}, t < 0 = delayed). Replicated to online guests like the other G.* lists. ----
function errHitFx(src, o, A){   // a Null Edge hit landed (A.hitFx from skills.js): RGB-split slash arc, pixel spray, glitch tear over the enemy, a lingering scar in the air, flash + star + ring
  const hf = A.hitFx, E = G.erx || (G.erx = []), dir = src.face || 1, ox = o.x, oy = o.y - o.h * .5, echo = !!A.isEcho, sz = (hf.sz || 1) * (echo ? .7 : 1), R = Math.random;
  if(E.length > 60) E.splice(0, E.length - 60);
  (hf.arcs || []).forEach(a => E.push({k:'arc', x:ox - dir * 6, y:oy, dir, a0:a[0] * Math.PI / 180, a1:a[1] * Math.PI / 180, r:22 + 16 * sz, w:11 + 7 * sz, t:-(a[2] || 0), life:echo ? .16 : .22, echo}));
  E.push({k:'tear', x:ox, y:o.y, w:o.w + 26, h:o.h, dir, t:0, life:echo ? .12 : .2, seed:R() * 100, echo});
  if(!echo) E.push({k:'scar', x:ox, y:oy, rot:(hf.rot == null ? .6 : hf.rot) * dir, len:44 * sz, t:0, life:.34 + .12 * sz, seed:R() * 100});
  const n = Math.round((8 + 5 * sz) * (echo ? .55 : 1));
  for(let i = 0; i < n; i++) G.parts.push({x:ox + (R() - .5) * 14, y:oy + (R() - .5) * 20, vx:dir * (140 + R() * 460) + (R() - .5) * 180, vy:(R() - .65) * 380, life:.25 + R() * .3, col:i % 3 === 0 ? '#ffffff' : i % 2 ? '#00f0ff' : '#ff3cd2'});
  CFX.flash(ox, oy, 20 * sz, .12, echo ? '255,60,210' : '0,240,255'); CFX.star(ox, oy, 20 * sz, .13, '#ffffff', 4, R() * 3); CFX.ring(ox, oy, 4, 22 * sz, .18, echo ? '#ff3cd2' : '#00f0ff', 2.4);
  if(!echo){ CFX.screen(.03 + (hf.big ? .05 : 0), .06, '0,240,255'); if(hf.ring) G.waves.push({x:ox, y:oy, r:hf.ring, life:.3, max:.3, col:'#00f0ff', fill:'#ff3cd2'}); }
}
function stepErx(dt){ const E = G.erx; if(!E || !E.length) return; for(const q of E) q.t += dt; G.erx = E.filter(q => q.t < q.life); }
function drawErx(){   // (world space, over the fighters)
  const E = G.erx; if(!E || !E.length) return;
  const hs = (n, m) => { const v = Math.sin(n * 127.1 + m * 311.7) * 43758.5453; return v - Math.floor(v); };
  cx.save(); cx.lineJoin = 'round';
  for(const q of E){
    if(q.t < 0) continue; const k = q.t / q.life, a = Math.max(0, 1 - k);
    if(q.k === 'arc'){   // a crescent that is revealed head-first and then eaten from the tail
      const head = Math.min(1, k / .45), tail = Math.max(0, (k - .3) / .7), A0 = q.a0 + (q.a1 - q.a0) * tail, A1 = q.a0 + (q.a1 - q.a0) * head, N = 16;
      const layers = q.echo ? [['255,60,210', 2, 1]] : [['255,60,210', 3, 1], ['0,240,255', -3, 1], ['255,255,255', 0, .42]];
      cx.globalCompositeOperation = 'lighter';
      layers.forEach(([col, off, wk]) => {
        cx.fillStyle = 'rgba(' + col + ',' + (a * (q.echo ? .7 : .9)) + ')'; cx.beginPath();
        for(let i = 0; i <= N; i++){ const u = i / N, an = A0 + (A1 - A0) * u, wv = Math.pow(Math.sin(Math.PI * u), .8) * q.w * wk, r = q.r + wv * .5; cx[i ? 'lineTo' : 'moveTo'](q.x + off + Math.cos(an) * q.dir * r, q.y + Math.sin(an) * r * .92); }
        for(let i = N; i >= 0; i--){ const u = i / N, an = A0 + (A1 - A0) * u, wv = Math.pow(Math.sin(Math.PI * u), .8) * q.w * wk, r = q.r - wv * .5; cx.lineTo(q.x + off + Math.cos(an) * q.dir * r, q.y + Math.sin(an) * r * .92); }
        cx.closePath(); cx.fill();
      });
    }else if(q.k === 'tear'){   // horizontal glitch slices over the enemy that are shoved sideways
      cx.globalCompositeOperation = 'lighter';
      for(let i = 0; i < 6; i++){
        const yy = q.y - hs(q.seed, i) * q.h, ww = q.w * (.45 + hs(q.seed, i + 9) * .6), off = (hs(q.seed, i + 3) - .5) * 26 * (1 - k) * q.dir, hh = 1.4 + hs(q.seed, i + 5) * 2.4;
        cx.fillStyle = 'rgba(' + (i % 3 === 0 ? '255,255,255' : i % 2 ? '0,240,255' : '255,60,210') + ',' + (a * .75) + ')'; cx.fillRect(q.x - ww / 2 + off, yy, ww, hh);
      }
    }else if(q.k === 'scar'){   // the cut stays in the air for a moment: a flickering split line with pixels falling off it
      if(Math.sin(q.t * 80 + q.seed) < -.55) continue;
      cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
      const ca = Math.cos(q.rot), sa = Math.sin(q.rot), L = q.len * (.6 + .4 * Math.min(1, k * 4)), j = (1 - k) * 2;
      [['rgba(255,60,210,', 2.2, 2], ['rgba(0,240,255,', 2.2, -2], ['rgba(255,255,255,', 1, 0]].forEach(([c, w, off]) => { cx.strokeStyle = c + (a * .8) + ')'; cx.lineWidth = w; cx.beginPath(); cx.moveTo(q.x - ca * L + off * j, q.y - sa * L); cx.lineTo(q.x + ca * L + off * j, q.y + sa * L); cx.stroke(); });
      for(let i = 0; i < 5; i++){ const u = hs(q.seed, i + 20) * 2 - 1, px = q.x + ca * L * u, py = q.y + sa * L * u + k * 26 * (1 + hs(q.seed, i + 30)); cx.fillStyle = 'rgba(' + (i % 2 ? '0,240,255' : '255,60,210') + ',' + (a * .8) + ')'; cx.fillRect(px, py, 2.4, 2.4); }
    }else if(q.k === 'wave'){   // NULL SLASH: a big crescent of data flies out to the end of the reach, speed lines behind it (a full charge = two crossing crescents)
      const p = 1 - (1 - Math.min(1, q.t / (q.life * .6))) * (1 - Math.min(1, q.t / (q.life * .6))), xw = q.reach * p, al = Math.max(0, 1 - Math.max(0, k - .35) / .65);
      cx.globalCompositeOperation = 'lighter'; cx.save(); cx.translate(q.x, q.y); cx.rotate(q.ang != null ? q.ang : (q.dir < 0 ? Math.PI : 0));   // everything below is drawn pointing along +x, then turned to the aim
      for(let i = 0; i < 9; i++){   // speed lines
        const yy = (hs(q.seed, i) * 2 - 1) * q.hh, len = (40 + hs(q.seed, i + 4) * 120) * (1 - k * .5), x1 = xw - (6 + hs(q.seed, i + 8) * 20);
        cx.fillStyle = 'rgba(' + (i % 3 === 0 ? '255,255,255' : i % 2 ? '0,240,255' : '255,60,210') + ',' + (al * .55) + ')'; cx.fillRect(x1 - len, yy, len, 1.6);
      }
      const crescent = (rot, scl) => {
        const bulge = q.hh * .6 * scl, th = (28 - 14 * k) * scl, hhh = q.hh * scl;
        [['255,60,210', 5], ['0,240,255', -5], ['255,255,255', 0]].forEach(([col, off], li) => {
          const tk = li === 2 ? .38 : 1;
          cx.save(); cx.translate(xw + off, 0); cx.rotate(rot); cx.fillStyle = 'rgba(' + col + ',' + (al * (li === 2 ? .95 : .8)) + ')'; cx.beginPath();
          for(let i = 0; i <= 14; i++){ const u = i / 7 - 1; cx[i ? 'lineTo' : 'moveTo'](bulge * (1 - u * u), u * hhh); }
          for(let i = 14; i >= 0; i--){ const u = i / 7 - 1; cx.lineTo(bulge * (1 - u * u) - th * tk * Math.pow(1 - u * u, .6), u * hhh); }
          cx.closePath(); cx.fill(); cx.restore();
        });
      };
      if(q.full){ crescent(.5, 1); crescent(-.5, 1); } else crescent(0, 1); cx.restore();
    }
  }
  cx.restore();
}
function stepErrata2(dt){   // echoes (combo hits repeated) and Skip Frame ghosts (replay). The host steps them; guests only draw G.skf.
  if(G.echo && G.echo.length){
    G.echo.forEach(e => {
      e.t -= dt; if(e.t > 0) return; e.done = true;
      const src = G.f[e.src], o = G.f[e.o];
      if(!src || !o || src.dead || src.hp <= 0 || o.dead || o.hp <= 0 || src.capturedBy != null || Math.abs(o.x - src.x) > e.A.reach + 90) return;   // the enemy escaped: the echo is lost
      const ox = o.x, oy = o.y - o.h / 2; o.inv = 0;
      CFX.ring(ox, oy, 3, 26, .16, '#00f0ff', 2); CFX.ring(ox + 2, oy, 3, 22, .16, '#ff3cd2', 1.5);
      for(let i = 0; i < 6; i++) G.parts.push({x:ox, y:oy, vx:(Math.random() - .5) * 360, vy:(Math.random() - .5) * 360, life:.22, col:i % 2 ? '#00f0ff' : '#ff3cd2'});
      hurt(o, {c:src.c, A:{...e.A, hid:++HID}, face:Math.sign(o.x - src.x) || src.face, src});
    });
    G.echo = G.echo.filter(e => !e.done);
  }
  if(G.skf && G.skf.length){
    G.skf.forEach(g => {
      g.t += dt; if(g.t < g.g.dur) return; g.done = true;
      const src = G.f[g.src], cxp = g.x, cyp = g.y - 26, r = g.g.r;
      CFX.ring(cxp, cyp, 6, r * 1.2, .3, '#00f0ff', 3); CFX.ring(cxp + 3, cyp, 6, r * 1.1, .3, '#ff3cd2', 2.5); CFX.flash(cxp, cyp, 22, .16); glitchPuff(cxp, cyp, 14); G.shake = Math.max(G.shake, .2);
      if(!src) return;
      G.f.forEach(q => {
        if(q.team === g.team || q.dead || q.hp <= 0 || q.capturedBy != null) return;
        if(Math.hypot(q.x - cxp, (q.y - q.h / 2) - cyp) > (g.g.pullR || r * 1.7) + q.w / 2) return;
        const pull = clampN(cxp - q.x, -g.g.pull, g.g.pull); q.x += pull; q.vx = 0;              // the replayed frame drags them into it
        CFX.ring(q.x, q.y - q.h / 2, 4, 30, .2, '#ff3cd2', 2);
        if(q.inv > 0 || Math.hypot(q.x - cxp, (q.y - q.h / 2) - cyp) > r + q.w / 2) return;
        hurt(q, {c:src.c, A:{time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:g.g.dmg, kbx:.2, kby:.2, stunx:.6, shake:.6, hitstop:.05, noSlash:true, step:0, skill:'skipframe', lagN:g.g.lagN, hid:++HID}, face:Math.sign(q.x - cxp) || 1, src});
      });
    });
    G.skf = G.skf.filter(g => !g.done);
  }
}
function drawErrata2(){   // the flickering ghost a Skip Frame leaves behind (a glitched silhouette that gets more unstable until it replays)
  (G.skf || []).forEach(g => {
    const k = clampN(g.t / g.g.dur, 0, 1), T = G.t, fl = Math.sin(T * 50 + g.x) > (.6 - k * 1.2) ? 1 : .25, jx = (Math.random() - .5) * 5 * k;
    cx.save(); cx.translate(g.x + jx, g.y); cx.scale(g.face, 1); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = (.35 + .4 * k) * fl;
    [['#00f0ff', -2], ['#ff3cd2', 2]].forEach(([col, ox]) => { cx.fillStyle = col; cx.fillRect(ox - 7, -42, 14, 26); cx.fillRect(ox - 6, -17, 5, 17); cx.fillRect(ox + 1, -17, 5, 17); cx.beginPath(); cx.arc(ox, -50, 6, 0, 7); cx.fill(); });
    cx.globalAlpha = .5; cx.strokeStyle = '#ffffff'; cx.lineWidth = 1; cx.strokeRect(-12, -58, 24, 58);
    cx.restore();
    cx.save(); cx.globalAlpha = .55; cx.strokeStyle = '#ff3cd2'; cx.setLineDash([5, 5]); cx.lineDashOffset = -T * 40; cx.lineWidth = 1.4; cx.beginPath(); cx.arc(g.x, g.y - 26, g.g.r * (.55 + .45 * k), 0, 7); cx.stroke(); cx.restore();   // the replay radius closes in
  });
  G.f.forEach(f => {                                                                       // ACCESS DENIED: an error window over the head of a silenced enemy
    if(!(f.sil > 0) || f.dead) return;
    const x = f.x, y = f.y - f.h - 46, fl = Math.sin(G.t * 30) > -.5;
    cx.save(); cx.globalAlpha = fl ? 1 : .6; cx.fillStyle = 'rgba(20,6,24,.85)'; cx.fillRect(x - 11, y - 8, 22, 16); cx.strokeStyle = '#ff3cd2'; cx.lineWidth = 1.2; cx.strokeRect(x - 11, y - 8, 22, 16);
    cx.fillStyle = '#ff3cd2'; cx.fillRect(x - 11, y - 8, 22, 4); cx.strokeStyle = '#ffffff'; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(x - 4, y - 1); cx.lineTo(x + 4, y + 6); cx.moveTo(x + 4, y - 1); cx.lineTo(x - 4, y + 6); cx.stroke();
    cx.fillStyle = '#ff3cd2'; cx.fillRect(x - 11, y + 10, 22 * clampN(f.sil / 2.5, 0, 1), 2);
    cx.restore();
  });
}
// ---- ZERATHIS (Frozen Monarch): ABSOLUTE ZERO passive, FREEZE status, WINTER'S GRASP, CRYSTAL COFFIN, ETERNAL ICE AGE ----
// passive {kind:'frost', max, freeze}: f.fs = Frost stacks (0..max), f.fsRdy = READY. Every landed hit = +1 stack. At max the NEXT successful attack freezes the enemy for `freeze` s (READY never expires).
// Freeze status: o.frz (s). Frozen = cannot move / act (like a stun) and cannot be pushed sideways, gravity still works. Several sources never stack, the longest one wins (freezeFx).
// Root status:   o.rootT (s). Immobilized = no walking / jumping / dash skills, but attacks and normal skills still work (Crystal Coffin).
// Lift status:   o.lowG (s). Half gravity so a launched enemy hangs in the air for about a second (Winter's Grasp).
function frostGain(f, n){
  const P = f.K.passive; if(!P || P.kind !== 'frost' || f.fsRdy) return;
  f.fs = Math.min(P.max, f.fs + (n || 1));
  for(let i = 0; i < 4; i++) G.parts.push({x:f.x + (Math.random() - .5) * 16, y:f.y - f.h - 14, vx:(Math.random() - .5) * 120, vy:-40 - Math.random() * 80, life:.35, col:i % 2 ? '#e8f8ff' : '#7fd0ff'});
  if(f.fs >= P.max){ f.fsRdy = true; readyFx(f); }
}
function frostHit(src, o, A, P){   // runs inside every hit that lands (hurt -> onLanded)
  if(A.noFrost) return;
  if(src.fsRdy && A.hid && src.fsGain === A.hid) return;                       // the same attack that just filled the stacks: it is not "the next attack"
  if(src.fsRdy || (A.hid && src.fsKey === A.hid)){                              // READY: this attack freezes (every enemy it hits, if it is a multi-hit attack)
    if(src.fsRdy){ src.fsRdy = false; src.fs = 0; src.fsKey = A.hid || 0; }
    freezeFx(o, P.freeze); G.pops.push({x:o.x, y:o.y - o.h - 28, txt:'ABSOLUTE ZERO', life:.9});
    return;
  }
  src.fsGain = A.hid || 0; frostGain(src, 1);
}
function freezeFx(o, sec){
  if(o.dead) return;
  const fresh = !(o.frz > 0); o.vine = false;
  o.frz = Math.max(o.frz || 0, sec); o.stun = Math.max(o.stun, sec);            // stun too, so every "stunned = cannot do that" rule in the game also holds while frozen
  o.atk = 0; o.comboT = 0; o.charging = false; o.chg = 0; o.rush = null; o.skq = null; o.aq = false; o.hk = null; if(o.shd) endShadowHook(o);
  if(fresh){
    G.rings.push({x:o.x, y:o.y - o.h / 2, life:.25});
    for(let i = 0; i < 12; i++) G.parts.push({x:o.x + (Math.random() - .5) * 22, y:o.y - Math.random() * o.h, vx:(Math.random() - .5) * 220, vy:-Math.random() * 200, life:.4, col:['#e8f8ff', '#9fe4ff', '#5fb4f0'][i % 3]});
  }
}
function thawFx(o){   // the ice block breaks
  G.rings.push({x:o.x, y:o.y - o.h / 2, life:.25});
  for(let i = 0; i < 16; i++) G.parts.push({x:o.x + (Math.random() - .5) * 26, y:o.y - Math.random() * o.h, vx:(Math.random() - .5) * 420, vy:-Math.random() * 300, life:.5, col:['#e8f8ff', '#9fe4ff', '#5fb4f0', '#ffffff'][i % 4]});
}
const ICE_COL = ['#e8f8ff', '#9fe4ff', '#5fb4f0', '#ffffff'];
const iceBurst = (x, y, n, spread, up) => { for(let i = 0; i < n; i++) G.parts.push({x:x + (Math.random() - .5) * spread, y:y - Math.random() * 10, vx:(Math.random() - .5) * 360, vy:-Math.random() * (up || 320), life:.4 + Math.random() * .3, col:ICE_COL[i % 4]}); };

// ---- ground-targeted ice zones: Winter's Grasp (kind 'grasp') and Crystal Coffin (kind 'coffin'). They live in G.iceZ, independent from the caster once placed. ----
function stepIceZones(dt){
  G.iceZ.forEach(z => { z.t += dt; (z.kind === 'grasp' ? graspStep : coffinStep)(z); });
  G.iceZ = G.iceZ.filter(z => !z.done);
}
const inZone = (o, z, halfW, up) => Math.abs(o.x - z.x) < halfW + o.w / 2 && o.y > z.gy - up && o.y - o.h < z.gy + 6;   // feet inside the column above the marked ground (a high jump gets over low spikes)
function graspStep(z){   // WINTER'S GRASP: a snow vortex + frozen ground warn for d.warn s, then fangs erupt (damage + launch for d.air s + 1 Frost stack per enemy hit). A SNOWDRIFT (d.field s) then slows everyone standing in it (d.fieldSlow).
  const d = z.d, f = z.src, fieldT = d.field || 0;
  if(!z.fired && z.t >= d.warn){
    z.fired = true; G.shake = Math.max(G.shake, .3); G.hs = Math.max(G.hs || 0, .06);
    iceBurst(z.x, z.gy, 34, d.halfW * 2, 460); G.waves.push({x:z.x, y:z.gy - 4, r:d.halfW * 1.3, life:.3, max:.3, col:'#bfe8ff', fill:'#5fb4f0'}); G.waves.push({x:z.x, y:z.gy - 4, r:d.halfW * 2.1, life:.45, max:.45, col:'#e8f8ff', fill:'#9fe4ff'});
    for(let i = 0; i < 26; i++) G.parts.push({x:z.x + (Math.random() - .5) * d.halfW * 2, y:z.gy - 4, vx:(Math.random() - .5) * 200, vy:-120 - Math.random() * 260, life:.7 + Math.random() * .5, col:'#f4fbff'});   // snow plume
    foesOf(f).forEach(o => {
      if(o.inv > 0 || o.capturedBy != null || o.slam || !inZone(o, z, d.halfW, d.height)) return;
      const A = skillA(d, {hid:z.hid, kbx:0, kby:0, stunx:d.air / KB.stun, shake:2.4, hitstop:.08});
      hurt(o, {c:f.c, A, face:Math.sign(o.x - z.x) || f.face, src:f});
      if(o.hp > 0 && !o.dead){ o.vy = -GRAV * .25 * d.air; o.lowG = d.air; o.gr = false; o.stun = Math.max(o.stun, d.air); }   // half gravity: up and down again in d.air s
    });
  }
  if(z.fired && fieldT > 0 && z.t < d.warn + fieldT){                                                   // SNOWDRIFT: slows every enemy standing in the frozen patch
    const sl = d.fieldSlow || .4;
    foesOf(f).forEach(o => {
      if(o.capturedBy != null || o.inv > .2 || o.dead || !inZone(o, z, d.halfW * 1.05, 46)) return;
      o.slowAmt = o.slowT > 0 ? Math.max(o.slowAmt, sl) : sl; o.slowT = Math.max(o.slowT || 0, .25);
    });
    if(Math.random() < .35) G.parts.push({x:z.x + (Math.random() - .5) * d.halfW * 2, y:z.gy - 3, vx:(Math.random() - .5) * 60, vy:-50 - Math.random() * 60, life:.5, col:'#f4fbff'});
  }
  if(z.t >= d.warn + Math.max(d.linger || .7, fieldT)) z.done = true;
}
function coffinStep(z){  // CRYSTAL COFFIN: after d.form s every enemy inside d.radius is walled in and immobilized for d.trap s. Then the ice shatters: fragment damage to everyone near a coffin.
  const d = z.d, f = z.src;
  if(!z.formed && z.t >= d.form){
    z.formed = true; z.pris = [];
    G.shake = Math.max(G.shake, .18);
    foesOf(f).forEach(o => {
      if(o.inv > 0 || o.capturedBy != null || o.slam || Math.abs(o.x - z.x) >= d.radius + o.w / 2 || Math.abs(o.y - z.gy) > 70) return;
      o.rootT = d.trap; o.vx = 0; z.pris.push({o, x:o.x});
      G.rings.push({x:o.x, y:o.y - o.h / 2, life:.25}); iceBurst(o.x, o.y, 14, 30, 300);
    });
    if(!z.pris.length){ z.done = true; iceBurst(z.x, z.gy, 8, d.radius, 160); }                  // nobody inside: it just crumbles
  }
  if(z.formed && !z.shat && d.stormR){                                                                  // BLIZZARD around the coffins: slows every enemy near them while the prisons stand
    foesOf(f).forEach(o => {
      if(o.capturedBy != null || o.inv > .2 || o.dead || Math.abs(o.x - z.x) > d.stormR || Math.abs(o.y - z.gy) > 120) return;
      o.slowAmt = o.slowT > 0 ? Math.max(o.slowAmt, d.stormSlow || .4) : (d.stormSlow || .4); o.slowT = Math.max(o.slowT || 0, .25);
    });
  }
  if(z.formed && !z.shat && z.t >= d.form + d.trap){
    z.shat = true; z.shatT = z.t;
    const live = z.pris.filter(p => p.o.rootT > 0 && !p.o.dead);                              // a coffin whose prisoner was KO'd earlier is already gone
    G.shake = Math.max(G.shake, .3); G.hs = Math.max(G.hs || 0, .05);
    live.forEach(p => { const o = p.o; o.rootT = 0; iceBurst(o.x, o.y - o.h / 2, 38, 40, 520); G.waves.push({x:o.x, y:o.y - o.h / 2, r:d.shardR, life:.3, max:.3, col:'#bfe8ff', fill:'#5fb4f0'}); G.waves.push({x:o.x, y:o.y - o.h / 2, r:d.shardR * 1.5, life:.45, max:.45, col:'#e8f8ff', fill:'#9fe4ff'});
      for(let i = 0; i < 22; i++) G.parts.push({x:o.x + (Math.random() - .5) * 30, y:o.y - Math.random() * o.h, vx:(Math.random() - .5) * 420, vy:-Math.random() * 260, life:.7 + Math.random() * .5, col:'#f4fbff'}); });   // snow bursts out of every coffin
    const hid = ++HID;
    foesOf(f).forEach(o => {
      if(o.inv > 0 || o.capturedBy != null) return;
      if(!live.some(p => Math.hypot(o.x - p.o.x, (o.y - o.h / 2) - (p.o.y - p.o.h / 2)) <= d.shardR)) return;   // fragments only hurt enemies near a coffin
      const A = skillA(d, {hid, kbx:.45, kby:.5, stunx:1.3, shake:2, hitstop:.07});
      hurt(o, {c:f.c, A, face:Math.sign(o.x - z.x) || f.face, src:f});
    });
  }
  if(z.shat && z.t >= z.shatT + .5) z.done = true;
}

// ---- ERRATA zones (G.errZ): Dimensional Impale mirror (kind 'impale') and Shattered Gravity distortion (kind 'gravity'). Independent from the caster once placed. ----
function stepErrZones(dt){
  G.errZ.forEach(z => { z.t += dt; (z.kind === 'impale' ? impaleStep : z.kind === 'sector' ? sectorStep : gravityStep)(z, dt); });
  G.errZ = G.errZ.filter(z => !z.done);
}
function glassBurst(x, y, n, spread, spd){
  for(let i = 0; i < n; i++) G.parts.push({x:x + (Math.random() - .5) * spread, y:y - Math.random() * 20, vx:(Math.random() - .5) * spd, vy:-Math.random() * spd * .9, life:.5 + Math.random() * .3, col:['#c084fc', '#f3e8ff', '#7c3aed', '#0c0614'][i % 4]});
}
function impaleStep(z, dt){   // DIMENSIONAL IMPALE: the shard falls for d.fall s, hits (damage + launch to every enemy in the column), then stands for d.duration s
  const d = z.d, f = z.src;
  if(z.enterCd > 0) z.enterCd -= dt;
  if(z.flash > 0) z.flash -= dt;
  if(!z.up && z.t >= d.fall){
    z.up = true; z.upT = z.t;
    G.shake = Math.max(G.shake, .32); G.hs = Math.max(G.hs || 0, .06);
    G.waves.push({x:z.x, y:z.gy - 4, r:d.halfW * 1.7, life:.3, max:.3, col:'#c084fc', fill:'#7c3aed'});
    glassBurst(z.x, z.gy, 30, d.halfW * 1.6, 520);
    foesOf(f).forEach(o => {
      if(o.inv > 0 || o.capturedBy != null || o.slam || !inZone(o, z, d.halfW, d.height * .5)) return;
      const A = skillA(d, {hid:z.hid, shake:d.shake, hitstop:d.hitstop});
      hurt(o, {c:f.c, A, face:Math.sign(o.x - z.x) || f.face, src:f});
    });
  }
  if(z.up && !z.done && !f.dead){                                       // AUTO-ENTER: she walks into the area of her own mirror (after stepping out of it once, so casting it on herself does not whisk her away)
    const inside = Math.abs(f.x - z.x) <= (d.enterR || 50) && Math.abs(f.y - z.gy) <= 70;
    if(!inside) z.armed = true;
    else if(z.armed && !(z.enterCd > 0) && f.stun <= 0 && f.capturedBy == null && !f.fc && !f.onsl && !f.slaughter) dimEnter(z, f);
  }
  if(z.up && z.t >= d.fall + d.duration){ z.done = true; glassBurst(z.x, z.gy - d.height * .4, 22, d.halfW, 300); G.rings.push({x:z.x, y:z.gy - d.height * .4, life:.25}); }   // expiration: it shatters away
}
function dimEnter(z, f){   // Errata walked into her own mirror: disappear and reappear at a random valid spot on the map
  const d = z.d, o = foeOf(f);
  const sp = randomSpots(1, [f, o || f])[0]; if(!sp) return;
  z.enterCd = d.enterCd || .8; z.flash = .35; z.armed = false;       // she must leave the area again before it can take her once more
  G.rings.push({x:z.x, y:z.gy - 30, life:.25}); glassBurst(z.x, z.gy - 24, 16, 20, 360);
  f.atk = 0; f.A = f.base || f.K.basic; f.comboT = 0; f.charging = false; f.chg = 0; f.vx = 0; f.vy = 0;
  blinkTo(f, sp.x, sp.y, o); f.inv = Math.max(f.inv, .2);
  glassBurst(f.x, f.y - 20, 16, 20, 360);
}
function gravityStep(z, dt){   // SHATTERED GRAVITY: forms for d.form s, then for d.duration s drifts enemies inside d.radius toward the center (they can still walk away: the drift is slower than a walk)
  const d = z.d, f = z.src, form = d.form || .35;
  if(z.t >= form + d.duration){ z.done = true; G.rings.push({x:z.x, y:z.cy, life:.25}); glassBurst(z.x, z.cy, 14, d.radius * .5, 300); return; }
  if(z.t < form) return;
  foesOf(f).forEach(o => {
    if(o.dead || o.capturedBy != null || o.slam) return;
    const dx = z.x - o.x, dy = z.cy - (o.y - o.h / 2), dist = Math.hypot(dx, dy);
    if(dist > d.radius || dist < 6) return;
    const k = .35 + .65 * (1 - dist / d.radius);                       // stronger toward the center
    o.x += dx / dist * d.pull * k * dt;                                 // drift added on top of their own movement (they keep control)
    if(!o.gr) o.vy += dy / dist * (d.pullAir || 500) * k * dt;          // in the air they are drawn toward it vertically too
  });
}
// ---- ERRATA REWORK (glitch kit): LAG passive, PACKET BURST (held key), REWIND (skill I), CORRUPTED SECTOR (skill II). The Ultimate (SYSTEM OVERRIDE) is unchanged. ----
// PASSIVE kind 'lag' {max, decay, stun, popTxt} in skills.js: every landed hit (basic, held key, skill) puts LAG on that enemy (e.lag = {n, tm, d}). An attack may add a fraction (A.lagN, default 1).
//   At `max` the enemy BUFFERS: it cannot act for `stun` s (e.buf), no knockback, and the stacks reset. With no new hit, 1 stack is lost every `decay` s. The pips over the enemy show the stacks.
function lagApply(o, P, n){
  if(o.dead || o.buf > 0) return;
  const S = o.lag || (o.lag = {n:0, tm:P.decay, d:P});
  S.d = P; S.tm = P.decay; S.n = Math.min(P.max, S.n + n);
  for(let i = 0; i < 3; i++) G.parts.push({x:o.x + (Math.random() - .5) * 16, y:o.y - Math.random() * o.h * .8, vx:(Math.random() - .5) * 200, vy:-Math.random() * 120, life:.3, col:i % 2 ? '#00f0ff' : '#ff3cd2'});
  if(S.n >= P.max - 1e-6){
    o.lag = null; o.buf = P.stun; o.stun = Math.max(o.stun, P.stun); o.vx = 0;
    G.pops.push({x:o.x, y:o.y - o.h - 26, txt:P.popTxt || 'BUFFERING', life:.9}); G.rings.push({x:o.x, y:o.y - o.h / 2, life:.3});
    for(let i = 0; i < 14; i++) G.parts.push({x:o.x, y:o.y - o.h / 2, vx:(Math.random() - .5) * 520, vy:(Math.random() - .5) * 520, life:.45, col:i % 2 ? '#00f0ff' : '#ff3cd2'});
  }
}
function lagStep(f, dt){
  const S = f.lag; S.tm -= dt;
  if(S.tm <= 0){ S.n = Math.ceil(S.n - 1e-6) - 1; S.tm = S.d.decay; if(S.n <= 0) f.lag = null; }
}
function bufStep(f, dt){   // buffering: later hits cannot shorten it (hurt() would reset f.stun), the enemy just stands there flickering
  f.buf -= dt; f.vx = 0;
  if(f.buf > 0) f.stun = Math.max(f.stun, Math.min(f.buf, .5)); else f.buf = 0;
}
// HELD KEY - PACKET BURST: hold.{kind:'packet', after, warm, tick, max, cd, cancelCd, spread, shot:{r, speed, life, dmg, kbx, kby, stunx, slowAmt, slowDur, lagN}}.
//   HOLD ATK for `after` s (a tap is still the combo): she plants her feet and streams small data packets along the aim (drag the ATK button / stick, keys W S tilt) until ATK is let go,
//   `max` s pass, or she is hit. Each packet is its own small projectile (it hits the first enemy it touches, slows a little, and adds a fraction of a LAG stack).
function packetEnd(f, cd){
  f.pk = null; f.pkLock = true;
  if(f.A && f.A.skill === 'packet'){ f.atk = 0; f.A = f.base || f.K.basic; }
  f.atkCd = Math.max(f.atkCd, .2); f.pkCd = Math.max(f.pkCd || 0, cd || 0); f.comboT = 0;
}
function packetFire(f, d){
  const sh = d.shot, ar = f.erAim || {x:f.face, y:0}, ang = Math.atan2(ar.y, ar.x) + (Math.random() - .5) * 2 * (d.spread || 0), ca = Math.cos(ang), sa = Math.sin(ang);
  const hp = f._erHand && f._erHand.N, x = hp ? hp.x + ca * 8 : f.x + f.face * 22 + ca * 8, y = hp ? hp.y + sa * 8 : f.y - 34 + sa * 8;
  const A = {time:.2, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:sh.dmg, kbx:sh.kbx, kby:sh.kby, stunx:sh.stunx, noShake:true, noHitstop:true, noSlash:true, step:0, packet:true, lagN:sh.lagN, slowAmt:sh.slowAmt, slowDur:sh.slowDur, hid:++HID};
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x, y, vx:ca * sh.speed, vy:sa * sh.speed, r:sh.r, life:sh.life, age:0, kind:'packet', cl:0});
  G.parts.push({x, y, vx:ca * 160 + (Math.random() - .5) * 120, vy:sa * 160 + (Math.random() - .5) * 120, life:.18, col:Math.random() < .5 ? '#00f0ff' : '#ff3cd2'});
}
function packetStep(f, dt){
  const d = f.K.hold, i = f.in;
  f.heldT = i.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;
  if(!i.held) f.pkLock = false;
  if(f.pkCd > 0) f.pkCd = Math.max(0, f.pkCd - dt);
  const S = f.pk;
  if(S){
    if(!i.held || f.stun > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.hk || f.shd || f.uent || f.frz > 0 || !f.gr || !f.A || f.A.skill !== 'packet'){ packetEnd(f, S.fired ? d.cd : d.cancelCd); return; }   // let go / hit / left the floor: the stream stops
    S.t += dt; f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.aqB = 0; f.vx = 0;
    fanAim(f, f.cur);                                                                                   // reads the aim (f.erAim, f.A.aimEl) for her pose and the packets
    S.tk -= dt;
    if(S.t >= d.warm && S.tk <= 0){ S.tk = d.tick; S.fired++; packetFire(f, d); }
    if(S.t >= d.max) packetEnd(f, d.cd);
    return;
  }
  if(i.held && !f.pkLock && f.heldT >= d.after && f.pkCd <= 0 && f.gr && f.stun <= 0 && !f.slaughter && !f.hk && !f.rush && !f.sc && !f.shd && !f.uent && !f.onsl && f.capturedBy == null && !(f.frz > 0) && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:1, root:true, noSlash:true, step:0}));
    f.pk = {t:0, tk:0, fired:0}; f.atk = .5; f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0; f.vx = 0;
    G.rings.push({x:f.x + f.face * 18, y:f.y - 34, life:.2});
  }
}
// SKILL I - REWIND: no aim. She marks where she stands now (f.rw = {x, y, hp, t, d}). After d.dur s reality rewinds: she snaps back to the mark, gets back d.heal of the HP she lost in between
//   (at most d.healCap x max HP) and the snap bursts around the mark (d.dmg, radius d.radius, knockback away from the mark). rewindStep runs every frame. She can use it even while stunned (the cast is the only thing that needs her free).
function rewindStep(f, dt){
  const R = f.rw, d = R.d; R.t += dt;
  if(f.dead){ f.rw = null; return; }
  if(R.t < d.dur) return;
  if(f.capturedBy != null || f.onsl || f.slaughter || f.hk || f.shd || f.uent) return;                 // a grab holds her: the rewind waits until she is free
  f.rw = null;
  const lost = Math.max(0, R.hp - f.hp), back = Math.min(lost * d.heal, f.max * d.healCap, f.max - f.hp);
  const o = foeOf(f);
  glitchPuff(f.x, f.y - 26, 16);
  f.atk = 0; f.A = f.base || f.K.basic; f.comboT = 0; f.charging = false; f.chg = 0; f.vx = 0; f.vy = 0; f.rush = null;
  blinkTo(f, R.x, R.y, o); f.inv = Math.max(f.inv, .25); f.stun = 0; f.gr = true;
  if(back > 0){ f.hp += back; G.pops.push({x:f.x, y:f.y - f.h - 34, txt:'+' + Math.round(back), life:.9}); }
  G.pops.push({x:f.x, y:f.y - f.h - 18, txt:d.popTxt || 'REWIND', life:.7});
  G.shake = Math.max(G.shake, .25); G.waves.push({x:R.x, y:R.y - 6, r:d.radius * 1.4, life:.3, max:.3, col:'#00f0ff', fill:'#ff3cd2'});
  glitchPuff(R.x, R.y - 26, 22);
  foesOf(f).forEach(e => {
    if(e.dead || e.inv > 0 || e.capturedBy != null || Math.abs(e.x - R.x) > d.radius + e.w / 2 || Math.abs((e.y - e.h / 2) - (R.y - 26)) > d.radius) return;
    hurt(e, {c:f.c, A:skillA(d, {hid:++HID, noSlash:true}), face:Math.sign(e.x - R.x) || f.face, src:f});
  });
}
function glitchPuff(x, y, n){
  G.rings.push({x, y, life:.25});
  for(let i = 0; i < n; i++) G.parts.push({x:x + (Math.random() - .5) * 20, y:y + (Math.random() - .5) * 34, vx:(Math.random() - .5) * 460, vy:(Math.random() - .6) * 420, life:.45, col:['#00f0ff', '#ff3cd2', '#0b0814', '#e9f7ff'][i % 4]});
}
// SKILL II - CORRUPTED SECTOR: ground-targeted. A patch of corrupted floor forms (d.form s), then for d.duration s every enemy standing in it (radius d.radius, up to d.height above the floor) is slowed
//   (d.slowAmt) and every d.tick s takes a small hit (d.dmg, interrupts) that adds d.lagN of a LAG stack. Placed once, it does not follow her.
function sectorStep(z, dt){
  const d = z.d, f = z.src, form = d.form || .4;
  if(z.t >= form + d.duration){ z.done = true; glitchPuff(z.x, z.gy - 8, 14); return; }
  if(z.t < form) return;
  z.tk = (z.tk == null ? 0 : z.tk) - dt;
  const fire = z.tk <= 0; if(fire) z.tk = d.tick;
  foesOf(f).forEach(o => {
    if(o.dead || o.capturedBy != null || o.slam) return;
    if(Math.abs(o.x - z.x) > d.radius + o.w / 2 || o.y > z.gy + 8 || o.y < z.gy - d.height) return;   // feet inside the patch (up to d.height above the floor)
    o.slowAmt = o.slowT > 0 ? Math.max(o.slowAmt, d.slowAmt) : d.slowAmt; o.slowT = Math.max(o.slowT || 0, .25); o.slowVoidT = G.t + .25;
    if(fire && o.inv <= 0) hurt(o, {c:f.c, A:skillA(d, {dmg:d.dmg, kbx:.05, kby:0, stunx:.05, noShake:true, noHitstop:true, noSlash:true, lagN:d.lagN, hid:++HID}), face:Math.sign(o.x - z.x) || f.face, src:f});
  });
}
function sectorDraw(z){   // a glitching floor patch: dark grid with cyan / magenta data columns and scan lines
  const d = z.d, t = z.t, form = d.form || .4, fk = Math.min(1, t / form), out = Math.min(1, (form + d.duration - t) / .5), a = Math.max(0, Math.min(fk, out)), R = d.radius * (.35 + .65 * fk), y = z.gy - 2;
  cx.globalAlpha = a;
  const g = cx.createRadialGradient(z.x, y, 4, z.x, y, R); g.addColorStop(0, 'rgba(10,6,22,.78)'); g.addColorStop(.7, 'rgba(40,10,70,.40)'); g.addColorStop(1, 'rgba(0,240,255,.0)');
  cx.fillStyle = g; cx.beginPath(); cx.ellipse(z.x, y, R, R * .26, 0, 0, 7); cx.fill();
  cx.lineWidth = 1.3; cx.setLineDash([9, 7]); cx.lineDashOffset = -t * 36;
  cx.strokeStyle = 'rgba(0,240,255,.75)'; cx.beginPath(); cx.ellipse(z.x + Math.sin(t * 31) * 1.5, y, R, R * .26, 0, 0, 7); cx.stroke();
  cx.strokeStyle = 'rgba(255,60,210,.6)'; cx.beginPath(); cx.ellipse(z.x - Math.sin(t * 29) * 1.5, y, R, R * .26, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
  for(let i = 0; i < 14; i++){                                                                           // data columns rising from the patch (pure function of time)
    const ph = (t * .9 + i * .137) % 1, px = z.x + (((i * 0.6180339) % 1) * 2 - 1) * R * .9, h = 14 + 26 * ((i * 7) % 5) / 4, py = y - ph * 46;
    cx.globalAlpha = a * (1 - ph) * .85; cx.fillStyle = i % 3 === 0 ? '#ff3cd2' : i % 3 === 1 ? '#00f0ff' : '#e9f7ff'; cx.fillRect(px - 1, py - h * .5, 2, h * (1 - ph * .5));
  }
  const sy = y - ((t * 60) % 40); cx.globalAlpha = a * .35; cx.fillStyle = '#00f0ff'; cx.fillRect(z.x - R * .85, sy, R * 1.7, 1.5);
  cx.globalAlpha = 1;
}
function drawErrataFx(){   // (world space) REWIND mark + countdown, LAG pips and the buffering flicker over enemies
  const T = G.t;
  G.f.forEach(f => {
    const R = f.rw; if(!R || f.dead) return;
    const k = Math.min(1, R.t / R.d.dur), j = Math.sin(T * 41) * 2;
    cx.save();
    cx.strokeStyle = 'rgba(0,240,255,.7)'; cx.lineWidth = 1.5; cx.setLineDash([5, 4]); cx.beginPath(); cx.ellipse(R.x, R.y - 2, 24, 6, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
    cx.strokeStyle = 'rgba(255,60,210,.9)'; cx.lineWidth = 2.2; cx.beginPath(); cx.ellipse(R.x, R.y - 2, 24, 6, 0, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); cx.stroke();
    cx.globalAlpha = .18 + .14 * Math.sin(T * 17);                                                       // her echo: a flickering silhouette on the mark
    [['#00f0ff', j], ['#ff3cd2', -j]].forEach(c => {
      cx.fillStyle = c[0]; cx.fillRect(R.x - 5 + c[1], R.y - 38, 10, 20); cx.beginPath(); cx.arc(R.x + c[1], R.y - 45, 5.5, 0, 7); cx.fill();
      cx.fillRect(R.x - 5 + c[1], R.y - 18, 4, 18); cx.fillRect(R.x + 1 + c[1], R.y - 18, 4, 18);
    });
    cx.restore();
  });
  G.f.forEach(e => {
    if(e.dead) return;
    const n = e.lag ? Math.floor(e.lag.n + 1e-6) : 0, mx = e.lag ? e.lag.d.max : 4;
    if(n > 0 && !(e.buf > 0)){
      cx.save(); const w = mx * 7, x0 = e.x - w / 2, y = e.y - e.h - 12;
      for(let i = 0; i < mx; i++){ cx.globalAlpha = i < n ? .95 : .25; cx.fillStyle = i < n ? (i % 2 ? '#ff3cd2' : '#00f0ff') : '#6b5a8e'; cx.fillRect(x0 + i * 7, y, 5, 5); }
      cx.restore();
    }
    if(e.buf > 0){
      cx.save(); const sx = e.x, sy = e.y - e.h - 16;
      cx.strokeStyle = '#e9f7ff'; cx.lineWidth = 2; cx.lineCap = 'round'; cx.beginPath(); cx.arc(sx, sy, 6, T * 9, T * 9 + 4.2); cx.stroke();      // loading spinner over the head
      for(let i = 0; i < 4; i++){ const yy = e.y - ((Math.floor(T * 14) * 37 + i * 53) % Math.max(10, Math.floor(e.h))); cx.globalAlpha = .45; cx.fillStyle = i % 2 ? '#ff3cd2' : '#00f0ff'; cx.fillRect(e.x - e.w / 2 - 3 + (i % 2 ? 4 : -2), yy, e.w + 6, 2); }
      cx.restore();
    }
  });
}
// ---- ERRATA ULTIMATE: SYSTEM OVERRIDE. G.sov = {src, d, t, age, ph:'cast'|'on'|'fade', saved, fakes, swapT, mesh, frag}. cast (d.cast s, rooted, a hit fizzles it) -> on (d.dur s) -> fade (d.fade s).
// ON: (1) every enemy's controls are scrambled for the WHOLE time (f.scr, scrApply). (2) The floating platforms are swapped: exactly d.real of them are moved to other positions; every other position
//     (the old ones + d.extra new ones) holds a fake that looks IDENTICAL and that only Errata's team can stand on (G.sov.fakes, fakePlatStep). An enemy that lands on a fake falls through (f.fakeFall):
//     fall damage (d.fallDmg x max HP) when the fall ends (on a real platform, or out of the arena = respawn on a real platform); 0 HP = a normal KO (a life). The real ones return when it ends.
// (3) Enemies glitch-teleport to a random real platform at random, ever shorter intervals (d.glitchMin..d.glitchMax, shrinking by d.glitchTighten). (4) The background is a collapsing mirror dimension.
const shuffle = a => { a = a.slice(); for(let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function derange(a){ let b; do b = shuffle(a); while(b.some((v, i) => v === a[i])); return b; }   // a shuffle where NOTHING stays in its place
function makeScr(){   // the scrambled control mapping (fixed until the ultimate ends): pressing X does mv[X] (movement) / sk[X] (attack + skills)
  const M = ['l', 'r', 'jump', 'drop'], S = ['atk', 's0', 's1', 's2'], pm = derange(M), ps = derange(S), mv = {}, sk = {};
  M.forEach((k, i) => mv[k] = pm[i]); S.forEach((k, i) => sk[k] = ps[i]);
  return {mv, sk, pl:0, pr:0, jUntil:0, dUntil:0};
}
function scrApply(f){   // rewires this frame's inputs (human or bot) before stepF reads them; scrRestore puts the raw ones back (a bot keeps its own state)
  const S = f.scr, I = f.in, saved = {l:I.l, r:I.r, held:I.held};
  const edge = {l:I.l && !S.pl ? 1 : 0, r:I.r && !S.pr ? 1 : 0, jump:f.jq ? 1 : 0, drop:f.dq ? 1 : 0};
  if(f.jq) S.jUntil = G.t + .3; if(f.dq) S.dUntil = G.t + .3;
  const hold = {l:I.l ? 1 : 0, r:I.r ? 1 : 0, jump:G.t < S.jUntil ? 1 : 0, drop:G.t < S.dUntil ? 1 : 0};
  S.pl = I.l; S.pr = I.r;
  const out = {l:0, r:0, jump:0, drop:0};
  for(const k in S.mv){ const t = S.mv[k]; out[t] = (t === 'l' || t === 'r') ? hold[k] : edge[k]; }   // direction targets follow the HELD state, jump / drop targets fire once per press
  I.l = out.l; I.r = out.r; f.jq = !!out.jump; f.dq = !!out.drop;
  let nAq = false, nSkq = null;
  if(f.aq){ const am = I.aim; nSkq = {i:+S.sk.atk[1], ax:am ? am.x : f.face, ay:am ? am.y : 0, drag:!!am, m:am ? Math.min(1, Math.hypot(am.x, am.y)) : 1}; }   // the ATK button casts a skill
  if(f.skq){ const t = S.sk['s' + f.skq.i]; if(t === 'atk') nAq = true; else nSkq = {...f.skq, i:+t[1]}; }                                          // a skill button casts another skill (or attacks)
  f.aq = nAq; f.skq = nSkq; I.held = false;
  return saved;
}
function scrRestore(f, sv){ f.in.l = sv.l; f.in.r = sv.r; f.in.held = sv.held; }
function makeSovFx(Z){   // the mirror dimension's cracked panes (a jittered triangle mesh, normalized 0..1) and the floating fragments
  const r = Math.random, C = 9, R = 6, V = [], tints = ['150,110,230', '200,170,255', '90,60,170', '235,225,255'], tris = [], frag = [];
  for(let j = 0; j <= R; j++){ V.push([]); for(let i = 0; i <= C; i++){ const e = i === 0 || j === 0 || i === C || j === R; V[j].push([(i + (e ? 0 : (r() - .5) * .7)) / C, (j + (e ? 0 : (r() - .5) * .7)) / R]); } }
  const add = (a, b, c) => tris.push({p:[a, b, c], c:tints[Math.floor(r() * 4)], a:.06 + r() * .16, ph:r() * 6.28, spin:(r() - .5) * 3, k:.6 + r() * .8, fallAt:r() < .55 ? 1 + r() * Math.max(1, Z.d.dur - 2.5) : 1e9});
  for(let j = 0; j < R; j++) for(let i = 0; i < C; i++){
    const a = V[j][i], b = V[j][i + 1], c = V[j + 1][i], d = V[j + 1][i + 1];
    if(r() < .5){ add(a, b, c); add(b, d, c); } else { add(a, b, d); add(a, d, c); }
  }
  for(let i = 0; i < 42; i++) frag.push({x:r(), y:r(), s:8 + r() * 34, rot:r() * 6.28, vr:(r() - .5) * 2.4, vy:.015 + r() * .07, vx:(r() - .5) * .02, a:.15 + r() * .4, t:tints[Math.floor(r() * 4)], q:.4 + r() * .6});
  Z.mesh = tris; Z.frag = frag;
}
function sovStart(Z){   // the cast is done: everything happens at once
  const f = Z.src, d = Z.d, r = Math.random; Z.ph = 'on'; Z.t = 0;
  if(f.A && f.A.skill === 'sysoverride'){ f.atk = 0; f.atkCd = Math.min(f.atkCd, .1); f.A = f.base || f.K.basic; }   // the cast pose is over: she is free to move AND fight for the whole override
  G.shake = Math.max(G.shake, .5); G.hs = Math.max(G.hs || 0, .1);
  G.waves.push({x:f.x, y:f.y - 20, r:W * 1.2, life:.8, max:.8, col:'#e0c3ff', fill:'#9d4edd'}); G.pops.push({x:f.x, y:f.y - f.h - 30, txt:'SYSTEM OVERRIDE', life:1.2});
  foesOf(f).forEach(e => { e.scr = makeScr(); e.glNext = .9 + r() * .9; G.pops.push({x:e.x, y:e.y - e.h - 18, txt:'CONTROLS CORRUPTED', life:1}); });   // 1. scrambled controls
  const keep = G.P.filter(p => p.main || p.type === 'solid'), main = keep.find(p => p.main), fl = G.P.filter(p => !(p.main || p.type === 'solid')), K = fl.length; Z.keep = keep;   // main islands and pillars stay put                                                                          // 2. false platforms
  Z.saved = fl.map(p => ({p, x:p.x, y:p.y, w:p.w}));
  const pool = fl.map(p => ({x:p.x, y:p.y, w:p.w}));   // every position the illusion can use: the old platform spots + d.extra new ones
  for(let n = 0, t = 0; n < (d.extra == null ? 2 : d.extra) && t < 300; t++){
    const w = 110 + r() * 90, x = 60 + r() * (W - 120 - w), y = Math.round(main.y - 105 * (1 + Math.floor(r() * 2)) + (r() - .5) * 20);
    if(pool.every(q => Math.abs(q.y - y) > 60 || x + w + 30 < q.x || x > q.x + q.w + 30) && !keep.some(k => k.type === 'solid' && x + w > k.x && x < k.x + k.w && y > k.y - 20 && y < k.y + k.h)){ pool.push({x, y, w}); n++; }
  }
  const taken = new Set(), reals = [];
  shuffle([...Array(K).keys()]).slice(0, Math.min(d.real || 3, K)).forEach(i => {   // exactly d.real platforms move, each to a DIFFERENT position
    const free = pool.map((_, j) => j).filter(j => j !== i && !taken.has(j)), j = free[Math.floor(r() * free.length)];
    taken.add(j); const p = fl[i], s = pool[j]; p.x = s.x; p.y = s.y; p.w = s.w; reals.push(p);
  });
  Z.fakes = pool.map((s, j) => taken.has(j) ? null : {x:s.x, y:s.y, w:s.w, h:16, fake:1}).filter(Boolean);   // everywhere else: an identical fake
  G.P = [...keep, ...reals]; Z.swapT = .6;
}
function endSysOv(){   // time is up (or Errata was KO'd): the real platforms go home, the fakes vanish, controls come back
  const Z = G.sov; if(!Z || Z.ph === 'fade') return;
  if(Z.ph === 'cast'){ G.sov = null; return; }
  const main = G.P.find(p => p.main);
  Z.saved.forEach(s => { s.p.x = s.x; s.p.y = s.y; s.p.w = s.w; });
  G.P = [...(Z.keep || [main]), ...Z.saved.map(s => s.p)]; Z.fakes = []; Z.swapT = .6;
  G.f.forEach(e => { e.scr = null; });
  G.waves.push({x:W / 2, y:main.y, r:W * 1.2, life:.7, max:.7, col:'#c084fc', fill:'#7e22ce'}); G.pops.push({x:Z.src.x, y:Z.src.y - Z.src.h - 30, txt:'REALITY RESTORED', life:1});
  Z.ph = 'fade'; Z.t = 0;
}
function sovBusy(e){ return e.dead || e.capturedBy != null || e.slam || e.onsl || e.slaughter || e.uent || e.shd || e.rush || e.hk || e.fc || e.fl || e.sc || e.ls || e.fakeFall || e.rec > 0; }
function sovGlitch(e){   // glitch displacement: teleport to a random spot on a REAL platform
  const sp = randomSpots(1, G.f.filter(q => !q.dead))[0]; if(!sp) return;
  glassBurst(e.x, e.y - e.h / 2, 14, 26, 380);
  blinkTo(e, sp.x, sp.y, foeOf(e)); e.vx = 0; e.vy = 0; e.flash = .12;
  glassBurst(e.x, e.y - e.h / 2, 14, 26, 380);
}
function stepSysOv(dt){
  const Z = G.sov; if(!Z) return;
  const f = Z.src, d = Z.d; Z.t += dt; Z.age += dt; if(Z.swapT > 0) Z.swapT -= dt;
  if(Z.ph === 'cast'){
    if(f.dead || f.stun > 0 || f.capturedBy != null || f.frz > 0 || !f.A || f.A.skill !== 'sysoverride'){   // hit / caught during the cast: it fizzles
      G.sov = null; if(d.failCd != null) f.uc = d.failCd;
      if(f.A && f.A.skill === 'sysoverride'){ f.atk = 0; f.A = f.base || f.K.basic; }
      G.pops.push({x:f.x, y:f.y - f.h - 22, txt:'INTERRUPTED', life:.8}); glassBurst(f.x, f.y - f.h / 2, 16, 40, 320);
      return;
    }
    if(Math.random() < dt * 50){ const px = f.x + (Math.random() - .5) * 260, py = f.y - Math.random() * 130; G.parts.push({x:px, y:py, vx:(f.x - px) * 2.6, vy:(f.y - f.h / 2 - py) * 2.6, life:.35, col:['#c084fc', '#f3e8ff', '#7e22ce'][Math.floor(Math.random() * 3)]}); }
    if(Z.t >= d.cast) sovStart(Z);
    return;
  }
  if(Z.ph === 'fade'){ if(Z.t >= (d.fade || .8)) G.sov = null; return; }
  const prog = Math.min(1, Z.t / d.dur);
  foesOf(f).forEach(e => {
    if(e.glNext == null) e.glNext = 1;
    e.glNext -= dt; if(e.glNext > 0) return;
    if(sovBusy(e)){ e.glNext = .25; return; }
    sovGlitch(e);
    e.glNext = (d.glitchMin + Math.random() * (d.glitchMax - d.glitchMin)) * (1 - (d.glitchTighten == null ? .5 : d.glitchTighten) * prog);   // unpredictable, and ever more often
  });
  if(Z.t >= d.dur) endSysOv();
}
function fakePlatStep(f, py){   // a fake platform: solid for Errata's team, an enemy that lands on it falls through
  const Z = G.sov, ally = f.team === Z.src.team;
  for(const p of Z.fakes){
    if(f.x + f.w / 2 > p.x && f.x - f.w / 2 < p.x + p.w && py <= p.y + 1 && f.y >= p.y){
      if(ally){ f.y = p.y; f.vy = 0; f.gr = true; f.jumps = 2; return; }
      if(!f.fakeFall){
        f.fakeFall = {dmg:Math.round(f.max * (Z.d.fallDmg == null ? .2 : Z.d.fallDmg))};
        G.rings.push({x:f.x, y:p.y, life:.25}); glassBurst(f.x, p.y, 12, 30, 300); G.pops.push({x:f.x, y:f.y - f.h - 10, txt:'FALSE!', life:.7});
      }
    }
  }
}
function fakeFallEnd(f, off){   // the fall through a false platform ends: fall damage; if they are still alive and fell out of the arena they come back on a real platform
  const dmg = f.fakeFall ? f.fakeFall.dmg : 0; f.fakeFall = null;
  f.hp -= dmg; f.flash = .15; G.shake = Math.max(G.shake, .12);
  if(f.hp <= 0){ ko(f); return; }                                                  // 0 HP: a normal KO (loses a life, respawns through the usual death system)
  if(off){
    const sp = randomSpots(1, G.f.filter(q => !q.dead))[0];
    f.vx = f.vy = 0; f.stun = 0; f.atk = 0; f.A = f.base || f.K.basic; f.charging = false; f.chg = 0; f.rush = null; f.hk = null; f.inv = Math.max(f.inv, .6);
    if(sp) blinkTo(f, sp.x, sp.y, foeOf(f)); else { f.x = W / 2; f.y = 0; }
  }
  G.pops.push({x:f.x, y:f.y - f.h - 6, txt:dmg, life:.8});
}
function sovJit(p){ const k = G.sov.swapT / .6; return {...p, x:p.x + (Math.random() - .5) * 10 * k, y:p.y + (Math.random() - .5) * 6 * k}; }   // platforms flicker for a moment when the swap happens
function drawMirrorWorld(){   // SHATTERED REALITY: a collapsing mirror dimension (screen space): cracked panes that slip away, floating + falling fragments, glitch bars
  const Z = G.sov, d = Z.d, w = view.w, h = view.h, T = Z.age, ton = Math.max(0, T - d.cast);
  const k = Z.ph === 'cast' ? Math.min(.35, Z.t / d.cast * .35) : Z.ph === 'on' ? Math.min(1, .35 + Z.t * 1.5) : Math.max(0, 1 - Z.t / (d.fade || .8));
  if(k <= 0 || !Z.mesh) return;
  cx.save();
  const g = cx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2a0b4f'); g.addColorStop(.55, '#0b0418'); g.addColorStop(1, '#16062e');
  cx.globalAlpha = k * .34; cx.fillStyle = g; cx.fillRect(0, 0, w, h);   // softer backdrop: the stage stays readable
  cx.lineWidth = 1;
  Z.mesh.forEach((tr, n) => {
    const fl = Math.max(0, ton - tr.fallAt); if(fl > 3.4) return;   // fell away: a dark hole is left behind
    const P = tr.p, x0 = P[0][0] * w, y0 = P[0][1] * h, x1 = P[1][0] * w, y1 = P[1][1] * h, x2 = P[2][0] * w, y2 = P[2][1] * h;
    cx.save();
    if(fl > 0){ const mx = (x0 + x1 + x2) / 3, my = (y0 + y1 + y2) / 3; cx.translate(mx, my + fl * fl * 150 * tr.k); cx.rotate(fl * tr.spin); cx.translate(-mx, -my); }
    cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.lineTo(x2, y2); cx.closePath();
    cx.fillStyle = 'rgba(' + tr.c + ',' + (tr.a * .5 * (.75 + .25 * Math.sin(T * 1.3 + tr.ph)) * k) + ')'; cx.fill();
    cx.strokeStyle = 'rgba(235,215,255,' + (.10 * k) + ')'; cx.stroke();
    if(n % 9 === 0){ cx.translate(1.2, 0); cx.strokeStyle = 'rgba(0,240,255,' + (.07 * k) + ')'; cx.stroke(); cx.translate(-2.4, 0); cx.strokeStyle = 'rgba(255,60,210,' + (.07 * k) + ')'; cx.stroke(); }   // colour-split edge
    cx.restore();
  });
  Z.frag.forEach((q, qi) => {   // floating mirror fragments (only every third one is drawn: fewer, fainter shards)
    if(qi % 3) return;   // position is a pure function of time
    const x = (((q.x + q.vx * T) % 1) + 1) % 1 * w, y = (((q.y + q.vy * T * q.q) % 1) + 1) % 1 * h, a = q.rot + q.vr * T, c = Math.cos(a), s = Math.sin(a), R = q.s;
    const pt = (px, py) => [x + px * c - py * s, y + px * s + py * c];
    const A = pt(0, -R), B = pt(R * .55, 0), C = pt(0, R * .8), D = pt(-R * .5, R * .1);
    cx.beginPath(); cx.moveTo(A[0], A[1]); cx.lineTo(B[0], B[1]); cx.lineTo(C[0], C[1]); cx.lineTo(D[0], D[1]); cx.closePath();
    cx.fillStyle = 'rgba(' + q.t + ',' + (q.a * .5 * k) + ')'; cx.fill(); cx.strokeStyle = 'rgba(255,255,255,' + (.14 * k) + ')'; cx.stroke();
  });
  for(let i = 0; i < 1; i++) if(Math.sin(T * 7 + i * 13.7) > .93){ cx.fillStyle = i % 2 ? 'rgba(0,240,255,' + (.05 * k) + ')' : 'rgba(255,60,210,' + (.05 * k) + ')'; cx.fillRect(0, (((T * .37 + i * .31) % 1) * h), w, 3 + i * 3); }   // glitch bars
  cx.restore();
}
function drawSovFx(){   // (world space) a small glitch mark over every corrupted enemy
  const Z = G.sov; if(!Z || Z.ph !== 'on') return;
  G.f.forEach(e => {
    if(!e.scr || e.dead) return;
    const x = e.x, y = e.y - e.h - 12;
    cx.save(); cx.globalAlpha = .55 + .35 * Math.sin(G.t * 18 + e.idx);
    cx.fillStyle = '#00f0ff'; cx.fillRect(x - 9 + Math.sin(G.t * 31) * 2, y, 18, 2);
    cx.fillStyle = '#ff3cd2'; cx.fillRect(x - 6 - Math.sin(G.t * 27) * 2, y + 4, 12, 2);
    cx.restore();
  });
}
function drawSovHud(){   // (screen space) when YOU are the one with scrambled controls: glitch scan bars + a warning
  const Z = G.sov, a = G.f[G.me]; if(!Z || !a || !a.scr || Z.ph !== 'on') return;
  const w = view.w, h = view.h, T = G.t;
  cx.save();
  for(let i = 0; i < 4; i++){ const y = ((T * (.6 + i * .17) + i * .29) % 1) * h; cx.fillStyle = i % 2 ? 'rgba(255,60,210,.04)' : 'rgba(0,240,255,.04)'; cx.fillRect(0, y, w, 2 + (i % 3) * 3); }
  cx.font = '900 14px system-ui'; cx.textAlign = 'center';
  cx.fillStyle = 'rgba(0,240,255,.8)'; cx.fillText('CONTROLS CORRUPTED', w / 2 - 1, 112);
  cx.fillStyle = 'rgba(255,60,210,.8)'; cx.fillText('CONTROLS CORRUPTED', w / 2 + 1, 113);
  cx.fillStyle = '#fff'; cx.fillText('CONTROLS CORRUPTED', w / 2, 112.5);
  cx.restore();
}
// ---- MIETTE: STICKY SITUATION (passive kind 'paint') + PAINT ROLLER (held key kind 'roller') ----
// PASSIVE (skills.js passive:{max, slow, jump, decay}): each landed BASIC hit = +1 Paint Stack on that enemy (e.paint = {n, tm, d}), max d.max. Every stack slows them by d.slow (x n); at d.max they also jump
//   only d.jump x as high. Every enemy has its own counter. If she stops painting, 1 stack is lost every d.decay s (e.paint.tm); every hit (or Paint Roller application) refreshes that timer.
// HELD KEY (skills.js hold:{after, speed, reach, maxLen, tick}): HOLD ATK (after s; a quick tap is still the combo) = she walks (at d.speed x) while dragging the brush along the floor, laying paint at the brush tip
//   (f.trail = [{x1, x2, y, col, sid}], newest last). The trail never grows past d.maxLen px: new paint eats the oldest part. Letting go only stops painting: the paint stays until it is replaced.
//   Every d.tick s an enemy stands on ANY of her paint it gets +1 Paint Stack (see trailStep). f.roller = {t, d, last, face, col, sid} while she paints; art.js reads it (and writes f.rollDx = brush tip reach).
const PAINT_COLS = [{c:'#ff5fa2', d:'#c93d79', l:'#ffb3d3'}, {c:'#2fd0c4', d:'#1b8f87', l:'#a6f3ec'}, {c:'#ffd23f', d:'#d9a21a', l:'#fff0a8'}];   // same three colors as art.js PAINT
function paintApply(e, P){
  const S = e.paint || (e.paint = {n:0, tm:0, d:P}), was = S.n; S.d = P;
  if(S.n < P.max) S.n++;
  S.tm = P.decay;                                                       // refreshes the decay timer of every stack
  for(let i = 0; i < 6; i++) G.parts.push({x:e.x + (Math.random() - .5) * 16, y:e.y - Math.random() * e.h * .6, vx:(Math.random() - .5) * 160, vy:-Math.random() * 140, life:.35, col:PAINT_COLS[i % 3].c});
  if(was < P.max && S.n >= P.max) G.pops.push({x:e.x, y:e.y - e.h - 22, txt:'STUCK!', life:.8});
}
function paintStep(f, dt){
  const S = f.paint; S.tm -= dt;
  if(S.tm <= 0){ S.n--; S.tm = S.d.decay; if(S.n <= 0) f.paint = null; }   // 1 stack every d.decay s
}
const paintSlow = f => f.paint ? 1 - f.paint.n * f.paint.d.slow : 1;                                    // movement speed multiplier
const paintJump = f => f.paint && f.paint.n >= f.paint.d.max ? f.paint.d.jump : 1;                       // jump power multiplier (only at full stacks)
function rollerEnd(f){
  f.roller = null;
  if(f.A && f.A.skill === 'roller'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .15); }
}
function layPaint(f, R, x0, x1, y, d){
  const T = f.trail || (f.trail = []), last = T[T.length - 1], dir = Math.sign(x1 - x0);
  if(last && last.sid === R.sid && last.y === y && last.x2 === x0 && Math.sign(last.x2 - last.x1) === dir) last.x2 = x1;   // same stroke: just make it longer
  else T.push({x1:x0, x2:x1, y, col:R.col, sid:R.sid});
  let L = T.reduce((a, s) => a + Math.abs(s.x2 - s.x1), 0);
  while(L > d.maxLen && T.length){                                                                       // too long: the OLDEST paint is replaced
    const s = T[0], len = Math.abs(s.x2 - s.x1), ex = L - d.maxLen;
    if(len <= ex){ T.shift(); L -= len; } else { s.x1 += Math.sign(s.x2 - s.x1) * ex; L = d.maxLen; }
  }
}
function rollerStep(f, dt){
  const d = f.K.hold;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  const R = f.roller;
  if(R){
    if(!f.in.held || f.stun > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.frz > 0 || !f.gr || !f.A || f.A.skill !== 'roller'){ rollerEnd(f); return; }   // let go / hit / left the floor: the painting stops
    R.t += dt; f.atk = f.A.time; f.atkCd = Math.max(f.atkCd, .2);
    const reach = Math.max(14, Math.min(60, f.rollDx == null ? d.reach : f.rollDx)), tx = f.x + f.face * reach;     // where the bristles touch the floor
    if(R.face !== f.face){ R.last = null; R.face = f.face; }
    const pl = G.P.find(p => Math.abs(p.y - f.y) < 6 && tx > p.x + 3 && tx < p.x + p.w - 3);                          // paint only goes on the platform she is on
    if(pl){ if(R.last != null && Math.abs(tx - R.last) > .5) layPaint(f, R, R.last, tx, pl.y, d); R.last = tx; } else R.last = null;
    if(pl && Math.random() < dt * 12) G.parts.push({x:tx, y:f.y - 3, vx:(Math.random() - .5) * 70, vy:-30 - Math.random() * 70, life:.3, col:PAINT_COLS[R.col].c});
    return;
  }
  if(f.in.held && f.heldT >= d.after && f.gr && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:1, cd:.2, root:false, noSlash:true, step:0}));
    f.rollCol = ((f.rollCol == null ? 2 : f.rollCol) + 1) % 3;                                                        // every stroke dips the brush in the next color
    f.roller = {t:0, d, last:null, face:f.face, col:f.rollCol, sid:++HID}; f.comboT = 0; f.aqB = 0; f.charging = false; f.chg = 0;
  }
}
function trailStep(f, dt){   // keeps only the paint that still lies on a platform, and sticks the enemies standing in it
  const T = f.trail, d = f.K.hold, P = f.K.passive;
  for(let i = T.length - 1; i >= 0; i--){
    const s = T[i], a = Math.min(s.x1, s.x2), b = Math.max(s.x1, s.x2);
    if(!G.P.some(p => Math.abs(p.y - s.y) < 3 && b > p.x && a < p.x + p.w)) T.splice(i, 1);
  }
  if(!P || P.kind !== 'paint') return;
  foesOf(f).forEach(e => {
    const st = e.pst || (e.pst = {});
    const on = e.gr && e.capturedBy == null && T.some(s => Math.abs(e.y - s.y) < 4 && e.x > Math.min(s.x1, s.x2) - 4 && e.x < Math.max(s.x1, s.x2) + 4);
    if(!on){ st[f.idx] = 0; return; }
    st[f.idx] = (st[f.idx] || 0) + dt;
    if(st[f.idx] >= d.tick){ st[f.idx] = 0; paintApply(e, P); }                                                       // +1 Paint Stack at a fixed interval
  });
}
function drawPaintTrails(){
  cx.save(); cx.lineCap = 'round';
  G.f.forEach(f => {
    if(!f.trail || !f.trail.length) return;
    f.trail.forEach(s => {
      const a = Math.min(s.x1, s.x2), b = Math.max(s.x1, s.x2), pc = PAINT_COLS[s.col % 3], y = s.y;
      cx.strokeStyle = pc.d; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(a, y - 1.5); cx.lineTo(b, y - 1.5); cx.stroke();      // dark edge
      cx.strokeStyle = pc.c; cx.lineWidth = 4.4; cx.beginPath(); cx.moveTo(a, y - 2); cx.lineTo(b, y - 2); cx.stroke();          // the paint
      cx.globalAlpha = .7; cx.strokeStyle = pc.l; cx.lineWidth = 1.3; cx.beginPath(); cx.moveTo(a + 1.5, y - 3.6); cx.lineTo(b - 1.5, y - 3.6); cx.stroke(); cx.globalAlpha = 1;   // wet shine
      cx.fillStyle = pc.c;
      for(let x = Math.ceil(a / 9) * 9; x < b; x += 9){
        const r = iceRnd(x * .37 + s.sid);
        cx.beginPath(); cx.arc(x, y - 3.4, 1.2 + 1.5 * r, 0, 7); cx.fill();                                                    // lumps on top
        if(r > .62){ cx.beginPath(); cx.arc(x + 2, y + 1.6 + 1.6 * r, 1 + r, 0, 7); cx.fill(); }                               // a drip
      }
    });
  });
  cx.restore();
}
function drawPaintStacks(){   // the Paint Stacks above an enemy's head: one dot per stack (the last one is gold)
  G.f.forEach(e => {
    const S = e.paint; if(!S || !S.n || e.dead) return;
    const x0 = e.x - (S.d.max - 1) * 3.6, y = e.y - e.h - 8;
    for(let i = 0; i < S.d.max; i++){
      cx.beginPath(); cx.arc(x0 + i * 7.2, y, 2.8, 0, 7);
      if(i < S.n){ cx.fillStyle = i === S.d.max - 1 ? '#ffd23f' : '#ff5fa2'; cx.fill(); cx.strokeStyle = '#0b0f1c'; cx.lineWidth = 1; cx.stroke(); }
      else { cx.fillStyle = 'rgba(255,255,255,.14)'; cx.fill(); }
    }
  });
}
// MASTERPIECE: the giant symbol she paints on the floor (under the fighters): outer circle, five-point star, inner circle. It is drawn stroke by stroke while she paints (k 0..1), then fades after the blast.
// MASTERPIECE (redesign): she paints a CHILD'S DRAWING standing up behind the arena, stroke by stroke, in this order: sun, mountains, grass, tree, house. Then it EXPLODES in paint.
// MP_ART = the strokes. Coordinates are (u, v): u = left / right (-1..1 of the blast radius), v = height above the floor (same scale). Every shape is wobbly like a kid drew it; closed shapes get a soft crayon fill once their outline is finished.
const MP_ART = (() => {
  const wob = (u, v, i) => Math.sin(i * 12.9898 + u * 78.233 + v * 37.719) * 43758.5453 % 1 * .012, out = [];
  const poly = (pts, closed) => { const r = []; const P = closed ? pts.concat([pts[0]]) : pts;
    for(let i = 0; i < P.length - 1; i++){ const a = P[i], b = P[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .07)); for(let k = 0; k < n; k++){ const t = k / n, u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t; r.push([u + wob(u, v, r.length), v + wob(v, u, r.length + 7)]); } }
    r.push(P[P.length - 1].slice()); return r; };
  const circ = (cu, cv, rr, n) => Array.from({length:n}, (_, i) => { const a = -1.5708 + i / n * 6.2832; return [cu + Math.cos(a) * rr, cv + Math.sin(a) * rr]; });
  const add = (pts, c, w, closed, fill) => out.push({p:poly(pts, closed), c, w, fill:!!fill});
  add(circ(.62, .93, .15, 22), '#ffd61a', 10, true, true);                                                              // SUN
  for(let i = 0; i < 9; i++){ const a = i / 9 * 6.2832 + .3; add([[.62 + Math.cos(a) * .22, .93 + Math.sin(a) * .22], [.62 + Math.cos(a) * .33, .93 + Math.sin(a) * .33]], '#ffd61a', 8, false); }   // its rays
  add([[-.98, 0], [-.62, .8], [-.2, 0]], '#8a3bd9', 10, true, true);                                                    // big mountain
  add([[-.62, .8], [-.7, .62], [-.62, .67], [-.54, .6]], '#ffffff', 7, true, true);                                      // its snow cap
  add([[-.4, 0], [-.05, .52], [.3, 0]], '#2a62ff', 10, true, true);                                                     // small mountain
  add(Array.from({length:21}, (_, i) => [-1 + i * .1, .02 + (i % 2 ? .035 : -.01)]), '#2ecc4a', 10, false);              // grass line
  add([[-.8, 0], [-.8, .27], [-.7, .27], [-.7, 0]], '#8a5a2b', 9, true, true);                                          // tree trunk
  add(circ(-.75, .46, .2, 24), '#2ecc4a', 10, true, true);                                                              // tree crown
  add([[.2, 0], [.64, 0], [.64, .36], [.2, .36]], '#ff8a1f', 10, true, true);                                            // house walls
  add([[.13, .36], [.42, .64], [.71, .36]], '#e3202d', 10, true, true);                                                  // roof
  add([[.36, 0], [.36, .2], [.47, .2], [.47, 0]], '#2a62ff', 8, true, true);                                            // door
  add([[.52, .15], [.52, .27], [.6, .27], [.6, .15]], '#ffd61a', 8, true, true);                                        // window
  add([[.56, .5], [.56, .65], [.64, .65], [.64, .45]], '#e3202d', 8, false);                                            // chimney
  out.forEach(s => { s.len = 0; for(let i = 1; i < s.p.length; i++) s.len += Math.hypot(s.p[i][0] - s.p[i - 1][0], s.p[i][1] - s.p[i - 1][1]); });
  out.total = out.reduce((a, s) => a + s.len, 0);
  return out;
})();
function drawMasterpiece(){
  G.f.forEach(f => {
    const Z = f.mp; if(!Z) return;
    const d = Z.d, R = d.radius * .92, cast = Z.ph === 'cast', k = cast ? clampN((Z.t - Z.Tj) / Z.Tp, 0, 1) : 1;
    if(cast && k <= 0) return;
    const X = u => Z.x + u * R, Y = v => Z.y0 - 2 - v * R, pu = .75 + .25 * Math.sin(G.t * 14);
    cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.globalAlpha = cast ? 1 : Math.max(0, 1 - Z.ft / (d.fade || .8));
    cx.fillStyle = 'rgba(255,255,255,' + (.1 * k * pu) + ')'; cx.beginPath(); cx.roundRect ? cx.roundRect(X(-1.04), Y(1.28), R * 2.08, R * 1.3, 14) : cx.rect(X(-1.04), Y(1.28), R * 2.08, R * 1.3); cx.fill();   // a faint "paper" so the picture reads on any background
    let left = k * MP_ART.total, head = null; const pend = [];
    for(const s of MP_ART){
      if(left <= 0) break;
      const done = left >= s.len; pend.push({s, n:done ? s.p.length : -1, left});
      let l = left, last = s.p.length; if(!done){ last = 1; let acc = 0; for(let i = 1; i < s.p.length; i++){ const L = Math.hypot(s.p[i][0] - s.p[i - 1][0], s.p[i][1] - s.p[i - 1][1]); if(acc + L > left) break; acc += L; last = i + 1; } }
      pend[pend.length - 1].last = last; left -= s.len;
    }
    for(const q of pend){                                                                                       // 1. crayon fill of finished closed shapes
      const s = q.s; if(!s.fill || q.n < 0) continue;
      cx.globalAlpha = (cast ? .34 : .34 * Math.max(0, 1 - Z.ft / (d.fade || .8))); cx.fillStyle = s.c; cx.beginPath(); s.p.forEach((a, i) => i ? cx.lineTo(X(a[0]), Y(a[1])) : cx.moveTo(X(a[0]), Y(a[1]))); cx.closePath(); cx.fill();
    }
    cx.globalAlpha = cast ? 1 : Math.max(0, 1 - Z.ft / (d.fade || .8));
    for(let pass = 0; pass < 2; pass++) for(const q of pend){                                                  // 2. outlines (dark edge pass, then the paint)
      const s = q.s; cx.strokeStyle = pass ? s.c : '#0b0f1c'; cx.lineWidth = pass ? s.w * R / 184 : (s.w + 4) * R / 184;
      cx.beginPath(); cx.moveTo(X(s.p[0][0]), Y(s.p[0][1]));
      for(let i = 1; i < q.last; i++) cx.lineTo(X(s.p[i][0]), Y(s.p[i][1]));
      let part = null;
      if(q.n < 0 && q.last < s.p.length){ const a = s.p[q.last - 1], b = s.p[q.last]; let acc = 0; for(let i = 1; i < q.last; i++) acc += Math.hypot(s.p[i][0] - s.p[i - 1][0], s.p[i][1] - s.p[i - 1][1]); const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = clampN((q.left - acc) / L, 0, 1); part = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; cx.lineTo(X(part[0]), Y(part[1])); }
      cx.stroke();
      if(pass && (q.n < 0 || q === pend[pend.length - 1])){ const e = part || s.p[q.last - 1]; head = {x:X(e[0]), y:Y(e[1]), c:s.c}; }
    }
    if(cast && k < 1 && head){   // the wet tip: a blob where the paint is landing + a thin drip line up to her brush
      cx.globalAlpha = .55; cx.strokeStyle = '#ffffff'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(head.x, head.y); cx.lineTo(Z.x, f.y - 10); cx.stroke();
      cx.globalAlpha = 1; cx.fillStyle = head.c; cx.beginPath(); cx.arc(head.x, head.y, 6, 0, 7); cx.fill(); cx.strokeStyle = '#0b0f1c'; cx.lineWidth = 2; cx.stroke();
    }
    cx.restore();
  });
}
// ---- MIETTE: PAINT BOMB (held key kind 'paintbomb') ----
// skills.js hold:{after, charge, minT, minK, cd, slam, at, rMin, rMax, nMin, nMax, dmgMin, dmgMax, kbx, kby, land, wet, dry, life, slow, trap, grace}.
// FLOW: HOLD ATK (after s) = she plants her feet (no walking) and CHARGES: f.pb = {ph:'charge', t, k (0..1 = t / charge), sz}. The longer she holds (up to d.charge s) the bigger the bomb.
//   LET GO = SLAM (ph 'slam', d.slam s). At d.at (0..1 of the slam) it EXPLODES (pbBlast): a small hit (damage + knockback) to every enemy inside the radius (rMin..rMax by charge) and nMin..nMax paint
//   puddles (G.pbp, plain data: online guests draw them) land on the platforms around her, ALWAYS a mix of red, blue and yellow (it ignores her passive color). A hit / freeze / grab while charging cancels
//   it (no cooldown). Letting go in the first d.minT s does nothing. The cooldown starts when the bomb goes off.
// PUDDLE LIFE (p.t = seconds since it was thrown): flight (p.land) -> WET until p.land + p.W: an enemy standing in it is slowed (p.S) but can walk out -> DRYING p.D s (still wet) -> HARDENED until p.T:
//   an enemy that steps in (or is standing in it when it dries) is IMMOBILIZED p.Tp s (f.rootT = the same root the Crystal Coffin uses: no walking / jumping / dashes, attacks still work; f.pbt = the stone paint on his feet).
//   Once per enemy per puddle, and after the shell shatters he cannot be trapped again for p.G s (overlapping paint can never chain-lock him).
const PB_LERP = (a, b, k) => a + (b - a) * k;
const pbCol = (h, k) => { const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 'rgb(' + Math.round(r + (132 - r) * k) + ',' + Math.round(g + (128 - g) * k) + ',' + Math.round(b + (140 - b) * k) + ')'; };   // a color pulled toward stone grey
function pbEnd(f){
  f.pb = null;
  if(f.A && (f.A.skill === 'paintbomb' || f.A.skill === 'bombslam')){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .15); }
}
function bombStep(f, dt){
  const d = f.K.hold, B = f.pb;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  if(!f.in.held) f.pbLock = false;                                // one charge per press
  if(f.pbCd > 0) f.pbCd -= dt;
  if(B){
    if(f.stun > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.frz > 0 || !f.A || (f.A.skill !== 'paintbomb' && f.A.skill !== 'bombslam')){ pbEnd(f); return; }   // hit / frozen / grabbed / another skill: the charge fizzles
    B.t += dt; f.vx = 0;
    if(B.ph === 'charge'){
      f.atk = f.A.time; f.atkCd = Math.max(f.atkCd, .2);
      B.k = Math.min(1, B.t / d.charge); f.A.bk = B.k;                                  // art.js reads A.bk for the shaking
      if(B.k >= 1 && !B.full){ B.full = 1; G.pops.push({x:f.x, y:f.y - f.h - 40, txt:'MAX!', life:.6}); G.rings.push({x:f.x, y:f.y - f.h / 2, life:.25}); }
      if(!f.in.held){
        if(B.t < d.minT){ pbEnd(f); return; }                                           // let go at once: nothing happens
        B.sz = d.minK + (1 - d.minK) * B.k; B.ph = 'slam'; B.t = 0; B.blast = 0;
        startSkillA(f, skillA(d, {time:d.slam, cd:d.slam, root:true, skill:'bombslam', f1:d.at}));
      }
      return;
    }
    if(!B.blast && B.t >= d.slam * d.at){ B.blast = 1; pbBlast(f, B); }
    if(B.t >= d.slam) pbEnd(f);
    return;
  }
  if(f.in.held && !f.pbLock && f.heldT >= d.after && !(f.pbCd > 0) && f.gr && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && !f.cf && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:1, cd:.2, root:true, skill:'paintbomb'}));
    f.pb = {ph:'charge', t:0, k:0, sz:0}; f.pbLock = true; f.comboT = 0; f.aqB = 0; f.charging = false; f.chg = 0;
  }
}
function pbBlast(f, B){   // the explosion: a small hit around her + the puddles
  const d = f.K.hold, k = B.sz, R = PB_LERP(d.rMin, d.rMax, k), mx = f.x, my = f.y - f.h * .5;
  f.pbCd = d.cd;
  G.shake = Math.max(G.shake, .25 + .4 * k); G.hs = Math.max(G.hs || 0, d.hitstop || .07);
  G.waves.push({x:mx, y:f.y - 4, r:R, life:.42, max:.42, col:'#e3202d', fill:'#ffd61a'}); G.waves.push({x:mx, y:f.y - 4, r:R * .66, life:.3, max:.3, col:'#2a62ff', fill:'#ffffff'}); G.rings.push({x:f.x, y:f.y - 6, life:.3});
  const cols = ['#e3202d', '#2a62ff', '#ffd61a'];
  for(let i = 0; i < 28 + 30 * k; i++){ const a = Math.random() * 6.283, v = 200 + Math.random() * (260 + 300 * k); G.parts.push({x:mx, y:my, vx:Math.cos(a) * v, vy:Math.sin(a) * v - 120, life:.55 + Math.random() * .3, col:cols[i % 3]}); }
  const A = Object.assign({}, f.A, {dmg:PB_LERP(d.dmgMin, d.dmgMax, k), kbx:d.kbx * (.7 + .6 * k), kby:d.kby, shake:d.shake, hitstop:d.hitstop});
  foesOf(f).forEach(e => {
    if(e.inv > 0 || Math.hypot(e.x - mx, (e.y - e.h / 2) - my) > R) return;
    hurt(e, {c:f.c, A, face:Math.sign(e.x - mx) || f.face, src:f});
  });
  const L = G.pbp || (G.pbp = []), n = Math.round(PB_LERP(d.nMin, d.nMax, k)), off = Math.floor(Math.random() * 3), order = Array.from({length:n}, (_, i) => i).sort(() => Math.random() - .5);
  for(let i = 0; i < n; i++){
    const x0 = f.x + (((i + .5) / n * 2 - 1) + (Math.random() - .5) * 1.2 / n) * R * 1.05;   // spread over the whole radius
    let pl = null, bd = 1e9;
    G.P.forEach(q => { if(x0 > q.x + 6 && x0 < q.x + q.w - 6 && q.y >= f.y - 130 && q.y <= f.y + 170){ const dd = Math.abs(q.y - f.y); if(dd < bd){ bd = dd; pl = q; } } });
    if(!pl) continue;
    const w = Math.min(pl.w - 8, (30 + Math.random() * 36) * (.8 + .5 * k)), x = clampN(x0, pl.x + w / 2 + 4, pl.x + pl.w - w / 2 - 4);
    L.push({id:++HID, src:f.idx, team:f.team, x, y:pl.y, w, col:(order[i] + off) % 3, t:0, ox:f.x, oy:f.y - f.h * .6, seed:Math.random() * 90, tr:[], land:d.land, W:d.wet, D:d.dry, T:d.life, Tp:d.trap, S:d.slow, G:d.grace});
  }
  if(L.length > 60) L.splice(0, L.length - 60);
}
function pbpStep(dt){   // HOST: ages every puddle, slows / traps the enemies standing in it
  const L = G.pbp; if(!L || !L.length) return;
  for(let i = L.length - 1; i >= 0; i--){
    const p = L[i]; p.t += dt;
    const base = G.P.some(q => Math.abs(q.y - p.y) < 3 && p.x > q.x - 4 && p.x < q.x + q.w + 4);
    if(p.t >= p.T || !base){ if(base && p.t >= p.land) pbsPush({x:p.x, y:p.y, gy:p.y, col:p.col, one:1, w:p.w, dir:1, seed:p.seed}); L.splice(i, 1); continue; }   // over (a dried stain stays on the floor), or the platform crumbled away
    if(p.t < p.land) continue;                                                                                                     // still flying
    const wet = p.t < p.land + p.W + p.D;
    G.f.forEach(e => {
      if(e.dead || e.team === p.team || e.capturedBy != null || !e.gr || Math.abs(e.y - p.y) > 5 || Math.abs(e.x - p.x) > p.w / 2 + 4) return;
      if(wet){
        e.slowAmt = e.slowT > 0 ? Math.max(e.slowAmt, p.S) : p.S; e.slowT = Math.max(e.slowT || 0, .12);                         // WET: slowed, never held
        if(Math.random() < dt * 14) G.parts.push({x:e.x + (Math.random() - .5) * 14, y:e.y - 2, vx:(Math.random() - .5) * 40, vy:-30 - Math.random() * 60, life:.35, col:PRIM[p.col].c});
        return;
      }
      if(p.tr.includes(e.idx) || e.pbImm > 0) return;                                                                              // once per puddle, and a short grace after a shell
      p.tr.push(e.idx); e.rootT = Math.max(e.rootT || 0, p.Tp); e.vx = 0; e.pbt = {id:p.id, t:0, T:p.Tp, col:p.col, seed:p.seed}; e.pbImm = p.Tp + p.G;   // HARDENED: immobilized right away
      G.shake = Math.max(G.shake, .12); G.rings.push({x:e.x, y:e.y - 4, life:.25}); G.pops.push({x:e.x, y:e.y - e.h - 22, txt:'STUCK!', life:.8});
      for(let j = 0; j < 14; j++) G.parts.push({x:e.x + (Math.random() - .5) * e.w, y:e.y - 2, vx:(Math.random() - .5) * 220, vy:-60 - Math.random() * 160, life:.4, col:j % 2 ? PRIM[p.col].c : '#a8a5b2'});
    });
  }
}
function pbtStep(f, dt){   // the stone paint on his feet: it lasts as long as the root, then it shatters
  const Z = f.pbt; Z.t += dt;
  if(Z.t < Z.T - .02 && f.rootT > 0 && !f.dead) return;
  if(!f.dead){
    const P = PRIM[Z.col], cs = [P.c, P.d, '#8d8a96', '#c9c6d0'];
    for(let i = 0; i < 22; i++) G.parts.push({x:f.x + (Math.random() - .5) * f.w * 1.3, y:f.y - 3 - Math.random() * 14, vx:(Math.random() - .5) * 360, vy:-80 - Math.random() * 260, life:.5 + Math.random() * .3, col:cs[i % 4]});
    G.rings.push({x:f.x, y:f.y - 4, life:.25}); G.shake = Math.max(G.shake, .1);
  }
  f.pbt = null;
}
// ---------- looks ----------
function drawPbPuddles(){   // the puddles lie on the floor (under the fighters): a thick glossy splat (WET) -> it dulls and crinkles (DRYING) -> a matte crusty plate with cracks and glints (HARDENED = trap armed)
  const L = G.pbp; if(!L || !L.length) return;
  cx.save();
  L.forEach(p => {
    const a = p.t - p.land; if(a < 0) return;                                  // (still flying: drawn above the fighters)
    const P = PRIM[p.col], fade = clampN((p.T - p.t) / .7, 0, 1), kk = clampN(a / .22, 0, 1), gr = 1 - Math.pow(1 - kk, 3) + .08 * Math.sin(kk * Math.PI) * (1 - kk), dry = clampN((a - p.W) / p.D, 0, 1), hard = a >= p.W + p.D, wetK = 1 - dry;
    const R = p.w / 2, r = R * (.3 + .7 * gr) * (hard ? 1 : 1 + .025 * Math.sin(G.t * 4 + p.seed)), x = p.x, y = p.y - 1, sd = p.seed, rn = i => iceRnd(sd + i * 7.7);
    cx.globalAlpha = fade;
    // 1) the splash marks around it: thin streaks on the floor + satellite drops (they grow out of the puddle when it lands)
    for(let i = 0; i < 2; i++){
      const sg = i ? 1 : -1, len = R * (.9 + .7 * rn(i + 40)) * gr, tx = x + sg * (r * .8 + len * .55);
      cx.fillStyle = hard ? pbCol(P.c, .55) : P.c; cx.beginPath(); cx.ellipse(tx, y + .5, len * .55, 1.5 + rn(i + 50) * 1.1, sg * .05, 0, 7); cx.fill();
    }
    for(let i = 0; i < 7; i++){
      const sg = rn(i) < .5 ? -1 : 1, dd = r * (1.05 + .85 * rn(i + 9)) * sg, rr = (1 + 2.3 * rn(i + 20)) * gr;
      cx.fillStyle = hard ? pbCol(P.c, .55) : P.c; cx.beginPath(); cx.ellipse(x + dd, y + (rn(i + 30) - .3) * 2.6, rr * 1.5, rr * .55, 0, 0, 7); cx.fill();
    }
    // 2) the body: a lobed splat, squashed to the floor. Dark underside = its thickness, then the paint, then (wet) a lighter swirl + a gloss streak
    cx.save(); cx.translate(x, y); cx.scale(1, .34);
    pcStar(0, 5.2, r * 1.04, sd, 7, false); cx.fillStyle = hard ? pbCol(P.d, .5) : P.d; cx.fill();                              // thickness
    pcStar(0, 0, r * 1.04, sd, 7, false); cx.fillStyle = pbCol(P.c, hard ? .52 : .5 * dry); cx.fill();                           // the paint (dulls while it dries)
    pcStar(-r * .1, -r * .12, r * .66, sd + 4, 6, false); cx.fillStyle = hard ? pbCol(P.l, .62) : P.l; cx.globalAlpha = fade * (hard ? .35 : .22 + .3 * wetK); cx.fill();   // lighter swirl in the middle
    if(wetK > 0){
      cx.globalAlpha = fade * .85 * wetK; cx.fillStyle = '#fff'; cx.beginPath(); cx.ellipse(-r * .3 + Math.sin(G.t * 1.6 + sd) * r * .05, -r * .34, r * .3, r * .09, -.35, 0, 7); cx.fill();   // gloss streak
      cx.globalAlpha = fade * .6 * wetK; cx.beginPath(); cx.ellipse(r * .32, -r * .18, r * .11, r * .05, -.3, 0, 7); cx.fill();
    }
    if(hard){   // crusty plate: a darker line around the edge + dry flakes
      pcStar(0, 0, r * 1.04, sd, 7, false); cx.globalAlpha = fade * .55; cx.lineWidth = 2.2; cx.strokeStyle = pbCol(P.d, .35); cx.stroke();
    }
    cx.restore();
    // 3) bubbles popping on the wet paint
    if(wetK > 0) for(let i = 0; i < 3; i++){
      const u = (G.t * .8 + i * .37 + sd) % 1, bx = x + (rn(i + 60) - .5) * r * 1.2, by = y - u * 5;
      cx.globalAlpha = fade * wetK * (1 - u) * .85; cx.strokeStyle = '#fff'; cx.lineWidth = 1; cx.beginPath(); cx.arc(bx, by, 1.2 + 1.6 * rn(i + 61), 0, 7); cx.stroke();
    }
    // 4) cracks grow while it dries, a full web once it is hard
    if(dry > 0){
      cx.globalAlpha = fade * (hard ? .9 : .8 * dry); cx.strokeStyle = 'rgba(28,20,36,.9)'; cx.lineWidth = 1.1; cx.beginPath();
      for(let i = 0; i < 6; i++){
        const an = rn(i + 70) * 6.283, l1 = r * (.35 + .25 * rn(i + 71)), l2 = r * (.7 + .25 * rn(i + 72));
        cx.moveTo(x + Math.cos(an) * r * .1, y + Math.sin(an) * r * .034); cx.lineTo(x + Math.cos(an + .2) * l1, y + Math.sin(an + .2) * l1 * .34); cx.lineTo(x + Math.cos(an - .1) * l2, y + Math.sin(an - .1) * l2 * .34);
      }
      cx.stroke();
    }
    // 5) armed: it breathes a soft glow in its own color and little glints twinkle on it (no white dashes)
    if(hard){
      const pu = .5 + .5 * Math.sin(G.t * 5 + sd);
      cx.save(); cx.translate(x, y); cx.scale(1, .34); cx.globalCompositeOperation = 'lighter';
      const g = cx.createRadialGradient(0, 0, r * .3, 0, 0, r * 1.5); g.addColorStop(0, 'rgba(' + P.g + ',0)'); g.addColorStop(.7, 'rgba(' + P.g + ',' + (.09 + .14 * pu) * fade + ')'); g.addColorStop(1, 'rgba(' + P.g + ',0)');
      cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, r * 1.5, 0, 7); cx.fill(); cx.restore();
      for(let i = 0; i < 3; i++){
        const tw = Math.max(0, Math.sin(G.t * 3.2 + i * 2.1 + sd)); if(tw < .55) continue;
        const gx = x + (rn(i + 80) - .5) * r * 1.4, gy = y - 1 - rn(i + 81) * 3, sz = 2.5 + 3 * tw;
        cx.globalAlpha = fade * (tw - .55) * 2.2; cx.fillStyle = '#fff'; cx.beginPath(); cx.moveTo(gx - sz, gy); cx.lineTo(gx, gy - sz * .35); cx.lineTo(gx + sz, gy); cx.lineTo(gx, gy + sz * .35); cx.closePath(); cx.fill();
        cx.beginPath(); cx.moveTo(gx, gy - sz); cx.lineTo(gx + sz * .2, gy); cx.lineTo(gx, gy + sz); cx.lineTo(gx - sz * .2, gy); cx.closePath(); cx.fill();
      }
    }
  });
  cx.restore();
}
function pbSticky(e, p, P){   // paint on the feet + strands that stretch back to the puddle as he tries to walk away
  const mv = clampN(Math.abs(e.vx || 0) / 130, 0, 1), dir = Math.sign(e.vx || 0) || -(e.face || 1), x = e.x, y = e.y;
  cx.lineCap = 'round';
  for(let i = 0; i < 2; i++){
    const fx = x + (i ? 5 : -5), ax = clampN(fx - dir * (7 + 24 * mv), p.x - p.w / 2 + 3, p.x + p.w / 2 - 3), ay = p.y - 1, mxp = (ax + fx) / 2, myp = (ay + y - 3) / 2 + 5 * (1 - mv) + 2, wd = 3.2 - 2 * mv;
    cx.strokeStyle = P.d; cx.lineWidth = wd + 1.4; cx.beginPath(); cx.moveTo(ax, ay); cx.quadraticCurveTo(mxp, myp, fx, y - 3); cx.stroke();
    cx.strokeStyle = P.c; cx.lineWidth = wd; cx.beginPath(); cx.moveTo(ax, ay); cx.quadraticCurveTo(mxp, myp, fx, y - 3); cx.stroke();
    cx.fillStyle = P.d; cx.beginPath(); cx.ellipse(fx, y - 1.5, 5.4, 3.2, 0, 0, 7); cx.fill();
    cx.fillStyle = P.c; cx.beginPath(); cx.ellipse(fx, y - 2, 4.6, 2.6, 0, 0, 7); cx.fill();
    cx.fillStyle = P.l; cx.beginPath(); cx.ellipse(fx - 1.2, y - 3, 1.5, .8, 0, 0, 7); cx.fill();
  }
}
function drawPbTrap(f){   // hardened paint around the feet: a stone-like shell with cracks + chips; it shakes and cracks harder in its last 0.6 s
  const Z = f.pbt; if(!Z || f.dead) return;
  const P = PRIM[Z.col], k = clampN(Z.t / .14, 0, 1), e = 1 - Math.pow(1 - k, 3), end = clampN((Z.t - (Z.T - .6)) / .6, 0, 1);
  const hw = f.w * .72 + 4, hh = 20 * e, x = f.x + (end > 0 ? Math.sin(G.t * 60) * 1.4 * end : 0), y = f.y + 1, pts = [];
  for(let i = 0; i <= 9; i++){ const a = Math.PI * i / 9; pts.push([x - Math.cos(a) * hw * (.9 + .12 * iceRnd(Z.seed + i)), y - Math.sin(a) * hh * (.82 + .3 * iceRnd(Z.seed + i * 3.7))]); }
  const path = () => { cx.beginPath(); cx.moveTo(x - hw - 3, y + 1); pts.forEach(q => cx.lineTo(q[0], q[1])); cx.lineTo(x + hw + 3, y + 1); cx.closePath(); };
  cx.save(); cx.lineJoin = 'round';
  const g = cx.createLinearGradient(0, y - hh - 1, 0, y); g.addColorStop(0, pbCol(P.l, .45)); g.addColorStop(.5, pbCol(P.c, .55)); g.addColorStop(1, pbCol(P.d, .6));
  path(); cx.fillStyle = g; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = '#0b0f1c'; cx.stroke();
  cx.fillStyle = P.c; cx.globalAlpha = .8;   // streaks of the original color on the shell
  for(let i = 0; i < 3; i++){ cx.beginPath(); cx.ellipse(x + (iceRnd(Z.seed + i * 2.2) - .5) * hw * 1.3, y - hh * (.3 + .4 * iceRnd(Z.seed + i * 7)), 3 + 2 * iceRnd(Z.seed + i), 1.6, 0, 0, 7); cx.fill(); }
  cx.globalAlpha = 1; cx.strokeStyle = 'rgba(20,14,28,.9)'; cx.lineWidth = 1.1; cx.beginPath();
  const nc = 2 + Math.floor(3 * k + 7 * end);
  for(let i = 0; i < nc; i++){
    let cxp = x + (iceRnd(Z.seed + i * 5.3) - .5) * hw * 1.5, cyp = y - hh * (.55 + .4 * iceRnd(Z.seed + i * 9.1)); cx.moveTo(cxp, cyp);
    for(let j = 0; j < 3; j++){ cxp += (iceRnd(Z.seed + i * 3 + j) - .5) * 9; cyp += (y - cyp) / (3 - j) * .9; cx.lineTo(cxp, cyp); }
  }
  cx.stroke();
  for(let i = 0; i < 5; i++){   // chips of paint
    const u = i / 4 - .5, ccx = x + u * hw * 2, ccy = y - hh * (.2 + .6 * iceRnd(Z.seed + i * 4.1)) - end * 3 * Math.sin(G.t * 30 + i);
    cx.fillStyle = i % 2 ? '#a8a5b2' : P.c; cx.strokeStyle = '#0b0f1c'; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(ccx - 2, ccy + 1.5); cx.lineTo(ccx, ccy - 2.4); cx.lineTo(ccx + 2.2, ccy + 1.5); cx.closePath(); cx.fill(); cx.stroke();
  }
  cx.restore();
}
function drawPbCharge(f){   // the charge: the blast radius on the floor + a ring in her three colors that fills up (white pulse when it is full)
  const B = f.pb, d = f.K.hold; if(!B || f.dead || !d || B.ph !== 'charge') return;
  const k = B.k, R = PB_LERP(d.rMin, d.rMax, d.minK + (1 - d.minK) * k), cols = ['#e3202d', '#2a62ff', '#ffd61a'], cxp = f.x, cyp = f.y - f.h * .5, rr = f.h * .66 + 4;
  cx.save(); cx.lineCap = 'round';
  cx.globalAlpha = .28 + .3 * k; cx.lineWidth = 3;
  for(let i = 0; i < 3; i++){ cx.strokeStyle = cols[i]; cx.beginPath(); cx.ellipse(f.x, f.y - 1, R, R * .16, 0, G.t * 1.2 + i * 2.0944, G.t * 1.2 + i * 2.0944 + 1.9); cx.stroke(); }   // how far it will reach
  cx.globalAlpha = .75; cx.strokeStyle = 'rgba(8,10,20,.65)'; cx.lineWidth = 7; cx.beginPath(); cx.arc(cxp, cyp, rr, 0, 7); cx.stroke();
  const seg = 30;
  for(let i = 0; i < seg; i++){ const u0 = i / seg; if(u0 >= k) break; cx.globalAlpha = 1; cx.strokeStyle = cols[Math.floor(u0 * 3) % 3]; cx.lineWidth = 5; cx.beginPath(); cx.arc(cxp, cyp, rr, -1.5708 + u0 * 6.2832, -1.5708 + Math.min(k, (i + 1) / seg) * 6.2832 + .02); cx.stroke(); }
  if(k >= 1){ cx.globalAlpha = .5 + .5 * Math.sin(G.t * 16); cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.beginPath(); cx.arc(cxp, cyp, rr + 5, 0, 7); cx.stroke(); }
  cx.restore();
}
function drawPbFx(){   // above the fighters: flying paint, sticky feet in wet paint, the charge ring, the stone shells
  const L = G.pbp;
  if(L && L.length){
    cx.save();
    L.forEach(p => {
      const P = PRIM[p.col], a = p.t - p.land;
      if(a < 0){   // a blob flying from her brush to its spot
        const pos = u => [p.ox + (p.x - p.ox) * u, p.oy + (p.y - p.oy) * u - Math.sin(u * Math.PI) * (60 + Math.abs(p.x - p.ox) * .3)], k = clampN(p.t / p.land, 0, 1), c0 = pos(k), c1 = pos(Math.max(0, k - .04)), r = 3.5 + p.w * .07;
        drawPcBlob({x:c0[0], y:c0[1], vx:(c0[0] - c1[0]) * 40, vy:(c0[1] - c1[1]) * 40 + 1, r, col:p.col, life:1});   // a teardrop flying along its path
      }else if(a < p.W + p.D){
        G.f.forEach(e => { if(e.dead || e.team === p.team || !e.gr || Math.abs(e.y - p.y) > 5 || Math.abs(e.x - p.x) > p.w / 2 + 4) return; pbSticky(e, p, P); });
      }
    });
    cx.restore();
  }
  G.f.forEach(f => { if(f.pbt) drawPbTrap(f); if(f.pb) drawPbCharge(f); });
}
// ---- MIETTE: PRIMARY COLORS (passive kind 'primary') ----
// skills.js passive:{rotate, skills, red:{dur, dps}, blue:{dur, slow}, yellow:{dur, armor}}.
// LOGIC (host, runs inside stepF): f.pc = {col, last, t, rot, used}. col = the color on her brush now (0 red, 1 blue, 2 yellow, -1 = used up, waiting for the next rotation), last = the last color picked
//   (never picked twice in a row), t = seconds since the last rotation, rot = rotation counter (art.js watches it for the brush pulse), used = {tok, col, g} (the attack that used the color).
//   The timer is plain dt in stepF: it does not look at animations, attacks or stun. A landed hit (onLanded -> primaryHit) uses the color: o.pcoat = {id, col, t, T, src, dir, acc, tick, D} on the enemy.
//   One attack = one color: other enemies hit by the SAME attack (atkToken) get the same color without using a new one. Misses / blocks / dodges never reach onLanded, so they keep the color.
//   coatStep (stepF): counts the coat down, RED burns (D.dps x max HP per second), BLUE slows (same slowT / slowAmt every other slow uses), YELLOW lowers armor (armOf).
// LOOK (client, runs inside stepFx so online guests see it too): PCV[idx] = the patches / drips / strands of one coat, G._pfx = {b:flying blobs, s:floor splats, x:splat bursts} (underscore = not sent by net.js).
//   Everything is drawn with Canvas paths (no images). Caps keep the arrays small; every list is cleaned as soon as life runs out, and a coat's visual state is dropped when the coat ends.
const PRIM = [
  {n:'RED',    c:'#e3202d', d:'#85101a', l:'#ff9a90', g:'255,60,50',  ch:'R'},
  {n:'BLUE',   c:'#2a62ff', d:'#11308f', l:'#a4c4ff', g:'70,120,255', ch:'B'},
  {n:'YELLOW', c:'#ffd61a', d:'#b98600', l:'#fff4a8', g:'255,214,30', ch:'Y'},
  {n:'ORANGE', c:'#ff8a1f', d:'#a34d00', l:'#ffc98a', g:'255,138,31', ch:'O'},   // 3 = red + yellow   (mixed colors: floor paint only, see pcLand)
  {n:'GREEN',  c:'#2ecc4a', d:'#17702a', l:'#a6f2b4', g:'46,204,74',  ch:'G'},   // 4 = blue + yellow
  {n:'PURPLE', c:'#8a3bd9', d:'#4a1a85', l:'#d3a6ff', g:'138,59,217', ch:'P'}    // 5 = red + blue
];
const PRIM_KEYS = ['red', 'blue', 'yellow'], PRIM_POP = ['BURNING!', 'STICKY!', 'WEAKENED!'];
let PCV = [];      // per fighter: the visual state of the paint coat on it
let PBADGE = [];   // per fighter: the pop animation state of the color badge
function primaryRotate(f, S){
  const opts = [0, 1, 2].filter(i => i !== S.last);                    // never the same color twice in a row
  S.col = opts[Math.floor(Math.random() * opts.length)]; S.last = S.col; S.rot++; S.used = null;
}
function primaryStep(f, dt){
  const P = f.K.passive, R = Math.max(.5, P.rotate || 10), S = f.pc || (f.pc = {col:-1, last:-1, t:0, rot:0, used:null});
  if(!S.rot) primaryRotate(f, S);                                       // the first color is ready right at the start
  S.t += dt;
  for(let n = 0; S.t >= R && n < 4; n++){ S.t -= R; primaryRotate(f, S); }
  if(S.t >= R) S.t = 0;
}
function primaryHit(src, o, A, P){
  const S = src.pc; if(!S || o === src || o.team === src.team || o.dead) return;
  if(A.skill && P.skills === false) return;                             // setting: only basic hits use the color
  const tok = atkToken(src); let col = -1;
  if(S.col >= 0){ col = S.col; S.col = -1; S.used = {tok, col, g:G.t}; }   // the color is used up: wait for the next rotation
  else if(S.used && S.used.tok === tok && G.t - S.used.g < .8) col = S.used.col;   // the same attack hit another enemy too: same color, nothing more is used
  if(col < 0) return;
  paintCoat(src, o, col, P);
}
function paintCoat(src, o, col, P){
  const D = P[PRIM_KEYS[col]] || {dur:2};
  o.pcoat = {id:++HID, col, t:D.dur, T:D.dur, src:src.idx, dir:Math.sign(o.x - src.x) || src.face || 1, acc:0, tick:.5, D};   // a new coat replaces the old one (no stacking, no second timer)
  G.pops.push({x:o.x, y:o.y - o.h - 34, txt:PRIM_POP[col], life:.8});
}
function coatStep(f, dt){
  const C = f.pcoat; C.t -= dt;
  if(f.dead || C.t <= 0){ f.pcoat = null; return; }
  if(C.col === 0){                                                      // RED: burning paint = damage over time (a % of THEIR max HP per second)
    let d = f.max * (C.D.dps || 0) * dt;
    if(f.bar > 0){ const ab = Math.min(f.bar, d); f.bar -= ab; d -= ab; }
    f.hp -= d; C.acc += d; C.tick -= dt;
    if(C.tick <= 0){ C.tick = .5; if(C.acc >= 1) G.pops.push({x:f.x, y:f.y - f.h - 6, txt:Math.round(C.acc), life:.6}); C.acc = 0; }
    if(f.hp <= 0){ ko(f); return; }
  }else if(C.col === 1){                                                // BLUE: sticky paint = slower (same merge every other slow in this file uses)
    const sl = C.D.slow || .35;
    f.slowAmt = f.slowT > 0 ? Math.max(f.slowAmt, sl) : sl; f.slowT = Math.max(f.slowT || 0, .12);
  }                                                                     // YELLOW: weakening paint = armor, read by armOf()
}
// ---------- looks ----------
const pcL = () => G._pfx || (G._pfx = {b:[], s:[], x:[], t:[]});
function pcAdd(arr, o, cap){ if(arr.length >= cap) arr.splice(0, Math.ceil(cap * .15)); arr.push(o); return o; }
function pcDrop(x, y, vx, vy, r, col, o){ return pcAdd(pcL().b, Object.assign({x, y, vx, vy, r, col, g:900, life:2.2, max:2.2, age:0, sp:0}, o || {}), 420); }
const CX0 = cx; let PCTX = null;   // PCTX = the offscreen canvas that holds the old floor paint while it is being baked (null = draw on the game canvas)
function pcPath(x, y, r, seed, n, wob, t){   // an irregular, smoothly wobbling blob outline (wet paint, never a plain circle)
  const cx = PCTX || CX0, pts = [];
  for(let i = 0; i < n; i++){ const a = i / n * 6.2832, k = .74 + wob * iceRnd(seed + i * 7.13) + .05 * Math.sin(t * 3 + i * 1.7); pts.push([x + Math.cos(a) * r * k, y + Math.sin(a) * r * k]); }
  cx.beginPath(); cx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for(let i = 0; i < n; i++){ const p = pts[i], q = pts[(i + 1) % n]; cx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
  cx.closePath();
}
function pcStar(x, y, r, seed, n, spiky){   // a paint splat: long lobes / spikes with notches in between
  const cx = PCTX || CX0, pts = [];
  for(let i = 0; i < n * 2; i++){ const a = i / (n * 2) * 6.2832 + (iceRnd(seed + i) - .5) * .25, big = i % 2 === 0, rad = big ? r * (.62 + .55 * iceRnd(seed + i * 3.1)) : r * (spiky ? .3 : .42 + .12 * iceRnd(seed + i * 5.7)); pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad]); }
  const m = pts.length; cx.beginPath();
  if(spiky){ pts.forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])); }
  else{ cx.moveTo((pts[m - 1][0] + pts[0][0]) / 2, (pts[m - 1][1] + pts[0][1]) / 2); for(let i = 0; i < m; i++){ const p = pts[i], q = pts[(i + 1) % m]; cx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } }
  cx.closePath();
}
function pcSplash(f, C, V){   // the big impact: 1 central burst, 2 flying droplets, 3 big blobs that shed small drops (see paintFxStep), 4 they all fall and splat on the floor
  const L = pcL(), col = C.col, x = f.x, y = f.y - f.h * .55, base = C.dir > 0 ? 0 : Math.PI;
  pcAdd(L.x, {x, y, col, r:col === 2 ? 60 : col === 1 ? 52 : 48, life:.36, max:.36, seed:Math.random() * 90}, 40);
  if(col === 2) G.waves.push({x, y, r:78, life:.3, max:.3, col:'#ffd61a', fill:'#fff4a8'});
  const nD = col === 2 ? 36 : 28;
  for(let i = 0; i < nD; i++){
    const a = Math.random() < .55 ? base + (Math.random() - .5) * 2.2 - .25 : Math.random() * 6.2832, sp = 140 + Math.random() * (col === 2 ? 470 : 380);
    pcDrop(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 70, 1.5 + Math.random() * 3.1, col, {g:col === 1 ? 760 : 900});
  }
  const nB = col === 1 ? 9 : 7;
  for(let i = 0; i < nB; i++){
    const a = Math.random() * 6.2832, sp = 70 + Math.random() * 190;
    pcDrop(x + Math.cos(a) * 6, y + Math.sin(a) * 6, Math.cos(a) * sp, Math.sin(a) * sp - 110, 5.5 + Math.random() * (col === 1 ? 6.5 : 5), col, {g:col === 1 ? 700 : 980, sp:3, life:2.6, max:2.6});
  }
}
function pcBegin(f, C){   // builds the paint patches of a new coat and fires the splash
  const w = f.w, h = f.h, big = C.col === 1 ? 1.22 : 1, S = [   // [x (-1..1 of half width), y (0..1 of height), radius]
    [0, .93, 9], [-.55, .86, 6], [.55, .84, 6], [0, .7, 10], [-.6, .62, 7.5], [.6, .72, 7], [0, .5, 9.5], [-1.05, .6, 5], [1.05, .56, 5], [-.45, .32, 7.5], [.45, .3, 7.5], [-.45, .12, 6.5], [.45, .1, 6.5]
  ];
  const V = {id:C.id, g:G, col:C.col, a:0, dropT:.1, patches:[], str:[]};
  S.forEach((s, i) => V.patches.push({ox:s[0] * w * .5 + (Math.random() - .5) * 4, oy:s[1] * h, r:s[2] * big * (.85 + Math.random() * .35), seed:Math.random() * 90 + i, dl:Math.random() * .14, mk:.4 + Math.random() * .8,
    hasDrip:s[1] > .25 && Math.random() < .75, dr:0, dm:6 + Math.random() * 14}));
  if(C.col === 1) for(let i = 0; i < 4; i++){ const pi = 3 + Math.floor(Math.random() * 9), p = V.patches[pi], L = 13 + Math.random() * 10; V.str.push({pi, tx:f.x + p.ox, ty:f.y - p.oy + 4, vx:0, vy:0, L, snap:L * 2.4}); }
  pcSplash(f, C, V);
  return V;
}
function pcEnd(f, V){   // the coat is over: what is left of the paint drips off
  if(f.dead || f.x < -1000) return;
  const n = Math.min(10, V.patches.length);
  for(let i = 0; i < n; i++){ const p = V.patches[Math.floor(Math.random() * V.patches.length)]; pcDrop(f.x + p.ox, f.y - p.oy + p.r * .5, (Math.random() - .5) * 40, 20 + Math.random() * 60, 1.6 + Math.random() * 2.4, V.col); }
}
function pcVisStep(f, C, V, dt){
  V.a += dt;
  const fade = clampN(C.t / .7, 0, 1), end = 1 + (1 - fade) * 1.2, col = V.col;
  V.patches.forEach(p => {   // hanging drips grow, then one drop falls off
    if(!p.hasDrip || V.a < p.dl + .15) return;
    p.dr += dt * (col === 0 ? 22 : col === 1 ? 11 : 16) * end;
    if(p.dr >= p.dm){ pcDrop(f.x + p.ox, f.y - p.oy + p.r * .6 + p.dr, (Math.random() - .5) * 12, 10, 1.7 + Math.random() * 1.8, col, {g:col === 1 ? 640 : 900}); p.dr = 0; p.dm = 6 + Math.random() * 14; }
  });
  V.dropT -= dt;                                       // small droplets falling off the body
  if(V.dropT <= 0){ V.dropT = (col === 0 ? .1 : col === 1 ? .24 : .16) / end * (.5 + Math.random()); const p = V.patches[Math.floor(Math.random() * V.patches.length)]; pcDrop(f.x + p.ox, f.y - p.oy + p.r * .5, (Math.random() - .5) * 30, 0, 1.2 + Math.random() * 1.7, col); }
  if(col === 0 && Math.random() < dt * 16){ const p = V.patches[Math.floor(Math.random() * V.patches.length)]; pcDrop(f.x + p.ox, f.y - p.oy, (Math.random() - .5) * 24, -50 - Math.random() * 60, 1 + Math.random(), col, {ember:1, g:-60, life:.6, max:.6}); }   // red: hot glowing sparks
  if(col === 2 && Math.random() < dt * 9){ const p = V.patches[Math.floor(Math.random() * V.patches.length)]; pcDrop(f.x + p.ox, f.y - p.oy, (Math.random() - .5) * 90, -30 - Math.random() * 90, 1 + Math.random() * 1.4, col, {ember:1, g:200, life:.4, max:.4}); }   // yellow: bright flecks
  if(col === 1){
    if(Math.abs(f.vx) > 70 && Math.random() < dt * 9){ const x = f.x + (Math.random() - .5) * 16; for(let i = 0; i < 3; i++) pcDrop(x, f.y - 3, (Math.random() - .5) * 120 - f.vx * .15, -90 - Math.random() * 110, 1.4 + Math.random() * 1.6, 1, {g:700}); }   // small splashes while moving
    V.str.forEach(s => {                               // sticky strands: the tip lags behind the body, stretches thin, then snaps into drops
      const p = V.patches[s.pi], ax = f.x + p.ox, ay = f.y - p.oy + 2;
      s.vy += 900 * dt; s.vx *= Math.max(0, 1 - 3 * dt); s.vy *= Math.max(0, 1 - 1.4 * dt); s.tx += s.vx * dt; s.ty += s.vy * dt;
      const dx = s.tx - ax, dy = s.ty - ay, d = Math.hypot(dx, dy) || .01;
      if(d > s.L){ const k = (d - s.L) / d * Math.min(1, dt * 14); s.tx -= dx * k; s.ty -= dy * k; }
      if(d > s.snap){ pcDrop(s.tx, s.ty, (Math.random() - .5) * 50, 20, 2.2, 1, {g:640}); pcDrop(s.tx + 2, s.ty + 2, (Math.random() - .5) * 50, 40, 1.5, 1, {g:640}); s.tx = ax; s.ty = ay + 3; s.vx = s.vy = 0; s.L = 12 + Math.random() * 11; s.snap = s.L * 2.4; }
    });
  }
}
function stainBurst(L, q){   // one stain record of G.pbs (Paint Splash bursts, dried-up puddles): the flying drops + the paint that stays on the floor. Looks only (host and guests run it).
  const pl = q.gy != null ? G.P.find(p => q.x > p.x - 2 && q.x < p.x + p.w + 2 && Math.abs(p.y - q.gy) < 5) : null, col = q.col, dir = q.dir || 1, rnd = Math.random;
  if(q.one){ if(pl) pcLand(L, {x:q.x, r:q.w * .22, col, sh:1, dr:q.w > 50}, pl); return; }   // a puddle ran out: a dried stain of the same size stays
  if(q.big){
    pcAdd(L.x, {x:q.x, y:q.y, col, r:col === 2 ? 64 : 56, life:.36, max:.36, seed:q.seed}, 40);                 // the central burst
    if(col === 2) G.waves.push({x:q.x, y:q.y, r:80, life:.3, max:.3, col:'#ffd61a', fill:'#fff4a8'});
    for(let i = 0; i < 34; i++){                                                                                  // droplets thrown everywhere (they land on any platform around: the mess)
      const a = rnd() < .6 ? (dir > 0 ? -.4 : Math.PI + .4) + (rnd() - .5) * 2.6 : rnd() * 6.2832, sp = 110 + rnd() * 480;
      pcDrop(q.x, q.y, Math.cos(a) * sp, Math.sin(a) * sp - 70, 1.5 + rnd() * 3.2, rnd() < .6 ? col : Math.floor(rnd() * 3), {g:900});
    }
    for(let i = 0; i < 9; i++){                                                                                   // heavy blobs that shed small drops while they fly, then splat far away
      const a = rnd() * 6.2832, sp = 60 + rnd() * 260;
      pcDrop(q.x + Math.cos(a) * 6, q.y + Math.sin(a) * 6, Math.cos(a) * sp, Math.sin(a) * sp - 140, 5 + rnd() * 7, rnd() < .55 ? col : Math.floor(rnd() * 3), {g:880, sp:3, life:2.6, max:2.6});
    }
    if(pl){                                                                                                       // and the big splat right there, with two streaks and a drip
      pcLand(L, {x:q.x, r:13, col, sh:1, dr:1}, pl);
      pcLand(L, {x:q.x + dir * 16, r:6, col, sh:2}, pl); pcLand(L, {x:q.x - dir * 12, r:4.5, col, sh:2}, pl);
      for(let i = 0; i < 4; i++) pcLand(L, {x:clampN(q.x + (rnd() - .5) * 90, pl.x + 6, pl.x + pl.w - 6), r:2 + rnd() * 3, col:rnd() < .6 ? col : Math.floor(rnd() * 3), sh:rnd() < .3 ? 2 : 0}, pl);
    }
  }else if(pl){                                                                                                   // a small drop of the spray landed
    pcLand(L, {x:q.x, r:2.2 + rnd() * 2.8, col, sh:rnd() < .25 ? 2 : 0, dr:rnd() < .1}, pl);
    if(rnd() < .5) pcDrop(q.x, pl.y - 1, (rnd() - .5) * 120, -50 - rnd() * 80, 1.4 + rnd() * 1.2, col);
  }
}
function paintFxStep(dt){   // called by stepFx (host and online guests): coat visuals, flying blobs, floor splats, bursts
  if(G.pbs && G.pbs.length){ const L0 = pcL(); for(const q of G.pbs){ if(q.id > (L0._seen || 0)){ L0._seen = q.id; stainBurst(L0, q); } } }   // new stain records (G.pbs is synced online)
  G.f.forEach(f => {
    const C = f.pcoat, V = PCV[f.idx];
    if(!C || f.dead){ if(V){ if(V.g === G) pcEnd(f, V); PCV[f.idx] = null; } return; }
    let v = V;
    if(!v || v.g !== G || v.id !== C.id) v = PCV[f.idx] = pcBegin(f, C);
    pcVisStep(f, C, v, dt);
  });
  const L = G._pfx; if(!L) return;
  for(let i = L.b.length - 1; i >= 0; i--){
    const b = L.b[i]; b.life -= dt; b.age += dt;
    if(b.life <= 0 || b.y > H + 90){ L.b.splice(i, 1); continue; }
    if(b.sp > 0 && b.age > .08 && Math.random() < dt * 15){ b.sp--; b.r *= .93; pcDrop(b.x, b.y, b.vx * .5 + (Math.random() - .5) * 160, b.vy * .5 - Math.random() * 60, 1.4 + Math.random() * 1.6, b.col, {g:b.g}); }   // smaller droplets separate from the big blob
    const py = b.y; b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if(b.vy > 0 && !b.ember){
      const pl = G.P.find(p => b.x > p.x && b.x < p.x + p.w && py <= p.y + 1 && b.y >= p.y);
      if(pl){
        if(b.r >= 1.9) pcLand(L, b, pl);   // floor paint STAYS until the match ends (G is rebuilt for a new match); only the cap removes the oldest
        if(b.r > 4) for(let k = 0; k < 2; k++) pcDrop(b.x, pl.y - 1, (Math.random() - .5) * 140, -60 - Math.random() * 90, 1.4 + Math.random() * 1.2, b.col);   // a big blob bounces into little drops
        L.b.splice(i, 1);
      }
    }
  }
  for(let i = L.s.length - 1; i >= 0; i--){ const s = L.s[i]; s.life -= dt; s.age += dt; if(s.mixT > 0) s.mixT -= dt; if(s.life <= 0) L.s.splice(i, 1); }
  for(let i = L.x.length - 1; i >= 0; i--){ const s = L.x[i]; s.life -= dt; if(s.life <= 0) L.x.splice(i, 1); }
}
// COLOR MIXING (educational): paint that lands on the floor MIXES with the paint already lying there, like real paint: RED + YELLOW = ORANGE, BLUE + YELLOW = GREEN, RED + BLUE = PURPLE.
//   Only plain primary paint mixes (a mixed color is finished). Every splat has a palette index (PRIM) and a mask: red 1, blue 2, yellow 4 (a mix = both masks). LOOK ONLY: it never changes damage or slows.
//   The splats around the new one turn the new color (white pulse + a small pop). There is no text label any more: the colors speak for themselves.
const PAL_M = [1, 2, 4, 5, 6, 3], M_PAL = {1:0, 2:1, 4:2, 5:3, 6:4, 3:5};
function pcMixLabel(L, x, y, a, b, c){   // (name kept) the little pop in the NEW color where two paints mixed. No text.
  pcAdd(L.x, {x, y:y - 2, col:c, r:30, life:.36, max:.36, seed:Math.random() * 90}, 40);
}
function pcLand(L, b, pl){   // a blob (b) lands on platform pl: make the floor splat, mixing with primary paint that is already lying there
  const r = b.r * (1.5 + Math.random() * 1.1), m = PAL_M[b.col] || 1; let col = b.col, mm = m, mixT = 0;
  if(r >= 3.5 && (m === 1 || m === 2 || m === 4)){
    let hit = null;
    for(let i = L.s.length - 1; i >= 0 && !hit; i--){
      const s = L.s[i], sm = s.m || PAL_M[s.col] || 1;
      if(s.y === pl.y && s.r >= 3 && (sm === 1 || sm === 2 || sm === 4) && sm !== m && Math.abs(s.x - b.x) < (s.r + r) * .6) hit = s;
    }
    if(hit){
      const hm = hit.m || PAL_M[hit.col] || 1; mm = m | hm; col = M_PAL[mm]; mixT = .5;
      L.s.forEach(s => { const sm = s.m || PAL_M[s.col] || 1; if(s.y === pl.y && sm === hm && Math.abs(s.x - b.x) < (s.r + r) * .9){ s.col = col; s.m = mm; s.mixT = .5; s.bk = 0; } });   // the old paint around it turns too
      pcMixLabel(L, b.x, pl.y, PAL_M.indexOf(hm), b.col, col);
    }
  }
  const reach = r * (b.sh === 2 ? 2.5 : b.sh === 1 ? 1.35 : 1.15) + 2, bx = pl.w > reach * 2 ? clampN(b.x, pl.x + reach, pl.x + pl.w - reach) : b.x;   // stays on its platform (a long streak never hangs in the air)
  return pcAdd(L.s, {x:bx, y:pl.y, r, col, m:mm, mixT, life:1e9, max:2.5, seed:Math.random() * 90, age:0, sh:b.sh || 0, dr:b.dr ? 5 + Math.random() * 9 : 0, dro:(Math.random() - .5) * .9, bk:0, pl}, 700);   // sh: 0 blob, 1 splat (lobes), 2 streak. dr = a drip running down the platform's front
}
function drawStain(s){   // ONE floor splat, drawn at its world position on the current target (the game canvas, or the bake canvas while PCTX is set)
  const cx = PCTX || CX0, P = PRIM[s.col], k = Math.min(1, s.age / .12), a = Math.min(1, s.life / .9) * .92, r = s.r * (.4 + .6 * (1 - Math.pow(1 - k, 3)));
  cx.globalAlpha = a; cx.save(); cx.translate(s.x, s.y - 1);
  if(s.dr > 0){   // a drip creeping down the front of the platform
    const len = s.dr * Math.min(1, s.age / 1.6), dx = s.dro * s.r;
    if(len > 1.2){
      cx.lineCap = 'round'; cx.strokeStyle = P.d; cx.lineWidth = 3.4; cx.beginPath(); cx.moveTo(dx, 1); cx.lineTo(dx, 1 + len); cx.stroke();
      cx.strokeStyle = P.c; cx.lineWidth = 2.1; cx.beginPath(); cx.moveTo(dx, 1); cx.lineTo(dx, 1 + len); cx.stroke();
      cx.fillStyle = P.d; cx.beginPath(); cx.arc(dx, 1 + len, 2.5, 0, 7); cx.fill(); cx.fillStyle = P.c; cx.beginPath(); cx.arc(dx, 1 + len, 1.8, 0, 7); cx.fill();
      cx.fillStyle = P.l; cx.beginPath(); cx.arc(dx - .6, len, .7, 0, 7); cx.fill();
    }
  }
  cx.scale(s.sh === 2 ? 2.2 : 1, s.sh === 2 ? .2 : .3);
  const path = (rr, sd) => s.sh === 1 ? pcStar(0, 0, rr * 1.05, sd, 8, false) : pcPath(0, 0, rr, sd, 9, .34, 0);
  path(r + 1, s.seed); cx.fillStyle = P.d; cx.fill();
  path(r, s.seed); cx.fillStyle = P.c; cx.fill();
  if(r > 4){ pcPath(-r * .15, -r * .2, r * .45, s.seed + 5, 7, .3, 0); cx.fillStyle = P.l; cx.globalAlpha = a * .6; cx.fill(); }
  if(s.mixT > 0){ cx.globalAlpha = Math.min(1, s.mixT * 2) * .9; path(r + 2, s.seed); cx.strokeStyle = '#fff'; cx.lineWidth = 3; cx.stroke(); }   // just mixed: a white pulse
  cx.restore();
}
const PF_BS = 1.25;   // the bake canvases have this many pixels per world unit
function drawPaintFloor(){   // paint splats that landed on a platform (under the fighters). They STAY until the match ends: the arena gets messier and messier.
  //   Fresh splats (and any that are changing color) are drawn live; once a splat has settled (2 s) it is BAKED onto a small offscreen canvas that belongs to its platform (a strip around the platform top),
  //   and those strips are drawn in one go: a floor with thousands of splats costs the same as one with a few. The records in G._pfx.s only stay around for color mixing (capped at 700, the oldest are
  //   forgotten); what is already baked never disappears.
  const L = G._pfx; if(!L) return;
  const S = L._strips || (L._strips = new Map());
  L.s.forEach(s => {
    if(s.bk || s.age < 2 || s.mixT > 0 || !s.pl) return;
    let T = S.get(s.pl);
    if(!T){ const w = s.pl.w + 80, h = 66, c = document.createElement('canvas'); c.width = Math.round(w * PF_BS); c.height = Math.round(h * PF_BS); T = {c, g:c.getContext('2d'), x0:s.pl.x - 40, y0:s.pl.y - 30, w, h}; S.set(s.pl, T); }
    PCTX = T.g; T.g.save(); T.g.setTransform(PF_BS, 0, 0, PF_BS, -T.x0 * PF_BS, -T.y0 * PF_BS); drawStain(s); T.g.restore(); PCTX = null; s.bk = 1;
  });
  if(!S.size && !L.s.length) return;
  cx.save();
  S.forEach((T, pl) => { if(G.P.includes(pl)) cx.drawImage(T.c, T.x0, T.y0, T.w, T.h); });
  L.s.forEach(s => { if(!s.bk) drawStain(s); });
  cx.restore();
}
function drawPcBlob(b){
  const P = PRIM[b.col], a = Math.min(1, b.life / .25);
  if(b.ember){ cx.globalAlpha = a * .9; cx.fillStyle = b.col === 2 ? '#fff6b0' : '#ffb347'; cx.beginPath(); cx.arc(b.x, b.y, b.r, 0, 7); cx.fill(); return; }
  const sp = Math.hypot(b.vx, b.vy), st = Math.min(2.3, 1 + sp / 520), r = b.r, tail = r * (.9 + st * 1.2);
  cx.save(); cx.translate(b.x, b.y); cx.rotate(Math.atan2(b.vy, b.vx)); cx.globalAlpha = a;
  const tear = (rr, off) => { cx.beginPath(); cx.moveTo(-tail - rr * .4 + off, 0); cx.quadraticCurveTo(-rr * .8, -rr * 1.05, 0, -rr); cx.arc(0, 0, rr, -1.5708, 1.5708); cx.quadraticCurveTo(-rr * .8, rr * 1.05, -tail - rr * .4 + off, 0); cx.closePath(); };
  tear(r + .9, 0); cx.fillStyle = P.d; cx.fill();                              // dark edge
  tear(r, 0); cx.fillStyle = P.c; cx.fill();                                    // the paint
  cx.fillStyle = P.l; cx.globalAlpha = a * .85; cx.beginPath(); cx.ellipse(r * .1, -r * .38, r * .38, r * .2, -.2, 0, 7); cx.fill();   // wet shine
  cx.restore();
}
function drawCoat(f, C, V){
  const P = PRIM[C.col], fade = clampN(C.t / .7, 0, 1), a = V.a, bx = f.x, by = f.y, w = f.w, h = f.h, pul = .75 + .25 * Math.sin(G.t * 9 + f.idx);
  cx.save();
  if(C.col === 0){ const g = cx.createRadialGradient(bx, by - h / 2, 4, bx, by - h / 2, h * .85); g.addColorStop(0, 'rgba(' + P.g + ',' + (.3 * fade * pul) + ')'); g.addColorStop(1, 'rgba(' + P.g + ',0)'); cx.fillStyle = g; cx.beginPath(); cx.ellipse(bx, by - h / 2, h * .85, h * .85, 0, 0, 7); cx.fill(); }   // red: a warm glow
  else if(C.col === 2){                                                                                                                                                     // yellow: a bright outline
    cx.lineJoin = 'round'; cx.strokeStyle = 'rgba(' + P.g + ',' + (.28 * fade * pul) + ')'; cx.lineWidth = 8; cx.strokeRect(bx - w / 2 - 5, by - h - 5, w + 10, h + 10);
    cx.strokeStyle = 'rgba(255,244,168,' + (.85 * fade) + ')'; cx.lineWidth = 2; cx.strokeRect(bx - w / 2 - 4, by - h - 4, w + 8, h + 8);
  }else{ const g = cx.createRadialGradient(bx, by - h / 2, 4, bx, by - h / 2, h * .8); g.addColorStop(0, 'rgba(' + P.g + ',' + (.16 * fade) + ')'); g.addColorStop(1, 'rgba(' + P.g + ',0)'); cx.fillStyle = g; cx.beginPath(); cx.ellipse(bx, by - h / 2, h * .8, h * .8, 0, 0, 7); cx.fill(); }
  if(C.col === 1){                                                                                                                                                         // blue: sticky strands (under the patches)
    cx.lineCap = 'round'; cx.globalAlpha = fade;
    V.str.forEach(s => {
      const p = V.patches[s.pi], ax = bx + p.ox, ay = by - p.oy + 2, d = Math.hypot(s.tx - ax, s.ty - ay), k = clampN((d - s.L) / (s.snap - s.L), 0, 1), wd = 3.4 - 2.3 * k, mx = (ax + s.tx) / 2, my = (ay + s.ty) / 2 + 5 * (1 - k);
      cx.strokeStyle = P.d; cx.lineWidth = wd + 1.5; cx.beginPath(); cx.moveTo(ax, ay); cx.quadraticCurveTo(mx, my, s.tx, s.ty); cx.stroke();
      cx.strokeStyle = P.c; cx.lineWidth = wd; cx.beginPath(); cx.moveTo(ax, ay); cx.quadraticCurveTo(mx, my, s.tx, s.ty); cx.stroke();
      cx.fillStyle = P.d; cx.beginPath(); cx.arc(s.tx, s.ty + 1, 2.9 - 1.2 * k, 0, 7); cx.fill(); cx.fillStyle = P.c; cx.beginPath(); cx.arc(s.tx, s.ty + .6, 2.3 - 1.1 * k, 0, 7); cx.fill();
      cx.fillStyle = P.l; cx.beginPath(); cx.arc(s.tx - .7, s.ty - .2, .8, 0, 7); cx.fill();
    });
  }
  V.patches.forEach(p => {
    const u = clampN((a - p.dl) / .2, 0, 1); if(u <= 0) return;
    const k = 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2) * (u < 1 ? 1 : 0), r = p.r * k * (.45 + .55 * fade), melt = Math.min(6, a * 3) * p.mk * (1 + (1 - fade) * 1.6), x = bx + p.ox, y = by - p.oy + melt;
    cx.globalAlpha = Math.min(1, .25 + fade);
    if(p.dr > .5){                                                                                                                                                         // a drip hanging from the patch, with a heavy drop at its end
      const y0 = y + r * .4, y1 = y0 + p.dr, wd = Math.max(1.6, r * .42);
      cx.lineCap = 'round'; cx.strokeStyle = P.d; cx.lineWidth = wd + 1.4; cx.beginPath(); cx.moveTo(x, y0); cx.lineTo(x, y1); cx.stroke();
      cx.strokeStyle = P.c; cx.lineWidth = wd; cx.beginPath(); cx.moveTo(x, y0); cx.lineTo(x, y1); cx.stroke();
      cx.fillStyle = P.d; cx.beginPath(); cx.arc(x, y1, wd * .78 + 1, 0, 7); cx.fill(); cx.fillStyle = P.c; cx.beginPath(); cx.arc(x, y1, wd * .78, 0, 7); cx.fill();
    }
    pcPath(x, y + 1.2, r, p.seed, 9, .3, G.t); cx.fillStyle = P.d; cx.fill();                                                                                            // thick dark underside
    pcPath(x, y, r, p.seed, 9, .3, G.t); cx.fillStyle = P.c; cx.fill();                                                                                                  // the paint
    pcPath(x - r * .18, y - r * .22, r * .62, p.seed + 3, 7, .3, G.t); cx.fillStyle = P.l; cx.globalAlpha = Math.min(1, .25 + fade) * .38; cx.fill();                  // lighter, glossy middle
    cx.globalAlpha = Math.min(1, .25 + fade) * .9; cx.fillStyle = '#fff'; cx.beginPath(); cx.ellipse(x - r * .32, y - r * .4, r * .26, r * .14, -.5, 0, 7); cx.fill();   // wet specular shine
    if(C.col === 2){                                                                                                                                                       // yellow: cracked, weakened paint + a blinking glint
      cx.globalAlpha = Math.min(1, .25 + fade) * .6; cx.strokeStyle = '#8a6200'; cx.lineWidth = .8; cx.beginPath();
      for(let j = 0; j < 3; j++){ const an = iceRnd(p.seed + j * 4.1) * 6.2832; cx.moveTo(x, y); cx.lineTo(x + Math.cos(an) * r * .5, y + Math.sin(an) * r * .4); cx.lineTo(x + Math.cos(an + .5) * r * .85, y + Math.sin(an + .5) * r * .7); }
      cx.stroke();
      const gl = Math.max(0, Math.sin(G.t * 7 + p.seed)); if(gl > .8){ cx.globalAlpha = Math.min(1, .25 + fade) * (gl - .8) * 5; cx.fillStyle = '#fff'; cx.fillRect(x + r * .3 - .6, y - r * .5 - 2.5, 1.2, 5); cx.fillRect(x + r * .3 - 2.5, y - r * .5 - .6, 5, 1.2); }
    }
  });
  cx.restore();
}
function drawPrimaryBadge(f){   // the color she has ready: a paint dab above her head with a ring that fills until the next rotation
  const S = f.pc, P = f.K.passive; if(!S || f.dead || !P) return;
  const R = Math.max(.5, P.rotate || 10), ready = S.col >= 0, c = PRIM[ready ? S.col : Math.max(0, S.last)], x = f.x, y = f.y - f.h - 26;
  const pb = PBADGE[f.idx] && PBADGE[f.idx].g === G ? PBADGE[f.idx] : (PBADGE[f.idx] = {g:G, rot:S.rot, t:-9});
  if(pb.rot !== S.rot){ pb.rot = S.rot; pb.t = G.t; }
  const pop = Math.max(0, 1 - (G.t - pb.t) / .4), sc = 1 + .55 * pop * pop, breathe = ready ? 1 + .05 * Math.sin(G.t * 6) : 1;
  cx.save(); cx.translate(x, y); cx.scale(sc * breathe, sc * breathe);
  cx.fillStyle = 'rgba(8,10,20,.72)'; cx.beginPath(); cx.arc(0, 0, 9.5, 0, 7); cx.fill();
  cx.strokeStyle = 'rgba(255,255,255,.22)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(0, 0, 9.5, 0, 7); cx.stroke();
  cx.strokeStyle = ready ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.5)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(0, 0, 9.5, -1.5708, -1.5708 + clampN(S.t / R, 0, 1) * 6.2832); cx.stroke();   // time since the last rotation
  if(ready){
    pcPath(0, 0, 7, f.idx * 5 + 1, 8, .22, G.t); cx.fillStyle = c.d; cx.fill();
    cx.save(); cx.translate(0, -.5); cx.scale(.93, .93); pcPath(0, 0, 7, f.idx * 5 + 1, 8, .22, G.t); cx.fillStyle = c.c; cx.fill(); cx.restore();
    cx.fillStyle = c.l; cx.globalAlpha = .8; cx.beginPath(); cx.ellipse(-2.4, -3, 2.2, 1.2, -.5, 0, 7); cx.fill(); cx.globalAlpha = 1;
    cx.font = 'bold 7px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineWidth = 1.6; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.strokeText(c.ch, 0, 1); cx.fillStyle = '#fff'; cx.fillText(c.ch, 0, 1);
  }else{ cx.strokeStyle = c.c; cx.globalAlpha = .4; cx.lineWidth = 1.5; cx.setLineDash([2.5, 2.5]); cx.beginPath(); cx.arc(0, 0, 5.2, 0, 7); cx.stroke(); cx.setLineDash([]); }   // used up: an empty ring until the next color
  cx.restore();
}
function drawPaintFx(){   // above the fighters: coats, flying paint, and the color badge of every Miette
  drawPbFx();   // Paint Bomb: flying paint, sticky feet, charge ring, stone shells
  G.f.forEach(f => {
    const C = f.pcoat, V = PCV[f.idx];
    if(C && V && V.g === G && V.id === C.id && !f.dead) drawCoat(f, C, V);
    if(f.pc && f.K.passive && f.K.passive.kind === 'primary') drawPrimaryBadge(f);
  });
  const L = G._pfx; if(!L) return;
  cx.save();
  L.x.forEach(s => {                                                                                  // the central burst on impact
    const P = PRIM[s.col], k = 1 - s.life / s.max, e = 1 - Math.pow(1 - Math.min(1, k * 1.6), 3), a = k < .55 ? 1 : 1 - (k - .55) / .45, r = s.r * (.25 + .75 * e), spiky = s.col === 2;
    cx.globalAlpha = a;
    if(spiky){ cx.strokeStyle = P.c; cx.lineCap = 'round'; for(let i = 0; i < 12; i++){ const an = i / 12 * 6.2832 + iceRnd(s.seed + i) * .4, r0 = r * .5, r1 = r * (1 + .9 * iceRnd(s.seed + i * 2.3)); cx.lineWidth = 3.2 * (1 - k); cx.beginPath(); cx.moveTo(s.x + Math.cos(an) * r0, s.y + Math.sin(an) * r0); cx.lineTo(s.x + Math.cos(an) * r1, s.y + Math.sin(an) * r1); cx.stroke(); } }
    pcStar(s.x, s.y, r * 1.07, s.seed, spiky ? 13 : 9, spiky); cx.fillStyle = P.d; cx.fill();
    pcStar(s.x, s.y, r, s.seed, spiky ? 13 : 9, spiky); cx.fillStyle = P.c; cx.fill();
    pcStar(s.x - r * .1, s.y - r * .12, r * .55, s.seed + 9, 7, false); cx.fillStyle = P.l; cx.globalAlpha = a * .55; cx.fill();
    if(k < .22){ cx.globalAlpha = (1 - k / .22) * .85; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(s.x, s.y, r * .55, 0, 7); cx.fill(); }   // flash of the impact
  });
  L.b.forEach(drawPcBlob);
  cx.restore();
}
// ---- ETERNAL ICE AGE: cast d.cast s (rooted, any hit interrupts it = only d.failCd cooldown), then d.duration s of ice age. Every enemy is slowed (d.slow) and takes d.dps x THEIR max HP per second.
// Zerathis gains 1 Frost stack per second for every enemy (max 1 / second / enemy). He moves and attacks normally while it lasts. f.ice = {ph:'cast'|'on'|'fade', t, d, acc:{}} (arena.js draw reads it).
function iceAgeStep(f, o, dt){
  const I = f.ice, d = I.d; I.t += dt;
  if(I.ph === 'cast'){
    if(f.stun > 0 || f.capturedBy != null || f.frz > 0 || !f.A || f.A.skill !== 'iceage'){   // interrupted during the cast
      f.ice = null; f.uc = d.failCd != null ? d.failCd : f.uc;
      if(f.A && f.A.skill === 'iceage'){ f.atk = 0; f.A = f.base || f.K.basic; }
      G.pops.push({x:f.x, y:f.y - f.h - 22, txt:'INTERRUPTED', life:.8}); iceBurst(f.x, f.y - f.h / 2, 16, 30, 300);
      return;
    }
    if(Math.random() < dt * 26){ const sx = Math.random() * W; G.parts.push({x:sx, y:-10, vx:-40 + Math.random() * 80, vy:60 + Math.random() * 120, life:1, col:'#f4fbff'}); }   // the first snow starts to fall while he calls the cold
    if(Math.random() < dt * 40){ const px = f.x + (Math.random() - .5) * 240, py = f.y - Math.random() * 120; G.parts.push({x:px, y:py, vx:(f.x - px) * 2.6, vy:(f.y - f.h / 2 - py) * 2.6 - 40, life:.35, col:ICE_COL[Math.floor(Math.random() * 4)]}); }   // frost gathers toward him
    if(I.t >= d.cast){
      I.ph = 'on'; I.t = 0; G.shake = Math.max(G.shake, .4); G.hs = Math.max(G.hs || 0, .08);
      G.pops.push({x:f.x, y:f.y - f.h - 56, txt:'GOD OF SNOW', life:1.3});
      for(let i = 0; i < 40; i++) G.parts.push({x:Math.random() * W, y:Math.random() * H * .5, vx:(Math.random() - .5) * 260, vy:-20 + Math.random() * 120, life:.8 + Math.random() * .7, col:i % 3 ? '#f4fbff' : '#9fe4ff'});
      G.waves.push({x:f.x, y:f.y - 20, r:W * 1.15, life:.7, max:.7, col:'#e8f8ff', fill:'#9fe4ff'}); G.pops.push({x:f.x, y:f.y - f.h - 30, txt:'ICE AGE', life:1});
    }
    return;
  }
  if(I.ph === 'fade'){ if(I.t >= (d.fade || .8)) f.ice = null; return; }
  if(I.t < 1) G.shake = Math.max(G.shake, .08);                                                         // the Snow God's arrival rumbles the arena
  if(I.ph === 'on'){ const b = stormBolt(G.t); if(b && b.vis > .8 && I.lastSlot !== b.slot){ I.lastSlot = b.slot; G.shake = Math.max(G.shake, .22); } }   // thunder: every lightning strike shakes the screen
  for(const e of foesOf(f)){
    if(e.capturedBy != null || e.inv > .2) continue;
    e.slowAmt = e.slowT > 0 ? Math.max(e.slowAmt, d.slow) : d.slow; e.slowT = .25;
    const a = I.acc[e.idx] || (I.acc[e.idx] = {dmg:0, pt:.5, tk:0});
    let dmg = e.max * d.dps * dt;
    if(e.bar > 0){ const ab = Math.min(e.bar, dmg); e.bar -= ab; dmg -= ab; }
    e.hp -= dmg; comboHit(f, e, true); a.dmg += dmg; a.pt -= dt; a.tk += dt;
    if(a.pt <= 0){ a.pt = .5; if(a.dmg >= 1) G.pops.push({x:e.x, y:e.y - e.h - 6, txt:Math.round(a.dmg), life:.6}); a.dmg = 0; }
    while(a.tk >= 1){ a.tk -= 1; frostGain(f, 1); }                                   // 1 stack per second per enemy
    if(e.hp <= 0){ ko(e); continue; }
  }
  if(I.t >= d.duration){ I.ph = 'fade'; I.t = 0; }
}

// ---- VILE OFFERING (held key): hold ATK = he HEAVES (d.heave s, gagging, a tap still does the combo), then SPEWS a jet of acid for up to d.spew s while ATK stays held, then coughs (d.rec s). ----
// The jet is a thrown arc from his mouth (d.ang up): it grows to d.reach px, stops at the FIRST enemy it touches (they burn at d.sdps x max HP / s and are slowed) or lands on the floor.
// Where it lands it feeds a puddle (d.drop s per splat: the puddle under the same spot grows, up to d.wmax px; he keeps d.max puddles, the oldest is replaced). Releasing early in the heave = nothing.
const VOM_G = 900;
function vomitCancel(f){
  f.vomit = null;
  if(f.A && f.A.skill === 'vomit'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .15); }
}
function vomitArc(f, d, reach, foes){   // the jet's path: [{x, y}...] from his mouth; the last point has .hit (a foe) or .floor
  const m = f.mouth || {x:f.x + f.face * 14, y:f.y - f.h * .8}, a = d.ang, v = Math.sqrt(reach * VOM_G / Math.sin(2 * a)), vx = f.face * v * Math.cos(a), vy = -v * Math.sin(a), pts = [{x:m.x, y:m.y}];
  let px = m.x, py = m.y;
  for(let t = .025; t <= 1.5; t += .025){
    const x = m.x + vx * t, y = m.y + vy * t + .5 * VOM_G * t * t;
    if(foes) for(const o of foes) if(o.capturedBy == null && o.inv <= .2 && x > o.x - o.w / 2 - 4 && x < o.x + o.w / 2 + 4 && y > o.y - o.h - 4 && y < o.y + 2){ pts.push({x, y, hit:o}); return pts; }
    for(const p of G.P) if(x > p.x && x < p.x + p.w && py <= p.y && y >= p.y){ const k = (p.y - py) / ((y - py) || 1); pts.push({x:px + (x - px) * k, y:p.y, floor:true}); return pts; }
    pts.push({x, y}); px = x; py = y;
  }
  return pts;
}
function vomitSplat(f, d, e){   // the jet lands: feed the puddle there
  let x = e.x, y = e.y;
  if(e.hit){ x = e.hit.x; const g = groundAt(x, e.hit.y); if(g == null) return; y = g; }   // on a foe: the acid runs down them onto the floor under their feet
  else if(!e.floor) return;
  const near = G.puddles.find(p => p.owner === f.idx && Math.abs(p.x - x) < 46 && Math.abs(p.y - y) < 8);
  if(near){ near.w = Math.min(d.wmax, near.w + d.grow); near.x += (x - near.x) * .25; return; }
  G.puddles.push({x, y, w:d.w, owner:f.idx, age:0, seed:Math.random() * 10, d});
  const own = G.puddles.filter(p => p.owner === f.idx);
  for(let i = 0; i < own.length - d.max; i++) G.puddles.splice(G.puddles.indexOf(own[i]), 1);   // one too many: the oldest goes
}
const VOM_COL = ['#1d2610', '#2c3a14', '#6b1a20', '#8fb534'];
function vomitStep(f, dt){
  const d = f.K.hold;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  if(!f.in.held) f.vmLock = false;
  f.vmCd = Math.max(0, (f.vmCd || 0) - dt);
  if(f.vomit){
    const V = f.vomit;
    if(f.stun > 0 || f.capturedBy != null || !f.gr || !f.A || f.A.skill !== 'vomit'){ vomitCancel(f); return; }   // hit / grabbed / lost the floor = it stops (the acid already spilt stays)
    V.t += dt;
    if(V.ph === 0){   // HEAVE: gagging, rooted. Let go now = nothing comes out.
      if(!f.in.held){ vomitCancel(f); return; }
      if(V.t >= d.heave){
        V.ph = 1; V.ts = 0; V.drip = 0; V.reach = d.reach * .45; G.shake = Math.max(G.shake, .14);
        const m = f.mouth || {x:f.x + f.face * 14, y:f.y - f.h * .8}; G.rings.push({x:m.x, y:m.y, life:.2});
        for(let i = 0; i < 16; i++) G.parts.push({x:m.x, y:m.y, vx:f.face * (120 + Math.random() * 320), vy:-60 - Math.random() * 200, life:.4, v:1, col:VOM_COL[Math.floor(Math.random() * 4)]});
      }
    }
    if(V.ph === 1){   // SPEW: the jet runs while ATK is held (or until the bile is spent)
      V.ts += dt;
      if(!f.in.held || V.ts >= d.spew){ if(V.ts >= d.spew) f.vmLock = true; f.vmCd = d.cd || 0; V.ph = 2; V.tr = 0; }
      else{
        V.reach = d.reach * (.45 + .55 * Math.sqrt(Math.min(1, V.ts / d.ramp)));   // pressure builds: the jet reaches farther the longer he spews
        const pts = vomitArc(f, d, V.reach, foesOf(f)), e = pts[pts.length - 1], m = f.mouth || {x:f.x + f.face * 14, y:f.y - f.h * .8};
        if(e.hit) acidTick(f, e.hit, d.sdps, d.slow, dt);
        V.drip += dt; if(V.drip >= d.drop){ V.drip = 0; vomitSplat(f, d, e); }
        if(Math.random() < dt * 90) G.parts.push({x:m.x, y:m.y, vx:f.face * (160 + Math.random() * 220), vy:-140 - Math.random() * 120, life:.3, v:1, col:VOM_COL[Math.floor(Math.random() * 4)]});     // spray off his chin
        if((e.hit || e.floor) && Math.random() < dt * 90) G.parts.push({x:e.x, y:e.y - 2, vx:(Math.random() - .5) * 320, vy:-140 - Math.random() * 240, life:.4, v:1, col:VOM_COL[Math.floor(Math.random() * 4)]});   // and splash where it lands
      }
    }else if(V.ph === 2){   // COUGH: a short recovery, he cannot move yet
      V.tr += dt; if(V.tr >= d.rec){ vomitCancel(f); return; }
    }
    const T = d.heave + d.spew + d.rec, p = V.ph === 0 ? .5 * Math.min(1, V.t / d.heave) : V.ph === 1 ? .5 + .4 * Math.min(1, V.ts / d.spew) : .9 + .099 * Math.min(1, V.tr / d.rec);
    f.atk = T * (1 - p);   // drives the pose in art.js (gag, then head thrust, then recover)
    return;
  }
  // start: ATK held long enough, on the ground, free to act. A tap swing that has not hit yet is cancelled by it (a quick tap still does the normal combo).
  if(f.in.held && f.heldT >= d.after && !f.vmLock && !(f.vmCd > 0) && f.gr && f.stun <= 0 && !f.slaughter && !f.hk && !f.rush && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:d.heave + d.spew + d.rec, root:true, noSlash:true}));
    f.vomit = {t:0, ph:0, ts:0, tr:0, drip:0, reach:0}; f.comboT = 0; f.charging = false; f.chg = 0; f.aqB = 0;
  }
}
function stepPuddles(dt){   // enemies standing in a puddle take damage and are slowed. His own puddles never hurt him.
  G.puddles.forEach(p => {
    p.age += dt;
    const ow = G.f[p.owner];
    G.f.forEach(o => { if(!o.dead && o.team !== ow.team) puddleHit(p, o, dt); });
  });
}
function acidTick(src, o, dps, slow, dt){   // one frame of acid on o: slow + damage (a barrier soaks it first), counts for the passive's combo like a tick
  o.slowAmt = o.slowT > 0 ? Math.max(o.slowAmt, slow) : slow; o.slowT = .25;
  let dmg = o.max * dps * dt;
  if(o.bar > 0){ const ab = Math.min(o.bar, dmg); o.bar -= ab; dmg -= ab; }
  o.hp -= dmg; comboHit(src, o, true); o.acid = (o.acid || 0) + dmg; o.acidT = (o.acidT || 0) - dt;
  if(Math.random() < dt * 10) G.parts.push({x:o.x + (Math.random() - .5) * 18, y:o.y - 4, vx:0, vy:-60, life:.35, col:Math.random() < .5 ? '#8f1620' : '#3b4a1c'});
  if(o.acidT <= 0){ o.acidT = .5; if(o.acid >= 1) G.pops.push({x:o.x, y:o.y - o.h - 6, txt:Math.round(o.acid), life:.6}); o.acid = 0; }
  if(o.hp <= 0) ko(o);
}
function puddleHit(p, o, dt){
  const d = p.d;
  if(o.capturedBy != null || o.inv > .2 || Math.abs(o.x - p.x) > p.w / 2 + 8 || o.y < p.y - 14 || o.y > p.y + 4) return;   // feet must be in it (a jump over it is safe)
  acidTick(G.f[p.owner], o, d.dps, d.slow, dt);
}
function endStench(f){   
  const d = f.stench.d, i = f.K.skills.indexOf(d);
  f.stench = null; if(i >= 0) f.sk[i].cd[0] = d.cd;
}
function stenchStep(f, o, dt){ 
  const S = f.stench, d = S.d, cxp = f.x, cyp = f.y - f.h / 2;
  S.age += dt;
  f.hp -= f.max * d.selfDps * dt;                                                   
  if(f.hp <= 0){ ko(f); return; }
  if(Math.random() < dt * 45){                                                     
    const a = Math.random() * 7, r = Math.sqrt(Math.random()) * d.radius;
    G.parts.push({x:cxp + Math.cos(a) * r, y:cyp + Math.sin(a) * r * .8, vx:(Math.random() - .5) * 30, vy:-50 - Math.random() * 40, life:.6, col:Math.random() < .5 ? '#8fb83a' : '#5f8a2a'});
  }
  for(const o of foesOf(f)) if(o.capturedBy == null && o.inv <= .2 && Math.hypot(o.x - cxp, (o.y - o.h / 2) - cyp) <= d.radius){
    o.slowAmt = o.slowT > 0 ? Math.max(o.slowAmt, d.slow) : d.slow; o.slowT = .25;                                              // slow lasts a moment after they leave the cloud
    let dmg = o.max * d.dps * dt;
    if(o.bar > 0){ const ab = Math.min(o.bar, dmg); o.bar -= ab; dmg -= ab; }       // a barrier soaks it first
    o.hp -= dmg; comboHit(f, o, true); S.acc += dmg; S.pt -= dt;
    if(S.pt <= 0){ S.pt = .5; if(S.acc >= 1) G.pops.push({x:o.x, y:o.y - o.h - 6, txt:Math.round(S.acc), life:.6}); S.acc = 0; }
    if(o.hp <= 0) ko(o);
  }
}
// ---- BEAR: GOO PUNCH (skill kind 'goo', skills.js d = {slow, slowDur, dps, dotDur, cd}) ----
// f.goo = {kind, i} = the goo ON HIS BODY (drawn as a coloured outline). A landed BASIC hit (no skill, no shockwave / stomp: those carry A.hid) moves it to the enemy (e.gooE = {kind, i, src, t, acc, pt}, also an outline)
// and starts the skill cooldown. GREEN = the enemy is slowed (d.slow x) for d.slowDur s. PURPLE = d.dps x their max HP per second for d.dotDur s (a barrier soaks it first). A new goo replaces the old one.
const GOO_COL = {green:'#5be21c', purple:'#a54dff'};
function gooTransfer(src, o){
  const g = src.goo, d = src.K.skills[g.i]; if(!d) { src.goo = null; return; }
  src.goo = null; src.sk[g.i].cd[0] = d.cd;                                         // the cooldown starts NOW
  o.gooE = {kind:g.kind, i:g.i, src:src.idx, t:g.kind === 'green' ? d.slowDur : d.dotDur, acc:0, pt:0};
  const c = GOO_COL[g.kind];
  G.pops.push({x:o.x, y:o.y - o.h - 12, txt:g.kind === 'green' ? 'SLOWED' : 'POISONED', life:.6});
  for(let i = 0; i < 14; i++) G.parts.push({x:o.x + (Math.random() - .5) * 20, y:o.y - Math.random() * o.h, vx:(Math.random() - .5) * 220, vy:-60 - Math.random() * 120, life:.45, col:c});
}
function gooDrip(f, kind, dt){
  if(Math.random() < dt * 9) G.parts.push({x:f.x + (Math.random() - .5) * f.w, y:f.y - Math.random() * f.h, vx:(Math.random() - .5) * 14, vy:20 + Math.random() * 40, life:.5, col:GOO_COL[kind]});
}
function gooTick(f, dt){
  const E = f.gooE, src = G.f[E.src], d = src && src.K.skills[E.i];
  E.t -= dt; gooDrip(f, E.kind, dt);
  if(!d || E.t <= 0 || f.dead){ f.gooE = null; return; }
  if(E.kind === 'green'){ f.slowAmt = f.slowT > 0 ? Math.max(f.slowAmt, d.slow) : d.slow; f.slowT = Math.max(f.slowT, .25); return; }
  let dmg = f.max * d.dps * dt;
  if(f.bar > 0){ const ab = Math.min(f.bar, dmg); f.bar -= ab; dmg -= ab; }
  f.hp -= dmg; comboHit(src, f, true); E.acc += dmg; E.pt -= dt;
  if(E.pt <= 0){ E.pt = .5; if(E.acc >= 1) G.pops.push({x:f.x, y:f.y - f.h - 6, txt:Math.round(E.acc), life:.6}); E.acc = 0; }
  if(f.hp <= 0) ko(f);
}
// ---- FLIGHT (VAELION). Only characters whose info.js has `fly:{...}` use this (see characters/vaelion/info.js for every number).
// Ground: normal walk / run / jump. Air: left / right steers (floaty acceleration), you glide for as long as you like (the fall is slowed to fly.glideV and NEVER turned upward),
// ATK in the air = WINGBEAT (small upward boost, then back to gliding; only fly.flaps of them, recharged one by one while he stands on a platform), JUMP = a plain jump, hold DOWN = dive. f.fly = {n (counts flaps, art.js reads it), cd, lift, buf}.
const flyOf = f => f.fly || (f.fly = {n:0, cd:0, lift:0, buf:0, rc:0, left:f.c.fly.flaps});   // left = wingbeats left (refilled by standing on a platform)
function flyBeat(f){
  const d = f.c.fly, F = flyOf(f);
  if(F.left <= 0) return;                                          // out of energy: gliding only, until he lands on a platform
  if(F.cd > 0){ F.buf = d.buf; return; }                           // still recovering: remember the press for a moment
  F.cd = d.cd; F.lift = d.liftT; F.buf = 0; F.n++; F.left--;
  f.vy = Math.min(f.vy, -d.beatV); f.gr = false;
}
function flyJump(f){   // the JUMP button of a flyer: ground = takeoff flap (counts as one of the flaps), air = wingbeat (flyBeat). No flaps left = nothing happens until a platform refills one.
  const d = f.c.fly, F = flyOf(f);
  if(F.left <= 0) return;
  if(f.gr){ F.left--; F.n++; F.cd = d.cd; F.lift = d.liftT; F.buf = 0; F.rc = 0; f.vy = -d.jumpV; f.gr = false; }
  else flyBeat(f);
}
function flyStep(f, dt){
  const d = f.c.fly, F = flyOf(f), ok = f.stun <= 0 && !(f.frz > 0) && !(f.rootT > 0) && !f.aegis && !f.snipe && f.capturedBy == null && !f.rush && !f.wr && !f.gt;
  if(f.gr && F.left < d.flaps){ F.rc += dt; while(F.rc >= d.recharge && F.left < d.flaps){ F.left++; F.rc -= d.recharge; } }   // standing on a platform recharges ONE wingbeat every fly.recharge s (not instant)
  else F.rc = 0;                                                  // in the air (or already full): no progress is kept
  F.cd = Math.max(0, F.cd - dt); F.buf = Math.max(0, F.buf - dt); F.lift = f.gr ? 0 : Math.max(0, F.lift - dt);
  if(F.buf > 0 && F.cd <= 0 && !f.gr && ok) flyBeat(f);          // a press shortly before the cooldown ended
}
function flyGlide(f, dt){
  const d = f.c.fly;
  const dive = (f.in.ay > .5) || (f.in.aim && f.in.aim.y > .7 && !f.in.held);   // DOWN key, or the stick pushed down = dive
  const up = !dive && ((f.in.ay < -.5) || (f.in.aim && f.in.aim.y < -.7 && !f.in.held));   // UP key = flare: the wings catch the air, the fall slows right down
  const tgt = dive ? d.diveV : up ? (d.flareV ?? d.glideV) : d.glideV;
  if(f.vy <= tgt || f.bst || f.rush || f.wr || gtFly(f) || f.fl || f.pq || f.stun > 0 || f.frz > 0 || f.lowG > 0 || f.capturedBy != null || f.onsl || f.descent || f.ls || (f.mp && f.mp.ph === 'cast') || f.sc) return;   // hurt / special moves: normal falling
  f.vy = dive ? tgt : Math.max(tgt, f.vy - d.brake * dt);
}
function flyCeil(f){ const d = f.c.fly; if(f.y < d.ceil){ f.y = d.ceil; if(f.vy < 0) f.vy = 0; flyOf(f).lift = 0; } }   // top of the arena: no flying out of the top


// ---- BIG FLAP (Vaelion held key): HOLD ATK on the ground for hold.after s = he gathers his wings (rooted); LET GO = one huge downward flap: a much higher jump + a shockwave that knocks nearby enemies away.
// The longer the charge (0..hold.charge s) the higher the jump and the bigger / stronger the shockwave. Let go before hold.minCharge = cancelled (small cooldown). A hit / stun / losing the floor while charging cancels it.
// It uses NO wingbeats (the flaps he has left are kept). hold:{kind:'bigflap', after, minCharge, charge, maxHold, jumpMin, jumpMax, rMin, rMax, dmg, kbx, kby, stunx, cd, cancelCd} in skills.js.
const flapDefer = f => { const d = f.K.hold; if(d && d.kind === 'thornbloom') return !f.A.skill && f.in.held && !f.in.dragB && !f.thLock && !(f.thCd > 0) && f.gr && f.heldT < d.after; return !!d && d.kind === 'bigflap' && !f.A.skill && f.in.held && !f.in.dragB && !f.bfLock && !(f.bfCd > 0) && f.gr && f.heldT < d.after; };   // ATK just went down: hold back the first feather until we know it is a tap and not a hold
function bigflapEnd(f, ok){
  const d = f.K.hold; f.bf = null;
  if(d && d.kind === 'bigflap') f.bfCd = ok ? d.cd : (d.cancelCd || 0);
  if(f.A && f.A.skill === 'bigflap'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, ok ? .4 : .25); }
}
function bigflapRelease(f, cl){
  const d = f.K.hold, F = flyOf(f), r = d.rMin + (d.rMax - d.rMin) * cl, sc = .55 + .45 * cl;
  const V = d.jumpMin + (d.jumpMax - d.jumpMin) * cl, S = f.bf || {}, ax = S.ax || 0, ay = Math.min(S.ay == null ? -1 : S.ay, -.22), am = Math.hypot(ax, ay) || 1;   // AIMED JUMP: he launches along the aim (no aim = straight up, like before); never into the floor
  f.vy = (ay / am) * V; f.vx = (ax / am) * V * .85; if(Math.abs(ax) > .3) f.face = ax > 0 ? 1 : -1; f.gr = false; f.y -= 2; F.n++; F.big = G.t; F.lift = d.lift || .2; F.cd = Math.max(F.cd, .3); F.buf = 0;   // F.n++ = the wings beat (art.js), F.big = a BIG beat
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg * sc, kbx:d.kbx * sc, kby:d.kby * sc, stunx:d.stunx, hitstop:.06, shake:1.4, noSlash:true, step:0};
  foesOf(f).forEach(e => {                                                       // everybody close to his feet is blown away (never his own team)
    if(e.dead || e.inv > 0 || e.capturedBy != null) return;
    const dx = e.x - f.x, dy = (e.y - e.h / 2) - (f.y + 2 - f.h / 2);
    if(Math.hypot(dx, dy * 1.25) <= r) hurt(e, {c:f.c, A:{...A, hid:++HID}, face:Math.sign(dx) || f.face, src:f});
  });
  G.shake = Math.max(G.shake, .25 + .2 * cl); G.rings.push({x:f.x, y:f.y + 2, life:.3});
  G.waves.push({x:f.x, y:f.y + 2, r:r, life:.32, max:.32, col:'#fff3bd', fill:'#d8a63a'});
  for(let i = 0; i < 16 + 10 * cl; i++) G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y - 2, vx:(Math.random() - .5) * (520 + 320 * cl), vy:-Math.random() * (260 + 160 * cl), life:.4 + Math.random() * .3, col:i % 3 ? '#ffffff' : (i % 2 ? '#ffe39a' : '#d8a63a')});   // dust + feathers blown out along the floor
  G.pops.push({x:f.x, y:f.y - f.h - 10, txt:'BIG FLAP', life:.6});
}
function bigflapStep(f, dt){
  const d = f.K.hold, S = f.bf;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  if(f.bfCd > 0) f.bfCd -= dt;
  if(!f.in.held) f.bfLock = false;                                  // a new hold is needed to start it again
  if(S){
    if(f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter || !f.gr || !f.A || f.A.skill !== 'bigflap'){ bigflapEnd(f, false); return; }   // hit / frozen / grabbed / left the floor: cancelled
    S.t += dt; const cl = clampN(S.t / d.charge, 0, 1);
    if(f.in.held){ let ax = 0, ay = -1;                                           // (only while ATK is still down: the finger lifting clears the aim in the same frame as the release, the last aim must survive) AIM: drag the ATK button / push the stick (keys: left / right + up / down). Nothing = straight up.
      if(f.pl){ const v = f.in.aim; if(v && Math.hypot(v.x, v.y) > .25){ ax = v.x; ay = v.y; } else if(f.in.ay || f.in.l || f.in.r){ ax = (f.in.r ? 1 : 0) - (f.in.l ? 1 : 0); ay = f.in.ay || -.7; } }
      else{ const o = foeOf(f); if(o){ ax = clampN((o.x - f.x) / 300, -1, 1); ay = -1; } }
      const m = Math.hypot(ax, ay) || 1; S.ax = ax / m; S.ay = Math.min(-.22, ay / m);
      if(Math.abs(S.ax) > .3) f.face = S.ax > 0 ? 1 : -1; f.A.aimX = S.ax * f.face; f.A.aimY = S.ay; }
    f.A.cl = cl; f.atk = f.A.time; f.atkCd = Math.max(f.atkCd, .2); f.vx = 0;   // hold the gathering pose
    if(!f.in.held || S.t >= d.charge + (d.maxHold || .7)){                      // let go (or held too long): flap
      if(S.t < d.minCharge) bigflapEnd(f, false);
      else{ bigflapRelease(f, cl); bigflapEnd(f, true); }
    }
    return;
  }
  if(f.in.held && !f.bfLock && !(f.bfCd > 0) && f.heldT >= d.after && f.gr && !f.gt && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && f.capturedBy == null && !f.aegis && !f.snipe && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:d.charge + (d.maxHold || .7) + 1, cd:.25, root:true, noSlash:true, step:-1, cl:0}));
    f.bf = {t:0, ax:0, ay:-1, aiT:d.minCharge + Math.random() * (d.charge - d.minCharge)}; f.bfLock = true; f.comboT = 0; f.aqB = 0; f.charging = false; f.chg = 0;
    G.rings.push({x:f.x, y:f.y - 4, life:.22});
  }
}

// ---- TOBY: THE MISSING SEMICOLON (passive DEBUGGING INSIGHT, skill I SYNTAX ERROR, skill II FIREWALL, held key CTRL + Z, ultimate RUNTIME EXCEPTION) ----
// Every number lives in characters/toby/skills.js, every look in characters/toby/art.js. This block only holds the rules.
// VISUAL-ONLY timed effects are plain data in f.tfx = [{k, x, y, r, t0, life, ...}]: the host pushes them (tfx), art.js draws them, tobyFxStep() deletes them when `life` is over (so nothing is ever left behind).
// Plain numbers only (no functions / object references): the online snapshot sends them to the guests.
const tfx = (f, o) => { o.t0 = G.t; const L = f.tfx || (f.tfx = []); L.push(o); if(L.length > 40) L.shift(); return o; };
const tobyFxStep = f => { if(f.tfx && f.tfx.length) f.tfx = f.tfx.filter(e => G.t - e.t0 < e.life); };
const tk = (f, kind) => f.K.skills.find(q => q && q.kind === kind);   // this fighter's skill definition (skills.js) by kind
// the "attack numbers" of one of his hits: goes through hurt() like any other hit (armor, barrier, combo counter, knockback...)
const tobyA = (d, o) => ({time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg || 1, kbx:d.kbx, kby:d.kby, stunx:d.stunx, hitstop:d.hitstop || 0, shake:d.shake, noShake:!d.shake, noSlash:true, step:0, skill:d.kind, ...o});
const tobyHit = (f, e, A, cx) => hurt(e, {c:f.c, A:{...A, hid:++HID}, face:Math.sign(e.x - cx) || f.face, src:f});   // face = away from the centre of the blast
const tobyFoes = (f, cx, cy, r) => foesOf(f).filter(e => !e.dead && e.capturedBy == null && e.inv <= .16 && Math.hypot(e.x - cx, (e.y - e.h / 2) - cy) <= r + e.w / 2);   // (inv .15 = the flicker after a hit: still hittable by the next explosion; spawn protection is longer)
const pxBurst = (x, y, n, spd, cols, up) => { for(let i = 0; i < n; i++) G.parts.push({x:x + (Math.random() - .5) * 10, y:y + (Math.random() - .5) * 10, vx:(Math.random() - .5) * spd, vy:-(up || 0) * Math.random() * spd * .8 + (Math.random() - .5) * spd * .6, life:.3 + Math.random() * .3, col:cols[i % cols.length]}); };
const RED_PX = ['#ff2d4a', '#ff8a9a', '#ffffff', '#b3122c'], BLUE_PX = ['#4fc3ff', '#bfe9ff', '#ffffff', '#2d7bff'], BOOM_PX = ['#ffffff', '#ffd36b', '#ff8a1e', '#ff3d2e'];
function tobyStep(f, dt){
  const casting = f.atk > 0 && f.A ? f.A.skill : null;
  dbgStep(f, dt);
  if(f.sx && casting !== 'syntaxerror') f.sx = null;            // a cast that was cut short (hit, replaced) leaves nothing behind
  if(f.fwq && casting !== 'firewall') f.fwq = false;
  if(f.fw) fwStep(f, dt);
  if(f.rte) rteStep(f, dt);
  tobyFxStep(f);
}

// PASSIVE DEBUGGING INSIGHT: the duck. Every `every` s it is READY; as soon as an enemy is within `range` px of Toby it shouts and every enemy in range is knocked away (a little chip damage, no stun lock).
// A READY duck with nobody close just waits (art.js shows a small "!" when it sees someone). f.dk = {t (s until ready), n (shouts so far: art.js reacts to it), fT (time of the last shout), see}.
function dbgStep(f, dt){
  const P = f.K.passive, D = f.dk || (f.dk = {t:P.every, n:0, fT:-99, see:false});
  if(D.t > 0) D.t -= dt;
  const near = tobyFoes(f, f.x, f.y - f.h / 2, P.range);
  D.see = near.length > 0;
  if(D.t > 0 || !near.length) return;
  D.t = P.every; D.n++; D.fT = G.t;
  const A = tobyA(P, {noShake:true, hitstop:0});
  near.forEach(e => tobyHit(f, e, A, f.x));
  tfx(f, {k:'pulse', r:P.range, life:.5});                         // art.js: the ring that leaves the duck
  G.shake = Math.max(G.shake, .1);
}

// SKILL I SYNTAX ERROR: he types (d.cast s, rooted); at d.at the corrupted code fragment is thrown in an ARC (gravity d.g). It is ONE projectile (G.sh, kind 'code'): it vanishes the instant it touches an enemy (damage + a little knockback,
// the generic hit code in updateShots), a solid wall, or the ground (a platform top). No blast, no area, nothing left behind: only a few red glitch pixels (codeDie).
// A tap throws it at the default arc (d.lift); dragging the button throws it exactly where the drag points. s.code = the lines of text it shows (picked at random on every cast, never the same one twice in a row).
SKILLS.syntaxerror = (f, o, d, ax, ay, m) => {
  startSkillA(f, skillA(d, {time:d.cast, cd:d.cast, root:true, at:d.at}));
  f.sx = {dx:ax, dy:m == null ? -d.lift : ay, fired:false, code:syntaxPick(f, d)};   // the snippet is picked NOW so the floating preview in art.js is the one that gets thrown
};
function syntaxPick(f, d){
  const L = d.snippets, W = d.words || {};
  let i = Math.floor(Math.random() * L.length); if(L.length > 1 && i === f.sxLast) i = (i + 1 + Math.floor(Math.random() * (L.length - 1))) % L.length;
  f.sxLast = i;
  const pick = {};   // the same {E} / {A} word is used everywhere in ONE snippet
  return L[i].map(line => line.replace(/\{(\w)\}/g, (_, k) => { const a = W[k]; if(!a) return k; return pick[k] || (pick[k] = a[Math.floor(Math.random() * a.length)]); }));
}
function syntaxFire(f){
  const S = f.sx, d = tk(f, 'syntaxerror'); if(!d || !S) return;
  S.fired = true;
  const n = Math.hypot(S.dx, S.dy) || 1, ux = S.dx / n, uy = S.dy / n;
  if(Math.abs(ux) > .12) f.face = ux > 0 ? 1 : -1;
  const hw = f.handW && f.handW.N, x = hw && isFinite(hw.x) ? hw.x : f.x + f.face * 20, y = hw && isFinite(hw.y) ? hw.y - 6 : f.y - 46;
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A:{...f.A, hid:++HID}, x, y, vx:ux * d.speed, vy:uy * d.speed, g:d.g, r:d.r, life:d.life, age:0, kind:'code', cl:0, code:S.code, sp:Math.random() < .5 ? 1 : -1});
  G.rings.push({x, y, life:.2});
  pxBurst(x, y, 8, 260, RED_PX, 1);
}
function codeDie(s){   // the fragment is gone (hit / wall / ground): red glitch pixels + the text breaking up (art.js 'codeEnd')
  const f = G.f[s.idx]; if(!f) return;
  pxBurst(s.x, s.y, 14, 360, RED_PX, 1);
  tfx(f, {k:'codeEnd', x:s.x, y:s.y, rot:Math.sin(s.age * 5) * .25 * (s.sp || 1), code:s.code, life:.42});
}
function codeGround(s, py){   // true = it landed on a platform top (one-way tops count as ground when it comes down onto them)
  if(!(s.vy > 0)) return false;
  const p = G.P.find(q => s.x > q.x && s.x < q.x + q.w && py <= q.y && s.y >= q.y);
  if(!p) return false;
  s.y = p.y; s.life = 0; codeDie(s); CFX.impact(s.x, s.y, -Math.sign(s.vx || 1), 0);
  return true;
}

// SKILL II FIREWALL: he types (d.cast s, rooted), then at d.at a wall of blue code d.w x d.h px appears in front of him, standing on the floor. It stays d.dur s (+ d.fade s of pixelating away, harmless).
//  - every ENEMY projectile that touches it is destroyed (blue sparks). His own team's pass through.
//  - enemies may walk through it, but while they touch it they take contact damage every d.tick s (hurt-free: no knockback, no stun, so they can keep walking) and glitch red.
//  - only ONE at a time (CAN.firewall). f.fw = {x, y (floor), w, h, t, dur, dying, hit:{enemy idx: next time it can hurt}, dir}.
SKILLS.firewall = (f, o, d) => {
  startSkillA(f, skillA(d, {time:d.cast, cd:d.cast, root:true, at:d.at}));
  f.fwq = true;
};
function fwSpawn(f){
  const d = tk(f, 'firewall'); f.fwq = false; if(!d || f.fw) return;
  const dir = f.face || 1, x0 = clampN(dir > 0 ? f.x + d.gap : f.x - d.gap - d.w, 0, W - d.w);
  f.fw = {x:x0, y:f.y, w:d.w, h:d.h, t:0, dur:d.dur, dying:d.fade, hit:{}, dir, id:++HID};
  G.shake = Math.max(G.shake, .18);
  for(let i = 0; i < 18; i++) G.parts.push({x:x0 + Math.random() * d.w, y:f.y - Math.random() * 8, vx:(Math.random() - .5) * 60, vy:-80 - Math.random() * 200, life:.4 + Math.random() * .3, col:BLUE_PX[i % 4]});
}
function fwSpark(f, x, y){ pxBurst(x, y, 8, 300, BLUE_PX, 1); tfx(f, {k:'fwhit', x, y, life:.3}); }
function fwShotBlocked(s){   // called for every step of every projectile (updateShots): true = the firewall ate it
  for(const q of G.f){
    const F = q.fw; if(!F || q.team === s.team || F.t >= F.dur) continue;
    if(s.x + s.r > F.x && s.x - s.r < F.x + F.w && s.y + s.r > F.y - F.h && s.y - s.r < F.y){ fwSpark(q, s.x, s.y); return true; }
  }
  return false;
}
function fwContact(f, e, d){
  let dmg = (10 + f.c.hp / 40) * 2.2 * (1 - armOf(e) / 50) * d.dmg, shown = Math.round(dmg);
  if(e.bar > 0){ const ab = Math.min(e.bar, dmg); e.bar -= ab; dmg -= ab; shown = dmg > 0 ? Math.round(dmg) : 'BLOCK'; }
  e.hp -= dmg; comboHit(f, e, true);
  G.pops.push({x:e.x + (Math.random() - .5) * 14, y:e.y - e.h - 4, txt:shown, life:.6});
  pxBurst(e.x, e.y - e.h / 2, 7, 260, RED_PX, 1);
  tfx(f, {k:'glitch', x:e.x, y:e.y - e.h / 2, life:.3});
  if(e.hp <= 0) ko(e);
}
function fwStep(f, dt){
  const F = f.fw, d = tk(f, 'firewall');
  F.t += dt;
  if(!d || F.t >= F.dur + F.dying){ f.fw = null; return; }
  if(F.t >= F.dur) return;                                                   // pixelating away: harmless
  foesOf(f).forEach(e => {
    if(e.dead || e.capturedBy != null || e.inv > .3) return;
    if(e.x + e.w / 2 < F.x || e.x - e.w / 2 > F.x + F.w || e.y < F.y - F.h || e.y - e.h > F.y) return;   // not touching it
    if((F.hit[e.idx] ?? -1) > F.t) return;                                   // already burned this tick (one registration per enemy per tick)
    F.hit[e.idx] = F.t + d.tick; fwContact(f, e, d);
  });
  if(G.darrows) for(let i = G.darrows.length - 1; i >= 0; i--){             // dispenser arrows (Herobrine) are projectiles too
    const a = G.darrows[i];
    if(a.team !== f.team && a.x > F.x && a.x < F.x + F.w && a.y > F.y - F.h && a.y < F.y){ fwSpark(f, a.x, a.y); G.darrows.splice(i, 1); }
  }
  if(Math.random() < dt * 14) G.parts.push({x:F.x + Math.random() * F.w, y:F.y - Math.random() * F.h, vx:0, vy:-30 - Math.random() * 40, life:.5, col:BLUE_PX[Math.floor(Math.random() * 4)]});
}

// HELD KEY CTRL + Z (hold.kind 'ctrlz'): HOLD ATK for hold.after s = he opens the laptop and types like a maniac = RECORDING (rooted, no jumping, f.alt.ph 'charge'); the meter fills over d.charge s (f.alt.cl 0..1).
// While he is alive altStep saves a history f.zh = [{t, x, y, gr, hp, sk (every skill cooldown), uc}] every d.sample s (the last d.back + 1 s are kept).
// LET GO (or held d.maxHold s past full) = he slams the lid (d.slam s), and at the slam he REWINDS (ctrlzRewind): back to where he was d.back s ago, with that moment's HP (if higher) and cooldowns (if shorter). No damage.
// Let go before d.minCharge = cancelled (d.cancelCd). A hit during the recording cancels it.
// Cooldown d.cd starts when the charge ends. f.alt = {ph:'charge'|'slam', t, st, cl, sw (shockwave done), max, aiT}. f.A.ph / f.A.cl / f.A.ty tell art.js which pose to show.
function altEnd(f, ok){
  const d = f.K.hold; f.alt = null;
  if(d && d.kind === 'ctrlz') f.altCd = ok ? d.cd : (d.cancelCd || 0);
  if(f.A && f.A.skill === 'ctrlz'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, ok ? .4 : .25); }
}
function ctrlzPick(f, d){   // the saved moment he returns to: the newest one that is at least d.back s old, else the oldest one there is
  const H = f.zh; if(!H || !H.length) return null;
  const T = G.t - d.back; let pick = H[0];
  for(let i = 0; i < H.length; i++){ if(H[i].t <= T) pick = H[i]; else break; }
  return pick;
}
function ctrlzRewind(f, d){
  const P = ctrlzPick(f, d); if(!P) return;
  const fx = f.x, fy = f.y, hpBefore = f.hp;
  f.x = P.x; f.y = P.y; f.vx = 0; f.vy = 0; f.gr = P.gr; if(P.gr) f.jumps = 2;
  f.stun = 0; f.frz = 0; f.inv = Math.max(f.inv, d.inv || .3);
  if(!d.healOnly || P.hp > f.hp) f.hp = Math.min(f.max, P.hp);
  if(d.refund){   // cooldowns go back to what they were (never longer than they are now)
    f.sk.forEach((s, i) => { const q = P.sk[i]; if(q) s.cd = s.cd.map((c, j) => Math.min(c, q[j] != null ? q[j] : c)); });
    f.uc = Math.min(f.uc, P.uc);
  }
  f.zh = [P];   // the old timeline is gone: the history starts again from the moment he returned to
  tfx(f, {k:'rewind', x:f.x, y:f.y, fx, fy, life:.6});
  G.shake = Math.max(G.shake, .12);
  pxBurst(fx, fy - 20, 22, 420, BLUE_PX, 1); pxBurst(f.x, f.y - 20, 22, 420, BLUE_PX.concat(RED_PX), 1);
  G.pops.push({x:f.x, y:f.y - f.h - 12, txt:d.name, life:.7});
  if(f.hp > hpBefore) G.pops.push({x:f.x, y:f.y - f.h - 30, txt:'+' + Math.round(f.hp - hpBefore), life:.9});
}
function ctrlzSave(f, d, dt){   // history: one sample every d.sample s while alive
  if(f.dead){ f.zh = null; return; }
  const H = f.zh || (f.zh = []); f.zhT = (f.zhT || 0) - dt;
  if(H.length && f.zhT > 0) return;
  f.zhT = d.sample || .1;
  H.push({t:G.t, x:f.x, y:f.y, gr:f.gr, hp:f.hp, sk:f.sk.map(s => s.cd.slice()), uc:f.uc});
  while(H.length > 2 && H[1].t <= G.t - d.back) H.shift();   // keep just ONE sample older than d.back (the one he would return to)
}
function altStep(f, dt){
  const d = f.K.hold, S = f.alt;
  f.heldT = f.in.held && !f.in.dragB ? (f.heldT || 0) + dt : 0;   // dragB = aimed basic press: it can never turn into the held skill
  if(f.altCd > 0) f.altCd -= dt;
  ctrlzSave(f, d, dt);
  if(!f.in.held) f.altLock = false;                                          // a new hold is needed to start it again
  if(S){
    if(f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter || !f.A || f.A.skill !== 'ctrlz' || (S.ph === 'charge' && !f.gr)){ altEnd(f, !!S.sw); return; }   // hit / frozen / grabbed / lost the floor
    f.vx = 0;
    if(S.ph === 'charge'){
      S.t += dt; S.cl = clampN(S.t / d.charge, 0, 1);
      const gp = ctrlzPick(f, d); S.gh = gp ? {x:gp.x, y:gp.y, ago:G.t - gp.t} : null;   // art.js draws the spot he will return to
      f.A.cl = S.cl; f.A.ty = S.t; f.atk = f.A.time; f.atkCd = Math.max(f.atkCd, .2);   // hold the typing pose
      if(Math.random() < dt * (8 + 50 * S.cl)) G.parts.push({x:f.x + f.face * 14, y:f.y - 14, vx:f.face * (20 + Math.random() * 120), vy:-80 - Math.random() * 160 * (.4 + S.cl), life:.3 + Math.random() * .2, col:S.cl > .6 ? RED_PX[Math.floor(Math.random() * 4)] : BLUE_PX[Math.floor(Math.random() * 4)]});   // the laptop sparks more and more
      if(S.cl >= 1 && !S.max){ S.max = true; G.shake = Math.max(G.shake, .2); }   // (art.js writes FATAL ERROR above him while the meter is full)
      if(!f.in.held || S.t >= d.charge + d.maxHold){                          // let go (or held too long): slam it shut
        if(S.t < d.minCharge) altEnd(f, false);
        else{ S.ph = 'slam'; S.st = 0; S.sw = false; f.A.ph = 'slam'; f.A.time = d.slam + d.recover; f.atk = f.A.time; }
      }
      return;
    }
    S.st += dt;
    if(!S.sw && S.st >= d.slam){ S.sw = true; ctrlzRewind(f, d); }
    if(S.st >= d.slam + d.recover || f.atk <= 0) altEnd(f, true);
    return;
  }
  if(f.in.held && !f.altLock && !(f.altCd > 0) && f.heldT >= d.after && f.gr && f.stun <= 0 && !(f.frz > 0) && !f.slaughter && !f.hk && !f.rush && !f.sc && !f.rte && f.capturedBy == null && (f.atk <= 0 || (!f.A.skill && !f.hitDone))){
    startSkillA(f, skillA(d, {time:d.charge + d.maxHold + 1, cd:.25, root:true, noSlash:true, step:-1, cl:0, ph:'charge', ty:0}));
    f.alt = {ph:'charge', t:0, st:0, cl:0, sw:false, max:false, aiT:d.minCharge + Math.random() * (d.charge - d.minCharge)}; f.altLock = true; f.comboT = 0; f.aqB = 0; f.charging = false; f.chg = 0;
    G.rings.push({x:f.x, y:f.y - 4, life:.22});
  }
}

// ULTIMATE RUNTIME EXCEPTION (kind 'runtime'): no aim, he must stand on the floor. One timeline, rooted, f.rte = {t, T, ph, minis:[{t, ox, oy, done}], fin, armor}:
//   ph 0 INITIALIZE (d.sit s)  sits down, opens the laptop      ph 1 RAPID TYPING (d.typeT s)  errors flicker, sparks
//   ph 2 RUNTIME ERRORS (d.errors s)  5-7 small blasts (d.miniR px) at different spots around him, each = damage + knockback, the same enemy may be hit by several
//   ph 3 FATAL EXCEPTION (d.fatal s)  the laptop flashes, then ONE big blast (d.finalR px, high damage, strong knockback) centred on him     ph 4 RECOVERY (d.recover s)  closes the laptop, gets up.
// His own blasts never touch his team. A hit on him (not armored) interrupts it like every other ultimate: no more blasts, "SEGFAULT"; the cooldown stays spent. d.armor:true = hits do not interrupt.
SKILLS.runtime = (f, o, d) => {
  const T = d.sit + d.typeT + d.errors + d.fatal + d.recover, n = d.minisMin + Math.floor(Math.random() * (d.minisMax - d.minisMin + 1)), a0 = Math.random() * 6.283, minis = [];
  for(let i = 0; i < n; i++){                                                // spread around him: the angle walks round the circle, the distance and the height are random
    const a = a0 + i / n * 6.283 + (Math.random() - .5) * .7, rr = 28 + Math.random() * (d.spread - 28);
    minis.push({t:d.sit + d.typeT + (i + .3 + Math.random() * .4) / n * d.errors, ox:Math.cos(a) * rr, oy:26 + Math.sin(a) * rr * .45, done:false});
  }
  startSkillA(f, skillA(d, {time:T, cd:T, root:true, noSlash:true, rt:1}));
  f.rte = {t:0, T, ph:0, minis, fin:false, armor:!!d.armor};
  G.rings.push({x:f.x, y:f.y - 8, life:.3});
};
CAN.runtime = f => !!f.gr && !f.rte;
CAN.firewall = f => !f.fw && !f.fwq;
function rteEnd(f, ok){
  f.rte = null;
  if(f.A && f.A.skill === 'runtime'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .3); }
  if(!ok){ G.pops.push({x:f.x, y:f.y - f.h - 12, txt:'SEGFAULT', life:.8}); pxBurst(f.x, f.y - 20, 14, 300, RED_PX, 1); }
}
function rteMini(f, d, m){
  const ex = clampN(f.x + m.ox, 20, W - 20), ey = f.y - m.oy;
  const A = tobyA(d, {dmg:d.miniDmg, kbx:d.miniKbx, kby:d.miniKby, stunx:d.miniStunx, shake:.6, noShake:false, hitstop:.03});
  tobyFoes(f, ex, ey, d.miniR).forEach(e => tobyHit(f, e, A, ex));         // each blast hits each enemy once, but ANOTHER blast can hit him again
  tfx(f, {k:'boom', x:ex, y:ey, r:d.miniR, life:.45});
  G.shake = Math.max(G.shake, .18); pxBurst(ex, ey, 10, 380, BOOM_PX, 1);
}
function rteFinal(f, d){
  const cx = f.x, cy = f.y - f.h / 2;
  const A = tobyA(d, {dmg:d.finalDmg, kbx:d.finalKbx, kby:d.finalKby, stunx:d.finalStunx, shake:4, noShake:false, hitstop:.16});
  tobyFoes(f, cx, cy, d.finalR).forEach(e => tobyHit(f, e, A, cx));
  tfx(f, {k:'mega', x:cx, y:cy, r:d.finalR, life:.8});
  tfx(f, {k:'dialog', x:cx, y:f.y - f.h - 30, life:1.7});
  G.shake = Math.max(G.shake, .9); G.hs = Math.max(G.hs || 0, .16);
  pxBurst(cx, cy, 44, 760, BOOM_PX.concat(BLUE_PX), 1);
}
function rteStep(f, dt){
  const R = f.rte, d = f.K.ultimate;
  if(!d || d.kind !== 'runtime' || f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall || !f.A || f.A.skill !== 'runtime' || !f.gr || (f.atk <= 0 && R.t < R.T - .05)){ rteEnd(f, false); return; }
  R.t += dt; f.vx = 0;
  const t = R.t, t1 = d.sit, t2 = t1 + d.typeT, t3 = t2 + d.errors, t4 = t3 + d.fatal;
  R.ph = t < t1 ? 0 : t < t2 ? 1 : t < t3 ? 2 : t < t4 ? 3 : 4;
  if(R.ph >= 1 && R.ph <= 3 && Math.random() < dt * (R.ph === 1 ? 18 : R.ph === 2 ? 36 : 60)) G.parts.push({x:f.x + f.face * 16, y:f.y - 11, vx:(Math.random() - .5) * 200, vy:-90 - Math.random() * 190, life:.3 + Math.random() * .2, col:(R.ph === 1 ? BLUE_PX : RED_PX.concat(BOOM_PX))[Math.floor(Math.random() * 4)]});   // the laptop sparks
  R.minis.forEach(m => { if(!m.done && t >= m.t){ m.done = true; rteMini(f, d, m); } });
  if(!R.fin && t >= t4){ R.fin = true; rteFinal(f, d); }
  if(t >= R.T) rteEnd(f, true);
}

// Bot helper: the launch direction that makes a code fragment (speed d.speed, gravity d.g) land on the enemy (low arc), with a little aiming error on easier levels. null = out of reach.
function codeAim(f, o, d){
  const lead = G.cfg.difficulty === 'Easy' ? 0 : .35, sx = f.x + (Math.sign(o.x - f.x) || f.face) * 20, sy = f.y - 46;
  const X = o.x + (o.vx || 0) * lead - sx, Y = sy - (o.y - o.h * .5), v = d.speed, g = d.g, ax = Math.abs(X) || 1, disc = v * v * v * v - g * (g * ax * ax + 2 * Y * v * v);
  if(disc < 0) return null;
  let th = Math.atan((v * v - Math.sqrt(disc)) / (g * ax)); th += (Math.random() - .5) * (G.cfg.difficulty === 'Easy' ? .24 : G.cfg.difficulty === 'Hard' ? .04 : .1);
  const sd = Math.sign(X) || 1; return {ux:sd * Math.cos(th), uy:-Math.sin(th)};
}

// ---- SOLID + CRUMBLE platforms (type:'solid' / 'crumble' in the MAPS table; every other platform is a one-way platform) ----
const CRUMBLE_T = 1, CRUMBLE_BACK = 4;   // a crumble platform falls CRUMBLE_T s after someone lands on it and is back CRUMBLE_BACK s later
const onSolid = f => G.P.some(p => p.type === 'solid' && f.x + f.w / 2 > p.x && f.x - f.w / 2 < p.x + p.w && Math.abs(p.y - f.y) < 2);   // standing on top of a solid
function solidPush(f, py){   // pushes a fighter out of every solid block: sides stop walking, the underside stops a jump
  for(const p of G.P){
    if(p.type !== 'solid') continue;
    const top = f.y - f.h;
    if(f.x + f.w / 2 <= p.x || f.x - f.w / 2 >= p.x + p.w || f.y <= p.y || top >= p.y + p.h) continue;   // not inside the block (standing on top counts as outside)
    if(f.vy < 0 && py - f.h >= p.y + p.h - 2){ f.y = p.y + p.h + f.h; f.vy = 0; continue; }          // he came from below: head bump
    const left = f.x < p.x + p.w / 2; f.x = left ? p.x - f.w / 2 : p.x + p.w + f.w / 2;               // side: back out on the nearest side
    if(left ? f.vx > 0 : f.vx < 0) f.vx = 0;
  }
}
function stepCrumble(dt){   // fuse -> the platform leaves G.P (so every system ignores it) -> comes back later
  for(let i = G.P.length - 1; i >= 0; i--){
    const p = G.P[i]; if(p.cr == null) continue;
    p.cr -= dt;
    if(p.cr <= 0){ p.cr = null; G.P.splice(i, 1); (G._crumb = G._crumb || []).push({p, back:G.t + CRUMBLE_BACK}); for(let k = 0; k < 10; k++) G.parts.push({x:p.x + Math.random() * p.w, y:p.y + 4, vx:(Math.random() - .5) * 120, vy:Math.random() * 120, life:.5, col:'#8a6a4a'}); }
  }
  if(G._crumb) for(let i = G._crumb.length - 1; i >= 0; i--) if(G.t >= G._crumb[i].back){ const q = G._crumb.splice(i, 1)[0].p; q.cr = null; G.P.push(q); }
}
function stepF(f, o, dt){
  atkToken(f);   // tell this frame's attack apart from the last one (Divine Retribution counts one charge per attack)
  if(f.rec > 0) f.rec -= dt;
  if(f.fl) flStep(f, dt);                                                                                  // Pellorin: descending after the Final Curtain
  if(f.fc) fcStep(f, dt);                                                                                  // Pellorin: THE FINAL CURTAIN (beast HP, timer)
  f.slowT = (f.slowT || 0) - dt;
  if(f.rootT > 0) f.rootT -= dt;                                                                          // Crystal Coffin: immobilized
  if(f.pbImm > 0) f.pbImm -= dt; if(f.pbt) pbtStep(f, dt);                                                // Miette Paint Bomb: stone shell on the feet (ends with the root)
  if(f.lowG > 0){ f.lowG -= dt; if(f.gr) f.lowG = 0; }                                                   // Winter's Grasp: lifted (half gravity)
  if(f.frz > 0){ f.frz -= dt; f.vx = 0; f.atk = 0; if(f.frz <= 0){ if(f.vine){ f.vine = false; orbBurst(f.x, f.y - 16, 24); } else thawFx(f); } }                           // frozen: no move, no action (gravity still pulls)
  if(f.sc && (f.stun > 0 || f.capturedBy != null || f.onsl || f.slaughter)) endSacredCharge(f);   // hit / caught: the charge is cancelled
  if(f.fear > 0){ f.fear -= dt; if(Math.random() < dt * 14) G.parts.push({x:f.x + (Math.random() - .5) * 14, y:f.y - f.h - 4, vx:(Math.random() - .5) * 60, vy:-40 - Math.random() * 40, life:.4, col:'#0a0612'}); }
  if(f.arE > 0) f.arE -= dt;                                                                              // armor debuff runs out
  if(f.holy){ f.holy.t -= dt; if(f.holy.t <= 0) f.holy = null; }                                         // Divine Impact glow runs out
  f.atkCd -= dt; f.comboT -= dt; f.aqB -= dt; f.stun -= dt; f.inv -= dt; f.drop -= dt; f.flash -= dt;
  if(f._sb && (f._sb.t -= dt) <= 0) f._sb = null;                                                          // queued skill: too old
  if(f.cmb.t > 0){ f.cmb.t -= dt; if(f.cmb.t <= 0) comboBreak(f); }                                       // combo counter: the timer ran out
  if(f.stun > 0 || f.frz > 0 || f.capturedBy != null){ comboBreak(f); f._sb = null; }                                        // ... or he is stunned / frozen / grabbed
  f.sk.forEach(k => { for(let i = 0; i < k.cd.length; i++) k.cd[i] = Math.max(0, k.cd[i] - dt); });   // every charge recharges on its own
  f.uc = Math.max(0, f.uc - dt);
  if(f.paint) paintStep(f, dt);                                                                           // Miette: Paint Stacks decay
  if(f.K.passive && f.K.passive.kind === 'primary') primaryStep(f, dt);                                   // Miette: PRIMARY COLORS rotation timer (plain dt: independent of attacks / animations)
  if(f.pcoat) coatStep(f, dt);                                                                            // paint coat on this fighter: burn / slow / armor timer
  if(f.sil > 0) f.sil = Math.max(0, f.sil - dt); if(f.lag) lagStep(f, dt); if(f.buf > 0) bufStep(f, dt); if(f.rw) rewindStep(f, dt);                      // Errata: lag stacks / buffering / rewind mark
  if(f.trail && f.trail.length) trailStep(f, dt);                                                         // Miette: Paint Roller trail (sticks to the enemies standing on it)
  chamberStep(f, dt);                                                                                     // Bullet Chamber: reload timer
  if(f.lob) lobStep(f, dt);                                                                               // Explosive Shot wind-up
  if(f.ice) iceAgeStep(f, o, dt);                                                                         // Eternal Ice Age
  if(f.pt > 0){ f.pt -= dt; if(f.pt <= 0) f.bar = 0; }                                                  // passive timer: boost + barrier end together
  const sp = f.c.spd * 52 * (f.fc ? f.fc.d.speed : 1) * (f.pt > 0 ? 1 + f.K.passive.speed : 1) * (f.slowT > 0 ? 1 - f.slowAmt : 1) * paintSlow(f) * (f.roller ? f.roller.d.speed : 1) * (f.rit && f.rit.cast ? f.rit.d.speed : 1) * (f.bst ? f.K.hold.steer : 1);   // slowAmt = from the enemy's Putrid Stench
  if(f.ge) geStep(f, dt);                                                                                  // Pellorin: The Grand Entrance
  if(f.ns) pnsStep(f, dt);                                                                                  // Pellorin: No Strings Detached
  if(f.K.passive && f.K.passive.kind === 'momentum') momentumStep(f, dt);                               // Momentum gauge / buff timer
  if(f.fa) faStep(f, dt);                                                                                  // Foundry: Forge Armor
  if(f.eru) eruStep(f, o, dt);                                                                             // Foundry: Molten Eruption
  if(f.K.passive && f.K.passive.kind === 'heat') foundryStep(f, o, dt);                                   // Foundry: heat / molten burn
  if(f.veil > 0) f.veil -= dt;                                                                           // Noctis: VEIL (stealth) timer
  if(f.fe > 0) f.fe -= dt;                                                                               // False Existence cooldown
  if(f.bl > 0) bleedTick(f, dt);
  if(f.stench) stenchStep(f, o, dt);
  if(f.gooE) gooTick(f, dt);                                                                               // Bear: Goo Punch (green slow / purple damage) on this fighter
  if(f.goo) gooDrip(f, f.goo.kind, dt);                                                                    // ... and the goo still on Bear's own body
  if(f.K.hold) ({aegis:aegisStep, vomit:vomitStep, sniper:sniperStep, gale:galeStep, nullslash:nsStep, roller:rollerStep, paintbomb:bombStep, ritual:ritualStep, stomp:stompStep, bigflap:bigflapStep, furnace:furnaceStep, packet:packetStep, ctrlz:altStep, thornbloom:thornStep}[f.K.hold.kind || 'vomit'] || (() => {}))(f, dt);   // no kind = vomit (Aftertaste); an unknown kind does nothing instead of running the vomit code
  if(f.K.passive && f.K.passive.kind === 'duck') tobyStep(f, dt);
  if(f.sing) singStep(f, o, dt);
  if(f.ons) barrageStep(f, o, dt);                                                                        // Alaric: Elven Onslaught
  if(f.sky) skyStep(f, o, dt);                                                                            // Fulminar: Skyfall
  if(f.storm) stormStep(f, o, dt);                                                                        // Fulminar: Storm of Ruin
  if(f.re) recoilStep(f, o, dt);                                                                          // Caliber: Recoil Escape
  if(f.br) bulletRainStep(f, o, dt);                                                                      // Caliber: Bullet Rain
  if(f.afterimg){ f.afterimg.t += dt; if(f.afterimg.t > f.afterimg.life) f.afterimg = null; }
  if(f.slam) slamStep(f, dt);
  if(f.shk && (f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall)) shkEnd(f, true);   // Bear: hit / frozen / caught before the throw = Shicka stays with him
  if(f.shGone){ const sl = f.K.skills.findIndex(q => q && q.kind === 'superjump'); if(sl >= 0 && f.sk[sl].cd.every(c => c <= 0)) shkBack(f); }   // Shicka returns to his backpack when the cooldown finishes
  if(f.tb && (f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall)) tbEnd(f, false);   // Trampoline Bounce: a hit / freeze / grab ends it
  if(f.bn && (f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall)) bnEnd(f);   // Hop & Bounce: a hit / freeze / grab ends it
  if(f.cf && (f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall)) cfEnd(f);   // Caffeine Rush: a hit / freeze / grab ends it
  if(f.pq && (f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall)) pqEnd(f);   // Paintquake: a hit / grab before the landing cancels the hop (she falls)
  if(f.bl && typeof f.bl === 'object' && f.bl.t < f.bl.T0 && (f.stun > 0 || f.frz > 0 || f.capturedBy != null || f.onsl || f.slaughter)) blEnd(f);   // the Savage Leap crouch is cancelled by a hit (once it is in the air it keeps flying)
  if(f.gt && (f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall || f.frz > 0)) gtEnd(f, false);   // Vaelion Golden Tempest: a freeze / grab ends it (hits do not: he is armored until the exhaustion)
  if(f.wr && (f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall)) wrEnd(f, false);   // Vaelion Cyclone Roll: a hit / freeze / grab on him stops the roll (no finisher)
  if(f.mp && f.mp.ph === 'cast' && (f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.fakeFall)){ if(f.mp.blasted){ f.mp.ph = 'fade'; f.mp.ft = 0; mpEnd(f, false); } else mpEnd(f, true); }   // Masterpiece: a hit before the explosion cancels it
  if(f.flurry && !(f.atk > 0 && f.A && f.A.skill === 'flurry')) f.flurry = null;   // the barrage is over (or he was interrupted / grabbed)
  if(f.mp && f.mp.ph === 'fade'){ f.mp.ft += dt; if(f.mp.ft > (f.mp.d.fade || .8)) f.mp = null; }
  if(f.kdT > 0){ f.kdT -= dt; if(f.gr){ f.kdT = 0; f.stun = Math.max(f.stun, f.kdDur); G.shake = Math.max(G.shake, .15); G.rings.push({x:f.x, y:f.y - 4, life:.25}); for(let i = 0; i < 8; i++) G.parts.push({x:f.x + (Math.random() - .5) * 24, y:f.y - 2, vx:(Math.random() - .5) * 320, vy:-Math.random() * 180, life:.4, col:'#8f6bff'}); } }   // KNOCKDOWN after a launch (Singularity)
  shadowTick(f, dt);
  if(f.capturedBy != null){ f.vx = f.vy = 0; f.atk = 0; f.in.l = f.in.r = 0; f.jq = f.dq = f.aq = false; f.skq = null; return; }   // caught: cannot move, attack or use skills
  if(f.onsl){ onslaughtStep(f, o, dt); f.jq = f.dq = f.aq = false; f.skq = null; return; }
  if(stepSlaughterhouse(f, dt)){ f.jq = f.dq = f.aq = false; f.skq = null; return; }
  if(f.hk) hookStep(f, o, dt);
  if(f.rush){ rushStep(f, o, dt); skBuf(f); }
  else if(f.gt){ gtStep(f, o, dt); skBuf(f); }                // Vaelion: Golden Tempest (own movement; the exhaustion at the end is slow walking only)
  else if(f.wr){ wrStep(f, o, dt); }                              // Vaelion: Cyclone Roll (own movement: no steering, no jump / flap, no attacks)
  else if(f.shd){ shadowHookStep(f, o, dt); skBuf(f); }
  else if(f.uent){ caressStep(f, o, dt); skBuf(f); }
  else if(f.ls){ lightStep(f, o, dt); }                          // Lightning Step: ball of lightning (own movement, invulnerable)
  else if(f.mp && f.mp.ph === 'cast'){ mpStep(f, o, dt); f.skq = null; }   // Masterpiece: hop, paint, explode (own movement, no other input)
  else if(f.pq){ pqStep(f, o, dt); }
  else if(f.tb){ tbStep(f, o, dt); }                                // Bear: Trampoline Bounce
  else if(f.bn){ bnStep(f, o, dt); }                                // Bear: Hop & Bounce
  else if(f.cf){ cfStep(f, o, dt); }                              // Miette: Caffeine Rush (she runs, the joystick steers, the brush swings by itself)
  else if(f.bl && typeof f.bl === 'object'){ blStep(f, o, dt); f.skq = null; }                // Pellorin's monster: Savage Leap (own movement, no other input)
  else if(f.tn){ tnStep(f, o, dt); f.skq = null; }                // Pellorin's monster: The Tantrum (it stands and smashes the enemy)
  else if(f.shk){ shkStep(f, o, dt); }                            // Bear: Super Jump & Shicka Toss (own movement, then he stands still aiming: no other input)                              // Paintquake: stomp, hop, smash (own movement, no other input)
  else if(f.atv){ atvStep(f, o, dt); }                            // Bear: riding the red quad (drives by itself)
  else if(f.sc){ sacredChargeStep(f, o, dt); }                    // Sacred Charge: no jump, no attacks, no other skills (the joystick only steers)
  else if(f.descent){ fallenDescentStep(f, o, dt); skBuf(f); } // Nethros: Fallen Descent (invulnerable dive & crash)
  else if(f.stun <= 0 && !(f.frz > 0) && !(f.rec > 0)){   // rec = recovering after the Final Curtain: no moving, no attacks
    const dir = f.rootT > 0 ? 0 : f.lureT > 0 ? f.lureDir : f.fear > 0 ? f.fearDir : f.in.r - f.in.l;   // FEARED (Nethros aura): they run away from him and cannot steer
    let rooted = f.gr && f.atk > 0 && f.A.root;              // rooted punch: feet stay planted on the ground (no walking while swinging, so no foot sliding)
    let moveMul = 1;                                           // RANGED MOVE-WHILE-SHOOTING (Dota 2 / MLBB style): see RANGED_MOVE in controller.js
    if(rooted && RANGED_MOVE.on && !f.A.skill && !f.charging && !f.A.chargeP && (f.A.shot || f.A.chargeShot) && rangedInfo(f).aim){ rooted = false; moveMul = f.fired ? RANGED_MOVE.afterShot : RANGED_MOVE.windUp; }   // shot already left = (almost) free walking; during the wind-up a slower walk
    if(f.lureT > 0) moveMul *= f.lureSpd;                      // THORN BLOOM: walks toward the flower
    if(f.venT > 0) moveMul *= f.venMul;                        // NIGHTSHADE cloud slow
    const slowCharge = f.charging && f.A.chargeMove;               // Void Orb: he can shuffle slowly while charging (chargeMove = share of his speed)
    const fa = f.c.fly && !f.gr ? f.c.fly : null;                  // airborne flyer (VAELION): his own air speed / acceleration
    if(rooted && !slowCharge){ if(dir && !f.aegis && !f.snipe && !f.gale) f.face = dir; f.vx = approach(f.vx, 0, (f.lunged ? 1800 : 3000) * dt); }
    else if(dir){ if(!f.ons && !(moveMul < 1 && f.atk > 0 && f.A && f.A.aimOn && !f.fired)) f.face = dir; f.vx = approach(f.vx, dir * sp * moveMul * (slowCharge ? f.A.chargeMove : 1) * (fa ? fa.airSpd : 1), (f.gr ? 3000 : fa ? fa.airAcc : 1600) * dt); }
    else f.vx = approach(f.vx, 0, (f.gr ? (f.atk > 0 && f.A.lunge ? 1800 : 2600) : fa ? fa.airDec : 500) * dt);   // lunge slides (momentum) instead of stopping dead
    if(f.rootT > 0) f.vx = 0;
    if(f.c.fly && f.jq){ if(!f.aegis && !f.snipe && !f.gale && !f.bst && !f.alt && !f.rte && !(f.rootT > 0)) flyJump(f); }   // flyers (VAELION): JUMP = a FLAP (ground takeoff or air wingbeat), only fly.flaps of them until he lands on a platform. ATK is his feather attack.
    else if(f.jq && f.jumps > 0 && !(f.lureT > 0) && !f.aegis && !f.snipe && !f.gale && !f.bst && !f.alt && !f.rte && !(f.rootT > 0)){ f.vy = (f.jumps === 2 ? -840 : -780) * paintJump(f); f.jumps--; f.gr = false; f.bsLock = false; if(f.c.fly) flyOf(f).n++; }   // (flyers: the takeoff counts as a flap for the wings)
    if(f.dq && f.gr && !f.aegis && !f.snipe && !f.gale && !f.alt && !f.rte && !(f.rootT > 0) && !onSolid(f)){ f.drop = .22; f.y += 3; f.gr = false; }   // (a 'solid' top cannot be dropped through)
    if(!f.base) f.base = f.A;                                  // basic attack numbers (combo steps are layered on top)
    { const qd = !f.skq && f._sb ? f._sb : null; if(qd) f.skq = qd;                  // a queued skill is tried first, before any new basic swing
      if(f.skq){ const r = castSkill(f, o, f.skq, !!qd); if(r === 'busy'){ if(!qd) skQueue(f, f.skq); } else if(qd) f._sb = null; } }
    { const ra = rangedInfo(f);                                // RANGED HEROES: autofire = keep pressing ATK for him while the thumb stays down on an aimed press (Mini Militia style)
      if(ra.aim){ if(!(f.atk > 0)) aimBasicStep(f, o, dt); if(ra.auto && RANGED_AIM.autoFire && f.pl && f.in.held && f.in.dragB && !(f.atk > 0 && f.A.skill)) f.aq = true; } }
    if(f.aq && f.base.combo) f.aqB = .18;                     // small input buffer, only for combo characters
    if(f.rl > 0) f.aqB = 0;                                    // reloading: a buffered ATK press is thrown away (no surprise shot when the reload ends)
    if((f.aq || f.aqB > 0) && f.atkCd <= 0 && !(f.rl > 0) && !(f.K.hold && f.K.hold.kind === 'stomp' && !f.gr)){   // reloading = he cannot start an attack (he can still walk and jump)
      const nr = f.base.near, cb = nr && o && !o.dead && Math.abs(o.x - f.x) <= nr.range && Math.abs(o.y - f.y) < 90 ? nr.combo : f.base.combo; f._sw++; f._cf = false;   // Nethros: enemy close = the scythe string, otherwise the soul throws (same step count)
      if(cb){ f.cs = f.comboT > 0 ? (f.cs + 1) % cb.length : 0; f.A = {...f.base, ...cb[f.cs], step:f.cs}; f.comboT = f.A.cd + .45; }else if(f.A.skill) f.A = f.base;   // next hit of the combo (after a skill: back to the basic attack numbers)
      f.atk = f.A.time; f.atkCd = f.A.cd; f.hitDone = false; f.aqB = 0;
      f.lunged = false; f.fired = 0; f.chg = 0; f.charging = false; f.chgDone = false; if(f.A.chargeP) f.A.cl = 0;
    }
  }else f.vx = f.frz > 0 ? 0 : approach(f.vx, 0, (f.gr ? 1500 : 200) * dt);
  f.jq = f.dq = f.aq = false; f.skq = null;

  if(f.atk > 0){
    // CHARGE: a punch with chargeP freezes at its full-load pose while ATK is held; letting go releases it, stronger the longer it was held
    const fz = f.A.chargeP ? f.A.time * (1 - f.A.chargeP) : -1;
    if(fz > 0 && !f.chgDone && f.in.held && f.gr && f.atk <= fz + 1e-4 && f.atk > fz - dt * 2){
      const lo = f.A.chargeMin ?? .15, hi = f.A.chargeMax ?? 1;
      f.atk = fz; f.charging = true; f.chg += dt;
      f.A.chg = f.chg; f.A.cl = Math.max(0, Math.min(1, (f.chg - lo) / (hi - lo)));
      if(f.A.fan) fanAim(f, o);                                  // Errata: read the aim while the shards gather
    }else{
      if(f.charging) endCharge(f, o);
      f.atk -= dt;
    }
    if(f.A.skill === 'divineimpact' && !f.impacted && 1 - f.atk / f.A.time >= f.A.impact.at) divineImpact(f, o);   // the shield hits the ground
    if(f.A.skill === 'lifeorb' && f.lo && !f.lo.fired && 1 - f.atk / f.A.time >= f.A.at) lifeOrbFire(f);
    if(f.A.skill === 'wingblast' && !f.wbDone && 1 - f.atk / f.A.time >= (f.A.at || .5)) wingblastFire(f);   // Vaelion: the wings slam forward here
    if(f.A.skill === 'lavawave' && !f.lwDone && 1 - f.atk / f.A.time >= f.A.lwAt){ f.lwDone = true; lavaWaveSpawn(f); }   // Foundry: the hammer lands, the lava wave starts
    if(f.A.skill === 'gravebound' && !f.gbDone && 1 - f.atk / f.A.time >= f.A.at){ f.gbDone = true; graveSpawn(f); }   // Nethros: the hands crawl out of the floor here
    if(f.A.skill === 'damned' && !f.damnedDone && 1 - f.atk / f.A.time >= (f.A.at || .35)){ f.damnedDone = true; spawnDamned(f, f.A.gb || slotDef(f, 1)); }   // Nethros: Rise of the Damned summons skeletons
    if(f.A.skill === 'colorsweep' && !f.swept && 1 - f.atk / f.A.time >= (f.A.sw.at || .5)) sweepHit(f, f.A.sw);   // Miette: Colorful Sweep bursts here
    if(f.A.skill === 'paintsplash' && !f.psDone && 1 - f.atk / f.A.time >= (f.A.at || .45)) splashFire(f);          // Miette: Paint Splash leaves the brush here
    if(f.A.skill === 'syntaxerror' && f.sx && !f.sx.fired && 1 - f.atk / f.A.time >= f.A.at) syntaxFire(f);
    if(f.A.skill === 'firewall' && f.fwq && 1 - f.atk / f.A.time >= f.A.at) fwSpawn(f);
    if(f.A.skill === 'quake' && !f.quaked && 1 - f.atk / f.A.time >= (slotDef(f, 2).at || .55)) quakeHit(f, o);   // (quake ultimates, e.g. Toby)
    if(f.A.skill === 'flurry' && f.flurry) flurryStep(f, o, dt);                                                   // Titan: Total Extinction punch barrage
    if(!f.lunged && f.atk < f.A.time * (1 - (f.A.lungeP ?? .54))){ f.lunged = true;   // the stomp: step in / hop at the moment the punch is released
      if(f.A.lunge) f.vx = f.face * f.A.lunge;
      if(f.A.hop && f.gr){ f.vy = -f.A.hop; f.gr = false; } }
    const sh0 = f.A.cl > 0 && f.A.chargeShot ? f.A.chargeShot : f.A.shot;   // a charged release (held ATK) fires chargeShot instead of shot
    if(sh0) aimBasicStep(f, o, dt);                                                                  // ranged: read the aim (stays current until the shot leaves)
    if(sh0 && !f.fired && 1 - f.atk / f.A.time >= sh0.p && !snipeDefer(f) && !flapDefer(f) && !(f.pl && f.in.held && f.pT < RANGED_AIM.firstShotDelay && rangedInfo(f).aim)){ f.fired = 1; shoot(f, sh0); }   // skills.js shot:{...} = fire a projectile (see shoot below)
    if(!f.hitDone && f.atk < f.A.hitFrom && f.atk > f.A.hitTo){
      const hx = f.face > 0 ? f.x + f.w/2 : f.x - f.w/2 - f.A.reach;
      if(hx < o.x + o.w/2 && hx + f.A.reach > o.x - o.w/2 && f.y - f.h < o.y && f.y > o.y - o.h && o.inv <= 0){ hurt(o, f); f.hitDone = true; if(f.A.rip) ripFx(f, o); }
    }
  }

  const py = f.y;
  if(f.c.fly) flyStep(f, dt);                                                                          // flyer: wingbeat timers + buffered wingbeat
  f.vy = f.bst ? Math.min(f.vy + f.bst.acc * dt, f.bst.vmax) : (f.wr || gtFly(f) || f.ls) ? f.vy : (f.rush || f.fl || f.pq || (f.bl && typeof f.bl === 'object') || f.tn || shkFly(f) || tbFly(f) || (f.shd && f.shd.ph >= 1 && f.shd.ph <= 3)) ? 0 : Math.min(f.vy + GRAV * (f.lowG > 0 ? .5 : 1) * (f.c.fly && f.fly.lift > 0 ? f.c.fly.liftG : 1) * dt, 1200);   // a rush is a straight line (no gravity). Belly Stomp (Bear): his own fall speed, it keeps speeding up
  if(f.c.fly) flyGlide(f, dt);                                                                         // flyer: the wings slow a fall into a glide
  f.x += f.vx * dt; f.y += f.vy * dt;
  if(f.c.fly) flyCeil(f);
  const wasG = f.gr;                                                                                       // Bear: was he standing last frame (landing = !wasG && gr)
  f.gr = false;
  if(f.vy >= 0 && f.drop <= 0 && !f.pq && !(f.bl && typeof f.bl === 'object' && !f.bl.hit) && !shkFly(f) && !tbFly(f)){
    for(const p of G.P){
      if(f.x + f.w/2 > p.x && f.x - f.w/2 < p.x + p.w && py <= p.y + 1 && f.y >= p.y){ f.y = p.y; f.vy = 0; f.gr = true; f.jumps = 2; if(p.type === 'crumble' && p.cr == null) p.cr = CRUMBLE_T; if(f.fakeFall) fakeFallEnd(f, false); break; }   // (crumble: the 1 s fuse starts when someone lands)
    }
    if(!f.gr && G.sov && G.sov.fakes.length) fakePlatStep(f, py);   // System Override: false platforms (solid only for Errata's team)
  }
  if(f.vy >= 0 && f.drop > 0 && !f.pq && !(f.bl && typeof f.bl === 'object' && !f.bl.hit) && !shkFly(f) && !tbFly(f)) for(const p of G.P){ if(p.type === 'solid' && f.x + f.w/2 > p.x && f.x - f.w/2 < p.x + p.w && py <= p.y + 1 && f.y >= p.y){ f.y = p.y; f.vy = 0; f.gr = true; f.jumps = 2; break; } }   // a solid top is always standable, even mid-drop
  solidPush(f, py);                                                  // 'solid' platforms: walls (sides) and ceilings (head bump)
  bearAirStep(f, wasG);                                              // Bear: fall distance + landing shockwave (Bouncy Bear / Belly Stomp)
  if(f.fakeFall && f.y > H + 70) fakeFallEnd(f, true);              // fell out of the arena through a false platform: fall damage, then back in
  if(f.y > H + 260 || f.y < -520 || f.x < -260 || f.x > W + 260){ if(f.fc) endFC(f, 'dead'); else ko(f); }   // knocked out of the arena as the beast = the beast is destroyed (Pellorin loses nothing)
}

// ---- BEAR#012123: BOUNCY BEAR (passive kind 'bouncy') + BELLY STOMP (held key kind 'stomp') ----
// FALL DISTANCE = how far below the highest point of this fall he lands (f.apex is tracked every frame, jumps, drops and knockback all count). No ceiling: the numbers just keep growing.
// Both use the same shape: skills.js passive / hold = {dmg, dmgPx, r, rPx, kbx, kbxPx, kby, kbyPx, stunx, bounce, bouncePx, bounceMax}  ->  value = base + perPx x distance.
// PASSIVE: any landing from at least passive.minFall px = a 360 degree shockwave around him + a small bounce. He never hurts himself.
// BELLY STOMP: press ATK in the air (no charge, no cast) = he turns belly-down and dives with a speed that keeps rising (f.bst). Enemies he touches on the way down get hit once; on landing a bigger shockwave
//   (same scaling) + a bounce. No cooldown, but f.bsLock stays on until he JUMPS himself again (the bounce does not count). It does not start with no platform under him (he would just fall out of the arena).
function bearWave(f, d, dist){
  const mx = f.x, my = f.y - 10, r = d.r + d.rPx * dist;
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.dmg + d.dmgPx * dist, kbx:d.kbx + d.kbxPx * dist, kby:d.kby + d.kbyPx * dist, stunx:d.stunx || 1, hitstop:0, noShake:true, noSlash:true, step:0, hid:++HID};
  const big = Math.min(1, dist / 500);
  G.waves.push({x:mx, y:my, r, life:.3 + .12 * big, max:.3 + .12 * big, col:'#ffd9a3', fill:'#a65a2e'}); G.rings.push({x:mx, y:f.y - 4, life:.25});
  for(let i = 0, n = Math.min(60, 12 + Math.round(dist / 12)); i < n; i++) G.parts.push({x:mx + (Math.random() - .5) * 26, y:f.y - 2, vx:(Math.random() - .5) * (360 + r * 2), vy:-Math.random() * (180 + r), life:.45, col:Math.random() < .5 ? '#b9b2a8' : '#a65a2e'});
  foesOf(f).forEach(e => { if(e.inv > .16 || Math.hypot(e.x - mx, (e.y - e.h / 2) - my) > r) return; hurt(e, {c:f.c, A, face:Math.sign(e.x - mx) || f.face, src:f}); });   // (inv .15 = only the short flicker after a hit: the stomp itself, so the landing still hurts the one he fell on)
  G.shake = Math.max(G.shake, .14 + .3 * big); G.hs = Math.max(G.hs || 0, .04 + .08 * big);   // after the hits: hurt() sets its own shake / hit-stop
}
function bearBounce(f, d, dist){ f.vy = -Math.min(d.bounceMax, d.bounce + d.bouncePx * dist); f.gr = false; f.vx *= .5; f.bncT = G.t; }
// ---- BEAR#012123: SUPER JUMP & SHICKA TOSS (skill II, kind 'superjump', skills.js d) ----
// f.shk = {ph, t, d, slot, x0, y0, x1, y1, T0, T1, H, Tg, Tt, e, sh, thrown, pHeld, err, botRel}.  ph: 'crouch' (T0) -> 'jump' (T1, arc to the chosen spot) -> 'grab' (Tg, only AFTER landing: he takes Shicka off his back, S.sh = true at the half)
//   -> 'aim' (stands still: no moving, no jumping; e = elevation of the throw, 0 = level, + = up; the side comes from f.face) -> 'throw' (Tt, follow-through).
// AIM (human): joystick / drag on ATK / W S keys aim, LET GO of ATK (or tap skill II again) = throw. A bot swings toward the enemy and lets go after a moment. After d.aimMax s he throws by himself.
// THE THROW: a straight projectile (no gravity), G.sh kind 'shicka' (art.js shot() draws it), damages the first enemy it touches. The cooldown d.cd starts at the throw; f.shGone = Shicka is off his back until that cooldown is over.
// INTERRUPT: any hit / freeze / grab before the throw = shkEnd(f, true): Shicka stays with him (back on the backpack) and only d.cancelCd (default 0) is spent. Passive Bouncy Bear does not fire while this skill runs.
const SJ_MIN = -1.45, SJ_MAX = 1.45;
const shkFly = f => !!f.shk && f.shk.ph === 'jump';
function sjGeom(f, g, d){   // flight numbers, shared by the cast and the aim preview
  const dist = Math.abs(g.x - f.x), mid = (f.y + g.y) / 2;
  const H = Math.min((d.height || 210) + dist * .12 + Math.max(0, g.y - f.y) * .3, mid + 140);   // (never so high that he leaves the top of the screen by much)
  return {dist, T1:clampN((d.flight || .5) + dist / 1100, .5, .9), H:Math.max(90, H)};
}
function shkEnd(f, cancel){
  const S = f.shk; if(!S) return;
  f.shk = null;
  if(cancel && !S.thrown && S.d.cancelCd){ const c = f.sk[S.slot].cd; c[0] = Math.max(c[0], S.d.cancelCd); }   // interrupted: Shicka stays with him (shGone was never set)
  if(f.A && f.A.skill === 'superjump'){ f.atk = 0; f.A = f.base || f.K.basic; f.atkCd = Math.max(f.atkCd, .15); }
  f.comboT = 0;
}
function shkThrow(f, S, d){
  const sh = d.shot, ca = Math.cos(S.e), sa = Math.sin(S.e);
  const x = f.x + f.face * (10 + 22 * ca), y = f.y - 32 - 22 * sa;
  const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:sh.dmg, kbx:sh.kbx, kby:sh.kby, stunx:sh.stunx, shake:sh.shake, hitstop:sh.hitstop, noSlash:true, step:0, skill:'superjump', hid:++HID};
  (G.sh = G.sh || []).push({id:f.c.id, c:f.c, idx:f.idx, team:f.team, A, x, y, vx:f.face * ca * sh.speed, vy:-sa * sh.speed, r:sh.r, life:sh.life, age:0, kind:'shicka', cl:0, crit:false});   // no g = no gravity: a straight line
  S.ph = 'throw'; S.t = 0; S.thrown = true; f.shGone = true;
  f.sk[S.slot].cd[0] = d.cd;                                                           // the cooldown starts NOW (Shicka is gone until it ends)
  G.rings.push({x, y, life:.22}); G.shake = Math.max(G.shake, .12);
  for(let i = 0; i < 10; i++) G.parts.push({x, y, vx:f.face * ca * (150 + Math.random() * 380) + (Math.random() - .5) * 120, vy:-sa * (150 + Math.random() * 250) + (Math.random() - .5) * 140, life:.3, col:i % 2 ? '#ffd21f' : '#ff9a0a'});
}
function shkStep(f, o, dt){
  const S = f.shk, d = S.d, i = f.in;
  S.t += dt; f.vx = 0; f.atk = .5; f.atkCd = Math.max(f.atkCd, .2); f.aqB = 0; f.comboT = 0; f.charging = false; f.chg = 0;   // f.atk is only a "pose is on" flag: art.js poses him from f.shk
  if(S.ph === 'crouch'){
    if(S.t >= S.T0){
      S.ph = 'jump'; S.t = 0; G.shake = Math.max(G.shake, .16); G.rings.push({x:f.x, y:f.y - 4, life:.28});
      for(let n = 0; n < 12; n++) G.parts.push({x:f.x + (Math.random() - .5) * 26, y:f.y - 2, vx:(Math.random() - .5) * 420, vy:-Math.random() * 200, life:.4, col:n % 2 ? '#b9b2a8' : '#a65a2e'});
    }
    return;
  }
  if(S.ph === 'jump'){
    const k = Math.min(1, S.t / S.T1);
    f.x = S.x0 + (S.x1 - S.x0) * k; f.y = S.y0 + (S.y1 - S.y0) * k - S.H * 4 * k * (1 - k); f.vy = 0; f.gr = false;   // own movement along an arc (physics is paused in shkFly)
    if(k >= 1){
      f.x = S.x1; f.y = S.y1; S.ph = 'grab'; S.t = 0; f.vy = 0;                          // landing: normal physics (and the ground) take over again next
      G.shake = Math.max(G.shake, .2); G.rings.push({x:f.x, y:f.y - 4, life:.3});
      for(let n = 0; n < 14; n++) G.parts.push({x:f.x + (Math.random() - .5) * 30, y:f.y - 2, vx:(Math.random() - .5) * 460, vy:-Math.random() * 240, life:.45, col:n % 2 ? '#b9b2a8' : '#a65a2e'});
      if(o && Math.abs(o.x - f.x) > 24) f.face = Math.sign(o.x - f.x);                  // he turns toward the enemy
    }
    return;
  }
  if(S.ph === 'grab'){                                                                  // only now does he take Shicka off his back
    if(!S.sh && S.t >= S.Tg * .5){ S.sh = true; G.rings.push({x:f.x - f.face * 12, y:f.y - 28, life:.22}); for(let n = 0; n < 6; n++) G.parts.push({x:f.x - f.face * 12, y:f.y - 28, vx:(Math.random() - .5) * 200, vy:-40 - Math.random() * 120, life:.35, col:'#ffd21f'}); }
    if(S.t >= S.Tg){
      S.ph = 'aim'; S.t = 0; S.pHeld = !!i.held; S.e = 0;
      if(o){ const dx = o.x - f.x; if(Math.abs(dx) > 24) f.face = Math.sign(dx); if(dx * f.face > 0) S.e = clampN(Math.atan2(-((o.y - o.h / 2) - (f.y - 32)), Math.abs(dx)), SJ_MIN, SJ_MAX); }   // the aim starts on the enemy, then it is yours to steer
      S.err = (Math.random() - .5) * 2 * (G.cfg.difficulty === 'Easy' ? .12 : G.cfg.difficulty === 'Hard' ? .025 : .06);
      S.botRel = G.t + .3 + Math.random() * .5 + (G.cfg.difficulty === 'Hard' ? 0 : .2);
    }
    return;
  }
  if(S.ph === 'aim'){
    if(!f.gr){ shkEnd(f, true); return; }                                               // lost the floor
    const st = (d.turn || 6) * dt;
    if(f.pl){                                                                           // A HUMAN: drag on Skill II aims directly, keys tilt and turn
      const v = i.skAim && i.skAim.i === S.slot ? i.skAim : null;
      if(v){
        if(Math.abs(v.x) > .35) f.face = Math.sign(v.x);
        const tg = clampN(Math.atan2(-v.y, Math.max(Math.abs(v.x), .02)), SJ_MIN, SJ_MAX);
        S.e += clampN(tg - S.e, -st, st);
      }else if(f.skq && f.skq.i === S.slot && f.skq.drag){
        if(Math.abs(f.skq.ax) > .35) f.face = Math.sign(f.skq.ax);
        S.e = clampN(Math.atan2(-f.skq.ay, Math.max(Math.abs(f.skq.ax), .02)), SJ_MIN, SJ_MAX);
      }else{
        if(i.r - i.l) f.face = i.r - i.l;
        S.e = clampN(S.e - (i.ay || 0) * (d.turn || 6) * .6 * dt, SJ_MIN, SJ_MAX);
      }
    }else if(o){                                                                        // BOT: swings toward the enemy (a little off, less off on Hard)
      const dx = o.x - f.x; if(Math.abs(dx) > 20) f.face = Math.sign(dx);
      const tg = clampN(Math.atan2(-((o.y - o.h / 2) - (f.y - 32)), Math.abs(dx)) + S.err, SJ_MIN, SJ_MAX);
      S.e += clampN(tg - S.e, -st * .6, st * .6);
    }
    const rel = f.pl ? (f.skq && f.skq.i === S.slot) : G.t >= S.botRel;                  // release / tap Skill II = throw
    S.pHeld = !!i.held; if(rel) S.relQ = true;                                          // (a release during the first moment is remembered, not lost)
    if(S.t >= (d.minAim ?? .12) && (S.relQ || S.t >= (d.aimMax || 5))) shkThrow(f, S, d);
    return;
  }
  if(S.ph === 'throw' && S.t >= S.Tt) shkEnd(f, false);                                 // follow-through over
}
function shkBack(f){   // the cooldown is over: Shicka flies back onto his backpack
  f.shGone = false;
  G.rings.push({x:f.x - f.face * 12, y:f.y - 28, life:.25});
  for(let n = 0; n < 8; n++) G.parts.push({x:f.x - f.face * 12 + (Math.random() - .5) * 12, y:f.y - 28 + (Math.random() - .5) * 12, vx:(Math.random() - .5) * 160, vy:-30 - Math.random() * 110, life:.4, col:n % 2 ? '#ffd21f' : '#fff4b0'});
}
// ---- BEAR#012123: GIANT SHICKA (ultimate, kind 'giantshicka') ----
// G.gs = {src, d, t, ph, cx, gy, shX, shY, iceK, cracks, iceChunks, swR, swDone, hid}
// ph: 'emerge' -> ice block cracks open, Shicka appears (d.emerge s)
//     'rise'   -> Shicka floats up above the arena (d.rise s)
//     'stomp'  -> Shicka free-falls belly-down, hits ground, fires shockwave (d.stomp s)
//     'wave'   -> shockwave spreads outward along the floor (until swR >= d.swR)
// DODGE: the shockwave only hits grounded enemies. Jump before it reaches you to avoid.
function giantShickaStep(dt){
  if(!G.gs) return;
  const Z = G.gs, d = Z.d, f = Z.src;
  const emerge = d.emerge || 1.4, rise = d.rise || 1.0, stomp = d.stomp || 1.1;
  const R = Math.random;
  Z.t += dt; Z.age = (Z.age || 0) + dt;
  Z.mist = Z.mist || []; Z.flash = Math.max(0, (Z.flash || 0) - dt);
  // visual helpers: frost mist puffs + flying ice shards (no gameplay effect)
  const mist = (x, y, vx, vy, r, life, a) => { if(Z.mist.length < 140) Z.mist.push({x, y, vx, vy, r, life, max:life, a:a == null ? .5 : a}); };
  const shards = (x, y, n, spd, up, spread) => { for(let i = 0; i < n; i++) Z.iceChunks.push({x:x + (R() - .5) * (spread || 40), y:y + (R() - .5) * 20, vx:(R() - .5) * spd, vy:-up * (.25 + R() * .75), rot:R() * 6.28, vr:(R() - .5) * 12, w:6 + R() * 18, life:.7 + R() * .7}); };

  // ice chunks + frost mist physics
  Z.iceChunks.forEach(c => { c.life -= dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 900 * dt; c.rot += c.vr * dt; });
  Z.iceChunks = Z.iceChunks.filter(c => c.life > 0);
  Z.mist.forEach(m => { m.life -= dt; m.x += m.vx * dt; m.y += m.vy * dt; m.r += 22 * dt; });
  Z.mist = Z.mist.filter(m => m.life > 0);

  if(Z.ph === 'emerge'){
    const k = Math.min(1, Z.t / emerge);
    Z.iceK = k; Z.grow = Math.min(1, Z.t / (emerge * .3));          // the block grows out of the floor, then shakes and cracks
    Z.shY = Z.gy - 40 - k * 90;                                      // Shicka rises out of the ice
    const want = Math.floor(Math.max(0, k - .15) / .85 * 12);        // cracks appear one after another and spread (t0 = birth time)
    while(Z.cracks.length < want) Z.cracks.push({ax:Z.cx + (R() - .5) * 26, ay:Z.gy - 40 - R() * 70, ang:R() * 6.283, len:26 + R() * 56, r2:R(), t0:Z.t});
    if(R() < dt * 40) mist(Z.cx + (R() - .5) * 140, Z.gy - 4, (R() - .5) * 50, -14 - R() * 26, 7 + R() * 9, .8 + R() * .5, .38);
    if(k > .5 && R() < dt * 14) shards(Z.cx + (R() - .5) * 90, Z.gy - 60 - R() * 70, 1, 160, 120, 10);   // flakes chip off the straining block
    if(Z.t >= emerge){
      Z.ph = 'rise'; Z.t = 0; Z.flash = .3; G.shake = Math.max(G.shake, .25);   // the block BURSTS
      shards(Z.cx, Z.gy - 80, 38, 1000, 760, 80);
      for(let i = 0; i < 16; i++) mist(Z.cx + (R() - .5) * 100, Z.gy - 30 - R() * 100, (R() - .5) * 260, -R() * 120, 10 + R() * 10, .7 + R() * .4, .55);
      G.rings.push({x:Z.cx, y:Z.gy - 70, life:.35}); G.waves.push({x:Z.cx, y:Z.gy - 70, r:130, life:.3, max:.3, col:'#bdf2ff', fill:'#7fd6ff'});
      G.pops.push({x:Z.cx, y:Z.gy - 160, txt:'RISING!', life:.7});
    }
    return;
  }
  if(Z.ph === 'rise'){
    const k = Math.min(1, Z.t / rise), e = k * k * (3 - 2 * k) * .5 + k * .5;          // gentle lift-off, then faster
    Z.shY = (Z.gy - 130) - e * (H * .55);                           // floats up and out of the top
    if(R() < dt * 50) mist(Z.shX + (R() - .5) * 60, Z.shY + 30 + R() * 30, (R() - .5) * 70, 50 + R() * 80, 6 + R() * 8, .55, .45);   // frost trail
    if(R() < dt * 12) shards(Z.shX + (R() - .5) * 70, Z.shY + 30, 1, 60, -40, 10);                                                // flakes fall off him
    if(Z.t >= rise){ Z.ph = 'stomp'; Z.t = 0; Z.shY = -H * .3; G.shake = Math.max(G.shake, .1); G.pops.push({x:Z.cx, y:H * .15, txt:'GIANT BELLY STOMP!', life:.9}); }
    return;
  }
  if(Z.ph === 'stomp'){
    Z.shY += (1800 + Z.t * 2200) * dt;                              // accelerates downward
    if(R() < dt * 70) mist(Z.shX + (R() - .5) * 60, Z.shY - 20 - R() * 80, (R() - .5) * 40, -20, 6 + R() * 7, .45, .4);   // frost trail left in the air
    if(Z.shY >= Z.gy - 50){
      Z.shY = Z.gy - 50; Z.ph = 'wave'; Z.t = 0; Z.flash = .38;
      G.shake = Math.max(G.shake, .9); G.hs = Math.max(G.hs || 0, .18);
      G.rings.push({x:Z.cx, y:Z.gy - 4, life:.4}); G.rings.push({x:Z.cx, y:Z.gy - 4, life:.6});
      for(let i = 0; i < 28; i++) G.parts.push({x:Z.cx + (Math.random() - .5) * 60, y:Z.gy, vx:(Math.random() - .5) * 900, vy:-Math.random() * 600, life:.6, col:i % 4 === 0 ? '#ffffff' : i % 4 === 1 ? '#9ae0ff' : i % 4 === 2 ? '#4aa3e8' : '#ffd21f'});
      shards(Z.cx, Z.gy - 40, 44, 1300, 900, 70);                    // Shicka SHATTERS on impact
      for(let i = 0; i < 18; i++) mist(Z.cx + (R() - .5) * 80, Z.gy - 6, (R() - .5) * 700, -R() * 160, 9 + R() * 10, .6 + R() * .4, .55);
      Z.gCr = Array.from({length:12}, (_, i) => ({ang:i / 12 * 6.283 + R() * .3, len:150 + R() * 340}));        // frost cracks in the floor
      G.waves.push({x:Z.cx, y:Z.gy - 10, r:d.swR || 480, life:.7, max:.7, col:'#bdf2ff', fill:'#4aa3e8'});
      G.pops.push({x:Z.cx, y:Z.gy - 60, txt:'SHOCKWAVE!', life:1.0});
    }
    return;
  }
  if(Z.ph === 'wave'){
    const spd = d.swSpd || 520;
    Z.swR += spd * dt;
    if(Z.swR < (d.swR || 480)) for(const s of [-1, 1]) if(R() < dt * 60) mist(Z.cx + s * Z.swR, Z.gy - 6, s * 30, -40 - R() * 70, 6 + R() * 8, .5, .5);   // frost kicked up at the wave front
    if(!Z.swDone && Z.swR > 0){
      // Hits grounded enemies inside the growing ring band (not already hit this wave, not airborne)
      foesOf(f).forEach(e => {
        if(e.dead || e.inv > 0 || e.capturedBy != null) return;
        const ex = Math.abs(e.x - Z.cx);
        if(!e.gr) return;                                              // DODGE: airborne = safe
        if(ex <= Z.swR && !e.gsHit){
          e.gsHit = true;
          const A = skillA(d, {hid:Z.hid, noSlash:true, dmg:d.dmg || 2.4, kbx:d.kbx || 1.2, kby:d.kby || 1.6, stunx:d.stunx || 1.4, shake:1.6, hitstop:.12});
          hurt(e, {c:f.c, A, face:Math.sign(e.x - Z.cx) || f.face, src:f});
        }
      });
    }
    if(Z.swR >= (d.swR || 480) && !Z.swDone){
      Z.swDone = true;
      G.f.forEach(e => { e.gsHit = false; });                         // reset hit flag
    }
    if(Z.swDone && Z.t > (d.linger || .6)) G.gs = null;              // done, clean up
    return;
  }
}

// ---- GIANT SHICKA drawing (all visual: ICE). Hit boxes / timing live in giantShickaStep above and never read any of this. ----
const _gsH = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };   // fixed pseudo-random 0..1 per index (no per-frame state)
// Giant Shicka's body in his ORIGINAL colours (yellow, blue belly, orange beak), same shape / units as always (the caller scales it ~4.8x).
// o = {arm: shoulder angle (< 0 = raised), glow: not used for the colours any more, kept so callers stay the same}. The ICE is only the block, the shards and the shockwave.
function _iceShicka(c, t, o){
  const Y = '#ffd21f', YD = '#e3a800', BL = '#4a8fd8', BK = '#0a0a0a', BK2 = '#ff9a0a';
  // legs
  _box(c, -2.9, 5.0, 2.4, 3.2, 1.0, YD, 1.1); _box(c, .5, 5.0, 2.4, 3.2, 1.0, YD, 1.1);
  // arms turn around the shoulder (arm 0 = the original straight-out pose)
  for(const s of [-1, 1]){ c.save(); c.translate(s * 3.0, .9); c.rotate(s * o.arm); _box(c, s > 0 ? 0 : -3.0, -1.1, 3.0, 2.2, 1.0, Y, 1.2); c.restore(); }
  // body + blue belly patch
  _box(c, -3.2, -.8, 6.4, 6.4, 1.8, Y, 1.3);
  _box(c, -1.8, .4, 3.6, 3.8, 1.1, BL, 0);
  // ears + head
  _box(c, -3.8, -10.5, 2.9, 3.1, 1.0, Y, 1.2); _box(c, 1.1, -10.5, 2.9, 3.1, 1.0, Y, 1.2);
  _box(c, -4.3, -8.2, 8.6, 7.8, 2.2, Y, 1.4);
  // eyes + shine
  c.fillStyle = BK; _rrPath(c, -1.9, -6.0, 1.6, 2.6, .6); c.fill(); _rrPath(c, 1.1, -6.0, 1.6, 2.6, .6); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.arc(-1.4, -5.5, .35, 0, 6.283); c.fill(); c.beginPath(); c.arc(1.6, -5.5, .35, 0, 6.283); c.fill();
  // muzzle + nose
  _box(c, -1.0, -3.2, 2.8, 2.0, .8, BK2, 1.0);
  c.fillStyle = BK; _rrPath(c, -.2, -3.0, 1.3, 1.0, .4); c.fill();
}
function drawGiantShicka(){
  if(!G.gs) return;
  const Z = G.gs, d = Z.d, gy = Z.gy, mx = Z.cx, age = Z.age || 0, swMax = d.swR || 480, spd = d.swSpd || 520;
  const sstep = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  const poly = (pts, fs, st, lw) => { cx.beginPath(); pts.forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])); cx.closePath(); if(fs){ cx.fillStyle = fs; cx.fill(); } if(st){ cx.lineJoin = 'round'; cx.lineWidth = lw || 1; cx.strokeStyle = st; cx.stroke(); } };
  cx.save();

  // ---- warning shadow while he is up there (rise / stomp) ----
  if(Z.ph === 'rise' || Z.ph === 'stomp'){
    const prog = (Z.ph === 'stomp') ? Math.min(1, Z.t / .5) : .3 + .7 * (Z.t / .4 || 0), sw = 120 + 80 * prog, sh = 14 + 10 * prog;
    const grd = cx.createRadialGradient(mx, gy, 0, mx, gy, sw / 2);
    grd.addColorStop(0, 'rgba(10,40,80,' + (.45 * prog) + ')'); grd.addColorStop(1, 'rgba(10,40,80,0)');
    cx.save(); cx.scale(1, sh / sw); cx.translate(0, gy * (1 - sw / sh));
    cx.fillStyle = grd; cx.beginPath(); cx.arc(mx, gy, sw / 2, 0, Math.PI * 2); cx.fill();
    cx.restore();
  }

  // ---- frost patch on the floor: grows under the block, stays after the impact ----
  {
    let rx = 0, al = 0;
    if(Z.ph === 'emerge'){ const g = 1 - Math.pow(1 - Z.grow, 3); rx = 40 + 90 * g; al = .45 * g; }
    else if(Z.ph === 'wave'){ rx = Math.min(Z.swR, swMax) + 40; al = .3 * Math.max(0, 1 - Z.t / 1.6); }
    if(al > .01){ cx.fillStyle = 'rgba(215,244,255,' + al.toFixed(3) + ')'; cx.beginPath(); cx.ellipse(mx, gy + 1, rx, Math.max(4, rx * .07), 0, 0, 6.283); cx.fill(); }
  }

  // ---- emerge: golden light pulsing inside the block (before Shicka, so he is lit from behind) ----
  if(Z.ph === 'emerge'){
    const k = Z.iceK, gl = .5 + .5 * Math.sin(age * (8 + 14 * k));
    const rg = cx.createRadialGradient(mx, gy - 70, 6, mx, gy - 70, 125);
    rg.addColorStop(0, 'rgba(255,225,90,' + ((.25 + .5 * k) * (.6 + .4 * gl)).toFixed(3) + ')'); rg.addColorStop(.5, 'rgba(170,235,255,.2)'); rg.addColorStop(1, 'rgba(170,235,255,0)');
    cx.fillStyle = rg; cx.fillRect(mx - 130, gy - 200, 260, 230);
  }
  // ---- cold aura while he flies / falls ----
  if(Z.ph === 'rise' || Z.ph === 'stomp'){
    const ag = cx.createRadialGradient(Z.shX, Z.shY, 10, Z.shX, Z.shY, 120);
    ag.addColorStop(0, 'rgba(255,214,60,.38)'); ag.addColorStop(1, 'rgba(255,190,30,0)');
    cx.fillStyle = ag; cx.beginPath(); cx.arc(Z.shX, Z.shY, 120, 0, 6.283); cx.fill();
  }
  // ---- dive streaks ----
  if(Z.ph === 'stomp'){
    const sp = Math.min(1, Z.t * 2.5);
    cx.save(); cx.lineCap = 'round';
    for(let i = -3; i <= 3; i++){
      const x = Z.shX + i * 13 + (_gsH(i) - .5) * 8, len = (90 + _gsH(i + 9) * 150) * sp, g = cx.createLinearGradient(x, Z.shY - 40 - len, x, Z.shY - 20);
      g.addColorStop(0, 'rgba(190,240,255,0)'); g.addColorStop(1, 'rgba(225,248,255,.6)');
      cx.strokeStyle = g; cx.lineWidth = 3 - Math.abs(i) * .3; cx.beginPath(); cx.moveTo(x, Z.shY - 40 - len); cx.lineTo(x, Z.shY - 20); cx.stroke();
    }
    cx.restore();
  }

  // ---- THE ICE SHICKA (pose + squash / stretch depend on the phase) ----
  {
    let a = 1, sc = 4.8, sx = 1, sy = 1, arm = .3, rot = 0, glow = 1, yo = 0;
    if(Z.ph === 'emerge'){ const k = Z.iceK; a = .32 + .68 * sstep(.05, .8, k); sc = 4.8 * (.7 + .3 * k); arm = .35 - .9 * sstep(.6, 1, k); glow = .5 + .5 * k; sy = 1 + .04 * k * Math.sin(age * 40); }
    else if(Z.ph === 'rise'){ arm = -.45 + Math.sin(age * 15) * .55; yo = Math.sin(age * 7) * 3; sy = 1 + .03 * Math.sin(age * 15); }
    else if(Z.ph === 'stomp'){ arm = -1.25; sy = 1.12 + Math.min(.3, Z.t * .7); sx = 1 / Math.sqrt(sy); rot = .18 * Math.sign((Z.src ? Z.src.x : mx) - mx || 1); glow = 1.3; }
    else { const q = Z.t; a = Math.max(0, 1 - q / .45); sy = .78 + .22 * sstep(0, .25, q); sx = 1.14 - .14 * sstep(0, .25, q); arm = .6; glow = 1.6 * a; }   // lands, squashes, then shatters (the shards fly from giantShickaStep)
    if(a > .01){
      cx.save(); cx.globalAlpha = a; cx.translate(Z.shX, Z.shY + yo); if(rot) cx.rotate(rot); cx.scale(sc * sx, sc * sy);
      _iceShicka(cx, age, {arm, glow});
      cx.restore();
    }
  }

  // ---- emerge: the crystal block (drawn OVER Shicka so he looks frozen inside it) ----
  if(Z.ph === 'emerge'){
    const k = Z.iceK, eg = 1 - Math.pow(1 - Z.grow, 3), BH = 150 * eg, jit = k > .6 ? Math.sin(age * 63) * (k - .6) * 6 : 0;
    cx.save(); cx.translate(mx + jit, gy);
    const P = [[-54, 0], [-58, -.72 * BH], [-34, -.96 * BH], [8, -BH], [40, -.9 * BH], [56, -.66 * BH], [52, 0]];
    // little crystals around the foot of the block
    for(const s of [-1, 1]) for(let j = 0; j < 3; j++){
      const x = s * (60 + j * 15), h = (18 + _gsH(j * 2 + (s > 0 ? 1 : 0)) * 20) * eg * (1 - j * .25);
      poly([[x - 7, 0], [x + 1, -h], [x + 7, 0]], 'rgba(200,240,255,.85)', '#5bbae8', 1.4);
    }
    const bg = cx.createLinearGradient(0, -BH, 0, 0); bg.addColorStop(0, 'rgba(228,249,255,.74)'); bg.addColorStop(1, 'rgba(110,196,240,.64)');
    poly(P, bg, '#5bbae8', 2.6);
    cx.save();
    cx.beginPath(); P.forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])); cx.closePath(); cx.clip();
    poly([[-54, 0], [-58, -.72 * BH], [-34, -.96 * BH], [-14, -.3 * BH]], 'rgba(255,255,255,.24)');       // facets
    poly([[-34, -.96 * BH], [8, -BH], [14, -.35 * BH], [-14, -.3 * BH]], 'rgba(255,255,255,.10)');
    poly([[8, -BH], [40, -.9 * BH], [56, -.66 * BH], [52, 0], [14, -.35 * BH]], 'rgba(30,90,170,.18)');
    cx.lineCap = 'round';
    Z.cracks.forEach(c => {                                                   // light leaks out through the cracks
      const g = Math.min(1, (Z.t - c.t0) / .25), ax = c.ax - mx, ay = c.ay - gy, ex = ax + Math.cos(c.ang) * c.len * g, ey = ay + Math.sin(c.ang) * c.len * g;
      cx.strokeStyle = 'rgba(255,220,90,' + (.55 * k).toFixed(2) + ')'; cx.lineWidth = 4.5; cx.beginPath(); cx.moveTo(ax, ay); cx.lineTo(ex, ey); cx.stroke();
      cx.strokeStyle = '#ffffff'; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(ax, ay); cx.lineTo(ex, ey); cx.stroke();
      const mx2 = (ax + ex) / 2, my2 = (ay + ey) / 2, ba = c.ang + (c.r2 > .5 ? .6 : -.6), bl = (14 + c.r2 * 20) * g;
      cx.lineWidth = 1; cx.strokeStyle = 'rgba(255,255,255,.7)'; cx.beginPath(); cx.moveTo(mx2, my2); cx.lineTo(mx2 + Math.cos(ba) * bl, my2 + Math.sin(ba) * bl); cx.stroke();
    });
    const hg = cx.createLinearGradient(-54, -BH, -10, -BH * .4); hg.addColorStop(0, 'rgba(255,255,255,.42)'); hg.addColorStop(1, 'rgba(255,255,255,0)');   // moving shine
    const sh = ((age * .8) % 1) * 140 - 30;
    cx.fillStyle = hg; cx.fillRect(-54, -BH, 22, BH);
    cx.fillStyle = 'rgba(255,255,255,.22)'; cx.beginPath(); cx.moveTo(sh - 8, 0); cx.lineTo(sh + 6, 0); cx.lineTo(sh + 6 + 30, -BH); cx.lineTo(sh - 8 + 30, -BH); cx.closePath(); cx.fill();
    cx.restore();
    cx.restore();
  }

  // ---- ice crystals orbiting him while he rises ----
  if(Z.ph === 'rise'){
    const fade = sstep(0, .25, Z.t);
    for(let i = 0; i < 6; i++){
      const ang = age * 1.8 + i * 1.047, rx = 78 + 8 * Math.sin(age * 3 + i), px = Z.shX + Math.cos(ang) * rx, py = Z.shY + Math.sin(ang) * rx * .42 - 4, s = 7 + (i % 3) * 3;
      cx.save(); cx.globalAlpha = .9 * fade; cx.translate(px, py); cx.rotate(ang * 1.5);
      poly([[0, -s * 1.5], [s * .7, 0], [0, s * 1.5], [-s * .7, 0]], 'rgba(205,244,255,.92)', '#4aa3e8', 1.3);
      poly([[0, -s * 1.5], [s * .7, 0], [0, 0]], 'rgba(255,255,255,.5)');
      cx.restore();
    }
  }

  // ---- ice chunks / shards ----
  Z.iceChunks.forEach(c => {
    if(c.life <= 0) return;
    cx.save(); cx.translate(c.x, c.y); cx.rotate(c.rot); cx.globalAlpha = Math.min(1, c.life * 2.5);
    const hw = c.w / 2, hh = c.w * .5, sg = cx.createLinearGradient(-hw, -hh, hw, hh); sg.addColorStop(0, '#f2fcff'); sg.addColorStop(1, '#8fd2f0');
    poly([[-hw, -hh * .5], [hw * .5, -hh], [hw, hh * .3], [hw * .3, hh], [-hw * .7, hh * .6]], sg, '#4a8fd8', 1.4);
    cx.fillStyle = 'rgba(255,255,255,.55)'; cx.beginPath(); cx.arc(-hw * .2, -hh * .2, c.w * .13, 0, 6.283); cx.fill();
    cx.restore();
  });

  // ---- frost cracks in the floor after the impact ----
  if(Z.ph === 'wave' && Z.gCr){
    const al = Math.max(0, 1 - Z.t / 1.6), grow = Math.min(1, Z.t / .18);
    cx.save(); cx.lineCap = 'round';
    Z.gCr.forEach(c => {
      const ex = mx + Math.cos(c.ang) * c.len * grow, ey = gy + Math.sin(c.ang) * c.len * .15 * grow;
      cx.globalAlpha = .55 * al; cx.strokeStyle = '#1f4f86'; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(mx, gy); cx.lineTo(ex, ey); cx.stroke();
      cx.globalAlpha = .9 * al; cx.strokeStyle = '#d8f4ff'; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(mx, gy); cx.lineTo(ex, ey); cx.stroke();
    });
    cx.restore();
  }

  // ---- SHOCKWAVE: a ripple of ice spikes bursting out of the floor + a frozen ring ----
  if(Z.ph === 'wave' && Z.swR > 0){
    const R0 = Z.swR, pu = .5 + .5 * Math.sin(Z.age * 20);
    cx.save();
    // ice spikes: pop up when the front passes, hold, then melt away behind it
    for(let s = -1; s <= 1; s += 2) for(let i = 1; i * 22 <= R0; i++){
      const off = i * 22, age2 = (R0 - off) / spd, rnd = _gsH(i * 3 + (s > 0 ? 1 : 0));
      const h = (26 + rnd * 40) * Math.min(1, age2 / .09) * Math.max(0, 1 - Math.max(0, age2 - .35) / .45) * (1 - .45 * Math.min(1, off / swMax));
      if(h < 1.5) continue;
      const x = mx + s * off, w = 9 + rnd * 8, tip = x + (rnd - .5) * 6;
      poly([[x - w / 2, gy], [tip, gy - h], [x, gy]], '#eafaff', '#3a8fd0', 1);
      poly([[x, gy], [tip, gy - h], [x + w / 2, gy]], '#86c9ee', '#3a8fd0', 1);
    }
    // trailing cold haze
    for(let s = -1; s <= 1; s += 2){
      const ex = mx + s * R0, hg = cx.createLinearGradient(mx, gy, ex, gy);
      hg.addColorStop(0, 'rgba(170,225,255,0)'); hg.addColorStop(.6, 'rgba(170,225,255,.2)'); hg.addColorStop(1, 'rgba(235,252,255,.12)');
      cx.fillStyle = hg; cx.fillRect(Math.min(mx, ex), gy - 10, R0, 18);
    }
    // jagged frozen ripple (3 rings)
    const rings = [{off:0, col:'rgba(235,252,255,.95)', lw:4 + 3 * pu, blur:16, sc:'#9ae6ff'}, {off:12, col:'rgba(120,200,245,.6)', lw:5, blur:8, sc:'#4aa3e8'}, {off:26, col:'rgba(70,140,215,.35)', lw:6, blur:4, sc:'#2f68ae'}];
    rings.forEach((rg, ri) => {
      const r2 = Math.max(0, R0 - rg.off); if(r2 <= 0) return;
      cx.strokeStyle = rg.col; cx.lineWidth = rg.lw; cx.shadowColor = rg.sc; cx.shadowBlur = rg.blur;
      const steps = Math.ceil(r2 * 2 / 4);
      for(let s = -1; s <= 1; s += 2){
        cx.beginPath();
        for(let i = 0; i <= steps; i++){
          const px = mx + s * (i / steps) * r2, jag = (ri === 0 ? Math.sin(i * .9 + Z.age * 22) * 2.5 : Math.sin(i * .6 + Z.age * 15) * 1.5) * (i / steps);
          if(i === 0) cx.moveTo(px, gy + jag); else cx.lineTo(px, gy + jag);
        }
        cx.stroke();
      }
    });
    cx.shadowBlur = 0;
    // glowing leading edge with a 4-point frost star
    for(const s of [-1, 1]){
      const ex = mx + s * R0, rg2 = cx.createRadialGradient(ex, gy, 0, ex, gy, 22 + 8 * pu);
      rg2.addColorStop(0, 'rgba(255,255,255,' + (.9 + .1 * pu).toFixed(2) + ')'); rg2.addColorStop(.4, 'rgba(150,225,255,.7)'); rg2.addColorStop(1, 'rgba(80,170,240,0)');
      cx.fillStyle = rg2; cx.beginPath(); cx.arc(ex, gy, 22 + 8 * pu, 0, 6.283); cx.fill();
      const L = 15 + 6 * pu; cx.strokeStyle = '#ffffff'; cx.lineWidth = 2; cx.lineCap = 'round';
      cx.beginPath(); cx.moveTo(ex - L, gy); cx.lineTo(ex + L, gy); cx.moveTo(ex, gy - L * 1.4); cx.lineTo(ex, gy + L * .4); cx.stroke();
    }
    cx.globalAlpha = .35 + .2 * pu; cx.strokeStyle = 'rgba(190,240,255,.85)'; cx.lineWidth = 3 + 2 * pu; cx.shadowColor = '#9ae6ff'; cx.shadowBlur = 10;
    cx.beginPath(); cx.ellipse(mx, gy, R0, Math.min(R0 * .09, 20), 0, Math.PI, Math.PI * 2); cx.stroke(); cx.shadowBlur = 0;
    cx.restore();
  }

  // ---- frost mist puffs ----
  Z.mist.forEach(m => {
    const al = m.a * (m.life / m.max); if(al < .01) return;
    const mg = cx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);   // soft cloud, not a flat disc
    mg.addColorStop(0, 'rgba(238,251,255,' + (al * .8).toFixed(3) + ')'); mg.addColorStop(1, 'rgba(190,232,255,0)');
    cx.fillStyle = mg; cx.beginPath(); cx.arc(m.x, m.y, m.r, 0, 6.283); cx.fill();
  });

  // ---- white flash when the block bursts / Shicka lands ----
  if(Z.flash > 0){
    const fa = Math.min(.8, Z.flash * 2.6), fy = Z.ph === 'wave' ? gy - 40 : gy - 80, fg = cx.createRadialGradient(mx, fy, 0, mx, fy, 280);
    fg.addColorStop(0, 'rgba(255,255,255,' + fa.toFixed(2) + ')'); fg.addColorStop(1, 'rgba(170,230,255,0)');
    cx.fillStyle = fg; cx.beginPath(); cx.arc(mx, fy, 280, 0, 6.283); cx.fill();
  }

  cx.restore();
}
// tiny box + rrPath helpers used only by drawGiantShicka (avoids polluting canvas state from character art)
function _rrPath(c, x, y, w, h, r){ r = Math.min(r, w/2, h/2); c.beginPath(); c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.arcTo(x+w,y,x+w,y+r,r); c.lineTo(x+w,y+h-r); c.arcTo(x+w,y+h,x+w-r,y+h,r); c.lineTo(x+r,y+h); c.arcTo(x,y+h,x,y+h-r,r); c.lineTo(x,y+r); c.arcTo(x,y,x+r,y,r); c.closePath(); }
function _box(c, x, y, w, h, r, fill, lw){ _rrPath(c,x,y,w,h,r); c.fillStyle=fill; c.fill(); if(lw){ c.lineJoin='round'; c.lineWidth=lw; c.strokeStyle='#2a140a'; c.stroke(); } }
function bearAirStep(f, wasG){
  const P = f.K.passive; if(!P || P.kind !== 'bouncy') return;
  if(f.tb){ f.apex = f.y; return; }                                                // Trampoline Bounce: no passive shockwave while the skill runs
  if(f.atv){ f.apex = f.btY = f.y; return; }                                      // on the quad: no bounce
  if(!(G.gs && G.gs.src === f) && !f.shk && !f.bn && bearTarp(f, P)) return;
  if(f.bn){ f.apex = f.y; return; }                                                // Hop & Bounce: no passive shockwave while it runs
  if(f.shk){ f.apex = f.y; return; }                                                // Super Jump & Shicka Toss: the landing is part of the skill (no shockwave, no bounce)
  if(G.gs && G.gs.src === f){ f.apex = f.y; return; }                               // Giant Shicka ultimate running: ignore Bear's own landing for Bouncy Bear
  if(!f.gr){ f.apex = Math.min(f.apex ?? f.y, f.y); return; }                      // in the air: remember the highest point
  const dist = f.y - (f.apex ?? f.y); f.apex = f.y;
  if(wasG) return;                                                                  // was already standing: not a landing
  if(f.bst){                                                                        // BELLY STOMP lands: the bigger shockwave + bounce, then locked until he jumps again
    const d = f.K.hold; bearWave(f, d, dist); bearBounce(f, d, dist);
    f.tbNoBounce = false; f.bst = null; f.bsLock = true; f.bsLandT = G.t; f.atkCd = Math.max(f.atkCd, .12);
  }else f.tbNoBounce = false;
}
function bearTarp(f, P){
  const prev = f.btY ?? f.y; f.btY = f.y;
  if(f.gr || f.vy <= 0 || f.dead || f.stun > 0 || f.frz > 0 || f.capturedBy != null) return false;
  const e = foesOf(f).find(q => q.hp > 0 && q.capturedBy == null && Math.abs(q.x - f.x) < (f.w + q.w) / 2 + 6 && prev <= q.y - q.h * .45 && f.y >= q.y - q.h - 4);
  if(!e) return false;
  const stomp = !!f.bst, d = stomp ? f.K.hold : P, dist = Math.max(0, f.y - (f.apex ?? f.y));
  const v = Math.min(stomp ? P.stompMax : P.bounceMax, (stomp ? P.stompBounce : P.bounce) + P.bouncePx * dist);
  if(e.inv <= 0) hurt(e, {c:f.c, A:{time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:(stomp ? d.hitDmg : P.dmg) + P.dmgPx * dist, kbx:.1, kby:0, stunx:stomp ? P.stompStun : P.stunx, shake:stomp ? 1 : .4, hitstop:.05, noSlash:true, step:0, hid:++HID}, face:Math.sign(e.x - f.x) || f.face, src:f});
  f.y = e.y - e.h - 2; f.btY = f.apex = f.y; f.gr = false;
  f.vy = -Math.min(v, Math.sqrt(2 * GRAV * Math.max(120, f.y - 20)));   // never above the top of the screen
  if(stomp){ f.bst = null; f.bsLock = true; f.bsLandT = G.t; }          // jump again before the next stomp
  G.pops.push({x:e.x, y:e.y - e.h - 16, txt:stomp ? 'SUPER BOING!' : 'BOING!', life:.7});
  G.shake = Math.max(G.shake, stomp ? .4 : .15);
  return true;
}
function stompGroundBelow(f){ return G.P.some(p => f.x + f.w / 2 > p.x && f.x - f.w / 2 < p.x + p.w && p.y >= f.y - 2); }
function stompStep(f, dt){
  const d = f.K.hold, bad = f.stun > 0 || f.frz > 0 || f.rec > 0 || f.capturedBy != null || f.onsl || f.slaughter || f.rush || f.hk || f.shd || f.uent || f.ls || f.pq || f.cf || f.bn || f.shk || (f.mp && f.mp.ph === 'cast') || f.descent || f.sc || f.atv || f.fakeFall;
  if(f.bst){
    if(bad || f.gr){ f.bst = null; return; }                                        // hit / caught: the dive is over
    const B = f.bst; B.t += dt; f.atk = 0; f.charging = false;
    const A = {time:.3, cd:0, reach:0, hitFrom:0, hitTo:0, dmg:d.hitDmg, kbx:d.hitKbx, kby:d.hitKby, stunx:1, hitstop:.05, noSlash:true, step:0, hid:B.hid || (B.hid = ++HID)};
    foesOf(f).forEach(e => {                                                        // damages enemies during the descent (each one once per dive)
      if(B.hit.includes(e.idx) || e.inv > 0) return;
      if(Math.abs(e.x - f.x) < f.w / 2 + e.w / 2 + 10 && e.y - e.h < f.y - 16 && e.y > f.y - f.h){ B.hit.push(e.idx); hurt(e, {c:f.c, A, face:Math.sign(e.x - f.x) || f.face, src:f}); }
    });
    return;
  }
  if(f.aq && !f.gr && !bad && stompGroundBelow(f)){                  // press ATK in the air = instant dive
    f.bst = {t:0, hit:[], acc:d.acc, vmax:d.vmax}; f.vy = Math.max(f.vy, d.startVy); f.vx *= .4;
    f.aq = false; f.aqB = 0; f.comboT = 0; f.atk = 0; f.charging = false; f.chg = 0;
    G.pops.push({x:f.x, y:f.y - f.h - 8, txt:'BELLY STOMP', life:.5});
  }
}

// Character-aware bot brain. Difficulty changes reaction/aggression; skill decisions read each fighter's own skills.js data.
// ================= BOT NAVIGATION =================
// The bot never knows a map by name. It reads the platform list (G.P) and builds a small graph:
//   nodes = walkable segments (a platform cut by the solid pillars standing on it, or the top of a pillar)
//   edges = jump / fall / drop moves that were SIMULATED with the same numbers stepF uses (jump speeds, gravity, air acceleration, solid walls), for this bot's walking speed.
// think() asks for the first edge of the shortest path to the platform the enemy stands on; navStep() then carries it out every frame (walk to the launch spot, jump / drop / step off, steer in the air).
const NAV_SPD = [2.6, 3.4, 4.4, 5.2, 6.2];   // walking speeds the graph is built for (a bot uses the closest one at or below its own spd)
let NAV = null;
function navNodes(){
  const sol = G.P.filter(p => p.type === 'solid'), nodes = [];
  G.P.forEach(p => {
    if(p.type === 'solid'){ nodes.push({x:p.x, y:p.y, w:p.w, p, lm:0, rm:0}); return; }
    let segs = [{a:p.x, b:p.x + p.w, lm:0, rm:0}];
    sol.forEach(q => {   // a pillar that rises from this platform splits it (the pillar is a wall: nobody walks through it)
      if(!(p.y > q.y + 1 && p.y - 52 < q.y + q.h - 1)) return;
      const out = [];
      segs.forEach(g => {
        if(q.x + q.w <= g.a || q.x >= g.b){ out.push(g); return; }
        if(q.x > g.a) out.push({a:g.a, b:q.x, lm:g.lm, rm:18});
        if(q.x + q.w < g.b) out.push({a:q.x + q.w, b:g.b, lm:18, rm:g.rm});
      });
      segs = out;
    });
    segs.forEach(g => {
      sol.forEach(q => { if(p.y > q.y + 1 && p.y - 52 < q.y + q.h - 1){ if(Math.abs(g.b - q.x) <= 1) g.rm = Math.max(g.rm, 18); if(Math.abs(g.a - (q.x + q.w)) <= 1) g.lm = Math.max(g.lm, 18); } });   // an end that touches a pillar wall is a wall, not an edge
      if(g.b - g.a >= 44) nodes.push({x:g.a, y:p.y, w:g.b - g.a, p, lm:g.lm, rm:g.rm});
    });
  });
  nodes.forEach((n, i) => { n.i = i; n.cx = n.x + n.w / 2; });
  return nodes;
}
function airSteer(dx, vx){   // which key a bot holds in the air to land on x + dx: -1 / 0 / 1 (pushes back early enough not to overshoot; air steering is 1600 px/s^2, coasting only slows 500 px/s^2)
  if(Math.abs(dx) < 6 && Math.abs(vx) < 70) return 0;
  if(vx * dx > 0 && vx * vx / 3200 >= Math.abs(dx) - 4) return -Math.sign(vx);
  return Math.abs(dx) < 6 ? 0 : Math.sign(dx);
}
function navSimJump(nodes, sol, A, x0, ax, tj, v){   // one jump from x0 on A: returns the node it lands on (or null)
  let x = x0, y = A.y, vx = 0, vy = -840, t = 0, dj = false;
  const dt = 1 / 60;
  for(let i = 0; i < 160; i++){
    t += dt;
    if(!dj && tj != null && t >= tj){ vy = -780; dj = true; }
    const dk = airSteer(ax - x, vx); vx = approach(vx, dk * v, (dk ? 1600 : 500) * dt);   // same air control as stepF
    const py = y; vy = Math.min(vy + GRAV * dt, 1200); x += vx * dt; y += vy * dt;
    if(vy >= 0) for(const n of nodes) if(n !== A && x + 15 > n.x && x - 15 < n.x + n.w && py <= n.y + 1 && y >= n.y) return x >= n.x + 6 && x <= n.x + n.w - 6 ? n : null;   // (landing first, then the walls: same order as stepF)
    for(const q of sol){
      if(x + 15 <= q.x || x - 15 >= q.x + q.w || y <= q.y || y - 52 >= q.y + q.h) continue;
      if(vy < 0 && py - 52 >= q.y + q.h - 2){ y = q.y + q.h + 52; vy = 0; continue; }
      x = x < q.x + q.w / 2 ? q.x - 15 : q.x + q.w + 15; vx = 0;
    }
    if(y > H + 120) return null;
  }
  return null;
}
function navSimFall(nodes, sol, A, x0, y0, ax, v, vx0){   // falling from (x0, y0) (stepped off an edge / dropped through): the node it lands on
  let x = x0, y = y0, vx = vx0, vy = 0;
  const dt = 1 / 60;
  for(let i = 0; i < 200; i++){
    const dk = airSteer(ax - x, vx); vx = approach(vx, dk * v, (dk ? 1600 : 500) * dt);
    const py = y; vy = Math.min(vy + GRAV * dt, 1200); x += vx * dt; y += vy * dt;
    if(vy >= 0) for(const n of nodes) if(n !== A && x + 15 > n.x && x - 15 < n.x + n.w && py <= n.y + 1 && y >= n.y) return x >= n.x + 6 && x <= n.x + n.w - 6 ? n : null;
    for(const q of sol){
      if(x + 15 <= q.x || x - 15 >= q.x + q.w || y <= q.y || y - 52 >= q.y + q.h) continue;
      x = x < q.x + q.w / 2 ? q.x - 15 : q.x + q.w + 15; vx = 0;
    }
    if(y > H + 120) return null;
  }
  return null;
}
function navBuild(spd){
  const nodes = navNodes(), sol = G.P.filter(p => p.type === 'solid'), v = spd * 52;
  nodes.forEach(n => { n.e = []; });
  const add = (A, e) => { const old = A.e.find(q => q.to === e.to); if(!old || e.cost < old.cost) A.e = A.e.filter(q => q !== old).concat([e]); };
  const lo = n => n.x + Math.max(10, n.lm), hi = n => n.x + n.w - Math.max(10, n.rm);   // standable range of a node (keeps off pillar walls / edges)
  nodes.forEach(A => nodes.forEach(B => {
    if(A === B) return;
    if(Math.max(0, B.x - (A.x + A.w), A.x - (B.x + B.w)) > 420) return;   // too far sideways for any single move
    // JUMP (higher / same level, or a gap): leave from a few spots on A, aim into B, optionally double jump
    if(B.y < A.y + 40 && A.y - B.y <= 290){
      const aims = [B.cx, B.x + B.w * .3, B.x + B.w * .7].map(q => clampN(q, lo(B), hi(B)));
      const lps = [lo(A), hi(A), A.cx, clampN(B.cx, lo(A), hi(A)), clampN(B.x + 20, lo(A), hi(A)), clampN(B.x + B.w - 20, lo(A), hi(A)), lo(A) + 40, hi(A) - 40, lo(A) + 90, hi(A) - 90].filter(q => q >= lo(A) && q <= hi(A));
      let best = null;
      search: for(const tj of [null, .3, .4, .5]) for(const ax of aims) for(const x0 of lps.slice().sort((a, b) => Math.abs(a - ax) - Math.abs(b - ax))){
        const sg = Math.sign(ax - x0) || 1, x1 = clampN(x0 - sg * 14, lo(A), hi(A));   // robust: it must ALSO work from 14 px farther from the target (a bot never stops on the exact pixel)
        if(navSimJump(nodes, sol, A, x0, ax, tj, v) === B && navSimJump(nodes, sol, A, x1, ax, tj, v) === B){ best = {to:B, kind:'jump', x0, ax, tj, cost:tj == null ? 1 : 1.4}; break search; }
      }
      if(best) add(A, best);
    }
    // FALL: walk off the edge of A (or drop through A) onto a lower node
    if(B.y > A.y + 4){
      for(const side of [-1, 1]){
        const ex = side < 0 ? A.x - 16 : A.x + A.w + 16;
        if((side < 0 && A.lm) || (side > 0 && A.rm)) continue;   // that side is a pillar wall, not an edge
        for(const ax of [B.cx, clampN(B.cx, lo(B), hi(B))]) if(navSimFall(nodes, sol, A, ex, A.y, ax, v, side * v * .6) === B){ add(A, {to:B, kind:'fall', side, ax, cost:1}); break; }
      }
      if(A.p.type !== 'solid'){
        const a = Math.max(lo(A), lo(B)), b = Math.min(hi(A), hi(B));
        if(b - a >= 16){ const x0 = (a + b) / 2; if(navSimFall(nodes, sol, A, x0, A.y + 3, x0, v, 0) === B) add(A, {to:B, kind:'drop', x0, ax:x0, cost:1}); }
      }
    }
  }));
  return {nodes, spd};
}
function getNav(f){   // cached per platform layout + walking speed
  const sig = G.P.map(p => [p.x, p.y, p.w, p.type].join(',')).join(';'), bk = NAV_SPD.filter(q => q <= f.c.spd).pop() || NAV_SPD[0];
  if(!NAV || NAV.sig !== sig || NAV.G !== G){ NAV = {sig, G, by:{}}; }
  return NAV.by[bk] || (NAV.by[bk] = navBuild(bk));
}
function navNodeAt(nav, x, y){   // the node a body standing at (x, y) is on (null = none)
  let best = null, bd = 1e9;
  for(const n of nav.nodes){
    if(Math.abs(n.y - y) > 10 || x < n.x - 4 || x > n.x + n.w + 4) continue;
    const d = Math.abs(x - n.cx); if(d < bd){ bd = d; best = n; }
  }
  return best;
}
function navTargetNode(nav, o){   // where the enemy is, as a node: the one he stands on, or the first one under him
  const n = navNodeAt(nav, o.x, o.y); if(n) return n;
  let best = null;
  for(const q of nav.nodes) if(q.y >= o.y - 4 && o.x > q.x - 10 && o.x < q.x + q.w + 10 && (!best || q.y < best.y)) best = q;
  return best;
}
function navFirstEdge(nav, A, T){   // shortest path A -> T (Dijkstra over a handful of nodes): the first edge to take
  const n = nav.nodes.length, dist = Array(n).fill(1e9), first = Array(n).fill(null), done = Array(n).fill(false);
  dist[A.i] = 0;
  for(let k = 0; k < n; k++){
    let u = -1; for(let i = 0; i < n; i++) if(!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if(u < 0 || dist[u] >= 1e9) break; done[u] = true;
    nav.nodes[u].e.forEach(e => { const nd = dist[u] + e.cost, j = e.to.i; if(nd < dist[j]){ dist[j] = nd; first[j] = u === A.i ? e : first[u]; } });
  }
  return first[T.i];
}
function edgeGuard(f){   // every frame: a bot that is not on a planned move never slides off the end of its platform (think() only decides every ~0.2 s, in between it keeps the last keys)
  if(f.nav || !f.gr || f.stun > 0) return;
  const n = navNodeAt(getNav(f), f.x, f.y); if(!n) return;
  const dir = Math.sign(f.vx) || (f.in.r - f.in.l); if(!dir) return;
  const ahead = f.x + dir * (f.vx * f.vx / 5200 + 10);
  if(ahead < n.x + 4 + n.lm || ahead > n.x + n.w - 4 - n.rm){ if((dir < 0 && f.in.l) || (dir > 0 && f.in.r)) f.in.l = f.in.r = 0; }
}
function navStep(f, dt){   // every frame: carry out the plan think() made
  const N = f.nav; if(!N) return;
  N.t += dt;
  if(f.dead || f.stun > 0 || f.capturedBy != null || f.frz > 0 || f.rootT > 0 || N.t > 4 || !f.cur){ f.nav = null; return; }
  const e = N.e, i = f.in;
  if(N.ph === 0){                                   // walk to the launch spot
    if(!f.gr){ if(e.kind === 'fall'){ N.ph = 1; N.at = 0; } else f.nav = null; return; }   // (a fall plan starts its air phase the moment he leaves the edge)
    if(e.kind === 'fall'){ i.l = e.side < 0 ? 1 : 0; i.r = e.side > 0 ? 1 : 0; return; }   // just keep walking off the edge (the air phase starts when he leaves the ground)
    const A = navNodeAt(getNav(f), f.x, f.y); if(!A || A.i !== N.from){ f.nav = null; return; }
    const dx = e.x0 - f.x, stop = f.vx * f.vx / 6000;
    if(Math.abs(dx) > 5 + stop){ i.l = dx < 0 ? 1 : 0; i.r = dx > 0 ? 1 : 0; }
    else{
      i.l = i.r = 0;
      if(Math.abs(dx) <= 16 && Math.abs(f.vx) < 160){ if(e.kind === 'jump') f.jq = true; else f.dq = true; N.ph = 1; N.at = 0; N.dj = false; }
      else if(Math.abs(f.vx) < 30){ i.l = dx < 0 ? 1 : 0; i.r = dx > 0 ? 1 : 0; }         // stopped short: nudge
    }
    return;
  }
  N.at += dt;                                       // in the air: steer onto the landing spot, double jump on time
  if(f.gr && N.at > .12){ f.nav = null; return; }
  const dk = airSteer(e.ax - f.x, f.vx); i.l = dk < 0 ? 1 : 0; i.r = dk > 0 ? 1 : 0;
  if(e.kind === 'jump' && e.tj != null && !N.dj && N.at >= e.tj && f.jumps > 0){ f.jq = true; N.dj = true; }
}
function think(f, o, dt){
  if(f.aiHoldT && G.t > f.aiHoldT){ f.in.held = false; f.aiHoldT = 0; }   // the bot lets go of a charged Void Orb
  f.aiT -= dt; if(f.aiT > 0) return;
  if(f.ls){ const dx0 = o.x - f.x, dy0 = (o.y - o.h / 2) - (f.y - f.h / 2), dn0 = Math.hypot(dx0, dy0); f.in.l = f.in.r = 0; f.in.aim = dn0 > 20 ? {x:dx0 / dn0, y:dy0 / dn0} : null; f.in.held = false; return; }   // the bot flies straight into the enemy (free flight)   // Lightning Step: the bot just rolls into the enemy
  const L = LV[G.cfg.difficulty] || LV.Normal, i = f.in, nav = getNav(f), here = f.gr ? navNodeAt(nav, f.x, f.y) : null, there = navTargetNode(nav, o);   // here / there = the platform segment I stand on / the one the enemy is on
  f.aiT = L.r * (.7 + Math.random() * .6);
  i.l = i.r = 0;

  // Recover toward the nearest main island before trying to fight (any layout: BRIDGE has two halves).
  const mains = G.P.filter(p => p.main);
  if(!f.gr && mains.length && f.y > mains[0].y + 30){
    f.nav = null;
    let M = mains[0], bd = 1e9; mains.forEach(p => { const d = f.x < p.x ? p.x - f.x : f.x > p.x + p.w ? f.x - p.x - p.w : 0; if(d < bd){ bd = d; M = p; } });
    const tx = clampN(f.x, M.x + 24, M.x + M.w - 24);
    if(tx > f.x + 6) i.r = 1; else if(tx < f.x - 6) i.l = 1;
    if(f.vy > -50 && f.jumps > 0) f.jq = true;
    return;
  }

  const dx = o.x - f.x;
  const dy = (o.y - o.h/2) - (f.y - f.h/2);
  const ax = Math.abs(dx), ay = Math.abs(dy), dir = Math.sign(dx) || f.face;
  if(!f.aegis && !f.snipe && !f.gale) f.face = dir;                           // planted behind the shield: he keeps facing the same way

  if(f.K.hold && f.K.hold.kind === 'aegis'){   // Aegis Stance: plant it when the enemy is a bit away (the setup is slow); hold it while they are in front, let go when they are close, behind or it has been long enough
    const hd = f.K.hold, front = (o.x - f.x) * f.face > 0;
    i.held = f.aegis ? (f.aegis.t < hd.setup + 2.5 && front && ax > 55 && ax < 460) : (f.gr && ax >= 170 && ax < 460 && ay < 90 && Math.random() < .3);
  }
  if(f.K.hold && f.K.hold.kind === 'sniper'){   // Deadeye Sniper: the bot starts an aim when the enemy is at a distance and the sniper is ready (it lets go by itself inside sniperStep)
    if(!f.snipe){
      if(!i.held) i.held = f.snCd <= 0 && f.gr && f.atk <= 0 && !f.snLock && ax >= 220 && ax <= 560 && ay < ax * .8 && Math.random() < (G.cfg.difficulty === 'Hard' ? .5 : .3);
      else if(f.heldT > .8) i.held = false;       // could not start: let go
    }
  }
  if(f.K.hold && f.K.hold.kind === 'gale'){   // Gale Piercer (Alaric): the bot gathers the wind when the enemy is a good way off (it lets go by itself inside galeStep)
    if(!f.gale){
      if(!i.held) i.held = f.glCd <= 0 && f.gr && f.atk <= 0 && !f.glLock && ax >= 180 && ax <= 720 && ay < ax * .9 && Math.random() < (G.cfg.difficulty === 'Hard' ? .5 : .3);
      else if(f.heldT > .8) i.held = false;       // could not start: let go
    }
  }
  if(f.K.hold && f.K.hold.kind === 'vomit'){   // held-key attack (Vile Offering): the bot holds ATK while the enemy is inside the jet's reach, and lets go when they are not (or the bile is nearly spent)
    const hd = f.K.hold;
    if(f.vomit) i.held = f.vomit.ph === 0 || (f.vomit.ph === 1 && f.vomit.ts < hd.spew * .85 && ax < hd.reach * 1.15 && ay < 110);
    else i.held = f.gr && f.atk <= 0 && !f.vmLock && !(f.vmCd > 0) && ax > 50 && ax < hd.reach * .95 && ay < 90 && Math.random() < (G.cfg.difficulty === 'Hard' ? .5 : .3);
  }
  if(f.K.hold && f.K.hold.kind === 'paintbomb'){   // Paint Bomb (Miette): the bot charges while the enemy is inside the blast reach, lets go when it is nearly full or the enemy walks away
    const hd = f.K.hold;
    if(f.pb) i.held = f.pb.ph === 'charge' && f.pb.k < .9 && ax < hd.rMax * 1.15;
    else i.held = f.gr && f.atk <= 0 && !(f.pbCd > 0) && !f.pbLock && ax > 40 && ax < hd.rMax * .85 && ay < 100 && Math.random() < (G.cfg.difficulty === 'Hard' ? .4 : .25);
  }
  if(f.K.hold && f.K.hold.kind === 'ctrlz'){
    if(f.alt) i.held = f.alt.ph === 'charge' && f.alt.t < f.alt.aiT;
    else{   // the bot rewinds when the saved moment was clearly healthier (or when it hurts and the enemy is on top of it)
      const hd = f.K.hold, P = ctrlzPick(f, hd), worth = P && (P.hp - f.hp > f.max * .15 || (f.hp < f.max * .5 && ax < hd.aiRange * .6));
      i.held = !!worth && f.gr && f.atk <= 0 && !(f.altCd > 0) && !f.altLock && !f.rte && ax < hd.aiRange && Math.random() < (G.cfg.difficulty === 'Hard' ? .3 : .15);
    }
  }
  if(f.K.hold && f.K.hold.kind === 'nullslash'){   // Null Slash (Errata): the bot loads the blade when the enemy is in front and inside the reach, and lets go when it is full or the enemy leaves
    const hd = f.K.hold, dist = Math.hypot(ax, ay);   // the cut can go in any direction now, so the bot only needs the enemy inside the reach
    if(f.ov) i.held = f.ov.t < hd.charge * .95 && dist < hd.r1 + 40;
    else i.held = f.gr && f.atk <= 0 && !(f.ovCd > 0) && !f.ovLock && dist > 70 && dist < hd.r1 * .85 && Math.random() < (G.cfg.difficulty === 'Hard' ? .4 : .25);
  }
  if(f.K.hold && f.K.hold.kind === 'packet'){   // Packet Burst (Errata): the bot streams packets while the enemy is at range and in front, then lets go
    if(f.pk) i.held = ax < 470 && f.pk.t < 1.5 && (o.x - f.x) * f.face > -40;
    else i.held = f.gr && f.atk <= 0 && ax > 120 && ax < 430 && ay < 120 && Math.random() < (G.cfg.difficulty === 'Hard' ? .45 : .3);
  }
  if(f.K.hold && f.K.hold.kind === 'ritual'){   // Dread Ritual (Nethros): the bot channels it when the enemy is inside (or near) the aura, and lets go after a while
    const hd = f.K.hold;
    if(f.rit) i.held = false;                                                                      // already active: no need to hold
    else i.held = f.gr && f.atk <= 0 && !(f.ritCd > 0) && !f.ritLock && ax < (hd.summon ? 560 : hd.radius * .85) && ay < 160 && !(hd.summon && f.skeletons && f.skeletons.some(q => q.hp > 0)) && Math.random() < (G.cfg.difficulty === 'Hard' ? .4 : .25);
  }
  if(f.K.hold && f.K.hold.kind === 'furnace'){   // Furnace Blast (Foundry): the bot holds ATK once the heat bar is full and the enemy is close; it does not have to keep holding
    const hd = f.K.hold;
    i.held = !!f.fn || (f.gr && f.atk <= 0 && (f.heat || 0) >= f.K.passive.max - .01 && !(f.fnCd > 0) && !f.fnLock && ax < hd.r * 1.1 && ay < 130);
  }
  if(f.K.hold && f.K.hold.kind === 'bigflap'){   // Big Flap (Vaelion): the bot gathers its wings when the enemy is close (blow them away) or above it (get the height), and lets go after a random charge
    const hd = f.K.hold;
    if(f.bf) i.held = f.bf.t < f.bf.aiT;
    else i.held = f.gr && f.atk <= 0 && !(f.bfCd > 0) && !f.bfLock && ((ax < hd.rMax * .7 && ay < 110) || (dy < -150 && ax < 200)) && Math.random() < (G.cfg.difficulty === 'Hard' ? .12 : .06);
  }
  if(f.K.hold && f.K.hold.kind === 'stomp' && !f.gr && !f.bst && f.vy > -60 && dy > 25 && ax < 110) f.aq = true;   // Belly Stomp (Bear): the bot dives when it is falling and the enemy is below it
  // Estimate a useful fighting distance from this character's actual kit.
  const defs = [...(f.K.skills || []), f.K.ultimate].filter(Boolean);
  const ranged = !f.fc && defs.some(d => d.aim && d.kind !== 'shadowhook' && (d.range || d.speed * (d.life || 0)) > 150);
  const puppeteer = !f.fc && !!f.K.basic.string;   // Pellorin: his PUPPET does the hitting (it runs in `follow + dash` px), so he fights at puppet range and never backs away from it
  const sniperK = f.K.hold && f.K.hold.kind === 'sniper', featherK = !!f.K.basic.feather;   // featherK = Vaelion: a ranged basic attack (feathers)
  const shardUser = !f.fc && !!f.K.basic.fan;   // Errata: her shards only reach ~90 px, so she fights close (her long-range skills are zones, not projectiles)
  const desired = f.fc ? 70 : puppeteer ? 78 : shardUser ? 80 : f.K.basic.chargeShot || sniperK ? 250 : featherK ? 230 : ranged ? 145 : Math.max(48, Math.min(82, (f.K.basic.reach || 46) + 20));
  // SPACING (AI v2): a ranged bot kites in short COMMITTED bursts, then STANDS and shoots for a while (it used to back away on ~70% of every think tick = it never stopped running).
  // It also never backs into an edge: with a cliff behind it, it hops over the enemy instead.
  const awayDir = -dir, hardAI = G.cfg.difficulty === 'Hard';
  let roomBehind = 999;   // px of floor behind it (away from the enemy)
  if(here) roomBehind = awayDir > 0 ? here.x + here.w - here.rm - f.x : f.x - (here.x + here.lm);   // floor left behind me on this segment
  let retreating = false;
  if(f.aiKiteT > G.t){ retreating = ax < desired + 40 && roomBehind > 60 && f.atk <= 0; }   // finish the burst it already committed to
  else if(ax < desired - 28 && ranged && !puppeteer && !shardUser){
    const reloading = f.rl > 0;                                                          // Caliber's empty magazine: nothing to shoot with, so this is the moment to move
    if((G.t >= (f.aiKiteCd || 0) || reloading) && roomBehind > 90 && f.atk <= 0 && Math.random() < (hardAI ? .85 : .5)){
      f.aiKiteT = G.t + .3 + Math.random() * .3;                                          // run for ~.3-.6 s ...
      f.aiKiteCd = f.aiKiteT + (hardAI ? .7 : 1.2);                                       // ... then hold position and shoot for a while
      retreating = true;
    }else if(roomBehind <= 90 && f.gr && ax < desired - 40 && Math.random() < .45){       // cornered: cross over the enemy instead of running off the stage
      f.jq = true; if(dx > 0) i.r = 1; else i.l = 1;
    }
  }
  if(retreating){ if(awayDir > 0) i.r = 1; else i.l = 1; }
  else if(ax > desired + 18 && Math.random() < L.chase){ if(dx > 0) i.r = 1; else i.l = 1; }
  // REACT: the enemy starts a swing right next to it -> hop away (a cooldown stops it from hopping forever)
  if(o.atk > 0 && ax < ((o.A && o.A.reach) || 60) + 70 && ay < 100 && f.gr && f.atk <= 0 && G.t >= (f.aiDodgeCd || 0) && Math.random() < L.dodge){
    f.aiDodgeCd = G.t + 1.1; f.jq = true; i.l = i.r = 0;
    if(roomBehind > 60){ if(awayDir > 0) i.r = 1; else i.l = 1; }
  }

  // Platform navigation: stay safe on this platform; when the enemy is on another one, follow the simulated path to it (navStep carries it out every frame).
  if(f.gr){
    if(!f.nav && here && there && here !== there){
      const e = navFirstEdge(nav, here, there);
      if(e) f.nav = {e, from:here.i, ph:0, t:0, at:0, dj:false};
    }
    if(!f.nav){
      if(here && here === there && dy < -80 && Math.random() < .5) f.jq = true;   // the enemy is in the air right above on this platform: hop up at him
      const move = i.r - i.l;
      if(move){
        const ex = f.x + move * 34;
        if(here ? (ex < here.x + here.lm || ex > here.x + here.w - here.rm) : !G.P.some(p => ex > p.x && ex < p.x + p.w && Math.abs(p.y - f.y) < 6)) i.l = i.r = 0;   // never walks off an edge (or into a pillar) on purpose
      }
    }
  }else if(f.jumps > 0 && dy < -90 && f.vy > 0 && Math.random() < .55) f.jq = true;

  if(o.inv > .08 || f.stun > 0 || f.slaughter || f.capturedBy != null) return;

  // Evaluate each available skill against its intended range and target position.
  let best = null, bestScore = 0;
  const verticalOK = ay < 95;
  for(let slot = 0; slot < 3; slot++){
    const d = slotDef(f, slot);
    if(!d || !SKILLS[d.kind] || (f.fc && (slot > 1 || (f.bl && typeof f.bl === 'object') || f.tn))) continue;   // the beast only has its two skills
    const ready = slot < 2
      ? (f.fc ? !f.fc.used[slot] : !!f.sk[slot] && f.sk[slot].cd.some(c => c <= 0))
      : f.uc <= 0;
    if(!ready) continue;

    const range = d.range || (d.speed && d.life ? d.speed * d.life : 0);
    const reach = d.reach || f.K.basic.reach || 46;
    let score = 0, aimOv = null;
    switch(d.kind){
      case 'syntaxerror': { const aim = codeAim(f, o, d); if(aim && f.gr && ax < d.range && dx * f.face > -20){ score = 70; aimOv = {ax:aim.ux, ay:aim.uy, m:1}; } break; }
      case 'firewall': if(!f.fw && !f.fwq && f.gr && (inc || (ax < 200 && ay < 90 && f.hp < f.max * .7))) score = inc ? 76 : 56; break;
      case 'runtime': if(f.gr && !f.rte && Math.hypot(dx, dy) <= d.finalR * 1.35) score = 84; break;

      case 'onslaught':
        if(CAN.onslaught(f, o, d) && Math.hypot(dx, dy) <= (d.range || 300) * .9) score = 96;
        break;
      case 'shadowhook':
        if(ay < 120 && ax >= 70 && ax <= (d.range || 340) * .92) score = 80;
        break;
      case 'replicate':
        if(f.shadows.length){
          const far = f.hp < f.max * .35, pick = f.shadows.map(q => ({q, dd:Math.hypot(q.x - o.x, q.y - o.y)})).sort((a, b) => far ? b.dd - a.dd : a.dd - b.dd)[0];
          if((far && Math.hypot(dx, dy) < 140) || (!far && ax > 230)){ const mx = pick.q.x - f.x, my = pick.q.y - f.y, mm = Math.hypot(mx, my) || 1; aimOv = {ax:mx / mm, ay:my / mm}; score = 70; }
        }else if(ax < 330) score = 52;
        break;
      case 'singularity': {   // black hole on the enemy's spot; a READY passive makes it more eager (the collapse is a skill hit that can trigger the slam)
        if(ax <= (d.range || 340) && ay < 170 && CAN.singularity(f, o, d, 0, 0, null)){ score = f.fr >= 5 ? 90 : 66; aimOv = {ax:clampN(dx / (d.range || 340), -1, 1), ay:0, m:1}; }
        break; }
      case 'wintergrasp': {   // ground spikes under where the enemy is going to be (a little ahead of them on Normal / Hard: they get a 1 s warning)
        const R = d.range || 420, lead = G.cfg.difficulty === 'Easy' ? 0 : G.cfg.difficulty === 'Hard' ? .45 : .25, tx = clampN(o.x + (o.vx || 0) * lead, 30, W - 30);
        if(f.gr && Math.abs(tx - f.x) <= R && ay < 170 && CAN.wintergrasp(f, o, d, clampN((tx - f.x) / R, -1, 1), 0, 1)){ score = 68; aimOv = {ax:clampN((tx - f.x) / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'crystalcoffin': {   // wall them in when they are close to the spot and not already trapped
        const R = d.range || 420;
        if(f.gr && ax <= R && ay < 140 && !(o.rootT > 0) && CAN.crystalcoffin(f, o, d, clampN(dx / R, -1, 1), 0, 1)){ score = 64; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'iceage':   // a 3 s cast: start it when the enemy is not on top of him (a hit interrupts it)
        if(!f.ice && f.gr && ax > 130 && f.hp > f.max * .25) score = 88;
        break;
      case 'dimimpale': {   // Errata: drop the mirror on the enemy's spot when they are in range
        const R = d.range || 360;
        if(f.gr && ax <= R && ay < 170 && CAN.dimimpale(f, o, d, 0, 0, null)){ score = 74; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'shatteredgravity': {   // Errata: a pull zone on the enemy (not when they are already on top of her)
        const R = d.range || 340;
        if(f.gr && ax >= 50 && ax <= R && ay < 170 && CAN.shatteredgravity(f, o, d, 0, 0, null)){ score = 63; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'rewind':   // Errata: mark a spot when the fight is on and she is not at full health, so the snap back saves her
        if(!f.rw && f.hp < f.max * .8 && ax < 240) score = 72;
        break;
      case 'corruptedsector': {   // Errata: a corrupted patch under the enemy (not when they are already on top of her)
        const R = d.range || 340;
        if(f.gr && ax >= 40 && ax <= R && ay < 170 && CAN.corruptedsector(f, o, d, 0, 0, null)){ score = 66; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'grandentrance': {   // the puppet stomps on the enemy's spot
        const R = d.range || 400;
        if(f.gr && ax <= R && ay < 170 && CAN.grandentrance(f, o, d, 0, 0, null)){ score = 66; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'shadowstep': {   // evade a swing / get away when low; close the gap when far
        const threat = o.atk > 0 && ax < 160, R = d.range || 300;
        if(threat || (f.hp < f.max * .3 && ax < 130)){ aimOv = {ax:-dir, ay:0, m:1}; if(stepDest(f, o, d, -dir, 0, 1)) score = threat ? 76 : 64; }
        else if(ax > 360){ aimOv = {ax:dir, ay:clampN(dy / R, -1, 1), m:1}; if(stepDest(f, o, d, aimOv.ax, aimOv.ay, 1)) score = 46; }
        break; }
      case 'beastleap': {   // the monster jumps on an enemy that is a few jumps away
        const R = d.range || 380;
        if(f.gr && ax >= 110 && ax <= R * .95 && ay < 140 && CAN.beastleap(f, o, d, clampN(dx / R, -1, 1), 0, 1)){ score = 72; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'beasttantrum':   // ... and smashes one that is close
        if(CAN.beasttantrum(f, o, d)) score = 95;
        break;
      case 'finalcurtain':   // the bot unleashes the beast when the enemy is close enough to be mauled
        if(CAN.finalcurtain(f) && ax < 300 && ay < 150) score = 92;
        break;
      case 'caress':
        if(CAN.caress(f, o, d)) score = 97;
        break;
      case 'slaughterhouse':
        if(CAN.slaughterhouse(f, o, d) && Math.hypot(dx, dy) <= d.grab * .9) score = 100;
        break;
      case 'paintquake': {   // Miette: hop onto the enemy's column and smash (the burst is centred on where she lands)
        const R = d.range || 320;
        if(f.gr && ax >= 100 && ax <= R * .95 && ay < 120 && CAN.paintquake(f, o, d, clampN(dx / R, -1, 1), 0, 1)){ score = 60; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'caffeine':   // Miette: run through the enemy while the brush flails (the bot is steered at the enemy by its normal movement)
        if(f.gr && CAN.caffeine(f) && Math.abs(dx) <= 430 && Math.abs(dy) < 150 && Math.abs(dx) >= 60) score = 72;
        break;
      case 'masterpiece':   // Miette: the painting takes a while and any hit stops it, so start it when the enemy is NOT right on her (or is knocked down)
        if(f.gr && CAN.masterpiece(f) && (Math.hypot(dx, dy) > 160 || o.stun > .4) && Math.hypot(dx, dy) <= d.radius * 1.1) score = 86;
        break;
      case 'paintsplash': {   // Miette: fling paint at the enemy from a middle distance (the glob arcs a little, so aim a touch low)
        const ex = o.x - f.x, ey = (o.y - o.h / 2) - (f.y - f.h * .66), hh = Math.hypot(ex, ey) || 1, R = d.range * .9;
        if(hh >= 90 && hh <= R && Math.abs(ey) < 130){ score = 66; aimOv = {ax:Math.sign(ex) * .97, ay:clampN(ey / hh, -.35, .35), m:1}; }
        break; }
      case 'colorsweep':   // Miette: use it when an enemy is inside the circle (more eager when 2+ are close)
        if(f.gr || true){ const near = foesOf(f).filter(e => Math.hypot(e.x - f.x, (e.y - e.h / 2) - (f.y - f.h / 2)) <= d.radius * .85).length; if(near) score = near > 1 ? 78 : 62; }
        break;
      case 'quake':
        if(Math.hypot(dx, dy) <= (d.radius || 0) * .88) score = 84;
        break;
      case 'flurry':   // Titan: use the punch barrage when the enemy is right in front of him
        if(ax <= f.w + (d.reach || 85) * .8 && ay < 60) score = 84;
        break;
      case 'heavensverdict':
        if(CAN.heavensverdict(f, o, d) && Math.hypot(dx, dy) <= d.range * .9) score = 90;
        break;
      case 'atv':
        if(f.gr && verticalOK && ax >= 40 && ax <= d.speed * d.dur * .7) score = 71;
        break;
      case 'sacredcharge':
        if(f.gr && verticalOK && ax >= 90 && ax <= d.speed * d.duration * .6) score = 73;
        break;
      case 'melee':
        if(ax <= reach + 38 && verticalOK) score = 76;
        break;
      case 'hook':
        if(verticalOK && ax >= 72 && ax <= (range || 300) * .92) score = 82;
        else if(verticalOK && ax < 72 && ax <= reach + 24) score = 30;
        break;
      case 'lightningstep':   // chase from a distance (he is untouchable and fast)
        if(ax >= 200 && ax <= 520 && ay < 150) score = 66;
        break;
      case 'skyfall': {   // storm the enemy's spot
        const R = d.range || 380;
        if(ax <= R && ay < 170 && CAN.skyfall(f, o, d, 0, 0, null)){ score = 70; aimOv = {ax:clampN(dx / R, -1, 1), ay:0, m:1}; }
        break; }
      case 'bulletrain': {   // Caliber ultimate: blanket the enemy's area when in range and on ground
        const HW = d.halfW || 140;
        if(f.gr && ax <= (d.range || 480) && ay < 180 && !f.br && CAN.bulletrain(f, o, d, 0, 0, null)){ score = 84; aimOv = {ax:clampN(dx / (d.range || 480), -1, 1), ay:0, m:1}; }
        break; }
      case 'recoilescape':   // Caliber II: use it to escape when the enemy is very close
        if(f.gr && ax < 90 && ay < 80) score = 80;
        break;
      case 'stormofruin':
        if(!f.storm && ax < 560) score = 82;
        break;
      case 'sysoverride':   // Errata: a big arena ultimate, use it when the fight is on
        if(!G.sov && ax < 600) score = 80;
        break;
      case 'goldentempest':   // Vaelion ultimate: when the enemy is in the arena fight
        if(!f.gt && ax < 640) score = 83;
        break;
      case 'natureroot':   // Drudesse II: root the enemy's spot
        if(ax <= d.range && ay < 90){ score = 80; aimOv = {ax:Math.sign(dx) || 1, ay:0, m:ax / d.range}; }
        break;
      case 'sanctuary':   // Drudesse ultimate: when the fight is close or she is hurt
        if(ax < 220 || f.hp < f.max * .5) score = 84;
        break;
      case 'lifeorb':   // Drudesse I: stun from range, aimed at the enemy
        if(ax <= d.speed * d.life * .85 && ay < 220){ score = 76; aimOv = {ax:dx / (Math.hypot(dx, dy) || 1), ay:dy / (Math.hypot(dx, dy) || 1), m:1}; }
        break;
      case 'wingblast':   // Vaelion I: blast the enemy from a middle distance, aimed straight at them (the aim follows where they are, high or low)
        if(ax >= 120 && ax <= (range || 480) * .9 && ay < 260){ score = 76; aimOv = {ax:dx / (Math.hypot(dx, dy) || 1), ay:dy / (Math.hypot(dx, dy) || 1), m:1}; }
        break;
      case 'wingroll': {   // Vaelion II: roll through the enemy at close / middle range, aimed at them (it climbs or dives to reach them)
        const rl = (d.speed || 900) * (d.dur || .36), hh = Math.hypot(dx, dy) || 1;
        if(ax >= 55 && ax <= rl * .8 && ay < 230){ score = ax <= 190 ? 79 : 70;   // close = the roll (the wing blast needs some distance), a bit further = the blast is preferred
          aimOv = {ax:dx / hh, ay:dy / hh, m:1}; }
        break; }
      case 'skipframe': {   // Errata I: skip in through the enemy from a middle distance (or away from him when she is hurt and he is on top of her)
        const ex = o.x - f.x, ey = (o.y - o.h / 2) - (f.y - 30), hh = Math.hypot(ex, ey) || 1;
        if(f.hp < f.max * .35 && hh < 140){ const r = skipDest(f, d, -ex / hh, -.2); if(r && r.dist >= 120){ score = 75; aimOv = {ax:-ex / hh, ay:-.2, m:1}; } }
        else if(hh >= 150 && hh <= d.range){ const r = skipDest(f, d, ex / hh, ey / hh); if(r && r.dist >= 100){ score = 62; aimOv = {ax:ex / hh, ay:ey / hh, m:1}; } }
        break; }
      case 'accessviol': {   // Errata II: shoot it at the enemy from a distance (silences his skills)
        const ex = o.x - f.x, ey = (o.y - o.h / 2) - (f.y - 34), hh = Math.hypot(ex, ey) || 1;
        if(hh >= 120 && hh <= d.speed * d.life * .85 && !(o.sil > 0)){ score = 68; aimOv = {ax:ex / hh, ay:ey / hh, m:1}; }
        break; }
      case 'ricochet': {   // Alaric II: shoot it straight at the enemy from a middle distance
        const ex = o.x - f.x, ey = (o.y - o.h / 2) - (f.y - 34), hh = Math.hypot(ex, ey) || 1, R = d.speed * 1.0;
        if(hh >= 90 && hh <= R * .8 && ay < 200){ score = 66; aimOv = {ax:ex / hh, ay:ey / hh, m:1}; }
        break; }
      case 'elvenbarrage':   // Alaric ultimate: the barrage needs an enemy inside its range
        if(Math.hypot(dx, dy) <= d.range * .9 && f.gr) score = 86;
        break;
      case 'shackle': {   // Alaric I: shoot Verdant Shackles at the enemy from a middle distance
        const ex = o.x - f.x, ey = (o.y - o.h / 2) - (f.y - 34), hh = Math.hypot(ex, ey) || 1, R = d.speed * d.life;
        if(hh >= 110 && hh <= R * .85 && ay < 200){ score = 70; aimOv = {ax:ex / hh, ay:ey / hh, m:1}; }
        break; }
      case 'shockwave':
        if(ax >= 82 && ax <= (range || 280) * .94 && ay < 125) score = 74;
        break;
      case 'lobshot': {   // Explosive Shot: lob it at (where the enemy will be) when they are at a middle distance
        const R = d.range || 520, lead = G.cfg.difficulty === 'Easy' ? 0 : .5, adx = Math.abs(dx + (o.vx || 0) * lead);
        if(f.gr && !f.snipe && adx >= d.minR + 20 && adx <= R * .94 && ay < 150){ score = 68; aimOv = {ax:Math.sign(dx) || f.face, ay:0, m:clampN((adx - d.minR) / (R - d.minR), 0, 1)}; }
        break; }
      case 'lavawave':   // Foundry I: roll the wave along the floor at an enemy in front of him on his level
        if(f.gr && ay < 70 && (o.x - f.x) * f.face > 0 && ax >= 70 && ax <= (d.range || 380) * .85) score = 74;
        break;
      case 'forgearmor':   // Foundry II: armor up when the enemy is near
        if(!f.fa && ax < 260) score = 70;
        break;
      case 'eruption':   // Foundry ultimate: erupt the floor when the enemy is in the arena fight
        if(!f.eru && ax < 560) score = 84;
        break;
      case 'gravebound':   // Nethros I: send the hands along the floor when the enemy is on his level, in front of him, within reach
        if(f.gr && ay < 60 && (o.x - f.x) * f.face > 0 && ax >= 70 && ax <= (d.dist || 0) * .9) score = 76;
        break;
      case 'damned':   // Nethros II: summon skeletons if not active or enemy in medium range
        if(f.gr && (!f.skeletons || !f.skeletons.some(s => s.hp > 0)) && ax < 450) score = 78;
        break;
      case 'fallendescent': {   // Nethros Ultimate: dive onto the enemy (aimed at his column)
        const R = d.range || 460, ex = o.x - f.x, ey = (o.y - o.h / 2) - (f.y - f.h / 2), en = Math.hypot(ex, ey) || 1;
        if(!f.descent && f.gr && en < R * .92){ score = 88; aimOv = {ax:ex / en, ay:ey / en, m:en / R}; }
        break;
      }
      case 'rush':
        if(f.gr && verticalOK && ax >= 105 && ax <= (d.dist || 0) * .88) score = 72;
        break;
      case 'trampoline': {   // Bear II: hop onto the enemy when they are a hop away on about the same height (the aim = their spot)
        const R = d.range || 360, adx = Math.abs(dx);
        if(f.gr && adx >= 60 && adx <= R && Math.abs(dy) < 90){ const sx = Math.sign(dx) || f.face, mm = clampN(adx / R, .1, 1); if(CAN.trampoline(f, o, d, sx, 0, mm)){ score = 70; aimOv = {ax:sx, ay:0, m:mm}; } }
        break; }
      case 'bounce':   // Bear II: hop onto the enemy and bounce on them
        if(f.gr && CAN.bounce(f, o, d) && Math.abs(dx) >= 70 && Math.abs(dy) < 150) score = 68;
        break;
      case 'superjump': {   // Bear II: jump to a spot on his own side of the enemy (further away when the enemy is close), then aim and throw Shicka
        const R = d.range || 460, dE = Math.sign(dx) || f.face, tx = clampN(o.x - dE * (ax < 200 ? 330 : 250), f.x - R, f.x + R), adx = Math.abs(tx - f.x);
        if(f.gr && !f.shk && adx >= 90 && ay < 170){ const sx = Math.sign(tx - f.x) || f.face, mm = clampN(adx / R, .1, 1); if(CAN.superjump ? CAN.superjump(f, o, d, sx, 0, mm) : !!groundAim(f, o, d, sx, 0, mm)){ score = 61; aimOv = {ax:sx, ay:0, m:mm}; } }   // (CAN has no superjump entry, so the old call threw for a Bear bot: same ground check as the other hop skills)
        break; }
      case 'tntcart':   // Herobrine I: roll the cart at an enemy on the same floor, in front of him
        if(f.gr && here && here === there && ax > 110 && ax < 440 && ay < 90 && Math.sign(dx) === f.face) score = 70;
        break;
      case 'reapslash':   // Nethros I: rip the scythe across an enemy that is close
        if(ax <= (d.reach || 90) + 34 && verticalOK) score = 78;
        break;
      case 'spectralscythe':   // (old throw) the scythe at an enemy in range (it comes back)
        if(ax > 120 && ax < 440 && ay < 160) score = 72;
        break;
      case 'soulswarm':   // Nethros II: release the swarm at a nearby enemy
        if(ax < 620) score = 66;
        break;
      case 'creativemode':   // Herobrine II: drop a random prop on a nearby enemy
        if(ax < 650) score = 68;
        break;
      case 'finalcommand':   // Herobrine ultimate: /kill @e (only when no teammate would die for nothing: he uses it when behind or the enemy is close)
        if(f.gr && ax < 520) score = 90;
        break;
      case 'goo':   // Bear I: coat himself when the enemy is within a few steps and he is not coated yet
        if(!f.goo && ax < 320) score = 66;
        break;
      case 'stench':
        if(f.stench) score = (Math.hypot(dx, dy) > d.radius * 1.4 || f.hp < f.max * .3) ? 90 : 0;   // on: turn it off when the enemy is far or he is low on HP
        else if(Math.hypot(dx, dy) <= d.radius * .9 && f.hp > f.max * .5) score = 70;   // off: turn it on when the enemy is close and he is healthy
        break;
      default:
        if(d.radius && Math.hypot(dx, dy) <= d.radius * .8) score = 62;
        else if(range && ax <= range * .85 && ay < 110) score = 58;
        else if(reach && ax <= reach + 28 && verticalOK) score = 54;
        break;
    }

    if(!score) continue;
    if(slot === 2) score += 9;
    if(o.stun > .3) score += 10;   // the enemy is stunned: a good moment for the big / slow skills
    if(f.atk > .08) score *= .55;
    if(score > bestScore){ bestScore = score; best = {slot, d, aimOverride:aimOv}; }
  }

  // Send the decision through the same skill queue used by player controls.
  if(best && f.atk <= .08 && Math.random() < (G.cfg.difficulty === 'Easy' ? .62 : G.cfg.difficulty === 'Hard' ? .96 : .82)){
    const d = best.d, m = Math.hypot(dx, dy) || 1;
    f.skq = best.aimOverride ? {i:best.slot, ...best.aimOverride, drag:true} : d.aim
      ? {i:best.slot, ax:dx/m, ay:dy/m, drag:true}
      : {i:best.slot};
    return;
  }

  if(f.K.basic.fan && ax > 30 && ax < 260 && verticalOK && f.atk <= 0 && f.atkCd <= 0 && !f.in.held && Math.random() < (G.cfg.difficulty === 'Hard' ? .55 : .35)){   // Errata: gather some shards and fire the fan (shotgun up close)
    f.aq = true; f.in.held = true; f.aiHoldT = G.t + .8 + Math.random() * .6; return;   // must outlast Errata's casting time (castTime) or the hold fires nothing
  }
  const bsB = f.K.basic.burst;   // THUNDER BURST: the bot holds ATK when the enemy is close, then lets go for the shockwave
  if(bsB && ax < 120 && verticalOK && f.atk <= 0 && f.atkCd <= 0 && !f.in.held && Math.random() < (G.cfg.difficulty === 'Hard' ? .35 : .2)){
    f.aq = true; f.in.held = true; f.aiHoldT = G.t + .4 + Math.random() * .6; return;
  }
  const cs = f.K.basic.chargeShot;   // VOID ORB: hold ATK to charge from a distance, let go after a random charge time (longer when far)
  if(cs && ax > 130 && ax < 520 && verticalOK && f.atk <= 0 && f.atkCd <= 0 && !f.in.held && Math.random() < (G.cfg.difficulty === 'Hard' ? .8 : .55)){
    f.aq = true; f.in.held = true; f.aiHoldT = G.t + .55 + Math.random() * .6 + (f.fr >= 5 ? .25 : 0); return;
  }
  const basicReach = f.fc ? 112 : puppeteer ? (f.K.basic.string.follow || 46) + 55 : shardUser ? 88 : sniperK ? 300 : featherK ? 380 : (f.K.basic.reach || 46) + 18;   // puppeteer: the puppet's dash reaches ~follow + 80-105 px   // Caliber: his pistols reach far
  if(ax <= basicReach && verticalOK && Math.random() < L.atk) f.aq = true;
}
// ---- MIRRORED VIEW (online): whoever spawned on the right sees the world flipped (draw), so the local fighter is always on the LEFT of their own screen. The simulation never knows:
// worldIn() hands the controller to the game / to net.js already translated back into WORLD directions (screen-left becomes world-right on a flipped view), including every horizontal aim.
function worldIn(){
  if(!(G && G._vm)) return Ctl;                                                    // normal view: the controller as it is
  return {...Ctl, l:Ctl.r, r:Ctl.l, sx:-Ctl.sx, atkV:Ctl.atkV ? {x:-Ctl.atkV.x, y:Ctl.atkV.y} : null, bAim:Ctl.bAim ? {x:-Ctl.bAim.x, y:Ctl.bAim.y} : null,
          aim:Ctl.aim ? {...Ctl.aim, ax:-Ctl.aim.ax} : null, sk:Ctl.sk.map(k => k ? {...k, ax:-k.ax} : null)};
}
const viewAim = () => { const w = worldIn(); return w === Ctl ? Ctl.aim : w.aim; };   // the aim being dragged, as a WORLD direction (the preview line is drawn inside the flipped world, so it points where the finger points)
function aimFromMouse(i, mx, my){   // PC mouse aim: the pointer -> {ax, ay, m, drag} around MY fighter, in SCREEN directions (worldIn() turns them into world directions on a flipped view)
  const f = G.f[G.me]; if(!f || f.dead) return null;
  const r = cv.getBoundingClientRect(), fx = r.left + view.ox + (G._vm ? W - f.x : f.x) * view.s, fy = r.top + view.oy + (f.y - f.h / 2) * view.s;
  const dx = mx - fx, dy = my - fy, n = Math.hypot(dx, dy) || 1, d = slotDef(f, i) || {}, R = d.range || 340;
  let m = clampN(n / view.s / R, 0, 1);                                                      // how far the pointer is (0..1 of the skill's range)
  if(d.kind === 'lobshot' && d.range > d.minR) m = clampN((Math.abs(dx) / view.s - d.minR) / (d.range - d.minR), 0, 1);   // the lob lands at a distance minR..range
  return {ax:dx / n, ay:dy / n, m, drag:n / view.s > 14};
}
function update(dt){
  if(typeof mouseAimTick === 'function') mouseAimTick();
  ctlAimSync();
  const a = G.f[0];
  if(!a.dead){
    const I = worldIn();
    a.in.l = I.l; a.in.r = I.r;
    if(Ctl.jump){ a.jq = true; Ctl.jump = false; }
    if(Ctl.drop){ a.dq = true; Ctl.drop = false; }
    if(Ctl.atk){ a.aq = true; Ctl.atk = false; }
    a.in.held = Ctl.held;
    a.in.aim = I.atkV || (Math.hypot(I.sx, I.sy) > .4 ? {x:I.sx, y:I.sy} : null); a.in.ay = Ctl.dn - Ctl.up;   // aiming a held attack (Deadeye Sniper): drag ATK or the stick, or W / S
    a.in.skAim = I.aim && I.aim.drag && !I.aim.cancel ? {i:I.aim.i, x:I.aim.ax, y:I.aim.ay} : null;
    a.in.bAim = I.bAim; a.in.dragB = !!I.dragBeforeHold;   // aimed basic attack (ranged heroes): the aim + "dragged before the held-key time"
    [0, 1, 2].forEach(i => { if(I.sk[i]){ a.skq = {i, ...I.sk[i]}; Ctl.sk[i] = null; } });   // skill casts from the buttons / keys 1 2 3
  }else{ Ctl.jump = Ctl.drop = Ctl.atk = false; [0, 1, 2].forEach(i => Ctl.sk[i] = null); }    // you are out: your allies keep fighting
  G.f.filter(f => f.remote).forEach(R => {                                                      // online: every guest's inputs come off the network (1v1: one guest, 2v2: up to three)
    const p = Net.take(R.idx); if(!R.dead){ R.in.l = p.l; R.in.r = p.r; R.in.held = p.held; R.in.aim = p.aim; R.in.bAim = p.bAim; R.in.dragB = !!p.dragB; R.in.skAim = p.skAim; R.in.ay = p.ay; if(p.jq) R.jq = true; if(p.dq) R.dq = true; if(p.aq) R.aq = true; if(p.skq) R.skq = p.skq; }
  });
  const live = G.f.filter(f => !f.dead);
  live.forEach(f => { f.cur = foeOf(f); });                                                      // everyone picks the enemy they are fighting
  live.forEach(f => { if(f.idx !== 0 && !f.remote && f.cur && (G.mode === 'ai' || f.team === 0 || f.bot)){ think(f, f.cur, dt); navStep(f, dt); edgeGuard(f); } });   // bots: every fighter but you (sparring: only your allies, the dummies stand still)
  live.forEach(f => { if(f.cur){ const sv = f.scr ? scrApply(f) : null; stepF(f, f.cur, dt); if(sv) scrRestore(f, sv); } });   // scr = System Override: scrambled controls
  stepCrumble(dt); stepHeroEntities(dt);
  stepPuddles(dt); pbpStep(dt); stepVerdicts(dt); stepHands(dt); stepSkeletons(dt); stepIceZones(dt); stepShackles(dt); stepErrata2(dt); stepErrZones(dt); stepSysOv(dt); stepLava(dt);
  giantShickaStep(dt);
  stepFx(dt);
  updateShots(dt); clusterStep(dt);
  G.shake = Math.max(0, G.shake - dt);
}
// ===================== CFX - extra visual effects (G.cfx) =====================
// LOOKS ONLY: nothing here touches damage, hitboxes, cooldowns or balance. Caliber uses it for muzzle flashes, brass casings, the explosion, impact sparks, afterimages and the Bullet Rain reticle.
// Any character (arena.js or art.js) can call: CFX.flash / ring / spark / smoke / casing / beam / drop / fire / star / decal / ghost / screen, and the combos CFX.muzzle / impact / rainHit / blast.
const CFX = (() => {
  const AMB = '#f2b13a', AMBL = '#ffd77a', GW = '#fff3cc', EMB = '#ff7a1a';
  const rnd = (a, b) => a + Math.random() * (b - a);
  const add = o => { const L = G.cfx || (G.cfx = []); if(L.length > 420) L.splice(0, L.length - 420); o.age = 0; L.push(o); return o; };
  const X = {
    rnd,
    flash:(x, y, r, life = .14, col) => add({k:'flash', x, y, r, life, col}),                                                       // col = 'r,g,b' of the mid glow
    ring:(x, y, r0, r1, life = .3, col = AMBL, w = 3, sq = 1) => add({k:'ring', x, y, r0, r1, life, col, w, sq}),                   // r0 > r1 = a ring that closes in; sq < 1 = flat ring on the floor
    spark:(x, y, vx, vy, life = .3, col = AMBL, len = .045, g = 900) => add({k:'spark', x, y, vx, vy, life, col, len, g}),
    smoke:(x, y, vx, vy, r0, r1, life, a = .35, col = '150,140,125') => add({k:'smoke', x, y, vx, vy, r0, r1, life, a, col}),
    casing:(x, y, vx, vy, col) => add({k:'casing', x, y, vx, vy, rot:rnd(0, 6.28), vr:rnd(-22, 22), life:rnd(.7, 1), col, g:1500}),   // bounces once on a platform
    beam:(x, y, x2, y2, life, w, col) => add({k:'beam', x, y, x2, y2, life, w, col}),
    drop:(x, y, x2, y2, life, w, col, tail = 70) => add({k:'drop', x, y, x2, y2, life, w, col, tail}),                              // a streak that FALLS from (x,y) to (x2,y2) in `life` s
    fire:(x, y, r0, r1, life) => add({k:'fire', x, y, r0, r1, life}),
    star:(x, y, r, life = .2, col = GW, n = 4, rot = 0) => add({k:'star', x, y, r, life, col, n, rot}),
    decal:(x, y, rw, life, kind) => add({k:'decal', x, y, rw, life, kind, under:true}),                                            // scorch / bullet hole on the floor (drawn under the fighters)
    ghost:(x, y, face, life = .24, col) => add({k:'ghost', x, y, face, life, col}),                                                // afterimage
    screen:(a, life = .1, col = '255,240,200') => add({k:'screen', a, life, col}),
    muzzle(x, y, dir, big = 0){   // big: 0 pistol, 1 heavy slug / crit, 2 cannon / sniper
      const s = 1 + big * .6;
      X.flash(x, y, 12 * s, .1 + big * .03);
      X.star(x + dir * 4 * s, y, 15 * s, .09 + big * .02, GW, 1, dir > 0 ? 0 : Math.PI);
      for(let i = 0; i < 4 + big * 3; i++) X.spark(x, y, dir * rnd(180, 520) * s, rnd(-170, 130), rnd(.12, .28), i % 3 ? AMBL : GW);
      X.smoke(x, y, dir * rnd(30, 90), rnd(-50, -15), 3 * s, 11 * s, rnd(.35, .6), .28);
      X.casing(x - dir * 4, y - 2, -dir * rnd(60, 190), rnd(-340, -190));
    },
    impact(x, y, dir, big = 0, col){   // a bullet landing: sparks fly back against its direction
      const c1 = col || AMBL;
      X.flash(x, y, 10 + big * 12, .12);
      X.ring(x, y, 3, 16 + big * 22, .22, c1, 2 + big);
      for(let i = 0; i < 6 + big * 8; i++) X.spark(x, y, -dir * rnd(60, 420) * (1 + big * .5) + rnd(-80, 80), rnd(-280, 80), rnd(.16, .34), i % 3 ? c1 : GW);
      X.smoke(x, y, rnd(-30, 30), rnd(-60, -20), 3, 10 + big * 8, rnd(.3, .55), .25);
      if(big) X.star(x, y, 30 + big * 14, .2, GW, 6, rnd(0, 1));
    },
    rainHit(x, gy){   // one Bullet Rain impact on the floor
      X.flash(x, gy - 4, 16, .1); X.ring(x, gy - 1, 3, 26, .26, AMBL, 2, .28);
      for(let i = 0; i < 7; i++) X.spark(x, gy - 2, rnd(-170, 170), -rnd(160, 420), rnd(.2, .38), i % 2 ? AMB : AMBL);
      X.smoke(x, gy - 2, rnd(-25, 25), -rnd(25, 70), 3, 13, rnd(.35, .6), .3, '170,155,130');
      X.decal(x, gy, 7, 2.5, 'hole');
    },
    blast(x, y, R){   // Explosive Shot detonation: flash, fireball, 3 shock rings, sparks, smoke plume, debris, scorch mark
      X.screen(.08, .08);
      X.flash(x, y, R * 2, .16);
      X.fire(x, y, R * .3, R * 1.1, .4);
      X.fire(x, y - R * .25, R * .15, R * .7, .5);
      X.ring(x, y, R * .3, R * 1.5, .36, AMBL, 6);
      X.ring(x, y, R * .2, R * 2.2, .55, EMB, 2);
      X.ring(x, y + 2, R * .4, R * 2.0, .5, '#e8d8b0', 3, .22);
      X.star(x, y, R * .85, .2, GW, 8, Math.random());
      for(let i = 0; i < 22; i++){ const a = rnd(0, 6.283), v = rnd(160, 620); X.spark(x, y, Math.cos(a) * v, Math.sin(a) * v - 120, rnd(.3, .65), [AMBL, GW, EMB][i % 3], .05); }
      for(let i = 0; i < 9; i++) X.smoke(x + rnd(-R * .3, R * .3), y + rnd(-R * .2, R * .2), rnd(-50, 50), -rnd(40, 150), R * .12, R * rnd(.45, .8), rnd(.7, 1.25), .42, i % 2 ? '70,62,56' : '120,108,96');
      for(let i = 0; i < 7; i++) X.casing(x, y, rnd(-340, 340), -rnd(160, 520), i % 2 ? '#3a3330' : '#6d777e');
      const gy = groundAt(x, y - 30); if(gy != null && Math.abs(gy - y) < 14) X.decal(x, gy, R * .9, 2.4, 'scorch');
    }
  };
  return X;
})();
function stepCfx(dt){
  const L = G.cfx; if(!L || !L.length) return;
  for(const q of L){
    q.age += dt;
    if(q.k === 'spark' || q.k === 'casing'){
      q.vy += (q.g ?? 900) * dt; const py = q.y; q.x += q.vx * dt; q.y += q.vy * dt;
      if(q.k === 'casing'){
        q.rot += q.vr * dt;
        if(q.vy > 0){ const p = G.P.find(p => q.x > p.x && q.x < p.x + p.w && py <= p.y && q.y >= p.y); if(p){ q.y = p.y - 1; q.vy *= -.35; q.vx *= .55; q.vr *= .5; if(Math.abs(q.vy) < 50){ q.vy = 0; q.g = 0; q.vx = 0; q.vr = 0; } } }
      }
    }else if(q.k === 'smoke'){ q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 1.8 * dt; q.vy *= 1 - 1.2 * dt; }
  }
  G.cfx = L.filter(q => q.age < q.life);
}
function drawCfx(under){
  const L = G.cfx; if(!L || !L.length) return;
  cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round';
  for(const q of L){
    if(!!q.under !== under) continue;
    const k = Math.min(1, q.age / q.life), a = Math.max(0, 1 - k);
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    switch(q.k){
      case 'flash': {
        const r = q.r * (.7 + .6 * k), mc = q.col || '255,200,90', g = cx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
        g.addColorStop(0, 'rgba(255,250,225,' + a + ')'); g.addColorStop(.4, 'rgba(' + mc + ',' + .6 * a + ')'); g.addColorStop(1, 'rgba(' + mc + ',0)');
        cx.globalCompositeOperation = 'lighter'; cx.fillStyle = g; cx.beginPath(); cx.arc(q.x, q.y, Math.max(.1, r), 0, 7); cx.fill(); break; }
      case 'ring': {
        const e = 1 - (1 - k) * (1 - k), rr = q.r0 + (q.r1 - q.r0) * e;
        cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = a; cx.strokeStyle = q.col; cx.lineWidth = Math.max(.5, q.w * a);
        cx.beginPath(); cx.ellipse(q.x, q.y, Math.max(.1, rr), Math.max(.1, rr * q.sq), 0, 0, 7); cx.stroke(); break; }
      case 'spark':
        cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = a; cx.strokeStyle = q.col; cx.lineWidth = 1 + 1.4 * a;
        cx.beginPath(); cx.moveTo(q.x, q.y); cx.lineTo(q.x - q.vx * q.len, q.y - q.vy * q.len); cx.stroke(); break;
      case 'smoke': {
        const rr = q.r0 + (q.r1 - q.r0) * Math.sqrt(k);
        cx.globalAlpha = q.a * a * Math.min(1, k * 8); cx.fillStyle = 'rgb(' + q.col + ')'; cx.beginPath(); cx.arc(q.x, q.y, Math.max(.1, rr), 0, 7); cx.fill(); break; }
      case 'casing':
        cx.save(); cx.translate(q.x, q.y); cx.rotate(q.rot); cx.globalAlpha = Math.min(1, a * 3);
        cx.fillStyle = q.col || '#c9a24a'; cx.fillRect(-3, -1.3, 6, 2.6); if(!q.col){ cx.fillStyle = '#ffe9a8'; cx.fillRect(-3, -1.3, 6, .9); } cx.restore(); break;
      case 'beam': {
        const g = cx.createLinearGradient(q.x, q.y, q.x2, q.y2);
        g.addColorStop(0, 'rgba(255,243,204,' + a + ')'); g.addColorStop(1, 'rgba(242,177,58,0)');
        cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = g; cx.lineWidth = Math.max(.5, q.w * a);
        cx.beginPath(); cx.moveTo(q.x, q.y); cx.lineTo(q.x2, q.y2); cx.stroke(); break; }
      case 'drop': {
        const hx = q.x + (q.x2 - q.x) * k, hy = q.y + (q.y2 - q.y) * k, dx = q.x2 - q.x, dy = q.y2 - q.y, L2 = Math.hypot(dx, dy) || 1;
        const tl = Math.min(q.tail, k * L2 + 8), tx = hx - dx / L2 * tl, ty = hy - dy / L2 * tl, g = cx.createLinearGradient(hx, hy, tx, ty);
        g.addColorStop(0, 'rgba(255,248,220,.95)'); g.addColorStop(1, 'rgba(255,170,60,0)');
        cx.globalCompositeOperation = 'lighter'; cx.strokeStyle = g; cx.lineWidth = q.w; cx.beginPath(); cx.moveTo(hx, hy); cx.lineTo(tx, ty); cx.stroke();
        cx.fillStyle = 'rgba(255,240,200,.9)'; cx.beginPath(); cx.arc(hx, hy, q.w * .9, 0, 7); cx.fill(); break; }
      case 'fire': {
        const e = 1 - (1 - k) * (1 - k), rr = q.r0 + (q.r1 - q.r0) * e, g = cx.createRadialGradient(q.x, q.y, 0, q.x, q.y, Math.max(.1, rr));
        g.addColorStop(0, 'rgba(255,252,230,' + a + ')'); g.addColorStop(.3, 'rgba(255,205,90,' + .9 * a + ')'); g.addColorStop(.65, 'rgba(255,110,25,' + .6 * a + ')'); g.addColorStop(1, 'rgba(90,30,10,0)');
        cx.globalCompositeOperation = 'lighter'; cx.fillStyle = g; cx.beginPath(); cx.arc(q.x, q.y, Math.max(.1, rr), 0, 7); cx.fill(); break; }
      case 'star': {
        const rr = q.r * (1 - .35 * k), w = rr * .1;
        cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = a; cx.fillStyle = q.col;
        for(let i = 0; i < q.n; i++){
          const an = q.rot + i * 6.2832 / q.n, c = Math.cos(an), s2 = Math.sin(an);
          cx.beginPath(); cx.moveTo(q.x + c * rr, q.y + s2 * rr); cx.lineTo(q.x - s2 * w, q.y + c * w); cx.lineTo(q.x - c * rr * .18, q.y - s2 * rr * .18); cx.lineTo(q.x + s2 * w, q.y - c * w); cx.closePath(); cx.fill();
        }
        break; }
      case 'decal': {
        const fa = k < .6 ? 1 : (1 - k) / .4;
        if(q.kind === 'scorch'){
          cx.globalAlpha = .5 * fa; cx.fillStyle = 'rgb(18,12,9)'; cx.beginPath(); cx.ellipse(q.x, q.y, q.rw, q.rw * .2, 0, 0, 7); cx.fill();
          const hot = Math.max(0, 1 - k * 3.5); if(hot > 0){ cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = .35 * hot; cx.strokeStyle = '#ff8a2a'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(q.x, q.y, q.rw * .8, q.rw * .16, 0, 0, 7); cx.stroke(); }
        }else{
          cx.globalAlpha = .75 * fa; cx.fillStyle = 'rgb(14,10,8)'; cx.beginPath(); cx.ellipse(q.x, q.y, q.rw, q.rw * .3, 0, 0, 7); cx.fill();
          const hot = Math.max(0, 1 - k * 4); if(hot > 0){ cx.globalAlpha = hot; cx.strokeStyle = '#ffb84a'; cx.lineWidth = 1.4; cx.beginPath(); cx.ellipse(q.x, q.y, q.rw, q.rw * .3, 0, 0, 7); cx.stroke(); }
        }
        break; }
      case 'ghost': {
        cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = .3 * a; cx.strokeStyle = q.col || 'rgb(255,190,90)'; cx.fillStyle = cx.strokeStyle;
        const lean = -q.face * 4; cx.lineWidth = 11; cx.beginPath(); cx.moveTo(q.x + lean, q.y - 40); cx.lineTo(q.x, q.y - 18); cx.stroke();
        cx.lineWidth = 4; cx.beginPath(); cx.moveTo(q.x, q.y - 18); cx.lineTo(q.x - 5, q.y); cx.moveTo(q.x, q.y - 18); cx.lineTo(q.x + 5, q.y); cx.stroke();
        cx.beginPath(); cx.arc(q.x + lean * 1.3, q.y - 46, 6.5, 0, 7); cx.fill(); break; }
      case 'screen':
        cx.fillStyle = 'rgba(' + q.col + ',' + q.a * a + ')'; cx.fillRect(-60, -60, W + 120, H + 120); break;
    }
  }
  cx.restore();
}
function drawRainZones(){   // BULLET RAIN: the targeting reticle on the floor + light columns that mark the danger volume. (Where each bullet lands is NOT shown: only the zone.)
  G.f.forEach(f => {
    const C = f.br; if(!C || C.t >= C.total) return;
    const d = C.d, hw = d.halfW || 140, gy = C.gy - 2, x0 = C.x, t = G.t, HH = d.height || 200;
    const lead = d.cast + (d.delay || .5), rain = C.t >= lead, charge = Math.min(1, C.t / lead), pu = .5 + .5 * Math.sin(t * (rain ? 20 : 11));
    const fade = Math.min(1, Math.max(0, (C.total - C.t) / .35)) * (.35 + .65 * charge), ry = hw * .17;
    const hot = rain ? '255,120,40' : '255,176,70';
    cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round';
    [-1, 1].forEach(sd => {   // light columns on both edges
      const g = cx.createLinearGradient(0, gy, 0, gy - HH * 1.15); g.addColorStop(0, 'rgba(' + hot + ',' + .42 * fade + ')'); g.addColorStop(1, 'rgba(' + hot + ',0)');
      cx.fillStyle = g; cx.fillRect(x0 + sd * hw - 1.5, gy - HH * 1.15, 3, HH * 1.15);
    });
    cx.save(); cx.translate(x0, gy); cx.scale(1, ry / hw);   // floor disc (a circle squashed into an ellipse)
    const gd = cx.createRadialGradient(0, 0, hw * .2, 0, 0, hw); gd.addColorStop(0, 'rgba(' + hot + ',0)'); gd.addColorStop(.75, 'rgba(' + hot + ',' + (.1 + .1 * pu) * fade + ')'); gd.addColorStop(1, 'rgba(' + hot + ',' + .38 * fade + ')');
    cx.fillStyle = gd; cx.beginPath(); cx.arc(0, 0, hw, 0, 7); cx.fill(); cx.restore();
    cx.globalAlpha = fade; cx.strokeStyle = 'rgb(' + hot + ')'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(x0, gy, hw, ry, 0, 0, 7); cx.stroke();                          // outer rim
    cx.setLineDash([10, 8]); cx.lineDashOffset = -t * (rain ? 90 : 40); cx.lineWidth = 1.6; cx.strokeStyle = 'rgba(255,230,170,.85)'; cx.beginPath(); cx.ellipse(x0, gy, hw * .8, ry * .8, 0, 0, 7); cx.stroke(); cx.setLineDash([]);   // spinning inner ring
    cx.lineWidth = 2.5; cx.strokeStyle = 'rgb(' + hot + ')';
    [-1, 1].forEach(sd => { const bx = x0 + sd * hw; cx.beginPath(); cx.moveTo(bx, gy - ry * 1.1); cx.lineTo(bx, gy + ry * 1.1); cx.moveTo(bx, gy - ry * 1.1); cx.lineTo(bx - sd * 12, gy - ry * 1.1); cx.moveTo(bx, gy + ry * 1.1); cx.lineTo(bx - sd * 12, gy + ry * 1.1); cx.stroke(); });   // end brackets
    cx.fillStyle = 'rgba(255,236,190,' + (.55 + .35 * pu) + ')';   // falling chevrons (faster once it rains)
    for(let i = 0; i < 6; i++){
      const cxp = x0 - hw + (i + .5) / 6 * 2 * hw, cyp = gy - 16 - ((t * (rain ? 260 : 120) + i * 37) % (HH * .62)), al = Math.max(0, 1 - (gy - cyp) / (HH * .62));
      cx.globalAlpha = fade * al * .8; cx.beginPath(); cx.moveTo(cxp - 6, cyp - 5); cx.lineTo(cxp, cyp + 3); cx.lineTo(cxp + 6, cyp - 5); cx.lineTo(cxp, cyp - 1); cx.closePath(); cx.fill();
    }
    cx.restore();
  });
}
function stepFx(dt){   // purely visual things (particles, damage numbers, rings...). The online guest runs this too, between host snapshots.
  juiceStep(dt);
  paintFxStep(dt);   // Miette: PRIMARY COLORS paint (coats, flying blobs, floor splats)
  stepCfx(dt);
  stepErx(dt);      // Errata Null Edge effects
  FulFx.tick(dt);   // Fulminar lightning particles
  G.parts.forEach(q => { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 900 * dt; });
  G.parts = G.parts.filter(q => q.life > 0);
  G.pops.forEach(q => { q.life -= dt; q.y -= 70 * dt; }); G.pops = G.pops.filter(q => q.life > 0);
  G.rings.forEach(q => q.life -= dt); G.rings = G.rings.filter(q => q.life > 0);
  G.waves.forEach(q => q.life -= dt); G.waves = G.waves.filter(q => q.life > 0);
  stepHfx(dt);   // Paladin holy light
  stepDfx(dt);   // Nethros Fallen Descent (feathers, black blast, smoke)
  if(G.bolts){ G.bolts.forEach(q => q.life -= dt); G.bolts = G.bolts.filter(q => q.life > 0); }
  G.cuts.forEach(q => q.life -= dt); G.cuts = G.cuts.filter(q => q.life > 0);
  G.slaughterFx.forEach(q => q.age += dt); G.slaughterFx = G.slaughterFx.filter(q => q.age < q.life);
  if(G.dch){ G.dch.forEach(q => { q.age += dt; ropeStep(q.R, dt, null, null, ROPE_SEG, 1500, .99); }); G.dch = G.dch.filter(q => q.age < q.life); }   // falling chains
}

function rr(x, y, w, h, r){ cx.beginPath(); if(cx.roundRect) cx.roundRect(x, y, w, h, r); else cx.rect(x, y, w, h); }

function chainLine(x1, y1, x2, y2, sag){   // a chain of links from (x1,y1) to (x2,y2), hanging down by `sag` px in the middle
  const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 7)), ang = Math.atan2(y2 - y1, x2 - x1);
  cx.lineWidth = 2; cx.strokeStyle = '#a4abb5';
  for(let i = 1; i < n; i++){
    const u = i / n, x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u + Math.sin(u * Math.PI) * sag;
    cx.beginPath(); cx.ellipse(x, y, 4.2, 2.2, ang + (i % 2 ? 0 : Math.PI / 2), 0, 7); cx.stroke();
  }
}

// ---- ZERATHIS drawing: ice zones, the Ice Age, the frozen block ----
const iceRnd = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };   // fixed pseudo-random 0..1 per number (same every frame)
function iceSpike(x, y, w, h, lean, fill){   // one jagged ice spike standing on (x, y)
  cx.beginPath(); cx.moveTo(x - w, y); cx.lineTo(x - w * .25 + lean * .4, y - h * .55); cx.lineTo(x + lean, y - h); cx.lineTo(x + w * .3 + lean * .4, y - h * .5); cx.lineTo(x + w, y); cx.closePath();
  cx.fillStyle = fill; cx.fill(); cx.strokeStyle = '#f2fbff'; cx.lineWidth = 1; cx.lineJoin = 'round'; cx.stroke();
  cx.fillStyle = 'rgba(255,255,255,.55)'; cx.beginPath(); cx.moveTo(x - w * .1, y); cx.lineTo(x + lean * .9, y - h * .92); cx.lineTo(x + w * .45, y); cx.closePath(); cx.fill();
}
// ---- ERRATA zones: the glitching mirror shard (Dimensional Impale) and the gravity distortion (Shattered Gravity) ----
function mirrorShard(x, tipY, H, W2, alpha, gl){   // a tall kite-shaped glass shard, tip pointing DOWN at (x, tipY); gl = glitch amount 0..1
  const pts = [[0, 0], [-W2 * .55, -H * .3], [-W2, -H * .72], [-W2 * .25, -H], [W2 * .7, -H * .9], [W2, -H * .45], [W2 * .45, -H * .2]];
  const path = (ox) => { cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(x + q[0] + ox, tipY + q[1]) : cx.moveTo(x + q[0] + ox, tipY + q[1])); cx.closePath(); };
  cx.save(); cx.globalAlpha = alpha;
  if(gl > 0){ const j = Math.sin(G.t * 53) * 3 * gl; cx.globalAlpha = alpha * .5; path(j); cx.fillStyle = 'rgba(80,220,255,.55)'; cx.fill(); path(-j); cx.fillStyle = 'rgba(255,70,200,.5)'; cx.fill(); cx.globalAlpha = alpha; }
  path(0);
  const g = cx.createLinearGradient(x - W2, tipY - H, x + W2, tipY);
  g.addColorStop(0, '#2a1450'); g.addColorStop(.35, '#a77bff'); g.addColorStop(.5, '#f3e8ff'); g.addColorStop(.65, '#6d3bd2'); g.addColorStop(1, '#1b0c33');
  cx.fillStyle = g; cx.fill(); cx.strokeStyle = '#e9d5ff'; cx.lineWidth = 1.6; cx.lineJoin = 'round'; cx.stroke();
  cx.clip(); cx.strokeStyle = 'rgba(255,255,255,.5)'; cx.lineWidth = 1;            // cracks + reflection streaks
  cx.beginPath(); cx.moveTo(x - W2 * .2, tipY - H * .85); cx.lineTo(x + W2 * .05, tipY - H * .55); cx.lineTo(x - W2 * .15, tipY - H * .3); cx.moveTo(x + W2 * .05, tipY - H * .55); cx.lineTo(x + W2 * .5, tipY - H * .6); cx.stroke();
  cx.globalAlpha = alpha * .35; cx.fillStyle = '#fff'; cx.beginPath(); cx.moveTo(x - W2 * .6, tipY - H * .7); cx.lineTo(x - W2 * .3, tipY - H * .75); cx.lineTo(x + W2 * .1, tipY - H * .1); cx.lineTo(x - W2 * .1, tipY - H * .1); cx.closePath(); cx.fill();
  if(gl > 0){ cx.globalAlpha = alpha * .6; for(let i = 0; i < 3; i++){ const yy = tipY - H * (.15 + .27 * ((Math.floor(G.t * 9) + i * 3) % 3 + i * .1)); cx.fillStyle = i % 2 ? 'rgba(80,220,255,.6)' : 'rgba(255,70,200,.55)'; cx.fillRect(x - W2 * 1.2, yy, W2 * 2.4, 2); } }   // glitch scanlines
  cx.restore();
}
function drawErrZones(){
  G.errZ.forEach(z => {
    const d = z.d, t = z.t; cx.save();
    if(z.kind === 'sector'){ sectorDraw(z); cx.restore(); return; }   // Errata II (glitch rework)
    if(z.kind === 'impale'){
      if(!z.up){                                           // SUMMONING: marker on the ground + the shard materializes above and falls
        const k = Math.min(1, t / d.fall), fl = .5 + .5 * Math.sin(t * (14 + 30 * k));
        cx.strokeStyle = 'rgba(192,132,252,' + (.5 + .4 * fl) + ')'; cx.fillStyle = 'rgba(124,58,237,' + (.12 + .2 * k) + ')'; cx.lineWidth = 2; cx.setLineDash([6, 5]);
        cx.beginPath(); cx.ellipse(z.x, z.gy - 2, d.halfW, d.halfW * .28, 0, 0, 7); cx.fill(); cx.stroke(); cx.setLineDash([]);
        const e = k * k, tipY = z.gy - (1 - e) * (d.height + 260);
        mirrorShard(z.x, tipY, d.height, d.halfW * .85, Math.min(1, k * 3), 1 - k * .6);
      }else{                                               // STANDING: embedded in the ground; portal shimmer; blinks in its last 1.5 s
        const life = d.fall + d.duration - t, blink = life < 1.5 ? (Math.sin(t * 24) > 0 ? 1 : .35) : 1, near = z.src && Math.abs(z.src.x - z.x) <= (d.enterR || 70) && Math.abs(z.src.y - z.gy) <= 70;
        cx.globalAlpha = blink; cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(z.x, z.gy, d.halfW * .8, 5, 0, 0, 7); cx.fill();
        mirrorShard(z.x, z.gy + 8, d.height, d.halfW * .85, blink, z.flash > 0 ? 1 : (Math.sin(t * 7) > .85 ? .6 : .12));
        const pu = .5 + .5 * Math.sin(t * 6), my = z.gy - d.height * .45;                // portal shimmer in the glass (brighter when she is close enough to enter)
        cx.globalAlpha = blink * ((near ? .55 : .22) + .15 * pu); cx.fillStyle = '#e9d5ff'; cx.beginPath(); cx.ellipse(z.x, my, d.halfW * .32, d.height * .26, 0, 0, 7); cx.fill();
        if(near){ cx.globalAlpha = blink * .9; cx.strokeStyle = '#f3e8ff'; cx.lineWidth = 1.5; cx.setLineDash([4, 4]); cx.beginPath(); cx.ellipse(z.x, z.gy - 2, (d.enterR || 70) * .6, (d.enterR || 70) * .17, 0, 0, 7); cx.stroke(); cx.setLineDash([]); }
      }
    }else{                                                 // GRAVITY: swirling rings + shards streaming into a dark glitching core
      const form = d.form || .35, fk = Math.min(1, t / form), out = Math.min(1, (form + d.duration - t) / .5), a = Math.max(0, Math.min(fk, out)), R = d.radius * (.4 + .6 * fk), cy = z.cy;
      cx.globalAlpha = a;
      cx.fillStyle = 'rgba(124,58,237,.12)'; cx.beginPath(); cx.ellipse(z.x, z.gy - 2, R, R * .26, 0, 0, 7); cx.fill();       // area on the ground
      const g = cx.createRadialGradient(z.x, cy, 2, z.x, cy, R); g.addColorStop(0, 'rgba(12,6,20,.85)'); g.addColorStop(.35, 'rgba(60,20,110,.35)'); g.addColorStop(1, 'rgba(124,58,237,0)');
      cx.fillStyle = g; cx.beginPath(); cx.arc(z.x, cy, R, 0, 7); cx.fill();
      cx.lineWidth = 1.5;
      for(let i = 0; i < 4; i++){ const rr = R * (1 - ((t * .45 + i / 4) % 1) * .85); cx.strokeStyle = 'rgba(192,132,252,' + (.55 * (1 - rr / R) + .15) + ')'; cx.setLineDash([10, 8]); cx.lineDashOffset = -t * 40 * (i % 2 ? 1 : -1); cx.beginPath(); cx.ellipse(z.x, cy, rr, rr * .62, t * (i % 2 ? .8 : -.8), 0, 7); cx.stroke(); }
      cx.setLineDash([]);
      for(let i = 0; i < 16; i++){ const ph = (t * .55 + i / 16) % 1, rr = R * (1 - ph), an = i * 2.4 + t * 2.2 + ph * 3.2, px = z.x + Math.cos(an) * rr, py = cy + Math.sin(an) * rr * .62;   // shards spiral inward
        cx.save(); cx.translate(px, py); cx.rotate(an + 1.2); cx.globalAlpha = a * (.35 + .65 * ph); cx.fillStyle = i % 3 ? '#a855f7' : '#f3e8ff'; cx.beginPath(); cx.moveTo(-2.5, -5 * (.5 + ph)); cx.lineTo(2.5, -3); cx.lineTo(0, 5 * (.5 + ph)); cx.closePath(); cx.fill(); cx.restore(); }
      cx.globalAlpha = a; const j = Math.sin(t * 47) * 2.2;
      cx.fillStyle = 'rgba(80,220,255,.5)'; cx.beginPath(); cx.arc(z.x + j, cy, 9 * fk, 0, 7); cx.fill(); cx.fillStyle = 'rgba(255,70,200,.45)'; cx.beginPath(); cx.arc(z.x - j, cy, 9 * fk, 0, 7); cx.fill();
      cx.fillStyle = '#0c0614'; cx.strokeStyle = '#c084fc'; cx.lineWidth = 2; cx.beginPath(); cx.arc(z.x, cy, 8 * fk, 0, 7); cx.fill(); cx.stroke();
    }
    cx.restore();
  });
}
function iceMini(x, y, r, rot, al){   // tiny six-armed snowflake (three crossing lines)
  cx.strokeStyle = 'rgba(244,251,255,' + al + ')'; cx.lineWidth = .8; cx.lineCap = 'round'; cx.beginPath();
  for(let i = 0; i < 3; i++){ const a = rot + i * Math.PI / 3; cx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); cx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  cx.stroke();
}
function snowSwirl(x, gy, R, h, n, t, spd, al, seed){   // a column of snow spiralling up (wide at the top, tight at the bottom), every flake a pure function of time
  cx.fillStyle = '#fff';
  for(let i = 0; i < n; i++){
    const ph = (t * spd + i / n + iceRnd(i + seed) * .3) % 1, an = i * 2.399 + t * (2.5 + 5 * (1 - ph)), r = R * (.25 + .75 * ph) * (.7 + .3 * iceRnd(i * 3 + seed)),
      px = x + Math.cos(an) * r, py = gy - ph * h + Math.sin(an) * r * .26, sz = 1.4 + 2.2 * iceRnd(i * 7 + seed);
    cx.globalAlpha = Math.max(0, al * Math.sin(Math.PI * ph) * (.45 + .55 * iceRnd(i * 5 + seed))); cx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
  }
  cx.globalAlpha = 1;
}
function windRings(x, gy, R, h, t, al, n){   // translucent wind rings stacked into a funnel
  cx.lineWidth = 1.4; cx.setLineDash([12, 9]);
  for(let j = 0; j < n; j++){ const ph = (j + ((t * .5) % 1)) / n, rr = R * (.3 + .7 * ph), yy = gy - ph * h; cx.strokeStyle = 'rgba(225,246,255,' + (al * (1 - ph * .6)) + ')'; cx.lineDashOffset = -t * 70 * (j % 2 ? 1 : -1); cx.beginPath(); cx.ellipse(x, yy, rr, rr * .26, 0, 0, 7); cx.stroke(); }
  cx.setLineDash([]);
}
function drawIceZones(){
  G.iceZ.forEach(z => {
    const d = z.d, t = z.t, gy = z.gy;
    cx.save();
    if(z.kind === 'grasp'){
      const HH = d.height * 1.9;
      if(t < d.warn){                       // WARNING: a snow VORTEX gathers over the marked ground, frost creeps over it, cracks spread, crystals sprout, the flicker speeds up
        const k = Math.min(1, t / d.warn), rx = d.halfW * (.35 + .65 * Math.min(1, k * 1.6)), fl = .55 + .45 * Math.sin(t * (10 + 26 * k));
        const g = cx.createRadialGradient(z.x, gy - 2, 2, z.x, gy - 2, rx);
        g.addColorStop(0, 'rgba(232,248,255,' + (.6 * fl) + ')'); g.addColorStop(1, 'rgba(95,180,240,' + (.24 + .2 * k) + ')');
        cx.fillStyle = g; cx.beginPath(); cx.ellipse(z.x, gy - 2, rx, rx * .26, 0, 0, 7); cx.fill();
        cx.strokeStyle = 'rgba(210,242,255,' + (.7 * fl + .2) + ')'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(z.x, gy - 2, d.halfW, d.halfW * .26, 0, 0, 7); cx.stroke();
        cx.lineWidth = 1.2; cx.strokeStyle = 'rgba(240,252,255,.8)';
        for(let i = 0; i < 10; i++){ const a = i / 10 * 6.283 + iceRnd(i + z.hid) * .5, L = rx * (.35 + .6 * k) * (.6 + iceRnd(i * 3 + z.hid) * .5); cx.beginPath(); cx.moveTo(z.x, gy - 2); cx.lineTo(z.x + Math.cos(a) * L * .5 + (iceRnd(i) - .5) * 6, gy - 2 + Math.sin(a) * L * .13); cx.lineTo(z.x + Math.cos(a) * L, gy - 2 + Math.sin(a) * L * .26); cx.stroke(); }
        const n = Math.floor(k * 10);
        for(let i = 0; i < n; i++){ const sx = z.x + (iceRnd(i * 7 + z.hid) * 2 - 1) * d.halfW * .85, sh = 5 + 12 * k * (.5 + iceRnd(i * 5 + z.hid)); iceSpike(sx, gy - 1, 2.6, sh, (iceRnd(i) - .5) * 4, 'rgba(190,232,255,.9)'); }
        windRings(z.x, gy - 2, d.halfW * (.5 + .6 * k), HH * (.4 + .6 * k), t, .5 * k + .15, 5);
        snowSwirl(z.x, gy - 2, d.halfW * (.55 + .5 * k), HH * (.45 + .55 * k), 46, t, .8 + k, .95 * Math.min(1, k * 2), z.hid);
      }else{                                // ERUPTION: three rolling waves of fangs, a white flash, a ground ring and a snow plume; then a SNOWDRIFT stays
        const u = t - d.warn, lg = d.linger || .7, fieldT = d.field || 0, n = 13, mid = (n - 1) / 2;
        if(u < .18){ cx.fillStyle = 'rgba(244,252,255,' + (.65 * (1 - u / .18)) + ')'; cx.beginPath(); cx.ellipse(z.x, gy - 4, d.halfW * (1 + u * 4), d.halfW * (.4 + u * 1.5), 0, 0, 7); cx.fill(); }
        if(u < .45){ const k = u / .45; cx.strokeStyle = 'rgba(232,248,255,' + (.9 * (1 - k)) + ')'; cx.lineWidth = 3 * (1 - k) + 1; cx.beginPath(); cx.ellipse(z.x, gy - 2, d.halfW * (.6 + k * 2.2), d.halfW * (.16 + k * .55), 0, 0, 7); cx.stroke(); }
        if(fieldT && t < d.warn + fieldT){      // the SNOWDRIFT: a pale mound on the ground, wind streaks blowing over it, glints
          const fa = Math.min(1, u / .3) * Math.min(1, (d.warn + fieldT - t) / .7);
          const g = cx.createLinearGradient(0, gy - 24, 0, gy + 3); g.addColorStop(0, 'rgba(244,252,255,' + (.35 * fa) + ')'); g.addColorStop(1, 'rgba(236,250,255,' + (.97 * fa) + ')');
          cx.fillStyle = 'rgba(190,232,255,' + (.16 * fa) + ')'; cx.beginPath(); cx.ellipse(z.x, gy - 2, d.halfW * 1.1, d.halfW * .3, 0, 0, 7); cx.fill();
          cx.fillStyle = g; cx.beginPath(); cx.moveTo(z.x - d.halfW * 1.05, gy + 2);
          for(let i = 0; i <= 12; i++){ const q = i / 12, xx = z.x + (q * 2 - 1) * d.halfW * 1.05; cx.lineTo(xx, gy + 1 - (6 + 17 * Math.sin(Math.PI * q) * (.7 + .3 * iceRnd(i + z.hid))) * fa); }
          cx.lineTo(z.x + d.halfW * 1.05, gy + 2); cx.closePath(); cx.fill();
          cx.lineWidth = 1.2; for(let i = 0; i < 7; i++){ const ph = (t * .9 + iceRnd(i + z.hid)) % 1, xx = z.x - d.halfW + ph * d.halfW * 2.2, yy = gy - 3 - iceRnd(i * 3 + z.hid) * 14; cx.strokeStyle = 'rgba(244,252,255,' + (.7 * fa * Math.sin(Math.PI * ph)) + ')'; cx.beginPath(); cx.moveTo(xx, yy); cx.lineTo(xx - 22, yy + 2); cx.stroke(); }
          cx.fillStyle = '#fff'; for(let i = 0; i < 12; i++){ const ph = (t * .6 + iceRnd(i + 40 + z.hid)) % 1; cx.globalAlpha = fa * Math.sin(Math.PI * ph); cx.fillRect(z.x + (iceRnd(i * 3 + z.hid) * 2 - 1) * d.halfW + ph * 18, gy - 4 - ph * 22, 2, 2); } cx.globalAlpha = 1;
        }
        const spikes = (row, fill, sc, dy) => {
          for(let i = 0; i < n; i++){
            const dn = Math.abs(i - mid) / mid, delay = dn * .15 + (row ? .04 : 0), rise = Math.min(1, Math.max(0, (u - delay) / .09)), fall = Math.max(0, (u - delay - lg + .3) / .3), hk = rise * (1 - fall);
            const sx = z.x + ((i + .5 + (row ? .5 : 0)) / n * 2 - 1) * d.halfW * (row ? .9 : .98), crown = dn < .2 ? 1.45 : 1 - dn * .45;
            const sh = d.height * (.55 + .5 * iceRnd(i * 11 + z.hid + row * 5)) * hk * crown * sc, sw = (5 + 5 * iceRnd(i * 3 + z.hid)) * (dn < .2 ? 1.5 : 1);
            if(sh > 1) iceSpike(sx, gy + 1 + dy, sw, sh, (iceRnd(i * 17 + z.hid) - .5) * 10, fill);
          }
        };
        spikes(1, 'rgba(140,205,250,.94)', .62, -3);                                       // back row (smaller, darker, a bit higher on the screen = depth)
        spikes(0, 'rgba(218,246,255,.97)', 1, 0);                                          // front row
        if(u < 1.1){ cx.fillStyle = '#f4fbff'; for(let i = 0; i < 38; i++){                // SNOW PLUME thrown up by the eruption
          const v0 = 200 + 300 * iceRnd(i + z.hid), xx = z.x + (iceRnd(i * 3 + z.hid) - .5) * d.halfW * 2 + (iceRnd(i * 5 + z.hid) - .5) * u * 190, yy = gy - (v0 * u - 330 * u * u);
          if(yy > gy) continue; cx.globalAlpha = Math.max(0, 1 - u / 1.1) * .9; const sz = 1.6 + 2.6 * iceRnd(i * 7 + z.hid); cx.fillRect(xx, yy, sz, sz); } cx.globalAlpha = 1; }
      }
    }else{
      const R = d.radius, SR = d.stormR || 0;
      if(t < d.form){                       // FORMING: a rune ring on the ground, crystals push up, snow rushes inward
        const k = t / d.form;
        cx.strokeStyle = 'rgba(190,235,255,' + (.35 + .5 * k) + ')'; cx.lineWidth = 2; cx.setLineDash([6, 5]); cx.beginPath(); cx.ellipse(z.x, gy - 2, R, R * .26, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
        cx.strokeStyle = 'rgba(232,248,255,' + (.35 + .45 * k) + ')'; cx.lineWidth = 1.2; cx.beginPath();                      // hexagram rune turning on the ground
        for(let i = 0; i <= 6; i++){ const a = t * 3 + i * Math.PI / 3, px = z.x + Math.cos(a) * R * .85, py = gy - 2 + Math.sin(a) * R * .22; i ? cx.lineTo(px, py) : cx.moveTo(px, py); } cx.stroke();
        for(let i = 0; i < 8; i++){ const sx = z.x + (iceRnd(i * 5 + z.hid) * 2 - 1) * R * .9; iceSpike(sx, gy - 1, 2.2, 4 + 22 * k * (.5 + iceRnd(i + z.hid)), 0, 'rgba(190,232,255,.85)'); }
        snowSwirl(z.x, gy - 2, R * 1.5, 70, 26, t, 1.2, .9 * k, z.hid);
      }
      if(z.formed && !z.shat && SR){        // BLIZZARD: a wide howling storm around the coffins (this is the area that slows enemies)
        const fa = Math.min(1, (t - d.form) / .3) * Math.min(1, (d.form + d.trap - t) / .25 + .35);
        cx.fillStyle = 'rgba(190,232,255,' + (.1 * fa) + ')'; cx.beginPath(); cx.ellipse(z.x, gy - 2, SR, SR * .24, 0, 0, 7); cx.fill();
        cx.strokeStyle = 'rgba(225,246,255,' + (.45 * fa) + ')'; cx.lineWidth = 1.6; cx.setLineDash([14, 10]); cx.lineDashOffset = -t * 60; cx.beginPath(); cx.ellipse(z.x, gy - 2, SR, SR * .24, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
        windRings(z.x, gy - 2, SR, 135, t, .34 * fa, 4);
        snowSwirl(z.x, gy - 2, SR, 150, 80, t, .6, .9 * fa, z.hid + 7);
      }
      (z.pris || []).forEach(p => {         // THE COFFIN: a tall faceted crystal tower with a glowing core around the prisoner; shakes and cracks as it is about to shatter
        const o = p.o; if(z.shat || o.dead || !(o.rootT > 0)) return;
        const life = 1 - o.rootT / d.trap, jit = life > .7 ? Math.sin(G.t * 70) * (life - .7) * 5 : 0, x = o.x + jit, y = o.y, h = o.h + 16, w = 25, fadeIn = Math.min(1, (z.t - d.form) / .15 + .2);
        cx.globalAlpha = Math.min(1, fadeIn);
        const body = () => { cx.beginPath(); cx.moveTo(x - w, y + 2); cx.lineTo(x - w - 4, y - h * .55); cx.lineTo(x - w * .5, y - h); cx.lineTo(x, y - h - 12); cx.lineTo(x + w * .5, y - h); cx.lineTo(x + w + 4, y - h * .55); cx.lineTo(x + w, y + 2); cx.closePath(); };
        const gl = cx.createLinearGradient(x - w, 0, x + w, 0); gl.addColorStop(0, 'rgba(120,200,250,.42)'); gl.addColorStop(.45, 'rgba(235,250,255,.3)'); gl.addColorStop(1, 'rgba(70,150,230,.45)');
        cx.shadowColor = '#9fe4ff'; cx.shadowBlur = 8 + 14 * life;
        body(); cx.fillStyle = gl; cx.fill(); cx.strokeStyle = 'rgba(240,252,255,.97)'; cx.lineWidth = 2.2; cx.lineJoin = 'round'; cx.stroke(); cx.shadowBlur = 0;
        cx.strokeStyle = 'rgba(255,255,255,.6)'; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(x - w * .45, y - h * .1); cx.lineTo(x - w * .3, y - h * .9); cx.moveTo(x + w * .25, y - h * .15); cx.lineTo(x + w * .4, y - h * .8); cx.moveTo(x, y - h - 12); cx.lineTo(x, y); cx.stroke();   // facet lines
        cx.fillStyle = 'rgba(255,255,255,' + (.1 + .3 * life * (.6 + .4 * Math.sin(G.t * (10 + 30 * life)))) + ')'; body(); cx.fill();                                              // the core glows brighter as it nears shattering
        const cr = Math.floor(life * 8); cx.strokeStyle = 'rgba(255,255,255,.95)'; cx.lineWidth = 1.1;
        for(let i = 0; i < cr; i++){ const cy0 = y - h * (.12 + iceRnd(i * 3 + 1) * .76); cx.beginPath(); cx.moveTo(x - w + iceRnd(i) * w * 2, cy0); cx.lineTo(x - w + iceRnd(i + 9) * w * 2, cy0 - 8 - iceRnd(i + 4) * 12); cx.lineTo(x - w + iceRnd(i + 17) * w * 2, cy0 - 18 - iceRnd(i + 6) * 10); cx.stroke(); }   // cracks
        for(let i = 0; i < 5; i++) iceSpike(x - w + 6 + i * (w * 2 - 12) / 4, y + 1, 4, 14 + iceRnd(i + z.hid) * 14, (i - 2) * 2, 'rgba(190,232,255,.96)');   // fangs at the foot
        cx.fillStyle = 'rgba(226,246,255,.45)'; cx.beginPath(); cx.ellipse(x, y, w + 12, 4.5, 0, 0, 7); cx.fill();                                                                   // frost mist at the base
        for(let i = 0; i < 6; i++){ const a = G.t * 3 + i * 1.047, rr = w + 8; iceMini(x + Math.cos(a) * rr, y - h * (.2 + .6 * ((i * .37 + G.t * .4) % 1)) , 2.8, G.t * 2 + i, .9); }   // snowflakes orbiting the tower
        cx.globalAlpha = 1;
      });
      if(z.shat){                            // SHATTER: a snow burst + shock ring where every coffin broke
        const u = z.t - z.shatT;
        if(u < .5) (z.pris || []).forEach(p => { const o = p.o, k = u / .5; if(o.dead && u > .2) return;
          cx.strokeStyle = 'rgba(240,252,255,' + (.8 * (1 - k)) + ')'; cx.lineWidth = 3 * (1 - k) + 1; cx.beginPath(); cx.ellipse(o.x, o.y - o.h / 2, d.shardR * (.3 + k * 1.1), d.shardR * (.3 + k * 1.1) * .8, 0, 0, 7); cx.stroke();
          cx.fillStyle = 'rgba(244,252,255,' + (.5 * (1 - k)) + ')'; cx.beginPath(); cx.arc(o.x, o.y - o.h / 2, 10 + k * 40, 0, 7); cx.fill(); });
      }
    }
    cx.restore();
  });
}
// the Ice Age: BACK layer = tint + aurora + the GOD OF SNOW + frost on the platforms (under the fighters), FRONT layer = blizzard + frozen frame + frost on the enemies (over them)
const iceK = f => { const I = f.ice; if(!I) return 0; const d = I.d; return I.ph === 'cast' ? Math.min(.45, I.t / d.cast * .45) : I.ph === 'on' ? Math.min(1, .45 + I.t / .6) : Math.max(0, 1 - I.t / (d.fade || .8)); };
function iceAgeInfo(){ let k = 0, best = null; G.f.forEach(f => { const kk = iceK(f); if(kk > k){ k = kk; best = f; } }); return {k, f:best}; }
function iceAgeK(){ return iceAgeInfo().k; }
function godLook(f){   // how visible the Snow God is (a), how bright his eyes are (eye) and the awakening flash (flare)
  const I = f && f.ice; if(!I) return {a:0, eye:0, flare:0}; const d = I.d;
  if(I.ph === 'cast'){ const c = Math.max(0, I.t / d.cast - .3) / .7; return {a:.42 * c * c, eye:.25 + .5 * c, flare:0}; }
  if(I.ph === 'on') return {a:.42 + .58 * Math.min(1, I.t / .9), eye:1, flare:Math.max(0, 1 - I.t / .9)};
  const q = Math.max(0, 1 - I.t / (d.fade || .8)); return {a:q, eye:q, flare:0};
}
// THE GOD OF SNOW (redesign): not a glowing cartoon with a halo and a crown, but a glacier that stands up. A colossal hooded giant built from faceted ice planes (each plane is lit by one cold light from the upper left),
// a deep empty hood with only two white slit eyes, a huge mantle that reaches past the screen edges, and wind tearing snow off its shoulders. No rune ring, no antlers, no beard, no stick arms.
function godCrystal(P, ox, oy, col, a, sd, inner){   // fan of crystal facets around (ox, oy): outer ring P (absolute points), an irregular inner ring, every triangle shaded by where it faces
  const n = P.length, I = P.map((p, i) => { const k = inner * (.8 + .4 * iceRnd(sd + i * 1.7)); return [ox + (p[0] - ox) * k, oy + (p[1] - oy) * k]; }), LA = -2.35;
  const tri = (p, q, r, h) => {
    const mx = (p[0] + q[0] + r[0]) / 3 - ox, my = (p[1] + q[1] + r[1]) / 3 - oy, lit = .5 + .5 * Math.cos(Math.atan2(my, mx) - LA), k = Math.max(0, Math.min(1, lit * .72 + h * .28));
    cx.fillStyle = 'rgba(' + Math.round(col[0] + (232 - col[0]) * k) + ',' + Math.round(col[1] + (246 - col[1]) * k) + ',' + Math.round(col[2] + (255 - col[2]) * k) + ',' + (a * (.5 + .5 * k)) + ')';
    cx.beginPath(); cx.moveTo(p[0], p[1]); cx.lineTo(q[0], q[1]); cx.lineTo(r[0], r[1]); cx.closePath(); cx.fill();
  };
  for(let i = 0; i < n; i++){
    const j = (i + 1) % n, h = iceRnd(sd + i * 3.3);
    tri(P[i], P[j], I[i], h); tri(P[j], I[j], I[i], 1 - h); tri([ox, oy], I[i], I[j], iceRnd(sd + i * 5.1));
  }
  cx.strokeStyle = 'rgba(236,248,255,' + (a * .14) + ')'; cx.lineWidth = 1; cx.lineJoin = 'round';
  cx.beginPath(); for(let i = 0; i < n; i++){ cx.moveTo(P[i][0], P[i][1]); cx.lineTo(I[i][0], I[i][1]); cx.lineTo(ox, oy); } cx.stroke();
}
function drawSnowGod(gl){
  const a = Math.min(1, gl.a); if(a <= .01) return;
  const t = G.t, u = H / 495 * .86, X = W / 2, br = Math.sin(t * .9) * 2.4 * u, hy = H * .3 + br, yb = (H + 40 - hy) / u;
  const pt = (x, y) => [X + x * u, hy + y * u];
  cx.save();
  // one cold light behind the head, just enough to separate the giant from a bright sky (no ring, no halo shape)
  cx.globalCompositeOperation = 'lighter';
  let g = cx.createRadialGradient(X, hy - 10 * u, 20 * u, X, hy - 10 * u, 300 * u); g.addColorStop(0, 'rgba(170,215,255,' + (.2 * a) + ')'); g.addColorStop(1, 'rgba(120,180,240,0)');
  cx.fillStyle = g; cx.beginPath(); cx.arc(X, hy - 10 * u, 300 * u, 0, 7); cx.fill();
  cx.globalCompositeOperation = 'source-over';
  // MANTLE: broad shoulders, the cloak falls past the bottom of the screen. Two layers: a darker, wider one behind, then the lit one.
  const back = [[-62,70],[-150,52],[-260,84],[-360,150],[-430,260],[-470,yb],[470,yb],[430,260],[360,150],[260,84],[150,52],[62,70]].map(q => pt(q[0], q[1] + Math.sin(t * .6 + q[0]) * 1.5));
  godCrystal(back, X, hy + 190 * u, [24, 44, 86], a * .5, 11, .62);
  const mant = [[-60,76],[-120,70],[-196,90],[-270,134],[-326,206],[-352,320],[-372,yb],[372,yb],[352,320],[326,206],[270,134],[196,90],[120,70],[60,76]].map(q => pt(q[0], q[1]));
  godCrystal(mant, X, hy + 170 * u, [52, 92, 150], a * .72, 41, .55);
  cx.strokeStyle = 'rgba(240,250,255,' + (.5 * a) + ')'; cx.lineWidth = 1.6 * u; cx.lineJoin = 'round';                       // the lit shoulder ridge
  cx.beginPath(); mant.slice(0, 8).forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke();
  cx.beginPath(); mant.slice(5).concat([mant[0]]).slice(0, 1); cx.stroke();
  g = cx.createRadialGradient(X, hy + 96 * u, 10 * u, X, hy + 96 * u, 130 * u); g.addColorStop(0, 'rgba(6,14,34,' + (.6 * a) + ')'); g.addColorStop(1, 'rgba(6,14,34,0)');   // the hood throws a shadow on the mantle
  cx.fillStyle = g; cx.beginPath(); cx.ellipse(X, hy + 96 * u, 130 * u, 70 * u, 0, 0, 7); cx.fill();
  // HOOD: a tall pointed hood, deep and empty
  const hood = [[0,-150],[26,-116],[54,-80],[68,-34],[72,14],[64,58],[46,92],[-46,92],[-64,58],[-72,14],[-68,-34],[-54,-80],[-26,-116]].map(q => pt(q[0], q[1]));
  godCrystal(hood, X, hy - 6 * u, [70, 112, 170], a * .85, 77, .6);
  cx.strokeStyle = 'rgba(240,250,255,' + (.55 * a) + ')'; cx.lineWidth = 1.5 * u; cx.beginPath(); hood.concat([hood[0]]).forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke();
  const face = [[0,-100],[24,-72],[38,-30],[41,26],[31,72],[-31,72],[-41,26],[-38,-30],[-24,-72]].map(q => pt(q[0], q[1]));       // the void under the hood
  cx.fillStyle = 'rgba(3,9,22,' + (.94 * a) + ')'; cx.beginPath(); face.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.closePath(); cx.fill();
  cx.strokeStyle = 'rgba(190,225,250,' + (.3 * a) + ')'; cx.lineWidth = 1 * u; cx.stroke();
  // WIND: the storm tears snow off the shoulders and hood, always the same way (down and to the left, like the sleet)
  cx.lineCap = 'round';
  for(let i = 0; i < 56; i++){
    const k = (t * (.16 + .16 * iceRnd(i)) + iceRnd(i + 9)) % 1, x0 = (iceRnd(i * 3 + 1) - .5) * 700 * u, ridge = Math.abs(x0) < 70 * u ? -130 * u + Math.abs(x0) * 1.6 : 70 * u + Math.min(1, (Math.abs(x0) - 70 * u) / (260 * u)) * 100 * u;
    const sx = X + x0 - k * 300 * u * (.6 + iceRnd(i + 4)), sy = hy + ridge + k * 120 * u * (.6 + iceRnd(i + 6)) - 12 * u, L = (14 + 30 * iceRnd(i + 2)) * u;
    cx.strokeStyle = 'rgba(244,252,255,' + (a * .55 * Math.sin(k * 3.14159)) + ')'; cx.lineWidth = (.8 + 1.4 * iceRnd(i + 7)) * u; cx.beginPath(); cx.moveTo(sx, sy); cx.lineTo(sx - L * .86, sy + L * .5); cx.stroke();
  }
  // EYES: two white slits. The flare is the awakening: a long cold streak across the whole arena
  const e = gl.eye, fl = .85 + .15 * Math.sin(t * 17);
  cx.globalCompositeOperation = 'lighter';
  const sl = (90 + 220 * e + 340 * gl.flare) * u; g = cx.createLinearGradient(X - sl, 0, X + sl, 0); g.addColorStop(0, 'rgba(150,230,255,0)'); g.addColorStop(.5, 'rgba(235,252,255,' + (.5 * e * fl) + ')'); g.addColorStop(1, 'rgba(150,230,255,0)');
  cx.fillStyle = g; cx.fillRect(X - sl, hy - 9 * u - 1.4 * u, sl * 2, 2.8 * u);
  for(let sd = -1; sd <= 1; sd += 2){
    const ex = X + sd * 21 * u, ey = hy - 6 * u, er = (10 + 16 * e + 44 * gl.flare) * u;
    g = cx.createRadialGradient(ex, ey, 1, ex, ey, er); g.addColorStop(0, 'rgba(255,255,255,' + (Math.min(1, e + .1) * .7) + ')'); g.addColorStop(.35, 'rgba(140,235,255,' + (.35 * e * fl) + ')'); g.addColorStop(1, 'rgba(60,200,255,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(ex, ey, er, 0, 7); cx.fill();
  }
  cx.globalCompositeOperation = 'source-over';
  for(let sd = -1; sd <= 1; sd += 2){
    const p = [[sd * 38, 1], [sd * 9, -10], [sd * 6, -4], [sd * 32, 5]].map(q => pt(q[0], q[1] - 6));    // a narrow slanted slit, stern
    cx.fillStyle = 'rgba(255,255,255,' + Math.min(1, .25 + e) + ')'; cx.beginPath(); p.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.closePath(); cx.fill();
  }
  cx.restore();
}
function stormBolt(t){   // THUNDERSTORM: one lightning strike every ~1.15 s slot (about 3 in 4 slots), fully deterministic from time. Returns {slot, vis 0..1} while a bolt is lit, else null.
  const SL = 1.15, slot = Math.floor(t / SL), u = t - slot * SL - iceRnd(slot * 5.7) * .6;
  if(iceRnd(slot * 3.1) > .75 || u < 0 || u > .34) return null;
  return {slot, vis:u < .06 ? 1 : u < .11 ? .15 : u < .18 ? .95 : Math.max(0, 1 - (u - .18) / .16)};   // double flicker, then it fades
}
function drawBolt(b){
  const sl = b.slot, x0 = W * (.1 + .8 * iceRnd(sl * 7.3)), yEnd = H * (.55 + .45 * iceRnd(sl * 2.9)), n = 11, pts = [[x0, -10]];
  for(let i = 1; i <= n; i++) pts.push([pts[i - 1][0] + (iceRnd(sl * 17 + i) - .5) * 80, yEnd * i / n]);
  const path = (arr) => { cx.beginPath(); arr.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); };
  const branches = [4, 7].map((bi, k) => { const o = [pts[bi]]; for(let i = 1; i <= 4; i++) o.push([o[i - 1][0] + (k ? -1 : 1) * (14 + 26 * iceRnd(sl * 11 + bi + i)), o[i - 1][1] + 26 + 22 * iceRnd(sl * 13 + bi + i)]); return o; });
  cx.save(); cx.globalCompositeOperation = 'lighter'; cx.lineJoin = 'round'; cx.lineCap = 'round';
  [[11, .22, '120,190,255'], [5, .6, '190,225,255'], [2, 1, '255,255,255']].forEach(([w, al, col]) => {
    cx.strokeStyle = 'rgba(' + col + ',' + (al * b.vis) + ')'; cx.lineWidth = w; path(pts); cx.stroke(); branches.forEach(br => { cx.lineWidth = w * .55; path(br); cx.stroke(); });
  });
  const g = cx.createRadialGradient(pts[n][0], yEnd, 2, pts[n][0], yEnd, 70); g.addColorStop(0, 'rgba(210,235,255,' + (.7 * b.vis) + ')'); g.addColorStop(1, 'rgba(120,190,255,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(pts[n][0], yEnd, 70, 0, 7); cx.fill();   // flash where it strikes
  cx.restore();
}
function drawIceStormClouds(k, lit){   // a low, heavy, rolling storm ceiling; it lights up from inside when lightning strikes
  const t = G.t, hh = H * .4;
  const cg = cx.createLinearGradient(0, 0, 0, hh); cg.addColorStop(0, 'rgba(12,18,38,' + (.92 * k) + ')'); cg.addColorStop(1, 'rgba(30,46,78,0)'); cx.fillStyle = cg; cx.fillRect(-300, -300, W + 600, hh + 300);
  for(let i = 0; i < 16; i++){
    const x = ((iceRnd(i) * (W + 400) + t * (16 + 14 * iceRnd(i + 3))) % (W + 400)) - 200, y = H * (.0 + .15 * iceRnd(i + 9)), rx = 120 + 120 * iceRnd(i + 5), ry = 40 + 36 * iceRnd(i + 7);
    const gg = cx.createRadialGradient(x, y, 4, x, y, rx); gg.addColorStop(0, 'rgba(' + (48 + Math.round(110 * lit)) + ',' + (66 + Math.round(120 * lit)) + ',' + (104 + Math.round(110 * lit)) + ',' + (.7 * k) + ')'); gg.addColorStop(1, 'rgba(30,46,78,0)');
    cx.fillStyle = gg; cx.beginPath(); cx.ellipse(x, y, rx, ry, 0, 0, 7); cx.fill();
  }
}
function drawIceAgeBack(){
  const {k, f} = iceAgeInfo(); if(k <= 0) return;
  const t = G.t, bolt = stormBolt(t), lit = bolt ? bolt.vis : 0; cx.save();
  let g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(14,26,60,' + (.62 * k) + ')'); g.addColorStop(.55, 'rgba(50,85,140,' + (.34 * k) + ')'); g.addColorStop(1, 'rgba(210,230,250,' + (.2 * k) + ')');
  cx.fillStyle = g; cx.fillRect(-300, -300, W + 600, H + 600);
  drawIceStormClouds(k, lit);
  drawSnowGod(godLook(f));
  if(bolt && k > .5) drawBolt(bolt);
  G.P.forEach((p, pi) => {                                                          // frost crust + icicles on every platform (the freeze spreads out from him)
    const kp = f ? Math.max(0, Math.min(1, k * 1.7 - Math.abs(p.x + p.w / 2 - f.x) / W * .9)) : k; if(kp <= 0) return;
    cx.fillStyle = 'rgba(232,248,255,' + (.9 * kp) + ')'; cx.fillRect(p.x, p.y - 3 * kp, p.w, 4 + 2 * kp);
    const n = Math.floor(p.w / 14);
    for(let i = 0; i < n; i++){ const ix = p.x + 7 + i * 14 + (iceRnd(i + pi * 31) - .5) * 5, ih = (8 + 22 * iceRnd(i * 3 + pi * 13)) * kp; iceSpike(ix, p.y + p.h + 1, 2.6, -ih, 0, 'rgba(190,232,255,' + (.85 * kp) + ')'); }
    for(let i = 0; i < 6; i++) iceSpike(p.x + iceRnd(i + pi * 9) * p.w, p.y - 1, 3, 11 * kp * (.6 + iceRnd(i * 7 + pi)), (iceRnd(i) - .5) * 3, 'rgba(210,242,255,' + (.9 * kp) + ')');
    cx.fillStyle = 'rgba(244,252,255,' + (.55 * kp) + ')'; cx.beginPath(); cx.moveTo(p.x, p.y - 2); for(let i = 0; i <= 10; i++){ const q = i / 10; cx.lineTo(p.x + q * p.w, p.y - 2 - (2 + 5 * iceRnd(i + pi * 5)) * kp); } cx.lineTo(p.x + p.w, p.y - 1); cx.closePath(); cx.fill();   // snow drifts on top
  });
  cx.restore();
}
// ---- ICE FRAME on the WHOLE browser window: its own fixed overlay canvas (the game canvas is only the arena box, so it cannot reach the screen edges) ----
let iceFrameCv = null;
function hideIceFrame(){ if(iceFrameCv) iceFrameCv.style.display = 'none'; }
function drawIceScreenFrame(k){
  if(!iceFrameCv){ iceFrameCv = document.createElement('canvas'); iceFrameCv.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:30'; document.body.appendChild(iceFrameCv); }
  const d = Math.min(window.devicePixelRatio || 1, 1.5), SW = window.innerWidth, SH = window.innerHeight;
  if(iceFrameCv.width !== Math.round(SW * d) || iceFrameCv.height !== Math.round(SH * d)){ iceFrameCv.width = Math.round(SW * d); iceFrameCv.height = Math.round(SH * d); }
  iceFrameCv.style.display = 'block';
  const c = iceFrameCv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, SW, SH);
  const spike = (x, y, w, h, lean, fill) => {
    c.beginPath(); c.moveTo(x - w, y); c.lineTo(x - w * .25 + lean * .4, y - h * .55); c.lineTo(x + lean, y - h); c.lineTo(x + w * .3 + lean * .4, y - h * .5); c.lineTo(x + w, y); c.closePath();
    c.fillStyle = fill; c.fill(); c.strokeStyle = '#f2fbff'; c.lineWidth = 1; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.moveTo(x - w * .1, y); c.lineTo(x + lean * .9, y - h * .92); c.lineTo(x + w * .45, y); c.closePath(); c.fill();
  };
  const ss = Math.max(.8, Math.min(1.6, SH / 495)), eg = (10 + 16 * k) * ss, nx = Math.ceil(SW / 34), ny = Math.ceil(SH / 34), fill = 'rgba(215,244,255,' + (.85 * k) + ')';
  for(let i = 0; i < nx; i++){ const x = (i + .5) / nx * SW, hh = (eg * (.5 + iceRnd(i + 3)) + 8 * ss) * k; spike(x, -2, (7 + iceRnd(i) * 5) * ss, -hh, (iceRnd(i + 9) - .5) * 8, fill); spike(x + 9, SH + 2, (7 + iceRnd(i + 2) * 5) * ss, hh * .8, (iceRnd(i + 4) - .5) * 8, fill); }
  for(let i = 0; i < ny; i++){ const y = (i + .5) / ny * SH, hh = (eg * (.4 + iceRnd(i + 31)) + 6 * ss) * k * .8;
    c.save(); c.translate(-2, y); c.rotate(-Math.PI / 2); spike(0, 0, (6 + iceRnd(i) * 4) * ss, -hh, 0, fill); c.restore();
    c.save(); c.translate(SW + 2, y); c.rotate(Math.PI / 2); spike(0, 0, (6 + iceRnd(i + 5) * 4) * ss, -hh, 0, fill); c.restore(); }
}
function drawIceAgeFront(){
  const {k, f} = iceAgeInfo(); if(k <= 0){ hideIceFrame(); return; }
  const t = G.t, I = f && f.ice, bolt = stormBolt(t); cx.save();

  // ---- THUNDERSTORM: wind-driven sleet slamming in at a slant, thick fast bits, rolling fog banks, violent gusts (no gentle falling snow) ----
  const gust = .8 + .25 * Math.sin(t * .9) + .4 * Math.max(0, Math.sin(t * .37 + 1)) + .15 * Math.sin(t * 3.1);
  cx.lineCap = 'round';
  for(let j = 0; j < 3; j++){                                                        // fog banks tearing across the arena
    const fx = ((t * (300 + 110 * j) * gust + j * 420) % (W + 700)) - 350, fy = H * (.22 + .24 * j), fg = cx.createLinearGradient(fx, 0, fx + 700, 0);
    fg.addColorStop(0, 'rgba(225,238,255,0)'); fg.addColorStop(.5, 'rgba(225,238,255,' + (.16 * k) + ')'); fg.addColorStop(1, 'rgba(225,238,255,0)'); cx.fillStyle = fg; cx.fillRect(fx, fy, 700, 90);
  }
  const WR = W + 500, HR = H + 300;
  for(let i = 0; i < 130; i++){                                                      // long driving streaks
    const sp = 950 + 850 * iceRnd(i), L = 40 + 100 * iceRnd(i + 9), x = (((iceRnd(i * 3) * WR - t * sp * .86 * gust) % WR) + WR) % WR - 160, y = (((iceRnd(i + 50) * HR + t * sp * .5 * gust) % HR) + HR) % HR - 100;
    cx.strokeStyle = 'rgba(238,247,255,' + (k * (.16 + .42 * iceRnd(i + 20))) + ')'; cx.lineWidth = .9 + 1.5 * iceRnd(i + 4); cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + L * .86, y - L * .5); cx.stroke();
  }
  for(let i = 0; i < 90; i++){                                                       // fat fast sleet / hail chunks
    const sp = 1100 + 700 * iceRnd(i + 200), x = (((iceRnd(i * 7) * WR - t * sp * .86 * gust) % WR) + WR) % WR - 160, y = (((iceRnd(i + 70) * HR + t * sp * .5 * gust) % HR) + HR) % HR - 100, L = 9 + 12 * iceRnd(i + 3);
    cx.strokeStyle = 'rgba(255,255,255,' + (k * (.45 + .45 * iceRnd(i + 11))) + ')'; cx.lineWidth = 2.4 + 1.6 * iceRnd(i + 6); cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + L * .86, y - L * .5); cx.stroke();
  }
  cx.fillStyle = 'rgba(235,245,255,' + (.1 * k * Math.max(0, Math.sin(t * .37 + 1))) + ')'; cx.fillRect(-300, -300, W + 600, H + 600);   // the strongest gusts nearly white-out the arena
  if(f) foesOf(f).forEach(e => {                                                     // FROST on every enemy: a cold glow and ice growing from the feet
    if(e.dead || e.capturedBy != null) return; const kk = k, cxm = e.y - e.h / 2;
    const gg = cx.createRadialGradient(e.x, cxm, 4, e.x, cxm, e.h * .95); gg.addColorStop(0, 'rgba(190,235,255,' + (.28 * kk) + ')'); gg.addColorStop(1, 'rgba(150,215,250,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(e.x, cxm, e.h * .95, 0, 7); cx.fill();
    for(let i = 0; i < 5; i++) iceSpike(e.x + (i - 2) * 7, e.y + 1, 2.6, (8 + 9 * iceRnd(i + e.idx * 7)) * kk, (i - 2) * 1.6, 'rgba(205,242,255,' + (.9 * kk) + ')');
  });
  if(bolt){ cx.fillStyle = 'rgba(205,228,255,' + (.3 * bolt.vis * k) + ')'; cx.fillRect(-300, -300, W + 600, H + 600); }   // lightning lights up the whole arena
  if(I && I.ph === 'on' && I.t < .3){ cx.fillStyle = 'rgba(244,252,255,' + (.55 * (1 - I.t / .3)) + ')'; cx.fillRect(-300, -300, W + 600, H + 600); }   // the awakening flash
  cx.restore();
}
function drawFrozen(f){   // the ice block around a frozen fighter (a little more cracked as it is about to thaw)
  const x = f.x, y = f.y, h = f.h + 10, w = 21, soon = f.frz < .25 ? .5 + .5 * Math.sin(G.t * 40) : 1;
  cx.save(); cx.lineJoin = 'round'; cx.globalAlpha = soon;
  cx.fillStyle = 'rgba(150,220,255,.38)'; cx.strokeStyle = 'rgba(240,252,255,.95)'; cx.lineWidth = 2;
  cx.beginPath(); cx.moveTo(x - w, y + 3); cx.lineTo(x - w - 2, y - h * .6); cx.lineTo(x - w * .4, y - h - 1); cx.lineTo(x + w * .45, y - h + 1); cx.lineTo(x + w + 2, y - h * .55); cx.lineTo(x + w, y + 3); cx.closePath(); cx.fill(); cx.stroke();
  cx.strokeStyle = 'rgba(255,255,255,.6)'; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(x - w * .5, y - 4); cx.lineTo(x - w * .3, y - h * .85); cx.moveTo(x + w * .3, y - 6); cx.lineTo(x + w * .5, y - h * .7); cx.moveTo(x - w * .7, y - h * .4); cx.lineTo(x + w * .2, y - h * .5); cx.stroke();
  cx.restore();
}

// GOO OUTLINE: the fighter is drawn ONCE into a small hidden canvas, turned into a flat-colour silhouette, and that silhouette is stamped 8 times around the real body (2.6 px apart). Cheap (no canvas filter) and it follows the real shape.
let gooCv = null;
function gooOutline(f, col){
  const W2 = 280, H2 = 260, OX = 140, OY = 210;
  if(!gooCv){ gooCv = document.createElement('canvas'); gooCv.width = W2; gooCv.height = H2; gooCv.g = gooCv.getContext('2d'); }
  const g = gooCv.g;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W2, H2);
  g.translate(OX - f.x, OY - f.y); Body.draw(g, f, G.t);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, W2, H2); g.globalCompositeOperation = 'source-over';
  for(let i = 0; i < 8; i++){ const a = i * Math.PI / 4; cx.drawImage(gooCv, f.x - OX + Math.cos(a) * 2.6, f.y - OY + Math.sin(a) * 2.6); }
}
// VILE OFFERING jet + sludge: drawn ON TOP of the fighters (after them), so his head, fist and hook can't hide it. It starts THIN right at his mouth and widens as it flies.
function drawVomitJet(){
  G.f.forEach(f => {
    const V = f.vomit, d = f.K && f.K.hold; if(!V || V.ph < 1 || !d || d.kind !== 'vomit') return;
    const fade = V.ph === 2 ? Math.max(0, 1 - V.tr / .18) : 1; if(fade <= 0) return;
    const pts = vomitArc(f, d, V.reach || d.reach * .5, foesOf(f)); if(pts.length < 2) return;
    const m = pts[0], GROW = 26, W0 = 3, W1 = 12;   // GROW = px of flight until the jet is full width, W0 = width at the mouth, W1 = full width
    const wAt = q => W0 + (W1 - W0) * Math.min(1, Math.hypot(q.x - m.x, q.y - m.y) / GROW);
    cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.globalAlpha = fade;
    const seg = (col, extra) => { for(let i = 1; i < pts.length; i++){ cx.beginPath(); cx.moveTo(pts[i - 1].x, pts[i - 1].y); cx.lineTo(pts[i].x, pts[i].y); cx.strokeStyle = col; cx.lineWidth = wAt(pts[i]) + extra; cx.stroke(); } };
    seg('#2c3a14', 0);                       // dark edge (thick gush, not a hose)
    seg('#5f8a22', -5 * Math.min(1, 1));     // bright core
    cx.fillStyle = '#5f8a22'; cx.strokeStyle = '#2c3a14'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(m.x, m.y, 2.6, 0, 7); cx.fill(); cx.stroke();   // the wet lip at the mouth
    for(let i = 0; i < pts.length; i++){   // lumpy chunks tumbling out of his mouth: tiny at the mouth, bigger and wider as they fall
      const q = pts[i], u = i / Math.max(1, pts.length - 1), s = Math.min(1, Math.hypot(q.x - m.x, q.y - m.y) / GROW);
      for(let k = 0; k < 3; k++){
        const ph = G.t * 9 + i * 1.9 + k * 2.3, rr = (2.2 + ((i * 7 + k * 5) % 4) * .8) * (.35 + .65 * s);
        cx.fillStyle = (i + k) % 3 === 0 ? '#8f1620' : ((i + k) % 3 === 1 ? '#a6d43c' : '#3d5a14');
        cx.beginPath(); cx.arc(q.x + Math.sin(ph) * (2 + u * 5) * s, q.y + Math.cos(ph * 1.3) * (2 + u * 4) * s, rr, 0, 7); cx.fill();
      }
    }
    if(V.ph === 1){ const gx = f.x - 18, gy = f.y - f.h - 24; cx.globalAlpha = .85; cx.fillStyle = 'rgba(8,12,4,.7)'; cx.fillRect(gx - 1, gy - 1, 38, 6); cx.fillStyle = '#9ccc34'; cx.fillRect(gx, gy, 36 * Math.max(0, 1 - V.ts / d.spew), 4); }   // bile left
    cx.restore();
  });
  G.parts.forEach(q => { if(!q.v) return; cx.globalAlpha = Math.max(0, q.life * 2.5); cx.fillStyle = q.col; cx.fillRect(q.x, q.y, 5, 5); });   // sludge spray (mouth + splash)
  cx.globalAlpha = 1;
}
function drawF(f){
  if(f.descent && f.descent.ph === 'vanish') return; // Nethros vanished into the heavens
  const x = f.x, y = f.y;
  cx.save();
  if(f.inv > 0 && Math.floor(G.t * 20) % 2) cx.globalAlpha = .45;
  if(f.capturedBy != null){ if(f.capSY && f.capSY !== 1){ cx.translate(x, y); cx.scale(1 / Math.sqrt(f.capSY), f.capSY); cx.translate(-x, -y); } cx.translate(x, y - f.h / 2); cx.rotate(f.capRot ?? Math.PI); cx.translate(-x, -(y - f.h / 2)); }
  const fcArt = f.fc && Characters.artOf(f.c.id).fcDraw;   // Final Curtain: the body on screen is the beast (+ the floating dancer), art.js draws both
  const gooK = f.goo ? f.goo.kind : f.gooE ? f.gooE.kind : null;   // GOO: a green / purple outline that follows the SHAPE of the body (on Bear while he carries it, on an enemy it was passed to)
  if(gooK && !f.ls && !fcArt) gooOutline(f, GOO_COL[gooK]);          // (drawn first = behind the body)
  const JV = JUICE.on && f.capturedBy == null ? VIS[f.idx] : null;   // JUICE: squash / stretch / tilt / lunge around the FEET (the platform sag moves him too)
  if(JV){ cx.save(); cx.translate(x + JV.ox, y + (f.gr ? platDip(f) : 0)); cx.rotate(JV.rot); cx.scale(JV.sx, JV.sy); cx.translate(-x, -y); }
  const drawBody = () => { const ra = wrAngle(f); if(ra){ cx.save(); cx.translate(x, y - f.h / 2); cx.rotate(ra); cx.translate(-x, -(y - f.h / 2)); } if(f.ls) drawBall(f); else if(fcArt) fcArt(cx, f, G.t); else Body.draw(cx, f, G.t); if(ra) cx.restore(); };   // (Vaelion's Cyclone Roll turns the whole body around its middle)   // default ragdoll body (body.js).
  const vA = f.veil > 0 ? veilAlpha(f) : 1;   // Noctis VEIL: his own side sees him faint, the other side barely at all (it flickers back just before it ends)
  if(vA < 1){ cx.save(); cx.globalAlpha *= vA; }
  drawBody();
  if(vA < 1) cx.restore();
  if(JV && JV.flash > 0){ cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = Math.min(.7, JV.flash * 5.5); drawBody(); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; }   // white flash when hit
  if(JV) cx.restore();
  if(gooK && (f.ls || fcArt)){ cx.strokeStyle = GOO_COL[gooK]; cx.lineWidth = 3; rr(x - f.w / 2 - 6, y - f.h - 6, f.w + 12, f.h + 10, 12); cx.stroke(); }   // (ball / beast forms: a plain frame)
  if(f.frz > 0) (f.vine ? drawVines : drawFrozen)(f);   // frozen: ice block around the fighter Later: if(f.c.img) draw the sprite instead.
  if(f.bar > 0){ cx.fillStyle = 'rgba(127,208,255,.14)'; cx.strokeStyle = 'rgba(127,208,255,.85)'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(x, y - f.h / 2, 24, f.h / 2 + 8, 0, 0, 7); cx.fill(); cx.stroke(); }   // barrier
  if(f.atk > 0 && f.atk < f.A.time - .04 && !f.A.noSlash){
    cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = 5; cx.beginPath();
    const a0 = f.face > 0 ? -1 : Math.PI - 1;
    cx.arc(x, y - f.h/2, 42 * f.A.reach / 58, a0, a0 + 2); cx.stroke();
  }
  cx.fillStyle = f.idx === G.me ? '#4fc3f7' : f.team === G.f[G.me].team ? '#5be37d' : '#ff7a45';   // you = blue, your allies = green, enemies = orange
  cx.beginPath(); cx.moveTo(x - 6, y - f.h - 14); cx.lineTo(x + 6, y - f.h - 14); cx.lineTo(x, y - f.h - 6); cx.fill();
  if(f.K.passive && f.K.passive.kind === 'hunger'){   // ABYSSAL HUNGER: Shadow Fragments as violet pips over his head; READY = all lit + a pulsing aura and ring
    const mx = f.K.passive.max, rdy = f.fr >= mx, pu = .5 + .5 * Math.sin(G.t * 9);
    if(rdy){ cx.strokeStyle = 'rgba(143,107,255,' + (.45 + .4 * pu) + ')'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(x, y - f.h / 2, 22 + pu * 3, f.h / 2 + 8 + pu * 3, 0, 0, 7); cx.stroke(); }
    for(let i = 0; i < mx; i++){
      const px = x - (mx - 1) * 5 + i * 10, py = y - f.h - 26, on = i < f.fr;
      cx.fillStyle = on ? (rdy ? '#e4d6ff' : '#8f6bff') : 'rgba(80,60,140,.35)'; cx.beginPath(); cx.moveTo(px, py - 5); cx.lineTo(px + 4, py); cx.lineTo(px, py + 5); cx.lineTo(px - 4, py); cx.closePath(); cx.fill();
      if(on){ cx.strokeStyle = rdy ? 'rgba(255,255,255,' + (.5 + .5 * pu) + ')' : 'rgba(210,190,255,.7)'; cx.lineWidth = 1; cx.stroke(); }
    }
  }
  if(f.K.passive && f.K.passive.kind === 'heat') foundryHud(f, x, y);   // FORGED IN FIRE: heat bar + MOLTEN notch, flames, Forge Armor heating, Furnace Blast jet
  if(f.K.passive && f.K.passive.kind === 'static') FulFx.staticHud(f, x, y);   // STATIC CHARGE: bolt pips over his head; READY (full) = electric aura
  if(f.K.passive && f.K.passive.kind === 'retribution'){   // DIVINE RETRIBUTION: golden diamond pips over his head; READY = all lit + a glowing aura with orbiting light
    const mx = f.K.passive.max, rdy = f.dv >= mx, pu = .5 + .5 * Math.sin(G.t * 9), py = y - f.h - 26;
    if(rdy){
      cx.save(); cx.globalCompositeOperation = 'lighter';
      const gr = cx.createRadialGradient(x, y - f.h / 2, 6, x, y - f.h / 2, 46 + 4 * pu); gr.addColorStop(0, 'rgba(255,224,130,0)'); gr.addColorStop(.7, 'rgba(255,214,90,' + (.1 + .1 * pu) + ')'); gr.addColorStop(1, 'rgba(255,224,130,' + (.3 + .2 * pu) + ')');
      cx.fillStyle = gr; cx.beginPath(); cx.ellipse(x, y - f.h / 2, 30, f.h / 2 + 12, 0, 0, 7); cx.fill();
      for(let i = 0; i < 6; i++){ const an = G.t * 2.2 + i * 1.047; cx.fillStyle = 'rgba(255,245,200,.9)'; cx.beginPath(); cx.arc(x + Math.cos(an) * 24, y - f.h / 2 + Math.sin(an) * 30, 1.8, 0, 7); cx.fill(); }
      cx.restore();
    }
    for(let i = 0; i < mx; i++){
      const px = x - (mx - 1) * 6 + i * 12, on = i < f.dv, sz = on ? 5.2 : 3.6;
      cx.beginPath(); cx.moveTo(px, py - sz); cx.lineTo(px + sz * .75, py); cx.lineTo(px, py + sz); cx.lineTo(px - sz * .75, py); cx.closePath();
      if(on){ cx.save(); cx.shadowColor = '#ffd45a'; cx.shadowBlur = rdy ? 10 : 5; cx.fillStyle = rdy ? '#fffbe6' : '#f5c542'; cx.fill(); cx.restore(); cx.strokeStyle = rdy ? 'rgba(255,255,255,' + (.6 + .4 * pu) + ')' : 'rgba(255,236,170,.8)'; cx.lineWidth = 1; cx.stroke(); }
      else{ cx.fillStyle = 'rgba(150,120,40,.28)'; cx.fill(); cx.strokeStyle = 'rgba(200,160,60,.35)'; cx.lineWidth = 1; cx.stroke(); }
    }
  }
  if(f.K.passive && f.K.passive.kind === 'chamber'){   // BULLET CHAMBER: 5 bullets over his head (4 brass + 1 red critical). Fired = dark. Reloading = a bar fills under them.
    const mx = f.K.passive.max, pu = .5 + .5 * Math.sin(G.t * 12), rl = f.rl > 0;
    for(let i = 0; i < mx; i++){
      const px = x - (mx - 1) * 6 + i * 12, py = y - f.h - 28, on = i >= f.mag && !rl, last = i === mx - 1;
      const bw = last ? 4.5 : 3.5, bh = last ? 12 : 10;
      cx.fillStyle = on ? (last ? '#ff4a2e' : '#e8b84a') : 'rgba(60,60,70,.55)';
      cx.beginPath(); cx.rect(px - bw, py - bh / 2 + 3, bw * 2, bh - 3); cx.fill();                       // case
      cx.beginPath(); cx.moveTo(px - bw, py - bh / 2 + 3); cx.quadraticCurveTo(px, py - bh / 2 - 5, px + bw, py - bh / 2 + 3); cx.fill();   // round tip
      if(on && last){ cx.shadowColor = '#ff4a2e'; cx.shadowBlur = 6 + 8 * (f.mag === mx - 1 ? pu : .3); cx.strokeStyle = '#ffd0c0'; cx.lineWidth = 1; cx.stroke(); cx.shadowBlur = 0; }   // the critical one glows; brighter when it is NEXT
    }
    if(rl){ const k = 1 - f.rl / f.K.passive.reload, bx = x - 18, by = y - f.h - 17; cx.fillStyle = 'rgba(0,0,0,.45)'; cx.fillRect(bx, by, 36, 4); cx.fillStyle = '#2fb8a0'; cx.fillRect(bx, by, 36 * k, 4); }
  }
  if(f.K.passive && f.K.passive.kind === 'momentum'){   // THE SHOW MUST GO ON: gold gauge over his head (fills with hits, drains when idle). While the buff runs: glowing bar that empties + a gold outline around him.
    const P = f.K.passive, on = f.mbT > 0, k = on ? f.mbT / P.dur : f.mo / 100, bx = x - 20, by = y - f.h - 24, pu = .5 + .5 * Math.sin(G.t * 10);
    if(on){ cx.strokeStyle = 'rgba(255,212,121,' + (.5 + .4 * pu) + ')'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(x, y - f.h / 2, 21, f.h / 2 + 7, 0, 0, 7); cx.stroke(); }
    cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(bx - 1, by - 1, 42, 6);
    if(on){ cx.shadowColor = '#ffd479'; cx.shadowBlur = 6 + 4 * pu; }
    cx.fillStyle = on ? '#fff2c4' : '#d9486a'; cx.fillRect(bx, by, 40 * k, 4); cx.shadowBlur = 0;
  }
  if(f.K.passive && f.K.passive.kind === 'frost'){   // ABSOLUTE ZERO: Frost stacks as ice diamonds over his head; READY = all lit + a pulsing frost ring
    const mx = f.K.passive.max, rdy = f.fsRdy, pu = .5 + .5 * Math.sin(G.t * 9);
    if(rdy){ cx.strokeStyle = 'rgba(190,240,255,' + (.45 + .4 * pu) + ')'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(x, y - f.h / 2, 22 + pu * 3, f.h / 2 + 8 + pu * 3, 0, 0, 7); cx.stroke(); }
    for(let i = 0; i < mx; i++){
      const px = x - (mx - 1) * 5 + i * 10, py = y - f.h - 26, on = i < f.fs || rdy;
      cx.fillStyle = on ? (rdy ? '#ffffff' : '#7fd0ff') : 'rgba(60,100,150,.35)'; cx.beginPath(); cx.moveTo(px, py - 5); cx.lineTo(px + 4, py); cx.lineTo(px, py + 5); cx.lineTo(px - 4, py); cx.closePath(); cx.fill();
      if(on){ cx.strokeStyle = rdy ? 'rgba(220,248,255,' + (.5 + .5 * pu) + ')' : 'rgba(200,238,255,.8)'; cx.lineWidth = 1; cx.stroke(); }
    }
  }
  if(f.K.passive && f.K.passive.kind === 'wind'){   // WIND'S GUIDANCE: Wind charges as pale diamonds over his head; FULL = all bright + a swirling ring (the next arrow is empowered)
    const mx = f.K.passive.max, rdy = f.wgRdy, pu = .5 + .5 * Math.sin(G.t * 9);
    if(rdy){ cx.save(); cx.strokeStyle = 'rgba(191,245,230,' + (.45 + .4 * pu) + ')'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(x, y - f.h / 2, 22 + pu * 3, f.h / 2 + 8 + pu * 3, 0, 0, 7); cx.stroke();
      cx.fillStyle = 'rgba(232,251,255,.9)'; for(let q = 0; q < 5; q++){ const an = G.t * 3 + q * 1.2566; cx.beginPath(); cx.arc(x + Math.cos(an) * 24, y - f.h / 2 + Math.sin(an) * (f.h / 2 + 6), 1.6, 0, 7); cx.fill(); } cx.restore(); }
    for(let i = 0; i < mx; i++){
      const px = x - (mx - 1) * 5 + i * 10, py = y - f.h - 26, on = i < f.wg || rdy;
      cx.fillStyle = on ? (rdy ? '#ffffff' : '#9fe8ff') : 'rgba(70,120,140,.35)'; cx.beginPath(); cx.moveTo(px, py - 5); cx.lineTo(px + 4, py); cx.lineTo(px, py + 5); cx.lineTo(px - 4, py); cx.closePath(); cx.fill();
      if(on){ cx.strokeStyle = rdy ? 'rgba(210,255,240,' + (.5 + .5 * pu) + ')' : 'rgba(210,248,255,.8)'; cx.lineWidth = 1; cx.stroke(); }
    }
  }
  if(f.K.hold && f.K.hold.kind === 'gale'){   // GALE PIERCER: a wind icon left of the charges. Light = ready, dark pie = cooling down, ring = gather progress (pale green + pulsing = READY, release to fire).
    const d = f.K.hold, S = f.gale, ix = x - 42, iy = y - f.h - 25, R = 7, pu = .5 + .5 * Math.sin(G.t * 16), cdk = f.glCd > 0 ? f.glCd / d.cd : 0;
    cx.fillStyle = 'rgba(10,14,20,.7)'; cx.beginPath(); cx.arc(ix, iy, R + 1.5, 0, 7); cx.fill();
    cx.strokeStyle = cdk > 0 ? 'rgba(159,232,255,.3)' : '#9fe8ff'; cx.lineWidth = 1.2; cx.lineCap = 'round'; cx.beginPath();
    cx.moveTo(ix - R + 1, iy - 3); cx.lineTo(ix + R - 3, iy - 3); cx.moveTo(ix - R + 3, iy); cx.lineTo(ix + R, iy); cx.moveTo(ix - R + 1, iy + 3); cx.lineTo(ix + R - 4, iy + 3); cx.stroke();   // three wind streaks
    if(cdk > 0){ cx.fillStyle = 'rgba(0,0,0,.6)'; cx.beginPath(); cx.moveTo(ix, iy); cx.arc(ix, iy, R + 1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cdk); cx.closePath(); cx.fill(); }
    if(S && S.ph === 'aim'){ cx.strokeStyle = S.ready ? 'rgba(191,245,230,' + (.6 + .4 * pu) + ')' : '#e8fbff'; cx.lineWidth = 2.2; cx.beginPath(); cx.arc(ix, iy, R + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, S.k)); cx.stroke(); }
  }
  if(f.K.hold && f.K.hold.kind === 'sniper'){   // DEADEYE SNIPER: a scope icon left of the bullets. Teal = ready, dark pie = cooling down, ring = aim progress (red + pulsing = LOCKED, release to fire).
    const d = f.K.hold, S = f.snipe, ix = x - 42, iy = y - f.h - 25, R = 7, pu = .5 + .5 * Math.sin(G.t * 16), cdk = f.snCd > 0 ? f.snCd / d.cd : 0;
    cx.fillStyle = 'rgba(10,14,20,.7)'; cx.beginPath(); cx.arc(ix, iy, R + 1.5, 0, 7); cx.fill();
    cx.strokeStyle = cdk > 0 ? 'rgba(127,255,240,.3)' : (d.icon === 'ice' ? '#bfe8ff' : '#7ffff0'); cx.lineWidth = 1.2; cx.beginPath();
    if(d.icon === 'ice'){ for(let q = 0; q < 3; q++){ const a = q * Math.PI / 3; cx.moveTo(ix - Math.cos(a) * R, iy - Math.sin(a) * R); cx.lineTo(ix + Math.cos(a) * R, iy + Math.sin(a) * R); } }   // snowflake
    else{ cx.arc(ix, iy, R - 2, 0, 7); cx.moveTo(ix - R, iy); cx.lineTo(ix + R, iy); cx.moveTo(ix, iy - R); cx.lineTo(ix, iy + R); }
    cx.stroke();
    if(cdk > 0){ cx.fillStyle = 'rgba(0,0,0,.6)'; cx.beginPath(); cx.moveTo(ix, iy); cx.arc(ix, iy, R + 1, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cdk); cx.closePath(); cx.fill(); }
    if(S && S.ph === 'aim'){ const k = Math.min(1, S.t / (d.kneel + d.aim)); cx.strokeStyle = S.ready ? (d.icon === 'ice' ? 'rgba(190,240,255,' + (.6 + .4 * pu) + ')' : 'rgba(255,70,60,' + (.6 + .4 * pu) + ')') : '#ffd27a'; cx.lineWidth = 2.2; cx.beginPath(); cx.arc(ix, iy, R + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); cx.stroke(); }
  }
  if(f.slowHolyT > G.t){   // holy slow: a turning gold rune ring at the feet
    cx.save(); cx.globalCompositeOperation = 'lighter'; cx.translate(x, y - 2); cx.scale(1, .26); const rt = G.t * 2.5;
    cx.strokeStyle = 'rgba(255,224,130,.85)'; cx.lineWidth = 3; cx.beginPath(); cx.arc(0, 0, 22, 0, 7); cx.stroke();
    cx.strokeStyle = 'rgba(255,255,255,.7)'; cx.lineWidth = 1.5; for(let i = 0; i < 8; i++){ const an = rt + i * Math.PI / 4; cx.beginPath(); cx.moveTo(Math.cos(an) * 22, Math.sin(an) * 22); cx.lineTo(Math.cos(an) * 31, Math.sin(an) * 31); cx.stroke(); }
    cx.restore();
  }
  if(f.arE > 0){ cx.strokeStyle = 'rgba(255,100,80,.8)'; cx.lineWidth = 2; cx.setLineDash([5, 4]); cx.beginPath(); cx.ellipse(x, y - f.h / 2, 20, f.h / 2 + 6, 0, 0, 7); cx.stroke(); cx.setLineDash([]); }   // armor broken (Heaven's Verdict): red dashed outline
  if(f.slowVoidT > G.t){ cx.strokeStyle = 'rgba(143,107,255,.7)'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(x, y - 2, 18, 5, 0, 0, 7); cx.stroke(); }   // void slow: violet ring at the feet
  if(f.mk > 0){ cx.fillStyle = '#c0242c'; for(let i = 0; i < f.mk; i++) cx.fillRect(x - f.mk * 4 + i * 8, y - f.h - 24, 6, 6); }   // Meat Marks = red pips over the head
  cx.restore();
}

const _fillText = CanvasRenderingContext2D.prototype.fillText, _strokeText = CanvasRenderingContext2D.prototype.strokeText;
function flipText(on){   // while the world is flipped every fillText / strokeText turns itself back around its own anchor point (damage numbers, hero labels, art.js text): nothing reads backwards
  if(!on){ delete cx.fillText; delete cx.strokeText; return; }
  const wrap = fn => function(t, x, y, mw){ this.save(); this.translate(x, y); this.scale(-1, 1); fn.call(this, t, 0, 0, mw); this.restore(); };
  cx.fillText = wrap(_fillText); cx.strokeText = wrap(_strokeText);
}
function draw(){
  flipText(false);
  cx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawScene();                                                   // the match's background scene (random place, see SCENES)
  if(G.sov) drawMirrorWorld();                                   // System Override: the collapsing mirror dimension
  const sk = Math.min(G.shake || 0, 1.2) * 60 * SHAKE_SCALE;
  cx.save(); cx.translate(view.ox + (Math.random() - .5) * sk, view.oy + (Math.random() - .5) * sk); cx.scale(view.s, view.s);
  if(G._vm){ cx.translate(W, 0); cx.scale(-1, 1); flipText(true); }
  if(JUICE.on){ const cs = Math.min(CAMJ.shake, 1) * 40 * SHAKE_SCALE; if(cs > .05) cx.translate((Math.random() - .5) * cs, (Math.random() - .5) * cs); if(Math.abs(CAMJ.z - 1) > .0005){ cx.translate(W / 2, H / 2); cx.scale(CAMJ.z, CAMJ.z); cx.translate(-W / 2, -H / 2); } }   // JUICE: camera punch on hits, shake on heavy landings
  if(G.cine){ const cf = G.f[G.cine.idx], zk = cineK(); if(cf){ const dsc = cf.descent, fx = dsc && dsc.ph !== 'ascend' ? dsc.tx : cf.x, fy = dsc ? (dsc.ph === 'ascend' ? Math.max(cf.y - cf.h / 2, H * .3) : dsc.gy - 50) : cf.y - cf.h / 2;   // (Nethros' dive: the camera watches the arena / the landing spot, not the sky)
    const tx = W / 2 + (fx - W / 2) * zk, ty = H / 2 + (fy - H / 2) * zk; cx.translate(W / 2, H / 2); cx.scale(1 + .6 * zk, 1 + .6 * zk); cx.translate(-tx, -ty); } }   // ULTIMATE CUTSCENE: the camera slides onto the caster and zooms in   // MIRRORED VIEW: the whole WORLD is flipped; text inside it is counter-flipped (flipText), the HUD below is drawn after the restore
  (G.sov && G.sov.fakes.length ? G.P.concat(G.sov.fakes) : G.P).forEach((p0, pi) => {   // false platforms are drawn EXACTLY like real ones
    const p = G.sov && G.sov.swapT > 0 ? sovJit(p0) : p0;
    if(p.type === 'solid'){   // SOLID pillar: a stone block (walls, ceiling, stops bullets)
      cx.fillStyle = '#0b0f1c'; cx.fillRect(p.x - 2, p.y - 2, p.w + 4, p.h + 2);
      const PL0 = sceneOf(G.scene).plat, sg = cx.createLinearGradient(p.x, 0, p.x + p.w, 0); sg.addColorStop(0, PL0.under); sg.addColorStop(.5, PL0.mid); sg.addColorStop(1, PL0.under);   // pillars take the scene's colours
      cx.fillStyle = sg; cx.fillRect(p.x, p.y, p.w, p.h);
      cx.fillStyle = 'rgba(0,0,0,.28)'; for(let yy = p.y + 28; yy < p.y + p.h - 4; yy += 28) cx.fillRect(p.x, yy, p.w, 2);   // stone courses
      cx.fillStyle = PL0.top; cx.fillRect(p.x - 2, p.y - 2, p.w + 4, 5);
      return;
    }
    const cr = p.type === 'crumble' && p.cr != null ? Math.max(0, 1 - p.cr / CRUMBLE_T) : 0, sh = cr ? (Math.random() - .5) * 3 * cr : 0;   // crumble: shakes harder as the fuse burns
    cx.save(); if(sh) cx.translate(sh, 0); if(JUICE.on && PB[pi]) cx.translate(0, PB[pi].y);   // JUICE: the platform sags when someone lands
    const PL = sceneOf(G.scene).plat;   // platform colours of this scene
    cx.fillStyle = p.type === 'crumble' ? '#3b2a2a' : PL.under; cx.beginPath();
    cx.moveTo(p.x, p.y); cx.lineTo(p.x + p.w, p.y);
    const sl = p.main ? 14 : 10, tp = p.main ? 24 : 10;   // drawn slab + taper thickness only (the hitbox p.h is unchanged)
    cx.lineTo(p.x + p.w * .9, p.y + sl + tp); cx.lineTo(p.x + p.w * .1, p.y + sl + tp);
    cx.closePath(); cx.fill();
    cx.fillStyle = p.type === 'crumble' ? '#8a6a4a' : PL.mid; cx.fillRect(p.x, p.y, p.w, sl);
    cx.fillStyle = p.type === 'crumble' ? '#ffcf8a' : PL.top; cx.fillRect(p.x, p.y, p.w, 4);
    if(cr){ cx.strokeStyle = '#1a1010'; cx.lineWidth = 1.5; cx.beginPath(); for(let k = 1; k < 5; k++){ const xx = p.x + p.w * k / 5; cx.moveTo(xx, p.y); cx.lineTo(xx + 5 * cr, p.y + sl); } cx.stroke(); }
    cx.restore();
  });
  drawIceAgeBack();
  drawPaintTrails(); drawPaintFloor(); drawPbPuddles();                                             // Miette's Paint Roller trails lie on the floor, under the fighters
  drawMasterpiece();                                            // Miette's Masterpiece symbol (floor, under the fighters)
  drawLavaFloor();                                              // Foundry: lava pools + the glowing cracks before a geyser (floor, under the fighters)
  drawCfx(true);                                                // floor decals (scorch marks, bullet holes)
  drawRainZones();                                              // Bullet Rain reticle (Caliber ultimate)
  G.puddles.forEach(p => {   // VILE OFFERING: sinister bile pool on the floor (under the fighters): black tar, blood veins, sickly rim, blinking eyes, rising wisps
    const k = Math.min(1, p.age / .25), rx = p.w / 2 * k, ry = 6 * k, x = p.x, y = p.y + 1, T = G.t + p.seed;
    cx.save();
    cx.fillStyle = 'rgba(110,20,30,.28)'; cx.beginPath(); cx.ellipse(x, y, rx + 10, ry + 5, 0, 0, 7); cx.fill();         // dark blood-red halo
    cx.fillStyle = '#10150b'; cx.beginPath(); cx.ellipse(x, y, rx, ry, 0, 0, 7); cx.fill();                              // black tar body
    cx.strokeStyle = 'rgba(150,200,50,.55)'; cx.lineWidth = 1.2; cx.beginPath(); cx.ellipse(x, y, rx, ry, 0, 0, 7); cx.stroke();   // sickly green rim
    cx.fillStyle = 'rgba(90,120,40,.35)'; cx.beginPath(); cx.ellipse(x - 4, y - 1, rx * .7, ry * .45, 0, 0, 7); cx.fill();   // dull oily sheen
    cx.strokeStyle = 'rgba(170,25,35,.85)'; cx.lineWidth = 1; cx.lineCap = 'round';                                      // crawling blood veins
    for(let i = 0; i < 4; i++){
      const a0 = i * 1.6 + Math.sin(T * .7 + i) * .4, vx0 = x + Math.cos(a0) * rx * .15, vy0 = y + Math.sin(a0) * ry * .15;
      const vx1 = x + Math.cos(a0 + Math.sin(T + i * 2) * .5) * rx * .85, vy1 = y + Math.sin(a0) * ry * .8;
      cx.globalAlpha = .75 * k; cx.beginPath(); cx.moveTo(vx0, vy0); cx.quadraticCurveTo((vx0 + vx1) / 2, (vy0 + vy1) / 2 - 2 * Math.sin(T * 2 + i), vx1, vy1); cx.stroke();
    }
    for(let i = 0; i < 2; i++){                                                                                          // two eyes open and close in the muck
      const ph = (T * .45 + i * .5) % 1, op = ph < .5 ? Math.sin(ph / .5 * Math.PI) : 0;
      if(op < .08) continue;
      const ex = x + (i ? .3 : -.28) * rx, ey = y - 1 + (i ? 1 : -1);
      cx.globalAlpha = k * op; cx.fillStyle = '#e8d070'; cx.beginPath(); cx.ellipse(ex, ey, 3.2, 1.2 + op * 1.6, 0, 0, 7); cx.fill();
      cx.fillStyle = '#1a0507'; cx.fillRect(ex - .6, ey - 1.2 * op - .5, 1.2, 2.4 * op + 1);                            // slit pupil
    }
    cx.lineWidth = 1.1;
    for(let i = 0; i < 4; i++){                                                                                          // dark bubbles pop, wisps of rot rise
      const ph = (T * .7 + i * .27) % 1, bx = x + (((i * 53 + p.seed * 7) % 10) / 10 - .5) * rx * 1.5;
      cx.globalAlpha = (1 - ph) * k * .9; cx.strokeStyle = 'rgba(150,40,45,.9)'; cx.beginPath(); cx.arc(bx, y - ph * 8, 1.2 + ph * 2.4, 0, 7); cx.stroke();
      cx.globalAlpha = (1 - ph) * k * .35; cx.fillStyle = '#5a7a2a'; cx.beginPath(); cx.arc(bx + Math.sin(ph * 6 + i) * 4, y - 6 - ph * 22, 2 + ph * 4, 0, 7); cx.fill();
    }
    cx.restore();
  });
  // (VILE OFFERING jet + sludge are drawn later by drawVomitJet(), ON TOP of the fighters so they really come out of his mouth)
  cx.globalAlpha = 1;
  G.f.forEach(f => {   // PUTRID STENCH: a soft green rotting cloud around him (drawn under the fighters)
    const S = f.stench; if(!S) return;
    const r = S.d.radius, x = f.x, y = f.y - f.h / 2, k = Math.min(1, S.age / .3);
    cx.save(); cx.globalAlpha = k;
    const g = cx.createRadialGradient(x, y, r * .1, x, y, r);
    g.addColorStop(0, 'rgba(120,170,40,.38)'); g.addColorStop(.7, 'rgba(95,138,42,.26)'); g.addColorStop(1, 'rgba(70,110,30,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
    for(let i = 0; i < 7; i++){                                                  // slow rolling blobs of gas
      const a = i * 2.4 + S.age * (.5 + i * .07), d = r * (.25 + .4 * ((i * 37) % 10) / 10), br = r * (.22 + .06 * Math.sin(S.age * 2 + i));
      cx.fillStyle = 'rgba(143,184,58,.13)'; cx.beginPath(); cx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * .8, br, 0, 7); cx.fill();
    }
    cx.restore();
  });
  G.f.forEach(f => {   // SHADOW REPLICATION: the stationary shadows (under the fighters; both players can see them). art.js clone() draws one.
    f.shadows.forEach(q => { const ca = Characters.artOf(f.c.id).clone; if(!ca) return; cx.save(); ca(cx, {x:q.x, y:q.y, face:q.face, a:Math.min(1, q.age / .25), k:0, slash:false, seed:q.seed, still:true}, G.t); cx.restore(); });
  });
  G.f.forEach(f => { const a = Characters.artOf(f.c.id); if(a.fxBack){ cx.save(); a.fxBack(cx, f, G.t, G); cx.restore(); } });   // per-hero effects under the bodies (rifts, afterimages, the back of the giant hand)
  (G.carts || []).forEach(drawCart); (G.scythes || []).forEach(drawScythe); (G.wisps || []).forEach(w => { if(w.st === 0 && Math.sin(w.a + w.t * 7) <= 0) drawWisp(w); }); (G.portals || []).forEach(drawPortal); (G.th || []).forEach(drawThorn); (G.no || []).forEach(drawNature); (G.vs || []).forEach(drawSanctuary); (G.nr || []).forEach(drawRootZone); (G.cm || []).forEach(drawCM);   // Herobrine's rail + cart, nether portals, Creative Mode props (under the fighters)
  if(G.net) G.f.forEach(f => {   // ONLINE: a colored ring under every fighter's feet (blue = you, red = the opponent)
    if(f.dead) return; const mine = f.idx === G.me, ally = f.team === G.f[G.me].team, col = mine ? '58,160,255' : ally ? '76,217,123' : '255,77,94', pu = .75 + .25 * Math.sin(G.t * 5);
    cx.save(); cx.fillStyle = 'rgba(' + col + ',' + (.18 * pu) + ')'; cx.strokeStyle = 'rgba(' + col + ',.95)'; cx.lineWidth = 3;
    cx.beginPath(); cx.ellipse(f.x, f.y + 1, 26, 7, 0, 0, 7); cx.fill(); cx.stroke(); cx.restore();
  });
  G.f.forEach(f => { if(!f.dead) drawF(f); });
  (G.th || []).forEach(drawBloomFront);
  G.f.forEach(f => { if(!f.dead && f.K.hold && f.K.hold.kind === 'thornbloom'){ cx.fillStyle = BLOOM_COL[(f.thN || 0) % 3]; cx.globalAlpha = f.thCd > 0 ? .3 : 1; cx.beginPath(); cx.arc(f.x, f.y - f.h - 14 + Math.sin(G.t * 4) * 2, 4, 0, 7); cx.fill(); cx.globalAlpha = 1; } });   // next seed
  (G.creepers || []).forEach(drawCreeper); (G.darrows || []).forEach(drawArrow);   // the Creeper and the arrows are drawn in front of the fighters
  if(G.net){   // "YOU" arrow + label above my fighter: the first 5 s of the fight, and again (pulsing) after every respawn
    const f = G.f[G.me], resp = f.rsT != null && G.t - f.rsT < 3;
    if(!f.dead && (G.cd > 0 || G.t < CD_SEC + 5 || resp)){
      const pu = resp ? 1 + .15 * Math.sin(G.t * 14) : 1, bob = Math.sin(G.t * 6) * 3, x = f.x, y = f.y - f.h - 34 + bob;
      cx.save(); cx.translate(x, y); cx.scale(pu, pu);
      cx.fillStyle = '#3aa0ff'; cx.strokeStyle = '#0b0f1c'; cx.lineWidth = 3;
      cx.beginPath(); cx.moveTo(-8, 4); cx.lineTo(8, 4); cx.lineTo(0, 16); cx.closePath(); cx.stroke(); cx.fill();   // arrow pointing down at the head
      rr(-19, -16, 38, 18, 6); cx.fill(); cx.stroke();
      cx.fillStyle = '#fff'; cx.font = '900 12px system-ui'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('YOU', 0, -6.5);
      cx.restore();
    }
  }
  if((G.cfg.size || 1) > 1) G.f.forEach(f => {   // team match: allies (green) and enemies (red) show their health above their head; only YOUR bar is in the corner
  if(f.idx === G.me || f.dead) return;
  const bw = 46, bx = f.x - bw / 2, by = f.y - f.h - 30, r = Math.max(0, Math.min(1, f.fc ? f.fc.hp / f.fc.max : f.hp / f.max));
  cx.save(); if(f.inv > 0 && Math.floor(G.t * 20) % 2) cx.globalAlpha = .6;
  cx.fillStyle = 'rgba(0,0,0,.55)'; cx.fillRect(bx - 1, by - 1, bw + 2, 7);
  cx.fillStyle = f.team === G.f[G.me].team ? '#4cd97b' : '#ff4d5e'; cx.fillRect(bx, by, bw * r, 5);
  if(f.bar > 0){ cx.fillStyle = '#7fd0ff'; cx.fillRect(bx, by + 5, bw * Math.min(1, f.bar / f.max), 2); }   // barrier
  if(G.mode !== 'sparring'){ cx.fillStyle = '#fff'; for(let i = 0; i < f.stocks; i++){ cx.beginPath(); cx.arc(f.x - (f.stocks - 1) * 3.5 + i * 7, by - 5, 2, 0, 7); cx.fill(); } }   // stocks left
  cx.restore();
});

  G.f.forEach(f => { const a = Characters.artOf(f.c.id); if(a.fx){ cx.save(); a.fx(cx, f, G.t, G); cx.restore(); } });   // ...and over them (the claw, the fingers)
  G.f.forEach(f => {   // PHANTOM ONSLAUGHT: shadow chains (from each shadow to the target, wrapping it) + the shadows themselves (art.js clone())
    const S = f.onsl; if(!S) return; const ca = Characters.artOf(f.c.id).clone, o = S.target, tx = S.cxo, ty = S.cyo - o.h / 2;
    if(S.chainK > 0){
      const e = S.chainK * S.chainK * (3 - 2 * S.chainK);
      cx.save(); cx.lineCap = 'round';
      S.copies.forEach(c => {
        const x1 = c.px, y1 = c.py - 26, x2 = x1 + (tx - x1) * e, y2 = y1 + (ty - y1) * e, sag = 10 * (1 - e) + 2;
        cx.beginPath(); cx.moveTo(x1, y1); cx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + sag, x2, y2);
        cx.strokeStyle = 'rgba(120,110,255,.35)'; cx.lineWidth = 6; cx.stroke();
        cx.strokeStyle = '#14172b'; cx.lineWidth = 3.4; cx.stroke();
        cx.strokeStyle = '#b9bcff'; cx.lineWidth = 1.6; cx.setLineDash([3, 4]); cx.stroke(); cx.setLineDash([]);
      });
      const n = Math.ceil(e * 5);                                    // coils wrap the target one by one
      for(let i = 0; i < n; i++){
        const yy = ty - o.h * .4 + i * o.h * .2, sw = i % 2 ? -1 : 1;
        cx.strokeStyle = '#14172b'; cx.lineWidth = 4.5; cx.beginPath(); cx.ellipse(tx, yy, 17, 4.5, sw * .28, 0, 7); cx.stroke();
        cx.strokeStyle = '#8f95ff'; cx.lineWidth = 1.6; cx.beginPath(); cx.ellipse(tx, yy, 17, 4.5, sw * .28, 0, Math.PI); cx.stroke();
      }
      cx.restore();
    }
    if(!ca) return;
    S.copies.forEach((c, i) => {
      if(c.a <= .02) return;
      if(Math.hypot(c.px - c.ppx, c.py - c.ppy) > 9){ cx.save(); cx.globalAlpha = c.a * .5; cx.strokeStyle = '#c9d0ff'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(c.ppx, c.ppy - 26); cx.lineTo(c.px, c.py - 26); cx.stroke(); cx.restore(); }   // speed streak while jumping
      const hold = S.t >= S.tC;
      cx.save(); ca(cx, {x:c.px, y:c.py, face:Math.sign(tx - c.px) || 1, a:c.a * (S.d.cloneA || .85), k:hold ? .25 + .1 * Math.sin(S.t * 14 + i) : .3, slash:true, sw:i & 1, seed:c.seed}, G.t); cx.restore();
    });
  });
  drawVerdictFx();
  G.cuts.forEach(q => {   // slash marks across the target
    const k = q.life / q.max, dx = Math.cos(q.a) * q.len / 2, dy = Math.sin(q.a) * q.len / 2;
    cx.save(); cx.globalAlpha = Math.min(1, k * 1.6); cx.lineCap = 'round';
    cx.strokeStyle = 'rgba(155,28,39,.9)'; cx.lineWidth = q.big ? 8 : 5; cx.beginPath(); cx.moveTo(q.x - dx, q.y - dy); cx.lineTo(q.x + dx, q.y + dy); cx.stroke();
    cx.strokeStyle = '#fff'; cx.lineWidth = q.big ? 3 : 2; cx.beginPath(); cx.moveTo(q.x - dx, q.y - dy); cx.lineTo(q.x + dx, q.y + dy); cx.stroke(); cx.restore();
  });
  // SLAUGHTERHOUSE: three chains whip out on curved paths, bite into the enemy, coil round them and haul them in; every chop rattles them (slChains simulates the ropes).
  G.f.forEach(f => {
    const S = f.slaughter; if(!S || !S.target || !S.chains) return;
    const o = S.target, ca = Characters.artOf('aftertaste');
    cx.save(); cx.lineCap = 'round';
    S.chains.forEach(c => {
      if(c.u == null) return;
      drawChain(c.rope, 1);
      if(c.u < 1){ if(ca.head) ca.head(cx, c.hx, c.hy, c.ha, .95, true); }   // the hook end while it flies
      else{   // the coil: link rings tighten round the body where the chain bit in
        const k = clampN((S.t - (c.lt || 0)) / .14, 0, 1), rx = o.w * .62 * (1 + (1 - k) * .9) + (S.kick > 0 ? 1.5 : 0);
        for(let j = 0; j < 2; j++){
          const yy = c.hy + (j - .5) * 7, sw = j ? -1 : 1;
          cx.strokeStyle = '#2b2f36'; cx.lineWidth = 5; cx.beginPath(); cx.ellipse(c.hx, yy, rx, 4.6, sw * .22, 0, 7); cx.stroke();
          cx.strokeStyle = '#b7bdc6'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(c.hx, yy, rx, 4.6, sw * .22, 0, Math.PI); cx.stroke();
        }
      }
    });
    cx.restore();
  });
  (G.wisps || []).forEach(w => { if(w.st !== 0 || Math.sin(w.a + w.t * 7) > 0) drawWisp(w); });
  (G.sh || []).forEach(s => {   // projectiles: the character's art.js shot() draws it, else a plain glowing ball
    cx.save(); const sa = Characters.artOf(s.id).shot;
    if(JUICE.on){ const spd = Math.hypot(s.vx || 0, s.vy || 0), pt = clampN((s.age ?? s.t ?? 1) / .14, 0, 1), pop = 1 + Math.sin(pt * Math.PI) * .3 * (1 - pt * .3), st = 1 + clampN(spd / 1800, 0, .3), an = Math.atan2(s.vy || 0, s.vx || 0); cx.translate(s.x, s.y); if(spd > 60) cx.rotate(an); cx.scale(pop * st, pop / Math.sqrt(st)); if(spd > 60) cx.rotate(-an); cx.translate(-s.x, -s.y); }   // JUICE: shots stretch along their flight and pop out when fired
    if(sa) sa(cx, s, G.t); else { cx.fillStyle = s.c.color; cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 7); cx.fill(); }
    cx.restore();
  });
  G.f.forEach(f => {   // hook + chain (art.js hook(cx, h, t) can draw it, else a plain line)
    const h = f.hk || (f.shd && (f.shd.ph === 0 || f.shd.ph === 1 || f.shd.ph === 5) ? f.shd : null); if(!h) return; const ha = Characters.artOf(f.c.id).hook;
    cx.save(); if(ha) ha(cx, h, G.t); else { cx.strokeStyle = '#aab0b7'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(h.ox, h.oy); cx.lineTo(h.x, h.y); cx.stroke(); cx.beginPath(); cx.arc(h.x, h.y, 6, 0, 7); cx.fillStyle = '#ddd'; cx.fill(); } cx.restore();
  });
  (G.dch || []).forEach(q => drawChain(q.R, Math.max(0, 1 - q.age / q.life)));   // cut / snapped chains falling
  drawShackles();                                                                  // Alaric: Verdant Shackles
  drawErrata2();                                                                   // Errata: Skip Frame ghosts, ACCESS DENIED windows
  drawErx();                                                                       // Errata: Null Edge slash arcs / tears / scars / waves
  const am = viewAim(), af = G.f[G.me], ad = am && slotDef(af, am.i);
  if(ad && ad.kind === 'replicate' && !am.cancel){   // Shadow Replication: summon = no aim line; teleport = ring on the shadow the aim picks
    if(af.shadows.length){
      const ax = am.drag ? am.ax : af.face, ay = am.drag ? am.ay : 0; let bi = 0, bs = -9;
      af.shadows.forEach((q, i) => { const dx = q.x - af.x, dy = q.y - af.y, L = Math.hypot(dx, dy) || 1, sc = (dx * ax + dy * ay) / L - L / 6000; if(sc > bs){ bs = sc; bi = i; } });
      const q = af.shadows[bi];
      cx.save(); cx.strokeStyle = 'rgba(180,170,255,.9)'; cx.lineWidth = 3; cx.setLineDash([7, 6]); cx.beginPath(); cx.moveTo(af.x, af.y - 26); cx.lineTo(q.x, q.y - 26); cx.stroke(); cx.setLineDash([]);
      cx.beginPath(); cx.ellipse(q.x, q.y - 26, 20, 34, 0, 0, 7); cx.stroke(); cx.restore();
    }
  }else if(ad && (ad.kind === 'natureroot' || ad.kind === 'singularity' || ad.kind === 'shadowstep' || ad.kind === 'wintergrasp' || ad.kind === 'crystalcoffin' || ad.kind === 'grandentrance' || ad.kind === 'beastleap' || ad.kind === 'dimimpale' || ad.kind === 'shatteredgravity' || ad.kind === 'skyfall' || ad.kind === 'bulletrain') && !am.cancel){   // ground-targeted: a marker on the ground spot (grey X = no valid spot)
    const o2 = foeOf(af), ax = am.drag ? am.ax : af.face, ay = am.drag ? am.ay : 0, mg = am.drag ? am.m : null;
    const sp = ad.kind === 'shadowstep' ? stepDest(af, o2, ad, ax, ay, mg) : groundAim(af, o2, ad, ax, ay, mg);
    cx.save(); cx.lineWidth = 3;
    if(sp){
      const rx = ad.kind === 'shadowstep' ? 20 : (ad.halfW || ad.blastR || ad.radius), ice = ad.kind === 'wintergrasp' || ad.kind === 'crystalcoffin', pu = .6 + .4 * Math.sin(G.t * 10);
      const zap = ad.kind === 'skyfall', gold = ad.kind === 'grandentrance' || ad.kind === 'beastleap', rain = ad.kind === 'bulletrain'; cx.strokeStyle = zap ? 'rgba(120,240,255,.95)' : rain ? 'rgba(255,160,60,.95)' : ice ? 'rgba(160,230,255,.95)' : gold ? 'rgba(255,212,121,.95)' : 'rgba(143,107,255,.9)'; cx.fillStyle = zap ? 'rgba(0,229,255,' + (.22 * pu) + ')' : rain ? 'rgba(255,100,30,' + (.25 * pu) + ')' : ice ? 'rgba(95,180,240,' + (.3 * pu) + ')' : gold ? 'rgba(194,59,91,' + (.3 * pu) + ')' : 'rgba(58,26,140,' + (.25 * pu) + ')'; cx.setLineDash([7, 6]); cx.beginPath(); cx.moveTo(af.x, af.y - af.h / 2); cx.lineTo(sp.x, sp.y - 4); cx.stroke(); cx.setLineDash([]);
      cx.beginPath(); cx.ellipse(sp.x, sp.y - 2, rx, rx * .28, 0, 0, 7); cx.fill(); cx.stroke();
      if(rain){   // Bullet Rain: show rain-drops pattern to signal the dense shrapnel width
        cx.save(); cx.globalAlpha = .55 * pu; cx.fillStyle = 'rgba(255,160,60,1)';
        for(let i = 0; i < 7; i++){ const rxi = sp.x - rx + (i + .5) / 7 * 2 * rx; cx.beginPath(); cx.moveTo(rxi, sp.y - 18); cx.lineTo(rxi - 1.5, sp.y - 2); cx.lineTo(rxi + 1.5, sp.y - 2); cx.closePath(); cx.fill(); }
        cx.restore();
      }
      if(ad.kind === 'singularity'){ cx.globalAlpha = .35; cx.beginPath(); cx.ellipse(sp.x, sp.y - 2, ad.radius, ad.radius * .28, 0, 0, 7); cx.stroke(); }   // outer ring = how far the pull reaches
    }else{
      const R = ad.range || 300, bx = af.x + ax * (mg == null ? .7 : Math.max(.25, mg)) * R, by = af.y - af.h / 2;
      cx.strokeStyle = 'rgba(190,190,200,.8)'; cx.beginPath(); cx.moveTo(bx - 9, by - 9); cx.lineTo(bx + 9, by + 9); cx.moveTo(bx + 9, by - 9); cx.lineTo(bx - 9, by + 9); cx.stroke();
    }
    cx.restore();
  }else if(ad && ad.kind === 'paintsplash' && !am.cancel){   // Paint Splash: the dotted arc of the big glob + a blot where it will land
    const ax = am.drag ? am.ax : af.face, ay = am.drag ? am.ay : 0, mm = Math.hypot(ax, ay) || 1, side = Math.abs(ax) > .12 ? Math.sign(ax) : af.face, L = splashLaunch(af, ad, ax / mm, ay / mm, side, 1), pts = [[L.x, L.y]], pu = .6 + .4 * Math.sin(G.t * 10);
    let px = L.x, py = L.y, vy = L.vy, end = null;
    for(let t = .03; t <= ad.range / ad.speed + .001; t += .03){
      const oy = py; vy += ad.grav * .03; px += L.vx * .03; py += vy * .03; pts.push([px, py]);
      if(vy > 0){ const p = G.P.find(q => px > q.x && px < q.x + q.w && oy <= q.y && py >= q.y); if(p){ pts[pts.length - 1] = [px, p.y]; end = [px, p.y]; break; } }
    }
    cx.save(); cx.strokeStyle = 'rgba(255,95,162,.9)'; cx.lineWidth = 3; cx.lineCap = 'round'; cx.setLineDash([3, 8]); cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.stroke(); cx.setLineDash([]);
    const e = end || pts[pts.length - 1], rr = ad.radius;
    cx.fillStyle = 'rgba(255,95,162,' + (.16 * pu) + ')'; cx.strokeStyle = 'rgba(255,95,162,.9)'; cx.lineWidth = 2; cx.beginPath(); cx.ellipse(e[0], end ? e[1] - 2 : e[1], rr, rr * (end ? .28 : .8), 0, 0, 7); cx.fill(); cx.stroke();
    cx.restore();
  }else if(ad && ad.kind === 'lobshot' && !am.cancel){   // Explosive Shot: dotted arc + landing marker (grey X = no ground there, the shell would fall away)
    const o2 = foeOf(af), a = lobAim(af, o2, ad, am.drag ? am.ax : af.face, am.drag ? am.ay : 0, am.drag ? am.m : null), pu = .6 + .4 * Math.sin(G.t * 10);
    cx.save(); cx.strokeStyle = 'rgba(255,170,60,.9)'; cx.lineWidth = 3; cx.setLineDash([3, 8]); cx.lineCap = 'round'; cx.beginPath();
    for(let i = 0; i <= 24; i++){ const t = a.T * i / 24; const px = a.sx + a.vx * t, py = a.sy + a.vy * t + .5 * ad.grav * t * t; i ? cx.lineTo(px, py) : cx.moveTo(px, py); }
    cx.stroke(); cx.setLineDash([]);
    if(a.ground){ cx.strokeStyle = 'rgba(255,170,60,.95)'; cx.fillStyle = 'rgba(255,106,26,' + (.2 * pu) + ')'; cx.lineWidth = 2.5; cx.beginPath(); cx.ellipse(a.tx, a.ty - 2, ad.radius, ad.radius * .28, 0, 0, 7); cx.fill(); cx.stroke(); cx.beginPath(); cx.arc(a.tx, a.ty - 2, 4, 0, 7); cx.fillStyle = 'rgba(255,200,120,.95)'; cx.fill(); }
    else{ cx.strokeStyle = 'rgba(190,190,200,.8)'; cx.beginPath(); cx.moveTo(a.tx - 9, a.ty - 9); cx.lineTo(a.tx + 9, a.ty + 9); cx.moveTo(a.tx + 9, a.ty - 9); cx.lineTo(a.tx - 9, a.ty + 9); cx.stroke(); }
    cx.restore();
  }else if(ad && (ad.kind === 'paintquake' || (ad.kind === 'superjump' && !af.shk) || ad.kind === 'trampoline') && !am.cancel){   // Paintquake / Super Jump: dotted HOP ARC (not shown while already in Bear's Shicka aim)
    const o2 = foeOf(af), ax = am.drag ? am.ax : af.face, ay = am.drag ? am.ay : 0, mg = am.drag ? am.m : null, g = groundAim(af, o2, ad, ax, ay, mg), pu = .6 + .4 * Math.sin(G.t * 10), sj = ad.kind === 'superjump' || ad.kind === 'trampoline', c1 = sj ? 'rgba(255,170,60,.95)' : 'rgba(255,95,162,.95)';
    cx.save(); cx.lineWidth = 3; cx.lineCap = 'round';
    if(g){
      const dist = Math.abs(g.x - af.x), H = sj ? (ad.kind === 'trampoline' ? tbGeom(af, g, ad).H : sjGeom(af, g, ad).H) : 70 + dist * .15 + Math.max(0, g.y - af.y) * .3;
      cx.strokeStyle = c1; cx.setLineDash([3, 8]); cx.beginPath();
      for(let i = 0; i <= 24; i++){ const k = i / 24, px = af.x + (g.x - af.x) * k, py = af.y + (g.y - af.y) * k - H * 4 * k * (1 - k); i ? cx.lineTo(px, py) : cx.moveTo(px, py); }
      cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = 'rgba(255,210,63,' + (.22 * pu) + ')'; cx.strokeStyle = c1; cx.lineWidth = 2.5;
      cx.beginPath(); cx.ellipse(g.x, g.y - 2, ad.radius || 24, (ad.radius || 24) * .28, 0, 0, 7); cx.fill(); cx.stroke();
      cx.beginPath(); cx.arc(g.x, g.y - 2, 4, 0, 7); cx.fillStyle = sj ? 'rgba(255,210,31,.95)' : 'rgba(47,208,196,.95)'; cx.fill();
    }else{
      const R = ad.range || 430, bx = af.x + ax * (mg == null ? .8 : Math.max(.25, mg)) * R, by = af.y - af.h / 2;
      cx.strokeStyle = 'rgba(190,190,200,.8)'; cx.beginPath(); cx.moveTo(bx - 9, by - 9); cx.lineTo(bx + 9, by + 9); cx.moveTo(bx + 9, by - 9); cx.lineTo(bx - 9, by + 9); cx.stroke();
    }
    cx.restore();
  }else if(ad && ad.kind === 'fallendescent' && !am.cancel){   // Fallen Descent: the white-gold landing seal where he will crash (grey X = a pit, nothing to land on)
    const o2 = foeOf(af), ax = am.drag ? am.ax : af.face, ay = am.drag ? am.ay : 0, mg = am.drag ? am.m : null, g = descentAim(af, o2, ad, ax, ay, mg), pu = .6 + .4 * Math.sin(G.t * 10);
    cx.save();
    if(g){
      drawDescentMarker(g.x, g.y, ad.radius, 1, pu, G.t * .6);
      cx.strokeStyle = 'rgba(255,244,200,.7)'; cx.lineWidth = 2; cx.setLineDash([3, 8]); cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(af.x, af.y - af.h); cx.lineTo(af.x, af.y - af.h - 90); cx.lineTo(g.x, g.y - 90); cx.lineTo(g.x, g.y - 8); cx.stroke(); cx.setLineDash([]);
    }else{
      const R = ad.range || 460, tx = clampN(af.x + ax * (mg == null ? .6 : clampN(mg, 0, 1)) * R, 30, W - 30), by = af.y - 6;
      cx.strokeStyle = 'rgba(190,190,200,.8)'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(tx - 9, by - 9); cx.lineTo(tx + 9, by + 9); cx.moveTo(tx + 9, by - 9); cx.lineTo(tx - 9, by + 9); cx.stroke();
    }
    cx.restore();
  }else if(ad && ad.aim && !am.cancel){   // aim preview while dragging a skill button: a dashed line the way the skill will go
    const rushK = ad.kind === 'rush', ax = am.drag ? am.ax : af.face, ay = am.drag ? am.ay : 0;
    const dx = rushK ? (Math.sign(ax) || af.face) : ax, dy = rushK ? 0 : ay, len = rushK ? ad.dist : (ad.range || ad.speed * ad.life), y0 = af.y - (rushK ? af.h / 2 : 34);
    cx.save(); cx.strokeStyle = 'rgba(255,170,60,.85)'; cx.fillStyle = 'rgba(255,170,60,.85)'; cx.lineWidth = 3; cx.setLineDash([9, 7]);
    cx.beginPath(); cx.moveTo(af.x, y0); cx.lineTo(af.x + dx * len, y0 + dy * len); cx.stroke(); cx.setLineDash([]);
    cx.beginPath(); cx.arc(af.x + dx * len, y0 + dy * len, 6, 0, 7); cx.fill(); cx.restore();
  }
  { const wi = worldIn(), ab = wi.bAim;   // RANGED BASIC AIM LINE: while you drag ATK (or aim with the mouse / keys) a dashed line shows where the shot will go and how far it flies
    if(ab && Ctl.held && af && !af.dead && rangedInfo(af).aim){
      const b = af.K.basic, steps = b.combo && b.combo.length ? b.combo : [b]; let len = 0, rad = 4;
      steps.forEach(st => { const sh = st.shot || b.shot; if(sh){ len = Math.max(len, sh.speed * (sh.life || 1.6)); rad = Math.max(rad, sh.r || 4); } });
      const hw = af.handW && af.handW.N, ox = hw ? hw.x : af.x + af.face * 22, oy = hw ? hw.y : af.y - 32, m = Math.hypot(ab.x, ab.y) || 1, dx = ab.x / m, dy = ab.y / m;
      len = Math.min(len || 500, 700);
      const ex = ox + dx * len, ey = oy + dy * len, pu = .7 + .3 * Math.sin(G.t * 14);
      cx.save(); cx.lineCap = 'round';
      const g = cx.createLinearGradient(ox, oy, ex, ey); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,.25)');
      cx.strokeStyle = 'rgba(0,0,0,.35)'; cx.lineWidth = 5; cx.setLineDash([10, 8]); cx.beginPath(); cx.moveTo(ox, oy); cx.lineTo(ex, ey); cx.stroke();   // dark under-line so it reads on any background
      cx.strokeStyle = g; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(ox, oy); cx.lineTo(ex, ey); cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = 'rgba(255,255,255,' + (.9 * pu) + ')'; cx.beginPath(); cx.arc(ex, ey, 5 + rad * .5, 0, 7); cx.fill();   // end of the shot's range
      cx.beginPath(); cx.arc(ox, oy, 6, 0, 7); cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = 2; cx.stroke();      // where the shot leaves
      cx.restore();
    } }
  drawVomitJet(); drawVerdicts(); drawHfx(); drawHands(); drawDescentOmen(); drawSkeletons(); drawIceZones(); drawErrZones(); drawSovFx(); drawErrataFx(); drawPaintStacks(); drawPaintFx(); drawIceAgeFront(); drawSkyZones(); drawStormClouds(); FulFx.drawFighters(); drawBolts(); drawLavaFront(); drawGiantShicka();
  G.waves.forEach(q => { const k = 1 - q.life / q.max; cx.globalAlpha = (1 - k) * .85; cx.strokeStyle = q.col || '#ffb347'; cx.lineWidth = 2 + 9 * (1 - k);
    cx.beginPath(); cx.arc(q.x, q.y, q.r * k, 0, 7); cx.stroke(); cx.globalAlpha = (1 - k) * .16; cx.fillStyle = q.fill || '#ff8a2a'; cx.fill(); });   // Total Extinction shockwave
  cx.globalAlpha = 1;
  G.parts.forEach(q => { if(q.v) return; cx.globalAlpha = Math.max(0, q.life * 2.5); cx.fillStyle = q.col; cx.fillRect(q.x, q.y, 5, 5); });   // (vomit sludge q.v is drawn earlier, under the fighters)
  G.rings.forEach(q => { const k = Math.max(0, 1 - q.life / .25); cx.globalAlpha = 1 - k; cx.strokeStyle = '#fff'; cx.lineWidth = 1 + 4 * (1 - k); cx.beginPath(); cx.arc(q.x, q.y, 10 + k * 34, 0, 7); cx.stroke(); });
  drawCfx(false);                                               // CFX: sparks, flashes, smoke, casings...
  cx.textAlign = 'center'; cx.lineWidth = 4; cx.strokeStyle = '#000';
  if(JUICE.on) drawVfx();                                        // JUICE: dust, sparks, rings, speed lines
  G.pops.forEach(q => {   // damage numbers: they POP (overshoot + wobble) and settle, then float up and fade
    const ag = Math.max(0, .8 - q.life), bn = JUICE.on && ag < .5 ? 1 + .6 * Math.exp(-ag * 8) * Math.cos(ag * 24) : 1, wob = JUICE.on ? Math.sin(ag * 22) * .16 * Math.exp(-ag * 7) : 0;
    cx.save(); cx.globalAlpha = Math.min(1, q.life * 3); cx.font = '900 ' + Math.round((JUICE.on ? 24 : 26 - 8 * Math.min(1, ag / .12)) * bn) + 'px system-ui'; cx.translate(q.x, q.y); cx.rotate(wob);
    cx.strokeText(q.txt, 0, 0); cx.fillStyle = '#ffe066'; cx.fillText(q.txt, 0, 0); cx.restore();
  });
  cx.globalAlpha = 1;
  flipText(false); cx.restore();
  drawSovHud();

const big = (G.cfg.size || 1) > 1;
G.f.forEach(f => {
  const i = G.net ? f.idx !== G.me : f.team === 1, w = big ? Math.min(210, view.w * .27) : Math.min(260, view.w * .34), x = i ? view.w - w - 12 : 12, y = 56 + (big ? (f.tslot || 0) * 38 : 0);
   
   if(big && f.idx !== G.me) return;
   const tag = G.net ? '' : big ? (f.idx === G.me ? 'YOU ' : f.team === 0 ? 'ALLY ' : 'FOE ') : (i ? 'P2 ' : 'P1 ');
    cx.save(); if(f.dead) cx.globalAlpha = .35;
    const vh = JUICE.on ? VIS[f.idx] : null; if(vh && vh.hud > 0){ cx.translate(x + w / 2, y + 6); cx.scale(1 + vh.hud * .03, 1 + vh.hud * .16); cx.translate(-(x + w / 2) + Math.sin(G.t * 80) * vh.hud * 5, -(y + 6)); }   // JUICE: the bar shakes and pulses when its fighter is hit
    cx.textAlign = i ? 'right' : 'left'; cx.fillStyle = '#fff'; cx.font = '700 ' + (big ? 12 : 13) + 'px system-ui';
    if(G.net){   // online: a blue YOU pill on your bar (left), a red OPP pill on the opponent's (right)
      cx.font = '700 13px system-ui'; const nw = cx.measureText(f.c.name).width, px = i ? x + w - nw - 42 : x, tx = i ? x + w : x + 42;
      cx.fillStyle = i ? '#ff4d5e' : '#3aa0ff'; rr(px, y - 22, 36, 16, 5); cx.fill();
      cx.fillStyle = '#fff'; cx.font = '900 10px system-ui'; cx.textAlign = 'center'; cx.fillText(i ? 'OPP' : 'YOU', px + 18, y - 10);
      cx.font = '700 13px system-ui'; cx.textAlign = i ? 'right' : 'left'; cx.fillText(f.c.name, tx, y - 8);
    }else cx.fillText(tag + f.c.name, i ? x + w : x, y - 8);
    cx.shadowColor = 'rgba(0,0,0,.85)'; cx.shadowBlur = 5;   // soft shadow behind the name / % / stocks
    hudBar(x - 2, y - 2, w + 4, 16, 'rgba(8,10,25,.72)', 8); cx.shadowBlur = 0;   // rounded dark track
    const r = Math.max(0, f.fc ? f.fc.hp / f.fc.max : f.hp / f.max);   // the Final Curtain beast shows ITS 600 HP here
    f.sh = f.sh === undefined ? r : Math.max(r, approach(f.sh, r, .006));   // white chip that drains behind the bar
    hudBar(i ? x + w * (1 - f.sh) : x, y, w * f.sh, 12, 'rgba(255,255,255,.85)', 6);
    cx.font = '700 ' + (big ? 13 : 15) + 'px system-ui'; cx.textAlign = i ? 'left' : 'right';     // HP percentage, opposite the name
    cx.fillText(Math.ceil(r * 100) + '%', i ? x : x + w, y - 8);
    cx.textAlign = i ? 'right' : 'left';
    const c1 = r > .5 ? '#7ff0a4' : r > .25 ? '#ffe083' : '#ff8a96', c2 = r > .5 ? '#2fbf62' : r > .25 ? '#e2a91b' : '#e0304a', hg = cx.createLinearGradient(0, y, 0, y + 12); hg.addColorStop(0, c1); hg.addColorStop(1, c2);   // glossy green / amber / red fill
    hudBar(i ? x + w * (1 - r) : x, y, w * r, 12, hg, 6);
    if(f.bar > 0){ const br = Math.min(1, f.bar / f.max); hudBar(i ? x + w * (1 - br) : x, y + 13, w * br, 3, '#7fd0ff', 1.5); }   // barrier = thin blue line under the bar
    cx.fillStyle = '#fff'; cx.font = (big ? 11 : 13) + 'px system-ui';
    cx.fillText(f.dead ? 'OUT' : G.mode !== 'sparring' ? '\u25CF'.repeat(Math.max(0, f.stocks)) : '\u221E', i ? x + w : x, y + (big ? 22 : 28));
    cx.restore();
  });
  cx.textAlign = 'center'; cx.fillStyle = 'rgba(255,255,255,.6)'; cx.font = '12px system-ui';
  cx.fillText((big ? G.cfg.size + 'v' + G.cfg.size + '  -  ' : '') + (G.mode === 'pvp' ? Net.label() : G.mode === 'ai' ? 'AI ' + G.cfg.difficulty.toUpperCase() : 'SPARRING (no win/loss)'), view.w / 2, G.net ? 54 : 22);   // (online: the wider MENU button sits at the top)
  drawCombo(); drawFinalCmd(); drawCine(); drawSceneName(); drawIntro();
}
// ---- COMBO COUNTER display: "N HITS" beside the attacker, in SCREEN space (drawn after the world restore, so the mirrored online view never flips it). It only READS f.cmb (host and guest alike).
// Size grows with the count, each new hit pops it, it dims while the timer runs low and fades out when the combo drops. v = f._cv = local pop / fade state (not synced).
let _cvLast = 0;
function drawCombo(){
  const now = performance.now(), dt = Math.min(.1, (now - (_cvLast || now)) / 1000); _cvLast = now;
  G.f.forEach(f => {
    const c = f.cmb; if(!c) return;
    const v = f._cv || (f._cv = {n:0, pop:0, a:0, side:1});
    if(c.n >= COMBO.min){ if(c.n > v.n) v.pop = 1; v.n = c.n; v.a = Math.min(1, c.t / COMBO.fade); }
    else if(v.n){ v.a -= dt / COMBO.fade; if(v.a <= 0){ v.n = 0; v.a = 0; } }
    v.pop = Math.max(0, v.pop - dt / .18);
    if(!v.n || f.dead) return;
    const e = f.cur, want = e ? (Math.sign(e.x - f.x) || 1) * (G._vm ? -1 : 1) : 1;   // which side of the screen the enemy is on: the counter goes on the other side, away from the damage numbers
    v.side += (-want - v.side) * Math.min(1, dt * 10);
    const k = Math.max(.7, Math.min(1.25, view.s)), px = Math.round((20 + Math.min(v.n, 30)) * k);
    const sx = view.ox + (G._vm ? W - f.x : f.x) * view.s, sy = view.oy + (f.y - f.h) * view.s;
    const x = Math.max(60, Math.min(view.w - 60, sx + v.side * 54 * k)), y = Math.max(px, sy - 30 * k);
    cx.save(); cx.globalAlpha = Math.max(0, Math.min(1, v.a)); cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.translate(x, y); const s = 1 + .3 * v.pop; cx.scale(s, s);
    cx.font = '800 ' + px + 'px system-ui'; cx.lineJoin = 'round'; cx.lineWidth = Math.max(3, px / 7); cx.strokeStyle = '#000'; cx.fillStyle = '#fff';
    const txt = v.n + ' HITS'; cx.strokeText(txt, 0, 0); cx.fillText(txt, 0, 0);
    cx.restore();
  });
}
function hudBar(x, y, w, h, fill, r){ if(w < .5) return; cx.fillStyle = fill; rr(x, y, w, h, Math.min(r, w / 2, h / 2)); cx.fill(); }   // rounded HUD bar piece
function drawIntro(){   // online match start: "YOU ARE BLUE - LEFT" (2 s) + 3-2-1 + FIGHT (screen space, never mirrored)
  if(!G.net) return;
  const w = view.w, h = view.h; cx.save(); cx.textAlign = 'center'; cx.textBaseline = 'middle';
  if(G.cd > 0){
    if(G.cd > 1){ const bw = Math.min(380, w * .8); cx.fillStyle = 'rgba(20,60,120,.88)'; rr(w / 2 - bw / 2, h * .2, bw, 44, 10); cx.fill(); cx.strokeStyle = '#3aa0ff'; cx.lineWidth = 3; cx.stroke(); cx.fillStyle = '#fff'; cx.font = '900 ' + Math.round(Math.min(22, w * .045)) + 'px system-ui'; cx.fillText((G.cfg.size || 1) > 1 ? 'YOUR TEAM IS ON THE LEFT' : 'YOU ARE BLUE - LEFT', w / 2, h * .2 + 23); }
    const k = G.cd - Math.floor(G.cd), sc = 1 + .5 * (1 - k); cx.font = '900 ' + Math.round(h * .26 * sc / 1.3) + 'px system-ui'; cx.globalAlpha = .35 + .65 * k; cx.lineWidth = 6; cx.strokeStyle = '#000'; cx.strokeText(String(Math.ceil(G.cd)), w / 2, h * .5); cx.fillStyle = '#fff'; cx.fillText(String(Math.ceil(G.cd)), w / 2, h * .5);
  }else if(G.cdZero != null && G.t - G.cdZero < .8){
    cx.globalAlpha = Math.max(0, 1 - (G.t - G.cdZero) / .8); cx.font = '900 ' + Math.round(h * .16) + 'px system-ui'; cx.lineWidth = 6; cx.strokeStyle = '#000'; cx.strokeText('FIGHT!', w / 2, h * .5); cx.fillStyle = '#ffd34d'; cx.fillText('FIGHT!', w / 2, h * .5);
  }
  cx.restore();
}

// skill buttons: a dark clockwise sweep (--cd = fraction of the cooldown left) shows the recharge, .cd = nothing ready (big seconds in the middle),
// data-n = charges ready (corner, only for multi-charge skills), .none = this hero has no skill in that slot, .rdy = flash when it becomes ready again
function syncBtns(){
  const f = G.f[G.me];
  [0, 1, 2].forEach(i => {
    const b = skBtns[i], d = slotDef(f, i);
    b.style.visibility = d ? '' : 'hidden';   // a hero with no skill in this slot shows no button
    let n = '', cd = false, frac = 0;
    if(d && f.fc && i < 2){ cd = !!f.fc.used[i]; frac = cd ? 1 : 0; n = cd ? 'USED' : ''; }   // the monster's skills: once per transformation, no cooldown timer
    else if(d){
      const t = i < 2 ? f.sk[i].cd : [f.uc], ready = t.filter(c => c <= 0).length, left = t.filter(c => c > 0), tot = d.recharge || d.cd || 5;
      cd = ready === 0;
      if(left.length) frac = Math.min(1, Math.min(...left) / tot);   // the charge that comes back first
      n = cd ? Math.ceil(Math.min(...left)) : (d.charges > 1 ? ready : '');
      if(d.toggle && f.stench) n = 'ON';
      if(d.kind === 'goo' && f.goo){ n = f.goo.kind === 'green' ? 'G' : 'P'; cd = false; frac = 0; }   // coated: shows which goo (G / P) until it is passed on
      if(d.kind === 'superjump' && f.shk){ n = f.shk.ph === 'aim' ? 'AIM' : ''; cd = false; frac = 0; }   // Bear II is running: AIM while he holds Shicka
      if(d.kind === 'replicate' && f.shadows.length){ n = f.shadows.length; cd = false; frac = 0; }   // shadows left (the button teleports)   // a toggle skill that is switched on
    }
    if(b.dataset.n !== String(n)) b.dataset.n = n;
    b.style.setProperty('--cd', frac.toFixed(3));
    if(b._cd && !cd && d){ b.classList.remove('rdy'); void b.offsetWidth; b.classList.add('rdy'); }   // flash: ready again
    b._cd = cd;
    b.classList.toggle('cd', cd); b.classList.toggle('none', !d);
  });
}
function loop(t){
  if(!G) return;
  raf = requestAnimationFrame(loop);
  const dt = Math.min(.033, (t - G.last) / 1000 || 0); G.last = t;
  try{
    if(G.net === 'guest') Net.guestFrame(dt);                      // online guest: no simulation, just inputs out + host snapshots in
    else{
      if(G.cine && !G.paused){ G.cine.t += dt; if(G.cine.t >= G.cine.dur) G.cine = null; }   // ultimate cutscene clock (real time)
      if(!G.paused){ if(G.hs > 0) G.hs -= dt; else { G.t += dt; if(!G.over){ if(G.cd > 0){ G.cd -= dt; if(G.cd <= 0){ G.cd = 0; G.cdZero = G.t; } Ctl.jump = Ctl.drop = Ctl.atk = false; Ctl.sk = [null, null, null]; if(G.net === 'host') G.f.forEach(f => { if(f.remote) Net.take(f.idx); }); } else update(G.cine ? dt * .3 : dt); } } }   // (cutscene = slow motion)   // online 3-2-1: the simulation waits, presses made meanwhile are thrown away   // G.hs = hit-stop (short freeze on heavy hits)
      if(G.net === 'host') Net.hostTick(dt);
    }
    if(G.over && $('#endBox').classList.contains('hide')) showEnd();   // (the guest learns the match is over from a snapshot)
    syncBtns(); draw();
  }catch(err){   // a bug shows its message on the canvas (and in the console) instead of a silent black screen
    console.error(err); flipText(false); cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#ff6b6b'; cx.font = '14px monospace'; String(err && err.stack || err).split('\n').slice(0, 6).forEach((l, i) => cx.fillText(l, 12, 24 + i * 18));
  }
}

$('#againBtn').onclick = () => { if(!G || G.net === 'guest') return; if(G.net === 'host') G.cfg.flip = !G.cfg.flip; startMatch(G.cfg); };   // online rematch: the two players swap world sides
$('#selBtn').onclick = () => G && G.net ? Net.lobby() : show('select');
addEventListener('resize', () => { if(G) fit(); });

// pause
function setPause(p){
  if(!G || G.over) return;
  if(G.net){ $('#pauseWrap').classList.toggle('hide', !p); Ctl.reset(); return; }   // online: the match cannot be frozen, the menu only offers QUIT
  G.paused = p; G.last = performance.now();
  $('#pauseWrap').classList.toggle('hide', !p);
  Ctl.reset(); Ctl.on = !p;
}
$('#pauseBtn').onclick = () => setPause(true);
$('#resumeBtn').onclick = () => setPause(false);
$('#restartBtn').onclick = () => G && startMatch(G.cfg);
addEventListener('keydown', e => {
  if(!G || e.repeat) return;
  const k = e.key.toLowerCase();
  if(k === 'i' && !G.over){ toggleInfo(); return; }
  if(k === 'escape' || k === 'p'){ if(!$('#infoWrap').classList.contains('hide')){ closeInfo(); return; } setPause(G.net ? $('#pauseWrap').classList.contains('hide') : !G.paused); }
});

// ---- SKILL INFO: the (i) button above the ultimate opens a side panel (overlay, not a modal). The match is frozen while it is open and continues when you close it.
//      Each row: name, type, cooldown, damage (shown for THIS opponent: same formula as a hit, ~ = rounded) and the text. Text = `desc` in the character's skills.js (optional), `type` overrides the type label.
const KIND_TYPE = {atv:'Ride - drives straight, knocks enemies away', trampoline:'Hop - hit launches him straight up', syntaxerror:'Aimed lob - code fragment', firewall:'Barrier - blocks projectiles', runtime:'Channel - sits and explodes', rewind:'Self - Mark + snap back', corruptedsector:'Ground target - Slow + lag zone', dimimpale:'Ground target - Mirror + Teleport', shatteredgravity:'Ground target - Pull zone', grandentrance:'Ground target - Stomp', beastleap:'Held aim - Leap + Shockwave', beasttantrum:'Grab - Smash left and right', nostrings:'Aimed - piercing line', wintergrasp:'Ground target - Launch + Frost', crystalcoffin:'Ground target - Immobilize', iceage:'Arena - Ultimate', shockwave:'Projectile', hook:'Homing chain hook - pulls the enemy', rush:'Dash - boxer cross', quake:'Area - Ultimate', flurry:'Rapid punches - Ultimate', singularity:'Ground target - Pull + Launch', shadowstep:'Teleport - Targeted', caress:'Targeted - Grab Ultimate', shadowhook:'Gap closer - Hook + backstab', replicate:'Teleport - shadows', onslaught:'Targeted - Ultimate', stench:'Toggle - aura', vomit:'Held key - acid jet + puddles', sniper:'Held key - aimed shot', lobshot:'Arc projectile - area blast', slaughterhouse:'Grab - Ultimate', marks:'Passive', lightningstep:'Transform - Invulnerable dash', skyfall:'Ground target - Lightning strikes', stormofruin:'Arena - Ultimate', sysoverride:'Arena - Ultimate', roller:'Held key - paint trail', paintbomb:'Held key - Charge + paint puddles', colorsweep:'Area - 360 sweep', paintquake:'Ground target - Hop + slam', masterpiece:'Area - Ultimate', ritual:'Held key - Fear aura', gravebound:'Ground wave - crawling hands', recoilescape:'Aerial repositioning - rear burst', bulletrain:'Ground target - Area denial', damned:'Summon - 3 Skeleton Warriors', fallendescent:'Sky Dive - Dark Shockwave', bouncy:'Passive - Landing shockwave', goo:'Buff - random goo, passed on by a punch', stomp:'Held key - Air dive (ATK in the air)', bigflap:'Held key - charged super jump + knockback', wingblast:'Aimed - contained shockwave', wingroll:'Aimed dash - Roll + wing strikes', goldentempest:'Arena - Ultimate', superjump:'Ground target - Super jump + aimed throw', giantshicka:'Arena - Ultimate', lavawave:'Ground wave - Lava pools', furnace:'Held key - needs a FULL heat bar', forgearmor:'Self buff - Armor + Heat', eruption:'Arena - Ultimate'};
const dmgNum = (f, o, m) => Math.round((10 + f.c.hp / 40) * 2.2 * (1 - armOf(o) / 50) * m);
function infoRows(){
  const f = G.f[G.me], o = foeOf(f), K = f.K, rows = [], B = K.basic;
  const cdTxt = d => d.charges > 1 ? d.charges + ' charges, ' + d.recharge + 's each' : d.cd != null ? d.cd + 's' : '-';
  const dmgTxt = d => d.kind === 'lobshot' && d.cluster ? '~' + dmgNum(f, o, d.dmg) + ' core / ~' + dmgNum(f, o, d.dmg * d.edge) + ' edge + ' + d.cluster.n + ' x ~' + dmgNum(f, o, d.cluster.dmg) : d.kind === 'recoilescape' && d.kick ? '~' + dmgNum(f, o, d.kick.dmg) + ' kick + ' + d.burst + ' x ~' + dmgNum(f, o, d.shot.dmg) : d.kind === 'bulletrain' && d.final ? '~' + dmgNum(f, o, d.dmg) + ' / bullet + ~' + dmgNum(f, o, d.final.dmg) + ' final shell' : d.kind === 'goldentempest' ? '~' + dmgNum(f, o, d.fdmg * d.feathers * d.flights + d.exdmg) + ' total (feathers + final dive)' : d.kind === 'wingroll' ? '~' + dmgNum(f, o, d.dmg * Math.ceil(d.dur / (d.rehit || .16)) + d.finDmg) + ' total (hits + finisher)' : d.kind === 'flurry' ? '~' + dmgNum(f, o, d.dmg * Math.round(d.duration / d.tick) + d.finDmg) + ' total (' + Math.round(d.duration / d.tick) + ' punches + finisher)' : d.kind === 'superjump' ? '~' + dmgNum(f, o, d.shot.dmg) : d.kind === 'goo' ? 'Purple ~' + Math.round(o.max * d.dps * d.dotDur) + ' over ' + d.dotDur + 's / Green -' + Math.round(d.slow * 100) + '% speed' : d.kind === 'finalcurtain' ? d.combo.map(c => c.fixed).join(' / ') + ' (beast, ' + d.combo.reduce((a, c) => a + c.fixed, 0) + ' total)' : d.kind === 'damned' ? '~' + dmgNum(f, o, .5) + ' / ~' + dmgNum(f, o, .7) + ' / ~' + dmgNum(f, o, 1.3) + ' (3 skeletons)' : d.kind === 'caress' ? '~' + dmgNum(f, o, d.strokes * d.tickDmg + d.finishDmg + d.slamDmg) + ' total' : d.kind === 'shadowstep' ? '-' : d.kind === 'skyfall' || d.kind === 'stormofruin' ? '~' + dmgNum(f, o, d.dmg) + ' / strike' : d.kind === 'lightningstep' ? '~' + dmgNum(f, o, d.dmg) + ' / hit' : d.tickDmg ? '~' + dmgNum(f, o, Math.floor((d.frenzy || 1.5) / (d.tick || .09)) * d.tickDmg + d.finishDmg) + ' total' : d.hits ? '~' + dmgNum(f, o, d.hits.reduce((a, h) => a + h.dmg, 0)) + ' total' : d.dps ? '~' + Math.round(o.max * d.dps) + '/s' : d.dmg ? '~' + dmgNum(f, o, d.dmg) : '-';
  rows.push({tag:'ATK', name:'Basic attack', type:B.combo ? B.combo.length + '-hit combo' : 'Basic attack', cd:'-', dmg:B.combo ? '~' + B.combo.map(c => dmgNum(f, o, c.dmg ?? B.dmg)).join(' / ') : '~' + dmgNum(f, o, B.dmg), desc:B.desc});
  if(K.passive) rows.push({tag:'PAS', name:K.passive.name, type:K.passive.type || 'Passive', cd:K.passive.cd ? K.passive.cd + 's' : '-', dmg:K.passive.dps ? '~' + Math.round(o.max * K.passive.dps) + '/s bleed' : '-', desc:K.passive.desc});
  if(B.unleash) rows.push({tag:'HOLD', name:B.unleash.name, type:'Held key - charge', cd:'-', dmg:'~' + dmgNum(f, o, B.unleash.base * 1.25) + ' - ~' + dmgNum(f, o, B.unleash.base * 2), desc:B.unleash.desc});
  if(B.portal) rows.push({tag:'HOLD', name:B.portal.name, type:'Held key - portals', cd:B.portal.cd, dmg:'-', desc:B.portal.desc});
  if(B.burst) rows.push({tag:'HOLD', name:B.burst.name, type:'Held key - 2 charge stages', cd:'-', dmg:'~' + dmgNum(f, o, B.burst.norm.dmg) + ' - ~' + dmgNum(f, o, B.burst.full.dmg), desc:B.burst.desc});
  if(K.hold) rows.push({tag:'HOLD', name:K.hold.name, type:K.hold.type || KIND_TYPE[K.hold.kind] || 'Held key', cd:K.hold.cd != null ? K.hold.cd + 's' : '-', dmg:K.hold.kind === 'ctrlz' ? '-' : K.hold.kind === 'stomp' ? '~' + dmgNum(f, o, K.hold.dmg + K.hold.dmgPx * 300) + ' (300 px fall)' : K.hold.kind === 'bigflap' ? '~' + dmgNum(f, o, K.hold.dmg) : K.hold.kind === 'furnace' ? '~' + dmgNum(f, o, K.hold.dmg) + ' blast + lava trail' : K.hold.shot ? '~' + dmgNum(f, o, K.hold.shot.dmg) : K.hold.dps ? '~' + Math.round(o.max * K.hold.dps) + '/s each' : '-', desc:K.hold.desc});
  K.skills.forEach((d, i) => d && d.name && rows.push({tag:i ? 'II' : 'I', name:d.name, type:d.type || KIND_TYPE[d.kind] || (d.aim ? 'Aimed skill' : 'Skill'), cd:cdTxt(d), dmg:dmgTxt(d), desc:d.desc}));
  const u = K.ultimate; if(u && u.name) rows.push({tag:'ULT', name:u.name, type:u.type || KIND_TYPE[u.kind] || 'Ultimate', cd:cdTxt(u), dmg:dmgTxt(u), desc:u.desc});
  if(u && u.beastSkills) u.beastSkills.forEach((d, i) => rows.push({tag:'M' + (i + 1), name:d.name, type:'Monster skill ' + (i ? 'II' : 'I') + ' - once per transformation', cd:'1x', dmg:d.kind === 'beasttantrum' ? d.hits.join(' / ') + ' (' + d.hits.reduce((a, b) => a + b, 0) + ' total)' : String(d.fixed), desc:d.desc}));   // Pellorin: the monster's own two skills
  return rows;
}
function openInfo(){
  if(!G || G.over) return;
  const list = $('#infoList'), mk = (t, c, x) => { const e = document.createElement(t); if(c) e.className = c; if(x != null) e.textContent = x; return e; };
  $('#infoName').textContent = G.f[G.me].c.name; list.textContent = '';
  infoRows().forEach(r => {
    const k = mk('div', 'ik'), top = mk('div', 'top'), st = mk('div', 'st2'), cd = mk('div'), dm = mk('div');
    top.append(mk('span', 'tag', r.tag), mk('span', 'nm2', r.name));
    cd.append(mk('span', '', 'CD'), r.cd); dm.append(mk('span', '', 'DMG'), r.dmg); st.append(cd, dm);
    k.append(top, mk('div', 'ty', r.type), st); if(r.desc) k.append(mk('p', 'ds', r.desc));
    list.append(k);
  });
  list.scrollTop = 0;
  if(!G.paused && !G.net){ G.paused = true; G.infoPaused = true; G.last = performance.now(); Ctl.reset(); Ctl.on = false; }
  $('#infoWrap').classList.remove('hide');
}
function closeInfo(silent){
  $('#infoWrap').classList.add('hide');
  if(G && G.infoPaused){ G.infoPaused = false; G.paused = false; G.last = performance.now(); Ctl.reset(); Ctl.on = true; }
}
function toggleInfo(){ $('#infoWrap').classList.contains('hide') ? openInfo() : closeInfo(); }
$('#infoBtn').onclick = toggleInfo; 
$('#infoClose').onclick = () => closeInfo();
$('#infoWrap').addEventListener('pointerdown', e => { if(e.target.id === 'infoWrap') closeInfo(); });   // tap outside the panel = close
checkMaps();   // dev check on load: every map is mirror-symmetric at every team size (throws otherwise)