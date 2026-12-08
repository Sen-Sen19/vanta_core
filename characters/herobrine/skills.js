// HEROBRINE skills - Minecraft themed.
//   BASIC COMBO  THE CREATOR'S TOUCH (4 hits)
//   HELD KEY     NETHER PORTAL (hold ATK, let go: he builds a portal, a 2nd one opens at a random spot, walk into either to warp to the other, back and forth, both close after `life` s)
//   PASSIVE      AW MAN (a Creeper spawns every `period` s, chases the enemy and explodes after `life` s while blinking white)
//   SKILL I      TNT MINECART (2-block rail, ONE TNT block in the cart, explodes at the end of the rail)
//   SKILL II     CREATIVE MODE (a random prop at the enemy: primed TNT / anvil / sticky piston + end rod / dispenser with arrows)
//   ULTIMATE     FINAL COMMAND (/kill @e: every other fighter is killed, allies too, every entity is wiped; only he lives)
// (engines: arena.js stepCreeperPassive / stepCarts / stepPortals / stepCreative / stepFinalCmd; only numbers and texts live here)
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
    // HELD KEY - NETHER PORTAL: hold ATK (shorter than chargeMin = a normal combo hit), let go = portal A in front of him + portal B at a random spot (another platform if possible).
    // Walk into A -> you come out of B, walk into B -> you come out of A (as often as you like). Only he can use them. life = seconds until both close, cd = wait before he can build again.
    chargeP:.30, chargeMin:.22, chargeMax:.9,
    portal: {name:'NETHER PORTAL', life:3, cd:9,
      desc:'Hold the attack and let go: he builds a Nether portal in front of him and a second portal opens at a random spot of the arena. Walk into either one to come out of the other, back and forth as often as you want. Both portals close after 3 seconds. Only he can use them.'},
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
  },
  // PASSIVE - AW MAN (kind creeperspawn): every `period` s a Creeper appears next to him, runs after the nearest enemy (speed px/s) and explodes after `life` s (radius = blast ring). It blinks white / normal the whole time: that is the warning.
  passive: {name:'AW MAN', kind:'creeperspawn', period:10, life:3, speed:170, radius:105, dmg:1.5, kbx:1.1, kby:.5, stunx:1.2, shake:3, hitstop:.1,
    desc:'Every 10 seconds a Creeper spawns next to him and runs after the enemy. It blinks white and back for 3 seconds (the warning), then explodes and throws back everything around it. His own Creepers never hurt him or his team.'},
  skills: [
    // I - TNT MINECART (kind tntcart): no aim, straight ahead. A rail of `blocks` blocks (1 block = `block` px; it stops at an edge or a pillar), ONE TNT block in the cart, it explodes at the end of the rail (or on the first enemy). speed = cart speed (px/s).
    {name:'TNT MINECART', kind:'tntcart', cd:9, cast:.35, blocks:2, block:64, lay:.3, speed:340, radius:105, dmg:2.2, kbx:1, kby:.6, stunx:1.2, shake:3, hitstop:.1,
      type:'Rail - Explosive', desc:'He lays a 2-block rail in front of him and a minecart with a TNT block rolls along it. The moment it reaches the end of the rail (or touches an enemy) the TNT explodes: heavy damage and a big push to everyone in the blast ring. The rail stops at a platform edge or a pillar.'},
    // II - CREATIVE MODE (kind creativemode): no aim. One of 4 props at random, placed on the nearest enemy.
    //   tnt = primed TNT (fuse s, radius ring) | anvil = falls from above (damage + stun) | piston = a sticky piston + end rod behind them pushes them toward him (build = s until it shoots) | dispenser = fires `shots` arrows, one every `gap` s (speed px/s)
    {name:'CREATIVE MODE', kind:'creativemode', cd:11, cast:.4, dmg:1,
      tnt:{fuse:.5, radius:95, dmg:1.8, kbx:.9, kby:.55, stunx:1.2, shake:3, hitstop:.1},
      anvil:{dmg:2.4, kbx:0, kby:0, stunx:1.9, shake:4, hitstop:.14},
      piston:{build:.35, dmg:1.6, kbx:2.4, kby:.2, stunx:1.4, shake:3, hitstop:.1},
      dispenser:{shots:12, gap:.12, speed:900, dmg:.3, kbx:.2, kby:0, stunx:.4, shake:.5, hitstop:.02},
      type:'Random prop', desc:'Creative mode: a random block appears on the enemy. Either a primed TNT (explodes in half a second), an anvil dropped from above, a sticky piston with an end rod placed behind them that shoves them back, or a dispenser that rapid-fires arrows at them.'}
  ],
  // ULTIMATE - FINAL COMMAND (kind finalcommand, no aim): he types /kill @e (cast s, untouchable and rooted), then every other fighter (his allies too) is killed (stocks = how many stocks each loses) and every entity is wiped. Only he lives.
  ultimate: {name:'FINAL COMMAND', kind:'finalcommand', aim:false, cd:70, cast:2.2, stocks:1, root:true,
    type:'Server command', desc:'He opens the chat and types /kill @e. Every other fighter in the arena dies, his own allies included, and every projectile and summon disappears. He is the only one who lives. Each victim loses a stock.'}
});