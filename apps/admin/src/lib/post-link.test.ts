import { describe, expect, it } from 'vitest';
import { postLink } from './post-link';

describe('postLink', () => {
  it('keeps web links and shortens only the text', () => {
    expect(postLink(' https://www.instagram.com/reel/demo/?igsh=1 ')).toEqual({
      href: 'https://www.instagram.com/reel/demo/?igsh=1',
      text: 'instagram.com/reel/demo/?igsh=1',
    });
    expect(postLink('http://youtu.be/demo')?.href).toBe('http://youtu.be/demo');
  });
  it('refuses everything else', () => {
    for (const bad of [
      '',
      'instagram.com/reel/demo',
      'javascript:alert(1)',
      'data:text/html,x',
      'https://youtube.com@example.invalid/',
    ])
      expect(postLink(bad)).toBeNull();
  });
});
