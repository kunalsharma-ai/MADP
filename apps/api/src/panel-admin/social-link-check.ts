import { Injectable } from '@nestjs/common';
import type { SocialLinkState } from '@madp/contracts';

const TIMEOUT_MS = 8_000;

/**
 * Asks a platform's own public embed endpoint whether a post is still there. Only these fixed addresses are ever
 * called: the member's link travels as a parameter, MADP never opens it. LinkedIn has no such endpoint, and stories
 * have none anywhere, so those stay with an admin.
 */
const ENDPOINTS: Record<string, (url: string) => string> = {
  youtube: (u) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}`,
  x: (u) => `https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(u)}`,
  instagram: (u) => `https://graph.facebook.com/v25.0/instagram_oembed?url=${encodeURIComponent(u)}`,
  facebook: (u) =>
    `https://graph.facebook.com/v25.0/oembed_${/\/(watch|videos|reel)\b|fb\.watch/.test(u) ? 'video' : 'post'}?url=${encodeURIComponent(u)}`,
};
/** Platforms whose 404 really means "this post does not exist"; Meta answers errors for many other reasons. */
const GONE_ON_404 = new Set(['youtube', 'x']);

@Injectable()
export class SocialLinkCheck {
  fetchImpl: typeof fetch = (...a) => fetch(...a);

  /** live, gone (the platform says so) or unknown (anything else: an admin opens the link). Never throws. */
  async check(platform: string, url: string): Promise<SocialLinkState> {
    const endpoint = ENDPOINTS[platform];
    if (!url || !endpoint || /\/stories\/|youtube\.com\/post\//.test(url)) return 'unknown';
    try {
      const res = await this.fetchImpl(endpoint(url), {
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: 'application/json' },
      });
      await res.body?.cancel();
      if (res.status === 200) return 'live';
      return res.status === 404 && GONE_ON_404.has(platform) ? 'gone' : 'unknown';
    } catch {
      return 'unknown';
    }
  }
}
