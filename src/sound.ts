import type { Sound } from "./game.ts";

let audio: AudioContext | null = null;

/** Small sounds made on the spot, so there are no files to load. Call `enable` from a click. */
export function enable() {
  audio ??= new AudioContext();
  void audio.resume();
}

export function play(sound: Sound) {
  if (!audio) return;
  const now = audio.currentTime;
  if (sound === "snap") {
    const length = 0.14;
    const noise = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 3;
    const source = new AudioBufferSourceNode(audio, { buffer: noise });
    source.connect(new GainNode(audio, { gain: 0.35 })).connect(audio.destination);
    source.start(now);
  }
  const [from, to, volume, length] = {
    snap: [190, 48, 0.4, 0.25],
    attach: [540, 380, 0.09, 0.08],
    coin: [880, 1320, 0.08, 0.12],
  }[sound] as [number, number, number, number];
  const tone = new OscillatorNode(audio, { type: "triangle", frequency: from });
  const gain = new GainNode(audio, { gain: volume });
  tone.frequency.exponentialRampToValueAtTime(to, now + length);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  tone.stop(now + length);
}
