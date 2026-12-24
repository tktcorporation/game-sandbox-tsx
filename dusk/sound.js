import { gear, lineClear } from "./combat.js";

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
    phrase = 0,
    equipment;
  // A charge and a reload both schedule sounds ahead of time. Duck their
  // common output on interruption, including clicks that have yet to play.
  function releaseEquipment() {
    if (!equipment) return;
    const { gate } = equipment;
    gate.gain.setTargetAtTime(0, ac.currentTime, 0.004);
    equipment = undefined;
  }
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
  function voice(channel, pan = 0, gain = 1, blocked = false, destination = bus[channel]) {
    const out = ac.createStereoPanner();
    out.pan.value = Math.max(-1, Math.min(1, pan));
    if (blocked) {
      const f = ac.createBiquadFilter();
      f.frequency.value = 920;
      out.connect(f).connect(destination);
    } else out.connect(destination);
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
    if (enemy && p && ["dispatch", "uplink", "warn", "swell", "attack", "hurt", "mend", "restore"].includes(kind)) {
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
    if (["reload", "charge", "cancel", "switch", "shot", "win", "loss"].includes(kind)) releaseEquipment();
    let target;
    if (kind === "reload" || kind === "charge") {
      target = ac.createGain();
      target.connect(bus.sfx);
      equipment = { gate: target, kind };
    }
    const note = voice(
      ["rise", "pass", "search", "hover", "click", "level", "publish", "back", "press", "land"].includes(kind) ? "ui" : "sfx",
      pan,
      gain,
      blocked,
      target,
    );
    const dust = (hz, end, len, vol, delay) => note(hz, end, len, vol, "noise", delay);
    switch (kind) {
      case "dispatch":
        note(920, 620, 0.14, 0.14, "sine");
        note(620, 440, 0.22, 0.12, "sine", 0.16);
        break;
      case "uplink":
        note(540, 760, 0.11, 0.13, "triangle");
        note(760, 1140, 0.14, 0.11, "triangle", 0.13);
        break;
      case "shot": {
        const heavy = data?.slot === 2;
        const power = heavy ? Math.min(1, Math.max(0, data.power ?? 1)) : 1;
        const remaining = data?.ammo ?? p?.ammo;
        const low = remaining <= (heavy ? 1 : 5);
        const pitch = low ? 1.05 : 1;
        dust(5600, 400, heavy ? 0.42 : 0.14, 0.37 * power);
        note(
          heavy ? 241 - 79 * power : 274 * pitch,
          45,
          heavy ? 0.55 * power : 0.17,
          0.47 * power,
          "triangle",
        );
        note(heavy ? 1680 : 970 * pitch, 127, heavy ? 0.32 * power : 0.11, 0.14);
        if (heavy) {
          note(103, 38, 0.48 * power, 0.24 * power, "sine", 0.016);
          note(3200, 510, 0.21 * power, 0.075 * power, "triangle", 0.02);
          if (power >= 0.99) note(1244, 622, 0.36, 0.083, "sine", 0.036);
        }
        // Falling residual chime as the cell empties, with a distinct dry latch on zero.
        if (low) {
          const f = 900 + remaining * 120;
          note(f, f * 0.985, 0.13, 0.087, "triangle", 0.046);
          if (!remaining) {
            dust(4900, 810, 0.085, 0.3, 0.058);
            note(368, 158, 0.105, 0.14, "triangle", 0.062);
          }
        }
        break;
      }
      case "link": {
        const base = data.index ? 988 : 659;
        note(base, base, 0.28, 0.22);
        note(base * 1.5, base * 1.5, 0.37, 0.14, "sine", 0.065);
        if (data.index) note(base * 2, base * 2, 0.48, 0.09, "sine", 0.12);
        break;
      }
      case "counter":
        dust(5600, 710, 0.19, 0.28);
        note(1790, 370, 0.22, 0.23, "triangle");
        note(880, 1320, 0.18, 0.17, "sine", 0.07);
        break;
      case "wave":
        dust(900, 120, 0.42, 0.42);
        note(98, 44, 0.44, 0.5, "triangle");
        break;
      case "gates":
        note(392, 392, 0.5, 0.13, "triangle");
        note(587, 587, 0.55, 0.12, "triangle", 0.09);
        break;
      case "enter":
        dust(500, 5200, 0.34, 0.3);
        note(294, 880, 0.36, 0.16, "sine");
        note(1175, 1175, 0.4, 0.1, "sine", 0.2);
        break;
      case "spark":
        dust(data.mod === "burst" ? 1100 : 6400, data.mod === "burst" ? 90 : 2100, data.mod === "burst" ? 0.4 : 0.16, data.mod === "burst" ? 0.45 : 0.24);
        if (data.mod === "drain") note(520, 1040, 0.22, 0.14, "sine");
        break;
      // A power cell: it winds up, and ends in the robot's hands or in the player's.
      case "swell":
        note(90, 720, 2.1, 0.2, "sawtooth");
        note(180, 1440, 2.1, 0.12, "triangle");
        for (let j = 0; j < 9; j++) note(1320, 1320, 0.05, 0.1, "square", 2.1 * (1 - (1 - j / 9) ** 1.8));
        break;
      case "shell":
        dust(2600, 50, 0.7, 0.8);
        note(150, 28, 0.6, 0.6, "triangle");
        break;
      case "erupt":
        dust(7200, 60, 0.9, 0.85);
        note(98, 26, 0.8, 0.7, "triangle");
        note(1568, 196, 0.5, 0.24, "sawtooth");
        for (let j = 0; j < 4; j++) note(1175 * [1, 1.26, 1.5, 2][j], 900, 0.4, 0.11, "sine", 0.05 * j);
        break;
      // The run's parts: each its own voice, laid over the shot.
      case "ray":
        note(1480, 640, 0.09, 0.05, "triangle", 0.012);
        break;
      case "lance":
        note(2350, 330, 0.24, 0.11, "sawtooth");
        dust(7800, 2600, 0.2, 0.13);
        break;
      case "arc":
        note(1900 + 900 * Math.random(), 420, 0.09, 0.09, "square");
        dust(8200, 5200, 0.07, 0.16, 0.01);
        break;
      case "stick": {
        const f = 420 * 1.13 ** (data.n || 1);
        note(f, f, 0.06, 0.13, "square");
        break;
      }
      case "blast":
        dust(1500, 60, 0.6, 0.75);
        note(120, 30, 0.55, 0.62, "triangle");
        note(330, 52, 0.26, 0.2, "sawtooth");
        break;
      case "chill":
        note(2100 + 1500 * (data.chill || 0), 2300 + 1500 * (data.chill || 0), 0.05, 0.05);
        break;
      case "freeze":
        for (let j = 0; j < 5; j++) note(2093 * [1, 1.26, 1.5, 1.89, 2][j], 1800, 0.42, 0.09, "sine", j * 0.028);
        dust(9000, 3000, 0.3, 0.25);
        break;
      case "steal":
        note(330, 1320, 0.32, 0.15, "triangle");
        note(1320, 1320, 0.2, 0.1, "sine", 0.3);
        break;
      case "crew":
        note(880, 300, 0.09, 0.1, "square");
        break;
      case "mend":
        note(660, 990, 0.18, 0.4, "sine");
        note(990, 1320, 0.12, 0.4, "sine", 0.12);
        break;
      case "restore":
        note(523, 523, 0.2, 0.12, "triangle");
        note(784, 784, 0.24, 0.16, "triangle", 0.09);
        dust(5200, 2400, 0.12, 0.16);
        break;
      case "sever":
        dust(4200, 260, 0.34, 0.42);
        note(196, 41, 0.38, 0.4);
        note(1320, 210, 0.42, 0.17, "sawtooth", 0.03);
        note(1760, 1760, 0.22, 0.13, "sine", 0.05);
        break;
      case "hit":
        // A shot on the closed chest plate rings dull instead of biting.
        if (data?.plated) {
          dust(1900, 700, 0.05, 0.2);
          note(410, 300, 0.09, 0.14, "triangle");
          break;
        }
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
      case "reload": {
        const time = gear[data?.slot || 1].refill;
        dust(720, 2200, 0.13, 0.25);
        dust(6000, 910, 0.14, 0.31, time * 0.28);
        note(340, 110, 0.083, 0.19, "triangle", time * 0.29);
        note(290, 72, 0.23, 0.095, "triangle", time * 0.33);
        dust(900, 4200, 0.22, 0.2, time * 0.58);
        dust(5900, 640, 0.1, 0.37, time * 0.72);
        note(225, 94, 0.14, 0.22, "triangle", time * 0.73);
        note(622, 623, 0.15, 0.08, "sine", time * 0.83);
        note(932, 933, 0.14, 0.072, "sine", time * 0.89);
        break;
      }
      case "cancel":
        dust(2200, 390, 0.095, 0.2);
        note(320, 142, 0.075, 0.09, "triangle");
        break;
      case "switch":
        dust(720, 2200, 0.13, 0.3);
        dust(6000, 910, 0.14, 0.31, 0.09);
        note(340, 110, 0.083, 0.19, "triangle", 0.099);
        break;
      case "charge": {
        const { windup, minimum } = gear[2];
        note(105, 1350, windup + 0.04, 0.14, "triangle", 0, windup * 0.96);
        note(212, 1320, windup + 0.04, 0.09, "sine", 0, windup * 0.93);
        note(500, 5400, windup, 0.16, "noise", 0, windup * 0.81);
        // Mark the first instant at which releasing will produce a pulse.
        note(1318, 1318, 0.105, 0.105, "sine", windup * minimum);
        break;
      }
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
        if (enemy?.type === "Hound") {
          const duration = Math.max(0.09, Math.min(0.31, (enemy.rushLeft ?? 4) / 17));
          // Short leg-drive clacks followed by the rush of air.
          dust(3600, 490, 0.098, 0.38);
          note(240, 90, 0.12, 0.2, "triangle", 0.025);
          note(125, 410, duration, 0.21, "sawtooth", 0, duration * 0.45);
          note(450, 4600, duration + 0.09, 0.42, "noise", 0.02, duration * 0.61);
          break;
        }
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
      case "search":
        note(127, 205, 0.28, 0.085, "sine", 0, 0.06);
        dust(470, 1650, 0.32, 0.1, 0);
        break;
      case "rise":
        note(360, 1800, 0.45, 0.18, "noise", 0, 0.12);
        note(82, 164, 0.36, 0.12, "sine", 0, 0.08);
        note(990, 985, 0.2, 0.034, "sine", 0.19);
        break;
      case "pass":
        voice("ui", 0.39)(650, 1600, 0.17, 0.15, "noise", 0, 0.035);
        voice("ui", -0.39)(1500, 340, 0.23, 0.15, "noise", 0.045, 0.045);
        note(158, 81, 0.19, 0.11);
        break;
      case "press":
        dust(940, 320, 0.046, 0.1);
        break;
      case "back":
        note(492, 215, 0.095, 0.1, "triangle");
        break;
      case "land":
        note(164, 51, 0.17, 0.26);
        dust(3900, 570, 0.12, 0.12);
        break;
      case "publish":
        note(385, 523, 0.15, 0.1);
        note(784, 784, 0.22, 0.11, "sine", 0.08);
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
    if (equipment && (mode !== "raid" || !p?.[equipment.kind])) releaseEquipment();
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
