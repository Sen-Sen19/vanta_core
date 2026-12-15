// BEAR#012123 skills - PHASE 5: 5-hit basic combo + PASSIVE Bouncy Bear + HELD KEY Belly Stomp + SKILL I Goo Punch + SKILL II Red Quad.
// COMBO: 1 LEFT punch -> 2 RIGHT punch -> 3 LEFT punch -> 4 RIGHT punch (a little harder) -> 5 DIVE (leaps forward and dives head first, launches the foe).
// Same rules as every other combo character: press ATK again in time to chain (a short pause resets it to hit 1). Knockback is the shared KB in arena.js, kbx / kby only scale it.
// REACH matches the big fist: the hit box starts at the body edge and `reach` ends about where the swollen fist ends (art.js FIST_R). Raise reach AND FIST_R together if you want longer punches.
// TUNE HERE: dmg, reach, time / cd (speed), lunge (small step in), hop + lunge on the dive.
Characters.skills('bear', {
  basic: {
    time: .28, cd: .24, reach: 14, root: true, noSlash: true, noShake: true,
    hitFrom: .15, hitTo: .04, dmg: .6,
    combo: [
      {time: .28, cd: .24, hitFrom: .15, hitTo: .04, reach: 14, dmg: .60, kbx: .25, kby: .15, lunge: 150, lungeP: .38, hitstop: .03},   // 1 left punch
      {time: .28, cd: .24, hitFrom: .15, hitTo: .04, reach: 14, dmg: .60, kbx: .25, kby: .15, lunge: 150, lungeP: .38, hitstop: .03},   // 2 right punch
      {time: .30, cd: .26, hitFrom: .16, hitTo: .04, reach: 15, dmg: .70, kbx: .30, kby: .18, lunge: 170, lungeP: .38, hitstop: .04},   // 3 left punch
      {time: .30, cd: .26, hitFrom: .16, hitTo: .04, reach: 16, dmg: .75, kbx: .35, kby: .20, lunge: 180, lungeP: .38, hitstop: .05},   // 4 right punch
      {time: .52, cd: .50, hitFrom: .27, hitTo: .02, reach: 20, dmg: 1.4, kbx: .70, kby: 1.0, lunge: 300, lungeP: .26, hop: 360, stunx: 1.4, hitstop: .10, noShake: false}   // 5 dive
    ]
  },

  // SKILL I GOO PUNCH (kind 'goo', code in arena.js SKILLS.goo / gooTransfer / gooTick): press = instant 50 / 50 roll, GREEN or PURPLE goo coats Bear (a goo-coloured border around his body).
  //   NO cooldown on the cast (toggle:true). The goo stays on him until a basic punch really LANDS (missing keeps it): it moves onto the enemy (same border on them) and only then the cooldown `cd` starts.
  //   GREEN = slow: the enemy moves `slow` (0.4 = 40%) slower for `slowDur` s.   PURPLE = damage over time: `dps` x their max HP per second for `dotDur` s (a barrier soaks it first).
  skills: [
    {name: 'GOO PUNCH', kind: 'goo', toggle: true, aim: false, cd: 8, failTxt: 'ALREADY COATED',
      slow: .40, slowDur: 3.5, dps: .025, dotDur: 4,
      desc: 'Bear coats himself in green or purple goo (50 / 50). The goo stays on him until a punch connects, then it jumps onto the enemy. Green goo slows them down, purple goo burns them over time. Missing keeps the goo, and the cooldown only starts once it has been passed on.'},

    // SKILL II RED QUAD (kind 'atv', code in arena.js SKILLS.atv / atvStep): drives straight the way he faces. Stops at walls / the arena edge; a stun or freeze knocks him off.
    //   TUNE HERE: cd, dur (ride time), speed (distance = about speed x dur), dmg, kbx / kby (push), stunx.
    {name: 'RED QUAD', kind: 'atv', aim: false, cd: 10, dur: 1.2, speed: 430, dmg: 1.0, kbx: 1.5, kby: .5, stunx: 1.0, shake: 1, hitstop: .05,
      desc: 'Bear hops on his red quad bike and drives straight ahead, left or right depending on where he faces. Enemies in the way are run over and knocked away. Press jump to bail out early.'}
  ],

  // PASSIVE TARP BOUNCE (kind 'bouncy', code in arena.js bearTarp): falling onto an enemy = he bounces off them like a tarpaulin. During a Belly Stomp he bounces much higher.
  //   TUNE HERE: bounce / bounceMax (normal), stompBounce / stompMax (after a stomp), bouncePx (extra per px fallen), dmg + dmgPx (damage), stunx / stompStun.
  passive: {name: 'TARP BOUNCE', kind: 'bouncy', bounce: 720, bounceMax: 900, stompBounce: 1150, stompMax: 1450, bouncePx: .5, dmg: .35, dmgPx: .0015, stunx: .6, stompStun: 1.3,
    desc: 'Fall onto an enemy and Bear bounces off them like a tarpaulin, hurting them. Belly Stomp onto an enemy and he bounces much higher and hits harder. The higher the fall, the bigger the bounce.'},

  // HELD KEY BELLY STOMP (kind 'stomp', code in arena.js stompStep): press ATK while jumping / falling = he flips belly-down and dives at once (no cast, no charge). Basic punches are ground-only, so ATK in the air is this.
  //   The dive speeds up from startVy by acc (px/s per s) up to vmax; steer = how much of his walking speed he keeps for steering. Enemies he touches on the way down are hit once (hitDmg / hitKbx / hitKby).
  //   Landing = shockwave with the SAME scaling as the passive (dmg + dmgPx x fall, r + rPx x fall ...), bigger numbers, then a bounce. No cooldown and no lock: any press in the air dives again, also right after a bounce.
  //   It does not start with no platform under him (he would only fall out of the arena).
  hold: {name: 'BELLY STOMP', kind: 'stomp', type: 'Held key - air dive (press ATK in the air)',
    startVy: 700, acc: 4200, vmax: 2600, steer: .35,
    hitDmg: .5, hitKbx: .3, hitKby: .1,
    dmg: .20, dmgPx: .0042, r: 55, rPx: .34, kbx: .35, kbxPx: .0030, kby: .35, kbyPx: .0024, stunx: 1.3,
    bounce: 380, bouncePx: .35, bounceMax: 680,
    desc: 'Press the attack button while jumping or falling: Bear turns belly-down and dives straight down, faster and faster. Enemies he hits on the way down take damage, and the landing sends out a 360 degree shockwave that grows with the fall. He bounces up afterwards. No cooldown: you can stomp again any time he is in the air.'},

  // ULTIMATE GIANT SHICKA (kind 'giantshicka', code in arena.js giantShickaCast / gsrStep / gsrEnd, drawing in art.js drawGiantRide):
  //   RIDE MODE. Shicka grows into a giant, see-through (low opacity) body and Bear sits on top of his head. For `dur` seconds YOU CONTROL GIANT SHICKA:
  //     JOYSTICK = walk (slow, `speed` x Bear's walk).     ATK = SPIN: arms spread wide (naka dipa), he spins on the spot. Spam ATK (or hold it) = non-stop spinning.
  //     JUMP     = one big HOP in the direction he is facing (hopVx forward, hopVy up). Can be done mid-spin. Press DOWN to drop through a thin platform.
  //   The spin hits every enemy in reach once per spin (damage + knockback away from Shicka). Hits do not knock the giant back or stun him (armor), and he takes `dr` less damage.
  //   A freeze or a grab ends the ride early. Skills I / II and the held key are off while riding.
  //   TUNE HERE: dur (ride time), summon (grow-in time), speed, hopVy / hopVx, hopCd, spinTime / spinCd (spin speed), reach (arm span each side, px), dmg / kbx / kby / stunx (spin hit), w / h (giant hitbox), dr, cd.
  ultimate: {name: 'GIANT SHICKA', kind: 'giantshicka', cd: 36,
    summon: .8, dur: 10, speed: .8, hopVy: 780, hopVx: 340, hopCd: .1,
    spinTime: .5, spinCd: .04, reach: 122, dmg: .55, kbx: 1.15, kby: .75, stunx: 1.1, shake: 1.2, hitstop: .04,
    w: 66, h: 120, dr: .3,
    desc: 'Bear calls Giant Shicka, a huge ghostly version of his bird. Shicka grows under him and Bear rides on his head, and you control the giant for 10 seconds. ATK makes Shicka spread his arms wide and spin: spam it to keep spinning. Everything the arms touch takes damage and is knocked away. JUMP makes Shicka hop forward in the direction he is facing. The giant cannot be knocked back or stunned and takes less damage, but a freeze or grab ends the ride.'}
});
