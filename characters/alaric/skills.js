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
    {desc:'Placeholder Skill 2', name:"SENTINEL'S MARK", kind:'buff', cd:10, time:.5, dmg:0}
  ],
  ultimate: {desc:'Placeholder Ultimate', name:'MOONLIGHT BARRAGE', kind:'area', aim:false, cd:60, windup:1.0, at:.6, radius:150, dmg:3, kbx:1.5, kby:.8, stunx:1.8, shake:2.5, hitstop:.1}
});