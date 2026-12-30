/*
 * physics.js — sheet geometry + stone simulation.
 *
 * World units are metres. The sheet runs left→right:
 *   hack (delivery) ... hog line ... guard zone ... house (tee/button) ... back line
 * A stone is a circle with velocity, spin (curl direction) and a handle angle.
 * Simulation: ice friction (reduced by sweeping), lateral curl acceleration
 * that grows as the stone slows, and elastic stone-stone collisions.
 */
'use strict';
var CURL = window.CURL || {};

CURL.SHEET = {
  xMin: -1.0, xMax: 21.2,        // visible sheet extent
  halfWidth: 2.375,              // sidelines at y = ±2.375 (real sheet: 4.75 m wide)
  hackX: 1.2,                    // delivery point
  hogX: 11.0,                    // hog line: stone must cross it to stay in play
  teeX: 17.4,                    // house centre ("the button")
  houseR: 1.83,                  // 12-foot ring radius
  backX: 19.23,                  // back line (tee + house radius)
  stoneR: 0.145,                 // stone radius (real: ~0.29 m diameter)
  friction: 0.46,                // ice deceleration, m/s^2
  simSpeed: 1.25                 // slight time compression so ends stay snappy
};

/* Delivery speed (m/s) for a 0–100 weight charge. Calibrated so that
 * ~52% stops in the guard zone, ~62% draws to the button, ~85% is takeout weight. */
CURL.speedForPower = function (power) { return 1.4 + power * 0.04; };
CURL.powerForSpeed = function (speed) { return (speed - 1.4) / 0.04; };

/* Speed needed to stop exactly after travelling `dist` metres (no sweeping). */
CURL.stopSpeed = function (dist) {
  return Math.sqrt(2 * CURL.SHEET.friction * Math.max(dist, 0.1));
};

CURL.makeStone = function (team, x, y) {
  return {
    team: team,                  // 'red' | 'yellow'
    x: x, y: y, vx: 0, vy: 0,
    spin: 1,                     // +1 curls toward +y (down-screen), -1 toward -y
    angle: Math.random() * Math.PI * 2,  // handle orientation, rotates as it curls
    moving: false, removed: false, touched: false, // touched = made contact with a stone
    id: Math.random().toString(36).slice(2, 8)
  };
};

CURL.stoneSpeed = function (s) { return Math.hypot(s.vx, s.vy); };
CURL.distToButton = function (s) {
  return Math.hypot(s.x - CURL.SHEET.teeX, s.y);
};

/*
 * Advance every moving stone by dt seconds.
 * sweep: 0..1 sweeping intensity applied to `sweepStone` (the delivered stone):
 *        friction × (1 − 0.30·sweep), curl × (1 − 0.55·sweep).
 * onEvent(type, data) receives 'clack' (impact speed) and 'removed' (stone, reason).
 */
CURL.stepPhysics = function (stones, dt, sweepStone, sweep, onEvent) {
  var S = CURL.SHEET;
  dt *= S.simSpeed;
  // Sub-step so fast takeouts never tunnel through a stone.
  var steps = Math.max(1, Math.ceil(dt / 0.004));
  var h = dt / steps;
  for (var k = 0; k < steps; k++) {
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      if (s.removed || !s.moving) continue;
      var speed = CURL.stoneSpeed(s);
      if (speed <= 0.001) { s.moving = false; s.vx = s.vy = 0; continue; }

      var isSwept = (s === sweepStone && sweep > 0.02);
      var friction = S.friction * (isSwept ? 1 - 0.30 * sweep : 1);

      // Curl: lateral acceleration perpendicular to travel, stronger as the
      // stone slows (real curl happens mostly late in the slide).
      var curlFactor = isSwept ? 1 - 0.55 * sweep : 1;
      var curlA = s.spin * 0.021 * (0.5 + 1.8 * Math.max(0, 1 - speed / 4.2)) * curlFactor;
      var px = -s.vy / speed, py = s.vx / speed; // perpendicular unit vector
      // spin +1 must curl toward +y when travelling +x: perpendicular ( -vy, vx )
      // points +y for +x travel, so apply directly.
      s.vx += px * curlA * h;
      s.vy += py * curlA * h;

      // Friction opposes motion; stop cleanly instead of jittering backwards.
      var ns = Math.max(0, speed - friction * h);
      if (ns === 0) { s.vx = s.vy = 0; s.moving = false; }
      else { var f = ns / CURL.stoneSpeed(s); s.vx *= f; s.vy *= f; }

      s.x += s.vx * h;
      s.y += s.vy * h;
      s.angle += s.spin * h * (0.25 + speed * 0.12); // handle slowly rotates

      // Out of play: across a sideline, or fully past the back line.
      if (Math.abs(s.y) > S.halfWidth + S.stoneR * 0.4) {
        s.removed = true; s.moving = false;
        if (onEvent) onEvent('removed', { stone: s, reason: 'side' });
      } else if (s.x - S.stoneR > S.backX) {
        s.removed = true; s.moving = false;
        if (onEvent) onEvent('removed', { stone: s, reason: 'back' });
      }
    }
    CURL.collide(stones, onEvent);
  }
};

/* Equal-mass elastic collisions with slight energy loss (restitution 0.92). */
CURL.collide = function (stones, onEvent) {
  var S = CURL.SHEET, minD = S.stoneR * 2;
  for (var i = 0; i < stones.length; i++) {
    for (var j = i + 1; j < stones.length; j++) {
      var a = stones[i], b = stones[j];
      if (a.removed || b.removed) continue;
      var dx = b.x - a.x, dy = b.y - a.y;
      var d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 === 0) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      // Separate overlapping stones.
      var overlap = (minD - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      // Exchange the normal velocity components (equal masses).
      var van = a.vx * nx + a.vy * ny;
      var vbn = b.vx * nx + b.vy * ny;
      var rel = van - vbn;
      if (rel <= 0) continue; // already separating
      var rest = 0.92;
      var impulse = rel * (1 + rest) / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      a.moving = CURL.stoneSpeed(a) > 0.01;
      b.moving = CURL.stoneSpeed(b) > 0.01;
      a.touched = b.touched = true;
      // Struck stones pick up a little rotation from the impact.
      b.spin = a.spin;
      if (onEvent && rel > 0.15) onEvent('clack', { speed: rel, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
  }
};

/* Any stone still sliding? */
CURL.anyMoving = function (stones) {
  return stones.some(function (s) { return !s.removed && s.moving; });
};
