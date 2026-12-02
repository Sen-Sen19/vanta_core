// HEROBRINE skills - BASIC COMBO ONLY: "THE CREATOR'S TOUCH" (4 hits). Skills I / II / ultimate / passive are not designed yet.
// Press attack again to keep the combo going. The 4th hit ends it (then it starts over).
//
// WEIGHTS (how heavy each hit is). KNOCKBACK IS KEPT LOW ON PURPOSE: a launched enemy flies far in the air (air friction is tiny), so a big kbx on hit 2 or 3 makes hits 3 and 4 miss. TUNE HERE - dmg is the main balance knob.
//   dmg    = damage multiplier         kbx / kby = knockback side / up multiplier (negative kby = knocked DOWN)
//   stunx  = hitstun multiplier        hitstop   = freeze on hit (s)         shake = screen shake multiplier
//   time   = whole swing (s)           cd        = wait before the next hit
//   hitFrom / hitTo = the part of the swing (time LEFT on it) that can hit. The fist lands at progress ~.5 = time x .5 left.
//   reach  = hit box length (px)       lunge     = step-in speed at release.     root = feet stay planted.
//   shot   = fires a projectile (hit 3). p = swing progress when it leaves, r = half size (px), speed px/s, life s (range = speed x life).
//            hitFrom/hitTo 0 = no melee box, the projectile carries the hit and uses that hit's dmg / kb / stun numbers.
//   noSlash = no white slash arc (the look comes from art.js).
//
//   step | hit              | dmg | knockback x / up | hitstun | feel
//   1    | Reality Punch    | .6  | .2 / .1          | x.7     | light hitstun, tiny push
//   2    | Spatial Impact   | .7  | .55 / .08        | x.9     | strongest PUSHBACK of the combo (wind charge, long reach)
//   3    | Block Strike     | 1.1 | .4 / .3          | x1.2    | medium damage + knockback (grass block projectile)
//   4    | World Collapse   | 1.6 | .1 / -1.1        | x1.8    | slams the enemy DOWN to the ground, longest stun, biggest freeze + shake
Characters.skills('herobrine', {
  basic: {time:.36, cd:.30, reach:30, root:true, hitFrom:.18, hitTo:.06, dmg:.6, noSlash:true,
    combo: [
      // 1 REALITY PUNCH - casual right fist to the chest. White flash + square particles. Light hitstun.
      {time:.36, cd:.30, hitFrom:.18, hitTo:.06, reach:30, dmg:.6, kbx:.2, kby:.1, stunx:.7, lunge:140, lungeP:.45, shake:.6, hitstop:.03},
      // 2 SPATIAL IMPACT - left palm, no contact. A WIND CHARGE leaves the palm and bursts on the enemy, shoving it. Longer reach, stronger pushback.
      {time:.40, cd:.34, hitFrom:.16, hitTo:.05, reach:72, dmg:.7, kbx:.55, kby:.08, stunx:.9, shake:1, hitstop:.05},
      // 3 BLOCK STRIKE - a GRASS block materializes beside him, then flies straight at the enemy and breaks into dirt + grass pixels. Projectile (no melee box).
      {time:.62, cd:.46, hitFrom:0, hitTo:0, reach:0, dmg:1.1, kbx:.4, kby:.3, stunx:1.2, shake:1.5, hitstop:.08, lunge:160, lungeP:.5,
        shot:{p:.42, hand:'N', r:10, speed:1000, life:.55}},
      // 4 WORLD COLLAPSE - a blinking TNT block slams down on the enemy and pins them to the ground (negative kby = knocked down). Ends the combo.
      {time:.75, cd:.80, hitFrom:.375, hitTo:.12, reach:90, dmg:1.6, kbx:.1, kby:-1.1, stunx:1.8, shake:3, hitstop:.14}
    ]
  }
});