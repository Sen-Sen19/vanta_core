// NETHROS skills - The Eternal Dread. Pure RANGE: every attack is a DARK SOUL thrown from BOTH hands. No melee box, nothing comes from the chest.
// He stays planted (root) while casting. Press ATK again to keep the combo going. FAR = 4 soul throws (rear hand, front hand, twin souls, BIG soul); with an enemy NEAR him = 4 scythe swings (basic.near).
// shot = {p, hand, r, speed, life}: p = swing progress when the soul leaves the hands (MUST match C in art.js = .5), hand 'B' = both hands,
//   r = size px, speed = px/s, life = seconds it flies (speed x life = range).
// No hold-to-charge yet (no chargeP / chargeShot). Skill I = REAPING RIP (a horizontal scythe slash), skill II = SOUL SWARM, ultimate = FALLEN DESCENT, an AIMED angel dive (balance numbers: see balance.js).
// TUNE HERE: dmg (main balance knob), speed + life (range), r (hit size), cd (fire rate).
Characters.skills('nethros', {
  basic: {time:.6, cd:.6, root:true, noSlash:true, hitFrom:0, hitTo:0, dmg:.8, kbx:.3, kby:.2, stunx:1.2, shake:.4, hitstop:0,
    desc:'Enemy far: four soul throws, each a different way (rear hand, front hand, twin souls, one big soul that knocks up). Enemy close: four scythe swings (slash, backhand, rising cut, overhead slam).',
    // FAR (enemy out of `near.range`): 4 SOUL THROWS, each thrown a different way (art.js ATK sets, picked by A.step):
    //   1 = quick flick from the REAR hand   2 = backhand from the FRONT hand   3 = both hands, TWIN souls (fan)   4 = two-handed overhead slam, ONE BIG soul (knocks up)
    combo: [
      {time:.5,  cd:.5,  hitFrom:0, hitTo:0, dmg:.65, kbx:.3, kby:.2, stunx:1.2, shot:{p:.5, hand:'N', r:7,  speed:660, life:1.6}},
      {time:.5,  cd:.5,  hitFrom:0, hitTo:0, dmg:.65, kbx:.3, kby:.2, stunx:1.2, shot:{p:.5, hand:'F', r:7,  speed:660, life:1.6}},
      {time:.65, cd:.65, hitFrom:0, hitTo:0, dmg:.5, kbx:.3, kby:.2, stunx:1.3, shot:{p:.5, hand:'B', r:8,  speed:600, life:1.7, fan:[-7, 7]}},
      {time:.9,  cd:.9,  hitFrom:0, hitTo:0, dmg:1.8, kbx:.4, kby:1.0, stunx:1.8, shake:1.5, hitstop:.08, shot:{p:.5, hand:'B', r:16, speed:420, life:2.0}}
    ],
    // NEAR (enemy closer than `range` px, roughly on his level): 4 SCYTHE SWINGS. Same index = same step of the string, so he can switch between souls and scythe mid-combo.
    //   scy 0 = horizontal slash   1 = backhand return slash   2 = rising diagonal cut (pops the enemy up)   3 = overhead SLAM (lunges in, hardest)
    //   Hit window = hitFrom / hitTo (seconds of the swing still left); reach = blade length in front of him.
    near:{range:135, combo:[
      {scy:0, time:.42, cd:.42, hitFrom:.25, hitTo:.17, reach:74, lunge:90,  lungeP:.5, dmg:.8,  kbx:.22, kby:.1,  stunx:1.2, shake:.5, hitstop:.02},
      {scy:1, time:.42, cd:.42, hitFrom:.25, hitTo:.17, reach:74, lunge:90,  lungeP:.5, dmg:.8,  kbx:.22, kby:.1,  stunx:1.2, shake:.5, hitstop:.02},
      {scy:2, time:.5,  cd:.5,  hitFrom:.3,  hitTo:.2,  reach:72, lunge:60,  lungeP:.5, dmg:1.0, kbx:.15, kby:.8,  stunx:1.4, shake:.7, hitstop:.03},
      {scy:3, time:.78, cd:.78, hitFrom:.34, hitTo:.22, reach:84, lunge:170, lungeP:.55, dmg:1.7, kbx:.5,  kby:.35, stunx:1.8, shake:1.6, hitstop:.08}
    ]}
  },
  // PASSIVE - DEATH'S EMBRACE: PROGRESSIVE EXECUTION. Every hit of his (basic, held key, skills, ultimate) does more damage the lower that enemy's HP is. Each enemy is checked on its own. Full HP = no bonus.
  //   curve = [[enemy HP share, bonus], ...] (1 = full HP). In between two points the bonus rises in a straight line. At or below the last point it stays at the last bonus. cap = the highest bonus allowed.
  //   TUNE HERE: curve, cap (0.3 = +30%).
  passive: {name:"DEATH'S EMBRACE", kind:'execute', cap:.3, curve:[[1, 0], [.75, .05], [.5, .1], [.25, .2], [.1, .3]], type:'Passive - Progressive Execution',
    desc:'The weaker the enemy is, the harder he hits. His damage grows as the enemy loses HP: +5% at 75% HP, +10% at 50%, +20% at 25%, and the most, +30%, at 10% HP or lower. It works on every attack he has, and every enemy is counted on its own. At full HP there is no bonus.'},
  // HELD KEY - RISE OF THE DAMNED (was DREAD RITUAL, the smoke): HOLD ATK for `after` s to ACTIVATE it (a quicker tap is still the normal combo). After that you can let go: it runs by itself.
  //   CAST (`cast` s): he floats slowly (`speed` x his normal speed), can still change direction, cannot attack, while a cloud of dark smoke grows around him. A hit during the cast stops it (`cancelCd`).
  //   When the cast is over THREE UNDEAD climb out of the ground (see `summon`): a SWORDSMAN (melee, in front of him), an ARCHER (arrows from far away) and a MAGE (a slow dark SPHERE that bursts). They have their own HP (bar over their head),
  //   fight for him until they die or `summon.life` s pass, and their hits count as his (Death's Embrace works on them). Enemy melee swings and projectiles hurt them. Summoning again replaces the old ones.
  //   The smoke fades after `dur` s; then `cd` s until it can be used again. (The old smoke effects, fear + armor down, are switched off: fearChance 0 / armMax 0.)
  //   summon.units: type, hp, dmg (x his usual damage per hit), spd (walk speed px/s), off (px in front (+) / behind (-) of him when they rise), cd (s between attacks), atkDur (length of the attack),
  //     reach (sword) or range [too close, too far] (archer / mage keep that distance), shotSpd + shotLife (arrow / sphere speed px/s and seconds in the air), expl (size of the sphere burst).
  //   TUNE HERE: after, cast, cd, summon.life, and every unit's hp / dmg / cd.
  hold: {name:'RISE OF THE DAMNED', kind:'ritual', after:.22, cast:2.4, dur:3.4, cd:14, cancelCd:2.5, speed:.5, radius:150, r0:30, fearEvery:.7, fearChance:0, fearDur:.45, armMax:0, armRamp:4, leaveGrace:.12, type:'Held key - Summon 3 undead',
    summon:{life:22, units:[
      {type:'swordsman', hp:60, dmg:.4, spd:170, off:66, cd:.55, atkDur:.32, reach:34},
      {type:'archer', hp:36, dmg:.35, spd:130, off:-46, cd:1.15, atkDur:.5, range:[220, 380], shotSpd:780, shotLife:.95},
      {type:'mage', hp:36, dmg:.6, spd:110, off:-94, cd:2.1, atkDur:.7, range:[260, 430], shotSpd:380, shotLife:2.2, expl:28}
    ]},
    desc:'HOLD ATK to activate it, then let go. He casts for 2.4 seconds, floating slowly and unable to attack, while dark smoke gathers around him. Then three undead climb out of the ground: a SWORDSMAN who fights in melee, an ARCHER who shoots arrows from afar and a MAGE who throws a slow dark sphere. They have their own health, fight for him for up to 22 seconds, and can be killed. Being hit during the cast stops it.'},
  // SKILL I - SPECTRAL SCYTHE (kind spectralscythe, aim:true): drag (PC: mouse) to aim, a tap throws it at the enemy. A spinning scythe flies out `range` px at `speed` px/s, turns round (also on a pillar) and comes back to his hands at 1.2x speed.
  //   It hurts every enemy it touches once on the way OUT (`out`) and once on the way BACK (`back`); the trip back DRAGS them toward him (kbx pulls). hitR = how big the blade hits (px). time = cast.
  //   TUNE HERE: out.dmg / back.dmg (damage), range + speed, cd.
  // SKILL II - SOUL SWARM (kind soulswarm, no aim): `count` souls circle him for `orbit` s, then fly off `gap` s apart and HOME in on the nearest enemy (turn = how sharply they steer, speed px/s, life = seconds before they fade). Each soul hurts once (`hit`).
  //   TUNE HERE: count, hit.dmg, speed, turn, cd.
  skills: [
    {name:'REAPING RIP', kind:'reapslash', aim:false, cd:6, time:.62, hitFrom:.37, hitTo:.31, reach:92, lunge:240, lungeP:.3, dmg:1.7, kbx:.5, kby:.12, stunx:1.3, shake:1.4, hitstop:.08,
      type:'Melee - horizontal scythe rip', desc:'He pulls the scythe back, lunges forward and rips it across in a wide, almost flat sweep at chest height. Whatever the blade catches is torn open, thrown back and staggered. Short range, but it hits hard.'},
    {name:'SOUL SWARM', kind:'soulswarm', aim:false, cd:10, time:.5, count:5, orbit:.45, gap:.12, speed:560, turn:5, life:2.6, dmg:1.75,   // (dmg here = 5 x hit, only for the info panel)
      hit:{dmg:.35, kbx:.25, kby:.15, stunx:.6, shake:.3, hitstop:.02},
      type:'Homing souls', desc:'He calls 5 souls that circle him for a moment and then race out one after another, curving after the nearest enemy wherever it goes. Each soul that connects deals damage and a small flinch. Hard to dodge, but weak on its own: they all need to land.'}
  ],
  // ULTIMATE - FALLEN DESCENT (aim:true): AIM where he lands (PC: mouse, then click / phone: drag the button, a tap = at the enemy). `range` = how far sideways you can aim (px).
  //   He turns into a WHITE ANGEL (wings spread), shoots up out of the arena (ascend s) and is invulnerable the whole dive. While he is up there (ascend + vanish) you can still slide the landing spot
  //   with LEFT / RIGHT (`steer` px/s). Then he falls as a white angel (descend s) and crashes: the angel falls, the black REAPER stands up in a BLACK aura (recover s) and a BLACK shockwave
  //   (radius px) hurts everyone inside. Fully benefits from Death's Embrace. A pit under the aimed spot = no cast (failTxt).
  //   TUNE HERE: range, steer, ascend / vanish / descend / recover (phase times; time = their sum), radius, dmg, kbx / kby / stunx, cd.
  ultimate: {name:'FALLEN DESCENT', kind:'fallendescent', aim:true, range:460, steer:280, failTxt:'NO GROUND THERE', cd:42, failCd:15, time:2.22, ascend:.5, vanish:.55, descend:.32, recover:.85, radius:240, dmg:3.4, kbx:1.4, kby:1.0, stunx:1.5, shake:3, hitstop:.12,
    type:'Aimed dive - Black Shockwave',
    desc:"AIM where he lands. He turns into a white angel with spread wings and shoots up out of the arena, completely invulnerable (you can still slide the landing spot with left / right while he is in the sky). He falls like a white angel, and when he hits the ground the angel falls apart: the black reaper rises again in a black aura, and a massive black shockwave erupts in every direction with heavy damage and strong knockback. Fully benefits from Death's Embrace."}
});