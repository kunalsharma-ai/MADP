/** The wheel as members see it: every result has a slice of the same size, and its real chance beside it. */
export function Wheel({
  parts,
  size,
}: {
  parts: { id: string; label: string; emoji?: string; color?: string }[];
  size: number;
}) {
  const n = Math.max(1, parts.length);
  const at = (i: number, r: number) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return `${50 + r * Math.cos(a)} ${50 + r * Math.sin(a)}`;
  };
  return (
    <svg viewBox="0 0 100 104" width={size} height={size} aria-hidden className="shrink-0 drop-shadow">
      <g transform="translate(0 4)">
        {parts.map((p, i) =>
          n === 1 ? (
            <circle key={p.id} cx="50" cy="50" r="48" fill={p.color} />
          ) : (
            <path
              key={p.id}
              d={`M50 50 L${at(i, 48)} A48 48 0 ${n === 2 ? 1 : 0} 1 ${at(i + 1, 48)}Z`}
              fill={p.color}
              stroke="#fff"
              strokeWidth="0.8"
            />
          ),
        )}
        {parts.map((p, i) => {
          const [x, y] = at(i + 0.5, 32).split(' ');
          return (
            <text key={p.id} x={x} y={y} fontSize="10" textAnchor="middle" dominantBaseline="central">
              {p.emoji}
            </text>
          );
        })}
        <circle cx="50" cy="50" r="7" fill="#fff" />
        <circle cx="50" cy="50" r="48" fill="none" stroke="#fff" strokeWidth="2" />
      </g>
      <path d="M45 0h10l-5 11z" fill="var(--text, #0f172a)" />
    </svg>
  );
}
