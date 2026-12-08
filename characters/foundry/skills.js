// FOUNDRY skills - brute-force magma tank: slow, heavy, fire + lava + metal. He soaks damage, heats up and burns everything near him.
//   BASIC   HEAVY SMASH (slow hammer, below)
//   HELD    FURNACE BLAST (needs a FULL heat bar: hold ATK, the chest furnace opens and blasts lava all around him, leaving a trail of lava pools)
//   PASSIVE FORGED IN FIRE (HEAT: every hit he takes or deals heats him; past the MOLTEN notch he gets armor and burns nearby enemies; it cools slowly)
//   SKILL I MAGMA SLAM (a wave of lava rolls along the floor and leaves burning pools)      SKILL II FORGE ARMOR (a few seconds of damage reduction + no knockback + stronger hits)
//   ULTIMATE MOLTEN ERUPTION (geysers of lava erupt around the enemy while he is armored)
// (engines: arena.js foundryStep / stepLava / furnaceStep + foundryHud; only numbers and texts live here)
// BASIC = the HEAVY SMASH. The swing is SLOW on purpose: time = 1.4 s. art.js attack() animates it by progress p (0..1 of `time`):
//   0 - .42 lift the hammer behind his back (deep crouch, slow)   .42 - .6 hold (the TURBO spools up, the weight trembles, a last kick back at .55)   .6 - .7 slam (turbo blasts)   .7 - .84 hammer in the floor (recoil)   .84 - 1 drag it back up
// hitFrom / hitTo = seconds LEFT on the swing while it can hit:  1.7 x (1 - .68) = .54  ->  1.7 x (1 - .8) = .34  (the slam + the impact only)
// reach = hit box length in px.  root = feet stay planted while swinging.  dmg / kbx / kby = damage + knockback multipliers.
// shake = screen shake on the hit (HEAVY: the slam shakes the screen). For no shake at all use noShake:true instead.
// TUNE HERE: time (speed), dmg (the main balance knob), reach.  If you change `time`, the animation scales with it, and hitFrom / hitTo must stay at the same % of it.
Characters.skills('foundry', {
  basic: {time:1.7, cd:1.7, reach:82, root:true, hitFrom:.54, hitTo:.34, dmg:2.3, kbx:1, kby:.4, shake:3, hitstop:.22, noSlash:true
  },
  // HELD KEY - FURNACE BLAST (kind furnace, see furnaceStep in arena.js): only works with a FULL heat bar (the passive's `max`). Hold ATK (after = seconds of holding; no need to keep holding; ready = seconds a FULL bar stays full before it starts to cool, the time you have to use it): the chest furnace opens for `open` s (rooted), then it BLASTS.
  //   The blast hurts + shoves everyone within r px (dmg / kbx / kby / stunx / hitstop / shake). Then for `dur` s lava is spat out of his chest in arcs: `globs` flung in total, each burns whoever it touches (globDmg x) and leaves a burning POOL where it lands (the lava trail: poolLife s, poolDmg x per poolTick s).
  //   burn = damage x every 0.25 s to enemies within 80% of r while it lasts. recover = seconds he is still rooted after. cd = cooldown. The heat bar is emptied when it starts.
  hold: {name:'FURNACE BLAST', kind:'furnace', type:'Held key - needs a FULL heat bar', after:.3, ready:3, open:.5, dur:1.0, recover:.35, cd:6, r:150, dmg:1.3, kbx:1.1, kby:.7, stunx:1.4, hitstop:.12, shake:3.5, globs:16, globDmg:.1, poolLife:3.5, poolDmg:.12, poolTick:.45, burn:.1,
    desc:'When the heat bar is FULL, hold the attack: the furnace in his chest opens, then it blasts. Everything close to him is thrown back and burned, and lava is spat out of his chest for a second, leaving a trail of burning pools that last 3.5 seconds. It empties the heat bar.'},
  // PASSIVE - FORGED IN FIRE (kind heat): every hit he TAKES = +hit heat, every hit he LANDS = +deal heat (max 100), cooling decay per second. At heat >= molten he is MOLTEN: +arm armor and every `tick` s each enemy within `radius` px burns for `burn` x damage (no flinch).
  passive: {name:'FORGED IN FIRE', kind:'heat', max:100, hit:10, deal:28, decay:6, molten:55, arm:6, radius:90, tick:.5, burn:.14,
    desc:'Every hit he takes or lands heats his armor. Past the notch on the heat bar he turns molten: he gains armor and enemies close to him burn without being able to run it off. The heat cools slowly while nothing is happening. A FULL heat bar unlocks his held key, FURNACE BLAST. Forge Armor and his ultimate keep him at full heat.'},
  skills: [
    // I - MAGMA SLAM (kind lavawave): no aim, straight ahead. time = cast, delay = seconds until the hammer lands (the wave starts then), range / speed = how far / fast the wave rolls (px, px/s). hit = the wave's hit (knocks UP).
    //   pool = the burning lava it leaves every ~46 px (dmg x per tick, every tick s), poolLife = seconds a pool burns.
    {name:'MAGMA SLAM', kind:'lavawave', cd:9, time:1, delay:.62, range:380, speed:430, poolLife:3, root:true, dmg:.9,
      hit:{dmg:.9, kbx:.5, kby:1.1, stunx:1.3, shake:3, hitstop:.1}, pool:{dmg:.12, tick:.45},
      type:'Lava wave', desc:'He smashes the hammer down and a crest of lava rolls along the floor in front of him, throwing the first thing it hits up into the air. The floor cracks where the hammer lands, droplets of lava fly off the wave, and it leaves burning pools behind that hurt anything that stands in them for 3 seconds. The wave stops at a platform edge or a pillar.'},
    // II - FORGE ARMOR (kind forgearmor): no aim. For dur s: damage taken x(1 - dr), no knockback / flinch / interrupt, his hits x(1 + atk), and his heat is full and does not cool.
    {name:'FORGE ARMOR', kind:'forgearmor', cd:14, cast:.7, dur:3.5, dr:.45, atk:.2, root:true,
      type:'Self buff', desc:'His armor heats up from the boots to the head, then he stomps and flares. For 3.5 seconds he takes 45% less damage, cannot be knocked back or interrupted, and his hits hit 20% harder. His heat bar fills up and stays full.'}
  ],
  // ULTIMATE - MOLTEN ERUPTION (kind eruption): no aim. cast = the hammer slam, then for dur s a geyser erupts every gap s on / around the nearest enemy (spread px around him, bias = how often it is right on him); a glowing crack shows warn s before it erupts and the column lasts life s.
  //   hit = the geyser's hit (knocks UP). dr = damage reduction he has during the whole ultimate (Forge Armor: no knockback either).
  ultimate: {name:'MOLTEN ERUPTION', kind:'eruption', aim:false, cd:55, cast:1.2, dur:6, gap:.32, spread:150, bias:.5, warn:.6, life:.5, dr:.35, root:true, dmg:.55,
    hit:{dmg:.55, kbx:.35, kby:1.2, stunx:1.3, shake:2, hitstop:.06},
    type:'Lava geysers', desc:'He slams the hammer into the ground and the floor splits. For 6 seconds geysers of lava erupt around the enemy, each one preceded by a glowing crack on the floor, with splashes of lava and glittering sparks everywhere. A geyser throws up everything it hits. He is armored the whole time (35% less damage, no knockback).'}
});
