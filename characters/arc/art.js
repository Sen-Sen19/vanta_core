// ARC art. SAMPLE FILE - shows every hook. Copy it for a new character and delete what you don't need.
// If a hook is missing, the default ragdoll is used for that part.
//
// Drawing space for behind() / front(): origin = feet, x = forward (already flipped for facing), y = DOWN.
// S = body points: S.pel (hip), S.sh (shoulders), S.head (head center), S.lean,
//     S.aN / S.aF = near / far arm {s, el, hand}   S.lN / S.lF = near / far leg {hip, knee, ankle}
// P = colors {shirt, limb, far, head, dark}.  Body.capsule(cx, a, b, width, color) draws a round limb.
Characters.art('arc', {
  // 1) sizes (optional) - only list what you change. Defaults are in body.js (BODY).
  body: {torso:{w:12}},

  // 2) colors (optional) - defaults come from info.js color
  colors: {},

  // 3) drawn BEHIND the body (cape, aura, back item)
  behind(cx, f, t, S, P){
    const drag = Math.max(-8, Math.min(8, -f.vx * f.face * .03)) + Math.sin(t * 6) * 1.5;   // trails when moving
    cx.fillStyle = '#0097a7'; cx.strokeStyle = '#0b0f1c'; cx.lineWidth = 1.4; cx.lineJoin = 'round';
    cx.beginPath();
    cx.moveTo(S.sh.x - 3, S.sh.y - 3); cx.lineTo(S.sh.x + 1, S.sh.y + 2);
    cx.lineTo(S.pel.x - 9 + drag * .5, S.pel.y + 9); cx.lineTo(S.pel.x - 15 + drag, S.pel.y + 8);
    cx.closePath(); cx.fill(); cx.stroke();
  },

  // 4) drawn ON TOP of the body (armor, helmet, weapon, glow)
  front(cx, f, t, S, P){
    const x = (S.pel.x + S.sh.x) / 2, y = (S.pel.y + S.sh.y) / 2 - 1;
    cx.fillStyle = 'rgba(255,255,255,' + (.65 + Math.sin(t * 4) * .25) + ')';     // chest core
    cx.beginPath(); cx.arc(x, y, 2.4, 0, 7); cx.fill();
  }

  // 5) draw(cx, f, t){}  - OPTIONAL: replaces the whole body (use for a sprite). Here f.x / f.y are world coords.
});
