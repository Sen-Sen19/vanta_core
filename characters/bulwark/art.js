// BULWARK art - wide heavy body + shoulder pad
Characters.art('bulwark', {
  body: {head:{r:6.8}, torso:{w:15}, uArm:{w:6.4}, fArm:{w:6}, hand:{r:4}, thigh:{w:7.6}, shin:{w:6.6}},
  front(cx, f, t, S, P){
    cx.fillStyle = '#0b0f1c'; cx.beginPath(); cx.arc(S.sh.x + .5, S.sh.y + 1, 8, 0, 7); cx.fill();
    cx.fillStyle = f.flash > 0 ? '#fff' : '#7a5200'; cx.beginPath(); cx.arc(S.sh.x + .5, S.sh.y + 1, 6.6, 0, 7); cx.fill();
  }
});
