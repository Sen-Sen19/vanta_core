// TOBY skills. Mid-range punctuation fighter.
Characters.skills('toby', {
  // BASIC COMBO (4 hits, press ATK again to chain). ALL MELEE. Poses, laptop, effects are in art.js.
  //   1 COFFEE FLICK    steps in and flicks the mug at point-blank range (reach 46, no projectile). The coffee splats on the enemy when it connects.
  //   2 LAPTOP RISING   pulls the laptop out of the bag and swings it up, low to high (steps in). A few keycaps pop off ONLY when it connects.
  //   3 LAPTOP FALLING  swings the laptop down, high to low (steps in). Same keycaps-on-contact.
  //   4 LAPTOP SMASH    yanks the laptop out of the bag, grips it with BOTH hands (no mug, no keyboard), crouches, makes a SMALL hop for momentum and slams it down as he lands.
  //     timing (T = .74s): hop at lungeP .30 (.22s), hop 340 = about 24 px high, airtime ~.28s, LANDS at p .68 (.50s). Hit window hitFrom .28 .. hitTo .16 left = p .62 .. .78 (the slam + the landing).
  //     art.js poses + landing FX use the same p. lunge 200 = a little forward drift, reach 60 = melee.
  basic: {time:.4, cd:.35, reach:42, root:false, chargeMin:.1, chargeMax:.8, hitFrom:.2, hitTo:.08, dmg:.6, noSlash:true,
    desc:'4-hit melee combo: coffee flick, two laptop swings that pop keycaps on contact, then a two-handed laptop slam with a small hop.',
    combo: [
      {time:.46, cd:.3,  hitFrom:.27, hitTo:.12, reach:46, dmg:.4,  kbx:.15, kby:.05, lunge:140, lungeP:.3},
      {time:.4,  cd:.28, hitFrom:.2,  hitTo:.08, reach:48, dmg:.6,  kbx:.3,  kby:.12, lunge:260, lungeP:.26},
      {time:.4,  cd:.28, hitFrom:.2,  hitTo:.08, reach:48, dmg:.6,  kbx:.3,  kby:.12, lunge:280, lungeP:.26},
      {time:.74, cd:.5,  hitFrom:.28, hitTo:.16, reach:60, dmg:1.4, kbx:1.1, kby:.6,  lunge:200, lungeP:.3,  hop:340, shake:3, hitstop:.1}
    ]
  },
  passive: {desc:'Missing punctuation causes instability. Every 3rd hit dealt or taken creates a small glitch explosion around Toby.', name:'UNSTABLE SYNTAX', hits:3, radius:60, dmg:.4, kbx:.8, kby:.4},
  skills: [
    // I - SEMI-COLON: Fired projectile.
    {desc:'Fire a semi-colon that stuns enemies briefly on hit.', name:'STRAY SEMI-COLON', kind:'shot', aim:true, cd:4, speed:900, life:.8, r:8, dmg:.8, kbx:.3, kby:.1, stunx:.5, shake:.5},
    // II - LINE BREAK: Dash forward.
    {desc:'A quick dash that phases through enemies and leaves a trail of syntax errors.', name:'LINE BREAK', kind:'rush', aim:true, cd:6, dist:250, speed:1200, dmg:.5, kbx:1, kby:.2, shake:1, hitstop:.05}
  ],
  ultimate: {desc:'A massive area-of-effect glitch that freezes all enemies in place with a long stun.', name:'SYNTAX ERROR', kind:'quake', aim:false, cd:35, windup:.6, at:.4, radius:250, dmg:2, kbx:1.5, kby:1, stunx:3, shake:3, hitstop:.2}
});