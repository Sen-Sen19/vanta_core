Characters.skills('alaric', {
  // BASIC = 3 ARROWS (no melee box, no white slash arc). Every hit nocks, draws, and releases one arrow from the bow.
  // shot = {p, hand, r, speed, life}: p = swing progress when the arrow leaves the bow (MUST match C in art.js: .5, .5, .52), hand 'N' = the bow hand, r = hit size px, speed px/s, life s.
  // WEIGHT: dmg / kbx / kby / stunx / shake / hitstop = how hard the arrow lands. lunge (negative) = he skids BACK from the release at lungeP. root = feet stay planted while he shoots.
  // 1 + 2 = quick light arrows, 3 = the HEAVY arrow (full draw): bigger, faster, knocks the enemy back + up, screen shake, hit-stop.
  // TUNE HERE: dmg (balance), speed, time (draw speed), cd.
  basic: {
    time:.6, cd:.4, root:true, noSlash:true, hitFrom:0, hitTo:0, reach:0, dmg:1, kbx:.15, kby:.08, lunge:-30, lungeP:.5,
    combo: [
      {time:.6,  cd:.4,  hitFrom:0, hitTo:0, dmg:1,   kbx:.18, kby:.06, stunx:1,   shake:.5,  hitstop:.02, lunge:-30, lungeP:.5,  shot:{p:.5,  hand:'N', r:4, speed:1250, life:.75}},
      {time:.6,  cd:.4,  hitFrom:0, hitTo:0, dmg:1.1, kbx:.22, kby:.08, stunx:1,   shake:.6,  hitstop:.03, lunge:-30, lungeP:.5,  shot:{p:.5,  hand:'N', r:4, speed:1300, life:.75}},
      {time:.78, cd:.55, hitFrom:0, hitTo:0, dmg:1.5, kbx:.65, kby:.4,  stunx:1.5, shake:1.6, hitstop:.07, lunge:-75, lungeP:.52, shot:{p:.52, hand:'N', r:7, speed:1550, life:.8}}
    ]
  },
  passive: {desc:' Placeholder Passive', name:'ELVEN GRACE', speed:.08, dur:5},
  skills: [
    {desc:'Placeholder Skill 1', name:'PRECISION SHOT', kind:'projectile', aim:true, charges:2, recharge:7, time:.4, speed:1500, life:.8, r:5, dmg:1.2, kbx:.4, kby:.1, shake:.5, hitstop:.02},
    {desc:'Placeholder Skill 2', name:"SENTINEL'S MARK", kind:'buff', cd:10, time:.5, dmg:0}
  ],
  ultimate: {desc:'Placeholder Ultimate', name:'MOONLIGHT BARRAGE', kind:'area', aim:false, cd:60, windup:1.0, at:.6, radius:150, dmg:3, kbx:1.5, kby:.8, stunx:1.8, shake:2.5, hitstop:.1}
});