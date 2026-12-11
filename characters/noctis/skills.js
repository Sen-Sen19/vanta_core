// NOCTIS skills - ASSASSIN. He never trades blows: he picks his angle, hits from BEHIND or out of the dark, and is gone before the answer.
// CORE RULES (all in arena.js, tuned here):
//   BACKSTAB  passive.backstab.back   = a hit that lands from behind the target does +35% damage.
//   VEIL      passive.backstab.ambush = while he is veiled (stealth: he is drawn almost invisible, faint to his own side) his next hit is an AMBUSH, +60% damage, and the veil ends. Taking a hit also ends it.
//             The veil comes from Shadow Hook (vanishing + after the backflip) and Shadow Double (while the double stands, and after a swap). Backstab + ambush stack.
// COMBO (press ATK again to keep going), fast cuts, every hit a different move:
//   1 "\" chop from above   2 "/" rising cut   3 wide double sweep   4 X finisher (both blades cross, a small pop-up so he can keep going). No hops: he stays on the ground.
// HOLD ATK = FOCUS: he freezes in a coil (chargeP = the pose he freezes at, must match R in art.js). chargeMin/chargeMax = seconds held for 0% / 100% focus.
// RELEASE = SHADOW STEP: blink:true makes arena.js teleport him right behind the enemy and strike, harder the longer he focused (see endCharge / blink in arena.js). Landing behind them = a backstab.
// time = swing length, cd = wait before the next hit, hitFrom/hitTo = hit window (time left on the swing), C in art.js = 1 - hitFrom/time (keep it ~.58, so hitFrom/time ~ .42).
// root = feet planted while swinging. lunge/lungeP = step in at that swing progress. dmg = damage multiplier, kbx/kby = knockback multiplier.
// !! lungeP MUST stay well above chargeP (.3): if the lunge fires before the focus freeze, he leaves the ground and the freeze (needs gr) never happens = HOLD ATK stops working. Keep lungeP >= chargeP + .15.
// noSlash = don't draw the game's default white slash arc (his blades are the slash). noShake / noHitstop = no screen shake / no freeze on hit.
Characters.skills('noctis', {
  basic: {time:.27, cd:.24, reach:34, root:true, blink:true, chargeP:.3, chargeMin:.15, chargeMax:.9, noShake:true, noHitstop:true, noSlash:true,
    hitFrom:.112, hitTo:.024, dmg:.52,
    combo: [
      {time:.27, cd:.24, hitFrom:.112, hitTo:.024, reach:36, dmg:.52, kbx:.3, kby:.2,  lunge:170, lungeP:.5},                                 // 1 "\" chop
      {time:.27, cd:.24, hitFrom:.112, hitTo:.024, reach:36, dmg:.52, kbx:.3, kby:.2,  lunge:170, lungeP:.5},                                 // 2 "/" rising cut
      {time:.30, cd:.27, hitFrom:.126, hitTo:.03,  reach:38, dmg:.68, kbx:.4, kby:.2,  lunge:190, lungeP:.5},                                 // 3 wide sweep
      {time:.40, cd:.40, hitFrom:.168, hitTo:.04,  reach:40, dmg:1.1, kbx:.4, kby:.55, lunge:150, lungeP:.45, stunx:1.2}                      // 4 X finisher (grounded), pops them up a little
    ]
  },
  // PASSIVE - False Existence: the first enemy hit on him (basic attack OR skill) lands on an illusion instead. He takes NO damage and the whole attack is negated (every hit of that one skill),
  //   the illusion shatters, he reappears at a random spot on a random platform, then it is on cooldown for `cd` s. Bleed / puddles / aura ticks are not hits. Code: falseExistence() in arena.js.
  //   backstab = {back, ambush}: the assassin rules above (backstabMult() in arena.js).
  passive: {name:'FALSE EXISTENCE', kind:'falseExistence', cd:10, backstab:{back:.35, ambush:.6},
    desc:'The first enemy attack that hits him lands on an illusion instead: no damage, the whole attack is negated, and he reappears at a random spot in the arena. Then it needs time to come back. He also hits harder from the dark: +35% damage from behind, and a hit out of the veil (stealth) is an ambush for +60%.'},
  // SKILL I - SHADOW HOOK: drag to aim (a tap = straight ahead). A hook flies `range` px along the aim and stops at the first enemy. Hit = the enemy is held, he VANISHES into shadow (`vanish` s),
  //   steps out BEHIND them and drives a blade into their back (`stab` s, the hit lands at 45% of it): dmg + a guaranteed backstab + ambush (he is veiled), small knockback (kbx/kby).
  //   Then he backflips away (`flip` px/s sideways, `flipUp` px/s up) and is veiled for `veil` s, so his next hit is an ambush too. A miss reels the hook back and nothing else happens. cd = cooldown.
  skills: [
    {name:'SHADOW HOOK', kind:'shadowhook', aim:true, cd:9, range:360, speed:1800, r:10, vanish:.16, stab:.26, flip:340, flipUp:520, veil:1.4, dmg:.9, kbx:.5, kby:.25, stunx:1, shake:1.6, hitstop:.09,
     desc:'Drag to aim, release to throw. If the hook bites, he dissolves into shadow, steps out behind the enemy and stabs them in the back (a backstab out of the dark, so a huge hit), then backflips away and stays veiled for a moment. A miss just reels the hook back.'},
    // SKILL II - SHADOW REPLICATION: press = `count` shadows rise at random spots around the arena (a random platform, never inside the enemy) and he turns veiled for a moment. They stand for `life` s (cannot be hurt).
    //   Press again (or drag to aim at one) = he teleports INSTANTLY to the shadow closest to the aim, leaving a puff behind, and is veiled `swapVeil` s so his next hit is an ambush. Each use spends that shadow.
    //   The cooldown (cd) starts when the last one is gone. cast = cast pose (s).
    {name:'SHADOW REPLICATION', kind:'replicate', aim:true, toggle:true, cd:14, count:3, life:30, cast:.4, veil:1.2, swapVeil:1.0,
     desc:'Three shadows rise at random spots around the arena. Press again (or aim at one) to teleport to it instantly, then he stays veiled for a moment: his next hit is an ambush. The cooldown starts when the last shadow is gone.'}
  ],
  // ULTIMATE - SHADOW KILL (the engine kind is still `onslaught`). No aim, needs an enemy within `range` px (else nothing happens and the cooldown is kept).
  //   He appears BEHIND them and the enemy is locked (no move / attack / skills), the screen goes dark. `copies` shadows jump onto his back (`gather` s), leap to a ring (`radius` px) around the target and CHAIN it up (`chain` s).
  //   FLURRY (Hayabusa / Juggernaut style): for `frenzy` s he slashes without stopping, hopping around the target every `tick` s (two crossing cuts a beat, `tickDmg` each, no knockback) while the shadows hold the chains.
  //   Then `windup` s: he steps behind them and raises both blades, a red kill mark tightens. Then the FINISHING CUT: the chains shatter, `finishDmg` as a backstab, x (1 + `missing` x their missing HP share), knockback, white flash, screen-wide slash. -> `recover` s.
  //   cloneA = how see-through the chain shadows are (1 = solid). sayStart / sayVerdict / sayEnd = the words that pop up.
  ultimate: {name:'SHADOW KILL', kind:'onslaught', aim:false, cd:60, range:300, radius:90, copies:5, cloneA:.6, appear:.25, gather:.45, chain:.3, frenzy:1.8, tick:.07, windup:.7, recover:.45, tickDmg:.1, finishDmg:2.1, missing:.4, kbx:1.4, kby:1, stunx:1.6, shake:4, hitstop:.2,
    sayStart:'BOUND', sayVerdict:'SHADOW KILL', sayEnd:'FINISHED',
    desc:'Only works when the enemy is in range. He appears behind them, the screen goes dark and his shadows leap out and chain them in place. He slashes without stopping, blinking around them faster than the eye can follow, then raises both blades for one finishing cut that shatters the chains. The lower their HP, the harder it hits.'}
});
