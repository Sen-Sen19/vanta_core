// TITAN skills. (Skill I = heavy short shockwave, skill II = boxer dash + cross, ultimate = punch barrage. See kinds shockwave / rush / flurry in arena.js.) Combo: LEFT, LEFT, RIGHT, LEFT HOOK, RIGHT UPPERCUT. Press attack again to keep it going.
// Every punch has a slow LOAD (about half of the time = the "cast"), then a fast release. The hit lands in the second half.
// HOLD ATK = CHARGE: chargeP = the punch progress where it freezes (must match R in art.js); chargeMin/chargeMax = seconds held for 0% / 100% charge.
// A full charge = damage x3.6, knockback x3.2, stun x2.2, big hit-stop + shake (see endCharge in arena.js).
// root = feet stay planted while punching (no walking during the swing). lungeP = punch progress when the body drives in (before the fist lands = momentum).
// noShake / noHitstop = no screen shake / no freeze on hit (skills can turn them off). dmg = damage multiplier, kbx/kby = knockback multiplier (side / up), lunge = step in at release, hop = jump at release,
// shake/hitstop = heavy-hit feel, noSlash = no white slash arc. TUNE HERE: dmg is the main balance knob.
Characters.skills('titan', {
  basic: {time:.5, cd:.46, reach:26, root:true, chargeMin:.15, chargeMax:1, hitFrom:.25, hitTo:.08, dmg:.8, noSlash:true, noShake:true, noHitstop:true,
    combo: [
      {time:.50, cd:.46, hitFrom:.25, hitTo:.08, reach:26, dmg:.8,  kbx:.3, kby:.2,  lunge:190, lungeP:.38, chargeP:.36, shake:1,   hitstop:.07},                  // 1 left
      {time:.50, cd:.46, hitFrom:.25, hitTo:.08, reach:26, dmg:.8,  kbx:.3, kby:.2,  lunge:190, lungeP:.38, chargeP:.36, shake:1,   hitstop:.07},                  // 2 left
      {time:.62, cd:.56, hitFrom:.30, hitTo:.10, reach:28, dmg:1.3, kbx:.5, kby:.2,  lunge:230, lungeP:.40, chargeP:.38, shake:1.5, hitstop:.10},                  // 3 right cross
      {time:.62, cd:.56, hitFrom:.30, hitTo:.10, reach:27, dmg:1.3, kbx:.5, kby:.2,  lunge:210, lungeP:.40, chargeP:.38, shake:1.5, hitstop:.10},                  // 4 left hook
      {time:.95, cd:1.0, hitFrom:.42, hitTo:.16, reach:22, dmg:2.8, kbx:.3, kby:1.1, lunge:140, lungeP:.44, chargeP:.42, hop:380, stunx:1.6, shake:3, hitstop:.18}  // 5 right uppercut
    ]
  },
  // PASSIVE - Pain Is Fuel: every `hits` landed SKILLS (basic punches do not count) = +speed move speed and a barrier of `barrier` x max HP for `dur` seconds. Another activation refreshes (no stacking).
  passive: {desc:'Every 2 landed SKILLS (punches do not count) gives a burst of move speed and a small barrier for a few seconds. Landing more refreshes it, it does not stack.', name:'PAIN IS FUEL', hits:2, speed:.15, barrier:.05, dur:3},
  // SKILLS I + II. Shared fields: kind (what it does, see SKILLS in arena.js), aim:true = drag the button to aim (tap = straight ahead), dmg/kbx/kby/stunx/shake/hitstop = like a punch.
  skills: [
    // I - FORCEBREAKER: a short, HEAVY straight shockwave along the aim. It stops at the first enemy, or fades out when it reaches its LIMIT. 3 charges, each recharges on its own (recharge s).
    //     RANGE LIMIT = speed x life (px): 1000 x .4 = 400 px (it was 715). r = hit size. time = how long he stays in the punch pose (rooted).
    //     recoil = how hard the punch pushes HIM back (px/s), fireShake = small screen shake when it fires. dmg/kbx/kby/shake/hitstop = the hit weight when it lands.
    {desc:'Drag to aim a short, heavy shockwave punch. It has a range limit and fades out at the end. It stops at the first enemy and the punch kicks him back a little. Holds 3 charges and each one recharges on its own.', name:'FORCEBREAKER', kind:'shockwave', aim:true, charges:3, recharge:5, time:.42, root:true, recoil:260, fireShake:.2, speed:1000, life:.4, r:13, dmg:1.1, kbx:.7, kby:.25, shake:1.3, hitstop:.07},
    // II - SEISMIC RUSH (boxer dash): instant straight dash (left / right from the aim). He bobs low behind his guard (fists up), then at the first enemy he throws a heavy CROSS punch.
    //      dist = how far (px), speed = px/s. reach = extra px before an enemy counts as "touched" (the punch distance). punchT = length of the finishing punch (s).
    //      Hits the side of a platform = he crashes and is stunned wallStun seconds, no damage. cd = cooldown.
    {desc:'Drag left or right to dash like a boxer: he bobs low behind his guard, then throws a heavy cross at the first enemy he reaches. The enemy is knocked back and interrupted. Running into the side of a platform stuns HIM instead.', name:'SEISMIC RUSH', kind:'rush', aim:true, cd:8, dist:300, speed:900, reach:16, punchT:.36, dmg:1.5, kbx:1.4, kby:.35, shake:2, hitstop:.1, wallStun:.9}
  ],
  // ULTIMATE - TOTAL EXTINCTION (punch barrage): no aim. Short wind-up (windup s, can be interrupted), then he throws a punch every `tick` s for `duration` s (left, right, left...) at whatever is in front of him
  //   (reach px). Each punch = dmg x small knockback, and it keeps the enemy stunned (stunx) so they cannot walk out. Then a big finishing double punch (finish = its load time s):
  //   finDmg / finKbx / finKby / finStunx / finShake / finHitstop, area finRadius px in front of him. recover = rest time after.
  //   armor:true = during the barrage he still TAKES damage but cannot be knocked back, stunned or interrupted (set false = a hit stops it). He can still turn around with the stick.
  //   TUNE: total damage = dmg x (duration / tick) + finDmg. rumble = small screen shake on every punch.
  ultimate: {desc:'A short wind-up, then he throws a storm of punches for 3 seconds. The enemy cannot escape and gets stunned by every punch. It ends with a huge finishing punch with big knockback. He cannot be pushed around during the storm. A hit during the wind-up interrupts it.', name:'TOTAL EXTINCTION', type:'Rapid punches - Ultimate', kind:'flurry', aim:false, cd:40,
    windup:.45, duration:3, tick:.1, finish:.45, recover:.4, reach:85, dmg:.11, kbx:.04, kby:0, stunx:.85, rumble:.1,
    finDmg:2.2, finKbx:2.4, finKby:1.1, finStunx:2.4, finShake:4, finHitstop:.15, finRadius:120, armor:true}
});