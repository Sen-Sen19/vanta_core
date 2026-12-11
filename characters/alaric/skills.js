Characters.skills('alaric', {
  // BASIC = 3 ARROWS (no melee box, no white slash arc). Every hit nocks, draws, and releases one arrow from the bow.
  // shot = {p, hand, r, speed, life}: p = swing progress when the arrow leaves the bow (MUST match C in art.js: .5, .5, .52), hand 'N' = the bow hand, r = hit size px, speed px/s, life s.
  // WEIGHT: dmg / kbx / kby / stunx / shake / hitstop = how hard the arrow lands. lunge (negative) = he skids BACK from the release at lungeP. root = feet stay planted while he shoots.
  // 1 + 2 = quick light arrows, 3 = the HEAVY arrow (full draw): bigger, faster, knocks the enemy back + up, screen shake, hit-stop.
  // TUNE HERE: dmg (balance), speed, time (draw speed), cd.
  basic: {
    time:.6, cd:.4, root:true, noSlash:true, hitFrom:0, hitTo:0, reach:0, dmg:1, kbx:.15, kby:.08, lunge:-30, lungeP:.5,
    combo: [
      {time:.6,  cd:.4,  hitFrom:0, hitTo:0, dmg:1,   kbx:.18, kby:.06, stunx:1,   shake:.5,  hitstop:.02, lunge:-30, lungeP:.5,  shot:{p:.5,  hand:'N', r:4, speed:1250, life:.75}},
      {time:.6,  cd:.4,  hitFrom:0, hitTo:0, dmg:1.1, kbx:.22, kby:.08, stunx:1,   shake:.6,  hitstop:.03, lunge:-30, lungeP:.5,  shot:{p:.5,  hand:'N', r:4, speed:1300, life:.75}},
      {time:.78, cd:.55, hitFrom:0, hitTo:0, dmg:1.5, kbx:.65, kby:.4,  stunx:1.5, shake:1.6, hitstop:.07, lunge:-75, lungeP:.52, shot:{p:.52, hand:'N', r:7, speed:1550, life:.8}}
    ]
  },
  // PASSIVE - WIND'S GUIDANCE (kind 'wind', code in arena.js windGain / windHit / windTake / windBurst): every landed attack (basic arrow, skill or Gale Piercer) = +1 WIND charge (one arrow = one charge, even if it pierces five enemies).
  //   At `max` charges the NEXT arrow he fires is EMPOWERED and uses up ALL the charges: it flies `speed`x faster, hits `dmg`x harder (knockback `kb`x) and bursts in a small gust where it lands (`burst`: radius r, dmg / kbx / kby on every OTHER enemy close to the impact).
  //   The empowered Gale Piercer also pierces everything, but with a larger gust at every enemy it passes (`gburst.r`, looks + shove only). An empowered arrow never gives a charge back.
  //   The charges show as wind diamonds over his head (all lit + a swirling ring = READY). They do not expire. Charges are lost when he is KO'd.
  // TUNE HERE: max (hits to fill), speed / dmg / kb (empowered arrow), burst.r / burst.dmg (the gust).
  passive: {name:"WIND'S GUIDANCE", kind:'wind', max:5, speed:1.5, dmg:1.2, kb:1.3,
    burst:{r:78, dmg:.3, kbx:.8, kby:.5, stunx:1}, gburst:{r:104},
    desc:'Every successful attack gives him a Wind charge. At full charges his next arrow is EMPOWERED: it flies faster, hits a little harder and bursts in a small gust of wind where it lands. The empowered arrow uses up all the charges.'},
  // HELD KEY - GALE PIERCER (hold.kind 'gale', code in arena.js galeStep / galeFire / the `pierce` branch of updateShots, look in art.js: wind spiral, compressed-air bow, aim line, SPEAR arrow kind 'gale').
  //   HOLD ATK (about `after` s; a quick tap is still the arrow combo): he plants his feet and gathers the wind round his body and bow (`charge` s). He is rooted (no walking, jumping, skills or basic arrows).
  //   AIM FREELY, 360 degrees: joystick / drag the ATK button / the mouse (PC), or W / S tilt + A / D turn on a keyboard. `turn` = how fast the bow swings (rad/s). A thin line shows the firing direction: faint while gathering, bright + pulsing when READY.
  //   RELEASE when READY = one extremely fast concentrated wind arrow (speed x life px). It flies THROUGH walls, platforms and every enemy on its line, and damages each of them once.
  //   Balance: each enemy pierced takes `decay` less than the one before (never below `floor` of the full damage) and the arrow NEVER stops, so a tight group is not deleted. Let go too early = nothing fires (only `cancelCd` s lost). A hit while gathering cancels it.
  //   With a FULL Wind's Guidance bar the shot is EMPOWERED: all charges used, faster, harder, a bigger gust at every enemy it passes.
  //   `cd` starts when the arrow leaves. Damage = dmg x 33 per full-damage target (first enemy hit): about 1.35 x 33 = 45 per cooldown (balance target: held-key shots ~4.5 x cd).
  // TUNE HERE: dmg, cd, charge (gather time), speed / life (range = speed x life), r (arrow thickness), decay / floor (damage lost per enemy pierced), turn (aim speed).
  hold: {name:'GALE PIERCER', kind:'gale', type:'Held key - piercing wind arrow', after:.28, charge:.85, turn:9, cd:8, cancelCd:.6, recover:.4, lockTxt:'READY',
    shot:{r:6, speed:2800, life:.62, dmg:1.35, kbx:.7, kby:.25, stunx:1.2, shake:1.1, hitstop:.04, decay:.12, floor:.55},
    desc:'Hold the attack button to gather wind round his body and bow, and aim freely in any direction. Let go when the glow turns bright: a thin, extremely fast wind arrow tears through enemies AND walls, hitting every enemy on its line (a little less for each one it has already pierced). With a full Wind\'s Guidance bar the shot is empowered.'},
  skills: [
    // SKILL I - VERDANT SHACKLES (kind 'shackle', code in arena.js SKILLS.shackle / shacklePierce / stepShackles / drawShackles). DRAG the button to aim in any direction (a tap = straight ahead).
    //   The enchanted arrow PIERCES every enemy on its line (it stops at solid walls) and links all of them with green-gold wind shackles, one to the next in the order it hit them.
    //   Linked enemies can still attack, use skills and move, but they can never get further than `range` px (sideways) from the next link: when one runs, the chain stretches and holds the others back, with sparks at full tension.
    //   A frozen / rooted / grabbed enemy is a fixed post: the others stay held by him. ONE enemy hit (1v1) = he is tied to the spot where the arrow caught him. Lasts `dur` s. A KO frees the enemy.
    //   A full Wind's Guidance bar empowers this arrow too. TUNE HERE: cd, dur, range (chain length), speed / life (arrow range), dmg (the arrow hit).
    {name:'VERDANT SHACKLES', kind:'shackle', aim:true, cd:12, time:.4, speed:1500, life:.7, r:6, dmg:.9, kbx:.1, kby:0, stunx:.5, shake:.4, hitstop:.02, dur:6, range:250,
      type:'Aimed piercing arrow - tether', desc:'Aim an enchanted arrow that pierces every enemy on its line and binds them together with wind shackles. Bound enemies can still fight and move, but never further apart than the chain allows: if one runs, the others are held back. A single enemy is tied to the spot where he was hit.'},
    // SKILL II - RICOCHET (kind 'ricochet', code in arena.js SKILLS.ricochet / ricoStep). DRAG to aim (a tap = straight ahead). The enchanted arrow stops at the first enemy it touches, then curves on to the NEAREST enemy it has not hit yet
    //   (within bounce.range, up to bounce.max times) and never hits the same target twice. Every bounce does `decay` x the previous hit. Before it touches anyone it also ricochets off solid walls and platform tops (up to wallBounces times):
    //   a bank shot, and the way to use it in a 1v1. A full Wind's Guidance bar empowers it too. TUNE HERE: cd, dmg, decay, bounce.range / max / speed, wallBounces, speed / life.
    {name:'RICOCHET', kind:'ricochet', aim:true, cd:9, time:.35, speed:1500, life:1.4, r:5, dmg:.8, kbx:.25, kby:.1, stunx:.7, shake:.4, hitstop:.02, decay:.9, wallBounces:2, bounce:{range:340, max:4, speed:1700},
      type:'Aimed arrow - bounces between enemies', desc:'Fires an enchanted arrow that bounces from enemy to enemy, never hitting the same target twice. Each bounce hits a little softer. It also ricochets off walls and platforms, so you can bank it around cover.'}
  ],
  // ULTIMATE - ELVEN ONSLAUGHT (kind 'elvenbarrage', code in arena.js SKILLS.elvenbarrage / barrageStep / fireBarrage). No aim. He raises the bow (he can still WALK and JUMP the whole time: root is false) (`wind` s) and then, for `dur` s, fires an arrow every `gap` s BY HIMSELF at the nearest
  //   enemy within `range` px. Each arrow leaves the bow in a fan (`spread` rad) and curves in on its target (`turn`), so nearly all of them land. He is ARMORED while it lasts (hits do not knock him back or stop it); only a freeze, a grab or a KO ends it.
  //   The arrows are small and nearly knock-less (so the target is not stunlocked) and give no Wind charge. Damage if everything lands = dmg x dur / gap x 33 (balance.js scales every dmg key of this ultimate x1.4: ~120).
  //   TUNE HERE: dur, gap (fire rate), dmg (each arrow), range, turn / spread / speed (how they fly), cd.
  ultimate: {desc:'He raises his bow and unleashes a relentless, automatic barrage of homing arrows at the nearest enemy in range. He can still WALK and JUMP the whole time, and he cannot be knocked back while it lasts.', name:'ELVEN ONSLAUGHT', type:'Channel - homing barrage', kind:'elvenbarrage', aim:false, cd:60, root:false, wind:.4, dur:4.5, gap:.1, range:560, dmg:.06, kbx:.03, kby:0, stunx:.15, speed:1400, turn:9, spread:1.4, r:4, shake:0}
});