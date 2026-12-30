/*
 * input.js — mouse, keyboard and touch controls.
 *   Aim:      move mouse / drag touch / ← → fine-tune
 *   Curl:     Q (left) / E (right) or the HUD buttons
 *   Deliver:  hold mouse button or SPACE to charge weight, release to throw
 *   Sweep:    shake the mouse fast, hold S, or drag fast on touch,
 *             while your stone is sliding
 *   M: mute
 * The game object receives callbacks; input knows nothing about rules.
 */
'use strict';
var CURL = window.CURL || {};

CURL.Input = {
  attach: function (canvas, game) {
    var lastX = null, lastY = null, lastT = 0;
    var pointerDown = false;

    function canvasPos(e) {
      var rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height)
      };
    }

    canvas.addEventListener('pointermove', function (e) {
      var p = canvasPos(e);
      var now = performance.now();
      if (lastX !== null && now > lastT) {
        var dist = Math.hypot(p.x - lastX, p.y - lastY);
        var speed = dist / ((now - lastT) / 1000); // px per second
        // Fast scrubbing = sweeping. 900 px/s ≈ full intensity.
        if (speed > 260) game.onSweepActivity(Math.min(1, speed / 1100));
      }
      lastX = p.x; lastY = p.y; lastT = now;
      game.onAim(CURL.Render.toWorld(p.x, p.y));
    });

    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      CURL.Audio.init();
      pointerDown = true;
      var p = canvasPos(e);
      game.onAim(CURL.Render.toWorld(p.x, p.y));
      game.onChargeStart();
    });
    function release() {
      if (!pointerDown) return;
      pointerDown = false;
      game.onChargeRelease();
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', function () { lastX = lastY = null; });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    var spaceDown = false;
    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      var k = e.key.toLowerCase();
      if (k === 'q') game.onSpin(-1);
      else if (k === 'e') game.onSpin(1);
      else if (k === 'arrowleft') { game.onAimNudge(-1); e.preventDefault(); }
      else if (k === 'arrowright') { game.onAimNudge(1); e.preventDefault(); }
      else if (k === 's') game.onSweepKey(true);
      else if (k === 'm') game.onMute();
      else if (k === ' ') {
        e.preventDefault();
        if (!spaceDown) { spaceDown = true; CURL.Audio.init(); game.onChargeStart(); }
      }
    });
    window.addEventListener('keyup', function (e) {
      var k = e.key.toLowerCase();
      if (k === 's') game.onSweepKey(false);
      else if (k === ' ') { spaceDown = false; game.onChargeRelease(); }
    });
  }
};
