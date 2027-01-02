'use client';

import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  GripVertical,
  Lock,
  Maximize2,
  Minimize2,
  Move,
  PanelLeft,
  PanelRight,
  PictureInPicture2,
  RotateCcw,
} from 'lucide-react';
import type { SessionUser } from '@madp/contracts';
import { cn } from '@/lib/cn';
import { MENU_COOKIE, MENU_DEFAULT, inOrder, moved, writeMenu, type MenuLayout } from '@/lib/menu-layout';
import { ConnectSupportCount } from './connect-support-count';
import { MadpLogo } from './madp-logo';
import { PLANNED, SAMPCONNECT, type NavItem } from './nav';
import { ICONS, SampConnectLogo, tintFor } from './nav-icons';
import { NewMembersNavBadge } from './new-members';

export type MenuGroup = { label: string; items: (NavItem & { locked: boolean })[] };

/** Let go this close to an edge and the menu docks there. */
const EDGE = 110;
const tool =
  'grid size-7 shrink-0 place-items-center rounded-lg text-fg-3 transition hover:bg-surface hover:text-fg hover:shadow-soft';

/** The layout, and how to change it: kept in a cookie, so the page is painted with it from the start. */
export function useMenuLayout(saved: MenuLayout) {
  const [layout, set] = useState(saved);
  const change = (x: Partial<MenuLayout>) => {
    const next = { ...layout, ...x };
    set(next);
    const secure = location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `${MENU_COOKIE}=${writeMenu(next)}; path=/; max-age=31536000; samesite=lax${secure}`;
  };
  return [layout, change] as const;
}

/**
 * The side menu (Kunal, 2 Jan 2027): it docks left or right or stands free anywhere on the screen, shrinks to icons,
 * and every section opens, closes and moves up or down like a card. All of it also works from the keyboard.
 */
export function SideMenu({
  groups: usual,
  current,
  brand,
  user,
  build,
  layout,
  change,
}: {
  /** In the usual order. */
  groups: MenuGroup[];
  /** The entry of this screen. */
  current: string | undefined;
  brand: string;
  user: SessionUser;
  build: string;
  layout: MenuLayout;
  change: (x: Partial<MenuLayout>) => void;
}) {
  const aside = useRef<HTMLElement>(null);
  const menu = useRef<HTMLElement>(null);
  const { small, closed } = layout;

  // --- the whole menu ---
  const [at, setAt] = useState<{ x: number; y: number; edge: 'left' | 'right' | null } | null>(null);
  const grab = useRef<{ dx: number; dy: number; x: number; y: number } | null>(null);
  const lift = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const r = aside.current!.getBoundingClientRect();
    grab.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const carry = (e: PointerEvent) => {
    const g = grab.current;
    if (!g || (!at && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6)) return;
    setAt({
      x: Math.max(0, e.clientX - g.dx),
      y: Math.max(0, e.clientY - g.dy),
      edge: e.clientX < EDGE ? 'left' : e.clientX > innerWidth - EDGE ? 'right' : null,
    });
  };
  const drop = (keep: boolean) => {
    grab.current = null;
    if (at && keep) change(at.edge ? { place: at.edge } : { place: 'float', x: at.x, y: at.y });
    setAt(null);
  };
  const nudge = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-32, 0], ArrowRight: [32, 0], ArrowUp: [0, -32], ArrowDown: [0, 32] }[e.key];
    if (!d) return;
    e.preventDefault();
    const r = aside.current!.getBoundingClientRect();
    change({
      place: 'float',
      x: Math.min(innerWidth - r.width, Math.max(0, r.left + d[0]!)),
      y: Math.min(innerHeight - 320, Math.max(0, r.top + d[1]!)),
    });
  };
  const free = at ?? (layout.place === 'float' ? layout : null);
  const wide = small ? '4.75rem' : '17rem';
  const style: CSSProperties | undefined = free
    ? {
        left: `clamp(0px, ${free.x}px, calc(100vw - ${wide} - 0.5rem))`,
        top: `clamp(0px, ${free.y}px, calc(100dvh - 20rem))`,
        height: `min(44rem, calc(100dvh - clamp(0px, ${free.y}px, calc(100dvh - 20rem)) - 0.75rem))`,
      }
    : undefined;

  // --- its sections ---
  const [held, setHeld] = useState<{ label: string; order: string[] } | null>(null);
  const card = useRef<{ el: HTMLElement; dy: number; y: number } | null>(null);
  const groups = inOrder(usual, held?.order ?? layout.order);
  const order = groups.map((g) => g.label);
  /** Puts the lifted card under the pointer, wherever its place in the list is now. */
  const follow = () => {
    const c = card.current;
    if (!c) return;
    c.el.style.transform = '';
    c.el.style.transform = `translateY(${c.y - c.dy - c.el.getBoundingClientRect().top}px) scale(1.02)`;
  };
  useLayoutEffect(follow);
  const pick = (e: PointerEvent<HTMLElement>, label: string) => {
    if (e.button !== 0) return;
    const el = e.currentTarget.closest<HTMLElement>('[data-section]')!;
    card.current = { el, dy: e.clientY - el.getBoundingClientRect().top, y: e.clientY };
    setHeld({ label, order });
  };
  const slide = (e: { clientY: number }) => {
    if (!held || !card.current) return;
    card.current.y = e.clientY;
    const box = menu.current!.getBoundingClientRect();
    if (e.clientY < box.top + 30) menu.current!.scrollTop -= 12;
    if (e.clientY > box.bottom - 30) menu.current!.scrollTop += 12;
    const others = [...menu.current!.querySelectorAll<HTMLElement>('[data-section]')].filter(
      (x) => x !== card.current!.el,
    );
    const to = others.filter((x) => {
      const r = x.getBoundingClientRect();
      return r.top + r.height / 2 < e.clientY;
    }).length;
    const from = held.order.indexOf(held.label);
    if (to !== from) setHeld({ ...held, order: moved(held.order, from, to) });
    else follow();
  };
  const place = (keep: boolean) => {
    if (card.current) card.current.el.style.transform = '';
    card.current = null;
    if (held && keep && held.order.join() !== layout.order.join()) change({ order: held.order });
    setHeld(null);
  };
  // The lifted card changes its place in the page, which would end a pointer capture: the window listens instead.
  const hand = useRef({ slide, place });
  useLayoutEffect(() => {
    hand.current = { slide, place };
  });
  const lifted = !!held;
  useEffect(() => {
    if (!lifted) return;
    const move = (e: globalThis.PointerEvent) => hand.current.slide(e);
    const up = () => hand.current.place(true);
    const off = () => hand.current.place(false);
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && off();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', off);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', off);
      window.removeEventListener('keydown', esc);
    };
  }, [lifted]);
  const step = (e: KeyboardEvent<HTMLElement>, label: string) => {
    const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    const from = order.indexOf(label);
    const grip = e.currentTarget;
    change({ order: moved(order, from, from + d) });
    requestAnimationFrame(() => grip.focus());
  };
  const fold = (label: string) =>
    change({ closed: closed.includes(label) ? closed.filter((x) => x !== label) : [...closed, label] });
  const anyOpen = order.some((l) => !closed.includes(l));

  // The menu is long: on arrival it shows the entry of this screen.
  useEffect(() => {
    const on = menu.current?.querySelector<HTMLElement>('[aria-current=page]');
    if (!on || !menu.current) return;
    const top = on.getBoundingClientRect().top - menu.current.getBoundingClientRect().top;
    if (top > menu.current.clientHeight - 80) menu.current.scrollTop += top - menu.current.clientHeight / 2;
  }, []);

  const changed =
    layout.place !== 'left' ||
    small ||
    closed.length > 0 ||
    (layout.order.length > 0 && order.join() !== usual.map((g) => g.label).join());
  return (
    <>
      {at ? (
        <div className="pointer-events-none fixed inset-0 z-40 hidden lg:block" aria-hidden>
          {(['left', 'right'] as const).map((edge) => (
            <div
              key={edge}
              className={cn(
                'absolute inset-y-3 w-24 rounded-3xl border-2 border-dashed transition',
                edge === 'left' ? 'left-3' : 'right-3',
                at.edge === edge ? 'border-accent bg-accent/20' : 'border-accent/35 bg-accent/5',
              )}
            />
          ))}
        </div>
      ) : null}
      <aside
        ref={aside}
        style={style}
        className={cn(
          'ev-side hidden shrink-0 border-side-border bg-side backdrop-blur-xl lg:block',
          small ? 'w-[4.75rem]' : 'w-[17rem]',
          free
            ? 'fixed z-40 overflow-hidden rounded-3xl border shadow-lift'
            : layout.place === 'right'
              ? 'order-last border-l'
              : 'border-r',
          (at || held) && 'cursor-grabbing select-none',
          at && 'ring-2 ring-accent/50',
        )}
      >
        <div className={cn('flex flex-col', free ? 'h-full' : 'sticky top-0 h-dvh')}>
          <Link
            href="/"
            className={cn('group flex items-center gap-3 pt-5', small ? 'justify-center px-2' : 'px-5')}
            title={small ? 'MADP: start page' : undefined}
          >
            <MadpLogo size={44} motion="hover" label="" />
            {small ? (
              <span className="sr-only">MADP</span>
            ) : (
              <div>
                <p className="text-[18px] font-extrabold leading-tight tracking-tight text-fg">MADP</p>
                <p className="text-[11px] text-fg-3">Master Audience Data Platform</p>
              </div>
            )}
          </Link>
          <div
            className={cn(
              'mx-3 mt-4 mb-3 flex items-center gap-0.5 rounded-xl border border-border/60 bg-surface/50 p-1',
              small ? 'flex-col' : 'justify-between',
            )}
            role="toolbar"
            aria-label="Arrange the menu"
          >
            <button
              type="button"
              className={cn(tool, 'touch-none', at ? 'cursor-grabbing' : 'cursor-grab')}
              aria-label="Move the menu: drag it, or use the arrow keys"
              title="Hold and drag the menu anywhere. Near the left or right edge it docks."
              onPointerDown={lift}
              onPointerMove={carry}
              onPointerUp={() => drop(true)}
              onPointerCancel={() => drop(false)}
              onKeyDown={nudge}
            >
              <Move className="size-4" aria-hidden />
            </button>
            {small
              ? null
              : (
                  [
                    ['left', PanelLeft, 'Menu on the left'],
                    ['right', PanelRight, 'Menu on the right'],
                    ['float', PictureInPicture2, 'Menu free on the screen'],
                  ] as const
                ).map(([to, Icon, label]) => (
                  <button
                    key={to}
                    type="button"
                    className={cn(tool, layout.place === to && 'bg-surface text-accent shadow-soft')}
                    aria-label={label}
                    aria-pressed={layout.place === to}
                    title={label}
                    onClick={() => change({ place: to })}
                  >
                    <Icon className="size-4" aria-hidden />
                  </button>
                ))}
            {small ? null : (
              <button
                type="button"
                className={tool}
                aria-label={anyOpen ? 'Close every section' : 'Open every section'}
                title={anyOpen ? 'Close every section' : 'Open every section'}
                onClick={() => change({ closed: anyOpen ? order : [] })}
              >
                {anyOpen ? (
                  <ChevronsDownUp className="size-4" aria-hidden />
                ) : (
                  <ChevronsUpDown className="size-4" aria-hidden />
                )}
              </button>
            )}
            <button
              type="button"
              className={tool}
              aria-label={small ? 'Full menu' : 'Small menu: icons only'}
              title={small ? 'Full menu' : 'Small menu: icons only'}
              onClick={() => change({ small: !small })}
            >
              {small ? (
                <Maximize2 className="size-4" aria-hidden />
              ) : (
                <Minimize2 className="size-4" aria-hidden />
              )}
            </button>
            {small ? null : (
              <button
                type="button"
                className={cn(tool, 'disabled:pointer-events-none disabled:opacity-35')}
                aria-label="Put the menu back as it was"
                title="Put the menu back as it was"
                disabled={!changed}
                onClick={() => change(MENU_DEFAULT)}
              >
                <RotateCcw className="size-4" aria-hidden />
              </button>
            )}
          </div>
          <nav
            ref={menu}
            className="relative flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 pb-4"
            aria-label="Main"
          >
            {groups.map((g) => {
              const own = g.label === SAMPCONNECT;
              const id = `menu-${g.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
              // While a card is carried every section shows its head only, so the way up or down is short.
              const shut = !!held || closed.includes(g.label);
              const here = g.items.some((i) => i.href === current);
              const mine = held?.label === g.label;
              return (
                <section
                  key={g.label}
                  data-section
                  aria-label={g.label}
                  className={cn(
                    own ? 'sc-group' : 'rounded-[1.1rem] border border-border/60 bg-surface/35 p-1.5',
                    mine ? 'relative z-10 shadow-lift ring-2 ring-accent/50' : '',
                  )}
                >
                  <div className="flex items-center">
                    {small ? null : (
                      <button
                        type="button"
                        className={cn(
                          'grid h-8 w-5 shrink-0 touch-none place-items-center rounded-md text-fg-3/70 transition hover:bg-surface hover:text-fg',
                          mine ? 'cursor-grabbing' : 'cursor-grab',
                        )}
                        aria-label={`Move ${g.label}: drag it, or use the up and down arrow keys`}
                        title="Hold and drag this section up or down"
                        onPointerDown={(e) => pick(e, g.label)}
                        onKeyDown={(e) => step(e, g.label)}
                      >
                        <GripVertical className="size-3.5" aria-hidden />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => fold(g.label)}
                      aria-expanded={!shut}
                      aria-controls={id}
                      title={small ? `${g.label}: ${shut ? 'open' : 'close'}` : undefined}
                      className={cn(
                        'flex min-w-0 flex-1 items-center rounded-lg text-left transition hover:bg-surface/70',
                        small ? 'justify-center px-0 py-1' : 'gap-2 px-1.5 py-1.5',
                        own
                          ? 'text-[14px] font-extrabold tracking-tight text-fg'
                          : 'text-[10.5px] font-bold uppercase tracking-[0.13em] text-fg-3',
                      )}
                    >
                      {own ? <SampConnectLogo className="size-7 shrink-0 rounded-[9px] shadow-soft" /> : null}
                      {small ? (
                        <span className="sr-only">{g.label}</span>
                      ) : (
                        <span className="truncate">{g.label}</span>
                      )}
                      {shut && here && !small ? (
                        <span className="size-1.5 shrink-0 rounded-full bg-accent" title="You are here" />
                      ) : null}
                      {shut && !small ? (
                        <span className="num ml-auto rounded-full bg-surface-2 px-1.5 text-[10.5px] font-semibold tracking-normal text-fg-3">
                          {g.items.length}
                        </span>
                      ) : null}
                      {small && own ? null : (
                        <ChevronDown
                          className={cn(
                            'size-4 shrink-0 text-fg-3 transition',
                            !shut && !small && 'ml-auto',
                            shut && '-rotate-90',
                          )}
                          aria-hidden
                        />
                      )}
                    </button>
                  </div>
                  <ul id={id} hidden={shut} className="mt-1 space-y-0.5">
                    {g.items.map((i) => {
                      const Icon = ICONS[i.icon as keyof typeof ICONS];
                      const active = current === i.href;
                      const tint = tintFor(i.href);
                      return (
                        <li key={i.href}>
                          <Link
                            href={i.href}
                            aria-current={active ? 'page' : undefined}
                            title={small ? i.label : undefined}
                            className={cn(
                              'group flex items-center gap-3 rounded-xl py-1.5 text-[13px] font-medium transition',
                              small ? 'justify-center px-0' : 'px-2',
                              active
                                ? 'bg-surface text-fg shadow-soft ring-1 ring-border'
                                : 'text-fg-2 hover:bg-surface/70 hover:text-fg',
                            )}
                          >
                            <span
                              className={cn(
                                'ev-tile grid size-7 shrink-0 place-items-center rounded-lg transition duration-200 group-hover:scale-110 group-hover:-rotate-6',
                                active ? 'text-white shadow-md' : '',
                              )}
                              style={
                                active
                                  ? { backgroundImage: `linear-gradient(135deg, ${tint[0]}, ${tint[1]})` }
                                  : {
                                      background: `color-mix(in oklab, ${tint[0]} 14%, transparent)`,
                                      color: tint[0],
                                    }
                              }
                            >
                              <Icon className="size-[15px]" aria-hidden />
                            </span>
                            {small ? (
                              <span className="sr-only">{i.label}</span>
                            ) : (
                              <>
                                <span className={cn('truncate', i.locked && 'text-fg-3')}>{i.label}</span>
                                {i.locked ? (
                                  <Lock className="ml-auto size-3.5 shrink-0 text-fg-3" aria-label="Locked" />
                                ) : null}
                                {i.href === '/members' ? <NewMembersNavBadge brand={brand} /> : null}
                                {i.href === '/connect-support' && !i.locked ? (
                                  <ConnectSupportCount brand={brand} />
                                ) : null}
                                {active && i.href !== '/members' && i.href !== '/connect-support' ? (
                                  <span
                                    className="ml-auto size-1.5 shrink-0 rounded-full"
                                    style={{ background: tint[1] }}
                                    aria-hidden
                                  />
                                ) : null}
                              </>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
            {PLANNED.length && !small ? (
              <div>
                <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-fg-3/80">
                  Coming next
                </p>
                <ul className="space-y-0.5">
                  {PLANNED.map((p) => (
                    <li
                      key={p.label}
                      className="flex items-center justify-between px-3 py-1 text-[12px] text-fg-3"
                    >
                      {p.label}
                      <span className="rounded bg-surface-2 px-1 text-[10px]">{p.milestone}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </nav>
          <div
            className={cn(
              'ev-user m-3 flex items-center gap-3 rounded-2xl border border-border bg-surface shadow-soft',
              small ? 'justify-center p-1.5' : 'p-3',
            )}
            title={small ? user.displayName : undefined}
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--v4)] to-[var(--v3)] text-[13px] font-bold text-white">
              {user.displayName.slice(0, 1).toUpperCase()}
            </div>
            {small ? null : (
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-fg">{user.displayName}</p>
                <p className="truncate text-[11px] text-fg-3">
                  {user.isPrimary
                    ? 'Primary Super Admin'
                    : user.grants
                        .map(
                          (g) =>
                            `${g.role.replaceAll('_', ' ')}${g.brands ? ` (${g.brands.join(', ').toUpperCase()})` : ''}`,
                        )
                        .join(' · ')}
                </p>
              </div>
            )}
          </div>
          {small ? null : (
            <p
              className="mx-4 mb-3 -mt-1 truncate font-mono text-[10px] text-fg-3"
              title={`The MADP build running now: ${build}`}
            >
              Build {build}
            </p>
          )}
        </div>
      </aside>
    </>
  );
}
