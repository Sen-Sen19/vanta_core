// registry.js - the one place every character plugs into.
// Each character folder (characters/<id>/) has 3 small files that call this:
//   info.js    -> Characters.add({...})        name, color, stats
//   art.js     -> Characters.art(id, {...})    how it looks (optional hooks on top of the default ragdoll)
//   skills.js  -> Characters.skills(id, {...}) how it fights (basic attack tuning, skill slots)
// Load order is set in characters/manifest.js.
const Characters = (() => {
  const list = [], byId = {}, ART = {}, SK = {};

  // Basic attack defaults (same numbers the game used before). A character can override any of them.
  //   time = swing length (s)   cd = wait before next swing (s)   reach = hit box length (px)
  //   hitFrom/hitTo = the part of the swing that can hit (time left on the swing)   dmg = damage multiplier
  const BASIC = {time:.28, cd:.42, reach:58, hitFrom:.21, hitTo:.06, dmg:1};

  return {
    list,                                   // all characters in the order they were added
    get: id => byId[id],
    add(c){
      if(byId[c.id]) Object.assign(byId[c.id], c);
      else { byId[c.id] = c; list.push(c); }
    },
    art(id, a){
      if(a && a.tiltShot && a.shot && !a._tilted){   // art.js tiltShot:true = AIMED basic shots (arena.js marks them s.aimed) fly at any angle: the shot drawing was written for a horizontal flight, so it is tilted along the real direction here
        const s0 = a.shot;
        a.shot = function(cx, s, t){
          const r = s.aimed && s.vy ? Math.atan2(s.vy, Math.abs(s.vx)) * (s.vx < 0 ? -1 : 1) : 0;
          if(!r) return s0.call(a, cx, s, t);
          cx.save(); cx.translate(s.x, s.y); cx.rotate(r); cx.translate(-s.x, -s.y); s0.call(a, cx, s, t); cx.restore();
        };
        a._tilted = true;
      }
      ART[id] = a;
    },
    skills(id, s){ SK[id] = s; },
    artOf: id => ART[id] || {},
    skillsOf(id){
      const s = SK[id] || {};
      return {basic:{...BASIC, ...s.basic}, skills:s.skills || [], ultimate:s.ultimate || null, passive:s.passive || null, hold:s.hold || null, chain:s.chain || null};   // hold = the held-key attack (hold ATK), see aftertaste/skills.js | chain = optional combo-rule overrides (arena.js CHAIN)
    }
  };
})();