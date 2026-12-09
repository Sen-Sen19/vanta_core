// VAELION skills - PHASE 5: feather basic attack + held key BIG FLAP + Skill I WING BLAST + Skill II CYCLONE ROLL + ULTIMATE GOLDEN TEMPEST.
// FLIGHT is movement, not a skill: JUMP = a flap (3 of them, refilled only on a platform). See `fly` in info.js and flyJump / flyBeat / flyGlide in arena.js.
//
// BASIC = FEATHERS (ranged, no melee box). Every ATK press = a wing bends at the elbow, aims its tip at the enemy and shoots feathers from the tip (hit 1 near wing, hit 2 far wing, hit 3 both wings) (shot.fan = one feather per angle in degrees, drawn by art.js shot()).
//   1 + 2 = two quick feathers, 3 = a wider fan of three that hits harder. Works on the ground and in the air. `feather:true` makes the bot fight at range.
//   TUNE HERE: dmg (each feather), speed, life (range = speed x life), fan (angles), time / cd (flap speed), shot.p (when the feathers leave the wings: .4 of the flap).
// HELD KEY BIG FLAP (kind 'bigflap', code in arena.js bigflapStep / bigflapRelease): HOLD ATK on the ground (after `after` s) = he gathers his wings, rooted.
//   LET GO = one huge flap: a much HIGHER JUMP + a shockwave that knocks nearby enemies away. Charge 0..`charge` s: longer = higher jump (jumpMin..jumpMax px/s) and a bigger / stronger shockwave (rMin..rMax px).
//   Let go before `minCharge` = cancelled. Held past `charge + maxHold` = he flaps by himself. A hit while charging cancels it. It uses none of his 3 flaps. `cd` starts at the flap.
// SKILL I WING BLAST (kind 'wingblast', code in arena.js SKILLS.wingblast / wingblastFire, look in art.js strikePose 'C' + blastShot):
//   DRAG the button to aim (a tap fires straight ahead). He sweeps both wings back and up, then SLAMS them forward toward the aim in one huge flap. At `at` (0..1 of the cast) a CONTAINED shockwave of AIR leaves the wings:
//   a tight pressure front of wind (not energy, not a wide wave) that flies along the aim for speed x life px, stops at the first enemy (damage + knockback) or a solid wall. It can be dodged.
//   The flap kicks him back a little (recoil px/s); aimed DOWN in the air it lifts him instead (lift px/s).
//   TUNE HERE: time (whole cast), at (when the blast leaves), dmg, kbx / kby / stunx, speed, life (range = speed x life), r (hit size = how "contained" the blast is), cd.
// SKILL II CYCLONE ROLL (kind 'wingroll', code in arena.js SKILLS.wingroll / wrStep / wrEnd / wrHit / wrAngle, look in art.js attack() tuck + strikePose 'R' + the body spin in arena.js drawBody):
//   DRAG the button to aim (ANY direction, up / down / diagonal; a tap = straight ahead). He tucks into a roll and SPINS along the aim like a wheel (the whole body turns `spins` full times), both wings flung out as blades.
//   It is a dash: speed x dur px (950 x .36 = ~340 px) in a straight line, no gravity, no steering, and it uses none of his flaps. Aimed into the floor while standing = he rolls along the floor.
//   Every enemy the wings touch (inside r px) takes a quick hit every `rehit` s and is CARRIED along with him (carry px/s, a little lift = carryUp). When the roll ends, ONE wing-slam FINISHER hits everyone still close
//   (finR x r px, ahead of him): finDmg, big knockback along the aim (finPush px/s, finUp lift). Aimed down in the air and landing = the roll ends there (a dive finisher). It also ends on the side of a platform / the arena edge.
//   A hit, freeze or grab ON HIM cancels it (no finisher). Total damage if every hit lands = dmg x hits + finDmg (hits = about dur / rehit).
//   TUNE HERE: dur + speed (range), spins (how many turns), cd, r (how wide the wings reach), rehit / dmg (the shredding hits), carry (>= speed so they stay in front of him), fin* (the finisher), exit (momentum left over), recover (rest time after).
//
// ULTIMATE GOLDEN TEMPEST (kind 'goldentempest', code in arena.js gtStep + helpers right above it, look in art.js: gold wings, flap poses, projectile kind 'gt'). No aim. NO dashes and NO teleports: the wings are the engine.
//   1. morph: he stops and hovers, spreads his wings, the feathers turn gold from the root outwards, golden motes gather, a bright flash ends it.
//   2. d.flights times:  prep (wings up + back)  ->  flap (ONE huge downstroke throws him toward a random spot, velocity eases off like a real push)  ->  fly (wings spread, then recover)  ->  strike (hover, the NEAREST enemy is found again,
//      ALL feathers on his wings leave them one after another, each a little different, and home in on that enemy). Feathers grow back during the next flight. The flap also rams (small hit + knock, once per enemy per flight).
//      Flight patterns (never one of the last two): horiz, up (diagonal up), down (diagonal down), rev (reverses the last direction with a short, abrupt prep), dive (steep, wings half folded).
//   3. finale: gather -> one huge UPWARD flap -> wings fold -> head-first dive onto the enemy's platform -> golden explosion + floor shockwave (heavy damage + knockback).
//   4. exhaustion (d.exhaust s): wings droop, he can only walk slowly (no jump, skills or attacks), he CAN be hit and knocked back; the gold fades. He is armored (no stun / knockback) during everything before it. A freeze / grab ends it.
//   TUNE HERE: feathers (per volley), fdmg (each feather), fspeed / fturn / facc (speed, how sharply they home, acceleration), fr (hit size), flife; flights; morph / prep / prepRev / flapT / strike / stag (timings); regen (feathers per second grown back);
//   cdmg / ckb (ram hit + push); gather / upT / upV / hang / diveV / diveAcc (finale); exR / exdmg / exkbx / exkby / exstun (explosion); exhaust / exSlow (recovery). Damage if everything lands = fdmg x feathers x flights + exdmg (balance.js scales every *dmg key).
Characters.skills('vaelion', {
  basic: {
    time:.5, cd:.45, reach:0, hitFrom:0, hitTo:0, dmg:.5, kbx:.1, kby:.05, noSlash:true, feather:true,
    combo: [
      {time:.5, cd:.45, hitFrom:0, hitTo:0, dmg:.5,  kbx:.10, kby:.05, stunx:1,   shake:.4, hitstop:.02, shot:{p:.4, hand:'N', r:5, speed:1150, life:.55, fan:[-3, 3]}},
      {time:.5, cd:.45, hitFrom:0, hitTo:0, dmg:.5,  kbx:.10, kby:.05, stunx:1,   shake:.4, hitstop:.02, shot:{p:.4, hand:'F', r:5, speed:1150, life:.55, fan:[-3, 3]}},
      {time:.68, cd:.6, hitFrom:0, hitTo:0, dmg:.55, kbx:.30, kby:.20, stunx:1.3, shake:.9, hitstop:.04, shot:{p:.4, hand:'B', r:6, speed:1250, life:.6,  fan:[-10, 0, 10]}}
    ]
  },
  hold: {name:'BIG FLAP', kind:'bigflap', type:'Held key - charged super jump + knockback', after:.2, minCharge:.35, charge:1.0, maxHold:.7,
    jumpMin:950, jumpMax:1250, lift:.12, rMin:90, rMax:170, dmg:.65, kbx:1.1, kby:.7, stunx:1.3, cd:5, cancelCd:.8,
    desc:'Hold the attack button on the ground: Vaelion gathers his wings and stays planted. While holding, drag the button (or push the stick) to AIM; with no aim he goes straight up. Let go for one huge flap that launches him much higher than a normal jump, toward where you aimed and blasts every enemy close to him away. The longer the charge, the higher the jump and the stronger the shockwave. It costs none of his three flaps.'},
  skills: [
    {name:'WING BLAST', kind:'wingblast', aim:true, time:.6, at:.5, cd:7, dmg:1.15, kbx:1.0, kby:.45, stunx:1.2, shake:1.2, hitstop:.05, speed:1050, life:.5, r:22, recoil:170, lift:330,
     desc:'Aim by dragging the button. Vaelion sweeps both wings back, then slams them forward in one huge flap toward the aim. A tight, contained blast of compressed air shoots out along the aim line, hits the first enemy in its path and knocks them back. Aimed downward in the air, the flap also lifts him.'},
    {name:'CYCLONE ROLL', kind:'wingroll', aim:true, cd:8, dur:.36, speed:950, spins:2, recover:.16, r:44,
     rehit:.16, dmg:.24, kbx:.25, kby:.1, stunx:1, shake:.5, hitstop:.02, carry:990, carryUp:70,
     finDmg:.6, finKbx:1.2, finKby:.6, finStunx:1.4, finShake:1.3, finHitstop:.06, finPush:660, finUp:220, finR:1.3, exit:240,
     desc:'Aim by dragging the button (any direction, a tap goes straight ahead). Vaelion tucks into a roll and spins along the aim like a wheel, his wings flung out as blades. Every enemy the wings touch is shredded by quick hits and swept along with him, and when the roll ends a final wing slam knocks them away along the aim. It uses none of his flaps. A hit on him cancels the roll.'}
  ],
  ultimate: {name:'GOLDEN TEMPEST', kind:'goldentempest', cd:60,
    morph:1.5, flights:5, prep:.3, prepRev:.14, flapT:.2, strike:.5, stag:.028,
    feathers:12, fdmg:.06, fspeed:1000, fturn:9, facc:1400, fr:7, flife:1.7, regen:15,
    cdmg:.1, ckb:480,
    gather:.8, upT:.62, upV:1650, hang:.24, diveV:2200, diveAcc:6000,
    exR:330, exdmg:1.5, exkbx:2.2, exkby:1.5, exstun:2.2, exhaust:2.6, exSlow:.3,
    desc:'No aim. Vaelion hovers, spreads his wings and his feathers turn to radiant gold. Then he flies only by huge wing flaps: each flap throws him to a random spot in the air (sideways, diagonally up or down, a sudden reverse, or a steep dive) and rams enemies on the way for a little damage. Every time he stops, ALL his golden feathers leave his wings and chase the nearest enemy; they grow back during the next flight. After five flights he gathers gold, flaps up with all his strength, folds his wings and dives head first into the floor: a golden explosion and shockwave that hits hard and throws enemies away. Then he is exhausted: wings drooping, slow, and open to attack, while the gold fades. Until the exhaustion he cannot be stunned or knocked back.'}
});