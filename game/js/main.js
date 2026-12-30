/*
 * main.js — match state machine and UI wiring.
 *
 * Match: 8 ends, each team delivers 8 stones per end, alternating.
 * The team without the hammer throws first; the hammer (last stone) goes to
 * the team that did NOT score in the previous end (blank end: hammer stays).
 * Scoring: only the team with the stone closest to the button scores, one
 * point per stone closer than the opponent's best.
 * Player = Red, AI = Yellow.
 */
'use strict';
var CURL = window.CURL || {};

(function () {
  var TOTAL_ENDS = 8, STONES_PER_END = 8;
  var canvas = document.getElementById('game');
  var g = canvas.getContext('2d');

  var st = {
    phase: 'aim',              // aim | sliding | aiWait | banner | over
    end: 1,
    scores: { red: [], yellow: [] },   // per-end points
    hammer: 'red',
    turn: 'yellow',            // who delivers next (non-hammer first)
    thrown: { red: 0, yellow: 0 },
    stones: [],
    activeStone: null,
    aim: { angle: 0, power: 0, spin: 1, charging: false, dir: 1 },
    sweep: 0, sweepKey: false,
    message: '', messageUntil: 0,
    shotRock: null,
    aiTimer: 0, aiShot: null,
    demoFreeze: false
  };
  window.__game = st; // handy for debugging / automated checks

  /* ---------------- helpers ---------------- */
  function total(team) {
    return st.scores[team].reduce(function (a, b) { return a + b; }, 0);
  }
  function say(msg, ms) {
    st.message = msg;
    st.messageUntil = performance.now() + (ms || 2600);
  }
  function liveStones() { return st.stones.filter(function (s) { return !s.removed; }); }
  function updateShotRock() {
    var inHouse = liveStones()
      .filter(function (s) { return CURL.distToButton(s) <= CURL.SHEET.houseR + CURL.SHEET.stoneR; })
      .sort(function (a, b) { return CURL.distToButton(a) - CURL.distToButton(b); });
    st.shotRock = inHouse.length ? inHouse[0] : null;
  }

  /* ---------------- UI ---------------- */
  var endsTable = document.getElementById('endsTable');
  var statusEl = document.getElementById('status');
  var stonesLeftEl = document.getElementById('stonesLeft');
  var powerFill = document.getElementById('powerFill');
  var powerPct = document.getElementById('powerPct');
  var sweepVal = document.getElementById('sweepVal');

  function renderScoreboard() {
    var html = '<tr><th></th>';
    for (var e = 1; e <= TOTAL_ENDS; e++) {
      html += '<th' + (e === st.end && st.phase !== 'over' ? ' class="cur"' : '') + '>' + e + '</th>';
    }
    html += '<th>Total</th></tr>';
    ['red', 'yellow'].forEach(function (team) {
      html += '<tr><td class="teamname"><span class="dot ' + team + '"></span>' +
        (team === 'red' ? 'You (Red)' : 'AI (Yellow)') +
        (st.hammer === team ? ' 🔨' : '') + '</td>';
      for (var e = 1; e <= TOTAL_ENDS; e++) {
        var v = st.scores[team][e - 1];
        html += '<td' + (e === st.end && st.phase !== 'over' ? ' class="cur"' : '') + '>' +
          (v === undefined ? '·' : v) + '</td>';
      }
      html += '<td class="total">' + total(team) + '</td></tr>';
    });
    endsTable.innerHTML = html;
  }

  function renderStatus() {
    var who = st.turn === 'red'
      ? '<span class="turn-red">● Your throw</span>'
      : '<span class="turn-yellow">● Yellow to throw</span>';
    if (st.phase === 'sliding') who = st.activeStone && st.activeStone.team === 'red'
      ? '<span class="turn-red">● Stone sliding — SWEEP!</span>'
      : '<span class="turn-yellow">● Yellow stone sliding…</span>';
    if (st.phase === 'over') who = 'Match over';
    statusEl.innerHTML = 'End ' + Math.min(st.end, TOTAL_ENDS) + ' / ' + TOTAL_ENDS +
      ' &nbsp;·&nbsp; ' + who +
      ' &nbsp;·&nbsp; Hammer: ' + (st.hammer === 'red' ? 'You 🔨' : 'Yellow 🔨');
    var pips = '';
    ['red', 'yellow'].forEach(function (team) {
      pips += (team === 'red' ? 'You ' : ' &nbsp; Yellow ');
      for (var i = 0; i < STONES_PER_END; i++) {
        pips += '<span class="pip ' + team + (i < st.thrown[team] ? ' spent' : '') + '"></span>';
      }
    });
    stonesLeftEl.innerHTML = pips;
  }

  function refreshUI() { renderScoreboard(); renderStatus(); }

  /* ---------------- flow ---------------- */
  function startMatch() {
    st.end = 1;
    st.scores = { red: [], yellow: [] };
    st.hammer = 'red';
    hideBanner();
    startEnd();
    say('End 1 — you have the hammer 🔨', 3000);
  }

  function startEnd() {
    st.stones = [];
    st.thrown = { red: 0, yellow: 0 };
    st.activeStone = null;
    st.shotRock = null;
    CURL.Render.trail.length = 0;
    CURL.Render.particles.length = 0;
    st.turn = st.hammer === 'red' ? 'yellow' : 'red'; // non-hammer throws first
    beginTurn();
  }

  function beginTurn() {
    st.sweep = 0;
    if (st.turn === 'red') {
      st.phase = 'aim';
      st.aim.power = 0; st.aim.charging = false;
    } else {
      st.phase = 'aiWait';
      st.aiShot = CURL.chooseAiShot({
        stones: st.stones,
        stonesLeft: {
          red: STONES_PER_END - st.thrown.red,
          yellow: STONES_PER_END - st.thrown.yellow
        },
        hammer: st.hammer
      });
      st.aiTimer = performance.now() + 1100;
      say(st.aiShot.label, 2000);
    }
    refreshUI();
  }

  function deliver(team, angle, power, spin) {
    var S = CURL.SHEET;
    var stone = CURL.makeStone(team, S.hackX, 0);
    var v = CURL.speedForPower(power);
    stone.vx = Math.cos(angle) * v;
    stone.vy = Math.sin(angle) * v;
    stone.spin = spin;
    stone.angle = spin * 0.6;
    stone.moving = true;
    st.stones.push(stone);
    st.activeStone = stone;
    st.thrown[team]++;
    st.phase = 'sliding';
    st.sweep = 0;
    CURL.Audio.release();
    refreshUI();
  }

  function onStoneSettled() {
    var S = CURL.SHEET;
    var stone = st.activeStone;
    // Hog-line rule: a delivered stone that stops short of the hog line
    // without touching another stone is removed from play.
    if (stone && !stone.removed && !stone.touched && stone.x < S.hogX) {
      stone.removed = true;
      say('Short of the hog line — stone removed!', 2600);
    }
    st.activeStone = null;
    updateShotRock();

    var thrownTotal = st.thrown.red + st.thrown.yellow;
    if (thrownTotal >= STONES_PER_END * 2) { scoreEnd(); return; }
    st.turn = st.turn === 'red' ? 'yellow' : 'red';
    beginTurn();
  }

  function scoreEnd() {
    var S = CURL.SHEET;
    var inHouse = liveStones()
      .filter(function (s) { return CURL.distToButton(s) <= S.houseR + S.stoneR; })
      .sort(function (a, b) { return CURL.distToButton(a) - CURL.distToButton(b); });

    var redPts = 0, yellowPts = 0, scorer = null;
    if (inHouse.length) {
      scorer = inHouse[0].team;
      var oppBest = Infinity;
      inHouse.forEach(function (s) {
        if (s.team !== scorer) oppBest = Math.min(oppBest, CURL.distToButton(s));
      });
      var pts = inHouse.filter(function (s) {
        return s.team === scorer && CURL.distToButton(s) < oppBest;
      }).length;
      if (scorer === 'red') redPts = pts; else yellowPts = pts;
    }
    st.scores.red[st.end - 1] = redPts;
    st.scores.yellow[st.end - 1] = yellowPts;
    // Hammer passes to the team that did not score; blank end keeps it.
    if (scorer) st.hammer = scorer === 'red' ? 'yellow' : 'red';

    var title, text;
    if (!scorer) {
      title = 'Blank end';
      text = 'No stones in the house. Hammer stays with ' +
        (st.hammer === 'red' ? 'you' : 'Yellow') + '.';
    } else if (scorer === 'red') {
      title = 'You score ' + redPts + '! 🎉';
      text = 'End ' + st.end + ' goes to Red. Yellow takes the hammer next end.';
      CURL.Audio.chime(true);
    } else {
      title = 'Yellow scores ' + yellowPts;
      text = 'End ' + st.end + ' goes to Yellow. You take the hammer next end. 🔨';
      CURL.Audio.chime(false);
    }
    text += '<br>Score: You ' + total('red') + ' — ' + total('yellow') + ' Yellow';

    if (st.end >= TOTAL_ENDS) {
      st.phase = 'over';
      var rt = total('red'), yt = total('yellow');
      title = rt > yt ? '🏆 You win the match!' : rt < yt ? 'Yellow wins the match' : '🤝 It\'s a tie!';
      text = 'Final score after ' + TOTAL_ENDS + ' ends:<br><b>You ' + rt +
        ' — ' + yt + ' Yellow</b>';
      showBanner(title, text, 'Play again', startMatch);
    } else {
      st.phase = 'banner';
      showBanner(title, text, 'Start end ' + (st.end + 1), function () {
        st.end++;
        hideBanner();
        startEnd();
        say('End ' + st.end + ' — hammer: ' + (st.hammer === 'red' ? 'you 🔨' : 'Yellow 🔨'), 2600);
      });
    }
    refreshUI();
  }

  /* ---------------- banner ---------------- */
  var banner = document.getElementById('banner');
  var bannerBtn = document.getElementById('bannerBtn');
  var bannerAction = null;
  function showBanner(title, html, btnLabel, action) {
    document.getElementById('bannerTitle').textContent = title;
    document.getElementById('bannerText').innerHTML = html;
    bannerBtn.textContent = btnLabel;
    bannerAction = action;
    banner.style.display = 'flex';
  }
  function hideBanner() { banner.style.display = 'none'; bannerAction = null; }
  bannerBtn.addEventListener('click', function () {
    CURL.Audio.init();
    if (bannerAction) bannerAction();
  });

  /* ---------------- input callbacks ---------------- */
  var game = {
    onAim: function (world) {
      if (st.phase !== 'aim' || st.aim.charging) return;
      var S = CURL.SHEET;
      var ang = Math.atan2(world.y, Math.max(world.x - S.hackX, 0.5));
      st.aim.angle = Math.max(-0.16, Math.min(0.16, ang));
    },
    onAimNudge: function (dir) {
      if (st.phase !== 'aim') return;
      st.aim.angle = Math.max(-0.16, Math.min(0.16, st.aim.angle + dir * 0.0022));
    },
    onSpin: function (spin) {
      st.aim.spin = spin;
      document.getElementById('spinL').classList.toggle('active', spin < 0);
      document.getElementById('spinR').classList.toggle('active', spin > 0);
    },
    onChargeStart: function () {
      if (st.phase !== 'aim') return;
      st.aim.charging = true;
      st.aim.power = 0;
      st.aim.dir = 1;
    },
    onChargeRelease: function () {
      if (st.phase !== 'aim' || !st.aim.charging) return;
      st.aim.charging = false;
      if (st.aim.power < 6) { st.aim.power = 0; return; } // tap = cancel
      deliver('red', st.aim.angle, st.aim.power, st.aim.spin);
      say('Sweep to carry it farther!', 1800);
    },
    onSweepActivity: function (intensity) {
      if (st.phase === 'sliding' && st.activeStone && st.activeStone.team === 'red') {
        st.sweep = Math.max(st.sweep, intensity);
      }
    },
    onSweepKey: function (down) { st.sweepKey = down; },
    onMute: function () { toggleMute(); }
  };
  CURL.Input.attach(canvas, game);
  game.onSpin(1);

  function toggleMute() {
    CURL.Audio.init();
    var muted = CURL.Audio.toggleMute();
    document.getElementById('muteBtn').textContent = muted ? '🔇 Muted' : '🔊 Sound';
  }
  document.getElementById('muteBtn').addEventListener('click', toggleMute);
  document.getElementById('restartBtn').addEventListener('click', function () {
    CURL.Audio.init(); startMatch();
  });
  document.getElementById('spinL').addEventListener('click', function () { game.onSpin(-1); });
  document.getElementById('spinR').addEventListener('click', function () { game.onSpin(1); });

  /* ---------------- main loop ---------------- */
  var lastT = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;

    // Charge meter ping-pongs while held.
    if (st.phase === 'aim' && st.aim.charging) {
      st.aim.power += st.aim.dir * dt * 58;
      if (st.aim.power >= 100) { st.aim.power = 100; st.aim.dir = -1; }
      if (st.aim.power <= 0) { st.aim.power = 0; st.aim.dir = 1; }
    }
    powerFill.style.width = (st.phase === 'aim' ? st.aim.power : 0) + '%';
    powerPct.textContent = Math.round(st.phase === 'aim' ? st.aim.power : 0) + '%';

    // AI delivers after a short think.
    if (st.phase === 'aiWait' && now >= st.aiTimer) {
      deliver('yellow', st.aiShot.angle, st.aiShot.power, st.aiShot.spin);
    }

    // Sweeping intensity: mouse scrubbing sets it, S key holds it, else decay.
    if (st.sweepKey && st.phase === 'sliding' &&
        st.activeStone && st.activeStone.team === 'red') {
      st.sweep = Math.min(1, st.sweep + dt * 3.2);
    } else if (st.phase === 'sliding' && st.activeStone && st.activeStone.team === 'yellow') {
      // AI sweepers work a draw/guard home, ease off on a takeout.
      var spd = CURL.stoneSpeed(st.activeStone);
      var want = (st.aiShot && st.aiShot.kind === 'takeout') ? 0.15
        : (spd < 2.4 ? 0.34 : 0.15);
      st.sweep += (want - st.sweep) * Math.min(1, dt * 2.5);
    } else {
      st.sweep = Math.max(0, st.sweep - dt * 1.6);
    }
    sweepVal.textContent = st.phase === 'sliding'
      ? (st.sweep > 0.66 ? 'HARD! 🔥' : st.sweep > 0.3 ? 'sweeping' : st.sweep > 0.05 ? 'light' : '—')
      : '—';

    // Physics.
    if (!st.demoFreeze && CURL.anyMoving(st.stones)) {
      CURL.stepPhysics(st.stones, dt, st.activeStone, st.sweep, function (type, data) {
        if (type === 'clack') {
          CURL.Audio.clack(data.speed);
          CURL.Render.spawnSpray(data.x, data.y, Math.min(26, 6 + data.speed * 9), 0.9);
          updateShotRock();
        } else if (type === 'removed') {
          say(data.reason === 'side' ? 'Out the side — stone removed!'
                                     : 'Through the house — stone removed!', 2200);
        }
      });
      if (st.phase === 'sliding' && !CURL.anyMoving(st.stones)) onStoneSettled();
    }

    var activeSpeed = st.activeStone && st.activeStone.moving
      ? CURL.stoneSpeed(st.activeStone) : 0;
    CURL.Audio.update(activeSpeed, st.phase === 'sliding' ? st.sweep : 0);

    CURL.Render.draw(g, st);
  }

  /* ---------------- demo scenes (for screenshots / preview) ---------------- */
  function placeStone(team, x, y, angle) {
    var s = CURL.makeStone(team, x, y);
    s.angle = angle || 0;
    st.stones.push(s);
    return s;
  }
  function setupDemo(kind) {
    st.demoFreeze = true;
    st.end = 4;
    st.scores = { red: [2, 0, 1], yellow: [0, 1, 0] };
    st.hammer = 'red';
    st.thrown = { red: 5, yellow: 5 };
    st.turn = 'red';
    // Stones around the house + guards.
    placeStone('red', 17.25, 0.28, 0.4);
    placeStone('yellow', 17.75, -0.42, 1.2);
    placeStone('red', 16.75, -0.75, 2.1);
    placeStone('yellow', 18.1, 0.65, 0.9);
    placeStone('yellow', 16.4, 0.95, 1.7);
    placeStone('red', 14.3, 0.12, 0.2);      // centre guard
    placeStone('yellow', 13.4, -1.05, 2.8);  // corner guard
    updateShotRock();

    if (kind === 'cover') {
      // Red stone sliding in with sweepers working and a glossy trail.
      var s = placeStone('red', 12.7, -0.18, 0.5);
      s.moving = true; s.vx = 1.9; s.vy = 0.05; s.spin = 1;
      st.activeStone = s;
      st.phase = 'sliding';
      st.sweep = 0.92;
      for (var i = 0; i < 90; i++) {
        CURL.Render.addTrail(8.0 + i * 0.052, -0.30 + i * 0.0016 + Math.sin(i / 6) * 0.05);
      }
      CURL.Render.spawnSpray(13.15, -0.15, 30, 0.7);
      say('SWEEP! SWEEP! 🔥', 60000);
    } else if (kind === 'aim') {
      st.phase = 'aim';
      st.aim.angle = -0.028; st.aim.power = 62; st.aim.spin = 1;
      say('Draw to the button…', 60000);
    } else if (kind === 'takeout') {
      var t = placeStone('red', 16.98, -0.30, 0.3);
      t.moving = true; t.vx = 2.6; t.vy = -0.12;
      st.activeStone = t;
      st.phase = 'sliding';
      st.sweep = 0.2;
      CURL.Render.spawnSpray(17.2, -0.38, 42, 1.15);
      say('Takeout! 💥', 60000);
    } else if (kind === 'score') {
      st.phase = 'banner';
      st.scores.red[3] = 2; st.scores.yellow[3] = 0;
      showBanner('You score 2! 🎉',
        'End 4 goes to Red. Yellow takes the hammer next end.<br>Score: You 5 — 1 Yellow',
        'Start end 5', function () {});
    }
    refreshUI();
  }

  var demo = (location.hash.match(/demo=(\w+)/) || [])[1];
  if (demo) setupDemo(demo);
  else startMatch();

  requestAnimationFrame(frame);
})();
