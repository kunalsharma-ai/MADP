'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Volume2, VolumeX } from 'lucide-react';
import { introSeenAction } from '@/app/look-actions';
import { BrandLogo } from './brand-logo';
import { BAR, musicWanted, playMusic, saveMusicWanted, SWELL, WELCOME_AT, type Music } from './intro-music';
import { MadpLogo } from './madp-logo';
import { btn } from './ui';

type Panel = 't2o' | 'mfr' | 'mho';
const PANELS: Record<Panel, { name: string; line: string; tags: string[]; wash: string; light: string }> = {
  t2o: {
    name: 'Turn2Opinion',
    line: 'People share opinions and take part in surveys.',
    tags: ['Members', 'Surveys', 'Profiles'],
    wash: '#0b3fd0',
    light: '#8db8ff',
  },
  mfr: {
    name: 'MyFrequentRewards',
    line: 'Members earn points and turn them into rewards.',
    tags: ['Points', 'Rewards', 'Engagement'],
    wash: '#c25a00',
    light: '#ffc27a',
  },
  mho: {
    name: 'MyHealthOpinions',
    line: 'Patients, caregivers and doctors share health views.',
    tags: ['Patients', 'Caregivers', 'Doctors'],
    wash: '#057a72',
    light: '#8af5e4',
  },
};
type Scene = 'logo' | 'what' | Panel | 'eco' | 'end' | 'hello';
/** The full story, about half a minute, cut to the bars of its music. The last scene stays until the admin goes on. */
const STORY: [Scene, number][] = [
  ['logo', SWELL + 2 * BAR],
  ['what', 2 * BAR],
  ['t2o', 2 * BAR],
  ['mfr', 2 * BAR],
  ['mho', 2 * BAR],
  ['eco', 3 * BAR],
  ['end', 0],
];
const HELLO: [Scene, number][] = [['hello', 4.8]];

export const REPLAY_INTRO = 'madp-replay-intro';
const WELCOME_COOKIE = 'madp_welcome';

/**
 * Plays the cinematic intro at an admin's first sign-in, a short welcome at later ones, and the intro again when My
 * account asks for it. Watching or skipping it both count as seen, saved on the account.
 */
export function Intro({ name, seen }: { name: string; seen: boolean }) {
  const [story, setStory] = useState<[Scene, number][] | null>(null);
  useEffect(() => {
    const signedIn = document.cookie.includes(`${WELCOME_COOKIE}=1`);
    document.cookie = `${WELCOME_COOKIE}=; path=/; max-age=0`;
    if (!seen) setStory(STORY);
    else if (signedIn && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setStory(HELLO);
    const again = () => setStory(STORY);
    window.addEventListener(REPLAY_INTRO, again);
    return () => window.removeEventListener(REPLAY_INTRO, again);
    // Only when the console opens: a later refresh of the account must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = useCallback(() => {
    setStory((s) => {
      if (s === STORY) void introSeenAction();
      return null;
    });
  }, []);
  if (!story) return null;
  return createPortal(<Player key={story.length} story={story} name={name} onClose={close} />, document.body);
}

function Player({ story, name, onClose }: { story: [Scene, number][]; name: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Without motion there is no film: the last page says it all, and stays until it is closed.
  const [at, setAt] = useState(still ? story.length - 1 : 0);
  const [scene, seconds] = story[at]!;
  const long = story.length > 1;

  const total = story.reduce((n, s) => n + s[1], 0);
  const sceneFrom = useRef(0);
  useEffect(() => {
    sceneFrom.current = performance.now();
  }, [at]);
  /** Where the film is now, in seconds. */
  const now = useCallback(
    () => story.slice(0, at).reduce((n, s) => n + s[1], 0) + (performance.now() - sceneFrom.current) / 1000,
    [at, story],
  );
  const music = useMusic(long ? 'story' : 'hello', now, still);

  useEffect(() => {
    if (!seconds) return;
    const t = window.setTimeout(() => (at + 1 < story.length ? setAt(at + 1) : onClose()), seconds * 1000);
    return () => window.clearTimeout(t);
  }, [at, seconds, story, onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const flow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        // Focus goes round the buttons on show and never behind the film.
        e.preventDefault();
        const all = [...(box.current?.querySelectorAll('button') ?? [])];
        const i = all.indexOf(document.activeElement as HTMLButtonElement);
        all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = flow;
      before?.focus?.();
    };
  }, [onClose]);
  useEffect(() => {
    const on = document.activeElement;
    if (!on || !box.current?.contains(on)) box.current?.querySelector<HTMLElement>('[data-main]')?.focus();
  }, [scene]);

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to MADP"
      className="fixed inset-0 z-[95] overflow-hidden bg-[#05061a] text-white"
    >
      {still ? null : <Stars scene={scene} />}
      {(Object.keys(PANELS) as Panel[]).map((p) => (
        <div
          key={p}
          aria-hidden
          className="absolute inset-0 transition-opacity duration-1000"
          style={{
            opacity: scene === p ? 1 : 0,
            background: `radial-gradient(75% 85% at 50% 45%, ${PANELS[p].wash}, transparent)`,
          }}
        />
      ))}
      <SceneView key={scene} scene={scene} name={name} still={still} onClose={onClose} />
      <div className="absolute right-4 top-4 z-10 flex gap-2 sm:right-6 sm:top-6">
        <button
          type="button"
          ref={music.button}
          onClick={music.toggle}
          aria-pressed={music.on}
          aria-label={music.on ? 'Music is on. Turn it off' : 'Music is off. Turn it on'}
          className={`${pill} flex items-center gap-2 px-4`}
        >
          {music.on ? <Volume2 className="size-5" aria-hidden /> : <VolumeX className="size-5" aria-hidden />}
          {music.on ? 'Music on' : music.held ? 'Tap for music' : 'Music off'}
        </button>
        {scene !== 'end' ? (
          <button
            type="button"
            data-main
            onClick={() => {
              if (!long) return onClose();
              setAt(story.length - 1);
              music.jump(WELCOME_AT);
            }}
            className={`${pill} px-5`}
          >
            {long ? 'Skip intro' : 'Skip'}
          </button>
        ) : null}
      </div>
      {long && scene !== 'end' ? (
        <div className="absolute inset-x-0 bottom-0 z-10 h-1 bg-white/10" aria-hidden>
          <div
            className="grow-x h-full bg-[linear-gradient(90deg,#2f7bff,#8b5cf6,#ff8a00,#14c8b0)]"
            style={{ animationDuration: `${total}s`, animationTimingFunction: 'linear' }}
          />
        </div>
      ) : null}
    </div>
  );
}

const pill =
  'min-h-11 rounded-full border border-white/50 bg-[#0a0b24]/80 text-[15px] font-semibold text-white hover:bg-white/15';

/**
 * The film's music. Browsers allow sound only after a click: signing in or pressing "Play the intro again" is one, a
 * reloaded page has none, and then the music joins in at the first click or key. Off stays off in this browser. Someone
 * who asked their device for less motion gets silence until they press the button.
 */
function useMusic(tune: 'story' | 'hello', now: () => number, quiet: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  const playing = useRef<Music | null>(null);
  const clock = useRef(now);
  useEffect(() => {
    clock.current = now;
  }, [now]);
  const [on, setOn] = useState(false);
  const [held, setHeld] = useState(false);
  // Counts the starts, so that one the admin has moved on from is dropped when the browser answers.
  const turn = useRef(0);
  const stop = useCallback((seconds?: number) => {
    turn.current++;
    playing.current?.stop(seconds);
    playing.current = null;
  }, []);
  const start = useCallback(
    async (from?: number) => {
      stop(0.12);
      const mine = turn.current;
      const got = await playMusic(tune, () => from ?? clock.current());
      if (mine !== turn.current) return got?.stop(0);
      playing.current = got;
      setOn(!!got);
      setHeld(!got);
    },
    [stop, tune],
  );
  useEffect(() => {
    if (!quiet && musicWanted()) void start();
    // Closing the film lets the music fade under the console.
    return () => stop(1.4);
  }, [quiet, start, stop]);
  useEffect(() => {
    if (!held) return;
    const go = (e: Event) => {
      if (!button.current?.contains(e.target as Node)) void start();
    };
    window.addEventListener('pointerup', go);
    window.addEventListener('keyup', go);
    return () => {
      window.removeEventListener('pointerup', go);
      window.removeEventListener('keyup', go);
    };
  }, [held, start]);
  return {
    button,
    on,
    held,
    toggle: () => {
      saveMusicWanted(!on);
      if (on) {
        stop();
        setOn(false);
      } else void start();
    },
    jump: (to: number) => {
      if (on || held) void start(to);
    },
  };
}

const FULL_FORM = [
  ['Master', '#7db0ff'],
  ['Audience', '#ffb45e'],
  ['Data', '#5eead4'],
  ['Platform', '#c4a6ff'],
] as const;
/** What MADP stands for: the four big letters land one by one, and each one writes out its own word. */
function FullForm({ from = 0, className = '' }: { from?: number; className?: string }) {
  return (
    <p
      className={`mx-auto flex max-w-[10.5em] flex-wrap justify-center gap-x-[0.45em] gap-y-1 text-[clamp(22px,3.5vw,46px)] font-semibold leading-tight tracking-tight sm:max-w-[92vw] ${className}`}
    >
      <span className="sr-only">Master Audience Data Platform</span>
      {FULL_FORM.map(([word, tone], w) => (
        <span key={word} aria-hidden className="inline-flex items-baseline">
          {[...word].map((c, i) => (
            <span
              key={i}
              className={i ? 'intro-letter' : 'intro-cap'}
              style={{
                ...later(from + (i ? 0.75 + w * 0.3 + i * 0.045 : w * 0.16)),
                ...(i ? {} : { color: tone }),
              }}
            >
              {c}
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}

const title = 'mt-5 max-w-[16ch] text-[clamp(32px,6vw,80px)] font-bold leading-[1.04] tracking-[-0.035em]';
const line = 'mx-auto mt-3 max-w-[34ch] text-[clamp(16px,2vw,24px)] text-[#d5d8f6]';
const later = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

function SceneView({
  scene,
  name,
  still,
  onClose,
}: {
  scene: Scene;
  name: string;
  still: boolean;
  onClose: () => void;
}) {
  if (scene === 'logo' || scene === 'hello')
    return (
      <div className="intro-scene">
        <MadpLogo size={scene === 'logo' ? 200 : 120} motion="draw" label="" className="mx-auto" />
        {scene === 'logo' ? (
          <p className="mt-4 flex text-[clamp(52px,11vw,136px)] font-extrabold leading-none tracking-[0.06em]">
            {[...'MADP'].map((c, i) => (
              <span key={c} className="intro-rise" style={later(1.5 + i * 0.16)}>
                {c}
              </span>
            ))}
          </p>
        ) : (
          <p className={`${title} intro-rise`} style={later(0.4)}>
            Welcome back, {name}
          </p>
        )}
        <FullForm from={scene === 'logo' ? 2.4 : 0.9} className="mt-5" />
      </div>
    );
  if (scene === 'what')
    return (
      <div className="intro-scene">
        <p className={title}>Every audience. One place to run it.</p>
        <p className={line}>Three panels, brought together under one control room.</p>
      </div>
    );
  if (scene === 'eco') return <Ecosystem />;
  if (scene === 'end')
    return (
      <div className="intro-scene">
        <MadpLogo size={120} motion="live" label="" className="mx-auto" />
        <h2 className={title}>Welcome to MADP, {name}</h2>
        <FullForm from={0.5} className="mt-4" />
        <p className={line}>
          {still
            ? 'Turn2Opinion, MyFrequentRewards and MyHealthOpinions, run from one place.'
            : 'Everything is ready for you.'}
        </p>
        <button
          type="button"
          data-main
          className={`${btn.primary} mt-7 min-h-12 px-6 text-[16px]`}
          onClick={onClose}
        >
          Open MADP
        </button>
      </div>
    );
  const p = PANELS[scene];
  return (
    <div className="intro-scene">
      <span className="intro-disc intro-fly mx-auto size-[clamp(150px,22vw,250px)]">
        <BrandLogo panel={scene} size={256} className="size-[78%] object-contain" />
      </span>
      <p className={`${title} max-w-none`}>{p.name}</p>
      <p className={line}>{p.line}</p>
      <ul className="mt-6 flex flex-wrap justify-center gap-2">
        {p.tags.map((t, i) => (
          <li
            key={t}
            className="intro-rise rounded-full bg-white/15 px-4 py-1.5 text-[15px] font-medium"
            style={later(0.7 + i * 0.15)}
          >
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Ecosystem() {
  const [narrow] = useState(() => window.innerWidth < 700);
  const at: Record<Panel, [number, number]> = narrow
    ? { t2o: [22, 27], mfr: [78, 27], mho: [50, 74] }
    : { t2o: [18, 40], mfr: [82, 40], mho: [50, 80] };
  const place = (x: number, y: number): CSSProperties => ({ left: `${x}%`, top: `${y}%` });
  return (
    <div className="intro-scene !block !p-0">
      <p className="absolute inset-x-0 top-[92px] mx-auto max-w-[92vw] text-[clamp(23px,3.4vw,46px)] font-bold leading-tight tracking-tight sm:top-[9vh]">
        Three panels, connected in MADP
      </p>
      <svg
        className="absolute inset-0 size-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden
      >
        {(Object.keys(at) as Panel[]).map((p) => (
          <line
            key={p}
            x1={at[p][0]}
            y1={at[p][1]}
            x2={50}
            y2={44}
            stroke={PANELS[p].light}
            strokeWidth={2}
            opacity={0.5}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {(Object.keys(at) as Panel[]).map((p) => (
        <div key={p}>
          {[0, 0.66, 1.33].map((d) => (
            <i
              key={d}
              aria-hidden
              className="intro-dot"
              style={
                {
                  '--x': `${at[p][0]}%`,
                  '--y': `${at[p][1]}%`,
                  background: PANELS[p].light,
                  animationDelay: `-${d}s`,
                } as CSSProperties
              }
            />
          ))}
          <div
            className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 font-semibold"
            style={place(...at[p])}
          >
            <span className="intro-disc size-[clamp(74px,11vw,124px)]">
              <BrandLogo panel={p} size={128} className="size-[78%] object-contain" />
            </span>
            {p.toUpperCase()}
          </div>
        </div>
      ))}
      <div className="absolute -translate-x-1/2 -translate-y-1/2" style={place(50, 44)}>
        <MadpLogo size={narrow ? 92 : 130} motion="live" label="" />
      </div>
    </div>
  );
}

/** Coloured light streaks flying past, faster for a moment at each new scene. A plain canvas, no library. */
function Stars({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const speed = useRef(6);
  useEffect(() => {
    speed.current = 6;
  }, [scene]);
  useEffect(() => {
    const cv = ref.current!;
    const cx = cv.getContext('2d');
    if (!cx) return;
    const size = () => {
      const r = Math.min(window.devicePixelRatio || 1, 1.5);
      cv.width = window.innerWidth * r;
      cv.height = window.innerHeight * r;
    };
    size();
    window.addEventListener('resize', size);
    const tones = ['#8db8ff', '#ffc27a', '#8af5e4', '#d9d4ff'];
    const stars = Array.from({ length: window.innerWidth < 700 ? 120 : 230 }, (_, i) => ({
      x: Math.random() - 0.5,
      y: Math.random() - 0.5,
      z: Math.random(),
      tone: tones[i % 4]!,
    }));
    let raf = 0;
    let before = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(3, (now - before) / 16.7);
      before = now;
      const w = cv.width;
      const h = cv.height;
      speed.current += (1 - speed.current) * 0.03 * dt;
      cx.clearRect(0, 0, w, h);
      for (const s of stars) {
        s.z -= 0.0016 * speed.current * dt;
        if (s.z < 0.04) {
          s.z = 1;
          continue;
        }
        const tail = s.z + 0.004 * speed.current;
        cx.strokeStyle = s.tone;
        cx.globalAlpha = (1 - s.z) * 0.8;
        cx.lineWidth = (1 - s.z) * 3;
        cx.beginPath();
        cx.moveTo(w / 2 + (s.x * w * 0.6) / tail, h / 2 + (s.y * h * 0.6) / tail);
        cx.lineTo(w / 2 + (s.x * w * 0.6) / s.z, h / 2 + (s.y * h * 0.6) / s.z);
        cx.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, []);
  return <canvas ref={ref} className="absolute inset-0 size-full" aria-hidden />;
}
