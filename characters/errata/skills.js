// ERRATA skills - The Glitch in the Matrix (REWORK).
// She is a human who got caught in a rendering error: she lags, rewinds, stutters and duplicates. Everything she does is a glitch used as a weapon.
// Kit: melee glitch combo (basic) + PACKET BURST (hold ATK) + REWIND (I) + CORRUPTED SECTOR (II) + SYSTEM OVERRIDE (ultimate, unchanged) + LAG (passive).
// All numbers are a FIRST PASS and not final: tune them here. (Engine code: arena.js, search "ERRATA REWORK".)
//
// BASIC - FRAME SKIP COMBO (4 steps, plain melee boxes): jab, cross, low sweep, then FRAME SKIP: she skips a few frames forward (lunge) and drives a palm strike through the enemy.
// HELD KEY - PACKET BURST: hold ATK (hold.after s; a tap is still the combo) = she plants her feet and streams small data packets along the aim until you let go, hold.max s pass, or she is hit.
//   Drag the ATK button / push the stick to aim (keys: W S tilt). Each packet is its own projectile: small damage, a short slow, and a part of a LAG stack. It interrupts what the enemy is doing, so it is a suppression tool, not a damage race.
//   TUNE HERE: after, warm, tick (s between packets; enemies are immune for .15 s after any hit, so under .15 gives nothing), max, cd, shot.dmg, shot.life x shot.speed = range.
// PASSIVE - LAG: every landed hit puts lag on that enemy. At 4 stacks the enemy BUFFERS (cannot act, no knockback) for passive.stun s and the stacks reset. TUNE HERE: max, decay, stun.
// SKILL I - REWIND: no aim. She marks her spot; after dur s reality rewinds: she is snapped back to the mark, takes back part of the HP she lost in between and the snap bursts around the mark.
// SKILL II - CORRUPTED SECTOR: drag to aim. A patch of corrupted floor: enemies in it are slowed and take a small hit every tick that also adds lag.
Characters.skills('errata', {
  basic: {
    time: .42, cd: .34, reach: 62, root: false,
    hitFrom: .30, hitTo: .08, dmg: .60,
    desc: 'Tap for the 4-step FRAME SKIP combo: jab, cross, low sweep, then she skips forward through the enemy with a palm strike. HOLD ATK for PACKET BURST: she plants her feet and streams small data packets along your aim (drag the ATK button / stick). Each packet slows a little, interrupts and adds lag.',
    combo: [
      {time: .38, cd: .30, reach: 58, hitFrom: .28, hitTo: .08, dmg: .55, lunge:  0, hitstop: .04},   // Step 1: LEFT jab
      {time: .40, cd: .32, reach: 60, hitFrom: .30, hitTo: .08, dmg: .60, lunge:  0, hitstop: .04},   // Step 2: RIGHT cross
      {time: .46, cd: .38, reach: 64, hitFrom: .32, hitTo: .08, dmg: .70, lunge: 18, lungeP: .55, hitstop: .05},   // Step 3: low sweep kick
      {time: .72, cd: .70, reach: 78, hitFrom: .40, hitTo: .10, dmg: 1.45, lunge: 95, lungeP: .55, hitstop: .11}   // Step 4: FRAME SKIP palm strike (long skip forward)
    ]
  },
  hold: {name:'PACKET BURST', kind:'packet', type:'Held key - packet stream', after:.28, warm:.18, tick:.15, max:2.2, cd:7, cancelCd:.8, spread:.035,
    shot:{r:7, speed:1100, life:.40, dmg:.15, kbx:.10, kby:0, stunx:.05, slowAmt:.20, slowDur:.45, lagN:.34},
    desc:'HOLD ATK (after a short moment) and she plants her feet and streams small data packets along your aim until you let go (2.2 s at most) or she is hit. Drag the ATK button or push the stick to aim. Each packet is small, slows a little, interrupts the enemy and adds part of a lag stack.'},
  passive: {name:'LAG', kind:'lag', max:4, decay:3.0, stun:.8, popTxt:'BUFFERING', cd:0,
    desc:'Every hit she lands puts lag on that enemy. At 4 lag the enemy BUFFERS: it freezes in place for a moment (no moving, no attacking) and the lag resets. Without new hits the lag drains slowly.'},
  skills: [
    {name:'REWIND', kind:'rewind', aim:false, cd:14, cast:.35, dur:2.2, heal:.6, healCap:.25, radius:78, dmg:1.1, kbx:.55, kby:.55, stunx:1, shake:1.6, hitstop:.06, popTxt:'REWIND',
      desc:'She marks the spot she stands on. After 2.2 seconds reality rewinds: she is snapped back to the mark, takes back 60% of the HP she lost in between (at most 25% of her max HP) and the snap bursts around the mark, hurting and shoving enemies away. Great for escaping a bad trade.'},
    {name:'CORRUPTED SECTOR', kind:'corruptedsector', aim:true, cd:15, cast:.45, range:340, radius:120, height:80, form:.4, duration:5, tick:.6, dmg:.12, slowAmt:.35, lagN:.5,
      desc:'Drag to aim. A patch of corrupted floor forms at the spot for 5 seconds. Enemies standing in it are slowed by 35% and take a small interrupting hit every 0.6 seconds that also adds lag.'}
  ],
  // ULTIMATE - SYSTEM OVERRIDE (Reality Manipulation / Battlefield Disruption): no aim, d.cast s of casting (rooted, a hit fizzles it: only failCd), then d.dur s of corrupted reality:
  //   1. CONTROL CORRUPTION: every enemy's movement controls (left / right / jump / drop) and attack + skill inputs (ATK, I, II, III) are reassigned at random. The mapping stays fixed until it ends.
  //   2. FALSE PLATFORMS: exactly `real` floating platforms are moved to other positions; every other position (the old spots + `extra` new ones) holds a fake that looks identical. Only Errata's team
  //      can stand on a fake; an enemy falls through it and takes fallDmg x max HP when the fall ends (0 HP = a normal KO, a life). A survivor that fell out of the arena comes back on a real platform.
  //      The real ones go home when it ends. The main island is never touched.
  //   3. GLITCH DISPLACEMENT: every enemy teleports to a random real platform every glitchMin..glitchMax s, the gaps shrinking by up to glitchTighten (0.5 = half as long at the end).
  //   4. SHATTERED REALITY: the background becomes a collapsing mirror dimension (art in arena.js, drawMirrorWorld). TUNE HERE: dur, cd, real, extra, fallDmg, glitchMin, glitchMax, glitchTighten.
  ultimate: {name:'SYSTEM OVERRIDE', kind:'sysoverride', type:'Arena - Ultimate', aim:false, cd:60, failCd:25, cast:.9, dur:12, fade:.8, real:3, extra:3, fallDmg:.2, glitchMin:1.4, glitchMax:3.2, glitchTighten:.5,
    desc:'Errata tears reality apart for 12 seconds. Every enemy\'s controls are scrambled at random (movement, attack and skills) until it ends. The floating platforms are swapped for look-alikes: only 3 are real and they are moved somewhere else; the rest are illusions that only Errata\'s team can stand on, and an enemy that lands on one falls through and takes fall damage (and respawns if it survives). Enemies also glitch to random spots, more and more often, while the background collapses into a shattered mirror dimension. A hit while she casts it cancels it.'}
});