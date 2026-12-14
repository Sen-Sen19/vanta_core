// ERRATA skills - The Glitch in the Matrix. Her weapon is the NULL EDGE: a blade of unstable data she tears out of the air (cyan / magenta, RGB-split, it sheds pixels). Every cut is a glitch and every glitch stacks LAG on the enemy (passive): 4 lag = the enemy BUFFERS (frozen for a moment).
// Kit: NULL EDGE COMBO (basic) + NULL SLASH (hold ATK) + SKIP FRAME (I) + ACCESS VIOLATION (II) + SYSTEM OVERRIDE (ultimate, she can MOVE during it) + LAG (passive, unchanged).
// All numbers are a FIRST PASS: tune them here. Engine code: arena.js, search "NULL SLASH" / "errHitFx" / "ERRATA REDESIGN v2". Looks: art.js (blade, trail, poses).
//
// BASIC - DAGGER COMBO (4 steps, plain melee boxes): 1 RIGHT-DAGGER HACK (huge diagonal), 2 LEFT-DAGGER BACKHAND (rising), 3 DOUBLE SLAM (both daggers, crossing X), 4 CROSS SKIP (she skips forward through the enemy and cuts a huge X, launches a little). All numbers are a first pass: tune reach / dmg / hitstop / shake / lunge per hit here. KNOCKBACK per hit: kbx = push away, kby = pop up (1 = the game's full default push); lower = enemies stay in reach for the next hit.
//   Every hit is DUPLICATED: `echo.delay` s later the same enemy is hit again for `echo.mult` x the damage (the game "repeats the frame" - it is drawn as a second, faint slash). Echoes also add half a lag stack. If the enemy has left her reach by then, the echo is lost.
//   `hitFx` = the juice of a landed hit (arena.js errHitFx): arcs = [[start deg, end deg, delay s]] of the RGB slash arc (0 deg = straight ahead, -90 = up, +90 = down), sz = size of everything, rot = angle of the scar left in the air, ring = shockwave radius.
//   hitstop / shake = how hard the hit feels (hit-stop in s, screen-shake multiplier). Step 3 is the heavy one.
// HELD KEY - NULL SLASH: hold ATK (`after` s; a tap is still the combo). She plants her feet, raises the blade and LOADS it (`charge` s). AIM IT IN ANY DIRECTION while it loads: drag the ATK button / push the stick, or hold W / S / A / D (nothing = straight ahead). A box turned to the aim shows where it will cut (reach r0 -> r1, half-height h0 -> h1 grow with the charge).
//   Let go = a wide crescent of data flies out and cuts EVERYTHING inside the box (it pierces): damage dmg0 -> dmg1, pushes them away and adds lag. A FULL charge cuts an X (bigger, harder, `lagFull` lag = nearly a guaranteed BUFFERING).
//   Jump over it or step out of the box to dodge. If you keep holding it cuts by itself `over` s after it is full. A hit while charging cancels it. cd = `cd` x (0.4 + 0.6 x charge).
// SKILL I - SKIP FRAME: drag to aim (a tap = straight ahead). She skips up to `range` px in that direction (any direction, stops before walls / the void) and cuts everything on the way (`dmg` + 1 lag). The frame she LEFT stays behind as a flickering ghost
//   and after `ghost.dur` s it REPLAYS: it yanks every enemy within `ghost.pullR` px of it up to `ghost.pull` px toward the ghost and hits them (`ghost.dmg` + lag). Skip away, then the replay drags them back into your trap, or use the skip to escape.
// SKILL II - ACCESS VIOLATION: drag to aim. A data packet flies in a line; the first enemy it hits is DENIED ACCESS: for `silence` s he cannot use skill I / II (he can still hit and use the held key and the ultimate) and takes `lagN` lag.
// PASSIVE - LAG: every landed hit puts lag on that enemy. At 4 stacks the enemy BUFFERS (cannot act, no knockback) for passive.stun s and the stacks reset. TUNE HERE: max, decay, stun.
Characters.skills('errata', {
  basic: {
    time: .36, cd: .30, reach: 64, root: false, noSlash: true,
    hitFrom: .26, hitTo: .08, dmg: .40,
    desc: 'Tap for the 4-hit DAGGER combo: she hacks with her right dagger, rips back with her left, slams both daggers down in an X, then skips through the enemy and cuts a huge X. Every hit is repeated a moment later as a faint echo slash. HOLD ATK for NULL SLASH: load the blade and cut a wide crescent of data in front of her.',
    combo: [
      {time: .38, cd: .26, reach: 76, hitFrom: .27, hitTo: .08, dmg: .50, lunge: 30, lungeP: .5, hitstop: .08, shake: 1.3, kbx: .4, kby: .2, noSlash: true, echo:{delay:.12, mult:.5},
        hitFx:{arcs:[[-145, 60, 0]], sz:1.6, rot:.7}},                                                                                                         // Hit 1: RIGHT dagger, huge diagonal HACK from high behind to low in front (+ echo)
      {time: .38, cd: .26, reach: 76, hitFrom: .27, hitTo: .08, dmg: .50, lunge: 30, lungeP: .5, hitstop: .08, shake: 1.3, kbx: .4, kby: .2, noSlash: true, echo:{delay:.12, mult:.5},
        hitFx:{arcs:[[150, -65, 0]], sz:1.6, rot:-.7}},                                                                                                        // Hit 2: LEFT dagger, brutal rising BACKHAND from behind up through the enemy (+ echo)
      {time: .50, cd: .38, reach: 82, hitFrom: .32, hitTo: .08, dmg: .75, lunge: 18, lungeP: .55, hitstop: .11, shake: 1.9, kbx: .55, kby: .3, noSlash: true, echo:{delay:.14, mult:.5},
        hitFx:{arcs:[[-140, 45, 0], [140, -45, .04]], sz:1.9, rot:.6, ring:55}},                                                                               // Hit 3: BOTH daggers raised, then slammed down in a crossing X
      {time: .66, cd: .62, reach: 92, hitFrom: .36, hitTo: .10, dmg: 1.00, lunge: 120, lungeP: .55, hitstop: .14, shake: 2.4, kbx: .9, kby: .55, noSlash: true, echo:{delay:.20, mult:.6}, lagN: 1.5,
        hitFx:{arcs:[[-135, 30, 0], [135, -30, .06]], sz:1.8, rot:.7, ring:90}}                                                                                // Hit 4 (finisher): CROSS SKIP, a long skip through the enemy that cuts a huge X
    ]
  },
  hold: {name:'NULL SLASH', kind:'nullslash', type:'Held key - charged data cut', after:.28, charge:.85, over:.5, minT:.12, r0:150, r1:340, h0:34, h1:62, dmg0:.55, dmg1:1.7, kbx:.7, kby:.4, stunx:1, lagN:.6, lagFull:2, cd:8, cancelCd:.7,
    desc:'HOLD ATK: she plants her feet and loads her Null Edge (about 1 second) while a box shows where it will cut. Aim it any way you like (up, down, diagonal, behind you). Let go and a wide crescent of data cuts everything inside the box: the fuller the charge, the longer, taller and harder it hits. A full charge cuts an X and piles on lag. Jump over it or step out of the box to dodge.'},
  passive: {name:'LAG', kind:'lag', max:4, decay:3.0, stun:.8, popTxt:'BUFFERING', cd:0,
    desc:'Every hit she lands puts lag on that enemy. At 4 lag the enemy BUFFERS: it freezes in place for a moment (no moving, no attacking) and the lag resets. Without new hits the lag drains slowly.'},
  skills: [
    {name:'SKIP FRAME', kind:'skipframe', aim:true, cd:12, time:.25, range:300, dmg:.7, kbx:.3, kby:.2, stunx:.5, shake:.8, hitstop:.04, lagN:1,
      ghost:{dur:.9, r:90, pullR:270, pull:230, dmg:.9, lagN:1}, type:'Aimed blink - leaves a replaying ghost',
      desc:'Drag to aim. She skips up to 300 px in that direction, cutting through enemies on the way. The frame she left behind stays as a flickering ghost and, a moment later, REPLAYS: it yanks enemies within a few hundred pixels back to the ghost and hits them with lag.'},
    {name:'ACCESS VIOLATION', kind:'accessviol', aim:true, cd:11, time:.4, speed:950, life:.75, r:9, dmg:.5, kbx:.1, kby:0, stunx:.4, shake:.4, hitstop:.03, silence:2.5, lagN:1.5, type:'Aimed packet - silences skills',
      desc:'Drag to aim. A data packet flies in a straight line. The first enemy it hits is DENIED ACCESS: for 2.5 seconds he cannot use his skills I and II, and he takes 1.5 lag.'}
  ],
  // ULTIMATE - SYSTEM OVERRIDE (Reality Manipulation / Battlefield Disruption): no aim, d.cast s of casting (rooted, a hit fizzles it: only failCd), then d.dur s of corrupted reality (she can WALK, JUMP and FIGHT the whole time, including while she casts):
  //   1. CONTROL CORRUPTION: every enemy's movement controls (left / right / jump / drop) and attack + skill inputs (ATK, I, II, III) are reassigned at random. The mapping stays fixed until it ends.
  //   2. FALSE PLATFORMS: exactly `real` floating platforms are moved to other positions; every other position (the old spots + `extra` new ones) holds a fake that looks identical. Only Errata's team
  //      can stand on a fake; an enemy falls through it and takes fallDmg x max HP when the fall ends (0 HP = a normal KO, a life). A survivor that fell out of the arena comes back on a real platform.
  //      The real ones go home when it ends. The main island is never touched.
  //   3. GLITCH DISPLACEMENT: every enemy teleports to a random real platform every glitchMin..glitchMax s, the gaps shrinking by up to glitchTighten (0.5 = half as long at the end).
  //   4. SHATTERED REALITY: the background becomes a collapsing mirror dimension (art in arena.js, drawMirrorWorld). TUNE HERE: dur, cd, real, extra, fallDmg, glitchMin, glitchMax, glitchTighten.
  ultimate: {name:'SYSTEM OVERRIDE', kind:'sysoverride', type:'Arena - Ultimate', aim:false, cd:60, failCd:25, cast:.9, dur:12, fade:.8, real:3, extra:3, fallDmg:.2, glitchMin:1.4, glitchMax:3.2, glitchTighten:.5,
    desc:'Errata tears reality apart for 12 seconds, and she can move freely the whole time (even while she casts it). Every enemy\'s controls are scrambled at random (movement, attack and skills) until it ends. The floating platforms are swapped for look-alikes: only 3 are real and they are moved somewhere else; the rest are illusions that only Errata\'s team can stand on, and an enemy that lands on one falls through and takes fall damage (and respawns if it survives). Enemies also glitch to random spots, more and more often, while the background collapses into a shattered mirror dimension. A hit while she casts it cancels it.'}
});