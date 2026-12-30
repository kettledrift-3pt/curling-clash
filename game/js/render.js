/*
 * render.js — canvas drawing: arena, pebbled ice, house, stones, sweepers,
 * aim preview, sweep trails and ice-spray particles.
 * The ice sheet (texture, lines, house rings) is pre-rendered once to an
 * offscreen canvas; each frame only dynamic objects are drawn.
 */
'use strict';
var CURL = window.CURL || {};

CURL.Render = {
  W: 1240, H: 560,
  scale: 54,               // px per metre
  ox: 56, oy: 280,         // screen position of world origin (0,0)
  iceCanvas: null,
  particles: [],
  trail: [],               // sweep trail points {x,y,life} in world coords

  wx: function (x) { return this.ox + x * this.scale; },
  wy: function (y) { return this.oy + y * this.scale; },
  toWorld: function (px, py) {
    return { x: (px - this.ox) / this.scale, y: (py - this.oy) / this.scale };
  },

  /* ---------- static ice sheet ---------- */
  buildIce: function () {
    var S = CURL.SHEET, c = document.createElement('canvas');
    c.width = this.W; c.height = this.H;
    var g = c.getContext('2d');

    // Arena surround: dark floor + crowd speckle top/bottom.
    var floor = g.createLinearGradient(0, 0, 0, this.H);
    floor.addColorStop(0, '#12283f'); floor.addColorStop(0.5, '#1a3a5c'); floor.addColorStop(1, '#0d1f33');
    g.fillStyle = floor; g.fillRect(0, 0, this.W, this.H);
    var crowdCols = ['#33506e', '#40648a', '#2a4560', '#52779c', '#6b87a5'];
    for (var i = 0; i < 1500; i++) {
      var cy = Math.random() < 0.5 ? Math.random() * 118 : this.H - Math.random() * 118;
      g.fillStyle = crowdCols[(Math.random() * crowdCols.length) | 0];
      g.beginPath(); g.arc(Math.random() * this.W, cy, 2.4 + Math.random() * 2.2, 0, 7); g.fill();
    }

    // Sheet slab with soft shadow.
    var x0 = this.wx(S.xMin), x1 = this.wx(S.xMax);
    var y0 = this.wy(-S.halfWidth), y1 = this.wy(S.halfWidth);
    g.save();
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 26; g.shadowOffsetY = 8;
    var ice = g.createLinearGradient(0, y0, 0, y1);
    ice.addColorStop(0, '#cfe6f4'); ice.addColorStop(0.28, '#eaf5fc');
    ice.addColorStop(0.55, '#f4fafd'); ice.addColorStop(0.8, '#e2f0f9'); ice.addColorStop(1, '#c3dcee');
    g.fillStyle = ice;
    g.beginPath(); g.roundRect(x0, y0, x1 - x0, y1 - y0, 10); g.fill();
    g.restore();

    g.save();
    g.beginPath(); g.roundRect(x0, y0, x1 - x0, y1 - y0, 10); g.clip();

    // Pebbled-ice speckle + skate scratches.
    for (i = 0; i < 5200; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(150,190,220,.35)';
      g.fillRect(x0 + Math.random() * (x1 - x0), y0 + Math.random() * (y1 - y0), 1.6, 1.6);
    }
    g.strokeStyle = 'rgba(170,205,230,.45)'; g.lineWidth = 1;
    for (i = 0; i < 130; i++) {
      var sx = x0 + Math.random() * (x1 - x0), sy = y0 + Math.random() * (y1 - y0);
      var len = 20 + Math.random() * 90, ang = (Math.random() - 0.5) * 0.35;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); g.stroke();
    }
    // Long glossy reflection streaks.
    for (i = 0; i < 7; i++) {
      var ry = y0 + (i + 0.5) * (y1 - y0) / 7;
      var grad = g.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,.20)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(x0, ry - 5, x1 - x0, 10);
    }

    // House: blue 12ft, white 8ft, red 4ft, white button.
    var hx = this.wx(S.teeX), hy = this.wy(0);
    var rings = [[1.83, '#2e6fb7'], [1.22, '#f7fbfd'], [0.61, '#d7263d'], [0.15, '#f7fbfd']];
    rings.forEach(function (r) {
      g.fillStyle = r[1];
      g.beginPath(); g.arc(hx, hy, r[0] * CURL.Render.scale, 0, 7); g.fill();
      g.strokeStyle = 'rgba(20,50,80,.25)'; g.lineWidth = 1.5; g.stroke();
    });

    // Lines: centre (dashed), tee, hog (red), back, sidelines, hack.
    g.strokeStyle = 'rgba(90,130,170,.55)'; g.lineWidth = 2; g.setLineDash([10, 8]);
    g.beginPath(); g.moveTo(x0, hy); g.lineTo(x1, hy); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(90,130,170,.7)';
    g.beginPath(); g.moveTo(hx, y0); g.lineTo(hx, y1); g.stroke();               // tee line
    g.strokeStyle = '#d7263d'; g.lineWidth = 5;
    var hogPx = this.wx(S.hogX);
    g.beginPath(); g.moveTo(hogPx, y0); g.lineTo(hogPx, y1); g.stroke();          // hog line
    g.strokeStyle = 'rgba(60,90,130,.8)'; g.lineWidth = 3;
    var backPx = this.wx(S.backX);
    g.beginPath(); g.moveTo(backPx, y0); g.lineTo(backPx, y1); g.stroke();        // back line
    g.strokeStyle = '#5b84a8'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(x0, y0, x1 - x0, y1 - y0, 10); g.stroke();         // sidelines

    // Hack (delivery foothold) + delivery guide dots.
    g.fillStyle = '#33475e';
    g.beginPath(); g.roundRect(this.wx(S.hackX) - 16, hy - 13, 12, 26, 3); g.fill();
    g.fillStyle = 'rgba(90,130,170,.5)';
    for (i = 1; i <= 5; i++) {
      g.beginPath(); g.arc(this.wx(S.hackX + i * 1.6), hy, 2.2, 0, 7); g.fill();
    }
    g.restore();

    // Side boards with lettering.
    g.fillStyle = '#0e2c4a';
    g.fillRect(x0, y0 - 26, x1 - x0, 22); g.fillRect(x0, y1 + 4, x1 - x0, 22);
    g.fillStyle = '#7fd4ff'; g.font = '700 14px "Segoe UI", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    var words = 'CURLING CLASH  ·  SWEEP HARD  ·  HOUSE PARTY  ·  CURLING CLASH  ·  SWEEP HARD';
    g.fillText(words, this.W / 2, y0 - 15);
    g.fillText(words, this.W / 2, y1 + 15);

    this.iceCanvas = c;
  },

  /* ---------- particles & sweep trail ---------- */
  spawnSpray: function (x, y, n, power) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = (0.3 + Math.random()) * power;
      this.particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.5 + Math.random() * 0.5, max: 1, r: 1 + Math.random() * 2.4
      });
    }
    if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
  },
  addTrail: function (x, y) {
    this.trail.push({ x: x, y: y, life: 1 });
    if (this.trail.length > 260) this.trail.shift();
  },

  /* ---------- one stone ---------- */
  drawStone: function (g, s, highlight) {
    var S = CURL.SHEET;
    var x = this.wx(s.x), y = this.wy(s.y), r = 0.225 * this.scale; // slightly oversized for readability
    // Shadow + reflection.
    g.fillStyle = 'rgba(30,60,95,.30)';
    g.beginPath(); g.ellipse(x + 3, y + r * 0.55, r * 1.02, r * 0.42, 0, 0, 7); g.fill();
    // Granite body.
    var body = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
    body.addColorStop(0, '#fdfefe'); body.addColorStop(0.55, '#c9d4dc'); body.addColorStop(1, '#7e8f9c');
    g.fillStyle = body;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(40,60,80,.55)'; g.lineWidth = 1.4; g.stroke();
    // Running band.
    g.strokeStyle = 'rgba(90,110,130,.65)'; g.lineWidth = 2.4;
    g.beginPath(); g.arc(x, y, r * 0.82, 0, 7); g.stroke();
    // Coloured handle, rotated with the stone's spin.
    var col = s.team === 'red' ? '#d7263d' : '#f2c618';
    var dark = s.team === 'red' ? '#8f1424' : '#b78f06';
    g.save(); g.translate(x, y); g.rotate(s.angle);
    g.fillStyle = col;
    g.beginPath(); g.roundRect(-r * 0.62, -r * 0.20, r * 1.24, r * 0.40, r * 0.2); g.fill();
    g.fillStyle = dark;
    g.fillRect(-r * 0.62, r * 0.08, r * 1.24, r * 0.12);
    g.fillStyle = col;
    g.beginPath(); g.arc(0, 0, r * 0.30, 0, 7); g.fill();
    g.strokeStyle = dark; g.lineWidth = 1.2; g.stroke();
    g.restore();
    // Specular highlight.
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.beginPath(); g.ellipse(x - r * 0.38, y - r * 0.45, r * 0.22, r * 0.12, -0.6, 0, 7); g.fill();
    if (highlight) { // pulsing ring on the delivered stone
      var pulse = 1 + Math.sin(performance.now() / 160) * 0.10;
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r * 1.45 * pulse, 0, 7); g.stroke();
    }
  },

  /* Little sweeper figure beside the moving stone, broom scrubbing. */
  drawSweeper: function (g, stone, side, active, t) {
    var x = this.wx(stone.x) + 22, y = this.wy(stone.y) + side * 42;
    var bob = active ? Math.sin(t / 55) * 3 : Math.sin(t / 300 + side) * 1.2;
    var col = stone.team === 'red' ? '#d7263d' : '#e0aa00';
    // legs
    g.strokeStyle = '#22384f'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y + 6); g.lineTo(x - 6, y + 17); g.stroke();
    g.beginPath(); g.moveTo(x, y + 6); g.lineTo(x + 7, y + 16); g.stroke();
    // torso (team jacket)
    g.strokeStyle = col; g.lineWidth = 7;
    g.beginPath(); g.moveTo(x, y + 7); g.lineTo(x + 3, y - 8 + bob * 0.4); g.stroke();
    // head
    g.fillStyle = '#f2c9a0';
    g.beginPath(); g.arc(x + 4, y - 14 + bob * 0.4, 5.5, 0, 7); g.fill();
    g.fillStyle = col;
    g.beginPath(); g.arc(x + 4, y - 16 + bob * 0.4, 5.5, Math.PI, 0); g.fill();
    // arms + broom down to the ice in front of the stone
    var bx = this.wx(stone.x) + 20 + (active ? Math.sin(t / 45 + side * 2) * 9 : 0);
    var by = this.wy(stone.y) + side * 7;
    g.strokeStyle = col; g.lineWidth = 3.6;
    g.beginPath(); g.moveTo(x + 3, y - 5 + bob * 0.4); g.lineTo((x + bx) / 2, (y + by) / 2 - 4); g.stroke();
    g.strokeStyle = '#8a6a3b'; g.lineWidth = 3;
    g.beginPath(); g.moveTo((x + bx) / 2, (y + by) / 2 - 4); g.lineTo(bx, by); g.stroke();
    // broom head
    g.fillStyle = active ? '#ffd94d' : '#c8a24a';
    g.save(); g.translate(bx, by); g.rotate(side * 0.5);
    g.beginPath(); g.roundRect(-11, -3.5, 22, 7, 3); g.fill(); g.restore();
  },

  /* ---------- full frame ---------- */
  draw: function (g, st) {
    if (!this.iceCanvas) this.buildIce();
    var S = CURL.SHEET, t = performance.now();
    g.clearRect(0, 0, this.W, this.H);
    g.drawImage(this.iceCanvas, 0, 0);

    // Sweep trail: glossy melted streaks that fade.
    for (var i = this.trail.length - 1; i >= 0; i--) {
      var p = this.trail[i];
      p.life -= 0.008;
      if (p.life <= 0) { this.trail.splice(i, 1); continue; }
      g.fillStyle = 'rgba(255,255,255,' + (0.34 * p.life).toFixed(3) + ')';
      g.beginPath();
      g.ellipse(this.wx(p.x), this.wy(p.y), 15, 6.5, 0, 0, 7);
      g.fill();
    }

    // Aim preview: simulated dotted path + stop marker.
    if (st.phase === 'aim' && st.aim) {
      var sim = CURL.simulateShot(st.aim.angle, Math.max(st.aim.power, 8), st.aim.spin, S.teeX, 0);
      var ghost = CURL.makeStone('red', S.hackX, 0);
      var v = CURL.speedForPower(Math.max(st.aim.power, 8));
      ghost.vx = Math.cos(st.aim.angle) * v; ghost.vy = Math.sin(st.aim.angle) * v;
      ghost.spin = st.aim.spin; ghost.moving = true;
      var arr = [ghost], step = 0;
      g.fillStyle = 'rgba(215,38,61,.75)';
      while (ghost.moving && !ghost.removed && step < 600) {
        CURL.stepPhysics(arr, 0.045, null, 0, null);
        if (step % 4 === 0) {
          g.beginPath(); g.arc(this.wx(ghost.x), this.wy(ghost.y), 3.2, 0, 7); g.fill();
        }
        step++;
      }
      // Predicted stop ring.
      g.strokeStyle = '#d7263d'; g.lineWidth = 2.4;
      g.beginPath(); g.arc(this.wx(sim.x), this.wy(sim.y), 11, 0, 7); g.stroke();
      g.beginPath(); g.arc(this.wx(sim.x), this.wy(sim.y), 2.6, 0, 7);
      g.fillStyle = '#d7263d'; g.fill();
      // Stone waiting at the hack.
      this.drawStone(g, { team: 'red', x: S.hackX, y: 0, angle: st.aim.spin * 0.6 }, true);
      // Direction arrow.
      var ax = this.wx(S.hackX), ay = this.wy(0);
      g.strokeStyle = 'rgba(215,38,61,.9)'; g.lineWidth = 3.4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(ax + 14, ay);
      g.lineTo(ax + 14 + Math.cos(st.aim.angle) * 58, ay + Math.sin(st.aim.angle) * 58); g.stroke();
    }

    // Stones (sorted so lower ones overlap naturally).
    var stones = st.stones.filter(function (s) { return !s.removed; })
                          .sort(function (a, b) { return a.y - b.y; });
    var self = this;
    stones.forEach(function (s) { self.drawStone(g, s, s === st.activeStone && s.moving); });

    // Sweepers flank the delivered stone while it slides.
    if (st.activeStone && st.activeStone.moving && CURL.stoneSpeed(st.activeStone) > 0.35) {
      this.drawSweeper(g, st.activeStone, -1, st.sweep > 0.15, t);
      this.drawSweeper(g, st.activeStone, 1, st.sweep > 0.15, t);
      if (st.sweep > 0.15 && Math.random() < 0.75) {
        this.addTrail(st.activeStone.x + 0.42, st.activeStone.y + (Math.random() - 0.5) * 0.22);
        this.spawnSpray(st.activeStone.x + 0.4, st.activeStone.y, 2, 0.55);
      }
    }

    // Ice-spray particles.
    for (i = this.particles.length - 1; i >= 0; i--) {
      var q = this.particles[i];
      q.life -= 0.016; q.x += q.vx * 0.016; q.y += q.vy * 0.016;
      q.vx *= 0.94; q.vy *= 0.94;
      if (q.life <= 0) { this.particles.splice(i, 1); continue; }
      g.fillStyle = 'rgba(255,255,255,' + Math.min(0.95, q.life).toFixed(3) + ')';
      g.beginPath(); g.arc(this.wx(q.x), this.wy(q.y), q.r, 0, 7); g.fill();
    }

    // Shot-rock marker: crown over the stone currently counting.
    if (st.shotRock && !st.shotRock.removed) {
      var sx = this.wx(st.shotRock.x), sy = this.wy(st.shotRock.y) - 26 + Math.sin(t / 280) * 2.5;
      g.font = '17px sans-serif'; g.textAlign = 'center';
      g.fillText('👑', sx, sy);
    }

    // Centre message toast.
    if (st.message && t < st.messageUntil) {
      g.font = '700 25px "Segoe UI", sans-serif'; g.textAlign = 'center';
      var tw = g.measureText(st.message).width + 44;
      g.fillStyle = 'rgba(8,22,40,.78)';
      g.beginPath(); g.roundRect(this.W / 2 - tw / 2, 26, tw, 46, 12); g.fill();
      g.strokeStyle = 'rgba(127,212,255,.6)'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = '#eaf2fb'; g.textBaseline = 'middle';
      g.fillText(st.message, this.W / 2, 50);
    }
  }
};
