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
//   The mixing is a color lesson only (a label like 'BLUE + YELLOW = GREEN' pops up); it never changes damage or slows.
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
  // SKILL I - COLORFUL SWEEP: no aim. She spins 360 degrees with the brush (rooted for `time` s); at `at` (0..1 of the swing) a circle of paint bursts around her.
  //   Every enemy inside `radius` px: damage, medium knockback AWAY from her (kbx / kby), +1 Paint Stack (Sticky Situation). Nothing extra at 5 stacks. A hit on her during the swing cancels it.
  //   TUNE HERE: cd, radius, dmg, kbx, kby, time, at.
  skills: [
    {name:'COLORFUL SWEEP', kind:'colorsweep', aim:false, cd:9, time:.55, at:.5, radius:82, dmg:1.1, kbx:.8, kby:.35, shake:1.2, hitstop:.06, type:'Area - 360 sweep',
      desc:'She spins around swinging her giant brush and splashes a circle of paint around her. Every enemy inside takes damage, is pushed back and gets 1 Paint Stack. Hits several enemies at once, great for breathing room when surrounded.'},
    // SKILL II - PAINTQUAKE: drag to aim (tap = the enemy's column if in `range`, else straight ahead). She stomps the brush (`stomp` s), hops along an arc to the spot, smashes the brush down on landing (`land` s)
    //   and a circle of paint (`radius` px) bursts at the impact: damage + a light pop-up (kbx / kby) + 1 Paint Stack (Sticky Situation) for every enemy inside. A hit on her before she lands cancels the hop.
    //   TUNE HERE: cd, range (how far she can hop), radius, dmg, kbx, kby, stomp, land.
    {name:'PAINTQUAKE', kind:'paintquake', aim:true, cd:11, range:430, stomp:.18, land:.32, radius:95, dmg:1.2, kbx:.25, kby:.5, shake:1.6, hitstop:.07, type:'Ground target - Hop + slam',
      desc:'Drag to aim. She stomps her giant brush on the ground and hops to the chosen spot, then smashes the brush down where she lands. A circle of paint bursts out: enemies inside take damage and get 1 Paint Stack. Reposition and hit at the same time.'}
  ],
  // ULTIMATE - MASTERPIECE: no aim. She hops up (`jump` s), hovers and paints a giant symbol on the floor under her (`paint` s), then the symbol EXPLODES (circle `radius` px around the symbol):
  //   heavy damage + big knockback AWAY from the middle + `stacks` Paint Stacks at once on every enemy it really hits (5 = Sticky Situation fully on). Then she drops back down (`land` s).
  //   ANY hit on her before the explosion cancels it (cooldown becomes `failCd` s instead of `cd`). She needs floor under her to cast it.
  //   TUNE HERE (not final, balance later): cd, failCd, paint (casting time), radius, dmg, kbx, kby, rise (how high she floats), jump, land, fade.
  ultimate: {name:'MASTERPIECE', kind:'masterpiece', aim:false, cd:45, failCd:15, jump:.35, paint:1.8, land:.3, rise:90, fade:.9, radius:200, dmg:3.4, kbx:1.4, kby:1.1, stacks:5, shake:2, hitstop:.1, failTxt:'NEED GROUND', type:'Area - Ultimate',
    desc:'She jumps up, lifts her giant brush and paints a huge colorful symbol on the ground under her. If she takes any damage while painting, it is canceled. When the symbol is finished it explodes in a big paint burst: heavy damage, strong knockback, and every enemy hit instantly gets 5 Paint Stacks (Sticky Situation fully on).'}
});