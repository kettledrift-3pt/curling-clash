/*
 * audio.js — all sound is synthesized with WebAudio (no audio files).
 *   rumble : looping filtered noise, gain follows the sliding stone's speed
 *   clack  : short granite-on-granite knock, volume by impact speed
 *   sweep  : brushed-ice swish while sweeping
 *   chime  : little two-note jingle when an end is scored
 * Audio starts on the first user gesture (browser autoplay policy).
 * Master volume is capped so the rumble never drowns the clack of a takeout.
 */
'use strict';
var CURL = window.CURL || {};

CURL.Audio = {
  ctx: null, muted: false, rumbleGain: null, sweepGain: null,

  init: function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    var ctx = this.ctx = new AC();

    // Shared noise buffer (2 s of white noise).
    var len = ctx.sampleRate * 2;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    // Stone rumble: low-passed noise.
    var rumble = ctx.createBufferSource(); rumble.buffer = buf; rumble.loop = true;
    var rFilter = ctx.createBiquadFilter(); rFilter.type = 'lowpass'; rFilter.frequency.value = 320;
    this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0;
    rumble.connect(rFilter).connect(this.rumbleGain).connect(ctx.destination);
    rumble.start();

    // Sweeping: band-passed noise, brighter.
    var sweep = ctx.createBufferSource(); sweep.buffer = buf; sweep.loop = true;
    sweep.playbackRate.value = 1.7;
    var sFilter = ctx.createBiquadFilter(); sFilter.type = 'bandpass';
    sFilter.frequency.value = 2400; sFilter.Q.value = 0.7;
    this.sweepGain = ctx.createGain(); this.sweepGain.gain.value = 0;
    sweep.connect(sFilter).connect(this.sweepGain).connect(ctx.destination);
    sweep.start();
  },

  /* Called every frame with the delivered stone's speed and sweep intensity. */
  update: function (stoneSpeed, sweepIntensity) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    var rumble = this.muted ? 0 : Math.min(0.13, stoneSpeed * 0.03);
    var sweep = this.muted ? 0 : sweepIntensity * 0.10;
    this.rumbleGain.gain.setTargetAtTime(rumble, t, 0.08);
    this.sweepGain.gain.setTargetAtTime(sweep, t, 0.05);
  },

  clack: function (impactSpeed) {
    if (!this.ctx || this.muted) return;
    var ctx = this.ctx, t = ctx.currentTime;
    var vol = Math.min(0.7, 0.12 + impactSpeed * 0.22);
    // Granite knock: two short resonant pings + a noise tick.
    [1180, 1870].forEach(function (freq, i) {
      var osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq * (0.97 + Math.random() * 0.06);
      g.gain.setValueAtTime(vol * (i ? 0.45 : 0.8), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.16);
    });
    var tick = ctx.createBufferSource(); tick.buffer = this.noiseBuf;
    var tf = ctx.createBiquadFilter(); tf.type = 'highpass'; tf.frequency.value = 3000;
    var tg = ctx.createGain();
    tg.gain.setValueAtTime(vol * 0.6, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    tick.connect(tf).connect(tg).connect(ctx.destination);
    tick.start(t); tick.stop(t + 0.06);
  },

  release: function () { // soft whoosh as the stone leaves the hand
    if (!this.ctx || this.muted) return;
    var ctx = this.ctx, t = ctx.currentTime;
    var src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(1400, t + 0.25);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.10, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t); src.stop(t + 0.4);
  },

  chime: function (happy) {
    if (!this.ctx || this.muted) return;
    var ctx = this.ctx, t = ctx.currentTime;
    var notes = happy ? [659.25, 987.77] : [392.0, 311.13];
    notes.forEach(function (freq, i) {
      var osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.value = freq;
      var start = t + i * 0.16;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);
      osc.connect(g).connect(ctx.destination);
      osc.start(start); osc.stop(start + 0.6);
    });
  },

  toggleMute: function () {
    this.muted = !this.muted;
    if (this.muted) this.update(0, 0);
    return this.muted;
  }
};
