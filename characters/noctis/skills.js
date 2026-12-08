// NOCTIS skills - ninja with a crescent blood-sickle arm blade on each arm.
// COMBO (press ATK again to keep going), every hit is a different move so it never looks like the same hop repeated:
//   1 "\" chop from above   2 "/" rising cut   3 wide double sweep   4 X finisher (both blades chop down into an X, knocks up). No hops: he stays on the ground.
// HOLD ATK = FOCUS: he freezes in a coil (chargeP = the pose he freezes at, must match R in art.js). chargeMin/chargeMax = seconds held for 0% / 100% focus.
// RELEASE = SHADOW STEP: blink:true makes arena.js teleport him right behind the enemy and strike, harder the longer he focused (see endCharge / blink in arena.js).
// time = swing length, cd = wait before the next hit, hitFrom/hitTo = hit window (time left on the swing), C in art.js = 1 - hitFrom/time (keep it ~.58).
// root = feet planted while swinging. lunge/lungeP = step in / hop at that swing progress. hop = jump power in px/s (not used by Noctis any more; keep under ~450 if you add it back so the hit still lands). dmg = damage multiplier, kbx/kby = knockback multiplier.
// !! lungeP MUST stay well above chargeP (.3): if the lunge / hop fires before the focus freeze, he leaves the ground and the freeze (needs gr) never happens = HOLD ATK stops working. Keep lungeP >= chargeP + .15.
// noSlash = don't draw the game's default white slash arc (his blades are the slash). noShake / noHitstop = no screen shake / no freeze on hit (remove them if you want that heavier feel back).
Characters.skills('noctis', {
  basic: {time:.34, cd:.3, reach:34, root:true, blink:true, chargeP:.3, chargeMin:.15, chargeMax:.9, noShake:true, noHitstop:true, noSlash:true,
    hitFrom:.14, hitTo:.03, dmg:.6,
    combo: [
      {time:.34, cd:.3,  hitFrom:.14, hitTo:.03, reach:36, dmg:.6,  kbx:.3, kby:.2,  lunge:170, lungeP:.5},                                  // 1 "\" chop
      {time:.34, cd:.3,  hitFrom:.14, hitTo:.03, reach:36, dmg:.6,  kbx:.3, kby:.2,  lunge:170, lungeP:.5},                                  // 2 "/" rising cut
      {time:.38, cd:.34, hitFrom:.16, hitTo:.04, reach:38, dmg:.8,  kbx:.4, kby:.2,  lunge:190, lungeP:.5},                                  // 3 wide sweep
      {time:.5,  cd:.5,  hitFrom:.21, hitTo:.05, reach:40, dmg:1.3, kbx:.3, kby:1.1, lunge:150, lungeP:.45, stunx:1.4}                        // 4 X finisher (grounded), knocks up
    ]
  },
  // PASSIVE - False Existence: the first enemy hit on him (basic attack OR skill) lands on an illusion instead. He takes NO damage and the whole attack is negated (every hit of that one skill),
  //   the illusion shatters, he reappears at a random spot on a random platform, then it is on cooldown for `cd` s. Bleed / puddles / aura ticks are not hits. Code: falseExistence() in arena.js.
  passive: {name:'FALSE EXISTENCE', kind:'falseExistence', cd:10, desc:'The first enemy attack that hits him lands on an illusion instead. He takes no damage, the whole attack is negated, and he reappears at a random spot in the arena. Then it needs time to come back.'},
  // SKILL I - SHADOW HOOK: drag to aim (a tap = straight ahead). A hook flies `range` px along the aim and stops at the first enemy. Hit = the enemy is latched, he pulls himself in at `pull` px/s,
  //   passes THROUGH them (`through` px past their centre), turns and kicks (`kick` s, the hit lands at 45% of it): dmg + knockback back the way he came. Then he backflips (`flip` px/s sideways, `flipUp` px/s up)
  //   and lands away from them. A miss reels the hook back and nothing else happens. The enemy can be hit-cancelled only by something that stuns HIM (his skill is cut). cd = cooldown.
  skills: [
    {name:'SHADOW HOOK', kind:'shadowhook', aim:true, cd:8, range:360, speed:1800, r:10, pull:1500, through:40, kick:.34, flip:340, flipUp:520, dmg:1.6, kbx:1.3, kby:.35, stunx:1, shake:2.2, hitstop:.11,
     desc:'Drag to aim, release to throw. The hook leaves a glowing trail and bites in with a small freeze. If it connects he flies in, slices through the enemy, kicks them back with a hard aerial kick, then backflips away and lands at a safe distance. A miss just reels the hook back.'},
    // SKILL II - SHADOW REPLICATION: press = `count` shadows appear at random spots on the platforms. They stand still and cannot be hurt. While shadows are left the SAME button teleports him:
    //   drag toward a shadow (the one closest to the aim is picked, a tap = the one ahead), release = instant teleport. That shadow is used up, the rest stay (up to `life` s each).
    //   cd = cooldown, it starts when the last shadow is gone. cast = summon pose (s).
    {name:'SHADOW REPLICATION', kind:'replicate', aim:true, toggle:true, cd:14, count:3, life:30, cast:.4,
     desc:'Press to scatter 3 shadows across the arena (a dark ring spreads where each one rises). They stand still and cannot be hurt. Then drag toward a shadow and release to teleport to it instantly with a shock ring. Each shadow vanishes after use, unused ones stay. The cooldown starts when the last one is gone.'}
  ],
  // ULTIMATE - DEATH SENTENCE (the engine kind is still `onslaught`). No aim, needs an enemy within `range` px (else nothing happens and the cooldown is kept). It plays like an execution:
  //   SENTENCED: he appears BEHIND them (`appear` s), the enemy is locked (no move / attack / skills) and the screen goes dark around them -> shadows jump on his back (`gather` s) and CHAIN them (`chain` s)
  //   -> JUDGEMENT: he slashes nonstop for `frenzy` s, one slash every `tick` s (`tickDmg` each, no knockback)
  //   -> GUILTY: for `windup` s everything stops: he raises both blades and a guillotine rises over the enemy (a freeze + shake when the verdict is read)
  //   -> the blade drops: the finishing slash (`finishDmg`), white flash + a red slash across the screen, chains shatter, knockback. -> `recover` s.
  //   executeBelow = if the enemy has this share of max HP or less (.25 = 25%) when the blade falls, the blow is LETHAL (set 0 to turn the execute off).
  //   radius = how far the shadows stand from the target (px). cloneA = how see-through the shadows are (1 = solid). sayStart / sayVerdict / sayEnd / sayExecute = the words that pop up.
  ultimate: {name:'DEATH SENTENCE', kind:'onslaught', aim:false, cd:60, range:300, radius:90, copies:5, cloneA:.55, appear:.25, gather:.45, chain:.3, frenzy:1.5, tick:.09, windup:.9, recover:.45, tickDmg:.15, finishDmg:2.4, kbx:1.4, kby:1, stunx:1.6, shake:4, hitstop:.2, executeBelow:.25,
    sayStart:'SENTENCED', sayVerdict:'GUILTY', sayEnd:'VERDICT', sayExecute:'EXECUTED',
    desc:'Only works when the enemy is in range. He appears behind them and the screen goes dark. His shadows chain the enemy down and he slashes nonstop. Then everything stops: the verdict is read and a guillotine rises over the enemy. The blade drops with a huge finishing slash. If the enemy is under 25% HP when it falls, it is an instant execution.'}
});