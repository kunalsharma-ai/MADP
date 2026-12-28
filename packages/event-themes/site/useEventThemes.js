// The React part of the special-event themes, the same in every panel's member site. It reads the coming days from the
// panel's own server, and hands the right one to the animation engine. The engine is only downloaded on a day that has
// something to show. Themes start and end by themselves at midnight of the member's own clock; the calendar is read again
// every ten minutes while the page is open, so nobody has to refresh.
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PREFS, pick } from './pick.js';

const EVERY = 10 * 60 * 1000;
const two = (n) => String(n).padStart(2, '0');
const today = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/**
 * load()          resolves to { on, country, events, prefs }
 * save(prefs)     keeps the member's choice
 * audience        consumer | professional | teen | patient | caregiver | hcp
 * onColours(c)    { accent, accent2, ... } to put on, or null to go back to the member's own colours
 * Returns page (ref of the box for the page picture), banner (ref of the box for the event card), prefs and choose(prefs).
 */
export function useEventThemes({ load, save, audience, name, dark, still, onColours }) {
  const page = useRef(null);
  const host = useRef(null);
  const show = useRef(null);
  const latest = useRef({});
  latest.current = { load, save, audience, name, dark, still, onColours };
  const [data, setData] = useState(null);
  const [prefs, setPrefs] = useState(null);

  const choose = useCallback((next) => {
    setPrefs(next);
    show.current?.update({ prefs: next });
    Promise.resolve(latest.current.save(next)).catch(() => {}); // the choice still counts until the page closes
  }, []);

  useEffect(() => {
    let live = true;
    let read = 0;
    const get = () => {
      if (document.hidden || Date.now() - read < EVERY) return;
      read = Date.now();
      Promise.resolve(latest.current.load())
        .then((d) => {
          if (!live || !d) return;
          setData(d);
          setPrefs((p) => p || d.prefs || DEFAULT_PREFS);
        })
        .catch(() => {}); // the dashboard keeps what it has; a theme is never worth an error
    };
    get();
    const timer = setInterval(get, 60 * 1000);
    document.addEventListener('visibilitychange', get);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', get);
    };
  }, []);

  useEffect(() => {
    if (!data || !prefs) return undefined;
    const events = data.on ? data.events || [] : [];
    const { country } = data;
    if (show.current) {
      show.current.update({ events, country });
      return undefined;
    }
    let live = true;
    const start = () => {
      if (show.current || !pick(events, today(), { audience: latest.current.audience, country, prefs }))
        return;
      import('./runtime/index.js')
        .then(({ startShow }) => {
          if (!live || show.current) return;
          const now = latest.current;
          show.current = startShow({
            events,
            prefs,
            country,
            audience: now.audience,
            name: now.name,
            dark: now.dark,
            still: now.still,
            page: page.current,
            onPrefs: choose,
            colours: (c) => latest.current.onColours?.(c),
          });
          if (host.current) show.current.banner(host.current);
        })
        .catch(() => {});
    };
    start();
    const timer = setInterval(start, 60 * 1000); // midnight, on an ordinary day
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [data, prefs, choose]);

  useEffect(() => {
    show.current?.update({ audience, name, dark, still });
  }, [audience, name, dark, still]);
  useEffect(
    () => () => {
      show.current?.destroy();
      show.current = null;
    },
    [],
  );

  const banner = useCallback((el) => {
    host.current = el;
    show.current?.banner(el);
  }, []);
  return { page, banner, prefs: prefs || DEFAULT_PREFS, choose, ready: Boolean(data?.on) };
}
