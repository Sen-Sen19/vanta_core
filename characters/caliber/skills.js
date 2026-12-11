// CALIBER skills - sniper with TWO PISTOLS. Every attack is a bullet (no melee box), so he fights at range.
// COMBO (press ATK again to keep it going): 1 LEFT pistol   2 RIGHT pistol   3 LEFT pistol   4 BOTH pistols = one heavy slug (knocks up, he skids back from the recoil).
// HOLD ATK = DEADEYE SNIPER (see `hold` below). A quick tap is still the pistol combo.
// shot = {p, hand, r, speed, life}: p = swing progress when the bullet leaves the gun (MUST match C in art.js: .45, .45, .45, .5),
//   hand = 'N' left (near) / 'F' right (far) / 'B' both, r = hit size px, speed = px/s, life = seconds it flies.
// hitFrom:0 hitTo:0 = no melee box, only the bullet hits. dmg / kbx / kby / stunx work like a melee hit. root = feet stay planted.
// lunge = push at lungeP (negative = skid BACK from the recoil).
// TUNE HERE: dmg (main balance knob), speed, cd (fire rate).
Characters.skills('caliber', {
  basic: {time:.34, cd:.26, root:true, noSlash:true, hitFrom:0, hitTo:0, dmg:.3, kbx:.25, kby:.15, shake:.3, hitstop:0, lunge:-20, lungeP:.5,
    combo: [
      {time:.34, cd:.26, hitFrom:0, hitTo:0, dmg:.3,  kbx:.25, kby:.15, lunge:-20, lungeP:.5, shot:{p:.45, hand:'N', r:4, speed:900, life:.9}},   // 1 left pistol
      {time:.34, cd:.26, hitFrom:0, hitTo:0, dmg:.3,  kbx:.25, kby:.15, lunge:-20, lungeP:.5, shot:{p:.45, hand:'F', r:4, speed:900, life:.9}},   // 2 right pistol
      {time:.34, cd:.28, hitFrom:0, hitTo:0, dmg:.35, kbx:.3,  kby:.15, lunge:-20, lungeP:.5, shot:{p:.45, hand:'N', r:4, speed:950, life:.9}},   // 3 left pistol, a bit harder
      {time:.5,  cd:.5,  hitFrom:0, hitTo:0, dmg:1.0, kbx:.5,  kby:1.0, lunge:-110, lungeP:.55, stunx:1.4, shake:1, hitstop:.06,
        shot:{p:.5, hand:'B', r:7, speed:820, life:.9}}                                                                                           // 4 both pistols: heavy slug, knocks up
    ]
  },
  // SKILL I - EXPLOSIVE SHOT (v2): ARC aiming. Drag the button: the drag LENGTH is how far the shell lands (minR..range px), left / right = which side. A dotted arc and a landing ring (size = blast) show the shot.
  //   A tap (or key 1) = the enemy's column if he is in front, else about half range ahead. Release = a short wind-up (`windup` s), then the shell is lobbed along the arc.
  //   It explodes the instant it touches a platform top or an enemy: no fuse. Friends are never hurt. Does NOT use the Bullet Chamber magazine.
  //   CORE / EDGE: inside the bright inner ring (core = share of `radius`) an enemy takes the full `dmg` ("CORE HIT"); in the rest of the blast only dmg x `edge`. Knockback is the same everywhere.
  //   CLUSTER: right after the blast `cluster.n` small bomblets fly out of the crater and pop on the floor one by one (`gap` s apart, in the throw direction: the first at .5 x `spread` px, then every .9 x `spread` px further, `radius` px each, dmg each).
  //   Damage budget (unchanged): core 1.6 -> 1.1 + 3 x .17 = 1.61 if everything hits.
  // TUNE HERE: dmg (core blast), edge / core (how forgiving), cluster.dmg / n / spread (the follow-up), radius, cd, range / minR, flight / grav (arc + dodge window), kbx / kby.
  skills: [
    {name:'EXPLOSIVE SHOT', kind:'lobshot', aim:true, cd:8, cast:.4, windup:.18, range:520, minR:90, flight:.95, grav:1400, r:6, radius:70, dmg:1.1, core:.5, edge:.7,
      cluster:{n:3, dmg:.17, radius:40, gap:.16, spread:48, kbx:.25, kby:.3, stunx:.6},
      kbx:.6, kby:.5, stunx:1, shake:2, hitstop:.08,
      desc:'Drag to aim an arc: the drag length sets where it lands. The shell detonates the moment it touches the ground or an enemy. The bright core of the blast does full damage (CORE HIT), the outer ring about 70%. Then three small bomblets fly out of the crater and pop on the floor one after another, so an enemy who runs out of the blast can still be caught.'},
    // SKILL II - RECOIL ESCAPE (v2): no aim. He faces the enemy, kicks off with a point-blank blast (`kick`: shoves whoever is in front), hops BACK and fires a fan of `burst` bullets toward the enemy (aimed at them), then lands still facing them.
    //   It also does a TACTICAL RELOAD: the Bullet Chamber is refilled instantly (ends a reload, resets the 5-bullet count).
    //   wind = wind-up before the hop (s, rooted). hop = upward launch speed (px/s). dist = horizontal kick away from the enemy (px/s). fan = spread between the bullets (px/s of vertical speed).
    //   Bullets fire at evenly-spaced moments across the hop (burstFrom..burstTo of the air time). A hit while it runs stops the burst. Budget (was 4 x .7 = 2.8): kick .5 + 4 x .55 = 2.7.
    //   (v1 fired the burst AWAY from the enemy and turned him around: fixed.)  TUNE HERE: cd, kick.dmg / r, burst, shot.dmg / speed, fan.
    {name:'RECOIL ESCAPE', kind:'recoilescape', aim:false, cd:9, wind:.18, hop:680, dist:340, burst:4, burstFrom:.2, burstTo:.85, fan:70,
      kick:{dmg:.5, r:64, kbx:.9, kby:.35, stunx:1, shake:1, hitstop:.04},
      shot:{r:4, speed:860, life:.8, dmg:.55, kbx:.35, kby:.2, stunx:1, shake:.6, hitstop:.03},
      type:'Kick-off blast + aerial burst', desc:'A point-blank blast shoves away anyone in front of him, he flips back and fires a fan of bullets at the enemy, and lands still facing them. The kick-off also reloads his pistols at once (ends a reload, resets the magazine).'}
  ],
  // ULTIMATE - BULLET RAIN (v2): drag to aim a wide target zone. He fires a burst upward (`cast` s, rooted); the zone is marked on the floor (pulsing ring + edge lines) and every bullet shows a ring where it lands.
  //   After `delay` s `bullets` bullets rain down across the zone (halfW = half-width), in random order. CRESCENDO: the gap between them shrinks from 1.5x to .5x of `gap`, so it starts slow and ends in a flood.
  //   Each impact hits a column `strikeW` wide and `height` px tall above the ground. A hit during the cast cancels the whole thing.
  //   FINAL SALVO: after the last bullet one heavy shell lands on the centre of the zone (`final`: radius, dmg, knock-up like the heavy slug).
  //   Budget (unchanged): 16 x .9 = 14.4  ->  15 x .8 + 2.4 = 14.4.   TUNE HERE: cd, bullets, gap, halfW, dmg, final.dmg / radius, delay.
  ultimate: {name:'BULLET RAIN', kind:'bulletrain', aim:true, cd:40, cast:.5, delay:.6, bullets:15, gap:.14, halfW:160, strikeW:30, height:200, dmg:.8, kbx:.2, kby:.5, stunx:.8, shake:.8, hitstop:.02,
    final:{dmg:2.4, radius:62, kbx:.5, kby:1.0, stunx:1.4, shake:1, hitstop:.05},
    type:'Ground target - Area denial', desc:'Drag to aim a wide danger zone: it glows red on the floor and every bullet shows where it lands. After a short delay the rain starts slowly and speeds up into a flood, and a final heavy shell lands in the middle of the zone and launches whoever is still there. Leave the zone to dodge.'},
  // PASSIVE - BULLET CHAMBER: a magazine of `max` bullets. EVERY pistol bullet that leaves a gun uses one (a miss still counts; the heavy slug counts as one).
  //   The LAST bullet (the 5th) is ALWAYS critical, even if the first 4 missed. Crit = damage x critMult and knockback x critKb.
  //   After the 5th bullet he reloads by himself for `reload` s: he can still move and jump, but he cannot use the pistols. Then the magazine is full again and the cycle repeats.
  //   The 5th bullet is red and bigger in the air, and the 5th bullet icon over his head is red too (arena.js: chamberFire / chamberStep, art.js: shot()).
  //   The DEADEYE SNIPER shot never touches the magazine (no bullet used, never critical) and is not blocked by the reload.
  // TUNE HERE: reload (how long he is helpless), critMult (crit power of pistol bullets), critKb (crit knockback).
  passive: {name:'BULLET CHAMBER', kind:'chamber', max:5, reload:1.6, critMult:3, critKb:1.4,
    desc:'His magazine holds 5 bullets. Every pistol shot uses one, hit or miss. The 5th bullet is always a CRITICAL (red), even if the first four missed. Then he reloads by himself (he can move, but cannot use the pistols) and the cycle starts again. The sniper shot does not use the magazine.'},
  // HELD KEY - DEADEYE SNIPER: HOLD the ATK button (about `after` s, a quick tap still does the pistol combo).
  //   1. He kneels and raises his sniper rifle (`kneel` s). He is rooted: no walking, no jumping, no pistols, no combo.
  //   2. MANUAL AIM: you steer the rifle. Joystick (up/down tilts, left/right turns), or drag the ATK button, or W / S (tilt) + A / D (turn) on a keyboard. `turn` = how fast the rifle swings (rad/s).
  //   3. He must aim for `aim` s (counted after the kneel). A red laser shows where he points: faint at first, bright and pulsing when the shot is READY.
  //   4. Let go of ATK = fire, only if READY. Let go too early = he stands up and nothing is fired (`cancelCd` s before he can try again).
  //   Being hit, knocked off the floor or caught also cancels the aim.
  //   The shot is its OWN bullet (`shot`): fast, but a real projectile, so the enemy can dodge it before it lands. A miss is wasted: the cooldown `cd` starts the moment he fires, hit or miss.
  //   HEADSHOT: a hit on the upper part of the body does dmg x `head` ("HEADSHOT!"). Budget: dmg 4.5 -> 3.9 (body) / 5.07 (head). The tracer line and the white blink are looks only.
  //   `recover` = seconds he stays rooted after the shot (rifle kick). The magazine (Bullet Chamber) and its reload are NOT used and NOT blocked.
  // TUNE HERE: aim (how long he must aim), cd (own cooldown = the sniper's balance), shot.dmg (how hard it hits), shot.speed / life (dodge window and range = speed x life), recover.
  hold: {name:'DEADEYE SNIPER', kind:'sniper', after:.2, kneel:.35, aim:3, turn:2.6, cd:8, cancelCd:1.2, recover:.55,
    shot:{r:4, speed:2300, life:.6, dmg:3.9, head:1.3, kbx:2, kby:.6, stunx:2, shake:3, hitstop:.12},
    desc:'HOLD ATK: he kneels and raises his sniper rifle, and you aim it yourself (joystick / drag ATK / W S A D). After 3 seconds the laser locks on: let go to fire one huge bullet. Let go too early and nothing fires. He cannot move or use the pistols while aiming. The bullet is not instant: the enemy can dodge it, and a miss is wasted (long cooldown). A hit to the upper body is a HEADSHOT (+30%). It does not use the magazine.'}
});