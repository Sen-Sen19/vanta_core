// VAELION - The Ascendant Seraph. Flight kit: JUMP = FLAP (3 flaps, refilled only on a platform), glide, feather basic attack, held-key Big Flap (see skills.js).
// `fly` = flight tuning, read by arena.js (flyJump / flyBeat / flyStep / flyGlide). Only characters that have this field are affected.
//   flaps   = how many times he can jump / fly (the ground takeoff counts as one). They come back ONLY while he stands on a platform, one every `recharge` seconds. Gliding is free and unlimited.
//   jumpV   = upward speed of the takeoff flap from the ground (px/s)
//   beatV   = upward speed of a flap in the air   liftT = seconds the flap keeps lifting   liftG = gravity share during that lift
//   cd      = flap cooldown (s)   buf = a press this early before the cooldown ends is remembered   brake = how fast the wings slow a fall into a glide
//   glideV  = fall speed while gliding (px/s, always DOWN: gliding never gives height)   flareV = fall speed while holding UP (wings catch the air)   diveV = fall speed while holding DOWN
//   GLIDE = elytra style: he flies forward in a pitched-forward pose, you steer with LEFT / RIGHT, UP slows the fall, DOWN dives (art.js airPose)
//   airSpd  = air speed multiplier   airAcc / airDec = air acceleration / deceleration (px/s^2), lower = floatier
//   ceil    = highest feet position (px from the top of the arena), so he cannot fly out of the top
Characters.add({id:'vaelion', name:'VAELION', role:'Aerial', color:'#f2cf6a', tag:'The Ascendant Seraph', hp:190, arm:4, spd:5.2, ult:'Golden Tempest',
  fly:{flaps:3, recharge:.5, jumpV:780, beatV:700, liftT:.16, liftG:.22, cd:.22, buf:.12, brake:4600, glideV:95, flareV:35, diveV:760, airSpd:1.5, airAcc:2400, airDec:160, ceil:64}});