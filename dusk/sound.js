import { lineClear } from "./combat.js";

// The four buses share a short reflection tail and a limiter. Sources are
// scheduled against audio time, even if multiple simulation ticks arrive at once.
export function sound(settings) {
  let ac,
    noise,
    step = 0,
    last = 0,
    sliding = false,
    land = 0,
    motif = 0,
    drop = 0,
    traffic = 0,
    phrase = 0;
  const bus = {};
  function levels() {
    for (const name in bus) {
      const volume = Math.min(1, Math.max(0, settings[name] ?? 0.5));
      if (bus[name].gain.value !== volume) bus[name].gain.setTargetAtTime(volume, ac.currentTime, 0.024);
    }
  }
  function start() {
    if (ac) {
      if (ac.state === "suspended") ac.resume();
      return;
    }
    if (!window.AudioContext) return;
    ac = new AudioContext();
    const limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
    function fill(buffer, c, fade) {
      const a = buffer.getChannelData(c);
      for (let j = 0; j < a.length; j++) a[j] = (2 * Math.random() - 1) * (1 - j / a.length) ** fade;
    }
    fill(noise, 0, 0);
    const echo = ac.createConvolver(),
      tail = ac.createBuffer(2, ac.sampleRate * 0.49, ac.sampleRate);
    fill(tail, 0, 4);
    fill(tail, 1, 4);
    echo.buffer = tail;
    const wet = ac.createGain();
    wet.gain.value = 0.2;
    echo.connect(wet).connect(limiter);
    for (const name of ["music", "ambient", "sfx", "ui"]) {
      const mix = (bus[name] = ac.createGain());
      mix.gain.value = settings[name] ?? 0.5;
      mix.connect(limiter);
      if (name !== "ui") mix.connect(echo);
    }
    // Air between buildings and high-frequency leaf rustle.
    for (const [frequency, volume, pan] of [
      [280, 0.17, -0.3],
      [3300, 0.016, 0.4],
    ]) {
      const src = ac.createBufferSource(),
        f = ac.createBiquadFilter(),
        g = ac.createGain(),
        st = ac.createStereoPanner();
      src.buffer = noise;
      src.loop = true;
      f.type = "bandpass";
      f.Q.value = 0.72;
      f.frequency.value = frequency;
      g.gain.value = volume;
      st.pan.value = pan;
      src.connect(f).connect(g).connect(st).connect(bus.ambient);
      const drift = ac.createOscillator(),
        amount = ac.createGain();
      amount.gain.value = 0.26 * volume;
      drift.frequency.value = frequency === 280 ? 0.08 : 0.173;
      drift.connect(amount).connect(g.gain);
      drift.start();
      src.start();
    }
  }
  function voice(channel, pan = 0, gain = 1, blocked = false) {
    const out = ac.createStereoPanner();
    out.pan.value = Math.max(-1, Math.min(1, pan));
    if (blocked) {
      const f = ac.createBiquadFilter();
      f.frequency.value = 920;
      out.connect(f).connect(bus[channel]);
    } else out.connect(bus[channel]);
    return (hz, end, duration, volume, wave = "sine", delay = 0, attack = 0.004) => {
      const when = ac.currentTime + delay;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(volume * gain, when + attack);
      g.gain.exponentialRampToValueAtTime(0.00001, when + duration);
      g.connect(out);
      const hiss = wave === "noise",
        src = hiss ? ac.createBufferSource() : ac.createOscillator();
      let pitch;
      if (hiss) {
        const f = ac.createBiquadFilter();
        f.type = "bandpass";
        f.Q.value = 0.84;
        src.buffer = noise;
        src.connect(f).connect(g);
        pitch = f.frequency;
      } else {
        src.type = wave;
        src.connect(g);
        pitch = src.frequency;
      }
      pitch.setValueAtTime(hz, when);
      pitch.exponentialRampToValueAtTime(end, when + duration);
      src.start(when);
      src.stop(when + duration + 0.01);
    };
  }
  function play(kind, data, p, boxes) {
    if (!ac) return;
    const enemy = data?.enemy;
    let pan = 0,
      gain = 1,
      blocked = false;
    if (enemy && p && ["warn", "attack", "hurt"].includes(kind)) {
      const dx = enemy.x - p.x,
        dz = enemy.z - p.z,
        d = Math.hypot(dx, dz);
      pan = (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / Math.max(1, d);
      blocked =
        boxes &&
        !lineClear(
          { x: p.x, y: p.y + p.eye, z: p.z },
          { x: enemy.x, y: enemy.y + enemy.h * 0.78, z: enemy.z },
          boxes,
        );
      gain = ((blocked ? 0.65 : 1) * 12) / (12 + d);
    }
    const note = voice(["hover", "click", "level"].includes(kind) ? "ui" : "sfx", pan, gain, blocked);
    const dust = (hz, end, len, vol, delay) => note(hz, end, len, vol, "noise", delay);
    switch (kind) {
      case "shot": {
        const heavy = data?.slot === 2;
        dust(5600, 400, heavy ? 0.42 : 0.14, 0.37);
        note(heavy ? 162 : 274, 45, heavy ? 0.55 : 0.17, 0.47, "triangle");
        note(heavy ? 1680 : 970, 127, heavy ? 0.32 : 0.11, 0.14);
        break;
      }
      case "hit":
        dust(7500, 3200, 0.062, 0.28);
        note(1490, 910, 0.07, 0.15);
        break;
      case "break":
        dust(2700, 6900, 0.31, 0.29);
        for (let j = 0; j < 6; j++) note(2340 + j * 173, 950, 0.2, 0.1, "sine", j * 0.014);
        break;
      case "kill":
        note(145, 36, 0.42, 0.43);
        note(784, 784, 0.26, 0.19);
        note(1174, 1174, 0.39, 0.18, "sine", 0.057);
        break;
      case "reload":
      case "switch":
        dust(720, 2200, 0.13, 0.3);
        dust(6000, 910, 0.14, 0.31, kind === "reload" ? 0.47 : 0.09);
        note(340, 110, 0.083, 0.19, "triangle", kind === "reload" ? 0.48 : 0.099);
        break;
      case "charge":
        note(105, 1350, 0.48, 0.16, "triangle", 0, 0.34);
        dust(500, 5400, 0.45, 0.09);
        break;
      case "hurt":
        note(185, 41, 0.44, 0.59, "triangle");
        dust(1100, 820, 0.34, 0.58);
        break;
      case "warn": {
        const freq = { Hound: 280, Anchor: 730, Bastion: 370, Wisp: 920, Sentinel: 570 }[enemy?.type] || 510;
        note(freq, freq * 2, 0.35, 0.39, "triangle", 0, 0.09);
        note(freq * 1.3, freq * 1.8, 0.25, 0.23, "sine", 0.16);
        break;
      }
      case "attack":
        note(740, 96, 0.31, 0.38, "sawtooth");
        dust(2800, 270, 0.31, 0.44);
        break;
      case "evade":
        dust(3700, 600, 0.29, 0.14);
        note(523, 784, 0.21, 0.12);
        note(1046, 1046, 0.27, 0.09, "sine", 0.067);
        break;
      case "chargePulse":
        note(58, 163, 0.77, 0.21, "triangle");
        break;
      case "pulseTick":
        note(660, 830, 0.14, 0.2, "triangle");
        break;
      case "pulse":
        note(145, 33, 0.48, 0.46, "triangle");
        dust(2400, 110, 0.56, 0.32);
        if (data?.bonus) note(660, 1320, 0.39, 0.21);
        break;
      case "dash":
        dust(4700, 170, 0.45, 0.42);
        note(79, 320, 0.24, 0.15);
        break;
      case "hover":
        note(872, 1050, 0.068, 0.048);
        break;
      case "click":
        note(600, 370, 0.13, 0.12, "triangle");
        dust(3800, 920, 0.06, 0.15);
        break;
      case "loss":
      case "win":
      case "capture":
      case "level":
      case "regen": {
        const phrase = {
          loss: [293, 220, 147, 110],
          win: [294, 440, 554, 660, 880],
          capture: [440, 660, 880],
          level: [659, 880, 1318],
          regen: [440, 554],
        }[kind];
        phrase.forEach((f, i) => note(f, f, 0.89, kind === "regen" ? 0.053 : 0.16, "sine", i * 0.092, 0.022));
      }
    }
  }
  function update(p, t, mode) {
    if (!ac) return;
    levels();
    if (t < last) drop = traffic = motif = 0;
    last = t;
    if (t > drop) {
      drop = t + 0.42 + Math.random() * 1.7;
      const splash = voice("ambient", Math.random() * 1.8 - 0.9);
      const f = 500 + Math.random() * 740;
      splash(f, f * 1.8, 0.105, 0.04);
      splash(3900, 1100, 0.15, 0.055, "noise");
    }
    if (t > traffic) {
      traffic = t + 7 + Math.random() * 9;
      voice("ambient", -0.44)(230, 137, 2.8, 0.22, "noise", 0, 1.25);
      const bird = voice("ambient", 0.59);
      for (let n = 0; n < 3; n++) bird(2710, 3100, 0.14, 0.014, "sine", 1.5 + n * 0.21, 0.032);
    }
    if (mode !== "raid" && t > motif) {
      motif = t + 3.8;
      const chord = [
        [146.83, 220, 329.63, 440],
        [123.47, 185, 293.66, 370],
        [98, 146.83, 246.94, 440],
        [110, 164.81, 293.66, 329.63],
      ][phrase++ % 4];
      chord.forEach((f, i) => {
        const key = voice("music", i * 0.25 - 0.375);
        key(f, f, 5.8, 0.115, "sine", i * 0.23, 0.48);
        key(f * 2.002, f * 2, 2.8, 0.033, "sine", i * 0.23, 0.016);
      });
    }
    if (!p || mode !== "raid") return;
    const phase = Math.floor(p.bob / Math.PI);
    if ((phase !== step && p.ground) || p.land > land) {
      const foot = voice("sfx", phase % 2 ? 0.17 : -0.17, p.sprint ? 1 : 0.72);
      const high = p.y > 0.1;
      foot(138, 54, 0.16, 0.16);
      foot(high ? 1600 : 630, 210, 0.18, 0.21, "noise");
      foot(high ? 2800 : 4400, 1260, 0.135, 0.09, "noise", 0.026);
    }
    if (p.slide && !sliding) voice("sfx")(1750, 400, 0.55, 0.27, "noise");
    step = phase;
    sliding = p.slide;
    land = p.land;
  }
  return { start, play, update };
}
