// HEX art - floating hexagon behind the head
Characters.art('hex', {
  behind(cx, f, t, S, P){
    const x = S.head.x - 13, y = S.head.y - 5 + Math.sin(t * 3) * 2;
    cx.fillStyle = 'rgba(105,240,174,.85)'; cx.strokeStyle = '#0b0f1c'; cx.lineWidth = 1.4;
    cx.beginPath();
    for(let i = 0; i < 6; i++){ const a = i * Math.PI / 3 + t; cx.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); }
    cx.closePath(); cx.fill(); cx.stroke();
  }
});
