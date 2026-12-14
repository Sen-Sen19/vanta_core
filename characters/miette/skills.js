// MIETTE skills. Basic combo = 3 brush hits: OVERHEAD CHOP, DAB (long poke), UPWARD FLING (splash). Press attack again to keep it going.
// Timings match art.js: CONTACT = [.5, .46, .56], chargeP = CHARGE_P = [.4, .4, .42]. Hit opens at p = 1 - hitFrom/time.
// HOLD ATK = PAINT BOMB (charge, release, puddles that slow then trap; the old charge circle is gone, so the combo has no chargeP any more): see `hold:` below.
// PASSIVE: PRIMARY COLORS (see `passive:` below).
// TUNE HERE: dmg is the main balance knob, reach = hit box length (px), kbx/kby = knockback side / up.
Characters.skills('miette', {
  basic: {time:.5, cd:.42, reach:46, root:true, hitFrom:.25, hitTo:.08, dmg:.9, noSlash:true,
    combo: [
      {time:.50, cd:.42, hitFrom:.25, hitTo:.08, reach:46, dmg:.9,  kbx:.4, kby:.2, lunge:90,  lungeP:.42, shake:1,   hitstop:.06},   // 1 overhead chop
      {time:.44, cd:.40, hitFrom:.26, hitTo:.08, reach:52, dmg:.8,  kbx:.3, kby:.1, lunge:70,  lungeP:.38, shake:.8,  hitstop:.05},   // 2 dab / poke (longest reach)
      {time:.66, cd:.60, hitFrom:.30, hitTo:.10, reach:44, dmg:1.5, kbx:.5, kby:.9, lunge:110, lungeP:.46, shake:1.6, hitstop:.10}    // 3 upward fling (launches up)
    ]
  },
  // PASSIVE - PRIMARY COLORS: every `rotate` s her brush picks RED, BLUE or YELLOW (random, never the same color twice in a row). The next landed hit uses the color up (misses / blocks / dodges keep it)
  //   and paints that enemy: RED = burning paint (`dps` x THEIR max HP per second for `dur` s), BLUE = sticky paint (`slow` = movement slowed for `dur` s), YELLOW = weakening paint (`armor` = fraction of
  //   their armor removed for `dur` s). One attack = one color (enemies hit by the same attack share it). `skills:false` = only basic hits use the color. A new coat replaces the old one.
  //   FLOOR PAINT STAYS: every splash that lands on a platform stays until the match ends, and it MIXES with the paint already there (arena.js pcLand): RED + YELLOW = ORANGE, BLUE + YELLOW = GREEN, RED + BLUE = PURPLE.
//   The mixing is a color lesson only (the paint just changes color, no text pops up); it never changes damage or slows.
//   TUNE HERE: rotate, skills, red {dur, dps}, blue {dur, slow}, yellow {dur, armor}.
  passive: {name:'PRIMARY COLORS', kind:'primary', rotate:10, skills:true, cd:0,
    red:{dur:2, dps:.04}, blue:{dur:3, slow:.35}, yellow:{dur:4, armor:.2},
    desc:'Every 10 seconds her brush picks a new color: RED, BLUE or YELLOW (never the same twice in a row). Her next successful hit uses it up and splashes the enemy. RED burns them for 2 seconds, BLUE slows them for 3 seconds, YELLOW lowers their armor by 20% for 4 seconds. Misses keep the color. Colors mix like real paint: when a splash lands on the floor next to another color it blends into a new one (RED + YELLOW = ORANGE, BLUE + YELLOW = GREEN, RED + BLUE = PURPLE).'},
  // HELD KEY - PAINT BOMB: HOLD ATK for `after` s (a quicker tap is still the normal combo). She plants her feet (no walking) and CHARGES for up to `charge` s: paint gathers around the brush and a ring around her fills up (the longer, the bigger the blast).
  //   LET GO = she slams the brush down: at `at` (0..1 of the `slam` time) the bomb goes off. Enemies inside the radius (rMin..rMax by charge) take a small hit (dmgMin..dmgMax) + knockback (kbx / kby),
  //   and nMin..nMax puddles of paint (ALWAYS a mix of red, blue and yellow, whatever her passive color is) land on the platforms around her. Letting go in the first `minT` s does nothing.
  //   PUDDLE: WET for `wet` s (an enemy standing in it is slowed by `slow` and gets sticky strands, but can walk out), `dry` s of drying (still wet), then HARDENED until `life` s after it was thrown:
  //   an enemy that steps in is IMMOBILIZED for `trap` s (stone-like paint on his feet, cracks, it shatters at the end). Only once per enemy per puddle, and for `grace` s after the shell shatters he cannot be trapped again.
  //   A hit / freeze / grab on her while she charges cancels the bomb (no cooldown). The cooldown `cd` starts when the bomb goes off. `land` = flight time of the paint blobs.
  //   TUNE HERE: after, charge, minT, minK (smallest bomb = share of the full size), cd, rMin, rMax, nMin, nMax, dmgMin, dmgMax, wet, dry, life, slow, trap, grace.
  hold: {name:'PAINT BOMB', kind:'paintbomb', after:.2, charge:1.5, minT:.25, minK:.35, cd:8, slam:.5, at:.4, rMin:130, rMax:250, nMin:5, nMax:10, dmgMin:.4, dmgMax:.9, kbx:.45, kby:.35, shake:1.4, hitstop:.07,
    land:.32, wet:5, dry:.5, life:10, slow:.5, trap:3, grace:1.5, type:'Held key - Charge + paint puddles',
    desc:'HOLD ATK: she stays in place and charges her brush with paint (up to 1.5 seconds: the longer, the bigger). Let go and she slams it down: a paint explosion hurts nearby enemies a little and splatters red, blue and yellow puddles around her. Wet puddles (5 seconds) only slow you down, so walk out of them! Then they dry and harden: step in a hardened puddle and your feet are stuck for 3 seconds.'},
  // SKILL I - PAINT SPLASH (ranged): drag to aim (tap = straight ahead). She winds the brush back, then FLINGS it: a fat glob of paint (`speed` px/s, arcs with `grav`, `lift` = a small upward kick) and `spray` little drops
  //   fan out. The glob bursts on the first enemy / platform it touches or after `range` px: every enemy within `radius` px of the burst takes damage + knockback (+ her PRIMARY COLOR, like any skill hit).
  //   The mess is the point: every burst throws droplets all over the arena and the paint STAYS on the floors until the match ends (no hit needed).
  //   TUNE HERE: cd, time, at (when the glob leaves, 0..1 of the move), range, speed, grav, lift, r (glob size), radius (burst), dmg, kbx, kby, spray (small drops).
  skills: [
    {name:'PAINT SPLASH', kind:'paintsplash', aim:true, cd:7, time:.42, at:.45, range:430, speed:640, grav:560, lift:150, r:10, radius:66, dmg:1.1, kbx:.5, kby:.3, spray:10, shake:.9, hitstop:.05, type:'Aimed - Paint glob + permanent splatter',
      desc:'Drag to aim, release to fling. She swings her giant brush and a big glob of paint flies out in an arc with a spray of little drops. It bursts where it lands: enemies near the burst take damage and get pushed back. The paint splatters across the floors and STAYS there until the match is over, so the longer she fights, the messier the arena gets.'},
    // SKILL II - CAFFEINE RUSH: no aim. She goes on a caffeine kick: for `duration` s she RUNS (`speed` px/s) and she never stops. You STEER her (left / right turns her, JUMP works),
    //   but her giant brush is out of control: every `swingMin`..`swingMax` s it flails by itself, picking a RANDOM swing (chop, dab, upward fling, or a backhand behind her). In the middle of each swing the brush hits
    //   everything within `radius` px of its tip: damage (`dmg` x a random 0.6 - 1.4), a RANDOM knockback (`kbx` / `kby` x a random amount, sometimes sideways, sometimes up, sometimes back at her), and a paint splash that
    //   stays on the floors (random color). The same enemy cannot be hit again for `hitCd` s. A hit that stuns her, or a grab / freeze, ends the rush early. The cooldown starts when the rush ends.
    //   TUNE HERE: cd, duration, speed, swingMin / swingMax (time of one swing), gapMin / gapMax (pause between swings), radius, dmg, kbx, kby, hitCd.
    {name:'CAFFEINE RUSH', kind:'caffeine', aim:false, cd:13, duration:4.2, speed:400, swingMin:.26, swingMax:.42, gapMin:.02, gapMax:.14, radius:78, dmg:.7, kbx:.5, kby:.35, hitCd:.3, shake:.8, hitstop:.045, type:'Self - Run + random brush swings',
      desc:'She downs a triple espresso and runs flat out for 4 seconds. You only steer (left / right) and jump. Her giant brush swings wildly by itself in random directions: every swing hurts, knocks enemies somewhere unpredictable and splatters paint everywhere. Hitting her stops the rush.'}
  ],
  // ULTIMATE - MASTERPIECE: no aim. She hops up (`jump` s), hovers and paints a CHILD'S DRAWING standing up behind the arena (`paint` s: sun, mountains, grass, a tree, a house), then the whole picture EXPLODES in paint
  //   (circle `radius` px around it): heavy damage + big knockback AWAY from the middle + `stacks` Paint Stacks at once on every enemy it really hits (5 = Sticky Situation fully on), and paint splats stay on all the floors.
  //   Then she drops back down (`land` s). ANY hit on her before the explosion cancels it (cooldown becomes `failCd` s instead of `cd`). She needs floor under her to cast it.
  //   TUNE HERE (not final, balance later): cd, failCd, paint (casting time = drawing time), radius, dmg, kbx, kby, rise (how high she floats), jump, land, fade.
  ultimate: {name:'MASTERPIECE', kind:'masterpiece', aim:false, cd:45, failCd:15, jump:.35, paint:2.6, land:.3, rise:90, fade:.9, radius:200, dmg:3.4, kbx:1.4, kby:1.1, stacks:5, shake:2, hitstop:.1, failTxt:'NEED GROUND', type:'Area - Ultimate',
    desc:'She jumps up and paints a child\'s drawing in the air behind her: a sun, mountains, a tree and a little house, one stroke at a time. If she takes any damage while painting, it is canceled. When the picture is finished it explodes in a huge paint burst: heavy damage, strong knockback, and every enemy it hits gets fully covered in Sticky paint.'}
});