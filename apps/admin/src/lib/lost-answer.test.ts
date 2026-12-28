import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLostAnswer, reloadAfterLostAnswer, takeLostAnswer } from './lost-answer';

const err = (message: string, more: object = {}) => Object.assign(new Error(message), more);

describe('a click whose answer never came', () => {
  it('knows an old tab after an update, a proxy page and a dropped connection', () => {
    expect(isLostAnswer(err('Server Action "60ab" was not found on the server. \nRead more: x'))).toBe(true);
    expect(isLostAnswer(err('x', { name: 'UnrecognizedActionError' }))).toBe(true);
    expect(isLostAnswer(err('An unexpected response was received from the server.'))).toBe(true);
    expect(isLostAnswer(new TypeError('Failed to fetch'))).toBe(true);
  });
  it('leaves server errors (with a digest) and code errors alone', () => {
    expect(isLostAnswer(err('Failed to fetch', { digest: '376' }))).toBe(false);
    expect(isLostAnswer(err('NEXT_REDIRECT', { digest: 'NEXT_REDIRECT;/login' }))).toBe(false);
    expect(isLostAnswer(new TypeError("Cannot read properties of undefined (reading 'ok')"))).toBe(false);
  });

  afterEach(() => vi.unstubAllGlobals());
  it('reloads once, leaves one note, and never loops', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => kept.set(k, v),
      removeItem: (k: string) => kept.delete(k),
    });
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });
    expect(reloadAfterLostAnswer(100_000)).toBe(true);
    expect(takeLostAnswer()).toBe(true);
    expect(takeLostAnswer()).toBe(false);
    expect(reloadAfterLostAnswer(110_000)).toBe(false);
    expect(reloadAfterLostAnswer(131_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
