/*
 * ai.js — opponent (Yellow) shot selection.
 *
 * Strategy, in priority order:
 *   1. Opponent is counting (shot rock) and it's late, or they hold 2+:
 *      takeout on their closest stone (hit-and-stay weight).
 *   2. We hold shot rock: put a guard in front of it.
 *   3. Early stones with an empty house: centre guard, then draw behind it.
 *   4. Otherwise: draw to the button / top of the house.
 * Aiming uses a tiny trajectory solver: simulate the slide (with curl) and
 * correct the release angle until the stone finishes on target, then add a
 * human-like execution error so the AI is beatable.
 */
'use strict';
var CURL = window.CURL || {};

CURL.gauss = function (sigma) { // Box–Muller
  var u = Math.max(Math.random(), 1e-9), v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * sigma;
};

/* Simulate one delivered stone on empty ice; return where it stops and its
 * closest approach to (tx, ty). Uses the real physics stepper. */
CURL.simulateShot = function (angle, power, spin, tx, ty) {
  var S = CURL.SHEET;
  var s = CURL.makeStone('yellow', S.hackX, 0);
  var v = CURL.speedForPower(power);
  s.vx = Math.cos(angle) * v; s.vy = Math.sin(angle) * v;
  s.spin = spin; s.moving = true;
  var stones = [s], closest = 1e9;
  for (var t = 0; t < 30 && s.moving && !s.removed; t += 0.05) {
    CURL.stepPhysics(stones, 0.05, null, 0, null);
    var d = Math.hypot(s.x - tx, s.y - ty);
    if (d < closest) closest = d;
  }
  return { x: s.x, y: s.y, closest: closest, removed: s.removed };
};

/* Solve release angle+power to finish at (tx,ty), or to pass through it with
 * `arriveSpeed` m/s (takeout weight). Curl is compensated by iteration. */
CURL.solveShot = function (tx, ty, arriveSpeed, spin) {
  var S = CURL.SHEET;
  var dist = Math.hypot(tx - S.hackX, ty);
  var v0 = Math.sqrt(arriveSpeed * arriveSpeed + 2 * S.friction * dist);
  var power = CURL.powerForSpeed(v0);
  var angle = Math.atan2(ty, tx - S.hackX);
  for (var i = 0; i < 4; i++) {
    var sim = CURL.simulateShot(angle, power, spin, tx, ty);
    // Lateral miss at the target line → nudge the release angle.
    var miss = sim.y - ty;
    if (arriveSpeed > 0.3) {
      // For a hit, what matters is the path at the target, approximated by
      // final y when passing near it; use closest-approach sign correction.
      miss = (sim.y - ty) * 0.7;
    }
    angle -= Math.atan2(miss, Math.max(dist, 1));
    if (Math.abs(miss) < 0.01) break;
  }
  return { angle: angle, power: power };
};

/*
 * Pick the AI's shot.
 * ctx: { stones, stonesLeft: {red, yellow}, hammer: 'red'|'yellow' }
 * Returns { angle, power, spin, kind, label }.
 */
CURL.chooseAiShot = function (ctx) {
  var S = CURL.SHEET;
  var live = ctx.stones.filter(function (s) { return !s.removed; });
  var inHouse = live.filter(function (s) { return CURL.distToButton(s) <= S.houseR + S.stoneR; })
                    .sort(function (a, b) { return CURL.distToButton(a) - CURL.distToButton(b); });
  var mine = inHouse.filter(function (s) { return s.team === 'yellow'; });
  var theirs = inHouse.filter(function (s) { return s.team === 'red'; });
  var guards = live.filter(function (s) {
    return s.x > S.hogX && s.x < S.teeX - S.houseR && Math.abs(s.y) < 1.2;
  });
  var myLeft = ctx.stonesLeft.yellow;      // including this stone
  var late = myLeft <= 3;
  var spin = Math.random() < 0.5 ? 1 : -1;
  var shot = null;

  var oppCounting = theirs.length && (!mine.length ||
    CURL.distToButton(theirs[0]) < CURL.distToButton(mine[0]));
  var oppCount = 0;
  if (oppCounting) {
    var myBest = mine.length ? CURL.distToButton(mine[0]) : 1e9;
    oppCount = theirs.filter(function (s) { return CURL.distToButton(s) < myBest; }).length;
  }

  if (oppCounting && (late || oppCount >= 2 || myLeft === 1)) {
    // Takeout: strike their shot rock, arrive with hitting speed.
    var target = theirs[0];
    shot = CURL.solveShot(target.x, target.y, 2.3, spin);
    shot.kind = 'takeout'; shot.label = 'Yellow plays the takeout!';
  } else if (mine.length && !oppCounting && guards.filter(function (g) { return g.team === 'yellow'; }).length === 0 && myLeft > 1) {
    // We hold shot rock: guard it.
    var gy = mine[0].y * 0.8;
    shot = CURL.solveShot(S.teeX - S.houseR - 1.1, gy, 0, spin);
    shot.kind = 'guard'; shot.label = 'Yellow guards shot rock.';
  } else if (!inHouse.length && myLeft >= 6 && guards.length === 0) {
    // Opening stone of the end: centre guard.
    shot = CURL.solveShot(S.teeX - S.houseR - 1.3, CURL.gauss(0.15), 0, spin);
    shot.kind = 'guard'; shot.label = 'Yellow opens with a centre guard.';
  } else if (oppCounting && theirs.length && CURL.distToButton(theirs[0]) > 0.55) {
    // Their stone is in the house but beatable: draw inside it.
    var ty = theirs[0].y > 0 ? -0.35 : 0.35;
    shot = CURL.solveShot(S.teeX - 0.25, ty, 0, spin);
    shot.kind = 'draw'; shot.label = 'Yellow draws in.';
  } else {
    // Default: draw to the button (slightly top-of-house to stay in play).
    shot = CURL.solveShot(S.teeX - 0.35, CURL.gauss(0.22), 0, spin);
    shot.kind = 'draw'; shot.label = 'Yellow draws to the house.';
  }

  // Human-like execution error (tighter on takeouts, looser on draws).
  var aErr = shot.kind === 'takeout' ? 0.0045 : 0.006;
  var pErr = shot.kind === 'takeout' ? 1.1 : 1.6;
  shot.angle += CURL.gauss(aErr);
  shot.power = Math.max(5, Math.min(100, shot.power + CURL.gauss(pErr)));
  shot.spin = spin;
  return shot;
};
