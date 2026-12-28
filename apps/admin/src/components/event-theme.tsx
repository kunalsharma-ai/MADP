'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useTheme } from 'next-themes';
import { DEFAULT_PREFS, type EventPrefs } from '@madp/event-themes/pick';
import type { Show } from '@madp/event-themes/runtime';
import type { ConsoleEvents } from '@madp/contracts';
import { consoleEventsAction } from '@/app/special-event-actions';

const PREFS = 'madp-event-prefs';
const EVERY_MS = 10 * 60_000;

export function readPrefs(): EventPrefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') };
  } catch {
    return DEFAULT_PREFS;
  }
}
interface Ctx {
  host: (el: HTMLElement | null) => void;
  prefs: EventPrefs;
  setPrefs: (p: EventPrefs) => void;
}
const EventTheme = createContext<Ctx>({ host: () => {}, prefs: DEFAULT_PREFS, setPrefs: () => {} });
export const useEventTheme = () => useContext(EventTheme);

/**
 * Dresses the console for the special day of today. The animation code is only loaded when there is something to
 * show, and the calendar is read again every ten minutes, so themes come and go without a page refresh.
 */
export function EventThemeProvider({ name, children }: { name: string; children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  const page = useRef<HTMLDivElement>(null);
  const show = useRef<Show | null>(null);
  const host = useRef<HTMLElement | null>(null);
  const [data, setData] = useState<ConsoleEvents | null>(null);
  const [prefs, setPrefsState] = useState<EventPrefs>(DEFAULT_PREFS);
  const [colours, setColours] = useState<CSSProperties>({});
  const latest = useRef({ prefs, dark });
  latest.current = { prefs, dark };

  const setPrefs = (p: EventPrefs) => {
    setPrefsState(p);
    try {
      localStorage.setItem(PREFS, JSON.stringify(p));
    } catch {
      // A private window: the choice lasts until the tab closes.
    }
    show.current?.update({ prefs: p });
  };

  useEffect(() => {
    setPrefsState(readPrefs());
    let read = 0;
    const load = async () => {
      if (document.hidden || Date.now() - read < EVERY_MS - 5000) return;
      read = Date.now();
      const next = await consoleEventsAction();
      // A failed read keeps the calendar it has; a day that is over ends by its own date.
      if (next) setData(next);
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    const back = () => void load();
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    const events = data.on ? data.events : [];
    if (show.current) return show.current.update({ events, country: data.country });
    if (!events.length) return;
    let gone = false;
    void import('@madp/event-themes/runtime').then(({ startShow }) => {
      if (gone || show.current) return;
      show.current = startShow({
        events,
        prefs: latest.current.prefs,
        audience: 'admin',
        country: data.country,
        name,
        dark: latest.current.dark,
        page: page.current,
        onPrefs: setPrefs,
        colours: (t) =>
          setColours(
            t
              ? ({ '--accent': t.accent, '--accent-soft': t.soft, '--event-line': t.line } as CSSProperties)
              : {},
          ),
      });
      if (host.current) show.current.banner(host.current);
    });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  useEffect(() => show.current?.update({ dark }), [dark]);
  useEffect(
    () => () => {
      show.current?.destroy();
      show.current = null;
    },
    [],
  );

  const ctx: Ctx = {
    host: (el) => {
      host.current = el;
      show.current?.banner(el);
    },
    prefs,
    setPrefs,
  };
  return (
    <EventTheme.Provider value={ctx}>
      <div className="relative isolate flex min-h-dvh" style={colours}>
        <div ref={page} className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden />
        {children}
      </div>
    </EventTheme.Provider>
  );
}

/** Where the event card goes. Empty, and without height, on an ordinary day. */
export function EventBanner() {
  const { host } = useEventTheme();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    host(box.current);
    return () => host(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={box} className="[&:not(:empty)]:mb-6" />;
}
