import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KIND_BASIS, MAILER_TO_STUDIO, type MailerPack } from '@madp/contracts';
import { liquidToStudio } from './to-studio.js';

/**
 * The "Please check your profile" mailer MADP adds to every pack (ops/mailers/profile-check.mjs): one for T2O, MFR and
 * each MHO segment, campaign kind profile_recovery, only studio fields, a button to the profile page, the reason,
 * preferences and unsubscribe links and the legal footer in every copy.
 */
const DIR = fileURLToPath(new URL('../../mailers/', import.meta.url));
const catalogue = JSON.parse(readFileSync(join(DIR, 'catalogue.json'), 'utf8')) as { packs: MailerPack[] };
const PACKS = ['t2o', 'mfr-system', 'mho-patient', 'mho-caregiver', 'mho-hcp'];
const strip = (s: string) => s.replace(/\{%-?\s*comment[\s\S]*?endcomment\s*-?%\}/, '');

describe('profile check mailers', () => {
  it('exist for all three panels and every MHO segment', () => {
    const withIt = catalogue.packs.filter((p) => p.templates.some((t) => t.id === 'profile-check'));
    expect(withIt.map((p) => p.id).sort()).toEqual([...PACKS].sort());
    expect(new Set(withIt.map((p) => p.panel))).toEqual(new Set(['t2o', 'mfr', 'mho']));
  });

  it.each(PACKS)(
    '%s: a profile-recovery mail with studio fields only, the profile button and the footer',
    (pack) => {
      const p = catalogue.packs.find((x) => x.id === pack)!;
      const t = p.templates.find((x) => x.id === 'profile-check')!;
      expect(t).toMatchObject({
        campaignKind: 'profile_recovery',
        internal: false,
        transactional: false,
        cta: 'Check my profile',
      });
      expect(KIND_BASIS.profile_recovery).toBe('onboarding');
      for (const f of t.fields) expect(MAILER_TO_STUDIO[f], f).toBeDefined();
      const read = (ext: string) => readFileSync(join(DIR, pack, `profile-check.${ext}`), 'utf8');
      const liquid = read('liquid');
      const text = read('txt');
      for (const part of [liquid, text, ...t.subjects]) expect(liquidToStudio(part).blocks).toEqual([]);
      for (const part of [liquid, text]) {
        expect(part).toContain('{{ unsubscribe_url }}');
        expect(part).toContain('{{ preferences_url }}');
        expect(part).toContain('{{ links.profiles | default: "https://www.');
        expect(part).toContain('some of your profile details may be missing or out of date');
        expect(part).toMatch(/country/);
        expect(part).toContain('70/1/2 Mangolpur Kalan, First Floor, West Enclave, Pitampura, Delhi 110085');
      }
      // Nothing of the newsletter it was made from is left, and the log-in buttons now open the profile page.
      expect(strip(liquid)).not.toMatch(
        /newsletter|news and offers|In this issue|Go to my (dashboard|account)|href="https:[^"]*\?login"/i,
      );
      const site = { t2o: 'turn2opinion.com', mfr: 'myfrequentrewards.com', mho: 'myhealthopinions.com' }[
        p.panel
      ]!;
      expect(liquid).toContain(`support@${site}`);
      expect(liquid).toMatch(/brand\/[a-z0-9-]+logo\.png/);
      for (const m of liquid.matchAll(
        new RegExp(`${p.assetHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^"')\\s]+)`, 'g'),
      ))
        expect(() => readFileSync(join(DIR, '../../admin/public/mailers', pack, m[1]!))).not.toThrow();
      expect(read('html')).not.toContain('{{');
    },
  );

  it('say nothing about a member’s health', () => {
    for (const pack of PACKS.filter((x) => x.startsWith('mho-')))
      for (const ext of ['txt', 'liquid']) {
        const t = strip(readFileSync(join(DIR, pack, `profile-check.${ext}`), 'utf8')).toLowerCase();
        expect(t).not.toMatch(/your (condition|diagnosis|illness|treatment|health)/);
      }
  });
});
