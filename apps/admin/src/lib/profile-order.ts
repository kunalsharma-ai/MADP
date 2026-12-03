/**
 * The sortOrder writes for a new profile order on the Profiles screen.
 *
 * Panels start every profile at sortOrder 0 (and sort ties by id), so the numbers shown (1..n) are positions, not the
 * stored values. Sending only the rows whose POSITION moved left the others at 0, and the panel then sorted those
 * first: a swap of rows 2 and 3 came back as 1, 4, 5, ..., 2, 3. Once the order changes, every row whose stored
 * sortOrder is not its new position (1..n) is written.
 */
export function orderWrites(
  rows: { id: string; sortOrder: number }[],
  order: string[],
): { id: string; sortOrder: number }[] {
  const initial = [...rows].sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id);
  const moved = order.length !== initial.length || order.some((id, i) => initial[i] !== id);
  if (!moved) return [];
  const stored = new Map(rows.map((r) => [r.id, r.sortOrder]));
  return order.map((id, i) => ({ id, sortOrder: i + 1 })).filter((o) => stored.get(o.id) !== o.sortOrder);
}
