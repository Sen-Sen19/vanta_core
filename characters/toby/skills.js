// TOBY skills - THE MISSING SEMICOLON. Exhausted programmer: mid-range, comedy + digital glitch.
//   PASSIVE  DEBUGGING INSIGHT   the rubber duck follows him; every `every` s (once an enemy is within `range` px) it shouts "QUACK! BUG FOUND!" and knocks every enemy in range away.
//   SKILL I  SYNTAX ERROR        types, then lobs a random piece of broken code in an arc. ONE projectile: it vanishes on an enemy / wall / ground (no explosion, nothing left behind).
//   SKILL II FIREWALL            a blue wall of code in front of him: eats enemy projectiles, burns enemies that touch it (they can still walk through). One at a time.
//   HOLD ATK CTRL + Z            types frantically while it RECORDS, then on release he rewinds to where he was ~5 s ago (position, HP and skill cooldowns). No damage, pure escape + recovery.
//   ULTIMATE RUNTIME EXCEPTION   sits down, laptop overheats: 5-7 small blasts around him, then one huge blast. Rules + numbers are explained next to each entry; the code is in arena.js (search TOBY).
Characters.skills('toby', {
  // BASIC COMBO (4 hits, press ATK again to chain). ALL MELEE. Poses, laptop, effects are in art.js.
  //   1 COFFEE FLICK    steps in and flicks the mug at point-blank range (reach 46, no projectile). The coffee splats on the enemy when it connects.
  //   2 LAPTOP RISING   pulls the laptop out of the bag and swings it up, low to high (steps in). A few keycaps pop off ONLY when it connects.
  //   3 LAPTOP FALLING  swings the laptop down, high to low (steps in). Same keycaps-on-contact.
  //   4 LAPTOP SMASH    yanks the laptop out of the bag, grips it with BOTH hands (no mug, no keyboard), crouches, makes a SMALL hop for momentum and slams it down as he lands.
  //     timing (T = .74s): hop at lungeP .30 (.22s), hop 340 = about 24 px high, airtime ~.28s, LANDS at p .68 (.50s). Hit window hitFrom .28 .. hitTo .16 left = p .62 .. .78 (the slam + the landing).
  //     art.js poses + landing FX use the same p. lunge 200 = a little forward drift, reach 60 = melee.
  basic: {time:.4, cd:.35, reach:42, root:false, chargeMin:.1, chargeMax:.8, hitFrom:.2, hitTo:.08, dmg:.6, noSlash:true,
    desc:'4-hit melee combo: coffee flick, two laptop swings that pop keycaps on contact, then a two-handed laptop slam with a small hop.',
    combo: [
      {time:.46, cd:.3,  hitFrom:.27, hitTo:.12, reach:46, dmg:.4,  kbx:.15, kby:.05, lunge:140, lungeP:.3},
      {time:.4,  cd:.28, hitFrom:.2,  hitTo:.08, reach:48, dmg:.6,  kbx:.3,  kby:.12, lunge:260, lungeP:.26},
      {time:.4,  cd:.28, hitFrom:.2,  hitTo:.08, reach:48, dmg:.6,  kbx:.3,  kby:.12, lunge:280, lungeP:.26},
      {time:.74, cd:.5,  hitFrom:.28, hitTo:.16, reach:60, dmg:1.4, kbx:1.1, kby:.6,  lunge:200, lungeP:.3,  hop:340, shake:3, hitstop:.1}
    ]
  },
  // PASSIVE - DEBUGGING INSIGHT (kind 'duck'): every `every` s the duck is READY; as soon as an enemy is within `range` px of Toby it shouts and every enemy in range is knocked away
  //   (dmg / kbx / kby / stunx = the shove: a little chip damage, knockback, a short stun). A ready duck with nobody close waits (art.js shows a "!" when it sees someone).
  passive: {kind:'duck', name:'DEBUGGING INSIGHT', every:10, range:170, dmg:.12, kbx:1.1, kby:.55, stunx:.8, shout:'QUACK! BUG FOUND!',
    desc:'His rubber duck follows him and scans for bugs. About every 10 seconds, when an enemy is close, it shouts "QUACK! BUG FOUND!" and knocks every nearby enemy away.'},
  skills: [
    // I - SYNTAX ERROR: aimed lob. cast = typing time (rooted), at = when in the cast the code leaves his hand (0..1).
    //   speed px/s + g (gravity px/s2) + lift = the arc: a TAP throws it at the default angle (lift .35 = about 19 degrees up, lands about `range` px away on level ground), DRAGGING the button throws it exactly where you point.
    //   r = hit size. life = max flight time (s). dmg / kbx / kby / stunx / shake / hitstop = a normal hit (direct hits only: there is NO explosion and NO area).
    //   snippets = the multi-line code it shows, one picked at random on EVERY cast (never the same twice in a row). {E} / {A} are replaced by a random word from words.E / words.A (same word everywhere in one snippet).
    {name:'SYNTAX ERROR', kind:'syntaxerror', aim:true, cd:6, cast:.5, at:.62, speed:700, g:1100, lift:.35, life:2.2, r:16, range:340, dmg:1.05, kbx:.3, kby:.18, stunx:.6, shake:.4, hitstop:.04,
      desc:'Toby types for a moment, then throws a random piece of corrupted code in an arc. It disappears the instant it hits an enemy, a wall or the ground. A direct hit deals damage and a little knockback. Drag to aim.',
      words:{E:['enemy', 'target', 'boss', 'player', 'mob', 'bug', 'user', 'server', 'duck'], A:['attack', 'damage', 'destroy', 'execute', 'kill', 'crash', 'render', 'compile', 'fetch', 'deploy']},
      snippets:[
        ['if (enemy = null) {', '    attack.execute(', '}'],
        ['while(true {', '    damage++;', '    enemy.destroy('],
        ['function attackEnemy(target {', '    return damage * undefined;'],
        ['SELECT * FROM ENEMIES', 'WHERE HEALTH == NULL'],
        ['for (i = 0; i < ; i++) {', '    {E}.{A}(i;', '}'],
        ['def {A}_{E}(self:', '    return self.hp / 0'],
        ['int main( {', '    char *p = NULL;', '    *p = {A}();'],
        ['let {E} = await fetch(', '    "/api/{A}"', ')) => undefiend'],
        ['try {', '    {E}.{A}()', '} catch { throw }'],
        ['<div class="{E}>', '    <p>{A}</div>', '</p>'],
        ['rm -rf /{E} --force', 'git push origin HEAD~'],
        ['const {E} = {A}({E});', 'console.log({E}.hp ??'],
        ['fn {A}(&mut {E}) {', '    {E}.hp -= 1 / 0;'],
        ['public void {A}(Enemy e {', '    e = null; e.{A}('],
        ['DROP TABLE {E}S;', 'SELECT * FROM {E}S'],
        ['if ({E}.hp == "dead") {', '    {A}(;', '}'],
        ['await {A}({E}', '// TODO: fix later'],
        ['x = {E}[999];', 'print({A}(x, ))'],
        ['#include <stdio.h', 'void {A}() { {A}(); }'],
        ['$hp = $enemy->{A}(;', 'echo $hp / 0'],
        ['<?php {A}($enemy', 'die("{E}")'],
        ['.{E} { color: red', '  hp: -1px; }'],
        ['import {E} from "{A}', 'export default undefined'],
        ['NaN === NaN ? {A}() :', '{E}.undefined.{A}()']
      ]},
    // II - FIREWALL: no aim. cast = typing time (rooted), at = when the wall appears. It stands on the floor `gap` px in front of him, w x h px, for `dur` s, then pixelates away for `fade` s (harmless).
    //   Enemy projectiles that touch it are destroyed. Enemies touching it take dmg (a normal hit's worth) every `tick` s: contact damage only, NO knockback / stun, so they can walk through. Only one at a time.
    {name:'FIREWALL', kind:'firewall', aim:false, cd:12, cast:.55, at:.7, dur:4, fade:.5, w:220, h:150, gap:34, dmg:.3, tick:.45, failTxt:'FIREWALL UP',
      desc:'Toby opens his laptop and types a command: a wall of blue code appears in front of him for 4 seconds. It destroys enemy projectiles and burns enemies that touch it (they can still walk through). His own shots pass through. One at a time.'}
  ],
  // HELD KEY - CTRL + Z (hold ATK for `after` s; a quick tap is still the combo): he opens the laptop and types (rooted, no jumping) while the recording bar fills over `charge` s. LET GO = he slams the lid (`slam` s) and REWINDS:
  //   he snaps back to where he stood `back` s ago (the oldest sample if the fight is younger), takes that moment's HP back if it was higher (`healOnly`) and gets every skill / ultimate cooldown back to what it was then if that was shorter (`refund`).
  //   No explosion, no damage. He is untouchable for `inv` s afterwards. A faint marker shows the spot he will return to while he records. Let go before `minCharge` = cancelled (cancelCd). Holding `maxHold` s past full = it rewinds by itself.
  //   A hit on him during the recording cancels it. recover = rest after the slam. cd = cooldown (starts when the recording ends). sample = how often the history is saved. aiRange = how close an enemy must be for the bot to use it.
  hold: {name:'CTRL + Z', kind:'ctrlz', type:'Held key - record, then rewind', after:.3, minCharge:.3, charge:1.6, maxHold:.9, slam:.22, recover:.38, back:5, sample:.1, inv:.35, healOnly:true, refund:true, cd:16, cancelCd:1.2, aiRange:260,
    desc:'Hold ATK: Toby opens his laptop and types frantically, recording. Let go and he hits CTRL + Z: he rewinds to where he was about 5 seconds ago, getting back that moment\'s HP and any skill cooldowns he has spent since. No damage, pure escape and recovery. He cannot move while recording and a hit cancels it.'},
  // ULTIMATE - RUNTIME EXCEPTION (no aim, he must stand on the floor). Timeline (s): sit (sits down, opens the laptop) -> typeT (frantic typing, errors, sparks) -> errors (minisMin..minisMax small blasts at different spots within `spread` px of him,
  //   radius miniR, each hits for miniDmg with a small shove; the same enemy can be hit by several) -> fatal (the laptop flashes) -> ONE big blast radius finalR (finalDmg / finalKbx / finalKby / finalStunx) -> recover (closes the laptop, gets up).
  //   Total = sit + typeT + errors + fatal + recover = 2.85 s. His own blasts never hurt his team. A hit on him interrupts it (no more blasts) unless armor:true. cd = cooldown.
  ultimate: {name:'RUNTIME EXCEPTION', kind:'runtime', type:'Channel - sits and explodes', aim:false, cd:45, sit:.45, typeT:.45, errors:1, fatal:.4, recover:.55, minisMin:5, minisMax:7, spread:95, miniR:65, miniDmg:.45, miniKbx:.35, miniKby:.3, miniStunx:.7,
    finalR:160, finalDmg:2, finalKbx:1.7, finalKby:1.0, finalStunx:1.3, armor:false, failTxt:'NEEDS GROUND',
    desc:'Toby sits down, opens his laptop and types until the program goes unstable. The laptop sparks, setting off 5-7 small explosions around him, then one massive final explosion. A hit on him interrupts it.'}
});