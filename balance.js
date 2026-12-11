// balance.js - ONE place for the damage / cooldown balance of every hero. It does not touch the hero files: it scales their numbers when the game reads a hero's kit (Characters.skillsOf).
// How damage works (arena.js dmgNum): damage = (10 + attackerHP/40) x 2.2 x (1 - targetArmor/50) x the attack's `dmg` multiplier, so heavier heroes already hit a bit harder.
// Targets used for this pass (damage shown on the info panel, against 0 armor):
//   skill      ~ 5.5 x its cooldown in damage  (8 s skill ~ 44, 10 s ~ 55)      ultimate ~ 2.7 x its cooldown (40 s ~ 108, 60 s ~ 162)
//   basic combo, if every hit lands:  melee ~ 70 / s,  ranged ~ 50 / s,  slow heavy ~ 65 / s       held-key shots ~ 4.5 x cooldown
// Utility skills (no damage number) and damage-over-time skills were left alone.
// FORMAT:  heroId: { basic:x, hold:{dmg:x, cd:s}, I:{dmg:x, cd:s}, II:{...}, ult:{dmg:x, cd:s} }     x = multiplier on every damage number of that move (nested ones too), cd = new cooldown in seconds.
//   (comments: shown damage before -> after)
const BAL = {
  titan:      {basic:.85, I:{dmg:.65}, II:{dmg:.78}, ult:{dmg:.62, cd:50}},      // basic 85/s -> 72/s | Forcebreaker 42 -> 27 (5 s charges) | Seismic Rush 58 -> 45 | Total Extinction 212 -> 131, cd 40 -> 50
  noctis:     {basic:.95, I:{dmg:.85}},                                           // assassin kit (see his skills.js): backstab/ambush bonuses are NOT scaled here | basic ~66/s | Shadow Hook ~54 with the backstab + ambush | Dead of Night ~160 (cuts + finish)
  umbra:      {I:{dmg:.9}, ult:{dmg:1.25}},                                       // Singularity 56 -> 50 | Abyssal Caress 125 -> 156 (the mage ult was far behind)
  paladin:    {I:{dmg:1.3}, II:{dmg:1.3}},                                        // Divine Impact 37 -> 48 | Sacred Charge 52 -> 68 (a tank with almost no damage)
  caliber:    {basic:1.1, hold:{dmg:.6, cd:10}, I:{dmg:.86}},                     // basic 41/s -> 45/s | Deadeye one-shot 145 -> 87, cd 8 -> 10 | Explosive Shot 51 -> 44
  zerathis:   {hold:{dmg:.8, cd:7}},                                              // Ice Projectile 47 -> 38, cd 4 -> 7
  pellorin:   {basic:1.1, ult:{dmg:.78}},                                         // basic 48/s -> 53/s | Final Curtain 210 -> 164
  fulminar:   {basic:.85},                                                        // basic 93/s -> 79/s (fastest hero, lowest damage per hit)
  errata:     {basic:1.35, I:{dmg:1.1, cd:12}},                                   // basic 33/s -> 45/s | Dimensional Impale 57 -> 63, cd 14 -> 12
  aftertaste: {basic:.9, I:{dmg:1.1}, ult:{dmg:.86}},                             // basic 78/s -> 70/s | Meat Hook 33 -> 36 | Slaughterhouse 173 -> 149
  miette:     {II:{dmg:1.1}, ult:{dmg:1.15}},                                     // Paintquake 37 -> 41 | Masterpiece 105 -> 121
  bear:       {basic:.88},                                                        // basic 82/s -> 72/s
  alaric:     {ult:{dmg:1.4}},                                                    // Moonlight Barrage 99 -> 139 (60 s ult was the weakest)
  toby:       {I:{dmg:.85}, II:{dmg:1.3}, ult:{dmg:1.3}},                         // Stray Semi-Colon 26 -> 22 | Line Break 17 -> 22 | Syntax Error 66 -> 86
  herobrine:  {I:{dmg:.7}, II:{dmg:1.3}},                                         // TNT Minecart 73 -> 51 | Creative Mode props +30%
  drudesse:   {basic:.55},                                                        // unfinished hero (basic only): basic 111/s -> 61/s
  vaelion:    {basic:.4}                                                          // feather combo (ranged, if every feather lands): ~132/s -> ~53/s
  // nethros: his kit was redesigned in this pass (Spectral Scythe, Soul Swarm) and is tuned in its own skills.js
};
const _balDone = new WeakSet();
const _isDmgKey = k => /dmg/i.test(k) || k === 'base';
function _scale(o, x){   // multiplies every damage number inside o (nested objects / arrays too), once per object
  if(!o || typeof o !== 'object' || _balDone.has(o)) return; _balDone.add(o);
  Object.keys(o).forEach(k => { const v = o[k]; if(typeof v === 'number' && _isDmgKey(k)) o[k] = +(v * x).toFixed(4); else if(v && typeof v === 'object') _scale(v, x); });
}
const _cdDone = new WeakSet();
function _apply(d, b){ if(!d || !b) return; if(b.dmg != null) _scale(d, b.dmg); if(b.cd != null && !_cdDone.has(d)){ _cdDone.add(d); d.cd = b.cd; } }
(() => {
  const orig = Characters.skillsOf;
  Characters.skillsOf = id => {
    const K = orig(id), b = BAL[id]; if(!b) return K;
    if(b.basic != null){   // the combo hits are shared objects (scaled once); basic.dmg is a fresh copy every call (scaled every call)
      if(typeof K.basic.dmg === 'number') K.basic.dmg = +(K.basic.dmg * b.basic).toFixed(4);
      if(K.basic.combo) K.basic.combo.forEach(h => { if(!_balDone.has(h)){ _balDone.add(h); if(typeof h.dmg === 'number') h.dmg = +(h.dmg * b.basic).toFixed(4); } });
    }
    if(b.hold){ _apply(K.hold, b.hold); ['unleash', 'burst', 'portal'].forEach(n => _apply(K.basic[n], b.hold)); }
    if(b.I) _apply(K.skills[0], b.I);
    if(b.II) _apply(K.skills[1], b.II);
    if(b.ult) _apply(K.ultimate, b.ult);
    return K;
  };
})();