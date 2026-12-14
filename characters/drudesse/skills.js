// DRUDESSE skills - 4-hit RANGED basic combo: green energy WASPS leave the blossom orb at her side, weave and home in on the enemy (arena.js waspFire / waspStep).
// 1 STING (one wasp) -> 2 TWIN HELIX (two, braiding) -> 3 RISING VINE (three, fly up then dive) -> 4 WILD SWARM (five, from all sides).
// TUNE HERE: dmg (EACH wasp), time / cd, shot.speed, shot.life, fan (launch angles, minus = up), wasp.turn (homing), wasp.amp / freq (swiggle), wasp.hold (s before homing). soft:true = a hit only does damage (no knockback, stun or interrupt). 
Characters.skills('drudesse', {
  basic: {
    time:.55, cd:1, reach:0, hitFrom:0, hitTo:0, dmg:.3, noSlash:true, feather:true,   // feather:true = the bot keeps its distance like any ranged basic
    combo: [
      {time:.55, cd:1, hitFrom:0, hitTo:0, dmg:.3, kbx:0, kby:0, soft:true, noShake:true, noHitstop:true, shot:{p:.45, hand:'N', r:6, speed:520, life:1.4, fan:[-25],                 wasp:{turn:7, amp:.9,  freq:15, hold:.05}}},
      {time:.55, cd:1, hitFrom:0, hitTo:0, dmg:.15, kbx:0, kby:0, soft:true, noShake:true, noHitstop:true, shot:{p:.45, hand:'N', r:6, speed:540, life:1.4, fan:[-35, 35],             wasp:{turn:7, amp:1.1, freq:14, hold:.05}}},
      {time:.65, cd:1.1, hitFrom:0, hitTo:0, dmg:.1, kbx:0, kby:0, soft:true, noShake:true, noHitstop:true, shot:{p:.45, hand:'N', r:6, speed:560, life:1.6, fan:[-55, -75, -95],       wasp:{turn:8, amp:.8,  freq:13, hold:.16}}},
      {time:.85, cd:1.5, hitFrom:0, hitTo:0, dmg:.08, kbx:0, kby:0, soft:true, noShake:true, noHitstop:true, shot:{p:.52, hand:'N', r:7, speed:580, life:1.7, fan:[-125, -85, -45, 0, 40], wasp:{turn:9, amp:1.2, freq:16, hold:.12}}}
    ]
  },
  // HELD KEY THORN BLOOM (kind 'thornbloom', code in arena.js thornStep / stepThorns): HOLD ATK for `after` s on the ground = a flower is planted where she is; she can move at once.
  // TUNE HERE: cd (starts at planting), dur (fuse), lureR (pull range), pull (share of the enemy's walk speed), contactR, exR / dmg / stunx (explosion), heal (HP per s per flower), healR.
  hold: {name:'THORN BLOOM', kind:'thornbloom', type:'Held key - trap flower', after:.3, cd:2.5, dur:3, lureR:150, pull:.55, contactR:22, exR:60, dmg:.8, kbx:0, kby:0, stunx:1.5, shake:1, hitstop:.04, heal:4, healR:120,
    desc:'Hold the attack button on the ground to plant a large flower. Its scent pulls nearby enemies in and they cannot steer (dashes and movement skills can escape). It slowly heals Drudesse and nearby teammates, and explodes when an enemy touches it or after 3 seconds, hurting enemies only.'},
  // PASSIVE NATURE'S GIFT (code in arena.js stepNature): healing orbs appear on random platforms; only her team can collect them.
  // TUNE HERE: every (s between spawns), first (s before the first one), max (orbs at once), heal (HP per orb).
  passive: {name:"NATURE'S GIFT", kind:'naturesgift', type:'Passive - healing orbs', first:3, every:7, max:4, heal:10,
    desc:'Small nature orbs appear around the arena from time to time. Drudesse and her teammates restore a little health by touching one. Enemies cannot use them.'},
  // SKILL I GLOWING ORB (kind 'lifeorb', code in arena.js): aimed orb. Hit = stun + small burst + mini orbs that heal nearby TEAMMATES. Miss = just a small burst.
  // TUNE HERE: cd, speed, life (range = speed x life), r (orb size), dmg, stunx (stun = .26 s x stunx), minis (orb count), heal (HP per mini orb), healR (how near an ally must be).
  skills: [
    {name:'GLOWING ORB', kind:'lifeorb', aim:true, cd:8, time:.4, at:.45, speed:640, life:.75, r:11, dmg:.4, kbx:0, kby:0, stunx:3.5, shake:.8, hitstop:.04, minis:4, heal:7, healR:320,
     desc:'Aim by dragging the button. Drudesse launches a glowing orb. The first enemy it hits is briefly stunned and the orb bursts into small orbs that fly to nearby teammates and heal them a little. With no teammate nearby it only stuns. A miss just fizzles.'},
    // SKILL II NATURE'S ROOT (arena.js stepRoots). TUNE HERE: cd, range, radius, delay (warning before the roots erupt), dur (how long enemies are held).
    {name:"NATURE'S ROOT", kind:'natureroot', aim:true, cd:14, time:.4, range:340, radius:70, delay:.4, dur:1.8, type:'Ground target - full lockdown',
     desc:'Aim at a spot. Thick roots burst from the ground there. Enemies caught are wrapped and cannot move, jump, attack or use skills until the roots retreat.'}
  ],
  // ULTIMATE VERDANT SANCTUARY (arena.js stepSanctuary). TUNE HERE: cd, dur, R (half width), heal (HP per s), dmg / kbx / kby / stunx (root slap), again (s between slaps).
  ultimate: {name:'VERDANT SANCTUARY', kind:'sanctuary', cd:60, time:.8, dur:7, R:150, heal:9, dmg:.25, kbx:1.6, kby:.8, stunx:1.2, shake:1, hitstop:.03, again:.35, type:'Healing sanctuary',
    desc:'Drudesse grows a living sanctuary around the spot where she stands. She and teammates inside heal over time. Roots slap back every enemy who tries to enter.'}
});
