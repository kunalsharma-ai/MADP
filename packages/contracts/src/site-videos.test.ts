import { describe, expect, it } from 'vitest';
import {
  SITE_VIDEO_BUILTINS,
  SiteVideosSave,
  parseChannelLink,
  parseYouTubeLink,
  readSiteVideosBody,
  siteVideoView,
  siteVideosBody,
} from './site-videos.js';

describe('site videos', () => {
  it('reads YouTube links the way the websites do', () => {
    expect(parseYouTubeLink('https://youtu.be/WtviSqm8rEE?t=1m5s')).toEqual({ id: 'WtviSqm8rEE', start: 65 });
    expect(parseYouTubeLink('https://m.youtube.com/watch?v=WtviSqm8rEE')?.id).toBe('WtviSqm8rEE');
    expect(parseYouTubeLink('https://www.youtube.com/shorts/WtviSqm8rEE')?.id).toBe('WtviSqm8rEE');
    expect(parseYouTubeLink('WtviSqm8rEE')?.id).toBe('WtviSqm8rEE');
    for (const bad of [
      '',
      'https://vimeo.com/1',
      'javascript:alert(1)',
      'https://youtube.com.evil.invalid/watch?v=WtviSqm8rEE',
    ])
      expect(parseYouTubeLink(bad)).toBeNull();
    expect(parseChannelLink('https://youtube.com/@MyFrequentRewards/')).toBe(
      'https://www.youtube.com/@MyFrequentRewards',
    );
    expect(parseChannelLink('http://www.youtube.com/@x')).toBe('');
  });

  it('every panel lists its home page first, and its built-in links are real YouTube links', () => {
    for (const [brand, b] of Object.entries(SITE_VIDEO_BUILTINS)) {
      expect(b.pages[0]?.[0], brand).toBe('/');
      for (const [page, , link] of b.pages) {
        expect(SiteVideosSave.shape.rows.element.shape.page.safeParse(page).success, page).toBe(true);
        if (link) expect(parseYouTubeLink(link), link).not.toBeNull();
      }
      expect(parseChannelLink(b.channel)).toBe(b.channel);
    }
  });

  it('round-trips through the page body the panel keeps', () => {
    const save = SiteVideosSave.parse({
      rows: [
        { page: '/', link: 'https://youtu.be/9WwyCMOozsQ' },
        { page: '/About-Us/', link: '' },
        { page: '*', link: 'https://youtu.be/euWdgxLd0pk' },
      ],
      channel: 'https://youtube.com/@New',
    });
    expect(save.rows[1]!.page).toBe('/about-us');
    const body = siteVideosBody(save);
    expect(body[0]!.table.rows).toEqual([
      ['/', 'https://youtu.be/9WwyCMOozsQ'],
      ['*', 'https://youtu.be/euWdgxLd0pk'],
      ['channel', 'https://www.youtube.com/@New'],
    ]);
    const read = readSiteVideosBody(body);
    const view = siteVideoView('mfr', read);
    expect(view.rows[0]).toMatchObject({
      page: '/',
      link: 'https://youtu.be/9WwyCMOozsQ',
      builtIn: 'https://youtu.be/WtviSqm8rEE',
    });
    expect(view.rows.find((r) => r.page === '/about-us')).toMatchObject({
      link: '',
      builtIn: 'https://youtu.be/zMY_KjJ8j0s',
    });
    expect(view.channel).toEqual({
      builtIn: 'https://www.youtube.com/@MyFrequentRewards',
      link: 'https://www.youtube.com/@New',
    });
    // nothing set is still a table the panel accepts, and the sites find no link in it
    const empty = siteVideosBody({ rows: [], channel: '' });
    expect(empty[0]!.table.rows).toEqual([['-', '']]);
    expect(readSiteVideosBody(empty).links.size).toBe(0);
  });

  it('keeps pages an admin added that the website list does not have', () => {
    const view = siteVideoView('t2o', {
      links: new Map([['/new-page', 'https://youtu.be/9WwyCMOozsQ']]),
      channel: '',
    });
    expect(view.rows.at(-1)).toMatchObject({ page: '/new-page', known: false });
    expect(siteVideoView('newpanel', { links: new Map(), channel: '' }).rows).toEqual([]);
  });
});
