'use client';

import * as echarts from 'echarts/core';
import { FunnelChart } from 'echarts/charts';
import type { CustomSeriesRenderItemAPI } from 'echarts';
import { realColor } from './look-colors';
import { CAT_TONES, catFill, axis, tooltip, useChart } from './charts3d';

echarts.use([FunnelChart]);

/**
 * Small animated charts any screen can drop into a card. They draw with the same echarts setup as the dashboard, follow
 * light and dark themes, and stop animating under prefers-reduced-motion (see useChart).
 */

const nf = new Intl.NumberFormat('en-IN');
const real = (t?: [string, string]): [string, string] | undefined => t && [realColor(t[0]), realColor(t[1])];
export type Point = { label: string; value: number };

/** One 3D column per item: a lit front face, a shaded side and a top. Each column gets its own colour unless `tint` is set. */
export function Columns3D({
  rows,
  label,
  height = 240,
  tint,
}: {
  rows: Point[];
  label: string;
  height?: number;
  tint?: [string, string];
}) {
  const key = rows.map((r) => `${r.label}:${r.value}`).join();
  const ref = useChart(
    (dark) => ({
      aria: { enabled: true, label: { description: label } },
      tooltip: {
        ...tooltip(dark),
        trigger: 'item',
        formatter: (p: { name: string; value: [number, number] }) =>
          `${p.name}: <b>${nf.format(p.value[1])}</b>`,
      },
      grid: { left: 44, right: 22, top: 22, bottom: 30 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.label),
        ...axis(dark),
        axisLabel: {
          ...axis(dark).axisLabel,
          interval: 0,
          width: 72,
          overflow: 'truncate',
          hideOverlap: true,
        },
      },
      yAxis: { type: 'value', minInterval: 1, ...axis(dark) },
      series: [
        {
          type: 'custom',
          data: rows.map((r, i) => ({ name: r.label, value: [i, r.value] })),
          encode: { x: 0, y: 1 },
          animationDuration: 1000,
          animationEasing: 'cubicOut',
          animationDelay: (i: number) => i * 50,
          renderItem: (params: { dataIndex: number }, api: CustomSeriesRenderItemAPI) => {
            const i = params.dataIndex;
            const [light, deep] = real(tint) ?? CAT_TONES[i % CAT_TONES.length]!;
            const [cx, y1] = api.coord([api.value(0), api.value(1)]) as [number, number];
            const y0 = (api.coord([api.value(0), 0]) as [number, number])[1];
            const band = (api.size!([1, 0]) as number[])[0]!;
            const w = Math.min(30, band * 0.55);
            const d = w * 0.42;
            const l = cx - w / 2 - d / 4;
            const r = l + w;
            if (y0 - y1 < 0.5) return { type: 'group', children: [] };
            return {
              type: 'group',
              originX: cx,
              originY: y0,
              enterFrom: { scaleY: 0, style: { opacity: 0 } },
              children: [
                {
                  type: 'polygon',
                  shape: {
                    points: [
                      [l, y1],
                      [r, y1],
                      [r, y0],
                      [l, y0],
                    ],
                  },
                  style: {
                    fill: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                      { offset: 0, color: light },
                      { offset: 1, color: deep },
                    ]),
                  },
                },
                {
                  type: 'polygon',
                  shape: {
                    points: [
                      [r, y1],
                      [r + d, y1 - d * 0.6],
                      [r + d, y0 - d * 0.6],
                      [r, y0],
                    ],
                  },
                  style: { fill: deep, opacity: 0.78 },
                },
                {
                  type: 'polygon',
                  shape: {
                    points: [
                      [l, y1],
                      [l + d, y1 - d * 0.6],
                      [r + d, y1 - d * 0.6],
                      [r, y1],
                    ],
                  },
                  style: { fill: light },
                },
              ],
            };
          },
        },
      ],
    }),
    [key, tint?.join()],
  );
  return <div ref={ref} className="w-full" style={{ height }} role="img" aria-label={label} />;
}

/** A glowing trend line over a soft gradient, for counts per day or month. */
export function Wave({
  rows,
  label,
  height = 220,
  tint: asked = ['var(--v1-pale)', 'var(--v1)'],
}: {
  rows: Point[];
  label: string;
  height?: number;
  tint?: [string, string];
}) {
  const key = rows.map((r) => `${r.label}:${r.value}`).join();
  const ref = useChart(
    (dark) => {
      const tint = real(asked)!;
      return {
      aria: { enabled: true, label: { description: label } },
      tooltip: { ...tooltip(dark), trigger: 'axis' },
      grid: { left: 44, right: 14, top: 18, bottom: 28 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: rows.map((r) => r.label),
        ...axis(dark),
        axisLabel: { ...axis(dark).axisLabel, hideOverlap: true },
      },
      yAxis: { type: 'value', ...axis(dark) },
      series: [
        {
          type: 'line',
          name: label,
          smooth: 0.45,
          symbol: 'circle',
          symbolSize: 7,
          showSymbol: false,
          lineStyle: {
            width: 3,
            color: tint[1],
            shadowBlur: 14,
            shadowColor: `${tint[1]}88`,
            shadowOffsetY: 7,
          },
          itemStyle: { color: tint[1], borderColor: '#fff', borderWidth: 2 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: `${tint[0]}88` },
              { offset: 1, color: `${tint[0]}00` },
            ]),
          },
          data: rows.map((r) => r.value),
          animationDuration: 1800,
          animationEasing: 'cubicOut',
        },
      ],
    };
    },
    [key, asked.join()],
  );
  return <div ref={ref} className="w-full" style={{ height }} role="img" aria-label={label} />;
}

/** A donut with lifted, shadowed slices and the total in the middle, with a legend beside it. */
export function Donut3D({ rows, label, centre }: { rows: Point[]; label: string; centre?: string }) {
  const key = rows.map((r) => `${r.label}:${r.value}`).join();
  const total = rows.reduce((a, r) => a + r.value, 0);
  const ref = useChart(
    (dark) => ({
      aria: { enabled: true, label: { description: label } },
      tooltip: { ...tooltip(dark), trigger: 'item', formatter: '{b}: <b>{c}</b> ({d}%)' },
      series: [
        {
          type: 'pie',
          radius: ['52%', '82%'],
          center: ['50%', '50%'],
          padAngle: 2,
          label: { show: false },
          emphasis: { scale: true, scaleSize: 8 },
          data: rows.map((r, i) => {
            const [a, b] = CAT_TONES[i % CAT_TONES.length]!;
            return {
              name: r.label,
              value: r.value,
              itemStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 1, 1, [
                  { offset: 0, color: a },
                  { offset: 1, color: b },
                ]),
                shadowBlur: 16,
                shadowOffsetY: 8,
                shadowColor: `${b}66`,
                borderColor: dark ? '#0e1629' : '#fff',
                borderWidth: 2,
                borderRadius: 8,
              },
            };
          }),
          animationType: 'scale',
          animationEasing: 'elasticOut',
          animationDuration: 1500,
          animationDelay: (i: number) => i * 140,
        },
      ],
    }),
    [key],
  );
  return (
    <div className="grid items-center gap-3 sm:grid-cols-[200px_1fr]">
      <div className="relative mx-auto size-[200px]">
        <div ref={ref} className="size-full" role="img" aria-label={label} />
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="num text-[22px] font-bold leading-none text-fg">{nf.format(total)}</p>
            <p className="mt-1 text-[11px] text-fg-3">{centre ?? 'total'}</p>
          </div>
        </div>
      </div>
      <ul className="space-y-2 text-[13px]">
        {rows.map((r, i) => (
          <li key={r.label} className="flex items-center gap-2">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{
                background: catFill(i),
              }}
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate text-fg-2">{r.label}</span>
            <span className="num font-semibold text-fg">{nf.format(r.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A layered 3D funnel: each step a lit, shadowed slab, narrowing as people drop out. Shares are of the first step. */
export function Funnel3D({
  rows,
  label,
  height = 260,
  tint,
}: {
  rows: Point[];
  label: string;
  height?: number;
  tint?: [string, string];
}) {
  const key = rows.map((r) => `${r.label}:${r.value}`).join();
  const first = Math.max(1, rows[0]?.value ?? 1);
  const ref = useChart(
    (dark) => ({
      aria: { enabled: true, label: { description: label } },
      tooltip: {
        ...tooltip(dark),
        trigger: 'item',
        formatter: (p: { name: string; value: number }) =>
          `${p.name}: <b>${nf.format(p.value)}</b> (${Math.round((p.value / first) * 100)}%)`,
      },
      series: [
        {
          type: 'funnel',
          sort: 'none',
          left: '6%',
          right: '6%',
          top: 8,
          bottom: 8,
          minSize: '42%',
          gap: 4,
          funnelAlign: 'center',
          label: {
            show: true,
            position: 'inside',
            color: '#fff',
            fontSize: 11,
            fontWeight: 600,
            textShadowColor: 'rgba(0,0,0,.35)',
            textShadowBlur: 4,
            formatter: (p: { name: string; value: number }) =>
              `${p.name}  ${Math.round((p.value / first) * 100)}%`,
          },
          data: rows.map((r, i) => {
            const [a, b] = real(tint) ?? CAT_TONES[i % CAT_TONES.length]!;
            return {
              name: r.label,
              value: r.value,
              itemStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 1, 1, [
                  { offset: 0, color: a },
                  { offset: 1, color: b },
                ]),
                opacity: tint ? 1 - i * (0.25 / Math.max(1, rows.length - 1)) : 1,
                shadowBlur: 14,
                shadowOffsetY: 7,
                shadowColor: `${b}66`,
                borderColor: dark ? '#0e1629' : '#fff',
                borderWidth: 1,
              },
            };
          }),
          animationDuration: 1400,
          animationEasing: 'cubicOut',
          animationDelay: (i: number) => i * 110,
        },
      ],
    }),
    [key, tint?.join()],
  );
  return <div ref={ref} className="w-full" style={{ height }} role="img" aria-label={label} />;
}
