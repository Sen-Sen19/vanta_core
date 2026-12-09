// DRUDESSE skills - 4-hit basic combo (animation in art.js attack() + comboFx()). Still no skills, passive, ultimate or hold attack.
// 1 PETAL PALM (near hand) -> 2 LEAF PALM (far hand) -> 3 RISING VINE (upward sweep) -> 4 BLOSSOM BURST (both hands, launches).
// Press ATK again in time to chain. TUNE HERE: time / cd (speed), dmg, reach, lunge, kbx / kby.
Characters.skills('drudesse', {
  basic: {
    time: .34, cd: .36, reach: 58, hitFrom: .22, hitTo: .08, dmg: .8, noSlash: true,
    combo: [
      {time: .34, cd: .36, hitFrom: .22, hitTo: .08, dmg: .8,   kbx: .25, kby: .15, lunge: 110, lungeP: .35},
      {time: .34, cd: .36, hitFrom: .22, hitTo: .08, dmg: .8,   kbx: .25, kby: .15, lunge: 110, lungeP: .35},
      {time: .38, cd: .40, hitFrom: .25, hitTo: .09, dmg: 1,    kbx: .3,  kby: .35, lunge: 130, lungeP: .35, hitstop: .04},
      {time: .56, cd: .62, hitFrom: .32, hitTo: .12, dmg: 1.55, kbx: 1,   kby: .9,  lunge: 170, lungeP: .4,  hitstop: .09, stunx: 1.3}
    ]
  }
});