// NETHROS skills - The Eternal Dread. Pure RANGE: every attack is a DARK SOUL thrown from BOTH hands. No melee box, nothing comes from the chest.
// He stays planted (root) while casting. Press ATK again to keep the combo going: 1 small soul, 2 small soul, 3 BIG soul (knocks up, longer stun).
// shot = {p, hand, r, speed, life}: p = swing progress when the soul leaves the hands (MUST match C in art.js = .5), hand 'B' = both hands,
//   r = size px, speed = px/s, life = seconds it flies (speed x life = range).
// No hold-to-charge yet (no chargeP / chargeShot). Skill I = SPECTRAL SCYTHE, skill II = SOUL SWARM, ultimate = FALLEN DESCENT, an AIMED angel dive (balance numbers: see balance.js).
// TUNE HERE: dmg (main balance knob), speed + life (range), r (hit size), cd (fire rate).
Characters.skills('nethros', {
  basic: {time:.6, cd:.6, root:true, noSlash:true, hitFrom:0, hitTo:0, dmg:.8, kbx:.3, kby:.2, stunx:1.2, shake:.4, hitstop:0,
    combo: [
      {time:.6, cd:.6, hitFrom:0, hitTo:0, dmg:.8, kbx:.3, kby:.2, stunx:1.2, shot:{p:.5, hand:'B', r:7,  speed:620, life:1.7}},   // 1 dark soul
      {time:.6, cd:.6, hitFrom:0, hitTo:0, dmg:.8, kbx:.3, kby:.2, stunx:1.2, shot:{p:.5, hand:'B', r:7,  speed:620, life:1.7}},   // 2 dark soul
      {time:.8, cd:.8, hitFrom:0, hitTo:0, dmg:1.8, kbx:.4, kby:1.0, stunx:1.8, shake:1.5, hitstop:.08, shot:{p:.5, hand:'B', r:14, speed:440, life:2.0}}   // 3 big soul (knocks up)
    ]
  },
  // PASSIVE - DEATH'S EMBRACE: PROGRESSIVE EXECUTION. Every hit of his (basic, held key, skills, ultimate) does more damage the lower that enemy's HP is. Each enemy is checked on its own. Full HP = no bonus.
  //   curve = [[enemy HP share, bonus], ...] (1 = full HP). In between two points the bonus rises in a straight line. At or below the last point it stays at the last bonus. cap = the highest bonus allowed.
  //   TUNE HERE: curve, cap (0.3 = +30%).
  passive: {name:"DEATH'S EMBRACE", kind:'execute', cap:.3, curve:[[1, 0], [.75, .05], [.5, .1], [.25, .2], [.1, .3]], type:'Passive - Progressive Execution',
    desc:'The weaker the enemy is, the harder he hits. His damage grows as the enemy loses HP: +5% at 75% HP, +10% at 50%, +20% at 25%, and the most, +30%, at 10% HP or lower. It works on every attack he has, and every enemy is counted on its own. At full HP there is no bonus.'},
  // HELD KEY - DREAD RITUAL: HOLD ATK for `after` s to ACTIVATE it (a quicker tap is still the normal combo). After that you can let go: it runs by itself.
  //   CAST (`cast` s): he floats slowly (`speed` x his normal speed), can still change direction, cannot attack. His dark smoke aura grows from `r0` to `radius` px. A hit during the cast stops it.
  //   Then the aura STAYS on him until `dur` s have passed since the start (so cast 3 s + 2 s as a free-moving aura = 5 s). He fights normally, a hit does not remove it. After it, `cd` s before it can be used again
  //   (`cancelCd` if the cast was interrupted). The smoke never goes under the platform he stands on: only enemies at his level or above are inside it.
  //   Enemies inside the aura: FEAR is only a CHANCE, not a force field. Every `fearEvery` s an enemy is inside, it has `fearChance` to get scared: it walks away from him for `fearDur` s, then it is normal again (even if still inside).
  //   + ARMOR DOWN: grows with the time they stay inside, from 0 up to `armMax` armor after `armRamp` s, and it resets when they leave (`leaveGrace` = a tiny delay so the edge does not flicker).
  //   (Armor numbers: Nethros 2, Miette 3, Titan 10, Paladin 12. Armor can go below 0 = they take MORE damage.)
  //   TUNE HERE: after, cast, dur, cd, speed, radius, fearEvery, fearChance, fearDur, armMax, armRamp.
  hold: {name:'DREAD RITUAL', kind:'ritual', after:.22, cast:2.4, dur:5.4, cd:10, cancelCd:2, speed:.5, radius:190, r0:30, fearEvery:.7, fearChance:.35, fearDur:.45, armMax:6, armRamp:4, leaveGrace:.12, type:'Held key - Smoke aura',
    desc:'HOLD ATK to activate it, then let go. He casts for 2.4 seconds, floating slowly and unable to attack, while a cloud of dark smoke grows around him. The smoke stays on him for 5.4 seconds in total (the last 3 seconds he can move and fight freely). Enemies inside it sometimes get scared and walk away for a moment, and their armor gets lower the longer they stay inside. The smoke does not go under the platform he stands on.'},
  // SKILL I - SPECTRAL SCYTHE (kind spectralscythe, aim:true): drag (PC: mouse) to aim, a tap throws it at the enemy. A spinning scythe flies out `range` px at `speed` px/s, turns round (also on a pillar) and comes back to his hands at 1.2x speed.
  //   It hurts every enemy it touches once on the way OUT (`out`) and once on the way BACK (`back`); the trip back DRAGS them toward him (kbx pulls). hitR = how big the blade hits (px). time = cast.
  //   TUNE HERE: out.dmg / back.dmg (damage), range + speed, cd.
  // SKILL II - SOUL SWARM (kind soulswarm, no aim): `count` souls circle him for `orbit` s, then fly off `gap` s apart and HOME in on the nearest enemy (turn = how sharply they steer, speed px/s, life = seconds before they fade). Each soul hurts once (`hit`).
  //   TUNE HERE: count, hit.dmg, speed, turn, cd.
  skills: [
    {name:'SPECTRAL SCYTHE', kind:'spectralscythe', aim:true, cd:8, time:.45, range:400, speed:720, hitR:34, dmg:1.6,   // (dmg here = out + back, only for the info panel; the real numbers are out / back)
      out:{dmg:1, kbx:.4, kby:.3, stunx:1, shake:1, hitstop:.05}, back:{dmg:.6, kbx:.9, kby:.1, stunx:.8, shake:.5, hitstop:.03},
      type:'Aimed boomerang', desc:'Aim and throw a giant spectral scythe. It spins out up to 400 px, turns round and flies back to his hands, cutting every enemy on the way out and again on the way back. The return trip drags enemies toward him. It also turns round when it hits a pillar. A tap throws it straight at the enemy.'},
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