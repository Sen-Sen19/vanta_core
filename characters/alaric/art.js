// ALARIC art - THE SILVER MOON SENTINEL (elven prince, forest guardian, master archer). Same shared ragdoll (body.js); only the LOOK + bow poses are here.
// Look: tall lean elf, youthful clean-shaven face with pale-green eyes and pointed ears, long silver hair (half-up, temple braids with silver beads) reaching mid-back,
//       thin silver circlet with a pale-blue gem, moonstone pendant. Silver + white + pale-blue royal armor, ASYMMETRIC: engraved silver pauldron on the near shoulder,
//       light white mantle on the far shoulder, silver bracers (fingers bare), belt with a pale-blue gem over a flowing white sash, knee-high silver boots. No hood, no cape.
// Weapon: ROYAL MOONLIGHT LONGBOW (silver-white limbs, gem at the grip, pale-blue energy along the limbs, the string glows when drawn) + diagonal back quiver with white-silver arrows.
// ARMS: the BOW is held in his LEFT hand (the FAR arm, tg.aF / tg.eF). The DRAW hand (grabs the arrow + stretches the string) is his RIGHT hand (the NEAR arm, tg.aN / tg.eN).
// Fighting: basic attack = 3 arrows (nock, draw to the cheek, release at p = C below = shot.p in skills.js, MUST match). Skill I (shockwave kind) = an aimed arrow, the bow follows the aim.
//   Weight: arrows 1 + 2 are quick and light, arrow 3 is the HEAVY full draw (deeper crouch, harder recoil, bigger flash, bigger arrow). Effects: moonlight motes gather on the nock, a flash + ring at the release, sparkles in the trail, a burst where the arrow lands (shotHit).
// WIND'S GUIDANCE (passive) + GALE PIERCER (held key): galeFx() = wind spiral / compressed air / aim line while he holds the key, galeArrow() = the wind spear, windSwirl() = the empowered arrow, windHitFx() = the gust. Numbers: skills.js, logic: arena.js.
// Hooks used: body, colors, farFront, spring, pose (relaxed bow carry), attack (draw + release), torso (tunic, chest plate, strap), foot (boot + thigh armor), behind (quiver, hair, mantle, glow),
//             front (sash, belt, bracers, pauldron, face, hair, circlet, pendant, bow, string, nocked arrow, draw + release effects), shot (the arrow in flight), shotHit (the burst when it lands).
// World tracking for arena.js: f.handW.N = the middle of the nocked arrow (where a basic arrow leaves the bow).
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const PI = Math.PI, OUT = '#0b0f1c';
  const K = (p, k) => Body.keys(p, k);

  // palette: silver + white + pale blue. Nothing else except skin, hair and the green of the eyes.
  const SIL = '#c9d3df', SIL_L = '#eef3f9', SIL_D = '#8f9db2', SIL_DD = '#5e6e86';
  const WHT = '#f1f5fa', WHT_D = '#cfd9e6';
  const BLU = '#8ec9ff', BLU_L = '#d9efff', BLU_D = '#4d86c4';
  const HAIR = '#d9e0ea', HAIR_L = '#f7faff', HAIR_D = '#a7b3c6';
  const SKIN = '#f2dfcd', SKIN_D = '#d8bda6', GREEN = '#a6e6bf';

  const LEN = 9, SHN = 1.5, SHF = -4, R = 5.4;     // arm bone length, shoulder x offsets (near / far), head radius (same as body: below)
  const C = [.5, .5, .52];                          // moment the arrow leaves the bow, per combo step = shot.p in skills.js (keep the same)
  let CUR = null;                                   // set by behind() (it always runs first): torso() / foot() get no fighter

  // ---------------- small drawing helpers (local space: origin = feet, x = forward, y = down) ----------------
  function poly(cx, pts, fill, lw){
    cx.beginPath(); pts.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.closePath();
    cx.fillStyle = fill; cx.fill(); cx.lineWidth = lw == null ? 1.2 : lw; cx.strokeStyle = OUT; cx.lineJoin = 'round'; cx.stroke();
  }
  function cap(cx, a, b, w, col, ow){                // outlined round capsule
    cx.lineCap = 'round'; cx.strokeStyle = OUT; cx.lineWidth = w + (ow == null ? 2.2 : ow); cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
    cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
  }
  function taper(cx, a, b, w0, w1, col, lw){          // outlined tapered strip a -> b (boot shaft, quiver)
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    poly(cx, [[a.x + nx * w0 / 2, a.y + ny * w0 / 2], [b.x + nx * w1 / 2, b.y + ny * w1 / 2], [b.x - nx * w1 / 2, b.y - ny * w1 / 2], [a.x - nx * w0 / 2, a.y - ny * w0 / 2]], col, lw);
  }
  const lp = (a, b, k) => ({x:a.x + (b.x - a.x) * k, y:a.y + (b.y - a.y) * k});
  function gem(cx, x, y, r, white){                    // small pale-blue gemstone with a glint
    cx.fillStyle = white ? '#fff' : BLU; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill(); cx.lineWidth = .8; cx.strokeStyle = OUT; cx.stroke();
    if(!white){ cx.fillStyle = BLU_L; cx.beginPath(); cx.arc(x - r * .3, y - r * .3, r * .38, 0, 7); cx.fill(); }
  }
  function crescent(cx, x, y, r, col){
    cx.save(); cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.clip();
    cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.arc(x + r * .5, y - r * .12, r * .82, 0, 7); cx.fillStyle = col; cx.fill('evenodd'); cx.restore();
  }
  // tapered cloth / hair strip hanging from `root`, swings by angle th (0 = straight down, + = forward), waves a little.
  function strip(cx, root, th, len, w0, w1, fill, edge, t, ph, wave, white, lw){
    const N = 7, pts = [{x:root.x, y:root.y, w:w0}];
    let x = root.x, y = root.y;
    for(let i = 1; i <= N; i++){ const s = i / N, a = th * (1 - .35 * s) + Math.sin(t * 5.2 + ph + s * 3) * .05 * s * wave; x += Math.sin(a) * len / N; y += Math.cos(a) * len / N; pts.push({x, y, w:w0 + (w1 - w0) * s}); }
    const L = [], Rr = [];
    pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)], tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l; L.push({x:q.x + nx * q.w / 2, y:q.y + ny * q.w / 2}); Rr.push({x:q.x - nx * q.w / 2, y:q.y - ny * q.w / 2}); });
    cx.beginPath(); cx.moveTo(L[0].x, L[0].y); L.forEach(q => cx.lineTo(q.x, q.y)); for(let i = N; i >= 0; i--) cx.lineTo(Rr[i].x, Rr[i].y); cx.closePath();
    cx.fillStyle = white ? '#fff' : fill; cx.fill(); cx.lineWidth = lw || 1.1; cx.strokeStyle = OUT; cx.lineJoin = 'round'; cx.stroke();
    if(!white && edge){ cx.strokeStyle = edge; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(Rr[1].x, Rr[1].y); for(let i = 2; i <= N; i++) cx.lineTo(Rr[i].x, Rr[i].y); cx.stroke(); }
  }

  // ---------------- CLOTH / HAIR STATE: low-pass of numbers the game already has (no extra physics). All angles: 0 = straight down, + = forward ----------------
  function cloth(f, t, S){
    const c = f.alr || (f.alr = {t, l:S.lean, h1:0, h2:0, h3:0, s1:0, s2:0, m:0, run:0, fall:0});
    const dt = clamp(t - c.t, 0, .05); c.t = t;
    if(dt > 0){
      const run = clamp((f.vx || 0) * f.face / 240, -1, 1), fall = clamp((f.vy || 0) / 900, -.3, 1);
      const dl = clamp((S.lean - c.l) / dt, -8, 8); c.l = S.lean;
      const A = f.A, shooting = f.atk > 0 && A && !A.skill, pp = shooting ? clamp(1 - f.atk / (A.time || .6), 0, 1) : 0, cc = C[(A && A.step) || 0] == null ? C[0] : C[(A && A.step) || 0];
      const pulse = shooting ? K(pp, [[cc - .03, 0], [cc + .04, 1], [cc + .32, 0]]) * ((A.step === 2) ? 1.5 : 1) : 0;                  // the release throws his hair + cloth forward
      const th = -run * .8 - S.lean * .3 - dl * .05 - fall * .15 + pulse * .55;
      c.h1 += (th - .05 + Math.sin(t * 1.9) * .03 - c.h1) * Math.min(1, dt * 7);
      c.h2 += (th * 1.15 - .12 + Math.sin(t * 1.5 + 1.3) * .035 - c.h2) * Math.min(1, dt * 5);
      c.h3 += (th * 1.3 - .02 + Math.sin(t * 2.3 + 2.1) * .04 - c.h3) * Math.min(1, dt * 4);
      c.s1 += (th * .8 + .08 + Math.sin(t * 2.2 + .6) * .03 - c.s1) * Math.min(1, dt * 8);
      c.s2 += (th * 1.1 - .22 + Math.sin(t * 1.7 + 1) * .035 - c.s2) * Math.min(1, dt * 6);
      c.m += (th * .9 - .1 + Math.sin(t * 2 + .3) * .03 - c.m) * Math.min(1, dt * 7);
      c.run = run; c.fall = fall;
    }
    return c;
  }

  // ---------------- WIND LOOKS (Wind's Guidance empowered arrow + Gale Piercer). Looks only: the numbers are in skills.js / arena.js ----------------
  // galeFx = what is drawn while he holds the key. The wind turns AROUND THE BOW (not round his body): sliding air rings spin down the bow's axis, streaks orbit the limbs, the bow glows, air is drawn into the arrow, and the aim line shows the shot.
  // Local space: origin = feet, x forward, y down. grip = centre of the bow, D = the aim direction (unit), the limbs run along the perpendicular.
  function galeFx(cx, f, st, S, grip, D, t){
    const k = st.k, rec = st.since >= 0, rdy = !!st.ready && !rec, a = rec ? clamp(1 - st.since * 1.8, 0, 1) : clamp(.15 + k * 1.3, 0, 1), pu = .5 + .5 * Math.sin(t * 18);
    const px = -D.y, py = D.x, rot = Math.atan2(py, px), Rb = 11 + 15 * k + (rdy ? 2 * pu : 0), spin = 5 + 9 * k, tip = {x:grip.x + D.x * 9, y:grip.y + D.y * 9};
    cx.save(); cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
    const bg = cx.createRadialGradient(grip.x, grip.y, 0, grip.x, grip.y, Rb * 1.9);                              // 1. the whole bow glows with the wind that is packed into it
    bg.addColorStop(0, 'rgba(232,251,255,' + (.28 * a + (rdy ? .12 * pu : 0)) + ')'); bg.addColorStop(.6, 'rgba(143,227,255,' + (.14 * a) + ')'); bg.addColorStop(1, 'rgba(143,227,255,0)');
    cx.fillStyle = bg; cx.beginPath(); cx.arc(grip.x, grip.y, Rb * 1.9, 0, 7); cx.fill();
    if(!rec){
      for(let i = 0; i < 4; i++){                                                                                  // 2. air rings slide down the bow's axis (behind the bow -> past the arrow) and spin, like a barrel of wind
        const u = (t * (.9 + 1.6 * k) + i / 4) % 1, c = {x:grip.x + D.x * (-16 + 38 * u), y:grip.y + D.y * (-16 + 38 * u)}, sc = Math.sin(u * PI), r0 = Rb * (.55 + .6 * sc);
        cx.strokeStyle = 'rgba(214,249,255,' + (.75 * a * sc) + ')'; cx.lineWidth = 1 + k * 1.3; cx.setLineDash([9, 6]); cx.lineDashOffset = -t * 90 * (i % 2 ? 1 : -1);
        cx.beginPath(); cx.ellipse(c.x, c.y, r0, r0 * .3, rot, 0, 7); cx.stroke();
      }
      cx.setLineDash([]);
      for(let i = 0; i < 9; i++){                                                                                  // 3. streaks of wind orbit the limbs: bright head + fading tail, brighter on the front half of the orbit
        const base = t * spin + i * .698;
        cx.beginPath();
        for(let j = 0; j <= 6; j++){ const an = base - j * .17, x = grip.x + px * Math.cos(an) * Rb * 1.05 + D.x * (Math.sin(an) * Rb * .38 - 3), y = grip.y + py * Math.cos(an) * Rb * 1.05 + D.y * (Math.sin(an) * Rb * .38 - 3); if(j) cx.lineTo(x, y); else cx.moveTo(x, y); }
        const fr = .5 + .5 * Math.sin(base); cx.strokeStyle = 'rgba(232,251,255,' + ((.25 + .55 * fr) * a) + ')'; cx.lineWidth = 1.2 + fr * (.6 + k); cx.stroke();
        const hx = grip.x + px * Math.cos(base) * Rb * 1.05 + D.x * (Math.sin(base) * Rb * .38 - 3), hy = grip.y + py * Math.cos(base) * Rb * 1.05 + D.y * (Math.sin(base) * Rb * .38 - 3);
        cx.fillStyle = 'rgba(255,255,255,' + (.8 * fr * a) + ')'; cx.beginPath(); cx.arc(hx, hy, 1 + fr * .9, 0, 7); cx.fill();
      }
    }
    const R = (4 + 13 * k) * (rec ? 1 + st.since * 1.6 : 1) + (rdy ? 2 * pu : 0);                               // 4. compressed air gathers at the arrow head + streaks are drawn into it
    const gg = cx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, R + 5); gg.addColorStop(0, 'rgba(240,253,255,' + (.75 * a) + ')'); gg.addColorStop(.5, 'rgba(143,227,255,' + (.35 * a) + ')'); gg.addColorStop(1, 'rgba(143,227,255,0)');
    cx.fillStyle = gg; cx.beginPath(); cx.arc(tip.x, tip.y, R + 5, 0, 7); cx.fill();
    if(!rec){
      for(let i = 0; i < 7; i++){
        const an = t * 2.4 + i * .897, ph = (t * 1.7 + i * .19) % 1, d0 = 8 + (34 - 22 * k) * (1 - ph), d1 = d0 * .55;
        cx.strokeStyle = 'rgba(220,250,255,' + (.55 * a * (1 - ph * .5)) + ')'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(tip.x + Math.cos(an) * d0, tip.y + Math.sin(an) * d0); cx.lineTo(tip.x + Math.cos(an) * d1, tip.y + Math.sin(an) * d1); cx.stroke();
      }
      const len = 640, g2 = cx.createLinearGradient(tip.x, tip.y, tip.x + D.x * len, tip.y + D.y * len);                // 5. aim line: faint + dashed while gathering, solid + pulsing when READY
      g2.addColorStop(0, 'rgba(232,251,255,' + (rdy ? .9 : .25 + .35 * k) + ')'); g2.addColorStop(1, 'rgba(143,227,255,0)');
      cx.strokeStyle = g2; cx.lineWidth = rdy ? 1.6 + pu * .8 : 1.1; cx.setLineDash(rdy ? [] : [7, 9]); cx.lineDashOffset = -t * 70;
      cx.beginPath(); cx.moveTo(tip.x, tip.y); cx.lineTo(tip.x + D.x * len, tip.y + D.y * len); cx.stroke(); cx.setLineDash([]);
      if(rdy){ for(let i = 0; i < 3; i++){ const q = 30 + i * 22 + ((t * 120) % 22), w = 4 - i; cx.strokeStyle = 'rgba(232,251,255,' + (.7 - i * .2) + ')'; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(tip.x + D.x * q - D.x * 5 + px * w, tip.y + D.y * q - D.y * 5 + py * w); cx.lineTo(tip.x + D.x * q, tip.y + D.y * q); cx.lineTo(tip.x + D.x * q - D.x * 5 - px * w, tip.y + D.y * q - D.y * 5 - py * w); cx.stroke(); } }
    }
    if(rdy){                                                                                                       // READY: a pulsing ring + sparkles on the BOW (not on him)
      cx.strokeStyle = 'rgba(191,245,230,' + (.4 + .45 * pu) + ')'; cx.lineWidth = 1.8; cx.beginPath(); cx.ellipse(grip.x, grip.y, Rb * 1.35, Rb * .5, rot, 0, 7); cx.stroke();
      for(let i = 0; i < 4; i++){ const an = t * 5 + i * 1.571; cx.fillStyle = 'rgba(255,255,255,' + (.5 + .5 * Math.sin(t * 20 + i)) + ')'; cx.beginPath(); cx.arc(grip.x + px * Math.cos(an) * Rb * 1.35 + D.x * Math.sin(an) * Rb * .5, grip.y + py * Math.cos(an) * Rb * 1.35 + D.y * Math.sin(an) * Rb * .5, 1.6, 0, 7); cx.fill(); }
    }
    if(rec){                                                                                                       // the release: pressure rings leave the bow along the shot + the wind that was circling is thrown forward
      for(let i = 0; i < 3; i++){ const u = clamp(st.since * 2.2 - i * .15, 0, 1); if(u <= 0 || u >= 1) continue; const c = {x:tip.x + D.x * u * 70, y:tip.y + D.y * u * 70}, r0 = Rb * (.6 + u * 1.2); cx.strokeStyle = 'rgba(232,251,255,' + (.8 * (1 - u)) + ')'; cx.lineWidth = 2.2 * (1 - u) + .4; cx.beginPath(); cx.ellipse(c.x, c.y, r0, r0 * .32, rot, 0, 7); cx.stroke(); }
      cx.strokeStyle = 'rgba(232,251,255,' + (.7 * a) + ')'; cx.lineWidth = 1.2; for(let i = 0; i < 8; i++){ const sd = (i - 3.5) * .22 * Rb, l0 = 8 + st.since * 120, l1 = l0 + 22 + (i % 3) * 8; cx.beginPath(); cx.moveTo(grip.x + px * sd + D.x * l0, grip.y + py * sd + D.y * l0); cx.lineTo(grip.x + px * sd + D.x * l1, grip.y + py * sd + D.y * l1); cx.stroke(); }
    }
    cx.restore();
  }
  // Verdant Shackles arrow: a green-gold enchanted arrow with a leafy wind trail (looks only)
  function shackleArrow(cx, s, t){
    const ang = Math.atan2(s.vy || 0, s.vx), tail = 170;
    cx.save(); cx.translate(s.x, s.y); cx.rotate(ang); cx.globalCompositeOperation = 'lighter';
    const g = cx.createLinearGradient(0, 0, -tail, 0); g.addColorStop(0, 'rgba(255,230,120,.85)'); g.addColorStop(.4, 'rgba(123,224,122,.4)'); g.addColorStop(1, 'rgba(123,224,122,0)');
    cx.fillStyle = g; cx.beginPath(); cx.moveTo(-6, -2.4); cx.lineTo(-tail, -.3); cx.lineTo(-tail, .3); cx.lineTo(-6, 2.4); cx.closePath(); cx.fill();
    for(let i = 0; i < 6; i++){ const ph = (t * 4 + i * .17) % 1, x = -10 - ph * tail * .8, y = Math.sin(i * 2.3 + t * 14) * (3 + ph * 6); cx.globalAlpha = (1 - ph) * .9; cx.fillStyle = i % 2 ? '#7be07a' : '#ffd86b'; cx.beginPath(); cx.ellipse(x, y, 2.6, 1.2, y * .2, 0, 7); cx.fill(); }   // leaf-shaped motes
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; cx.shadowColor = '#b8f08a'; cx.shadowBlur = 10;
    arrowShape(cx, -15, 15, false, true); cx.shadowBlur = 0; cx.restore();
  }
  // the Gale Piercer arrow in flight: a long thin spear of wind with a compressed-air sheath and spiralling wisps. s.emp = empowered by Wind's Guidance (longer, brighter, mint). s.x,s.y = the middle.
  function galeArrow(cx, s, t){
    const ang = Math.atan2(s.vy || 0, s.vx), emp = !!s.emp, tail = emp ? 640 : 500, w = emp ? 3.4 : 2.5;
    cx.save(); cx.translate(s.x, s.y); cx.rotate(ang); cx.globalCompositeOperation = 'lighter';
    const sh = cx.createLinearGradient(0, 0, -tail * .7, 0); sh.addColorStop(0, 'rgba(143,227,255,.32)'); sh.addColorStop(1, 'rgba(143,227,255,0)');
    cx.fillStyle = sh; cx.beginPath(); cx.moveTo(8, -w * 3.2); cx.lineTo(-tail * .7, -w * .3); cx.lineTo(-tail * .7, w * .3); cx.lineTo(8, w * 3.2); cx.closePath(); cx.fill();       // compressed-air sheath
    const g = cx.createLinearGradient(0, 0, -tail, 0); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.25, emp ? 'rgba(191,245,230,.7)' : 'rgba(190,240,255,.65)'); g.addColorStop(1, 'rgba(143,227,255,0)');
    cx.fillStyle = g; cx.beginPath(); cx.moveTo(10, -w); cx.lineTo(-tail, -w * .1); cx.lineTo(-tail, w * .1); cx.lineTo(10, w); cx.closePath(); cx.fill();                          // the bright core of the trail
    for(let wv = 0; wv < 3; wv++){                                                                                                                                                  // spiral wisps round the shaft
      cx.beginPath();
      for(let i = 0; i <= 26; i++){ const u = i / 26, x = -6 - u * tail * .8, y = Math.sin(u * 17 + t * 34 + wv * 2.094) * (2.5 + u * 8) * (emp ? 1.3 : 1); if(i) cx.lineTo(x, y); else cx.moveTo(x, y); }
      cx.strokeStyle = 'rgba(232,251,255,' + (emp ? .5 : .4) + ')'; cx.lineWidth = 1; cx.stroke();
    }
    cx.shadowColor = emp ? '#bff5e6' : '#8fe3ff'; cx.shadowBlur = 14;
    cx.fillStyle = '#ffffff'; cx.beginPath(); cx.moveTo(26, 0); cx.lineTo(4, -w * 1.6); cx.lineTo(-14, -w * .5); cx.lineTo(-14, w * .5); cx.lineTo(4, w * 1.6); cx.closePath(); cx.fill();   // spear head
    cx.shadowBlur = 0; cx.restore();
  }
  // an EMPOWERED basic arrow (Wind's Guidance): two wisps spiral round the shaft and the head glows pale green-white. Drawn inside shot()'s rotated frame (origin = middle of the arrow, +x = forward).
  function windSwirl(cx, s, t, len, tail){
    cx.save(); cx.globalCompositeOperation = 'lighter';
    for(let wv = 0; wv < 2; wv++){
      cx.beginPath();
      for(let i = 0; i <= 18; i++){ const u = i / 18, x = -len * .4 - u * tail * .75, y = Math.sin(u * 13 + t * 30 + wv * PI) * (2 + u * 5); if(i) cx.lineTo(x, y); else cx.moveTo(x, y); }
      cx.strokeStyle = 'rgba(232,251,255,.6)'; cx.lineWidth = 1; cx.stroke();
    }
    const gg = cx.createRadialGradient(len * .4, 0, 0, len * .4, 0, 17); gg.addColorStop(0, 'rgba(232,251,255,.65)'); gg.addColorStop(.6, 'rgba(191,245,230,.25)'); gg.addColorStop(1, 'rgba(191,245,230,0)');
    cx.fillStyle = gg; cx.beginPath(); cx.arc(len * .4, 0, 17, 0, 7); cx.fill();
    cx.restore();
  }
  // the gust where a wind arrow lands (empowered arrow / every enemy the Gale Piercer passes): a wider pale ring + wind streaks
  function windHitFx(s, G){
    const x = s.x, y = s.y, gl = s.kind === 'gale', big = s.wind ? 1 : 0, d = Math.sign(s.vx) || 1;
    G.waves.push({x, y, r:(gl ? 40 : 34) + big * (gl ? 26 : 22), life:.3, max:.3, col:'#e8fbff', fill:'#7fd6f0'});
    const n = 8 + big * 8; for(let i = 0; i < n; i++){ const an = (i / n) * 6.28 + Math.random() * .3, sp = 220 + Math.random() * (260 + big * 220); G.parts.push({x, y, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, life:.28 + Math.random() * .2, col:i % 3 ? '#e8fbff' : (i % 2 ? '#8fe3ff' : '#bff5e6')}); }
    if(gl) for(let i = 0; i < 6; i++) G.parts.push({x, y:y + (Math.random() - .5) * 18, vx:Math.cos(Math.atan2(s.vy || 0, s.vx)) * (500 + Math.random() * 500) + (Math.random() - .5) * 120, vy:Math.sin(Math.atan2(s.vy || 0, s.vx)) * (500 + Math.random() * 500) + (Math.random() - .5) * 120, life:.22, col:'#ffffff'});   // streaks fly on along the arrow's line
  }

  // ---------------- BOW STATE + POSES ----------------
  // stateOf(p, A): what the archery looks like at swing progress p. phi = aim elevation (0 = level, + = up). mN = how much the BOW arm follows the aim pose (0..1), mF = how much the DRAW arm does.
  // (mN / mF are named after the old layout; mN = bow arm = far arm now, mF = draw arm = near arm now.)
  // L = how far behind the grip the draw hand is (px). nocked = arrow on the string. since = progress after the release.
  function stateOf(p, A){
    if(A.skill === 'gale'){                           // HELD KEY GALE PIERCER (A.gale = f.gale from arena.js galeStep): gather wind, aim in ANY direction (S.ang = world angle, + = up), release
      const S = A.gale || {t:0, k:0, kn:1, ph:'aim', rt:0, ang:0}, rec = S.ph === 'recover', ea = S.k || 0, kn = S.kn == null ? 1 : S.kn;
      return {skill:true, gale:true, phi:Math.atan2(Math.sin(S.ang || 0), Math.abs(Math.cos(S.ang || 0))), c:0, p, t:S.t || 0, k:ea * ea * (3 - 2 * ea), ready:!!S.ready,
              tsec:rec ? S.rt * .4 : 0, since:rec ? S.rt : -1, mN:rec ? 1 : kn, mF:rec ? K(S.rt, [[0, 1], [.6, 1], [1, 0]]) : kn,
              L:rec ? K(S.rt, [[0, 16], [.3, 8], [1, 5]]) : 3 + 13 * ea * ea * (3 - 2 * ea), nocked:!rec, kick:rec ? K(S.rt, [[0, 0], [.08, 1], [.5, 0]]) : 0};
    }
    if(A.skill === 'shockwave' || A.skill === 'shackle' || A.skill === 'ricochet' || A.skill === 'elvenbarrage'){   // SKILL I: the arrow leaves at once; the bow holds the aim, the draw hand is flung back
      return {skill:true, phi:(A.aimA == null ? PI / 2 : A.aimA) - PI / 2, c:0, p, tsec:p * (A.time || .4), since:p,
              mN:K(p, [[0, 1], [.7, 1], [1, 0]]), mF:K(p, [[0, 1], [.3, 0], [1, 0]]), L:20, nocked:false};
    }
    if(A.skill) return null;                          // skills with no archer pose yet: the idle bow carry
    const step = A.step || 0, c = C[step] == null ? C[0] : C[step], hv = step === 2 ? 1 : 0;       // hv = the HEAVY arrow (third)
    return {skill:false, phi:A.aimOn && A.aimEl != null ? clamp(A.aimEl, -1.25, 1.35) : 0, c, p, step, hv,   // phi = the AIM elevation of an aimed basic arrow (arena.js sets A.aimOn / A.aimEl); a plain tap stays 0 = level, as before
            tsec:Math.max(0, p - c) * (A.time || .6), since:p - c,
            mN:K(p, [[0, 0], [.16, 1], [.8, 1], [1, 0]]), mF:K(p, [[0, 0], [.06, 1], [1, 1]]),      // the draw arm stays on the job for the WHOLE shot (no hand-off to the idle pose = no whip round)
            L:K(p, [[0, 3], [.3, 3], [c - .04, 13 + hv * 1.5], [c, 13 + hv * 1.5], [c + .06, 14 + hv * 2], [1, 14 + hv * 2]]), nocked:p > .3 && p < c,
            carry:(p > .06 && p < .3) || p > c + .12};                                              // carry = an arrow is held in the draw hand (not on the string yet / again)
  }
  // joint angles: the BOW arm (far shoulder, his left) points up the aim (raised so the arrow flies at head height),
  // the DRAW arm (near shoulder, his right) is solved with a 2-bone IK so its hand lands on the nock.
  // returns {aB, eB} = bow arm shoulder / elbow, {aD, eD} = draw arm shoulder / elbow.
  function aimJoints(phi, L){
    const aB = PI / 2 + phi + .1, eB = .04;          // bow arm just above level: the arrow flies at chest height and the arms stay below his face
    const hx = SHF + Math.sin(aB) * LEN + Math.sin(aB + eB) * LEN, hy = Math.cos(aB) * LEN + Math.cos(aB + eB) * LEN;      // bow hand, relative to the body centre line
    const tx = hx - Math.cos(phi) * L - SHN, ty = hy + Math.sin(phi) * L;                                                    // nock, relative to the NEAR shoulder (draw arm)
    const d = Math.min(Math.hypot(tx, ty), 2 * LEN - .05), th = Math.atan2(tx, ty), be = Math.acos(clamp(d / (2 * LEN), 0, 1));
    let aD = th + be; aD = ((aD + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;       // elbow swings back / up (the natural way round)
    return {aB, eB, aD, eD:-2 * be};
  }
  // DRAW HAND PATH (basic arrows). The hand is moved as a POINT (relative to the near shoulder) and the arm is solved with an ELBOW-DOWN 2-bone IK,
  // so the upper arm only ever swings a little under the shoulder (-1.4 .. +.8 rad) and can NEVER wrap round over his head.
  //   draw -> release -> flick back -> REACH TO THE QUIVER -> grab an arrow -> bring it back to the string (ready for the next arrow)
  const bowH = (phi = 0) => { const aB = PI / 2 + phi + .1, eB = .04; return {x:SHF + Math.sin(aB) * LEN + Math.sin(aB + eB) * LEN, y:Math.cos(aB) * LEN + Math.cos(aB + eB) * LEN}; };   // the bow hand for an aim elevation phi (+ = up); same maths as aimJoints
  const NOCK = (L, phi = 0) => { const b = bowH(phi); return {x:b.x - Math.cos(phi) * L - SHN, y:b.y + Math.sin(phi) * L}; };   // the string, drawn back L px ALONG THE AIM (phi = 0: straight back, as before)
  // QUIVER: mouth position relative to the shoulder (kept close enough that the draw arm, 18 px, can reach the arrow tops). QDIR = axis of the quiver, pointing up and back.
  const QB = {x:-12.5, y:-5.4}, QDIR = (() => { const dx = QB.x - -2.4, dy = QB.y - 14.3, l = Math.hypot(dx, dy); return {x:dx / l, y:dy / l}; })();
  const QANG = Math.atan2(-QDIR.y, -QDIR.x);            // angle of an arrow sitting in the quiver (head down into it, fletching at the top)
  // the hand grabs the fletched TOP of the arrows (above the mouth), pulls it UP and out, then brings it over the shoulder down to the string
  const QUIV = {x:QB.x + QDIR.x * 1.5 - SHN, y:QB.y + QDIR.y * 1.5}, PULL = {x:-9.5, y:-12.2}, ARC = {x:-2, y:-7.5};
  function handAt(p, s){
    const c = s.c, ph = s.phi || 0, e0 = NOCK(13 + s.hv * 1.5, ph), n0 = NOCK(3, ph);
    if(p < .3) return {x:K(p, [[0, QUIV.x], [.1, QUIV.x], [.18, PULL.x], [.24, ARC.x], [.3, n0.x]]), y:K(p, [[0, QUIV.y], [.1, QUIV.y], [.18, PULL.y], [.24, ARC.y], [.3, n0.y]])};   // the arrow comes OUT OF THE QUIVER: hand grabs the top of the arrows, pulls it UP and out, carries it over the shoulder to the string
    if(p < c) return NOCK(s.L, ph);                                                                                                                                  // nock + draw
    return {x:K(p, [[c, e0.x], [c + .13, QUIV.x], [1, QUIV.x]]), y:K(p, [[c, e0.y], [c + .13, QUIV.y], [1, QUIV.y]])};                                           // release -> hand goes straight back to the quiver for the next arrow
  }
  function ikDown(tx, ty){
    const d = clamp(Math.hypot(tx, ty), 1, 2 * LEN - .05), ux = (tx || 1e-3) / Math.max(Math.hypot(tx, ty), 1e-3), uy = ty / Math.max(Math.hypot(tx, ty), 1e-3), h = Math.sqrt(LEN * LEN - d * d / 4);
    let nx = -uy, ny = ux; if(ny < 0){ nx = -nx; ny = -ny; }                      // elbow always BELOW the shoulder-hand line
    const hx = ux * d, hy = uy * d, ex = hx / 2 + nx * h, ey = hy / 2 + ny * h;
    const a = Math.atan2(ex, ey), fa = Math.atan2(hx - ex, hy - ey);
    const fb = ((fa + 1.5 * PI) % (2 * PI) + 2 * PI) % (2 * PI) - 1.5 * PI;      // forearm angle kept in ONE fixed range: hanging (idle) -> quiver -> string -> cheek are all the SHORT way round, never a full turn
    const e = fb - a;               // keep the elbow angle in one fixed range (no jump)
    return {a, e};
  }
  const FF = f => f.atk > 0 && !!f.A && !(f.stun > 0) && (!f.A.skill || f.A.skill === 'shockwave' || f.A.skill === 'shackle' || f.A.skill === 'ricochet' || f.A.skill === 'elvenbarrage' || f.A.skill === 'gale');   // true while the draw arm (near) is over the bow / string

  // ---------------- bracer / armor pieces ----------------
  function bracer(cx, arm, far, white){
    const a = lp(arm.el, arm.hand, .22), b = lp(arm.el, arm.hand, .8);
    cap(cx, a, b, 5.2, white ? '#fff' : (far ? SIL_D : SIL), 2);
    if(white) return;
    const n = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / n, ny = (b.x - a.x) / n, w = lp(a, b, .92), e = lp(a, b, .08);
    cx.lineCap = 'round'; cx.strokeStyle = far ? SIL_DD : SIL_L; cx.lineWidth = .7; cx.beginPath(); cx.moveTo(lp(a, b, .12).x + nx * 1.2, lp(a, b, .12).y + ny * 1.2); cx.lineTo(lp(a, b, .88).x + nx * 1.2, lp(a, b, .88).y + ny * 1.2); cx.stroke();
    cx.strokeStyle = far ? BLU_D : BLU; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(w.x + nx * 2.2, w.y + ny * 2.2); cx.lineTo(w.x - nx * 2.2, w.y - ny * 2.2); cx.stroke();       // pale-blue band at the wrist
    cx.beginPath(); cx.moveTo(e.x + nx * 2.4, e.y + ny * 2.4); cx.lineTo(e.x - nx * 2.4, e.y - ny * 2.4); cx.stroke();
  }
  function pauldron(cx, S, white, arm, sc){            // shoulder cap: a small shell that wraps the TOP of the upper arm and turns exactly with it (always joined to the arm)
    arm = arm || S.aN; sc = sc || 1;
    const s = arm.s || S.sh, el = arm.el;
    cx.save(); cx.translate(s.x, s.y);
    cx.rotate(Math.atan2(el.y - s.y, el.x - s.x) - PI / 2);                  // local +y = along the upper arm (shoulder -> elbow), local -y = up over the shoulder
    cx.scale(sc, sc); cx.lineJoin = 'round'; cx.lineCap = 'round';
    // lower lame: a narrower plate that slides out from under the shell (gives it armor-plate layers)
    cx.beginPath(); cx.moveTo(-2.9, 4); cx.lineTo(-2.6, 6.5); cx.quadraticCurveTo(0, 7.5, 2.6, 6.5); cx.lineTo(2.9, 4); cx.closePath();
    cx.fillStyle = white ? '#fff' : SIL_D; cx.fill(); cx.lineWidth = 1; cx.strokeStyle = OUT; cx.stroke();
    // main shell: dome over the joint, opens toward the elbow
    cx.beginPath(); cx.moveTo(-3.5, 4.4); cx.bezierCurveTo(-4.4, -1.2, -2.6, -3.7, 0, -3.7); cx.bezierCurveTo(2.6, -3.7, 4.4, -1.2, 3.5, 4.4); cx.quadraticCurveTo(0, 5.8, -3.5, 4.4); cx.closePath();
    if(white){ cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 1.2; cx.strokeStyle = OUT; cx.stroke(); cx.restore(); return; }
    const g = cx.createLinearGradient(-3.6, -3.7, 3.4, 5);                                                   // darker steel than the chest plate, so the shell is easy to tell apart
    g.addColorStop(0, SIL); g.addColorStop(.45, SIL_D); g.addColorStop(1, SIL_DD);
    cx.fillStyle = g; cx.fill(); cx.lineWidth = 1.3; cx.strokeStyle = OUT; cx.stroke();
    cx.strokeStyle = SIL_L; cx.lineWidth = .9; cx.beginPath(); cx.moveTo(-2.9, 1.6); cx.bezierCurveTo(-3.3, -1.3, -1.9, -2.9, .3, -3); cx.stroke();      // bright highlight on the dome
    cx.strokeStyle = BLU; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(-3.2, 3.5); cx.quadraticCurveTo(0, 5.1, 3.2, 3.5); cx.stroke();                  // pale-blue trim on the lower rim
    if(sc > .85){                                                                                                                                      // engraving only on the big (near) one
      cx.strokeStyle = SIL_L; cx.lineWidth = .5; cx.beginPath(); cx.moveTo(-.9, 2.6); cx.quadraticCurveTo(-2.4, .2, -.5, -2); cx.moveTo(.9, 2.6); cx.quadraticCurveTo(2.4, .2, .5, -2); cx.stroke();
      crescent(cx, .2, .2, 1.4, BLU_L);
    }
    cx.restore();
  }

  // ---------------- the bow ----------------
  // Local frame: origin = grip (the bow hand), +x = the way the arrow flies, y = along the bow (up = -y). pull = px the string is drawn back.
  function drawBow(cx, pull, nockY, vib, glow, white, t){
    const H = 20, tipX = -1.2 - pull * .15;
    const limbPts = sg => { const out = [], P0 = {x:0, y:3.6 * sg}, P1 = {x:3.6, y:9 * sg}, P2 = {x:3.9, y:15.5 * sg}, P3 = {x:tipX, y:H * sg};
      for(let i = 0; i <= 10; i++){ const s = i / 10, u = 1 - s; out.push({x:u * u * u * P0.x + 3 * u * u * s * P1.x + 3 * u * s * s * P2.x + s * s * s * P3.x, y:u * u * u * P0.y + 3 * u * u * s * P1.y + 3 * u * s * s * P2.y + s * s * s * P3.y}); }
      return out; };
    [-1, 1].forEach(sg => {
      const pts = limbPts(sg), N = pts.length - 1, Lh = [], Rr = [];
      pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N, i + 1)], tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l, w = lerp(3.1, 1.3, i / N); Lh.push([q.x + nx * w / 2, q.y + ny * w / 2]); Rr.push([q.x - nx * w / 2, q.y - ny * w / 2]); });
      cx.beginPath(); cx.moveTo(Lh[0][0], Lh[0][1]); Lh.forEach(q => cx.lineTo(q[0], q[1])); for(let i = N; i >= 0; i--) cx.lineTo(Rr[i][0], Rr[i][1]); cx.closePath();
      cx.fillStyle = white ? '#fff' : '#e4ebf4'; cx.fill(); cx.lineWidth = 1.2; cx.strokeStyle = OUT; cx.lineJoin = 'round'; cx.stroke();
      if(white) return;
      cx.strokeStyle = '#ffffff'; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(Lh[1][0], Lh[1][1]); for(let i = 2; i < N - 1; i++) cx.lineTo(Lh[i][0], Lh[i][1]); cx.stroke();          // polished highlight
      cx.strokeStyle = SIL_D; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(Rr[1][0], Rr[1][1]); for(let i = 2; i < N - 1; i++) cx.lineTo(Rr[i][0], Rr[i][1]); cx.stroke();              // shaded edge
      // pale-blue energy running along the limb (stronger the further it is drawn): a soft wide stroke under a thin bright one, no shadowBlur
      const gl = glow * (.8 + .2 * Math.sin(t * 6 + sg));
      cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(pts[1].x, pts[1].y); for(let i = 2; i < N; i++) cx.lineTo(pts[i].x, pts[i].y);
      cx.strokeStyle = 'rgba(142,201,255,' + (.22 * gl) + ')'; cx.lineWidth = 3.4; cx.stroke(); cx.strokeStyle = 'rgba(217,239,255,' + (.85 * gl) + ')'; cx.lineWidth = .8; cx.stroke();
      [.35, .62].forEach(s => { const q = pts[Math.round(s * N)]; cx.fillStyle = BLU_D; cx.fillRect(q.x - .5, q.y - .5, 1, 1); });                                                  // engraved ticks
      cx.fillStyle = SIL_L; cx.beginPath(); cx.arc(pts[N].x, pts[N].y, .9, 0, 7); cx.fill();                                                                                      // limb tip cap
    });
    // string: thin pale silver at rest, glows pale blue as it is drawn. Nock = where the draw hand holds it.
    const nock = {x:-1.2 - pull, y:nockY + vib}, sc = clamp(pull / 14, 0, 1);
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    cx.beginPath(); cx.moveTo(tipX, -H); cx.lineTo(nock.x, nock.y); cx.lineTo(tipX, H);
    if(!white && sc > .02){ cx.strokeStyle = 'rgba(142,201,255,' + (.3 * sc) + ')'; cx.lineWidth = 3; cx.stroke(); }
    cx.strokeStyle = white ? '#fff' : 'rgb(' + Math.round(lerp(226, 175, sc)) + ',' + Math.round(lerp(233, 222, sc)) + ',255)'; cx.lineWidth = .9; cx.stroke();
  }
  function arrowShape(cx, x0, x1, white, big){          // an arrow lying along +x from the nock end x0 to the head x1 (local space): silver-white shaft, pale-blue fletching, silver head
    cx.lineCap = 'round';
    cx.strokeStyle = OUT; cx.lineWidth = 2.4; cx.beginPath(); cx.moveTo(x0, 0); cx.lineTo(x1 - 3, 0); cx.stroke();
    cx.strokeStyle = white ? '#fff' : SIL_L; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(x0, 0); cx.lineTo(x1 - 3, 0); cx.stroke();
    const fl = big ? 7 : 5.4;
    [-1, 1].forEach(sg => { poly(cx, [[x0 + 1, 0], [x0 + fl, sg * 2.2], [x0 + fl + 1.2, sg * 1.5], [x0 + fl - .6, 0]], white ? '#fff' : (sg < 0 ? BLU_L : WHT), .8); });                          // fletching
    poly(cx, [[x1 - 3.6, 0], [x1 - 1.4, -1.9], [x1 + 1.6, 0], [x1 - 1.4, 1.9]], white ? '#fff' : SIL, 1);                                                                               // head
  }
  function quiver(cx, S, white, c){                     // diagonal back quiver: DARK leather with silver trim (so it never reads as a limb), arrows + fletching poking out of the top-back
    const a = {x:S.pel.x - 2.4, y:S.pel.y - 1.2}, b = {x:S.sh.x + QB.x, y:S.sh.y + QB.y}, ang = Math.atan2(b.y - a.y, b.x - a.x), len = Math.hypot(b.x - a.x, b.y - a.y);
    cx.save(); cx.translate(a.x, a.y); cx.rotate(ang + (c ? c.m * .12 : 0)); cx.lineCap = 'round';
    for(let i = 0; i < 4; i++){                          // arrows first, the tube covers their lower part
      const off = (i - 1.5) * 1.5, sp = (i - 1.5) * .1, ln = 8 + (i % 2) * 2.6, sg = i % 2 ? 1 : -1;
      cx.save(); cx.translate(len - 3, off); cx.rotate(sp);
      cx.strokeStyle = OUT; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(ln, 0); cx.stroke();
      cx.strokeStyle = white ? '#fff' : SIL_L; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(ln, 0); cx.stroke();
      poly(cx, [[ln - 5.4, 0], [ln - .6, -2.4 * sg], [ln + .9, -1.6 * sg], [ln - 1.8, 0]], white ? '#fff' : (i % 2 ? BLU_L : WHT), .7);
      cx.restore();
    }
    taper(cx, {x:-.5, y:0}, {x:len, y:0}, 3.8, 5.2, white ? '#fff' : '#33435f', 1.3);
    if(!white){
      cx.strokeStyle = '#58709a'; cx.lineWidth = .7; cx.beginPath(); cx.moveTo(1, -1.4); cx.lineTo(len - 1, -2); cx.stroke();                                                  // lit edge
      cx.strokeStyle = SIL; cx.lineWidth = 1.1; [.28, .6].forEach(s => { cx.beginPath(); cx.moveTo(len * s, -2.6 - s * .3); cx.lineTo(len * s, 2.6 + s * .3); cx.stroke(); });    // silver bands
      cx.strokeStyle = BLU; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(len * .4, 1); cx.quadraticCurveTo(len * .46, -1.4, len * .54, .9); cx.stroke();                         // leaf engraving
      cx.fillStyle = '#121b2c'; cx.beginPath(); cx.ellipse(len - .2, 0, 1.1, 2.5, 0, 0, 7); cx.fill();                                                                         // dark mouth
      cx.fillStyle = SIL; cx.beginPath(); cx.moveTo(-.5, -1.8); cx.lineTo(-3.2, 0); cx.lineTo(-.5, 1.8); cx.closePath(); cx.fill(); cx.lineWidth = .9; cx.strokeStyle = OUT; cx.stroke();  // pointed bottom cap
    }
    cx.restore();
  }

  // ---------------- EFFECTS ----------------
  // moonlight motes spiral into the arrow head while he draws (stronger for the heavy arrow)
  function gather(cx, tip, k, hv, t){
    if(k < .05) return;
    for(let i = 0; i < 6 + hv * 4; i++){
      const ph = (t * (1.7 + hv * .5) + i * .173) % 1, r = (1 - ph) * (13 + hv * 6), an = i * 1.9 + t * 7 + ph * 3;
      cx.globalAlpha = Math.min(1, ph * 2.4) * (1 - ph * .3) * k * .9; cx.fillStyle = i % 2 ? BLU_L : '#fff';
      cx.beginPath(); cx.arc(tip.x + Math.cos(an) * r, tip.y + Math.sin(an) * r * .8, .7 + hv * .3 + (1 - ph) * .5, 0, 7); cx.fill();
    }
    cx.globalAlpha = 1;
  }
  // flash + ring + speed streaks + a 4-point glint at the bow when the arrow leaves
  function releaseFx(cx, o, D, ts, hv){
    const dur = .2 + hv * .12; if(ts < 0 || ts > dur) return;
    const k = ts / dur, a = 1 - k, ox = o.x + D.x * 22, oy = o.y + D.y * 22, big = .62 + hv * .38;
    const g = cx.createRadialGradient(ox, oy, 0, ox, oy, 15 * big); g.addColorStop(0, 'rgba(255,255,255,' + .9 * a + ')'); g.addColorStop(.4, 'rgba(142,201,255,' + .5 * a + ')'); g.addColorStop(1, 'rgba(142,201,255,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(ox, oy, 15 * big, 0, 7); cx.fill();
    cx.strokeStyle = 'rgba(217,239,255,' + .8 * a + ')'; cx.lineWidth = 1.4 * (1 - k * .6); cx.beginPath(); cx.ellipse(ox + D.x * k * 8, oy + D.y * k * 8, (2 + k * 9) * big, (4 + k * 10) * big, Math.atan2(D.y, D.x), 0, 7); cx.stroke();       // shock ring
    cx.lineCap = 'round'; cx.strokeStyle = 'rgba(255,255,255,' + .7 * a + ')'; cx.lineWidth = .9;
    for(let i = -2; i <= 2; i++){ const an = Math.atan2(D.y, D.x) + i * .22, r0 = 3 + k * 8, r1 = r0 + 6 * big * a; cx.beginPath(); cx.moveTo(ox + Math.cos(an) * r0, oy + Math.sin(an) * r0); cx.lineTo(ox + Math.cos(an) * r1, oy + Math.sin(an) * r1); cx.stroke(); }   // speed streaks
    const gl = (5 + hv * 3) * a; cx.fillStyle = 'rgba(255,255,255,' + a + ')'; cx.beginPath();
    cx.moveTo(ox - gl, oy); cx.lineTo(ox - 1, oy - 1); cx.lineTo(ox, oy - gl * .6); cx.lineTo(ox + 1, oy - 1); cx.lineTo(ox + gl, oy); cx.lineTo(ox + 1, oy + 1); cx.lineTo(ox, oy + gl * .6); cx.lineTo(ox - 1, oy + 1); cx.closePath(); cx.fill();
  }

  Characters.art('alaric', {
    // tall, lean, graceful: longer torso, narrow waist, small head, slim limbs. Bone lengths stay near default (legs + bow IK use them); hitbox is unchanged.
    body: {head:{r:R}, torso:{len:15.5, w:9}, uArm:{len:LEN, w:4.2}, fArm:{len:LEN, w:3.8}, hand:{r:2.6}, thigh:{len:10, w:5.2}, shin:{len:9.5, w:4.4}, foot:{len:8, w:3.6}, belt:3, shN:SHN, shF:SHF},
    colors: {shirt:WHT, limb:'#e8eef6', far:'#b7c3d3', head:SKIN, dark:'#33425c', hand:SKIN, legs:'#bcc7d6', legsFar:'#8996aa'},

    // the far arm (his LEFT, holds the bow) is ALWAYS drawn over the body, so the bow arm reads clearly in front of the torso
    farFront: () => false,

    // stiff while the arm is held on the aim, very stiff at the release, soft in the follow-through
    spring(p, A){
      const s = stateOf(p, A); if(!s) return;
      if(s.skill) return {k:420, d:30};
      if(p < .25) return {k:620, d:38};                                           // snappy at the start: the hand gets to the quiver fast
      if(p < s.c - .1) return {k:300, d:26};
      if(p < s.c + .1) return {k:520, d:34};
      return {k:340, d:27};
    },

    // relaxed carry: the bow hangs in the FAR (left) hand, forward and low, barely swinging; the NEAR (right) arm swings freely
    pose(tg, f, t, run){
      tg.aF = .5 + tg.aF * .22; tg.eF = .85 + (tg.eF - .55) * .35;
      tg.aN = lerp(-.12 + (tg.aN - .15) * .3, tg.aN, run); tg.eN = lerp(.2, tg.eN, run);                  // near arm hangs relaxed beside the hip (clear of the bow, so the hand is not hidden behind it)
      tg.lean += .02; tg.head += -.02;
    },

    aimLift:false,   // the bow arm / draw arm already follow the aim by themselves (stateOf phi): body.js must not lift the arms on top of that
    attack(tg, p, A){
      const s = stateOf(p, A); if(!s) return;
      const j = aimJoints(s.phi, s.L), kick = s.gale ? s.kick : K(p, [[s.c, 0], [s.c + .05, 1], [s.c + .3, 0]]);
      // BOW arm = far (left) arm, DRAW arm = near (right) arm
      tg.aF = lerp(tg.aF, j.aB - kick * .12, s.mN); tg.eF = lerp(tg.eF, j.eB, s.mN);
      if(s.skill){ tg.aN = lerp(tg.aN, j.aD, s.mF); tg.eN = lerp(tg.eN, j.eD, s.mF); }
      else { const h = handAt(p, s), k = ikDown(h.x, h.y); tg.aN = lerp(tg.aN, k.a, s.mF); tg.eN = lerp(tg.eN, k.e, s.mF); }
      const hv = s.hv || 0, sink = s.gale ? s.k * .9 : s.skill ? 0 : K(p, [[0, 0], [s.c - .08, 1], [s.c + .04, 1], [s.c + .32, 0]]),            // sink = he settles his weight into the draw (deeper for the heavy arrow)
            trem = s.gale ? s.k * Math.sin(s.t * 70) * .016 : s.skill ? 0 : K(p, [[.2, 0], [s.c - .05, 1], [s.c, 0]]) * Math.sin(p * 150) * .014;                          // the draw arm trembles a little at full draw
      tg.eN += trem; tg.aN += trem;
      tg.lean = lerp(tg.lean, .03 + sink * .05 - kick * (.1 + hv * .09), s.mN); tg.head = lerp(tg.head, -s.phi * .25 - .02 + kick * .05, s.mN);
      tg.tN = lerp(tg.tN, .36 + sink * .06, s.mN); tg.kN = lerp(tg.kN, .2 + sink * (.22 + hv * .16), s.mN); tg.tF = lerp(tg.tF, -.3 - kick * .12 * (1 + hv), s.mN); tg.kF = lerp(tg.kF, .2 + sink * (.2 + hv * .12), s.mN);     // planted archer stance, knees bend under the draw, the back leg braces on the release
    },

    // tunic, chest plate, quiver strap, neck + collar. Runs after the far arm / far leg, before the head.
    torso(cx, S, B, P, white){
      bracer(cx, S.aF, true, white);                                              // bow arm (his LEFT, far arm) is drawn first, behind the body: its bracer goes here
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean); cx.lineJoin = 'round';
      poly(cx, [[-1.8, -20.2], [1.8, -20.2], [2, -14.4], [-2, -14.4]], white ? '#fff' : SKIN, 1.2);                 // neck (bridges the torso and the head)
      poly(cx, [[-3.9, 0], [3.9, 0], [3.7, -4], [4.6, -10], [4.9, -14.2], [2.2, -15.8], [-2.2, -15.8], [-4.9, -14.2], [-4.6, -10], [-3.7, -4]], white ? '#fff' : WHT, 1.6);   // white tunic, narrow waist
      if(!white){
        // silver chest plate with a ridge, leaf engravings and a pale-blue trim
        const g = cx.createLinearGradient(0, -14, 0, -4); g.addColorStop(0, SIL_L); g.addColorStop(.6, SIL); g.addColorStop(1, SIL_D);
        poly(cx, [[-4.4, -14.4], [4.6, -14.4], [5, -9.6], [3.4, -5.6], [0, -4.2], [-3.4, -5.6], [-4.8, -9.6]], g, 1.1);
        cx.lineCap = 'round'; cx.strokeStyle = SIL_L; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(0, -13.6); cx.lineTo(0, -5.4); cx.stroke();
        cx.strokeStyle = SIL_DD; cx.lineWidth = .6; cx.beginPath();
        cx.moveTo(0, -12.4); cx.quadraticCurveTo(2.8, -12, 3.8, -9.4); cx.moveTo(0, -10.2); cx.quadraticCurveTo(2.4, -9.8, 3.2, -7.4); cx.moveTo(0, -12.4); cx.quadraticCurveTo(-2.8, -12, -3.8, -9.4); cx.moveTo(0, -10.2); cx.quadraticCurveTo(-2.4, -9.8, -3.2, -7.4); cx.stroke();
        cx.strokeStyle = BLU; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(-4.4, -14.1); cx.lineTo(4.6, -14.1); cx.stroke();
        // quiver strap: front shoulder -> back hip, with a small silver buckle
        cx.strokeStyle = OUT; cx.lineWidth = 2.8; cx.beginPath(); cx.moveTo(3.2, -14); cx.lineTo(-3.6, -4.4); cx.stroke();
        cx.strokeStyle = '#7f93ad'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(3.2, -14); cx.lineTo(-3.6, -4.4); cx.stroke();
        cx.fillStyle = SIL_L; cx.fillRect(-.4, -9.7, 2.2, 1.7); cx.lineWidth = .7; cx.strokeStyle = OUT; cx.strokeRect(-.4, -9.7, 2.2, 1.7);
      }
      poly(cx, [[-2.9, -14.6], [2.9, -14.6], [2.4, -16.6], [-2.4, -16.6]], white ? '#fff' : SIL, 1);        // collar
      cx.restore();
    },

    // knee-high silver boot + thigh armor, drawn right after each leg (so the far leg's gear stays behind the body)
    foot(cx, leg, P, white, f, far){
      const hip = leg.hip, kn = leg.knee, an = leg.ankle, col = white ? '#fff' : (far ? SIL_D : SIL);
      cap(cx, lp(hip, kn, .16), lp(hip, kn, .8), 6.2, col, 1.8);                                            // cuisse (thigh plate)
      if(!white){
        const a = lp(hip, kn, .24), b = lp(hip, kn, .7), c1 = lp(hip, kn, .78);
        cx.lineCap = 'round'; cx.strokeStyle = far ? SIL_DD : SIL_L; cx.lineWidth = .7; cx.beginPath(); cx.moveTo(a.x + 1.4, a.y); cx.lineTo(b.x + 1.4, b.y); cx.stroke();
        cx.strokeStyle = far ? BLU_D : BLU; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(c1.x - 2.6, c1.y); cx.lineTo(c1.x + 2.6, c1.y); cx.stroke();
      }
      cx.fillStyle = white ? '#fff' : (far ? SIL_D : SIL_L); cx.beginPath(); cx.ellipse(kn.x + 1, kn.y, 2.5, 3.1, 0, 0, 7); cx.fill(); cx.lineWidth = 1; cx.strokeStyle = OUT; cx.stroke();   // knee guard
      // boot: tapered shaft from just under the knee to the ankle, cuff with a pale-blue line, pointed toe
      const top = lp(an, kn, .84);
      taper(cx, top, an, 5.6, 4.6, col, 1.2);
      const phi = leg.planted ? 0 : clamp(-leg.sa * .5, -.8, .8), lift = leg.planted ? clamp((leg.hip.x - an.x - 2) * .12, 0, 3.5) : 0;
      const a0 = {x:an.x - 1.5, y:an.y - lift}, b0 = {x:an.x + 6.5 * Math.cos(phi), y:an.y + 6.5 * Math.sin(phi)};
      taper(cx, a0, b0, 4, 2.6, col, 1.2);
      poly(cx, [[b0.x - .4, b0.y - 1.2], [b0.x + 2.6 * Math.cos(phi), b0.y + 2.6 * Math.sin(phi)], [b0.x - .4, b0.y + 1.2]], col, 1);                  // pointed toe
      if(!white){
        cx.strokeStyle = far ? BLU_D : BLU; cx.lineWidth = 1; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(top.x - 2.6, top.y + .2); cx.lineTo(top.x + 2.6, top.y + .2); cx.stroke();
        const m = lp(top, an, .5); cx.strokeStyle = far ? SIL_DD : SIL_L; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(m.x + .9, m.y - 2); cx.lineTo(m.x + .9, m.y + 1.6); cx.stroke();
      }
    },

    // behind the body: quiver, long silver hair, short mantle on the far shoulder, a faint moonlight halo while he uses a skill
    behind(cx, f, t, S, P){
      CUR = f;
      const c = cloth(f, t, S), white = f.flash > 0, A = f.A || {};
      if(f.atk > 0 && A.skill === 'elvenbarrage'){                                         // ELVEN ONSLAUGHT: a turning moon-rune on the ground under him (rings counter-rotate, ticks + a few runes)
        const rx = 50, ry = 13, gy = 0, spin = t * 1.4;
        cx.save(); cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
        const rg = cx.createRadialGradient(S.pel.x, gy, 4, S.pel.x, gy, rx); rg.addColorStop(0, 'rgba(180,220,255,.28)'); rg.addColorStop(1, 'rgba(180,220,255,0)'); cx.fillStyle = rg; cx.beginPath(); cx.ellipse(S.pel.x, gy, rx, ry, 0, 0, 7); cx.fill();
        cx.strokeStyle = 'rgba(217,239,255,.75)'; cx.lineWidth = 1.4; cx.beginPath(); cx.ellipse(S.pel.x, gy, rx, ry, 0, 0, 7); cx.stroke();
        cx.strokeStyle = 'rgba(142,201,255,.6)'; cx.setLineDash([6, 5]); cx.lineDashOffset = -t * 40; cx.beginPath(); cx.ellipse(S.pel.x, gy, rx * .72, ry * .72, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
        for(let i = 0; i < 12; i++){ const an = spin + i * .5236, x = S.pel.x + Math.cos(an) * rx * .86, y = gy + Math.sin(an) * ry * .86, sz = i % 3 ? 1.2 : 2.4; cx.fillStyle = 'rgba(232,248,255,' + (.45 + .4 * Math.sin(t * 6 + i)) + ')'; cx.beginPath(); cx.arc(x, y, sz, 0, 7); cx.fill(); }
        cx.restore();
      }
      if(f.atk > 0 && A.skill && A.skill !== 'gale'){
        const g = cx.createRadialGradient(S.pel.x, S.pel.y - 8, 4, S.pel.x, S.pel.y - 8, 40);
        g.addColorStop(0, 'rgba(142,201,255,.28)'); g.addColorStop(1, 'rgba(142,201,255,0)'); cx.fillStyle = g; cx.beginPath(); cx.arc(S.pel.x, S.pel.y - 8, 40, 0, 7); cx.fill();
      }
      quiver(cx, S, white, c);
      // hair: three silky strands from the back of the head, reaching mid-back
      const hd = S.head, ang = Math.atan2(hd.x - S.sh.x, -(hd.y - S.sh.y)), ca = Math.cos(ang), sa = Math.sin(ang), w = 1 + Math.abs(c.run) * 2;
      const root = (lx, ly) => ({x:hd.x + lx * ca - ly * sa, y:hd.y + lx * sa + ly * ca});
      strip(cx, root(-R * .7, R * .5), c.h2, 16.5, 6.4, 3.2, HAIR_D, null, t, 1.4, w, white, 1.1);
      strip(cx, root(-R * .78, R * .15), c.h1, 18.5, 7.2, 3.8, HAIR, HAIR_L, t, 0, w, white, 1.1);
      strip(cx, root(-R * .6, R * .65), c.h3, 20, 2.8, 1.4, HAIR_L, null, t, 2.6, w + .4, white, .9);
      // short silver-white mantle on the far shoulder: three leaf-shaped lobes, not a cape
      const m0 = {x:S.sh.x - 4.6, y:S.sh.y + 1.2};
      strip(cx, m0, c.m - .06, 9, 5.2, 1.8, WHT_D, BLU, t, .7, 1.2, white, 1);
      strip(cx, {x:m0.x + 1.2, y:m0.y - .8}, c.m + .02, 10.5, 5.6, 1.8, WHT, BLU, t, 1.9, 1.2, white, 1);
      strip(cx, {x:m0.x + 2.4, y:m0.y - 1.4}, c.m + .12, 8, 4.6, 1.6, SIL_L, BLU, t, 3.1, 1.2, white, 1);
    },

    front(cx, f, t, S, P){
      CUR = f;
      const white = f.flash > 0, A = f.A || {}, c = cloth(f, t, S);
      const p = f.atk > 0 ? clamp(1 - f.atk / (A.time || .6), 0, 1) : 0;
      const st = f.atk > 0 && !(f.stun > 0) ? stateOf(p, A) : null;
      const cs = Math.cos(S.lean), sn = Math.sin(S.lean), at = (lx, ly) => ({x:S.pel.x + lx * cs - ly * sn, y:S.pel.y + lx * sn + ly * cs});

      // bow frame first: handW tells arena.js where the arrow leaves (the middle of the nocked arrow)
      // the bow is in the FAR arm's hand (his left)
      const grip = S.aF.hand, idleTilt = .1 + c.run * .12 + Math.sin(t * 1.6) * .015;
      const th = st ? lerp(idleTilt, -st.phi, st.mN) : idleTilt, D = {x:Math.cos(th), y:Math.sin(th)};
      f.handW = {N:{x:f.x + f.face * (grip.x + D.x * 6), y:f.y + grip.y + D.y * 6}};          // just in front of the grip = the middle of the arrow at full draw: a fired arrow starts here

      // ---- sash (white, flowing, layered under the belt) + belt with a pale-blue gem ----
      strip(cx, at(-3.2, -1.2), c.s2, 10.5, 4.6, 3, WHT_D, null, t, 1.2, 1.3, white, 1);
      strip(cx, at(3, -1.4), c.s1, 12.5, 5.6, 4.4, WHT, BLU, t, 0, 1.3, white, 1.1);
      cx.save(); cx.translate(S.pel.x, S.pel.y); cx.rotate(S.lean); cx.lineJoin = 'round';
      cx.beginPath(); if(cx.roundRect) cx.roundRect(-4.5, -3.6, 9, 3.2, 1.1); else cx.rect(-4.5, -3.6, 9, 3.2);
      cx.fillStyle = white ? '#fff' : SIL; cx.fill(); cx.lineWidth = 1.2; cx.strokeStyle = OUT; cx.stroke();
      if(!white){
        cx.strokeStyle = SIL_L; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(-4, -3.1); cx.lineTo(4, -3.1); cx.stroke();
        cx.fillStyle = SIL_L; cx.beginPath(); if(cx.roundRect) cx.roundRect(1.6, -4, 3.6, 4.2, 1); else cx.rect(1.6, -4, 3.6, 4.2); cx.fill(); cx.lineWidth = .9; cx.strokeStyle = OUT; cx.stroke();
      }
      gem(cx, 3.4, -1.9, 1.4, white);
      cx.restore();

      // ---- arms: far bracer (bow arm, always over the body), near bracer (draw arm: here while idle, redrawn over the bow while shooting), then the pauldron on the near shoulder ----
if(!FF(f)) bracer(cx, S.aN, false, white);
pauldron(cx, S, white, S.aN, 1);                 // near (draw) arm: the main engraved pauldron

      // ---- head: face, ear, hair, braids, circlet (drawn in the head's own tilted space) ----
      const hd = S.head, ang = Math.atan2(hd.x - S.sh.x, -(hd.y - S.sh.y));
      cx.save(); cx.translate(hd.x, hd.y); cx.rotate(ang); cx.lineJoin = 'round'; cx.lineCap = 'round';
      cx.save(); cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.clip(); cx.fillStyle = white ? '#fff' : SKIN; cx.fillRect(-.2, -3.6, R + 2, 5); cx.restore();     // skin over the default visor
      if(!white){
        cx.beginPath(); cx.moveTo(R - .5, -.9); cx.lineTo(R + 1.3, 1.1); cx.lineTo(R - .4, 1.9); cx.closePath(); cx.fillStyle = SKIN; cx.fill(); cx.lineWidth = .9; cx.strokeStyle = OUT; cx.stroke();  // nose
        const ex = R * .5, ey = -1.2;
        cx.beginPath(); cx.moveTo(ex - 1.4, ey + .2); cx.quadraticCurveTo(ex, ey - 1.3, ex + 1.5, ey + .2); cx.quadraticCurveTo(ex, ey + 1, ex - 1.4, ey + .2); cx.fillStyle = '#f4faff'; cx.fill();
        cx.fillStyle = GREEN; cx.beginPath(); cx.arc(ex + .4, ey, .9, 0, 7); cx.fill(); cx.fillStyle = '#1a2a2a'; cx.beginPath(); cx.arc(ex + .5, ey, .42, 0, 7); cx.fill();
        cx.fillStyle = '#fff'; cx.fillRect(ex + .1, ey - .5, .45, .45);
        cx.strokeStyle = OUT; cx.lineWidth = .9; cx.beginPath(); cx.moveTo(ex - 1.5, ey + .25); cx.quadraticCurveTo(ex, ey - 1.4, ex + 1.6, ey + .25); cx.stroke();                              // upper lash line
        cx.strokeStyle = HAIR_D; cx.lineWidth = .9; cx.beginPath(); cx.moveTo(ex - 1.7, ey - 1.7); cx.quadraticCurveTo(ex + .3, ey - 2.5, ex + 2, ey - 1.9); cx.stroke();                          // calm brow
        cx.strokeStyle = '#b98b7c'; cx.lineWidth = .7; cx.beginPath(); cx.moveTo(R * .4, 2.7); cx.lineTo(R * .78, 2.55); cx.stroke();                                                          // mouth
      }
      // hair cap: covers the top + back, leaves the face and the ear region open
      cx.beginPath(); cx.moveTo(R * .8, -R * .55); cx.bezierCurveTo(R * .5, -R - 1.3, -R * .5, -R - 1.5, -R - .9, -1); cx.bezierCurveTo(-R - 1.3, R * .5, -R * .7, R + .6, -2.2, R * .75);
      cx.lineTo(-1.2, .6); cx.lineTo(-1, -1.8); cx.bezierCurveTo(-.2, -2.8, R * .4, -R * .62, R * .8, -R * .55); cx.closePath();
      cx.fillStyle = white ? '#fff' : HAIR; cx.fill(); cx.lineWidth = 1; cx.strokeStyle = OUT; cx.stroke();
      if(!white){
        cx.strokeStyle = HAIR_L; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(R * .5, -R * .8); cx.quadraticCurveTo(-1, -R - .4, -R - .2, -R * .25); cx.stroke();
        cx.strokeStyle = HAIR_D; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(1, -R * .7); cx.quadraticCurveTo(-2.4, -R * .4, -R, R * .1); cx.moveTo(-.6, -R * .9); cx.quadraticCurveTo(-3.8, -R * .6, -R - .4, -R * .1); cx.stroke();
        cx.fillStyle = SIL_L; cx.beginPath(); cx.ellipse(-R - .2, -.2, 1.1, 1.7, -.2, 0, 7); cx.fill(); cx.lineWidth = .8; cx.strokeStyle = OUT; cx.stroke();                              // half-up clasp
        cx.fillStyle = BLU; cx.beginPath(); cx.arc(-R - .2, -.2, .5, 0, 7); cx.fill();
        cx.beginPath(); cx.moveTo(-.5, -2.3); cx.quadraticCurveTo(-3.2, -4.8, -8, -6.2); cx.quadraticCurveTo(-5.2, -2.6, -3.6, .1); cx.quadraticCurveTo(-2, 1.3, -.5, .8); cx.closePath();       // pointed ear
        cx.fillStyle = SKIN; cx.fill(); cx.lineWidth = .9; cx.strokeStyle = OUT; cx.stroke();
        cx.strokeStyle = SKIN_D; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(-1.4, -1.4); cx.quadraticCurveTo(-3.8, -3, -6.2, -4.6); cx.stroke();
        const br = [[1.6, -3.9], [.2, -3.3], [-1.1, -2.3], [-2.1, -.7], [-2.9, 1.1], [-3.4, 2.9]];                                                                                          // temple braid
        br.forEach((q, i) => { cx.save(); cx.translate(q[0], q[1]); cx.rotate(i * .5 - .8); cx.fillStyle = i % 2 ? HAIR_L : HAIR; cx.beginPath(); cx.ellipse(0, 0, 1.45, .95, 0, 0, 7); cx.fill(); cx.lineWidth = .6; cx.strokeStyle = HAIR_D; cx.stroke(); cx.restore(); });
        cx.fillStyle = SIL_L; cx.beginPath(); cx.arc(-3.6, 3.9, .9, 0, 7); cx.fill(); cx.lineWidth = .7; cx.strokeStyle = OUT; cx.stroke();                                                   // silver bead
        cx.beginPath(); cx.moveTo(R * .82, -R * .6); cx.quadraticCurveTo(-.5, -R * .82, -R * .94, -R * .36);                                                                                // circlet
        cx.strokeStyle = OUT; cx.lineWidth = 2.2; cx.stroke(); cx.strokeStyle = SIL_L; cx.lineWidth = 1.1; cx.stroke();
        cx.fillStyle = BLU; cx.beginPath(); cx.moveTo(R * .82 + .1, -R * .6 - 1.4); cx.lineTo(R * .82 + 1.2, -R * .6); cx.lineTo(R * .82 + .1, -R * .6 + 1.4); cx.lineTo(R * .82 - 1, -R * .6); cx.closePath(); cx.fill(); cx.lineWidth = .7; cx.strokeStyle = OUT; cx.stroke();
        cx.fillStyle = BLU_L; cx.fillRect(R * .82 - .3, -R * .6 - .8, .6, .6);
      }
      cx.restore();

      // ---- moonstone pendant on a fine chain (the royal heirloom), on the upper chest ----
      if(!white){
        cx.save(); cx.translate(S.sh.x, S.sh.y); cx.rotate(S.lean);
        cx.strokeStyle = SIL_L; cx.lineWidth = .7; cx.beginPath(); cx.moveTo(-1.6, -1.2); cx.quadraticCurveTo(2.6, .8, 2.8, 4.4); cx.stroke();
        cx.fillStyle = BLU_L; cx.beginPath(); cx.moveTo(2.8, 3.4); cx.quadraticCurveTo(4.6, 5.6, 2.8, 7.4); cx.quadraticCurveTo(1, 5.6, 2.8, 3.4); cx.fill(); cx.lineWidth = .8; cx.strokeStyle = OUT; cx.stroke();
        cx.fillStyle = '#fff'; cx.fillRect(2.3, 4.6, .7, .9); cx.restore();
      }

      // ---- bow, string, nocked arrow, hands ----
      const sk = st ? (st.gale ? (st.since >= 0 ? clamp(1 - st.since * 1.6, 0, 1) : .3 + .7 * st.k) : st.skill ? clamp(1 - st.since * 1.6, 0, 1) : clamp((st.L - 3) / 13, 0, 1)) : 0;
      const handF = S.aN.hand, dx = handF.x - grip.x, dy = handF.y - grip.y, ct = Math.cos(th), stt = Math.sin(th);     // handF = the DRAW hand (near arm, his right)
      const lx = dx * ct + dy * stt, ly = -dx * stt + dy * ct;                      // draw hand in the bow's own frame
      const holding = !!(st && st.nocked && st.mF > .3), hk = st ? clamp((st.L - 3) / 6, 0, 1) : 0;
      const pull = holding ? clamp(-lx - 1.2, 0, 22) * hk : 0, nockY = holding ? ly * hk : 0;
      const vib = st && st.since > 0 ? Math.exp(-st.tsec * 16) * Math.sin(st.tsec * 110) * 2.4 : 0;
      cx.save(); cx.translate(grip.x, grip.y); cx.rotate(th);
      drawBow(cx, pull, nockY, vib, .35 + .65 * sk, white, t);
      if(holding){                                                               // nocked arrow: from the nock to just past the grip
        cx.save(); cx.translate(-1.2 - pull, nockY); cx.rotate(Math.atan2(-nockY, 1.2 + pull + 8)); arrowShape(cx, 0, Math.max(10, pull + 4), white, false); cx.restore();
      }
      cx.beginPath(); if(cx.roundRect) cx.roundRect(-1.7, -4.6, 3.6, 9.2, 1.2); else cx.rect(-1.7, -4.6, 3.6, 9.2);        // riser: grip wrap + gem
      cx.fillStyle = white ? '#fff' : WHT; cx.fill(); cx.lineWidth = 1.1; cx.strokeStyle = OUT; cx.stroke();
      if(!white){ cx.fillStyle = BLU; cx.fillRect(-1.7, -1.6, 3.6, .8); cx.fillRect(-1.7, 1.8, 3.6, .8); gem(cx, .2, -3.3, 1.1, false); }
      [-2.3, 0, 2.3].forEach(fy => {                                             // the bow hand (far arm, drawn behind the body) shows only its fingers, wrapped over the front of the grip
        cx.beginPath(); cx.ellipse(1.6, fy, 1.9, 1.15, 0, 0, 7); cx.fillStyle = white ? '#fff' : SKIN; cx.fill(); cx.lineWidth = .9; cx.strokeStyle = OUT; cx.stroke();
      });
      cx.restore();
      if(st && !st.skill){                                                       // draw + release effects (basic arrows)
        const tip = {x:grip.x + D.x * 22, y:grip.y + D.y * 22};
        if(holding && st.mF > .3){
          if(st.hv){ const gg = cx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, 11); gg.addColorStop(0, 'rgba(217,239,255,' + .55 * hk + ')'); gg.addColorStop(1, 'rgba(142,201,255,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(tip.x, tip.y, 11, 0, 7); cx.fill(); }   // heavy arrow: the head glows
          gather(cx, tip, hk, st.hv, t);
        }
        if(!white) releaseFx(cx, grip, D, st.since > 0 ? st.tsec : -1, st.hv);
      }
      if(st && st.gale && !white) galeFx(cx, f, st, S, grip, D, t);              // HELD KEY: wind spiral, compressed air on the bow, aim line


      // ---- DRAW arm (his right, near arm): bracer on top while it is over the body, hand hooked on the string ----
      if(FF(f)){
        bracer(cx, S.aN, false, white);
        if(st && st.carry){                                                      // the arrow in the draw hand: held at the TOP (fletching end), hanging VERTICAL like in the quiver, then it turns until it points along the bow, ready to nock
          const ang = st.p < .3 ? K(st.p, [[.1, QANG], [.18, QANG], [.29, th]]) : QANG;   // before the shot: down -> along the bow while he carries it to the string; after the release: just taken from the quiver = vertical
          cx.save(); cx.translate(handF.x, handF.y); cx.rotate(ang);
          arrowShape(cx, -6, 12, white, st.hv > 0); cx.restore();
        }
        cx.fillStyle = OUT; cx.beginPath(); cx.arc(handF.x, handF.y, 3.5, 0, 7); cx.fill();
        cx.fillStyle = white ? '#fff' : SKIN; cx.beginPath(); cx.arc(handF.x, handF.y, 2.6, 0, 7); cx.fill();
      }
    },

    // the arrow in flight (arena.js calls this; s = {x, y, vx, vy, r, age, kind}). s.x,s.y = the MIDDLE of the arrow. kind 'skill' = Precision Shot, 2 = the heavy third arrow.
    shot(cx, s, t){
      if(s.kind === 'shackle'){ shackleArrow(cx, s, t); return; }                      // Verdant Shackles: green-gold enchanted arrow
      if(s.kind === 'gale'){ galeArrow(cx, s, t); return; }                          // Gale Piercer: the long wind spear
      const ang = Math.atan2(s.vy || 0, s.vx), skill = s.kind === 'skill' || s.kind === 'ricochet', heavy = s.kind === 2, len = skill ? 34 : heavy ? 28 : 24, tail = skill ? 170 : heavy ? 100 : 60;
      cx.save(); cx.translate(s.x, s.y); cx.rotate(ang);
      const w = skill ? 2.6 : heavy ? 2.1 : 1.5, g = cx.createLinearGradient(0, 0, -tail, 0);                    // moonlight trail
      g.addColorStop(0, 'rgba(217,239,255,' + (skill ? .8 : .6) + ')'); g.addColorStop(.4, 'rgba(142,201,255,.3)'); g.addColorStop(1, 'rgba(142,201,255,0)');
      cx.fillStyle = g; cx.beginPath(); cx.moveTo(-len * .4, -w); cx.lineTo(-tail, -w * .15); cx.lineTo(-tail, w * .15); cx.lineTo(-len * .4, w); cx.closePath(); cx.fill();
      if(skill){ cx.shadowColor = '#9fd6ff'; cx.shadowBlur = 12; }
      if(!skill){ const gg = cx.createRadialGradient(len * .4, 0, 0, len * .4, 0, heavy ? 12 : 8); gg.addColorStop(0, 'rgba(217,239,255,' + (heavy ? .6 : .38) + ')'); gg.addColorStop(1, 'rgba(142,201,255,0)'); cx.fillStyle = gg; cx.beginPath(); cx.arc(len * .4, 0, heavy ? 12 : 8, 0, 7); cx.fill(); }   // glow round the arrow head
      arrowShape(cx, -len / 2, len / 2, false, skill || heavy);
      cx.shadowBlur = 0;
      for(let i = 0; i < (heavy ? 6 : 4); i++){                                      // sparkles shed into the trail
        const ph = (s.age * 5 + i * .27) % 1, sx = -len * .4 - ph * tail * .8, sy = Math.sin(i * 2.7 + s.age * 9) * (2 + ph * 4);
        cx.globalAlpha = (1 - ph) * .85; cx.fillStyle = i % 2 ? BLU_L : '#fff'; cx.beginPath(); cx.arc(sx, sy, (heavy ? 1.3 : .9) * (1 - ph * .5), 0, 7); cx.fill();
      }
      cx.globalAlpha = 1;
      if(skill || heavy){ cx.strokeStyle = 'rgba(217,239,255,' + (.5 + .3 * Math.sin(t * 40)) + ')'; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(-len / 2 + 2, 0); cx.lineTo(len / 2 - 4, 0); cx.stroke(); }
      if(s.wind) windSwirl(cx, s, t, len, tail);                                        // Wind's Guidance: the EMPOWERED arrow spirals with wind
      cx.restore();
    },

    // wind arrows shed a few pale sparks as they fly (looks only; arena.js calls it every frame)
    shotTrail(s, dt, G){
      if(!s.wind && s.kind !== 'gale' && s.kind !== 'ricochet' && s.kind !== 'elvenbarrage' && s.kind !== 'shackle') return;
      s.trT = (s.trT || 0) - dt; if(s.trT > 0) return; s.trT = s.kind === 'gale' ? .012 : s.kind === 'elvenbarrage' ? .03 : .022;
      if(s.kind === 'shackle'){ G.parts.push({x:s.x, y:s.y, vx:(Math.random() - .5) * 90, vy:-20 - Math.random() * 60, life:.4, col:Math.random() < .5 ? '#7be07a' : '#ffd86b'}); return; }   // leaves drift off the shackle arrow
      G.parts.push({x:s.x - (s.vx || 0) * .01, y:s.y - (s.vy || 0) * .01, vx:(Math.random() - .5) * 140, vy:(Math.random() - .5) * 140, life:.28 + Math.random() * .16, col:Math.random() < .5 ? '#e8fbff' : (Math.random() < .5 ? '#8fe3ff' : '#bff5e6')});
    },

    // the burst where an arrow lands (arena.js calls this once per hit; G = the arena state with .parts / .waves / .rings). s = the arrow, o = the enemy hit.
    shotHit(s, o, G){
      if(s.kind === 'shackle'){ G.waves.push({x:s.x, y:s.y, r:34, life:.26, max:.26, col:'#ffd86b', fill:'#7be07a'}); for(let i = 0; i < 12; i++){ const an = i / 12 * 6.28, sp = 160 + Math.random() * 240; G.parts.push({x:s.x, y:s.y, vx:Math.cos(an) * sp, vy:Math.sin(an) * sp, life:.35, col:i % 2 ? '#7be07a' : '#ffd86b'}); } return; }
      if(s.kind === 'gale' || s.wind) windHitFx(s, G);                                  // wind arrows: an extra pale gust ring + streaks
      const hv = s.kind === 2 ? 1 : 0, x = s.x, y = s.y, d = Math.sign(s.vx) || 1, n = 9 + hv * 8;
      for(let i = 0; i < n; i++){ const an = (i / n) * 6.28 + Math.random() * .4, sp = 140 + Math.random() * (260 + hv * 160);
        G.parts.push({x, y, vx:Math.cos(an) * sp + d * 60, vy:Math.sin(an) * sp - 40, life:.3 + Math.random() * .25 + hv * .1, col:i % 3 ? '#d9efff' : (i % 2 ? '#8ec9ff' : '#ffffff')}); }   // pale-blue shards
      G.waves.push({x, y, r:26 + hv * 22, life:.22 + hv * .08, max:.22 + hv * .08, col:'#d9efff', fill:'#8ec9ff'});                                                                  // moonlight ring
      if(hv){ G.waves.push({x, y, r:54, life:.34, max:.34, col:'#ffffff', fill:'#4d86c4'}); G.shake = Math.max(G.shake || 0, .22); }
    }
  });
})();