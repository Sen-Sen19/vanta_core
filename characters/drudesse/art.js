// DRUDESSE art - "The Ancient Guardian". APPEARANCE ONLY (no skills, no gameplay). Same shared ragdoll (body.js): only sizes, colors, stance and drawn parts.
// LOOK: gentle forest goddess. Medium height, slender, warm golden skin, bare legs + bare feet, human ears, long silky green hair fading to gold at the tips
//   (small leaves / vines / tiny flowers woven in), natural floral crown + thin gold circlet with a small emerald, deep-green off-shoulder gown with ivory + muted gold accents,
//   translucent flowing sleeves, vine waist belt with an emerald, asymmetric skirt (short in front, long petal-and-leaf train behind), open back with a leaf-petal mantle,
//   a living Forest Blossom floating above one shoulder, and a soft emerald-gold particle aura (leaves, petals, pollen, faint runes).
// FLOATING: she HOVERS (LIFT px above the ground) and never walks. The ragdoll legs are long + invisible (they only set how high the waist floats, same trick as nethros);
//   her real bare legs are drawn by dangleLegs() in behind(): relaxed, toes pointed down, they sway and trail behind when she glides.
// Hooks used: body (sizes), colors, pose() = floating stance, attack() = default punch arms (no leg steps), foot() = hidden, behind() = aura + train + mantle + hair, torso() = off-shoulder bodice + vine belt,
//   front() = skirt + arm + sleeves + face + hair cap + crown + circlet + Forest Blossom.
// ATTACK: 4-hit combo poses in attack(), effects in comboFx(), timing / damage in skills.js.
(() => {
  // ---------- SETTINGS (easy to tweak) ----------
  const AURA_ON = true;       // soft particles + runes around her
  const AURA_N  = 16;         // how many particles (more = busier)
  const HAIR_LEN = 1;         // 1 = default, 1.3 = longer hair, 0.8 = shorter
  const BLOSSOM_X = -15, BLOSSOM_Y = -9;   // Forest Blossom spot relative to her shoulder (x: + forward, - behind; y: - up)
  const VEIL_ON = true;       // sheer face veil over her nose, mouth and chin
  const BOUNCE = 1;           // how much her hair swings (0 = none, 1.5 = looser)
  const VOLUME = 1.15;        // hair fullness (1 = sleek)
  const HR = 7.2;             // head radius (must match body.head.r below)
  const LIFT = 8;             // FLOAT HEIGHT: px her feet hang above the ground (0 = standing height). Bigger = higher. Her visible height grows by the same amount.
  const BOB  = 1.3;           // up-down bobbing while she floats (0 = none)
  const LEG = 23.3 + LIFT, TH = LEG * .52, SHN = LEG - TH, HOVER = LEG - 2;   // hidden ragdoll legs: they only decide how high the waist floats

  // ---------- PALETTE ----------
  const GREEN = '#174B35', GREEN_D = '#0e3022', GREEN_L = '#2d7a53', IVORY = '#F5F0DF', GOLD = '#B99B59', GOLD_L = '#e2c880';
  const EMER = '#2fd58a', EMER_D = '#1a8a5a', SKIN = '#f0c598', SKIN_D = '#d6a572', SKIN_L = '#ffe2c2', BLUSH = 'rgba(232,130,120,.35)';
  const HAIR_A = '#1d6a43', HAIR_B = '#2f9158', HAIR_C = '#dcbd6a', OUT = '#0b0f1c', OW = 1.3;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const legK = (th, Y) => { const a = Math.acos(clamp((Y - TH * Math.cos(th)) / SHN, -1, 1)); const k = th - a; return k > .05 ? k : th + a; };
  const holdLegs = (tg, Y) => { tg.tN = .04; tg.tF = -.04; Y = Math.min(Y, .985 * (TH + SHN)); tg.kN = legK(tg.tN, Y); tg.kF = legK(tg.tF, Y); };   // legs stay still, waist hangs at height Y
  const rnd = i => { const x = Math.sin(i * 127.1 + 7.3) * 43758.5; return x - Math.floor(x); };
  const hexRGB = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mixc = (a, b, k) => { const A = hexRGB(a), B = hexRGB(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',') + ')'; };
  const NOWT = {t: 0};        // behind() always runs first, so torso() / foot() (no time argument) can read the time from here

  // ---------- SMALL DRAWING HELPERS ----------
  function leaf(cx, bx, by, tx, ty, w, fill, out){        // pointed leaf / petal from base b to tip t, w = half width
    const mx = (bx + tx) / 2, my = (by + ty) / 2, dx = tx - bx, dy = ty - by, L = Math.hypot(dx, dy) || 1, nx = -dy / L * w, ny = dx / L * w;
    cx.beginPath(); cx.moveTo(bx, by); cx.quadraticCurveTo(mx + nx, my + ny, tx, ty); cx.quadraticCurveTo(mx - nx, my - ny, bx, by); cx.closePath();
    cx.fillStyle = fill; cx.fill();
    if(out){ cx.strokeStyle = OUT; cx.lineWidth = out; cx.lineJoin = 'round'; cx.stroke(); }
  }
  function flower(cx, x, y, r, petal, center){            // tiny 5-petal flower
    cx.fillStyle = petal;
    for(let i = 0; i < 5; i++){ const a = i * 1.2566 + .3; cx.beginPath(); cx.arc(x + Math.cos(a) * r * .7, y + Math.sin(a) * r * .7, r * .55, 0, 7); cx.fill(); }
    cx.fillStyle = center; cx.beginPath(); cx.arc(x, y, r * .45, 0, 7); cx.fill();
  }
  function gem(cx, x, y, r, W){                           // small emerald with a gold setting
    cx.fillStyle = W ? '#fff' : GOLD; cx.beginPath(); cx.arc(x, y, r + .8, 0, 7); cx.fill();
    cx.fillStyle = W ? '#fff' : EMER; cx.beginPath(); cx.moveTo(x, y - r); cx.lineTo(x + r * .8, y); cx.lineTo(x, y + r); cx.lineTo(x - r * .8, y); cx.closePath(); cx.fill();
    cx.fillStyle = 'rgba(255,255,255,.75)'; cx.fillRect(x - r * .15, y - r * .55, r * .3, r * .35);
  }
  function lotus(cx, x, y, sc, rot, W){                   // pink lotus: three rings of pointed petals (deep -> light) + golden center
    if(!W) glow(cx, x, y, 7 * sc, 'rgba(255,160,200,A)', .35);
    [['#d9578f', 8, 5.4, 2.2, 0], ['#ef78a8', 7, 4.5, 2, .35], ['#ffa6c8', 6, 3.5, 1.7, .1], ['#ffd9e8', 5, 2.4, 1.3, .5]].forEach((r, ri) => {
      for(let i = 0; i < r[1]; i++){ const a = rot + r[4] + i * 6.2832 / r[1];
        leaf(cx, x, y, x + Math.cos(a) * r[2] * sc, y + Math.sin(a) * r[2] * sc, r[3] * sc, W ? '#fff' : r[0], .5 * Math.max(.7, sc));
        if(!W && ri < 3){ cx.strokeStyle = 'rgba(255,240,248,.5)'; cx.lineWidth = .3; cx.beginPath(); cx.moveTo(x + Math.cos(a) * r[2] * sc * .3, y + Math.sin(a) * r[2] * sc * .3); cx.lineTo(x + Math.cos(a) * r[2] * sc * .85, y + Math.sin(a) * r[2] * sc * .85); cx.stroke(); } }
    });
    cx.fillStyle = W ? '#fff' : GOLD_L; cx.beginPath(); cx.arc(x, y, 1.15 * sc + .3, 0, 7); cx.fill();
    if(!W){ cx.fillStyle = '#fff3b0'; for(let i = 0; i < 6; i++){ const a = i * 1.047; cx.beginPath(); cx.arc(x + Math.cos(a) * 1.5 * sc, y + Math.sin(a) * 1.5 * sc, .35, 0, 7); cx.fill(); } }
  }
  function glow(cx, x, y, r, col, a){
    const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0));
    cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
  }
  const qpt = (p0, c, p1, k) => ({x:(1 - k) * (1 - k) * p0.x + 2 * (1 - k) * k * c.x + k * k * p1.x, y:(1 - k) * (1 - k) * p0.y + 2 * (1 - k) * k * c.y + k * k * p1.y});

  // how she is moving right now (used by the skirt, hair and mantle so they trail behind and lift when falling)
  function motion(f, t){
    const sp = clamp((f.vx || 0) * (f.face || 1) / 170, -1, 1);          // forward speed -1..1 (+ = running forward)
    const lift = f.gr ? 0 : clamp((f.vy || 0) / 600, -1, 1) * 4;         // falling lifts the cloth, rising lets it drop
    return {sp, lift, sw:Math.sin(t * 1.7), sw2:Math.sin(t * 1.1 + 1.3)};
  }

  // ---------- BEHIND THE BODY: aura, train, mantle, hair ----------
  function aura(cx, t, S, W){
    const bx = S.pel.x, by = S.pel.y - 4;
    glow(cx, bx, by, 38, 'rgba(60,220,140,A)', .16); glow(cx, bx, by - 4, 24, 'rgba(240,210,110,A)', .08);
    for(let i = 0; i < AURA_N; i++){
      const r1 = rnd(i + 1), r2 = rnd(i + 31), r3 = rnd(i + 57), per = 5 + r1 * 4;
      const k = ((t / per) + r2) % 1;                              // 0..1 life
      const x = bx + Math.sin(r3 * 40 + t * (.4 + r1 * .5)) * (13 + r2 * 12), y = by + 22 - k * (62 + r1 * 14);
      const a = Math.sin(k * Math.PI) * .85;
      const kind = i % 4;
      cx.globalAlpha = a;
      if(kind === 0){ cx.fillStyle = EMER; cx.beginPath(); cx.arc(x, y, .9 + r1 * .8, 0, 7); cx.fill(); }                 // emerald mote
      else if(kind === 1){ cx.fillStyle = GOLD_L; cx.beginPath(); cx.arc(x, y, .7 + r2 * .6, 0, 7); cx.fill(); }          // golden pollen
      else if(kind === 2){ const ang = t * 1.2 + i; leaf(cx, x, y, x + Math.cos(ang) * 3.4, y + Math.sin(ang) * 3.4, 1.1, HAIR_B, 0); }   // tiny drifting leaf
      else { const ang = t * .9 + i * 2; cx.save(); cx.translate(x, y); cx.rotate(ang); cx.fillStyle = IVORY; cx.beginPath(); cx.ellipse(0, 0, 2, 1.1, 0, 0, 7); cx.fill(); cx.restore(); }   // petal
    }
    // faint nature runes: three slots that fade in and out one after another
    cx.strokeStyle = EMER; cx.lineWidth = .9; cx.lineCap = 'round';
    for(let i = 0; i < 3; i++){
      const ph = (t * .22 + i / 3) % 1, a = Math.pow(Math.sin(ph * Math.PI), 3) * .6; if(a < .03) continue;
      const rx = bx + Math.cos(i * 2.1 + t * .15) * 24, ry = by - 4 + Math.sin(i * 2.1 + t * .15) * 10 - ph * 8, s = 3.2;
      cx.globalAlpha = a; cx.beginPath();
      if(i === 0){ cx.moveTo(rx, ry - s); cx.lineTo(rx, ry + s); cx.moveTo(rx, ry - s * .2); cx.lineTo(rx + s * .8, ry - s * .9); cx.moveTo(rx, ry + s * .4); cx.lineTo(rx - s * .8, ry - s * .2); }
      else if(i === 1){ cx.moveTo(rx - s * .7, ry - s); cx.lineTo(rx + s * .7, ry); cx.lineTo(rx - s * .7, ry + s); cx.moveTo(rx + s * .7, ry - s); cx.lineTo(rx + s * .7, ry + s); }
      else { cx.moveTo(rx, ry - s); cx.lineTo(rx - s * .8, ry + s * .6); cx.lineTo(rx + s * .8, ry + s * .6); cx.closePath(); cx.moveTo(rx, ry - s * .1); cx.lineTo(rx, ry + s); }
      cx.stroke();
    }
    cx.globalAlpha = 1;
  }

  function train(cx, t, S, M, W){        // long back of the dress: overlapping leaf + petal strands that trail behind her
    const px = S.pel.x, py = S.pel.y;
    const n = 7;
    for(let i = n - 1; i >= 0; i--){                                    // longest strands first (they sit at the back)
      const k = i / (n - 1);
      const tx = px - 4 - k * 4 - 10 * (1 - k * .35) - M.sp * (7 + 7 * (1 - k)) + Math.sin(t * 1.6 + i * .9) * 1.4;
      const ty = py + 14 + (1 - k) * 8 - M.lift * (1 - k * .5) + Math.sin(t * 1.3 + i) * .6;
      const bx = px - 2 - k * 3.5, by = py - 3 + k * 3;
      const col = i % 3 === 0 ? GREEN_L : (i % 3 === 1 ? GREEN : GREEN_D);
      leaf(cx, bx, by, Math.min(tx, bx - 3), Math.min(ty, -5), 4.4 - k * 1, W ? '#fff' : col, .6);
    }
    // ivory petal accents along the train
    for(let i = 0; i < 3; i++){
      const k = i / 2, bx = px - 3 - k * 2, by = py - 1;
      leaf(cx, bx, by, bx - 9 - k * 3 - M.sp * 6, Math.min(py + 12 + (1 - k) * 4 - M.lift, -5), 2.8, W ? '#fff' : IVORY, 0);
    }
  }

  function dangleLegs(cx, t, f, S, M, W){   // her real legs: bare, relaxed, floating. They trail behind when she glides and tuck up when she rises.
    const px = S.pel.x, py = S.pel.y, T2 = 10, S2 = 9.5, vy = f.vy || 0, rise = f.gr ? 0 : clamp(-vy / 400, 0, 1);
    [{far:true, ox:-1.2, th:-.17, ph:1.3}, {far:false, ox:.8, th:.11, ph:0}].forEach(L => {
      const th = L.th - M.sp * .55 + Math.sin(t * 1.5 + L.ph) * .05 + rise * .25;
      const kn = .24 + Math.abs(M.sp) * .3 + rise * .5 + Math.sin(t * 1.5 + L.ph + 1) * .05;
      const hip = {x:px + L.ox, y:py}, kneeP = {x:hip.x + Math.sin(th) * T2, y:hip.y + Math.cos(th) * T2}, sa = th - kn;
      const ank = {x:kneeP.x + Math.sin(sa) * S2, y:kneeP.y + Math.cos(sa) * S2}, toe = {x:ank.x + Math.sin(sa + .8) * 6, y:ank.y + Math.cos(sa + .8) * 6};
      const col = W ? '#fff' : (L.far ? SKIN_D : SKIN);
      // slim shin tapering into a fine ankle, then a graceful pointed foot (high arch, small heel, soft toes)
      const nx = Math.cos(sa), ny = -Math.sin(sa), fa = Math.atan2(toe.y - ank.y, toe.x - ank.x);
      const shinP = () => { cx.beginPath(); cx.moveTo(kneeP.x + nx * 1.9, kneeP.y + ny * 1.9); cx.lineTo(ank.x + nx * 1.05, ank.y + ny * 1.05);
        cx.lineTo(ank.x - nx * 1.05, ank.y - ny * 1.05); cx.quadraticCurveTo((kneeP.x + ank.x) / 2 - nx * 2.2, (kneeP.y + ank.y) / 2 - ny * 2.2, kneeP.x - nx * 1.9, kneeP.y - ny * 1.9); cx.closePath(); };
      const footP = () => { cx.beginPath(); cx.moveTo(-.4, -1.1); cx.bezierCurveTo(1.6, -1.2, 3.6, -.7, 6.4, .2); cx.quadraticCurveTo(7.1, .65, 6.3, .95);   // instep -> toe tip
        cx.quadraticCurveTo(5.2, 1.35, 4.2, 1.2); cx.quadraticCurveTo(2.5, .35, .8, 1.25); cx.quadraticCurveTo(-.9, 1.9, -1.2, .4); cx.quadraticCurveTo(-1.2, -.6, -.4, -1.1); cx.closePath(); };   // ball, arch, heel
      const onFoot = fn => { cx.save(); cx.translate(ank.x, ank.y); cx.rotate(fa); fn(); cx.restore(); };
      Body.capsule(cx, hip, kneeP, 4.4 + OW * 2, OUT);
      cx.strokeStyle = OUT; cx.lineWidth = OW * 1.7; cx.lineJoin = 'round'; shinP(); cx.stroke(); onFoot(() => { footP(); cx.stroke(); });
      Body.capsule(cx, hip, kneeP, 4.4, col); cx.fillStyle = col; shinP(); cx.fill(); onFoot(() => { cx.fillStyle = col; footP(); cx.fill(); });
      if(!W){
        onFoot(() => { cx.strokeStyle = 'rgba(140,85,50,.45)'; cx.lineWidth = .3; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(4.9, .45); cx.lineTo(6.3, .6); cx.stroke();   // one soft toe line
          cx.strokeStyle = GOLD_L; cx.lineWidth = .6; cx.beginPath(); cx.moveTo(.1, -1.1); cx.quadraticCurveTo(.9, .2, .1, 1.35); cx.moveTo(.5, 0); cx.quadraticCurveTo(2.8, -.5, 4.6, -.15); cx.stroke();   // gold anklet + fine foot chain
        });
      }
    });
  }

  function mantle(cx, t, S, M, W){       // botanical mantle starting at the shoulders, leaf + petal strands trailing behind
    const sh = S.sh;
    for(let i = 0; i < 5; i++){
      const k = i / 4, bx = sh.x - 2.5 - k * 1.2, by = sh.y + 1 + k * 2.5;
      const tx = bx - 9 - k * 5 - M.sp * 7 + Math.sin(t * 1.5 + i) * 1.3, ty = by + 11 + k * 6 - M.lift * .4 + Math.sin(t * 1.2 + i * 1.7) * .7;
      leaf(cx, bx, by, tx, ty, 3 - k * .5, W ? '#fff' : (i % 2 ? IVORY : GREEN_L), .6);
    }
  }

  // ---------- HAIR PHYSICS: every lock is a chain of soft points. The root stays on her head, motion travels down to the tips like real hair ----------
  function swing(f, t, key, pts){
    const all = f.drH || (f.drH = {}), n = pts.length;
    const s = all[key] || (all[key] = {t, pvx:f.vx || 0, pvy:f.vy || 0, patk:0, o:pts.map(() => ({x:0, y:0, vx:0, vy:0}))});
    const dt = clamp(t - s.t, 0, .05); s.t = t;
    if(dt > 0){                                                   // dt 0 = hit-stop: hair freezes too
      let ix = -((f.vx || 0) - s.pvx) * (f.face || 1), iy = -((f.vy || 0) - s.pvy) * .6;
      if((f.atk || 0) > s.patk + 1e-4){ ix -= 130; iy -= 60; }
      s.pvx = f.vx || 0; s.pvy = f.vy || 0; s.patk = f.atk || 0;
      for(let i = 1; i < n; i++){ const k = i / (n - 1); s.o[i].vx += ix * .24 * k * BOUNCE; s.o[i].vy += iy * .18 * k * BOUNCE; }
      const h = dt / 3;
      for(let step = 0; step < 3; step++) for(let i = 1; i < n; i++){
        const o = s.o[i], a = s.o[i - 1], b = s.o[Math.min(n - 1, i + 1)], K = 120 - 80 * i / (n - 1);   // stiff near the root, loose at the tips
        o.vx += (-K * o.x + 220 * (a.x + b.x - 2 * o.x) - 5 * o.vx) * h; o.vy += (-K * o.y + 220 * (a.y + b.y - 2 * o.y) - 6 * o.vy) * h;
        o.x = clamp(o.x + o.vx * h, -14, 14); o.y = clamp(o.y + o.vy * h, -9, 9);
      }
    }
    return pts.map((q, i) => ({x:q.x + s.o[i].x, y:q.y + s.o[i].y}));
  }
  function strands(cx, e, n, from){                              // fine individual hairs inside a lock: this is what makes it read as hair, not a solid shape
    cx.lineCap = 'round';
    [[.18, 'rgba(225,255,225,.4)'], [.34, 'rgba(8,60,35,.45)'], [.52, 'rgba(190,245,200,.28)'], [.68, 'rgba(8,60,35,.35)'], [.84, 'rgba(240,225,150,.35)']].forEach((r, j) => {
      cx.strokeStyle = r[1]; cx.lineWidth = .35; cx.beginPath();
      for(let i = from + j % 3; i < n - 1; i++){ const q = {x:e.L[i].x + (e.R[i].x - e.L[i].x) * r[0], y:e.L[i].y + (e.R[i].y - e.L[i].y) * r[0]}; i === from + j % 3 ? cx.moveTo(q.x, q.y) : cx.lineTo(q.x, q.y); }
      cx.stroke();
    });
  }
  function wisp(cx, pts, side){                                  // a loose flyaway hair beside a lock
    cx.strokeStyle = HAIR_B; cx.lineWidth = .45; cx.lineCap = 'round'; cx.beginPath();
    for(let i = 3; i < pts.length; i++){ const k = i / (pts.length - 1), x = pts[i].x + side * Math.sin(k * 3.1) * 4.2, y = pts[i].y + k * 1.5; i === 3 ? cx.moveTo(pts[i].x, pts[i].y) : cx.lineTo(x, y); }
    cx.stroke();
  }

  // ---------- WAVY HAIR HELPERS ----------
  // A "ribbon" = a tapered, filled strand along a list of spine points (so hair is a smooth shape with a real outline, not a chain of blobs).
  function ribbon(cx, pts, wf, fill, out, outOnly){
    const n = pts.length, Lp = [], Rp = [];
    for(let i = 0; i < n; i++){
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, w = wf(i / (n - 1)) / 2;
      Lp.push({x:pts[i].x - dy / l * w, y:pts[i].y + dx / l * w}); Rp.push({x:pts[i].x + dy / l * w, y:pts[i].y - dx / l * w});
    }
    cx.beginPath(); cx.moveTo(Lp[0].x, Lp[0].y);
    for(let i = 1; i < n; i++) cx.lineTo(Lp[i].x, Lp[i].y);
    for(let i = n - 1; i >= 0; i--) cx.lineTo(Rp[i].x, Rp[i].y);
    cx.closePath();
    if(outOnly){ cx.fillStyle = OUT; cx.fill(); cx.strokeStyle = OUT; cx.lineWidth = out; cx.lineJoin = 'round'; cx.stroke(); return {L:Lp, R:Rp}; }
    cx.fillStyle = fill; cx.fill();
    if(out){ cx.strokeStyle = 'rgba(6,45,26,.55)'; cx.lineWidth = out; cx.lineJoin = 'round'; cx.stroke(); }
    return {L:Lp, R:Rp};
  }
  function waveSpine(p0, c, p1, N, amp, fr, ph, t){      // curve p0 -> p1 with a smooth S-wave pushed sideways (wave grows toward the tips = loose, silky waves)
    const pts = [];
    for(let i = 0; i <= N; i++){
      const k = i / N, q = qpt(p0, c, p1, k), q2 = qpt(p0, c, p1, Math.min(1, k + .02)), q1 = qpt(p0, c, p1, Math.max(0, k - .02));
      const dx = q2.x - q1.x, dy = q2.y - q1.y, l = Math.hypot(dx, dy) || 1;
      const off = amp * Math.pow(k, .75) * Math.min(1, k * 4) * Math.sin(k * fr * 6.2832 + ph + t * 1.25);
      pts.push({x:q.x - dy / l * off, y:q.y + dx / l * off});
    }
    return pts;
  }
  function hairFill(cx, a, b, dark, W){
    if(W) return '#fff';
    const g = cx.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, mixc(HAIR_A, '#000000', dark)); g.addColorStop(.38, mixc(HAIR_A, HAIR_B, .55 - dark)); g.addColorStop(.74, mixc(HAIR_B, '#4cc084', .25 - dark * .5)); g.addColorStop(1, HAIR_C);
    return g;
  }

  function hair(cx, t, S, M, W){         // long, silky WAVY hair: green at the roots -> gold at the tips, loose S-waves, flowers + leaves woven in
    const hd = S.head, sh = S.sh, N = 18;
    const locks = [                       // back to front. ox/oy = where it leaves the head, len = how far below the shoulder it falls, dx = how far behind her it ends, amp/fr = wave size / count
      {ox:-5.6, oy:-1.6, len:38, dx:-13, amp:3.6, fr:1.45, ph:.0,  w:9.4, dark:.28},
      {ox:-4.6, oy:-3.0, len:32, dx:-16, amp:3.2, fr:1.7,  ph:2.4, w:8.2, dark:.2},
      {ox:-5.0, oy:.8,   len:35, dx:-9,  amp:3.8, fr:1.3,  ph:4.1, w:8.6, dark:.1},
      {ox:-4.2, oy:-.4,  len:40, dx:-11, amp:4.0, fr:1.5,  ph:1.2, w:7.8, dark:.04},
      {ox:-3.8, oy:-2.4, len:29, dx:-7,  amp:3.0, fr:1.85, ph:3.3, w:6.6, dark:0},
      {ox:-3.6, oy:1.4,  len:25, dx:-6,  amp:2.6, fr:1.9,  ph:5.2, w:5.4, dark:0}
    ];
    const built = locks.map((st, si) => {
      const p0 = {x:hd.x + st.ox, y:hd.y + st.oy};
      const p1 = {x:sh.x + st.dx - M.sp * 32 * (.6 + st.len / 60) + Math.sin(t * 1.3 + si * 1.1) * 2.6, y:sh.y + st.len * HAIR_LEN - M.lift * .8 + Math.sin(t * 1.1 + si) * .8};
      const c = {x:p0.x - 7 - si * .6 - M.sp * 12, y:p0.y + 5 + (si % 2) * 2};
      const pts = swing(NOWT.f, t, 'b' + si, waveSpine(p0, c, p1, N, st.amp * (1 + Math.abs(M.sp) * .4), st.fr, st.ph, t));
      const wf = k => VOLUME * st.w * (.42 + .58 * Math.sin(Math.min(1, k * 1.15 + .12) * 1.5708 + .2)) * (1 - Math.pow(k, 1.9) * .86);   // full at the head, tapering to fine soft tips
      return {st, si, p0, p1, pts, wf};
    });
    built.forEach(o => ribbon(cx, o.pts, o.wf, null, OW * 1.5, true));                         // 1) one merged dark outline behind the whole mass of hair (no heavy lines between the waves)
    built.forEach(({st, si, p0, p1, pts, wf}) => {
      const e = ribbon(cx, pts, wf, hairFill(cx, p0, p1, st.dark, W), .55);                      // 2) the colored waves on top, separated only by a thin soft line
      if(W) return;
      strands(cx, e, pts.length, 2); if(si % 2 === 0) wisp(cx, pts, si === 2 ? 1 : -1);
      cx.lineCap = 'round';                                                       // silky highlight that follows the wave
      cx.strokeStyle = 'rgba(205,255,220,' + (.3 - st.dark * .4) + ')'; cx.lineWidth = .8; cx.beginPath();
      for(let i = 2; i < N - 3; i++){ const q = {x:(pts[i].x * 2 + e.L[i].x) / 3, y:(pts[i].y * 2 + e.L[i].y) / 3}; i === 2 ? cx.moveTo(q.x, q.y) : cx.lineTo(q.x, q.y); } cx.stroke();
      cx.strokeStyle = 'rgba(8,60,35,.4)'; cx.lineWidth = .6; cx.beginPath();     // shadow line between waves
      for(let i = 3; i < N - 2; i++){ const q = {x:(pts[i].x * 2 + e.R[i].x) / 3, y:(pts[i].y * 2 + e.R[i].y) / 3}; i === 3 ? cx.moveTo(q.x, q.y) : cx.lineTo(q.x, q.y); } cx.stroke();
      if(si === 3){ const a = pts[5], b = pts[9], d = pts[13];                      // flowers + leaves woven into the waves
        flower(cx, a.x + 1, a.y, 1.7, IVORY, GOLD_L); leaf(cx, a.x, a.y, a.x - 3.4, a.y + 2.8, 1.1, '#3fae6a', .6);
        leaf(cx, b.x, b.y, b.x - 3.2, b.y + 2.4, 1.1, '#3fae6a', .6); flower(cx, d.x, d.y, 1.4, IVORY, GOLD_L); }
      if(si === 2){ const a = pts[7]; flower(cx, a.x, a.y, 1.5, IVORY, GOLD_L); leaf(cx, a.x, a.y, a.x + 2.8, a.y + 3, 1, '#3fae6a', .6); }
      if(si === 1){ const a = pts[10]; leaf(cx, a.x, a.y, a.x - 3.2, a.y + 2.2, 1, '#3fae6a', .6); }
    });
    if(!W){                                                                       // slim gold hair ring holding the waves at the nape
      const a = {x:hd.x - 4.6, y:hd.y + 4.2}; cx.strokeStyle = GOLD; cx.lineWidth = 1.7; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(a.x - 2.4, a.y - 1.4); cx.lineTo(a.x + 1.6, a.y + 2); cx.stroke();
      gem(cx, a.x - .4, a.y + .3, 1.1, false);
    }
  }

  // ---------- FRONT PARTS ----------
  function sleeve(cx, Arm, M, W, far){                 // translucent flowing sleeve with tiny flowers and a drifting cuff
    const s = Arm.s, el = Arm.el, hd = Arm.hand;
    const nrm = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1; return {x:-dy / L, y:dx / L}; };
    const n1 = nrm(s, el), n2 = nrm(el, hd), nm = {x:(n1.x + n2.x) / 2, y:(n1.y + n2.y) / 2};
    const h0 = 2.1, h1 = 2.6, h2 = 3.6;
    cx.beginPath();
    cx.moveTo(s.x + n1.x * h0, s.y + n1.y * h0); cx.lineTo(el.x + nm.x * h1, el.y + nm.y * h1); cx.lineTo(hd.x + n2.x * h2, hd.y + n2.y * h2);
    cx.lineTo(hd.x - n2.x * h2, hd.y - n2.y * h2); cx.lineTo(el.x - nm.x * h1, el.y - nm.y * h1); cx.lineTo(s.x - n1.x * h0, s.y - n1.y * h0); cx.closePath();
    cx.fillStyle = W ? '#fff' : (far ? 'rgba(14,48,34,.72)' : 'rgba(30,95,66,.68)'); cx.fill();
    cx.strokeStyle = W ? '#fff' : 'rgba(245,240,223,.55)'; cx.lineWidth = .7; cx.lineJoin = 'round'; cx.stroke();
    // drifting cuff: the sleeve end falls down and trails behind when she moves
    const tip = {x:hd.x - M.sp * 5, y:hd.y + 6.5 - M.lift * .5 + Math.sin(NOWT.t * 2 + (far ? 1 : 0)) * .7};
    cx.beginPath(); cx.moveTo(hd.x + n2.x * h2, hd.y + n2.y * h2); cx.quadraticCurveTo(hd.x + n2.x * h2 * .6 + (tip.x - hd.x) * .5, (hd.y + tip.y) / 2, tip.x, tip.y); cx.quadraticCurveTo(hd.x - n2.x * h2 * .6 + (tip.x - hd.x) * .5, (hd.y + tip.y) / 2, hd.x - n2.x * h2, hd.y - n2.y * h2); cx.closePath();
    cx.fillStyle = W ? '#fff' : 'rgba(30,95,66,.5)'; cx.fill(); cx.stroke();
    if(!W){ [.3, .62].forEach((k, i) => { const p = k < .5 ? {x:s.x + (el.x - s.x) * (k * 2), y:s.y + (el.y - s.y) * (k * 2)} : {x:el.x + (hd.x - el.x) * ((k - .5) * 2), y:el.y + (hd.y - el.y) * ((k - .5) * 2)};
      flower(cx, p.x + nm.x * (i ? -1.6 : 1.6), p.y + nm.y * (i ? -1.6 : 1.6), 1.1, IVORY, GOLD_L); }); }
  }

  function skirt(cx, t, S, M, W){                       // short in FRONT (legs + feet stay visible), longer at the back (the train is in behind())
    const px = S.pel.x, py = S.pel.y;
    const fx = px + 8.6 - M.sp * 3, fy = py + 8 - M.lift * .6, bx = px - 6.5 - M.sp * 5, by = py + 14 - M.lift;
    cx.beginPath(); cx.moveTo(px + 4.8, py - 3); cx.quadraticCurveTo(px + 8, py + 1, fx, fy);
    const n = 5; let prev = {x:fx, y:fy};
    for(let i = 1; i <= n; i++){ const k = i / n, q = {x:fx + (bx - fx) * k, y:fy + (by - fy) * k}; cx.quadraticCurveTo((prev.x + q.x) / 2, (prev.y + q.y) / 2 + 3, q.x, q.y); prev = q; }
    cx.quadraticCurveTo(px - 6, py + 3, px - 4.8, py - 3); cx.closePath();
    cx.fillStyle = W ? '#fff' : GREEN; cx.fill(); cx.strokeStyle = OUT; cx.lineWidth = OW; cx.lineJoin = 'round'; cx.stroke();
    // overlapping petal layer
    for(let i = 0; i < 5; i++){
      const k = i / 4, wx = px + 4 - k * 8.6, wy = py - 2 + k * .6;
      const tx = fx + (bx - fx) * (.05 + k * .9) - M.sp * 1.5, ty = fy + (by - fy) * (.05 + k * .9) - 3 + Math.sin(t * 1.8 + i) * .5;
      leaf(cx, wx, wy, tx, ty, 3.6, W ? '#fff' : (i === 1 || i === 3 ? IVORY : GREEN_L), W ? 0 : .5);
    }
    if(!W){ flower(cx, px + 3.2, py + 3, 1.3, IVORY, GOLD_L); flower(cx, px - 2.4, py + 7, 1.1, IVORY, GOLD_L);
      leaf(cx, px + 8, py + 6, px + 12 - M.sp * 3, py + 11, 1.4, '#3fae6a', .8); }       // a leaf along the side edge
  }

  function blossom(cx, t, S, M, W){                     // the Forest Blossom: a small living flower floating above one shoulder
    const bob = Math.sin(t * 2.1) * 1.6, x = S.sh.x + BLOSSOM_X, y = S.sh.y + BLOSSOM_Y + bob;
    if(!W) glow(cx, x, y, 9, 'rgba(240,215,110,A)', .4);
    cx.save(); cx.translate(x, y); cx.rotate(Math.sin(t * .9) * .12); cx.scale(.72, .72);
    leaf(cx, 0, 2, -3.6, 6.2, 1.4, W ? '#fff' : GREEN_L, .8); leaf(cx, 0, 2, 3.6, 6.2, 1.4, W ? '#fff' : GREEN, .8);       // deep-green sepals at the base
    for(let i = 0; i < 6; i++){ const a = -Math.PI / 2 + (i - 2.5) * .62 + Math.sin(t * 1.4 + i) * .04;                      // soft ivory petals
      leaf(cx, 0, 0, Math.cos(a) * 6.2, Math.sin(a) * 6.2, 2.2, W ? '#fff' : (i % 2 ? '#fffaf0' : IVORY), .8); }
    cx.fillStyle = W ? '#fff' : GOLD_L; cx.beginPath(); cx.arc(0, 0, 2.7, 0, 7); cx.fill();                                    // glowing golden center
    if(!W){ cx.fillStyle = 'rgba(255,240,170,.6)'; cx.beginPath(); cx.arc(0, 0, 3.6 + Math.sin(t * 3) * .4, 0, 7); cx.fill(); }
    gem(cx, 0, 0, 1.7, W);                                                                                                       // small emerald crystal in the middle
    cx.restore();
    if(!W){ for(let i = 0; i < 5; i++){ const a = t * (.8 + i * .13) + i * 1.3, r = 7 + Math.sin(t + i) * 1.5;               // little particles around it
      cx.globalAlpha = .5 + .4 * Math.sin(t * 2 + i); cx.fillStyle = i % 2 ? GOLD_L : EMER; cx.beginPath(); cx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * .8, .8, 0, 7); cx.fill(); }
      cx.globalAlpha = 1; }
  }

  function veil(cx, t, W){                              // sheer ivory face veil (head frame): sits below the eyes, drapes past the chin
    const s = Math.sin(t * 1.7) * .45, s2 = Math.sin(t * 2.3 + 1) * .35;
    const top = () => { cx.moveTo(-2.4, .5); cx.quadraticCurveTo(2.4, 2.2, 6.9, 1.05); };
    cx.beginPath(); top();
    cx.bezierCurveTo(7.7, 3.4, 6.9, 6.2, 6.1 + s, 8.8); cx.quadraticCurveTo(4.6 + s2, 8, 3.2 + s2, 9.4); cx.quadraticCurveTo(1.7 + s, 8, .2 + s, 8.6);
    cx.bezierCurveTo(-1.2, 6.4, -2.3, 3.4, -2.4, .5); cx.closePath();
    if(W){ cx.fillStyle = '#fff'; cx.fill(); return; }
    const g = cx.createLinearGradient(0, 1, 1, 9.4); g.addColorStop(0, 'rgba(245,240,223,.55)'); g.addColorStop(.55, 'rgba(225,244,228,.43)'); g.addColorStop(1, 'rgba(120,205,160,.38)');
    cx.fillStyle = g; cx.fill(); cx.strokeStyle = 'rgba(11,15,28,.55)'; cx.lineWidth = .5; cx.lineJoin = 'round'; cx.stroke();
    cx.lineCap = 'round'; cx.strokeStyle = 'rgba(255,255,255,.65)'; cx.lineWidth = .3; cx.beginPath();      // soft folds
    cx.moveTo(5.8, 2.4); cx.quadraticCurveTo(5.4, 5.4, 4.4 + s2, 7.8); cx.moveTo(2.6, 2.8); cx.quadraticCurveTo(2.8, 5.2, 1.7 + s, 7.4); cx.stroke();
    cx.strokeStyle = GOLD; cx.lineWidth = .8; cx.beginPath(); top(); cx.stroke();                           // gold hem along the top
    cx.fillStyle = GOLD_L; [[.2, 1.25], [2.4, 1.5], [4.7, 1.4], [5.6, 8.1], [3.2, 8.7], [1, 8]].forEach((q, i) => { cx.beginPath(); cx.arc(q[0] + (i > 2 ? s2 : 0), q[1] + (i < 3 ? .55 : 0), .32, 0, 7); cx.fill(); });   // tiny gold beads
  }

  function head(cx, t, S, f, W){                        // face + ear + hair cap + crown + circlet, in the head's own rotated frame (x = forward, y = down)
    const ha = Math.atan2(S.head.x - S.sh.x, -(S.head.y - S.sh.y)), r = HR;
    cx.save(); cx.translate(S.head.x, S.head.y); cx.rotate(ha);
    cx.scale(.93, .93);                                   // a slightly smaller head = a more slender, graceful body
    // soft golden glow behind the head (goddess radiance)
    if(!W){ glow(cx, -1, -.5, 15, 'rgba(255,230,140,A)', .2); }
    // elegant OVAL face in profile: high smooth forehead, fine straight nose, full soft lips, small tapered chin, delicate jaw
    const faceP = () => {
      cx.beginPath(); cx.moveTo(1.4, -6.6); cx.bezierCurveTo(4.2, -6.3, 5.5, -4.6, 5.4, -3.2);          // forehead
      cx.lineTo(5.1, -1.9); cx.quadraticCurveTo(5.4, -1, 6.9, .8);                                        // brow -> fine nose bridge -> tip
      cx.quadraticCurveTo(6.7, 1.7, 5.6, 1.9);                                                            // under the nose
      cx.lineTo(5.8, 2.7); cx.quadraticCurveTo(6.2, 3.3, 5.4, 3.55); cx.quadraticCurveTo(6, 4.15, 5.3, 4.75); // lips (upper small, lower fuller)
      cx.quadraticCurveTo(4.7, 5.2, 4.8, 5.6); cx.quadraticCurveTo(4.7, 6.4, 3.4, 6.6);                       // small dip under the lip, then a refined chin that comes forward to a soft point
      cx.quadraticCurveTo(1.6, 6.6, -.5, 5.8); cx.quadraticCurveTo(-2.9, 5, -4.3, 2.8);                  // long, clean jaw line sweeping up to the ear
      cx.bezierCurveTo(-7.4, 1.2, -7.2, -4.8, -3.4, -6.2); cx.bezierCurveTo(-1.8, -7, 0, -6.8, 1.4, -6.6); cx.closePath();
    };
    faceP(); cx.fillStyle = OUT; cx.fill(); cx.lineWidth = 2.2; cx.lineJoin = 'round'; cx.strokeStyle = OUT; cx.stroke();
    faceP();
    if(W){ cx.fillStyle = '#fff'; cx.fill(); }
    else{
      const g = cx.createLinearGradient(0, -6.6, 0, 7.7); g.addColorStop(0, SKIN_L); g.addColorStop(.45, SKIN); g.addColorStop(1, '#e8b88a'); cx.fillStyle = g; cx.fill();
      cx.save(); faceP(); cx.clip();
      cx.fillStyle = 'rgba(255,240,215,.45)'; cx.beginPath(); cx.ellipse(3.6, -4.1, 1.8, 1.1, .2, 0, 7); cx.fill();           // forehead highlight
      cx.fillStyle = BLUSH; cx.beginPath(); cx.ellipse(1.9, 2.5, 2.1, 1.15, -.1, 0, 7); cx.fill();                              // soft blush on the cheek
      cx.fillStyle = 'rgba(190,120,80,.22)'; cx.beginPath(); cx.ellipse(-1, 6.6, 3.4, 1.1, .35, 0, 7); cx.fill();                // soft shadow under the jaw
      cx.restore();
      // ear (hair is tucked behind it) + small gold drop earring with an emerald
      cx.fillStyle = SKIN_D; cx.beginPath(); cx.ellipse(-2.7, 1.1, 1.05, 1.7, .12, 0, 7); cx.fill();
      cx.strokeStyle = 'rgba(150,90,60,.6)'; cx.lineWidth = .4; cx.beginPath(); cx.arc(-2.6, 1, .55, 3.6, 5.8); cx.stroke();
      // almond eye: big deep-emerald iris with a bright catchlight, thick upper lash with a graceful flick, soft gold lid shadow, fine arched brow
      const blink = (Math.sin(t * .9) > .985 || ((t * .43) % 1) > .975) ? .15 : 1, ey = -.3;
      cx.fillStyle = 'rgba(226,190,110,.28)'; cx.beginPath(); cx.ellipse(3.4, ey - 1.8 * blink, 2.3, .8, -.12, 0, 7); cx.fill();         // lid shadow
      cx.save(); cx.beginPath(); cx.moveTo(1, ey + .4); cx.quadraticCurveTo(3.3, ey - 2.7 * blink, 5.5, ey - .3); cx.quadraticCurveTo(3.5, ey + 1.5 * blink, 1, ey + .4); cx.closePath(); cx.fillStyle = '#fff8ec'; cx.fill(); cx.clip();
      const ig = cx.createRadialGradient(3.9, ey - .5, .1, 3.9, ey, 2.4); ig.addColorStop(0, '#46e39a'); ig.addColorStop(.55, '#17894f'); ig.addColorStop(1, '#0a3d22');
      cx.fillStyle = ig; cx.beginPath(); cx.ellipse(3.9, ey - .1, 1.25, 1.7, 0, 0, 7); cx.fill();
      cx.fillStyle = '#04150b'; cx.beginPath(); cx.ellipse(4, ey - .05, .62, 1.05, 0, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(255,255,255,.97)'; cx.beginPath(); cx.ellipse(3.4, ey - .9, .5, .46, 0, 0, 7); cx.fill(); cx.beginPath(); cx.arc(4.5, ey + .55, .24, 0, 7); cx.fill();
      cx.restore();
      cx.strokeStyle = '#2a1812'; cx.lineWidth = .85; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(.7, ey - .6); cx.quadraticCurveTo(1.3, ey + .15, 1, ey + .35); cx.moveTo(1, ey + .4); cx.quadraticCurveTo(3.3, ey - 2.7 * blink, 5.5, ey - .3); cx.lineTo(6.05, ey - 1); cx.stroke();   // thick upper lash line + wing flick
      cx.lineWidth = .3; cx.beginPath(); cx.moveTo(4.3, ey - 1.7 * blink); cx.lineTo(4.8, ey - 2.2 * blink); cx.moveTo(5, ey - 1.1 * blink); cx.lineTo(5.6, ey - 1.6 * blink); cx.stroke();   // lashes
      cx.strokeStyle = 'rgba(80,45,30,.45)'; cx.lineWidth = .4; cx.beginPath(); cx.moveTo(1.4, ey + .75); cx.quadraticCurveTo(3.3, ey + 1.4 * blink, 5, ey + .3); cx.stroke();      // faint lower lash line
      cx.strokeStyle = 'rgba(95,60,38,.8)'; cx.lineWidth = .42; cx.beginPath(); cx.moveTo(1.2, ey - 2.5); cx.quadraticCurveTo(3.4, ey - 3.9, 5.4, ey - 2.7); cx.stroke();                         // fine arched brow
      // nose, lips: a rosy glossy lower lip, a smaller upper lip and a soft closed smile
      cx.strokeStyle = 'rgba(150,100,70,.5)'; cx.lineWidth = .4; cx.beginPath(); cx.moveTo(5.3, .3); cx.quadraticCurveTo(6.2, 1.2, 5.7, 1.8); cx.stroke();
      cx.fillStyle = 'rgba(196,84,100,.9)'; cx.beginPath(); cx.moveTo(5.8, 2.75); cx.quadraticCurveTo(6.1, 3.25, 5.45, 3.5); cx.quadraticCurveTo(4.6, 3.75, 3.95, 3.5); cx.quadraticCurveTo(4.8, 3.1, 5.8, 2.75); cx.fill();           // upper lip
      cx.fillStyle = 'rgba(224,110,124,.95)'; cx.beginPath(); cx.moveTo(5.45, 3.55); cx.quadraticCurveTo(6, 4.15, 5.3, 4.7); cx.quadraticCurveTo(4.4, 4.75, 3.95, 3.55); cx.quadraticCurveTo(4.7, 3.85, 5.45, 3.55); cx.fill();   // lower lip
      cx.fillStyle = 'rgba(255,230,230,.75)'; cx.beginPath(); cx.ellipse(5.05, 4.1, .4, .22, -.4, 0, 7); cx.fill();                                                                // lip gloss
      cx.strokeStyle = '#a24a50'; cx.lineWidth = .45; cx.beginPath(); cx.moveTo(5.5, 3.5); cx.quadraticCurveTo(4.6, 3.8, 3.8, 3.45); cx.stroke();
      // tiny gold + emerald mark between the brows (like a small blessing mark)
      cx.fillStyle = EMER; cx.beginPath(); cx.moveTo(5.3, -3.4); cx.lineTo(5.7, -2.9); cx.lineTo(5.3, -2.4); cx.lineTo(4.9, -2.9); cx.closePath(); cx.fill();
    }

    if(VEIL_ON) veil(cx, t, W);

    // hair cap: smooth crown with a wavy side-swept fringe, the rest tucks behind the ear (the long waves fall from behind in behind())
    const capP = () => {
      cx.beginPath(); cx.moveTo(5.9, -3.7); cx.bezierCurveTo(6.9, -7.6, 2.6, -10.6, -2, -9.8); cx.bezierCurveTo(-6.6, -8.3, -8.9, -4, -8.3, 2); cx.lineTo(-6.6, 4.8);
      cx.bezierCurveTo(-5.4, 3.4, -4.9, 1.4, -4.6, -.3); cx.bezierCurveTo(-4.3, -1.2, -3.2, 1, -1.8, 2.2);                      // covers the temple
      cx.bezierCurveTo(-.4, 1.4, .2, -.2, 1.1, -1.5); cx.bezierCurveTo(1.9, -2.7, 3.2, -3.9, 4.5, -4.3); cx.bezierCurveTo(5, -4.4, 5.5, -4.2, 5.9, -3.7); cx.closePath();     // long side-swept bangs sweeping over the forehead
    };
    capP(); cx.fillStyle = W ? '#fff' : (() => { const g = cx.createLinearGradient(0, -9, -6, 4); g.addColorStop(0, HAIR_B); g.addColorStop(1, HAIR_A); return g; })(); cx.fill();
    cx.strokeStyle = OUT; cx.lineWidth = OW * .9; cx.lineJoin = 'round'; cx.stroke();
    if(!W){
      cx.save(); capP(); cx.clip(); cx.lineCap = 'round';
      cx.strokeStyle = 'rgba(205,255,220,.5)'; cx.lineWidth = .9; cx.beginPath(); cx.moveTo(4.4, -5.6); cx.bezierCurveTo(2.4, -8.4, -2.2, -8.3, -4.6, -5.6); cx.stroke();              // shine band over the crown
      cx.strokeStyle = 'rgba(8,60,35,.45)'; cx.lineWidth = .5;
      [[4.4, -4.6, -.6, -7.6, -5.8, -3.2], [3.2, -4.4, -.8, -6.4, -5.2, -1.2], [1.6, -3.6, -1.8, -5, -4.8, .6]].forEach(s => { cx.beginPath(); cx.moveTo(s[0], s[1]); cx.quadraticCurveTo(s[2], s[3], s[4], s[5]); cx.stroke(); });   // strands sweeping back from the part
      cx.restore();
    }
    // pink lotus flowers cover her ear and cheek (instead of side hair)
    {
      const strands = [{a:{x:.1, y:-1.2}, c:{x:-.4, y:2}, b:{x:1.7, y:5.6}, w:1.6, ph:.5}, {a:{x:-.6, y:-.6}, c:{x:-1.4, y:2.4}, b:{x:-.2, y:6.4}, w:1.4, ph:2.6}]
        .map(o => ({...o, pts:waveSpine(o.a, o.c, o.b, 10, .7, 1.1, o.ph, t), wf:k => o.w * (1 - Math.pow(k, 1.8) * .85)}));
      strands.forEach(l => ribbon(cx, l.pts, l.wf, null, OW * 1.1, true));
      strands.forEach(l => ribbon(cx, l.pts, l.wf, hairFill(cx, l.a, l.b, 0, W), .4));
    }
    lotus(cx, -3.4, 1.6, .78, -.4 + Math.sin(t * .9) * .05, W);
    lotus(cx, -1.3, 4.5, .46, .6 + Math.sin(t * 1.1) * .06, W);
    if(!W){ leaf(cx, -5.8, 3.8, -8.2, 6.2, 1.1, '#3fae6a', .5); leaf(cx, -4.6, 4.6, -5.4, 7.6, 1, GREEN_L, .5); }

    // thin golden circlet across the forehead with a small emerald at its center
    cx.strokeStyle = W ? '#fff' : GOLD; cx.lineWidth = 1.2; cx.lineCap = 'round'; cx.beginPath(); cx.arc(0, 0, r * .98, -.35, -2.7, true); cx.stroke();
    // natural floral crown: vine, leaves and little flowers along the top of the head
    if(!W){
      cx.strokeStyle = '#2f8a52'; cx.lineWidth = .9; cx.beginPath(); cx.arc(0, 0, r + .9, -.55, -2.9, true); cx.stroke();
      for(let i = 0; i < 6; i++){ const a = -.6 - i * .42, px = Math.cos(a) * (r + 1), py = Math.sin(a) * (r + 1);
        if(i % 2) leaf(cx, px, py, px + Math.cos(a - 1.1) * 3.4, py + Math.sin(a - 1.1) * 3.4, 1.1, '#3fae6a', .7);
        else flower(cx, px, py, 1.5, IVORY, GOLD_L); }
      leaf(cx, Math.cos(-.5) * (r + 1), Math.sin(-.5) * (r + 1), r + 3.2, -r * .1, 1.1, '#3fae6a', .7);
    }
    gem(cx, Math.cos(-.72) * r * .98, Math.sin(-.72) * r * .98, 1.05, W);
    cx.restore();
  }

  function frontLock(cx, t, S, M, W){    // wavy hair that falls in FRONT over the near shoulder and covers the side of her body, ending at her hands
    const hd = S.head, sh = S.sh, hy = S.aN.hand.y, N = 14;
    const L = [   // root (relative to the head), end (relative to the shoulder), wave, width
      {rx:-2.8, ry:2.2, ex:-3.4, ey:hy - sh.y + 3,  amp:1.9, fr:1.35, ph:.6,  w:4.2, dark:.18},
      {rx:-1.6, ry:3.4, ex:.6,   ey:hy - sh.y + 5,  amp:1.8, fr:1.5,  ph:2.5, w:3.8, dark:.08},
      {rx:-.4,  ry:4.4, ex:3.0,  ey:hy - sh.y + 1,  amp:1.6, fr:1.65, ph:4.2, w:3.2, dark:0}
    ].map((o, si) => {
      const b = {x:hd.x + o.rx, y:hd.y + o.ry}, e = {x:sh.x + o.ex - M.sp * 14 + Math.sin(t * 1.5 + si) * 1.3, y:sh.y + o.ey - M.lift * .4 + Math.sin(t * 1.2 + si) * .5}, c = {x:b.x + 3.2, y:(b.y + e.y) / 2 - 3};
      return {o, b, e, pts:swing(NOWT.f, t, 'f' + si, waveSpine(b, c, e, N, o.amp * (1 + Math.abs(M.sp) * .4), o.fr, o.ph, t)), wf:k => VOLUME * o.w * (.55 + .45 * Math.sin(Math.min(1, k * 1.2 + .1) * 1.5708 + .2)) * (1 - Math.pow(k, 1.9) * .84)};
    });
    L.forEach(l => ribbon(cx, l.pts, l.wf, null, OW * 1.4, true));
    L.forEach(l => {
      const e2 = ribbon(cx, l.pts, l.wf, hairFill(cx, l.b, l.e, l.o.dark, W), .55);
      if(W) return;
      strands(cx, e2, l.pts.length, 2);
      cx.strokeStyle = 'rgba(205,255,220,.38)'; cx.lineWidth = .7; cx.lineCap = 'round'; cx.beginPath();
      for(let i = 2; i < N - 2; i++){ const q = {x:(l.pts[i].x * 2 + e2.L[i].x) / 3, y:(l.pts[i].y * 2 + e2.L[i].y) / 3}; i === 2 ? cx.moveTo(q.x, q.y) : cx.lineTo(q.x, q.y); } cx.stroke();
    });
    if(!W){ const q = L[1].pts[7]; flower(cx, q.x + .8, q.y, 1.3, IVORY, GOLD_L); const q2 = L[0].pts[10]; leaf(cx, q2.x, q2.y, q2.x - 3, q2.y + 2.4, 1, '#3fae6a', .6); }
  }

  function comboFx(cx, f, S){                          // the orb gathers green energy, then bursts as the wasps leave
    const A = f.A; if(!(f.atk > 0) || !A || A.step == null || !A.shot || f.stun > 0) return;
    const p = clamp(1 - f.atk / A.time, 0, 1), q = A.shot.p, x = S.sh.x + BLOSSOM_X, y = S.sh.y + BLOSSOM_Y + Math.sin(NOWT.t * 2.1) * 1.6, big = 1 + A.step * .22;
    cx.save();
    if(p < q){ const k = p / q; glow(cx, x, y, (6 + 9 * k) * big, 'rgba(70,240,150,A)', .75);
      cx.fillStyle = '#b8ffd2'; for(let i = 0; i < 6; i++){ const a = i * 1.047 + NOWT.t * 9, r = (1 - k) * 18 * big + 3; cx.beginPath(); cx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.1, 0, 7); cx.fill(); } }
    else{ const k = (p - q) / (1 - q); cx.globalAlpha = 1 - k; glow(cx, x, y, 16 * big, 'rgba(70,240,150,A)', .7);
      cx.strokeStyle = EMER; cx.lineWidth = 2 * (1 - k) + .4; cx.beginPath(); cx.arc(x, y, (5 + k * 18) * big, 0, 7); cx.stroke();
      if(A.step === 3) lotus(cx, x, y, 1 + k * 1.4, k * 1.4, false); }
    cx.restore();
  }

  // ---------- THE ART ----------
  Characters.art('drudesse', {
    // medium height, slender. FLOATING: the ragdoll legs / feet / arms / hands + the outline are invisible here (same trick as nethros) - every visible part is drawn in this file with its own outline.
    body: {head:{r:4.6}, headSink:-(HR - 4.6), torso:{len:11, w:8.2}, uArm:{len:8.5, w:.01}, fArm:{len:8.5, w:.01}, hand:{r:.01},
           thigh:{len:TH, w:.01}, shin:{len:SHN, w:.01}, foot:{len:1, w:.01}, shN:.5, shF:-1.5, outline:'rgba(0,0,0,0)', outlineW:0, noRings:true, belt:.1},
    colors: {shirt:GREEN, limb:'rgba(0,0,0,0)', far:'rgba(0,0,0,0)', head:SKIN, dark:GREEN_D, hand:'rgba(0,0,0,0)', legs:'rgba(0,0,0,0)', legsFar:'rgba(0,0,0,0)'},

    foot(){},
    // floating stance: no walking steps and no arm pumping. Arms rest softly and trail a little behind when she glides; the waist bobs gently.
    pose(tg, f, t, run){
      const b = Math.sin(t * 1.6), fw = clamp((f.vx || 0) * (f.face || 1) / 170, -1, 1);
      tg.lean = -.02 + fw * .1; tg.head = -fw * .03;
      tg.aN = .14 + b * .04 - fw * .45; tg.eN = .35 + Math.abs(fw) * .2;
      tg.aF = -.1 - b * .04 - fw * .4;  tg.eF = .3 + Math.abs(fw) * .2;
      holdLegs(tg, HOVER + Math.sin(t * 1.9) * BOB);
    },
    // 4-HIT COMBO poses (skills.js combo). p = 0 -> 1 across one swing. The hidden legs never step, so she keeps hovering.
    attack(tg, p, A, K){
      const st = A.step || 0;
      if(st < 2){                                            // 1 + 2: flowing palm strikes, near hand then far hand
        const h = st ? 'F' : 'N', o = st ? 'N' : 'F';
        tg['a' + h] = K(p, [[0,.2], [.22,-.7], [.45,1.55], [.7,1.5], [1,.3]]); tg['e' + h] = K(p, [[0,.7], [.22,1.9], [.45,.1], [.7,.15], [1,.6]]);
        tg['a' + o] = K(p, [[0,.2], [.45,-.8], [.7,-.7], [1,0]]); tg['e' + o] = .4;
        tg.lean = K(p, [[0,0], [.22,-.14], [.45,.24], [.7,.18], [1,0]]);
      } else if(st === 2){                                   // 3: rising vine, sweeps from low behind to high in front
        tg.aN = K(p, [[0,0], [.25,-1.1], [.5,1.9], [.72,2.7], [1,.8]]); tg.eN = K(p, [[0,.5], [.25,.5], [.5,.15], [1,.5]]);
        tg.aF = K(p, [[0,0], [.25,.6], [.55,-1], [1,-.2]]); tg.eF = .4;
        tg.lean = K(p, [[0,0], [.25,.22], [.55,-.12], [1,0]]);
      } else {                                               // 4: blossom burst, gathers both hands back, then pushes them out together
        tg.aN = K(p, [[0,.3], [.3,-.9], [.4,-.9], [.55,1.55], [.8,1.5], [1,.3]]); tg.eN = K(p, [[0,.8], [.4,2], [.55,.1], [.8,.15], [1,.6]]);
        tg.aF = K(p, [[0,.2], [.3,-1.1], [.4,-1.1], [.55,1.35], [.8,1.3], [1,0]]); tg.eF = K(p, [[0,.8], [.4,1.8], [.55,.15], [.8,.2], [1,.5]]);
        tg.lean = K(p, [[0,0], [.4,-.25], [.55,.32], [.8,.22], [1,0]]);
      }
      tg.head = -tg.lean * .4;
      holdLegs(tg, HOVER);
    },
    farFront: () => false,

    shot(cx, w, t){                                        // a green energy wasp: glowing trail, buzzing wings, striped body, stinger
      if(w.kind === 'lorb' || w.kind === 'lheal'){         // Skill I orbs: ribbon trail, pulsing core, two orbiting fireflies
        const r = w.r * (1 + Math.sin(t * 14) * .12), tl = w.tr || [];
        cx.save(); cx.lineCap = 'round';
        for(let i = 1; i <= tl.length; i++){ const a = tl[i - 1], b = i < tl.length ? tl[i] : [w.x, w.y], k = i / tl.length;
          cx.strokeStyle = 'rgba(70,240,150,' + k * .6 + ')'; cx.lineWidth = k * r * 1.3; cx.beginPath(); cx.moveTo(a[0], a[1]); cx.lineTo(b[0], b[1]); cx.stroke();
          if(i % 3 === 0){ cx.fillStyle = 'rgba(255,240,180,' + k + ')'; cx.beginPath(); cx.arc(a[0] + Math.sin(t * 9 + i) * 7, a[1] + Math.cos(t * 7 + i) * 7, 1.6, 0, 7); cx.fill(); } }
        glow(cx, w.x, w.y, r * 2.8, 'rgba(70,240,150,A)', .8);
        cx.fillStyle = '#4dffa0'; cx.beginPath(); cx.arc(w.x, w.y, r, 0, 7); cx.fill();
        cx.fillStyle = '#eafff2'; cx.beginPath(); cx.arc(w.x, w.y, r * .5, 0, 7); cx.fill();
        cx.strokeStyle = GOLD_L; cx.lineWidth = 1;
        [1, -1].forEach(s => { cx.beginPath(); cx.ellipse(w.x, w.y, r * 1.6, r * .55, t * 5 * s + s, 0, 7); cx.stroke();
          cx.fillStyle = '#fff3bd'; cx.beginPath(); cx.arc(w.x + Math.cos(t * 11 * s) * r * 1.8, w.y + Math.sin(t * 11 * s) * r * 1.8, 2, 0, 7); cx.fill(); });
        cx.restore(); return;
      }
      const tr = (w.w && w.w.tr) || [], an = Math.atan2(w.vy || 0, w.vx || 1), sc = w.r / 6;
      cx.save(); cx.lineCap = 'round';
      for(let i = 1; i <= tr.length; i++){ const a = tr[i - 1], b = i < tr.length ? tr[i] : [w.x, w.y], k = i / tr.length;
        cx.strokeStyle = 'rgba(70,240,150,' + k * .55 + ')'; cx.lineWidth = .5 + k * 3.5 * sc; cx.beginPath(); cx.moveTo(a[0], a[1]); cx.lineTo(b[0], b[1]); cx.stroke(); }
      glow(cx, w.x, w.y, 14 * sc, 'rgba(80,255,160,A)', .65);
      cx.translate(w.x, w.y); cx.rotate(an); if(Math.cos(an) < 0) cx.scale(1, -1); cx.scale(sc, sc);
      const flap = Math.sin((w.age || 0) * 70) * .5;
      cx.fillStyle = 'rgba(220,255,235,.7)';
      [-.5, .1].forEach((o, i) => { cx.save(); cx.translate(0, -2); cx.rotate(-2 + o + flap); cx.beginPath(); cx.ellipse(5, 0, 5.5 - i, 2, 0, 0, 7); cx.fill(); cx.restore(); });
      cx.fillStyle = '#4dffa0'; cx.beginPath(); cx.ellipse(-3, .5, 4.6, 2.6, -.15, 0, 7); cx.fill();
      cx.strokeStyle = GREEN_D; cx.lineWidth = 1.1; [-4.2, -2].forEach(x => { cx.beginPath(); cx.moveTo(x, -1.7); cx.lineTo(x, 2.6); cx.stroke(); });
      cx.fillStyle = '#d8ffe6'; cx.beginPath(); cx.arc(2.6, 0, 2.2, 0, 7); cx.fill();
      cx.fillStyle = GOLD_L; cx.beginPath(); cx.moveTo(-7.2, .3); cx.lineTo(-10.5, 1.8); cx.lineTo(-7, 2); cx.closePath(); cx.fill();
      cx.restore();
    },
    shotHit(s, o, G){                                      // green sting burst
      for(let i = 0; i < 9; i++){ const a = i * .698 + Math.random(), v = 80 + Math.random() * 180; G.parts.push({x:s.x, y:s.y, vx:Math.cos(a) * v, vy:Math.sin(a) * v, life:.35, col:i % 2 ? '#4dffa0' : '#e2c880'}); }
    },

    // everything that sits behind her body
    behind(cx, f, t, S, P){
      NOWT.t = t; NOWT.f = f; const W = f.flash > 0, M = motion(f, t); NOWT.M = M;
      const dts = clamp(t - (f.drT ?? t), 0, .05); f.drT = t; f.drSp = (f.drSp || 0) + (M.sp - (f.drSp || 0)) * Math.min(1, dts * 5);
      if(f.gr && AURA_ON && !W){ const a = .14 + .05 * Math.sin(t * 2); cx.fillStyle = 'rgba(70,225,150,' + a + ')'; cx.beginPath(); cx.ellipse(S.pel.x - 1, -.5, 15, 3, 0, 0, 7); cx.fill();   // soft glow on the ground under her
        cx.strokeStyle = 'rgba(240,210,110,' + a * 1.4 + ')'; cx.lineWidth = .8; cx.beginPath(); cx.ellipse(S.pel.x - 1, -.5, 11 + Math.sin(t * 2) * 1.2, 2.2, 0, 0, 7); cx.stroke(); }
      if(AURA_ON && !W) aura(cx, t, S, W);
      train(cx, t, S, M, W); mantle(cx, t, S, M, W); hair(cx, t, S, {...M, sp:f.drSp}, W); dangleLegs(cx, t, f, S, M, W);
    },

    // off-shoulder bodice (skin shoulders + collarbones) + vine belt with emerald. Replaces the default torso.
    torso(cx, S, B, P, white){
      const W = !!white, {pel, sh} = S, dx = sh.x - pel.x, dy = sh.y - pel.y, L = Math.hypot(dx, dy) || 1, u = {x:dx / L, y:dy / L}, fw = {x:-u.y, y:u.x}, w = B.torso.w;
      const at = (k, o) => ({x:pel.x + u.x * L * k + fw.x * (o || 0), y:pel.y + u.y * L * k + fw.y * (o || 0)});
      const FA = S.aF, fcol = W ? '#fff' : SKIN_D;                                           // far arm (drawn here so it stays behind the body)
      Body.capsule(cx, FA.s, FA.el, 3.4 + OW * 2, OUT); Body.capsule(cx, FA.el, FA.hand, 3.1 + OW * 2, OUT);
      Body.capsule(cx, FA.s, FA.el, 3.4, fcol); Body.capsule(cx, FA.el, FA.hand, 3.1, fcol);
      cx.fillStyle = OUT; cx.beginPath(); cx.arc(FA.hand.x, FA.hand.y, 2.3 + OW, 0, 7); cx.fill(); cx.fillStyle = fcol; cx.beginPath(); cx.arc(FA.hand.x, FA.hand.y, 2.3, 0, 7); cx.fill();
      sleeve(cx, FA, NOWT.M || {sp:0, lift:0}, W, true);
      Body.capsule(cx, pel, sh, w + OW * 2, OUT);
      Body.capsule(cx, pel, sh, w, W ? '#fff' : SKIN);                                     // skin: shoulders, collarbones, upper back
      if(W) return;
      Body.capsule(cx, pel, at(.6), w + .5, GREEN);                                        // deep-green bodice
      const a = at(.6, -w / 2 - .3), b = at(.6, w / 2 + .3), m = at(.5, 0);               // scalloped ivory neckline
      cx.strokeStyle = IVORY; cx.lineWidth = 1.3; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(a.x, a.y); cx.quadraticCurveTo(m.x - fw.x * 1.5, m.y - fw.y * 1.5, b.x, b.y); cx.stroke();
      cx.strokeStyle = 'rgba(245,240,223,.35)'; cx.lineWidth = .7; cx.beginPath(); const c1 = at(.12, -w * .3), c2 = at(.46, -w * .15); cx.moveTo(c1.x, c1.y); cx.lineTo(c2.x, c2.y); cx.stroke();
      cx.strokeStyle = 'rgba(255,255,255,.4)'; cx.lineWidth = .7; const ca = at(.88, -w * .2), cb = at(.88, w * .25); cx.beginPath(); cx.moveTo(ca.x, ca.y); cx.lineTo(cb.x, cb.y); cx.stroke();   // collarbone hint
      const bl = [at(.18, -w / 2 - .2), at(.18, w / 2 + .2)];                              // thin gold belt (muted) hidden in the vine
      cx.strokeStyle = GOLD; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(bl[0].x, bl[0].y); cx.lineTo(bl[1].x, bl[1].y); cx.stroke();
      cx.strokeStyle = '#2f8a52'; cx.lineWidth = 1; cx.beginPath();                        // vine wrapping the waist
      for(let i = 0; i <= 8; i++){ const p = at(.18 + Math.sin(i * 1.3) * .07, -w / 2 + i * w / 8); i ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y); } cx.stroke();
      [-.3, .15].forEach(o => { const p = at(.2, w * o); flower(cx, p.x, p.y, 1.4, IVORY, GOLD_L); });
      const l1 = at(.17, -w * .2), l2 = at(.17, w * .1);
      leaf(cx, l1.x, l1.y, l1.x - u.x * 4.4 - 1.5, l1.y - u.y * 4.4 + 1, 1.1, '#3fae6a', 0); leaf(cx, l2.x, l2.y, l2.x - u.x * 4.4, l2.y - u.y * 4.4 + 1.5, 1.1, IVORY, 0);    // leaves flowing down into the skirt
      const g = at(.2, w * .46); gem(cx, g.x, g.y, 1.7, false);                           // emerald centerpiece
      // open back: a few tiny flowers / vine on the upper back edge
      const v1 = at(.78, -w / 2 + .6), v2 = at(.55, -w / 2 + .6); flower(cx, v1.x, v1.y, 1.1, IVORY, GOLD_L); leaf(cx, v2.x, v2.y, v2.x - 2.5, v2.y + 1.2, 1, '#3fae6a', 0);
    },

    // everything on top: far sleeve, skirt, near arm + sleeve, face / hair / crown, Forest Blossom
    front(cx, f, t, S, P){
      NOWT.t = t; const W = f.flash > 0, M = motion(f, t);
      skirt(cx, t, S, M, W);
      NOWT.f = f; frontLock(cx, t, S, {...M, sp:f.drSp || 0}, W);
      // near arm is redrawn here so the skirt does not cover the hand (bare arm under the translucent sleeve)
      const A = S.aN, col = W ? '#fff' : SKIN;
      Body.capsule(cx, A.s, A.el, 3.4 + OW * 2, OUT); Body.capsule(cx, A.el, A.hand, 3.1 + OW * 2, OUT);
      Body.capsule(cx, A.s, A.el, 3.4, col); Body.capsule(cx, A.el, A.hand, 3.1, col);
      cx.fillStyle = OUT; cx.beginPath(); cx.arc(A.hand.x, A.hand.y, 2.3 + OW, 0, 7); cx.fill(); cx.fillStyle = col; cx.beginPath(); cx.arc(A.hand.x, A.hand.y, 2.3, 0, 7); cx.fill();
      sleeve(cx, A, M, W, false);
      head(cx, t, S, f, W);
      blossom(cx, t, S, M, W);
      const orb = {x:f.x + f.face * (S.sh.x + BLOSSOM_X), y:f.y + S.sh.y + BLOSSOM_Y + Math.sin(t * 2.1) * 1.6};
      f.handW = {N:orb, F:orb};                            // arena.js: the wasps leave from the orb
      comboFx(cx, f, S);
    }
  });
})();