/**
 * The music of the welcome intro. It is an original piece, played by the browser itself (Web Audio), so there is no
 * song file to download and nobody's song to license.
 *
 * The bars line up with the scenes in intro.tsx: a swell, two bars for each scene, and the big chord as
 * "Welcome to MADP" appears.
 */
export type Tune = 'story' | 'hello';

export const BAR = 2.3;
const BEAT = BAR / 4;
/** The swell before the first bar. */
export const SWELL = 1.3;
/** The bar on which the welcome begins, and when that is. */
export const WELCOME_BAR = 13;
export const WELCOME_AT = SWELL + WELCOME_BAR * BAR;

type Chord = 'D' | 'A' | 'Bm' | 'Fm' | 'G';
const CHORD: Record<
  Chord,
  { bass: number; notes: number[]; tune: [beat: number, note: number, beats: number][] }
> = {
  D: {
    bass: 38,
    notes: [62, 66, 69],
    tune: [
      [0, 78, 1],
      [1, 81, 0.5],
      [1.5, 78, 0.5],
      [2, 74, 1.5],
      [3.5, 76, 0.5],
    ],
  },
  A: {
    bass: 33,
    notes: [61, 64, 69],
    tune: [
      [0, 76, 1.5],
      [1.5, 73, 0.5],
      [2, 69, 1.5],
      [3.5, 71, 0.5],
    ],
  },
  Bm: {
    bass: 35,
    notes: [62, 66, 71],
    tune: [
      [0, 74, 1],
      [1, 78, 0.5],
      [1.5, 76, 0.5],
      [2, 74, 1],
      [3, 71, 1],
    ],
  },
  Fm: {
    bass: 30,
    notes: [61, 66, 69],
    tune: [
      [0, 73, 1.5],
      [1.5, 76, 0.5],
      [2, 73, 2],
    ],
  },
  G: {
    bass: 31,
    notes: [62, 67, 71],
    tune: [
      [0, 74, 1],
      [1, 79, 0.5],
      [1.5, 78, 0.5],
      [2, 74, 1],
      [3, 71, 1],
    ],
  },
};
/** 0 rest, 1 pads, 2 adds the pulse, 3 the melody and drums, 4 everything. */
const BARS: [Chord, number][] = [
  ['D', 1],
  ['G', 1],
  ['Bm', 2],
  ['A', 2],
  ['D', 3],
  ['A', 3],
  ['Bm', 3],
  ['Fm', 3],
  ['G', 4],
  ['A', 4],
  ['Bm', 4],
  ['G', 4],
  ['A', 4],
  ['D', 4],
  ['A', 4],
  ['Bm', 4],
  ['G', 4],
  ['D', 2],
  ['A', 2],
  ['G', 1],
  ['D', 1],
];

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** The instruments, on any audio context: the page's own, or an offline one in a check. */
export function band(cx: BaseAudioContext, out: AudioNode) {
  const noise = cx.createBuffer(1, cx.sampleRate * 2, cx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const hall = cx.createBuffer(2, Math.floor(cx.sampleRate * 2.4), cx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = hall.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  const gain = (v: number, to: AudioNode) => {
    const g = cx.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
    const n = cx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(to);
    return n;
  };
  const glue = cx.createDynamicsCompressor();
  glue.threshold.value = -16;
  glue.ratio.value = 4;
  glue.connect(out);
  const dry = gain(0.8, glue);
  const room = cx.createConvolver();
  room.buffer = hall;
  room.connect(gain(0.55, glue));
  const wet = gain(1, room);
  // Echo for the plucked notes.
  const echo = cx.createDelay(1);
  echo.delayTime.value = BEAT * 0.75;
  echo.connect(gain(0.32, echo));
  echo.connect(gain(0.35, dry));
  // Strings, and a choir singing "aah": the same notes through the shape of an open mouth.
  const strings = filter('lowpass', 1100, 0.4, gain(0.5, dry));
  strings.connect(wet);
  const mouth = gain(1.5, wet);
  mouth.connect(dry);
  const choir = gain(1, filter('bandpass', 760, 6, mouth));
  choir.connect(filter('bandpass', 1150, 8, gain(0.6, mouth)));
  choir.connect(filter('bandpass', 2600, 10, gain(0.25, mouth)));

  const tone = (type: OscillatorType, f: number, at: number, end: number, to: AudioNode, detune = 0) => {
    const o = cx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(to);
    o.start(at);
    o.stop(end);
    return o;
  };
  /** A note that starts at once and dies away. */
  const struck = (at: number, peak: number, fade: number, to: AudioNode) => {
    const g = gain(0, to);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + fade);
    return g;
  };
  const hiss = (
    at: number,
    peak: number,
    fade: number,
    type: BiquadFilterType,
    f: number,
    to: AudioNode = dry,
  ) => {
    const s = cx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.connect(filter(type, f, 0.8, struck(at, peak, fade, to)));
    s.start(at, Math.random());
    s.stop(at + fade);
  };

  const kit = {
    pad(notes: number[], at: number, long: number, level: number) {
      const end = at + long + 0.7;
      for (const to of [strings, choir]) {
        const g = gain(0, to);
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level * 0.11, at + 0.35);
        g.gain.setValueAtTime(level * 0.11, at + long);
        g.gain.linearRampToValueAtTime(0, end);
        for (const n of notes) {
          tone('sawtooth', hz(n), at, end, g, to === choir ? 4 : -7);
          tone('sawtooth', hz(to === choir ? n + 12 : n - 12), at, end, g, 8);
        }
      }
    },
    pluck(note: number, at: number, level: number) {
      const g = struck(at, level, 0.45, dry);
      g.connect(echo);
      tone('triangle', hz(note), at, at + 0.5, g);
    },
    bell(note: number, at: number, beats: number, level: number) {
      const fade = Math.max(0.6, beats * BEAT * 1.6);
      const g = struck(at, level, fade, dry);
      g.connect(echo);
      g.connect(wet);
      tone('triangle', hz(note), at, at + fade, g);
      tone('sine', hz(note + 12), at, at + fade, g);
      tone('sine', hz(note) * 3.01, at, at + 0.3, struck(at, level * 0.25, 0.28, dry));
    },
    bass(note: number, at: number, beats: number, level: number) {
      const fade = beats * BEAT;
      const g = struck(at, level, fade, dry);
      tone('sine', hz(note), at, at + fade, g);
      tone('sawtooth', hz(note + 12), at, at + fade, filter('lowpass', 420, 0.7, gain(0.35, g)));
    },
    kick(at: number, level: number) {
      const o = tone('sine', 120, at, at + 0.3, struck(at, level, 0.28, dry));
      o.frequency.setValueAtTime(130, at);
      o.frequency.exponentialRampToValueAtTime(46, at + 0.09);
    },
    clap(at: number, level: number) {
      hiss(at, level, 0.16, 'bandpass', 1700);
      hiss(at, level * 0.5, 0.2, 'bandpass', 1500, wet);
    },
    hat: (at: number, level: number) => hiss(at, level, 0.05, 'highpass', 8000),
    crash(at: number, level: number) {
      hiss(at, level, 2.2, 'highpass', 4500);
      kit.kick(at, 0.8);
    },
    /** Wind that rises into the next bar. */
    rise(at: number, long: number, level: number) {
      const s = cx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      const g = gain(0, dry);
      const f = filter('bandpass', 300, 1.2, g);
      f.frequency.setValueAtTime(300, at);
      f.frequency.exponentialRampToValueAtTime(5000, at + long);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(level, at + long);
      g.gain.linearRampToValueAtTime(0, at + long + 0.06);
      s.connect(f);
      s.start(at);
      s.stop(at + long + 0.1);
    },
    bar(n: number, at: number) {
      const b = BARS[n];
      if (!b) return;
      const [name, power] = b;
      const { bass, notes, tune } = CHORD[name];
      const last = n === BARS.length - 1;
      kit.pad(notes, at, last ? BAR * 1.6 : BAR, [0, 0.8, 0.7, 0.5, 0.65][power]!);
      if (last) kit.bell(74, at, 6, 0.14);
      if (power === 1) kit.bass(bass, at, last ? 7 : 4, 0.24);
      if (power >= 2) {
        const up = [
          notes[0]!,
          notes[1]!,
          notes[2]!,
          notes[0]! + 12,
          notes[2]!,
          notes[1]! + 12,
          notes[2]!,
          notes[1]!,
        ];
        up.forEach((p, i) => kit.pluck(p + 12, at + (i * BEAT) / 2, power === 2 ? 0.13 : 0.09));
      }
      if (power === 2) kit.bass(bass, at, 4, 0.28);
      if (power >= 3) {
        for (let i = 0; i < 8; i++) kit.bass(i % 4 === 3 ? bass + 12 : bass, at + (i * BEAT) / 2, 0.5, 0.3);
        for (const [beat, note, beats] of tune) {
          kit.bell(note, at + beat * BEAT, beats, 0.22);
          if (power === 4 && n >= WELCOME_BAR) kit.bell(note - 12, at + beat * BEAT, beats, 0.12);
        }
        for (let i = 0; i < 4; i++) {
          if (power === 4 || i % 2 === 0) kit.kick(at + i * BEAT, 0.62);
          if (i % 2) kit.clap(at + i * BEAT, 0.4);
        }
        for (let i = 0; i < 8; i++) kit.hat(at + (i * BEAT) / 2, i % 2 ? 0.2 : 0.1);
      }
      if (n === 3) kit.rise(at + BAR / 2, BAR / 2, 0.12);
      if (n === WELCOME_BAR - 1) {
        kit.rise(at, BAR, 0.2);
        for (let i = 0; i < 8; i++) kit.clap(at + BAR / 2 + (i * BEAT) / 4, 0.04 + i * 0.018);
      }
      if (n === 4 || n === 10 || n === WELCOME_BAR) kit.crash(at, n === WELCOME_BAR ? 0.2 : 0.1);
    },
    /** The short greeting at a later sign-in: up the chord, then the choir. */
    hello(at: number) {
      [62, 66, 69, 74, 78].forEach((n, i) => kit.bell(n, at + i * 0.13, 1, 0.16));
      kit.rise(at, 0.65, 0.08);
      kit.pad(CHORD.G.notes, at + 0.65, 1.1, 1);
      kit.bass(CHORD.G.bass, at + 0.65, 2, 0.26);
      kit.pad([...CHORD.D.notes, 74], at + 1.8, 1.7, 1);
      kit.bass(CHORD.D.bass, at + 1.8, 3.5, 0.3);
      (
        [
          [0.65, 79],
          [0.95, 78],
          [1.25, 76],
          [1.8, 81],
          [2.4, 86],
        ] as const
      ).forEach(([t, n]) => kit.bell(n, at + t, 1.5, 0.18));
    },
  };
  return kit;
}

const LEVEL = 0.8;
const PREF = 'madp_music';
/** Remembered in this browser. */
export const musicWanted = () => localStorage.getItem(PREF) !== 'off';
export const saveMusicWanted = (on: boolean) => localStorage.setItem(PREF, on ? 'on' : 'off');

export type Music = { stop: (seconds?: number) => void };

/**
 * Starts the tune `from` seconds into the film. Resolves to null when the browser holds sound back until the admin
 * clicks something (it does on a page opened without a click); try again from a click then.
 */
export async function playMusic(tune: Tune, from: () => number): Promise<Music | null> {
  let cx: AudioContext;
  try {
    cx = new AudioContext();
  } catch {
    return null;
  }
  if (cx.state !== 'running') {
    // A blocked resume() stays unanswered, so it gets a moment and no more.
    await Promise.race([cx.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 250))]);
    if ((cx.state as AudioContextState) !== 'running') {
      void cx.close();
      return null;
    }
  }
  const master = cx.createGain();
  master.gain.value = LEVEL;
  master.connect(cx.destination);
  const kit = band(cx, master);
  const zero = cx.currentTime + 0.06 - from();
  let timer = 0;
  if (tune === 'hello') {
    if (from() < 1) kit.hello(cx.currentTime + 0.06);
  } else {
    if (from() < 0.4) {
      kit.rise(zero + from(), SWELL, 0.1);
      kit.pad([50, 57, 62], zero + from(), SWELL, 0.8);
    }
    let next = Math.max(0, Math.ceil((from() - SWELL - 0.15) / BAR));
    // Bars are written a little ahead, so a busy page never makes the music stumble.
    const write = () => {
      while (next < BARS.length && zero + SWELL + next * BAR < cx.currentTime + 2.6) {
        kit.bar(next, Math.max(cx.currentTime + 0.02, zero + SWELL + next * BAR));
        next++;
      }
    };
    write();
    timer = window.setInterval(write, 500);
  }
  return {
    stop(seconds = 0.3) {
      window.clearInterval(timer);
      const t = cx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(LEVEL, t);
      master.gain.linearRampToValueAtTime(0, t + seconds);
      window.setTimeout(() => void cx.close(), seconds * 1000 + 100);
    },
  };
}
