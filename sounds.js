/* ===== sounds.js — ретро-звуки через Web Audio API (без внешних mp3) ===== */
(function () {
  'use strict';

  let ctx = null, master = null, noiseBuf = null;
  let enabled = true;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = enabled ? 0.55 : 0;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function getNoise() {
    if (noiseBuf) return noiseBuf;
    const len = ctx.sampleRate;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  // Тон с частотной огибающей
  function tone(o) {
    if (!enabled || !ensure()) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const dur = o.dur || 0.2;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f0 || 440, t0);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + dur);
    const g = ctx.createGain();
    const vol = Math.max(0.0001, (o.vol || 0.3));
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter.type || 'lowpass';
      f.frequency.value = o.filter.f || 1000;
      f.Q.value = o.filter.q || 0.7;
      node.connect(f); node = f;
    }
    node.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  // Шум через фильтр с частотной огибающей
  function noise(o) {
    if (!enabled || !ensure()) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const dur = o.dur || 0.1;
    const src = ctx.createBufferSource();
    src.buffer = getNoise();
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f0 || 1000, t0);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t0 + dur);
    f.Q.value = o.q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, o.vol || 0.3), t0 + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0, Math.random() * 0.5); src.stop(t0 + dur + 0.05);
  }

  const Sfx = {
    resume() { ensure(); },
    isEnabled() { return enabled; },
    setEnabled(v) {
      enabled = !!v;
      if (master) master.gain.value = enabled ? 0.55 : 0;
    },
    toggle() { Sfx.setEnabled(!enabled); return enabled; },

    // v — множитель громкости (0..1), для звуков других игроков по расстоянию
    step(v = 1) {
      const p = 0.9 + Math.random() * 0.25;
      noise({ type: 'lowpass', f0: 1400 * p, f1: 500, dur: 0.06, vol: 0.22 * v });
      tone({ type: 'triangle', f0: 130 * p, f1: 70, dur: 0.07, vol: 0.18 * v });
    },
    jump(v = 1) {
      tone({ type: 'triangle', f0: 240, f1: 620, dur: 0.16, vol: 0.28 * v });
      tone({ type: 'sine', f0: 480, f1: 900, dur: 0.1, vol: 0.1 * v, delay: 0.04 });
    },
    swoosh(v = 1) {
      noise({ type: 'bandpass', f0: 500, f1: 2800, q: 1.2, dur: 0.2, vol: 0.4 * v });
    },
    lunge(v = 1) {
      noise({ type: 'bandpass', f0: 300, f1: 3600, q: 1.5, dur: 0.32, vol: 0.5 * v });
      tone({ type: 'sawtooth', f0: 180, f1: 420, dur: 0.18, vol: 0.12 * v, filter: { type: 'lowpass', f: 1200 } });
    },
    hit(v = 1) {
      tone({ type: 'square', f0: 700, f1: 180, dur: 0.1, vol: 0.28 * v });
      noise({ type: 'highpass', f0: 2000, dur: 0.06, vol: 0.3 * v });
    },
    boing(v = 1) {
      tone({ type: 'sine', f0: 200, f1: 520, dur: 0.07, vol: 0.35 * v });
      tone({ type: 'sine', f0: 520, f1: 240, dur: 0.22, vol: 0.3 * v, delay: 0.07 });
    },
    // Легендарный "OOF"
    oof(v = 1) {
      tone({ type: 'sawtooth', f0: 190, f1: 300, dur: 0.11, vol: 0.4 * v, filter: { type: 'lowpass', f: 750, q: 2 } });
      tone({ type: 'sawtooth', f0: 300, f1: 110, dur: 0.2, vol: 0.4 * v, delay: 0.1, filter: { type: 'lowpass', f: 600, q: 2 } });
      tone({ type: 'square', f0: 150, f1: 70, dur: 0.28, vol: 0.12 * v, delay: 0.04, filter: { type: 'lowpass', f: 400 } });
      noise({ type: 'highpass', f0: 2800, dur: 0.11, vol: 0.16 * v, delay: 0.24 });
    },
    build(v = 1) {
      for (let i = 0; i < 3; i++) {
        noise({ type: 'bandpass', f0: 900, f1: 400, q: 2, dur: 0.07, vol: 0.35 * v, delay: i * 0.08 });
        tone({ type: 'square', f0: 160 - i * 15, f1: 90, dur: 0.08, vol: 0.2 * v, delay: i * 0.08 });
      }
    },
    // Открытие банки + питьё
    sip(v = 1) {
      tone({ type: 'square', f0: 1800, f1: 900, dur: 0.05, vol: 0.12 * v });
      noise({ type: 'highpass', f0: 4500, dur: 0.55, vol: 0.28 * v, delay: 0.05 });
      tone({ type: 'sine', f0: 170, f1: 110, dur: 0.12, vol: 0.25 * v, delay: 0.6 });
      tone({ type: 'sine', f0: 160, f1: 100, dur: 0.12, vol: 0.25 * v, delay: 0.78 });
    },
    // Звон начисления Tix
    ding(v = 1) {
      tone({ type: 'sine', f0: 1320, f1: 1320, dur: 0.18, vol: 0.2 * v });
      tone({ type: 'sine', f0: 1760, f1: 1760, dur: 0.25, vol: 0.18 * v, delay: 0.08 });
    },
    click(v = 1) {
      tone({ type: 'square', f0: 900, f1: 600, dur: 0.03, vol: 0.1 * v });
    },
    // --- Шаг 3: новые звуки (Rocket Launcher, Paintball, Speed Pad, бейджи, ошибки) ---
    boom(v = 1) {
      noise({ type: 'lowpass', f0: 1800, f1: 120, q: 0.8, dur: 0.7, vol: 0.7 * v });
      tone({ type: 'sine', f0: 110, f1: 30, dur: 0.6, vol: 0.55 * v });
      tone({ type: 'sawtooth', f0: 220, f1: 50, dur: 0.35, vol: 0.2 * v, filter: { type: 'lowpass', f: 500 } });
    },
    rocket(v = 1) {
      noise({ type: 'bandpass', f0: 400, f1: 1800, q: 1, dur: 0.45, vol: 0.4 * v });
      tone({ type: 'sawtooth', f0: 140, f1: 320, dur: 0.3, vol: 0.15 * v, filter: { type: 'lowpass', f: 900 } });
    },
    pop(v = 1) {
      tone({ type: 'sine', f0: 900, f1: 200, dur: 0.08, vol: 0.35 * v });
      noise({ type: 'highpass', f0: 3000, dur: 0.04, vol: 0.2 * v });
    },
    splat(v = 1) {
      noise({ type: 'bandpass', f0: 700, f1: 250, q: 0.9, dur: 0.12, vol: 0.35 * v });
    },
    pad(v = 1) {
      tone({ type: 'triangle', f0: 300, f1: 1000, dur: 0.22, vol: 0.25 * v });
      tone({ type: 'sine', f0: 600, f1: 1500, dur: 0.18, vol: 0.12 * v, delay: 0.05 });
    },
    fanfare(v = 1) {
      [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', f0: f, f1: f, dur: 0.18, vol: 0.13 * v, delay: i * 0.11 }));
      tone({ type: 'triangle', f0: 1047, f1: 1047, dur: 0.5, vol: 0.18 * v, delay: 0.46 });
    },
    error(v = 1) {
      tone({ type: 'square', f0: 220, f1: 120, dur: 0.18, vol: 0.18 * v });
    },
    lava(v = 1) {
      noise({ type: 'lowpass', f0: 900, f1: 200, q: 1, dur: 0.3, vol: 0.4 * v });
      tone({ type: 'sawtooth', f0: 180, f1: 60, dur: 0.3, vol: 0.2 * v, filter: { type: 'lowpass', f: 500 } });
    }
  };

  // Разблокировка аудио по первому жесту
  const unlock = () => { ensure(); };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  window.Sfx = Sfx;
})();
