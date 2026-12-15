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
  // HELD KEY BLOOM TRAPS (kind 'thornbloom', code in arena.js thornPlant / stepThorns / bloomPop): HOLD ATK for `after` s on the ground = she plants a living trap flower in front of her and can move at once.
  // The flowers rotate in order: SIREN LILY -> NIGHTSHADE -> STRANGLER BLOOM (a small seed icon over her shows the next one). They have NO fuse: a bloom stays until it is set off (or wilts after `life` s).
  // It goes off when an ENEMY STEPS ON IT (contactR), when an enemy swing / shot reaches it, or when ANY hit lands within hitR of it (even her own wasps - blooms chain-react too).
  // TUNE HERE (shared): cd (starts at planting), max (blooms alive per owner, the oldest wilts), arm (grow time before it can go off), contactR, hitR, heal / healR (HP per s for her team near a bloom).
  // SIREN LILY: lureR / pull (enemies in range walk toward it and cannot steer), exR / dmg / stunx (pollen burst).  NIGHTSHADE: R (cloud radius), dur, tick, dps (share of max HP per s), slow.  STRANGLER BLOOM: R, hold (s held by vines), dmg.
  hold: {name:'BLOOM TRAPS', kind:'thornbloom', type:'Held key - living trap flowers', after:.3, cd:2.5, max:3, arm:.6, contactR:22, hitR:50, heal:3, healR:110, dmg:.8, kbx:0, kby:0, stunx:1.5, shake:1, hitstop:.04,
    siren:     {name:'SIREN LILY',      lureR:170, pull:.6, exR:64, dmg:.8, kbx:0, kby:0, stunx:1.5, shake:1, hitstop:.04},
    venom:     {name:'NIGHTSHADE',      R:92, dur:4.5, tick:.5, dps:.04, slow:.25},
    strangler: {name:'STRANGLER BLOOM', R:84, hold:1.6, dmg:.35, kbx:0, kby:0, stunx:.3, shake:.6, hitstop:.02},
    desc:'Hold the attack button on the ground to plant a living trap flower. They rotate: SIREN LILY (its scent pulls enemies in, they cannot steer, then it bursts into stunning pollen), NIGHTSHADE (bursts into a poison cloud that hurts and slows everyone inside for 4.5 s), STRANGLER BLOOM (thorny vines erupt and hold enemies still for 1.6 s). Blooms never time out: they go off when an enemy steps on them an enemy swings at or shoots one, or a hit lands near them, even your own. Up to 3 at once. They also heal nearby teammates a little.'},
  // PASSIVE NATURE'S GIFT (code in arena.js stepNature): healing orbs appear on random platforms; only her team can collect them.
  // TUNE HERE: every (s between spawns), first (s before the first one), max (orbs at once), heal (HP per orb).
  passive: {name:"NATURE'S GIFT", kind:'naturesgift', type:'Passive - healing orbs', first:3, every:7, max:4, heal:10,
    desc:'Small nature orbs appear around the arena from time to time. Drudesse and her teammates restore a little health by touching one. Enemies cannot use them.'},
  // SKILL I GLOWING ORB (kind 'lifeorb', code in arena.js): aimed orb. Hit = stun + small burst + mini orbs that heal nearby TEAMMATES. Miss = just a small burst.
  // TUNE HERE: cd, speed, life (range = speed x life), r (orb size), dmg, stunx (stun = .26 s x stunx), minis (orb count), heal (HP per mini orb), healR (how near an ally must be).
  skills: [
    {name:'GLOWING ORB', kind:'lifeorb', aim:true, cd:8, time:.4, at:.45, speed:640, life:.75, r:11, dmg:.4, kbx:0, kby:0, stunx:3.5, shake:.8, hitstop:.04, minis:4, heal:7, healR:320,
     desc:'Aim by dragging the button. Drudesse launches a weaving magic orb. The first enemy it hits is briefly stunned and the orb bursts into small orbs that fly to nearby teammates and heal them a little. With no teammate nearby it only stuns. A miss just fizzles.'},
    // SKILL II NATURE'S ROOT (arena.js stepRoots). TUNE HERE: cd, range, radius, delay (warning before the roots erupt), dur (how long enemies are held).
    {name:"NATURE'S ROOT", kind:'natureroot', aim:true, cd:14, time:.4, range:340, radius:70, delay:.4, dur:1.8, type:'Ground target - full lockdown',
     desc:'Aim at a spot. Thorn roots burst from the ground there. Enemies caught are locked in a thorn cage and cannot move, jump, attack or use skills until the roots retreat.'}
  ],
  // ULTIMATE VERDANT SANCTUARY (arena.js stepSanctuary). TUNE HERE: cd, dur, R (half width), heal (HP per s), dmg / kbx / kby / stunx (root slap), push (shove speed), again (s between slaps).
  ultimate: {name:'VERDANT SANCTUARY', kind:'sanctuary', cd:60, time:.8, dur:7, R:150, heal:9, dmg:.25, push:700, kbx:1.6, kby:0, stunx:1.2, shake:1, hitstop:.03, again:.35, type:'Healing sanctuary',
    desc:'Drudesse grows a living sanctuary under her feet that travels with her. She and teammates inside heal over time. Roots shove every enemy out and keep them outside.'}
});