// The React part of the special-event themes, the same in every panel's member site. It reads the coming days from the
// panel's own server, and hands the right one to the animation engine. The engine is only downloaded on a day that has
// something to show. Themes start and end by themselves at midnight of the member's own clock; the calendar is read again
// every ten minutes while the page is open, so nobody has to refresh.
import { useCallback, useEffect, useRef, useState } from 'react';
import { deviceChoice, onDeviceChoice, setDeviceChoice } from './device.js';
import { DEFAULT_PREFS, pick } from './pick.js';

const EVERY = 10 * 60 * 1000;
const two = (n) => String(n).padStart(2, '0');
const today = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/**
 * load()          resolves to { on, country, events, prefs }
 * save(prefs)     keeps the member's choice
 * audience        consumer | professional | teen | patient | caregiver | hcp
 * dark            the member's own choice of dark mode
 * onColours(c)    { accent, accent2, ..., dark } to put on, or null to go back to the member's own colours; dark is true
 *                 on a night festival: show the dark look, whatever the member's own mode is
 * skin            { target(), parts }: the element to dress and where its bars, cards, icons and buttons are
 * section         the path of the open page; each section gets drawings of its own
 * Returns page (ref of the box for the background), banner (ref of the box for the greeting line), prefs, choose(prefs),
 * and still / setStill: the background, colours and icons stay, but nothing moves.
 */
export function useEventThemes({ load, save, audience, name, dark, still, onColours, skin, section }) {
  const page = useRef(null);
  const host = useRef(null);
  const show = useRef(null);
  const latest = useRef({});
  latest.current = { load, save, audience, name, dark, still, onColours, skin, section };
  const [data, setData] = useState(null);
  const [prefs, setPrefs] = useState(null);
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const read = () => setCalm(deviceChoice('still'));
    read();
    return onDeviceChoice(read);
  }, []);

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
            section: now.section,
            skin: now.skin && { target: now.skin.target(), parts: now.skin.parts },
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
    show.current?.update({ audience, name, dark, still, section });
  }, [audience, name, dark, still, section]);
  useEffect(
    () => () => {
      show.current?.destroy();
      show.current = null;
    },
    [],
  );

  const setStill = useCallback((on) => setDeviceChoice('still', on), []);
  const banner = useCallback((el) => {
    host.current = el;
    show.current?.banner(el);
  }, []);
  return { page, banner, prefs: prefs || DEFAULT_PREFS, choose, still: calm, setStill };
}
