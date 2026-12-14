// A soft mallet melody over sustained open fifths. Schedule against the audio clock.
const chords = [
  [50, 57, 61, 66],
  [45, 52, 59, 61],
  [47, 54, 57, 62],
  [43, 50, 57, 59],
  [42, 49, 57, 61],
  [43, 50, 54, 59],
  [40, 47, 55, 62],
  [45, 52, 59, 64],
];
const phrase = [78, 81, 85, 88, 86, 81, 83, 78, 76, 74, 78, 81, 83, 81, 76, 73];
let beat = 0,
  next = 0,
  context: AudioContext,
  master: GainNode;
function note(key: number, at: number, len: number, level: number, pad = false) {
  const f = 440 * 2 ** ((key - 69) / 12);
  const oscillator = context.createOscillator(),
    env = context.createGain();
  oscillator.frequency.value = f;
  oscillator.type = pad ? "sine" : "triangle";
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(level, at + (pad ? 0.68 : 0.014));
  env.gain.exponentialRampToValueAtTime(0.0001, at + len);
  oscillator.connect(env).connect(master);
  oscillator.start(at);
  oscillator.stop(at + len + 0.02);
}
function schedule() {
  if (next < context.currentTime) next = context.currentTime + 0.05;
  while (next < context.currentTime + 0.45) {
    const bar = Math.floor(beat / 8) % 8,
      n = beat % 8,
      chord = chords[bar];
    if (!n) chord.forEach((k, i) => note(k - (i ? 0 : 12), next, 5, 0.034, true));
    if (n === 0 || n === 3 || n === 6) note(phrase[bar * 2 + (n ? 1 : 0)] + (n === 6 ? -12 : 0), next, 2.9, 0.041);
    if (n !== 7) note(chord[[0, 1, 2, 3, 2, 1, 2][n]] + (n === 4 ? 12 : 0), next, 1.82, 0.022);
    beat++;
    next += 0.37;
  }
}
export function music(on: boolean) {
  if (!window.AudioContext) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.connect(context.destination);
    const delay = context.createDelay(),
      feedback = context.createGain();
    delay.delayTime.value = 0.555;
    feedback.gain.value = 0.21;
    master.connect(delay).connect(feedback);
    feedback.connect(delay);
    feedback.connect(context.destination);
    schedule();
    window.setInterval(schedule, 180);
  }
  void context.resume();
  master.gain.setTargetAtTime(on ? 1 : 0, context.currentTime, 0.06);
}
