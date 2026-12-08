/** Five stars, the given number filled. */
export function Stars({ n }: { n: number }) {
  const k = Math.max(0, Math.min(5, Math.round(n)));
  return (
    <span className="whitespace-nowrap text-[13px] tracking-tight" aria-label={`${k} of 5 stars`}>
      <span style={{ color: '#f5a524' }}>{'★'.repeat(k)}</span>
      <span className="text-fg-3 opacity-40">{'★'.repeat(5 - k)}</span>
    </span>
  );
}
