// ARC skills. Sample file: copy it for a new character.
Characters.skills('arc', {
  // Basic attack. Leave a value out to use the default (time .28, cd .42, reach 58, hitFrom .21, hitTo .06, dmg 1).
  basic: {},

  // Skill slots 1-4. NOT wired to buttons yet (next step). Planned shape:
  //   {name:'Power Strike', cd:6, cast(f, o, G){ /* f = this fighter, o = opponent, G = match */ }}
  skills: [],

  // Ultimate (needs its own meter later)
  ultimate: null
});
