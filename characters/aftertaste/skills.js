// AFTERTASTE skills. 4-hit COMBO (press ATK again to keep going). Poses for each step live in STEPS in art.js (same order).
//   1 HOOK bash (side swing)   2 CLEAVER chop (overhead)   3 CLEAVER scoop (rising cut out of the floor)   4 HOOK slam (overhead finisher, big knockback)
// time = swing length, cd = wait before the next hit, hitFrom/hitTo = hit window (time left on the swing; p = 1 - hitFrom/time .. 1 - hitTo/time, keep it inside STEPS[n].snap).
// root = feet planted. lunge/lungeP = step in at that swing progress. dmg = damage multiplier, kbx/kby = knockback multiplier (hits 1-3 keep the enemy close for the next hit).
Characters.skills('aftertaste', {
  basic: {desc:'Tap ATK again to keep the combo going: hook bash, cleaver chop, cleaver scoop (pops them up a little), then a hook slam finisher with big knockback. Every hit steps him forward.', time: .5, cd: .36, reach: 46, root: true, noSlash: true, hitFrom: .21, hitTo: .08, dmg: 1, hitstop: .06, shake: 1,
    combo: [
      {time: .5,  cd: .36, reach: 46, hitFrom: .21, hitTo: .08, dmg: .9,  kbx: .45, kby: .25, lunge: 70, lungeP: .55, hitstop: .06, shake: 1},                  // 1 hook bash
      {time: .62, cd: .42, reach: 46, hitFrom: .21, hitTo: .07, dmg: 1.1, kbx: .5,  kby: .25, lunge: 50, lungeP: .55, hitstop: .08, shake: 1.2},                 // 2 cleaver chop
      {time: .55, cd: .38, reach: 48, hitFrom: .27, hitTo: .12, dmg: 1.0, kbx: .4,  kby: .9,  lunge: 50, lungeP: .55, hitstop: .07, shake: 1},                   // 3 cleaver scoop (pops the enemy up a little)
      {time: .8,  cd: .65, reach: 52, hitFrom: .28, hitTo: .1,  dmg: 1.7, kbx: 1.3, kby: 1.0, lunge: 90, lungeP: .55, hitstop: .13, shake: 1.9, stunx: 1.4}      // 4 hook slam
    ]
  },
  // PASSIVE - Fresh Meat: every landed hit (basic punches AND skills) puts 1 Meat Mark on that enemy (red pips over their head). At `marks` marks they are WOUNDED:
  //   they bleed `dps` x their max HP per second for `dur` seconds (hitting again while wounded refreshes the bleed). Marks are per enemy and do not fade.
  passive: {desc:'Every hit he lands puts a Meat Mark on the enemy. At full marks they are WOUNDED and bleed for a few seconds. Hitting them again refreshes the bleed.', name:'FRESH MEAT', kind:'marks', marks:5, dps:.03, dur:4},
  // HELD KEY - VILE OFFERING: HOLD the ATK button (about `after` s, a quick tap still does the normal combo). He gags for `heave` s (let go now = nothing), then VOMITS a short gush in front of him for as long as you keep holding, up to `spew` s of bile,
  //   then coughs for `rec` s. The jet is a thrown arc from his mouth: pressure builds over `ramp` s up to `reach` px (`ang` = how steeply it is thrown, radians). He is rooted the whole time.
  //   The jet stops at the FIRST enemy it touches: they burn at `sdps` x THEIR max HP per second and move `slow` slower (0.35 = 35%). Where it lands it feeds a puddle: every `drop` s the puddle under that spot grows by `grow` px
  //   (starts `w`, up to `wmax`). He keeps `max` puddles, a new one removes the oldest; they stay until replaced. An enemy standing in one takes `dps` x THEIR max HP per second and the same slow. A jump over a puddle is safe.
  //   His own acid never hurts him. After the bile is spent he must let go of ATK, and `cd` s must pass before the next hold.
  hold: {desc:'HOLD ATK: he gags, then vomits acid right in front of him for as long as you hold (limited bile). Anything it splashes burns and is slowed, and it feeds a puddle in front of him that grows. Let go during the gag and nothing comes out.', name:'VILE OFFERING', kind:'vomit', after:.22, heave:.5, spew:2.4, rec:.4, cd:1.5, reach:50, ramp:.3, ang:.9, drop:.25, w:60, wmax:130, grow:14, max:3, sdps:.045, dps:.025, slow:.35},
  skills: [
    // I - MEAT HOOK: aim:true (drag the button). He whirls the hook on its chain for `wind` s, then lets go: it flies `speed` px/s up to `range` px, starting `bend` rad off the aim and CURVING in like a thrown chain.
    //     It TARGETS: an enemy inside the aim cone (`cone` rad either side of the aim) pulls the hook toward them, `turn` rad/s at the most (a fast dodge still beats it). The first enemy it touches takes damage and is hauled back
    //     along the chain's path next to him (`pull` px/s, then `endStun` s stunned so he can follow up). kbx/kby stay 0 (the haul is the knockback). A miss flies to max range and reels back. Hit while hooking = chain cut. cd = cooldown.
    {desc:'Drag to aim, release to throw. He whirls the hook, then it flies out on a curving chain and bends toward an enemy near your aim. The first enemy it touches is hauled right next to him, stunned for a moment so he can follow up. A miss flies to full range and reels back.', name:'MEAT HOOK', kind:'hook', aim:true, cd:10, time:.55, wind:.16, range:380, speed:1300, bend:.6, cone:.7, turn:9, pull:1100, r:12, dmg:.8, kbx:0, kby:0, endStun:.35, shake:.5, hitstop:.04},
    // II - PUTRID STENCH: a TOGGLE, no aim, no duration. Press = cloud ON (follows him), press again = OFF. Enemies inside `radius` px take `dps` x THEIR max HP per second and move `slow` slower (0.4 = 40%).
    //      He can move freely, but loses `selfDps` x HIS max HP per second while it is ON, and if that reaches 0 HP he dies. cd = cooldown that starts when he turns it OFF. cast = short cast pose (s).
    {desc:'Press to switch a rotting cloud on around him, press again to switch it off. Enemies inside take damage and are slowed. He can move freely, but the rot eats HIS health while it is on, and it can kill him. The cooldown starts when he turns it off.', name:'PUTRID STENCH', kind:'stench', toggle:true, aim:false, cd:8, cast:.45, radius:130, dps:.03, slow:.4, selfDps:.02}
  ],
  // ULTIMATE - SLAUGHTERHOUSE: only casts when the enemy is CLOSE (grab px). Too far = nothing happens and the cooldown is kept.
  // Animation: THREE chains whip out on curved paths and bite into the enemy (deploy s), go taut and drag them in front of him (pull s), then he chops and bites them for `duration` s while the chains rattle. The chains snap at the end and he heals `heal` x max HP.
  // hits = damage beats. p = when it lands (0..1 of the whole animation; matches the poses in art.js: slam .18, chops .32 / .40 / .475, hook tear .64, bites .72 / .83).
  // dmg = damage multiplier (same formula as the basic attack). hold = how far in front of him the enemy is held (px).
  ultimate: {desc:'Only works when the enemy is close. Three chains whip out, bite into them and haul them in, then he chops and bites for a few seconds while the chains rattle tight, and heals himself. Too far away = nothing happens and the cooldown is kept.', name:'SLAUGHTERHOUSE', kind:'slaughterhouse', aim:false, cd:55, grab:95, deploy:.3, pull:.34, hold:46, duration:3, heal:.30,
    hits:[
      {p:.18,  dmg:.5},                // hook yank / slam
      {p:.32,  dmg:.55}, {p:.40, dmg:.55}, {p:.475, dmg:.55},   // chop + chomp, chop + chomp, chop + chomp
      {p:.64,  dmg:.6},                // hook tear
      {p:.72,  dmg:.7}, {p:.83, dmg:.8, shake:2, hitstop:.08}   // the big bites
    ]}
});