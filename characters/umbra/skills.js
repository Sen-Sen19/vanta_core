// UMBRA - The Abyssal Sovereign. Basic attack = VOID PROJECTILES (long range). He shoots dark energy spheres from his hands.
//   1 = LEFT hand sphere   2 = RIGHT hand sphere   3 = BOTH hands join into ONE BIGGER sphere (knocks up).
// Press ATK again to keep the combo going. He stays planted (root) while casting.
// HOLD ATK = VOID ORB (charge): after the coil he freezes (chargeP = .3, must match CP in art.js), both hands go above his head and a dark sphere grows. While charging he can still walk SLOWLY (chargeMove = fraction
//   of his move speed; 0 / missing = planted). chargeMin / chargeMax = seconds held for 0% / 100% charge (a hold shorter than ~.15 s is a tap = the normal combo; between that and chargeMin = a small weak orb).
//   Let go = he throws it (chargeShot). chargeShot = {p (when it leaves the hands, swing progress, .5), hand, rMin..rMax (radius at 0%..100% charge), speed, life, dmg (x (1 + dmgGrow x charge)), kbx, kby, stunx, shake, hitstop,
//   slow (0.4 = 40% slower), slowMin..slowMax (seconds of slow at 0%..100% charge), explode (explosion size: hit radius grows by r x explode x .5 and the burst is that big)}.
// shot = {p, hand, r, speed, life}: p = swing progress when the sphere leaves the hand (MUST match C in art.js: .50, .50, .525),
//   hand = 'N' left (near) / 'F' right (far) / 'B' both, r = sphere radius px, speed = px/s, life = seconds it flies (speed x life = range).
// hitFrom:0 hitTo:0 = no melee box, only the sphere hits. dmg / kbx / kby / stunx work like a melee hit. TUNE HERE: dmg, speed, r.
Characters.skills('umbra', {
  basic: {time:.5, cd:.4, root:true, noSlash:true, hitFrom:0, hitTo:0, dmg:.7,
    chargeP:.3, chargeMin:.2, chargeMax:1.2, chargeMove:.35,
    chargeShot: {p:.5, hand:'B', rMin:14, rMax:40, speed:480, life:2.1, dmg:1.2, dmgGrow:1.6, kbx:.6, kby:.9, stunx:1.6, shake:2.5, hitstop:.12, slow:.4, slowMin:1.0, slowMax:3.0, explode:1.2},
    combo: [
      {time:.5,  cd:.4,  hitFrom:0, hitTo:0, dmg:.7,  kbx:.3,  kby:.2,  shot:{p:.5,   hand:'N', r:9,  speed:560, life:1.5}},   // 1 left sphere
      {time:.5,  cd:.4,  hitFrom:0, hitTo:0, dmg:.7,  kbx:.3,  kby:.2,  shot:{p:.5,   hand:'F', r:9,  speed:560, life:1.5}},   // 2 right sphere
      {time:.8,  cd:.7,  hitFrom:0, hitTo:0, dmg:1.8, kbx:.35, kby:1.0, stunx:1.4, shake:1.5, hitstop:.08,
        shot:{p:.525, hand:'B', r:20, speed:430, life:1.9}}                                                                      // 3 BIG combined sphere
    ]
  },
  // PASSIVE - ABYSSAL HUNGER: every landed damaging hit (orbs, claw, ...) steals 1 Shadow Fragment (max `max`), a successful Shadow Step gives 1 too. At full fragments the passive is READY: the NEXT hit that lands
  //   (a basic orb or any skill) is empowered and eats all fragments: ABYSSAL SLAM = the enemy is lifted `liftH` px (in `lift` s), hangs there for `hover` s, then is slammed into the ground (`slamDmg` + knocked down `slamStun` s).
  //   A miss does not use the charge. One fragment per attack (multi-hit attacks count once). Fragments show as pips over his head.
  passive: {name:'ABYSSAL HUNGER', kind:'hunger', max:5, lift:.25, liftH:90, hover:1, slamDmg:1.6, slamStun:1,
    desc:'Every hit steals a Shadow Fragment from the enemy, and so does a successful Shadow Step. At 5 fragments the next hit that lands is empowered: the enemy is lifted, hangs for 1 second, then is slammed into the ground. Missing keeps the charge.'},
  skills: [
    // SKILL I - SINGULARITY: drag to aim a GROUND spot (drag sideways = how far, within `range` px; a tap = the enemy's spot if in range). He reaches out (`cast` s, the spot is marked = fair warning), a tiny black hole forms
    //   there (`form` s, floats `lift` px above the ground) and for `pull` s it DRAGS the enemy toward it if they are within `radius` px (a drift of `pullSpd` px/s, strongest near the center: slower than a walk, so they can still
    //   walk / jump out). Then it COLLAPSES: everything within `blastR` px of it takes dmg and is launched up (kby), knocked down `kd` s when they land.
    {name:'SINGULARITY', kind:'singularity', aim:true, cd:9, range:340, cast:.4, form:.3, pull:.9, lift:50, radius:120, pullSpd:170, blastR:70, dmg:1.8, kbx:0, kby:2.4, stunx:2, kd:1, failTxt:'NO GROUND',
     desc:'Drag to pick a spot on the ground. A tiny black hole forms there and drags the enemy toward it for about a second, then collapses in a violent implosion that launches them. When they land they are knocked down.'},
    // SKILL II - SHADOW STEP: drag to pick a spot (within `range` px; it snaps to the nearest ground), he dissolves into smoke and appears there at once, leaving a shadow afterimage for a moment. Cannot go through or into the
    //   enemy. `evade` s of dodge frames (not invulnerable afterwards). Failed = nothing happens (no cooldown, no fragment). Success = +1 Shadow Fragment.
    {name:'SHADOW STEP', kind:'shadowstep', aim:true, cd:6, range:300, evade:.3, failTxt:'BLOCKED',
     desc:'Drag to choose a spot nearby and dissolve into smoke, reappearing there instantly. You cannot step through or into the enemy. Gives a Shadow Fragment.'}
  ],
  // ULTIMATE - ABYSSAL CARESS: no aim, needs the enemy within `range` px. A rift opens under them (`rift` s, it follows them) and a colossal shadow ENTITY rises out of it behind them (`rise` s). It takes hold of them in one hand
  //   (from here they cannot move, jump, attack or use skills) and lifts them (`lift` s, `liftH` px). Its other hand then drags its claws down them in `strokes` slow cuts (`strokeT` s each); every stroke drains them (`tickDmg`).
  //   It lets go (`finale` s): they snap back (`finishDmg`), then it throws them down (`slam` s, `slamDmg`, knocked down `kd` s) and sinks back into the rift (`sink` s).
  //   If Abyssal Hunger is READY at the grab it is spent once and the slam hits harder (+ the passive's slamDmg, longer knockdown) - no second lift or slam.
  ultimate: {name:'ABYSSAL CARESS', kind:'caress', aim:false, cd:60, range:300, rift:.55, rise:.8, lift:.5, strokes:3, strokeT:.7, stretch:.9, tickDmg:.33, finale:.45, finishDmg:1, slam:.2, sink:.7, liftH:130, slamDmg:2, kd:1.2, failTxt:'TOO FAR',
    desc:'Only works when the enemy is in range. A rift opens under them and a colossal shadow entity rises behind them, holds them in one hand and grips their head with the other and stretches them like rubber, draining them, then lets go with a snap and throws them into the ground. They cannot escape once held.'}
});
