import { describe, expect, it } from 'vitest';
import { mapUser, photoPath } from './mapping.js';

describe('photoPath', () => {
  it('takes only a photo on the panel’s own storage', () => {
    expect(photoPath('/storage/1/images/a-b_1.webp')).toBe('/storage/1/images/a-b_1.webp');
    expect(photoPath('https://www.example.invalid/storage/1/images/a.JPG?v=2')).toBe(
      '/storage/1/images/a.JPG',
    );
    for (const v of [
      null,
      undefined,
      '',
      '/images/logo/user.png',
      'https://photos.example.invalid/a/photo.png',
      '/storage/../secret.png',
      '/storage//evil.invalid/a.png',
      '/storage/1/files/cv.pdf',
      'data:image/png;base64,AAAA',
    ])
      expect(photoPath(v)).toBeNull();
  });

  it.each(['t2o', 'mfr', 'mho'])('is read with the member of %s', (panel) => {
    expect(mapUser(panel, { _id: 'u1', profilePicture: '/storage/1/images/u1.png' }).photoPath).toBe(
      '/storage/1/images/u1.png',
    );
    expect(mapUser(panel, { _id: 'u1' }).photoPath).toBeNull();
  });
});
