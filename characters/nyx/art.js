// NYX art - slim body + headband tail
Characters.art('nyx', {
  body: {head:{r:6}, torso:{w:9}, uArm:{w:3.8}, fArm:{w:3.4}, thigh:{w:5}, shin:{w:4.2}},
  front(cx, f, t, S, P){
    const wave = Math.sin(t * 9) * 1.5 - f.vx * f.face * .02;
    cx.strokeStyle = '#ff4fd8'; cx.lineWidth = 2; cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(S.head.x - 5, S.head.y - 2); cx.quadraticCurveTo(S.head.x - 11, S.head.y - 2 + wave, S.head.x - 16, S.head.y + 2 + wave * 1.5); cx.stroke();
  }
});
