import { describe, expect, it } from 'vitest';
import { orderWrites } from './profile-order';

const rows = (orders: number[]) =>
  orders.map((sortOrder, i) => ({ id: String.fromCharCode(97 + i), sortOrder }));

describe('profile order writes', () => {
  it('writes nothing while the order is unchanged, even when every stored sortOrder is 0', () => {
    expect(orderWrites(rows([0, 0, 0, 0]), ['a', 'b', 'c', 'd'])).toEqual([]);
  });

  it('writes every row when the stored values are all 0, so a swap stays a swap on the panel', () => {
    // before the fix only c=2 and b=3 were sent; a and d stayed 0 and the panel listed them first
    expect(orderWrites(rows([0, 0, 0, 0]), ['a', 'c', 'b', 'd'])).toEqual([
      { id: 'a', sortOrder: 1 },
      { id: 'c', sortOrder: 2 },
      { id: 'b', sortOrder: 3 },
      { id: 'd', sortOrder: 4 },
    ]);
  });

  it('writes only the rows whose stored value differs once the panel already holds 1..n', () => {
    expect(orderWrites(rows([1, 2, 3, 4]), ['a', 'c', 'b', 'd'])).toEqual([
      { id: 'c', sortOrder: 2 },
      { id: 'b', sortOrder: 3 },
    ]);
  });

  it('fixes gaps and ties in the stored values', () => {
    expect(orderWrites(rows([5, 5, 9]), ['c', 'a', 'b'])).toEqual([
      { id: 'c', sortOrder: 1 },
      { id: 'a', sortOrder: 2 },
      { id: 'b', sortOrder: 3 },
    ]);
  });
});
