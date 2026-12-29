import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/library-actions', () => ({}));
const { isCoverFile, kindOf, sameName, titleFrom } = await import('./library-files');
const file = (bytes: string, name: string, type = '') => new File([bytes], name, { type });

describe('book files', () => {
  it('are known by their bytes, not only by their name', async () => {
    expect(await kindOf(file('%PDF-1.7', 'book.epub'))).toBe('pdf');
    expect(await kindOf(file('PK\x03\x04mimetypeapplication/epub+zip', 'book.bin'))).toBe('epub');
    expect(await kindOf(file('PK\x03\x04page1.jpg', 'comic.cbz'))).toBe('zip');
    expect(await kindOf(file('<!DOCTYPE html><p>x', 'story'))).toBe('html');
    expect(await kindOf(file('x', '01.png', 'image/png'))).toBe('pictures');
    expect(await kindOf(file('MZ\x90', 'setup.exe'))).toBeNull();
  });
  it('find their book by title, in any script', () => {
    expect(isCoverFile(file('x', 'नमक का दारोगा.png'))).toBe(true);
    expect(sameName(titleFrom('नमक का दारोगा.html'), 'नमक का दारोगा')).toBe(true);
    expect(sameName(titleFrom('do_bailon-ki katha.epub'), 'Do Bailon Ki Katha')).toBe(true);
    expect(sameName('ईदगाह', 'नमक का दारोगा')).toBe(false);
  });
});
