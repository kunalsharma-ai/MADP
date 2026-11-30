import { describe, expect, it } from 'vitest';
import { countryAliases, normaliseCountry, normaliseTimezone } from './places.js';

describe('places', () => {
  it('folds country codes and names to one code', () => {
    expect(normaliseCountry('IN')).toBe('in');
    expect(normaliseCountry(' india ')).toBe('in');
    expect(normaliseCountry('India')).toBe('in');
    expect(normaliseCountry('United States')).toBe('us');
    expect(normaliseCountry('USA')).toBe('us');
    expect(normaliseCountry('Atlantis')).toBe('atlantis');
    expect(normaliseCountry('')).toBeNull();
    expect(countryAliases('in')).toContain('india');
  });
  it('uses current time zone names', () => {
    expect(normaliseTimezone('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(normaliseTimezone('Asia/Kolkata')).toBe('Asia/Kolkata');
  });
});
